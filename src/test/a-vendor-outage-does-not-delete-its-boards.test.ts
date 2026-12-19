// @vitest-environment node
/**
 * A HIRING SYSTEM'S OUTAGE DOES NOT DELETE ITS BOARDS (breaker-1219, job-board .110).
 *
 * From 2026-12-17 every iCIMS read timed out and every Rippling read answered
 * 403 with `cf-mitigated: challenge`. The zero-feed breaker counted only reads
 * that succeeded, so every thrown read went to its board's own streak, and six
 * failures over 40 h pruned the board: iCIMS 51,961 -> 20,134 rows.
 *
 * The slices below run the real modules in the order the refresh wires them
 * (outageGate at dequeue, foldOutage then forgiveOutageStreaks before the
 * tally, the OUT vendor's boards left out of failedTokens, then
 * dormancy.ts updateBoardFailures with the shipped thresholds), and the
 * wiring itself is pinned against index.ts. Status is asked of the shipped
 * handler.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import {
  ChallengeLog, foldOutage, forgiveOutageStreaks, isChallenge, outageGate, outageKindOf, outageStatus,
  outVendorsToHide, readOutageState, OUT_VENDOR_HIDE_AFTER_MS, type OutageRead, type OutageState,
} from "../../supabase/functions/job-board/vendor-outage.ts";
import { updateBoardFailures, type BoardFailureState } from "../../supabase/functions/job-board/dormancy.ts";
import { fnSource } from "./helpers/lift-index";
import { bootBoardHandler, SVC, type BoardHandler } from "./helpers/board-handler";
import type { Answer, Query } from "./helpers/proxy-db";

vi.setConfig({ testTimeout: 60_000 });

const SRC = readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8");
const constNum = (name: string): number => {
  const m = new RegExp(`const ${name} = ([^;]+);`).exec(SRC);
  if (!m) throw new Error(`${name} not found in index.ts`);
  return Function(`return (${m[1].replace(/_/g, "")})`)() as number;
};
const DEAD = constNum("DEAD_BOARD_THRESHOLD");
const MIN_FAILING_MS = constNum("DEAD_BOARD_MIN_FAILING_MS");
const H = 3_600_000;
const T0 = Date.parse("2026-12-17T00:00:00Z");

type Board = { vendor: string; key: string };
/** What a board's read does this slice: "ok", or the reason fetchBoard names. */
type Outcome = (b: Board) => string;

/** One slice as the refresh runs it, from the gate to updateBoardFailures. */
function slice(world: { outage: OutageState; fails: BoardFailureState }, boards: Board[], outcome: Outcome, now: number) {
  const gate = outageGate(new Set(Object.keys(world.outage.out)));
  const reads: OutageRead[] = [];
  const held = new Set<string>();
  const ok: string[] = [];
  const failedReads: Board[] = [];
  const asked: Board[] = [];
  for (const b of boards) {
    if (gate.peek(b.vendor) === "hold") { held.add(b.key); continue; }
    const probe = gate.admit(b.vendor) === "probe";
    asked.push(b);
    const r = outcome(b);
    if (r === "ok") { reads.push({ vendor: b.vendor, key: b.key, ok: true, kind: null, probe }); ok.push(b.key); }
    else { reads.push({ vendor: b.vendor, key: b.key, ok: false, kind: outageKindOf(r), reason: r, probe }); failedReads.push(b); }
  }
  const fold = foldOutage(world.outage, reads, now);
  const vendorOf = (k: string) => k.split("-")[0]; // the catalogue's vendor of a key (index.ts: boardByKey)
  forgiveOutageStreaks(world.fails, new Set(fold.tripped), vendorOf, now);
  const exempt = (b: Board) => held.has(b.key) || fold.out.has(b.vendor);
  const folded = updateBoardFailures({
    okTokens: ok, failedTokens: failedReads.filter((b) => !exempt(b)).map((b) => b.key), recheckTokens: new Set(),
    streaks: world.fails.streaks, dormant: world.fails.dormant, failedAt: world.fails.failedAt ?? {}, firstFailedAt: world.fails.firstFailedAt ?? {},
    deadThreshold: DEAD, minFailureAgeMs: MIN_FAILING_MS, dormantCap: 8_000, now,
  });
  world.outage = fold.next;
  world.fails = { streaks: folded.streaks, dormant: folded.dormant, failedAt: folded.failedAt, firstFailedAt: folded.firstFailedAt };
  return { fold, toPrune: folded.toPrune, asked, held };
}

const fresh = () => ({ outage: readOutageState(null), fails: { streaks: {}, dormant: {}, failedAt: {}, firstFailedAt: {} } as BoardFailureState });
const boardsOf = (vendor: string, n: number): Board[] => Array.from({ length: n }, (_, i) => ({ vendor, key: `${vendor}-${i}` }));

describe("the shipped thresholds this is judged against", () => {
  it("a board departs after six failures spanning 40 hours", () => {
    expect(DEAD).toBe(6);
    expect(MIN_FAILING_MS).toBe(40 * H);
  });
});

describe("a vendor whose reads all throw keeps its boards", () => {
  it("iCIMS timing out on every board for three days: OUT on the first slice, no streak, no prune", () => {
    const w = fresh();
    const icims = boardsOf("icims", 20);
    const gh = boardsOf("greenhouse", 20);
    const pruned: string[] = [];
    let first: ReturnType<typeof slice> | null = null;
    for (let i = 0; i < 18; i++) {
      const r = slice(w, [...icims, ...gh], (b) => (b.vendor === "icims" ? "timeout" : "ok"), T0 + i * 4 * H);
      first ??= r;
      pruned.push(...r.toPrune);
    }
    expect(first!.fold.tripped).toEqual(["icims"]);
    expect(w.outage.out.icims).toMatchObject({ since: new Date(T0).toISOString(), kind: "timeout", family: "timeout" });
    expect(pruned, "72 h of 6+ failures each would have pruned every board").toEqual([]);
    expect(Object.keys(w.fails.streaks).filter((k) => k.startsWith("icims"))).toEqual([]);
    expect(Object.keys(w.fails.dormant)).toEqual([]);
    expect(w.outage.out.icims.probes).toBe(17);
  });

  it("a few boards a slice: the build-up streaks are forgiven on the trip and nothing is pruned over 48 h", () => {
    const w = fresh();
    const icims = boardsOf("icims", 40);
    const gh = boardsOf("greenhouse", 30);
    const pruned: string[] = [];
    let trippedAt = -1;
    for (let i = 0; i < 24; i++) {
      // A rotation: three iCIMS boards and ten Greenhouse boards a slice.
      const pick = [...icims.slice((i * 3) % 40, (i * 3) % 40 + 3), ...gh.slice((i * 10) % 30, (i * 10) % 30 + 10)];
      const r = slice(w, pick, (b) => (b.vendor === "icims" ? "timeout" : "ok"), T0 + i * 2 * H);
      if (r.fold.tripped.includes("icims")) trippedAt = i;
      pruned.push(...r.toPrune);
    }
    expect(trippedAt).toBeGreaterThan(0);
    expect(trippedAt, "inside a day of slices").toBeLessThan(10);
    expect(pruned).toEqual([]);
    expect(Object.keys(w.fails.streaks).filter((k) => k.startsWith("icims"))).toEqual([]);
  });

  it("the same three days before this build pruned the boards (the control)", () => {
    let fails: BoardFailureState = { streaks: {}, dormant: {}, failedAt: {}, firstFailedAt: {} };
    const pruned: string[] = [];
    for (let i = 0; i < 18; i++) {
      const f = updateBoardFailures({
        okTokens: [], failedTokens: boardsOf("icims", 20).map((b) => b.key), recheckTokens: new Set(),
        streaks: fails.streaks, dormant: fails.dormant, failedAt: fails.failedAt ?? {}, firstFailedAt: fails.firstFailedAt ?? {},
        deadThreshold: DEAD, minFailureAgeMs: MIN_FAILING_MS, dormantCap: 8_000, now: T0 + i * 4 * H,
      });
      pruned.push(...f.toPrune);
      fails = f;
    }
    expect(pruned.length).toBe(20);
  });
});

describe("the shipped failure fold, run: an OUT vendor's boards are never pruned", () => {
  // The block index.ts folds a slice's failures in (from `const budgetSkippedSet`), lifted and run with
  // only its database and clock stubbed, as our-own-database-failing-is-not-the-employer-going-dark runs it.
  const SF = ts.createSourceFile("index.ts", SRC, ts.ScriptTarget.ES2022, true);
  let block = "";
  const visit = (n: ts.Node) => {
    if (block) return;
    if (ts.isBlock(n) && n.statements.some((st) => st.getText(SF).startsWith("const budgetSkippedSet = new Set(budgetSkipped);"))) { block = n.statements.map((st) => st.getFullText(SF)).join(""); return; }
    ts.forEachChild(n, visit);
  };
  visit(SF);
  const js = ts.transpileModule(`async function __fold() {\n${block}\n}`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  const make = new Function("__scope", `with (__scope) { ${js}\n return __fold(); }`);
  const run = (deps: Record<string, unknown>) => make(new Proxy(deps, {
    has: (_t, k) => typeof k === "string" && (k in deps || !(k in globalThis)),
    get: (_t, k) => {
      if (k === Symbol.unscopables) return undefined;
      if (typeof k === "string" && k in deps) return deps[k];
      throw new Error(`the fold reads \`${String(k)}\`, which this test does not bind`);
    },
    set: (_t, k, v) => { (deps as Record<string | symbol, unknown>)[k] = v; return true; },
  })) as Promise<unknown>;

  /** 18 slices, 4 h apart, of 20 iCIMS boards that all time out, through the shipped block. */
  async function threeDays(breaker: boolean) {
    const boards = boardsOf("icims", 20).map((b) => ({ source: "icims", token: b.key, name: b.key }));
    let bf: Record<string, unknown> = { streaks: {}, dormant: {}, failedAt: {}, firstFailedAt: {} };
    let outage = readOutageState(null);
    const pruned: string[] = [];
    for (let i = 0; i < 18; i++) {
      const now = T0 + i * 4 * H;
      class FakeDate extends Date {
        constructor(...a: unknown[]) { super(...((a.length ? a : [now]) as [number])); }
        static now() { return now; }
      }
      const gate = outageGate(new Set(Object.keys(outage.out)));
      const held = new Set<string>();
      const reads: OutageRead[] = [];
      for (const b of boards) {
        if (breaker && gate.peek("icims") === "hold") { held.add(b.token); continue; }
        reads.push({ vendor: "icims", key: b.token, ok: false, kind: "timeout", reason: "timeout", probe: breaker && gate.admit("icims") === "probe" });
      }
      const fold = foldOutage(outage, reads, now);
      outage = fold.next;
      const forgiven = breaker ? forgiveOutageStreaks(bf as never, new Set(fold.tripped), () => "icims", now) : {};
      const upserts: Array<{ k: string; v: Record<string, unknown> }> = [];
      await run({
        Date: FakeDate, console: { log: () => {}, warn: () => {}, error: () => {} },
        slice: boards, skipTokens: new Set(), quarantineSkipped: new Set(), budgetSkipped: [], okKeys: [], dbFailedKeys: [],
        recheckTokens: new Set(), boardFailures: bf, wdParts: { recs: new Map(), touched: new Set() }, bfV: bf,
        boardKeyOf: (b: { token: string }) => b.token, boardByKey: (k: string) => boards.find((b) => b.token === k),
        keyToken: (k: string) => k, keySource: () => null, updateBoardFailures, rearmIncompletePrunes: (f: unknown) => f,
        foldDbFailures: () => ({}), foldDeferrals: () => ({ deferredAt: {}, failing: [] }),
        sliceReads: { streamed: 0, rateLimited: [], rawNoRows: [], srPartial: [] }, dbFailingBoards: () => [], DB_FAIL_ALARM_VISITS: 3,
        DEAD_BOARD_THRESHOLD: DEAD, DEAD_BOARD_MIN_FAILING_MS: MIN_FAILING_MS, DORMANT_CAP: 8_000,
        pruneWholeBoard: async (_c: unknown, tk: string) => { pruned.push(tk); return { logged: 100, complete: true }; },
        client: { from: () => ({ upsert: (row: { k: string; v: Record<string, unknown> }) => { upserts.push(row); return Promise.resolve({ error: null }); } }) },
        retryLane: null, deepCursorsDirty: false, deepLane: null, staleLane: null, lastUpsertError: null, sliceDbFailNote: null,
        outageExempt: (key: string, source?: string) => held.has(key) || (breaker && fold.out.has(source ?? "icims")),
        outageForgiven: forgiven, outageHeld: held, staleBoards: [],
      });
      const row = upserts.find((u) => u.k === "board_failures");
      if (row) bf = row.v;
    }
    return { pruned, bf };
  }

  it("with the breaker: no board pruned, no streak left", async () => {
    const { pruned, bf } = await threeDays(true);
    expect(pruned).toEqual([]);
    expect(bf.streaks ?? {}).toEqual({});
  });

  it("without it (the control): every board pruned as board_dormant", async () => {
    const { pruned } = await threeDays(false);
    expect(new Set(pruned).size).toBe(20);
  });
});

describe("a single board failing alone still departs", () => {
  it("one Greenhouse board timing out while its vendor reads: pruned once six failures span 40 h", () => {
    const w = fresh();
    const gh = boardsOf("greenhouse", 30);
    let prunedAt = -1;
    for (let i = 0; i < 12; i++) {
      const r = slice(w, gh, (b) => (b.key === "greenhouse-7" ? "timeout" : "ok"), T0 + i * 8 * H);
      expect(r.fold.tripped).toEqual([]);
      if (r.toPrune.includes("greenhouse-7")) { prunedAt = i; break; }
    }
    expect(prunedAt, "six failures, the sixth at 40 h").toBe(5);
    expect(w.outage.out).toEqual({});
  });

  it("a small vendor's only four boards all failing never reads as an outage (five boards are needed)", () => {
    const w = fresh();
    const pruned: string[] = [];
    for (let i = 0; i < 6; i++) pruned.push(...slice(w, boardsOf("pinpoint", 4), () => "timeout", T0 + i * 8 * H).toPrune);
    expect(w.outage.out).toEqual({});
    expect(pruned.sort()).toEqual(boardsOf("pinpoint", 4).map((b) => b.key).sort());
  });

  it("a board's own failure (a 404, a login wall) is never an outage kind", () => {
    expect(outageKindOf("HTTP 404")).toBeNull();
    expect(outageKindOf("careers list is not public (redirected to /login)")).toBeNull();
    expect(outageKindOf("rippling payload shape unrecognized")).toBeNull();
    const w = fresh();
    for (let i = 0; i < 6; i++) slice(w, boardsOf("lever", 30), () => "HTTP 404", T0 + i * H);
    expect(w.outage.out).toEqual({});
  });
});

describe("a challenge 403 counts as an outage failure", () => {
  it("names the kind", () => {
    expect(outageKindOf("challenge (HTTP 403)")).toBe("challenge");
    expect(outageKindOf("HTTP 403")).toBe("http403");
    expect(outageKindOf("HTTP 429")).toBe("http429");
    expect(outageKindOf("HTTP 503")).toBe("http5xx");
    expect(outageKindOf("timeout")).toBe("timeout");
  });

  it("Rippling challenged on every board is OUT as a challenge", () => {
    const w = fresh();
    const r = slice(w, boardsOf("rippling", 15), () => "challenge (HTTP 403)", T0);
    expect(r.fold.tripped).toEqual(["rippling"]);
    expect(w.outage.out.rippling).toMatchObject({ kind: "challenge", family: "blocked" });
  });

  it("challenges and bare 403s are one family: a mix still trips", () => {
    const w = fresh();
    slice(w, boardsOf("rippling", 15), (b) => (Number(b.key.split("-")[1]) % 2 ? "challenge (HTTP 403)" : "HTTP 403"), T0);
    expect(w.outage.out.rippling?.family).toBe("blocked");
  });

  it("sees a challenge by Cloudflare's header, or by a 403 page that is one", () => {
    const hdr = (o: Record<string, string>) => (n: string) => o[n.toLowerCase()] ?? null;
    expect(isChallenge(403, hdr({ "cf-mitigated": "challenge" }))).toBe(true);
    expect(isChallenge(200, hdr({ "cf-mitigated": "challenge" }))).toBe(true);
    expect(isChallenge(403, hdr({}), "<html><title>Just a moment...</title><script src=\"/cdn-cgi/challenge-platform/h/b/orchestrate\">")).toBe(true);
    expect(isChallenge(403, hdr({}), "<html>Forbidden</html>")).toBe(false);
    expect(isChallenge(404, hdr({}), "challenge-platform")).toBe(false);
  });

  it("the shipped noteChallenge logs a challenged answer by URL, and fetchBoard names a 403 by it", async () => {
    const js = (name: string) => ts.transpileModule(fnSource(name), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    const log = new ChallengeLog();
    const noteChallenge = Function("CHALLENGES", "isChallenge", `${js("peekText")}\n${js("noteChallenge")}\nreturn noteChallenge;`)(log, isChallenge) as (u: string, r: Response) => Promise<boolean>;
    const t = Date.now();
    expect(await noteChallenge("https://ats.rippling.com/acme/jobs", new Response("x", { status: 403, headers: { "cf-mitigated": "challenge" } }))).toBe(true);
    const page = new Response("<html><div id=\"cf-chl-widget\"></div></html>", { status: 403, headers: { "content-type": "text/html" } });
    expect(await noteChallenge("https://careers-beta.icims.com/jobs/search?pr=0", page)).toBe(true);
    expect(await page.text(), "the caller's body is untouched").toContain("cf-chl-widget");
    expect(await noteChallenge("https://boards-api.greenhouse.io/v1/boards/gamma/jobs", new Response("no", { status: 403, headers: { "content-type": "text/html" } }))).toBe(false);
    expect(log.seenFor("acme", t)).toBe(true);
    expect(log.seenFor("beta", t)).toBe(true);
    expect(log.seenFor("gamma", t)).toBe(false);
    expect(log.seenFor("acme", Date.now() + 1), "only a challenge since the read began").toBe(false);
    expect(SRC).toMatch(/\(http === "403" \|\| http === "503"\) && CHALLENGES\.seenFor\(s\.token, readStartedAt\)\s*\? `challenge \(HTTP \$\{http\}\)`/);
    const stop = SRC.indexOf("if (!res.ok && await noteChallenge(url, res)) return boundBody(res, limit);");
    expect(stop, "a challenged 429/503 is not waited out and asked again").toBeGreaterThan(-1);
    expect(stop).toBeLessThan(SRC.indexOf("const busy = (x: Response) =>"));
  });
});

describe("one sample board a slice while OUT", () => {
  it("of an OUT vendor's ten boards in a slice, one is read and nine are held; other vendors read as before", () => {
    const w = fresh();
    slice(w, boardsOf("icims", 20), () => "timeout", T0);
    const r = slice(w, [...boardsOf("icims", 10), ...boardsOf("lever", 5)], (b) => (b.vendor === "icims" ? "timeout" : "ok"), T0 + H);
    expect(r.asked.filter((b) => b.vendor === "icims").map((b) => b.key)).toEqual(["icims-0"]);
    expect(r.held.size).toBe(9);
    expect(r.asked.filter((b) => b.vendor === "lever")).toHaveLength(5);
  });

  it("the gate hands the sample out once, however it is asked", () => {
    const g = outageGate(new Set(["icims"]));
    expect(g.peek("icims")).toBe("probe");
    expect(g.peek("icims")).toBe("probe");
    expect(g.admit("icims")).toBe("probe");
    expect(g.peek("icims")).toBe("hold");
    expect(g.admit("icims")).toBe("hold");
    expect(g.admit("greenhouse")).toBe("read");
  });

  it("the shipped start gate starts an OUT vendor's sample, and the shipped visit notes what failed", async () => {
    const { runGate } = await import("./helpers/slice-worker");
    const icims = [{ source: "icims", token: "a" }, { source: "icims", token: "b" }];
    const first = await runGate({ queue: icims, outVendors: ["icims"] });
    expect(first.started).toBe("a");
    const both = await runGate({ queue: [icims[1], { source: "lever", token: "c" }], outVendors: ["icims"], turns: 3 });
    expect(both.started, "a fresh slice: b is the sample").toBe("b");
    const { runVisit } = await import("./helpers/slice-worker");
    const v = await runVisit({ board: { source: "icims", token: "a" }, failReason: "timeout" } as never);
    expect(v.outageNotes, "the shipped visit tells the breaker what failed").toEqual([{ ok: false, why: "timeout" }]);
    expect(v.failed).toHaveLength(1);
  });

  it("index.ts holds before the start gate and claims the sample with no await after it", () => {
    const loop = SRC.slice(SRC.indexOf("if (skipTokens.has(boardKeyOf(s))) { baseConsumed.add(boardKeyOf(s)); continue; }"));
    const hold = loop.indexOf('if (outGate.peek(s.source) === "hold") { outageHeld.add(boardKeyOf(s)); baseConsumed.add(boardKeyOf(s)); continue; }');
    const start = loop.indexOf("const gate = canStart(true);");
    const admit = loop.indexOf('const outageProbe = outGate.admit(s.source) === "probe";');
    const read = loop.indexOf("try { r = await fetchBoard(");
    expect(hold).toBeGreaterThan(-1);
    expect(hold).toBeLessThan(start);
    expect(admit).toBeGreaterThan(start);
    expect(admit).toBeLessThan(read);
    const between = loop.slice(loop.indexOf('if (gate !== "ok") {'), admit);
    expect(between.match(/await/g) ?? []).toEqual([]);
  });

  it("index.ts folds the outage before the tally and leaves the OUT vendor's boards out of it", () => {
    const fold = SRC.indexOf("const outageFold = foldOutage(outagePrev, outageReads, Date.now());");
    const forgive = SRC.indexOf("forgiveOutageStreaks(boardFailures, new Set(outageFold.tripped)");
    const tally = SRC.indexOf("const folded = updateBoardFailures({");
    expect(fold).toBeGreaterThan(-1);
    expect(forgive).toBeGreaterThan(fold);
    expect(tally).toBeGreaterThan(forgive);
    expect(SRC).toContain("&& !okKeySet.has(boardKeyOf(s)) && !outageExempt(boardKeyOf(s), s.source))");
    expect(SRC).toContain("...deferral.failing.filter((k) => !outageExempt(k))");
    expect(SRC).toContain('v: { vendors: merged, quarantined: nextQuarantined, outage: outageFold.next, updatedAt: new Date().toISOString() }');
    // Every read is noted: the 429 deferral, the thrown read, the oversize answer and the read that landed.
    expect(SRC.match(/noteRead\(/g)?.length).toBe(4);
  });
});

describe("recovery on a successful sample", () => {
  it("the first sample that reads brings the vendor back; the window restarts and counting resumes", () => {
    const w = fresh();
    const icims = boardsOf("icims", 20);
    let up = false;
    for (let i = 0; i < 6; i++) slice(w, icims, () => (up ? "ok" : "timeout"), T0 + i * H);
    expect(w.outage.out.icims.probes).toBe(5);
    expect(w.outage.out.icims.lastProbe).toBe("failed: timeout");
    up = true;
    const back = slice(w, icims, () => "ok", T0 + 7 * H);
    expect(back.fold.recovered).toEqual(["icims"]);
    expect(back.asked).toHaveLength(1); // the sample; its boards read in full from the next slice
    expect(w.outage.out).toEqual({});
    expect(w.outage.windows.icims).toBeUndefined();
    // Normal counting: a board failing alone afterwards gets its streak again.
    const after = slice(w, icims, (b) => (b.key === "icims-3" ? "timeout" : "ok"), T0 + 8 * H);
    expect(after.fold.tripped).toEqual([]);
    expect(w.fails.streaks["icims-3"]).toBe(1);
  });

  it("a sample failing for a reason of its own (a 404) does not bring the vendor back", () => {
    const w = fresh();
    slice(w, boardsOf("icims", 20), () => "timeout", T0);
    const r = slice(w, boardsOf("icims", 20), () => "HTTP 404", T0 + H);
    expect(r.fold.recovered).toEqual([]);
    expect(w.outage.out.icims.lastProbe).toBe("failed: HTTP 404");
    expect(w.fails.streaks["icims-0"], "nothing of an OUT vendor is counted").toBeUndefined();
  });
});

describe("the forgiveness and the hide rule", () => {
  it("forgives the tripped vendor's streaks begun inside 72 h, and nobody else's", () => {
    const now = T0 + 100 * H;
    const st = { streaks: { "icims-1": 3, "icims-2": 5, "lever-1": 2 }, failedAt: { "icims-1": now, "icims-2": now, "lever-1": now }, firstFailedAt: { "icims-1": now - 50 * H, "icims-2": now - 80 * H, "lever-1": now - H } };
    const n = forgiveOutageStreaks(st, new Set(["icims"]), (k) => k.split("-")[0], now);
    expect(n).toEqual({ icims: 1 });
    expect(st.streaks).toEqual({ "icims-2": 5, "lever-1": 2 });
  });

  it("hiding an OUT vendor's postings is off until the owner decides", () => {
    expect(OUT_VENDOR_HIDE_AFTER_MS).toBeNull();
    const out = { icims: { since: new Date(T0).toISOString(), kind: "timeout" as const, family: "timeout" as const, probes: 3 } };
    expect(outVendorsToHide(out, T0 + 30 * 24 * H)).toEqual([]);
    expect(outVendorsToHide(out, T0 + 30 * H, 24 * H), "the hook, when given a figure").toEqual(["icims"]);
  });

  it("reads an older build's row (no outage field) as nothing OUT", () => {
    expect(readOutageState({ vendors: { icims: { a: 1, z: 0 } }, quarantined: [] })).toEqual({ windows: {}, out: {} });
    expect(readOutageState({ outage: { out: { x: { since: "s", kind: "bogus" } } } }).out).toEqual({});
  });
});

describe("status names the OUT vendor", () => {
  let board: BoardHandler;
  beforeAll(async () => { board = await bootBoardHandler(); });
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    board.reset();
    globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it("status.vendorOutage lists each OUT vendor with since-when and the failure kind", async () => {
    const w = fresh();
    slice(w, boardsOf("icims", 20), () => "timeout", Date.parse("2026-12-17T06:00:00Z"));
    slice(w, boardsOf("rippling", 20), () => "challenge (HTTP 403)", Date.parse("2026-12-17T07:00:00Z"));
    const row = { vendors: {}, quarantined: [], outage: JSON.parse(JSON.stringify(w.outage)), updatedAt: "2026-12-19T00:00:00Z" };
    const isBreaker = (q: Query) => q.table === "job_board_meta" && q.calls.some(([m, a]) => m === "eq" && a[0] === "k" && a[1] === "vendor_breaker");
    board.answer((q): Answer | undefined => (isBreaker(q) ? { data: { v: row }, error: null } : undefined));
    const r = await board.post({ action: "status" }, { authorization: `Bearer ${SVC}` });
    const vo = r.vendorOutage as ReturnType<typeof outageStatus>;
    expect(vo.out.map((o) => [o.vendor, o.since, o.kind, o.family])).toEqual([
      ["icims", "2026-12-17T06:00:00.000Z", "timeout", "timeout"],
      ["rippling", "2026-12-17T07:00:00.000Z", "challenge", "blocked"],
    ]);
    expect(vo.out[0].forMin).toBeGreaterThan(0);
    expect(vo.hideAfterMs).toBeNull();
    expect(vo.hidden).toEqual([]);
    expect(vo.rule).toMatch(/OUT at >=12 decayed reads/);
  });
});
