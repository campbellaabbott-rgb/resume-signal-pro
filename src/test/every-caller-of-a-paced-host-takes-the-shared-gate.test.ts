// @vitest-environment node
/**
 * EVERY CALLER OF A PACED HOST TAKES THE SHARED GATE (board .104, lane 104-lever-gate).
 *
 * WHAT HAPPENED. Lever's two API hosts state a one-second crawl-delay. Board
 * .103 put job-board's reads behind one gate (_shared/host-gate.ts) whose slot
 * is a job_board_meta row every isolate shares. fetch-job-posting, the
 * scanner's "Job URL" tab, read a Lever posting through the same API with no
 * slot at all: two callers of one paced host, one of them paced. The legal
 * ledger makes Lever clear only once every caller of a paced host is on the gate.
 *
 * THE PROPERTY.
 *   - job-board's shipped hostSlot and fetch-job-posting's readPosting, wired as
 *     index.ts wires it, run together on one clock over one job_board_meta
 *     table through the real metaGateStore: no two requests to the Lever API
 *     start less than 1,000 ms apart, and the row status.pacing reads counts
 *     every request either function sent (job-board/index.ts is not edited:
 *     both write the same host_gate row);
 *   - a slot not reached in time is answered busy and nothing is sent to the
 *     paced host;
 *   - the shipped bundle takes the slot (one read leaves the row) and, with the
 *     row held, sends nothing to the API host;
 *   - by code, with LINE-LEADING comments stripped and nothing else: every file
 *     that names a paced host is a gated caller or an exception pinned here
 *     with its reason, every raw fetch in job-board is the gated one, a call to
 *     job-board itself or a pinned exception, and no host job-board paces is one
 *     fetch-job-posting may ask without the gate, in any spelling its fence
 *     admits (a trailing dot, capitals, an encoded dot). A new caller fails here
 *     until it takes the gate or is named.
 *
 * TEETH: the same two callers with fetch-job-posting ungated fail the gap and
 * the count; a planted caller in a string, a packed catalogue entry or a shell
 * line is found while the same host in a line-leading comment is not; an
 * unclassified fetch and a shadowed self-URL are caught; a SQL caller through
 * pg_net is caught; an iCIMS tenant on the vendor's own subdomain would be
 * reachable ungated; a gate that judges a link's host as spelled sends a paced
 * host written with a trailing dot (the review of 2026-11-18 found that build).
 */
import { describe, expect, it, vi } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { awaitHostSlot, HOST_DELAY_MS, hostDelayOf, metaGateStore, pacingOf, type GateDeps, type GateStats } from "../../supabase/functions/_shared/host-gate";
import { pacedFetch, slotDeps, SLOT_WAIT_MS, type Send } from "../../supabase/functions/fetch-job-posting/extract";
import { readPosting } from "../../supabase/functions/fetch-job-posting/handler";
import { checkFetchUrl, vendorOfHost } from "../../supabase/functions/fetch-job-posting/hosts";
import { FETCH_DEADLINE_MS } from "../../supabase/functions/fetch-job-posting/net-guard";
import { JOB_SOURCES } from "../../supabase/functions/job-board/sources";
import { compile, fnSource } from "./helpers/lift-index";
import { FakeDb, loadEdgeHandler } from "./helpers/edge-harness";
import { buildIsAtLeast } from "./helpers/fn-build";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const ROOT = resolve(__dirname, "../..");
const PUBLIC_V4 = "151.101.1.69";
const UUID = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";
const LEVER_API = "https://api.lever.co";
const POSTING_LINK = `https://jobs.lever.co/acme/${UUID}`;
const POSTING_API = `${LEVER_API}/v0/postings/acme/${UUID}?mode=json`;
const BOARD_FEED = `${LEVER_API}/v0/postings/acme?mode=json`;
const BODY = "<p>We are hiring a payroll analyst to own multi-state payroll, quarterly filings and year-end reconciliation.</p><ul><li>Partner with HR on audits and controls</li><li>Five years of payroll experience and strong spreadsheet skills</li></ul><p>Hybrid in Austin, Texas.</p>";
const LEVER_JSON = JSON.stringify({ text: "Payroll Analyst", description: BODY });
const LD_PAGE = `<html><head><script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "JobPosting", title: "Payroll Analyst", hiringOrganization: { "@type": "Organization", name: "Acme" }, description: BODY })}</script></head><body>nav</body></html>`;
const asJson = { headers: { "content-type": "application/json" } };
const asHtml = { headers: { "content-type": "text/html" } };

type Start = { who: "job-board" | "fetch-job-posting"; at: number };
type MetaRow = { k: string; v: GateStats; updated_at?: string };

// ─────────────────────────────────────────────────────────────────────────────
// Two callers on one clock and one table.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * job-board's shipped hostSlot (lifted from index.ts, its own gate deps) and
 * fetch-job-posting's readPosting (pacedFetch over slotDeps over metaGateStore,
 * as index.ts builds it), on vitest's clock, over one FakeDb job_board_meta.
 * `gated: false` hands readPosting the raw send: the TEETH run.
 */
async function twoCallers(gated: boolean) {
  const T0 = Date.parse("2026-11-19T00:00:00.000Z");
  vi.useFakeTimers({ now: T0, toFake: ["Date", "setTimeout", "clearTimeout"] });
  try {
    const db = new FakeDb({ job_board_meta: ["k"] });
    const starts: Start[] = [];
    const pages: number[] = [];
    const scope: Record<string, unknown> = { hostDelayOf, awaitHostSlot, metaGateStore, icimsDelay: () => undefined, gateDeps: null, db: () => db };
    const hostSlot = (await compile(fnSource("hostSlot"), "return hostSlot;")(scope)) as (u: string) => Promise<boolean>;
    // fetchWithTimeout sends only what hostSlot admits (a-stated-crawl-delay-holds-across-every-lane runs it).
    const boardRead = async (u: string) => { const ok = await hostSlot(u); if (ok) starts.push({ who: "job-board", at: Date.now() - T0 }); return ok; };

    const raw: Send = async (url) => {
      if (new URL(url).host === "api.lever.co") { starts.push({ who: "fetch-job-posting", at: Date.now() - T0 }); return new Response(LEVER_JSON, asJson); }
      pages.push(Date.now() - T0);
      return new Response(LD_PAGE, asHtml);
    };
    let gate: GateDeps | null = null;
    const send = gated ? pacedFetch(raw, () => (gate ??= slotDeps(metaGateStore(db)))) : raw;
    const postingRead = () => readPosting(new URL(POSTING_LINK), "lever", { fetch: send, resolve: async () => [PUBLIC_V4] });

    const jobs: Array<Promise<unknown>> = [];
    const at = (ms: number, f: () => Promise<unknown>) => jobs.push(new Promise((r) => setTimeout(() => r(f()), ms)));
    for (let i = 0; i < 3; i++) at(0, () => boardRead(BOARD_FEED)); // a board visit's burst
    at(300, postingRead); // a person pastes a link mid-burst
    at(10_000, postingRead); // and another while the gate is idle
    at(10_200, () => boardRead(BOARD_FEED)); // job-board's next read, just after it
    let settled = false;
    const all = Promise.all(jobs).then((v) => { settled = true; return v; });
    for (let i = 0; i < 400 && !settled; i++) await vi.advanceTimersByTimeAsync(100);
    if (!settled) throw new Error("the two callers never finished on the fake clock");
    const outcomes = await all;
    const rows = db.rows("job_board_meta") as MetaRow[];
    return { starts, pages, outcomes, pacing: pacingOf(rows), boardOk: outcomes.filter((o) => typeof o === "boolean") as boolean[], reads: outcomes.filter((o) => typeof o === "object") as Array<{ ok: boolean; source?: string }> };
  } finally {
    vi.useRealTimers();
  }
}

const gapsOf = (starts: Start[]) => {
  const t = starts.map((s) => s.at).sort((a, b) => a - b);
  return t.slice(1).map((x, i) => x - t[i]);
};

describe("two callers, one slot: job-board's hostSlot and fetch-job-posting's read share the Lever row", () => {
  it("no two Lever API requests start less than 1,000 ms apart, and the pacing record counts both functions' reads", async () => {
    const r = await twoCallers(true);
    expect(r.boardOk).toEqual([true, true, true, true]);
    expect(r.reads.every((o) => o.ok)).toBe(true);
    const fjp = r.starts.filter((s) => s.who === "fetch-job-posting");
    const board = r.starts.filter((s) => s.who === "job-board");
    expect(board).toHaveLength(4);
    expect(fjp.length).toBeGreaterThanOrEqual(1);
    expect(Math.min(...gapsOf(r.starts))).toBeGreaterThanOrEqual(1_000);
    // The idle-gate read went at once, and job-board's read 200 ms later waited out its slot: the gate job-board
    // reads saw fetch-job-posting's request.
    expect(fjp.map((s) => s.at)).toContain(10_000);
    expect(board.at(-1)!.at).toBeGreaterThanOrEqual(11_000);
    // A posting read whose API slot was not reached was answered from the posting's own page, never the API ungated.
    expect(fjp.length + r.pages.length).toBe(2);
    // status.pacing (pacingOf over job_board_meta's host_gate rows) counts every request either function sent.
    expect(Object.keys(r.pacing)).toEqual(["api.lever.co"]);
    expect(r.pacing["api.lever.co"].reads).toBe(r.starts.length);
    expect(r.pacing["api.lever.co"].minGapMs).toBeGreaterThanOrEqual(1_000);
  });

  it("TEETH: the same two callers with fetch-job-posting ungated break the gap, and the record misses its reads", async () => {
    const r = await twoCallers(false);
    expect(Math.min(...gapsOf(r.starts))).toBeLessThan(1_000);
    expect(r.pacing["api.lever.co"].reads).toBeLessThan(r.starts.length);
    expect(r.pacing["api.lever.co"].reads).toBe(r.starts.filter((s) => s.who === "job-board").length);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// A deferred slot.
// ─────────────────────────────────────────────────────────────────────────────

/** A gate whose row says the next slot is a minute away: every request is past SLOT_WAIT_MS. */
function heldGate() {
  let asked = 0;
  const store = {
    read: async () => ({ stamp: "s1", v: { next_at: new Date(Date.now() + 60_000).toISOString() } as GateStats }),
    create: async () => false,
    take: async () => false,
  };
  const deps = slotDeps(store);
  return { gate: () => { asked++; return deps; }, asked: () => asked };
}

describe("a slot not reached in time is answered busy: nothing is sent to the paced host", () => {
  it("both Lever API hosts answer 429 x-rb-gate: deferred, unsent; an unpaced host is sent without asking the gate", async () => {
    const sent: string[] = [];
    const raw: Send = async (u) => { sent.push(u); return new Response("{}", asJson); };
    const held = heldGate();
    const f = pacedFetch(raw, held.gate);
    for (const u of [POSTING_API, `https://api.eu.lever.co/v0/postings/acme/${UUID}?mode=json`]) {
      const r = await f(u, {});
      expect([r.status, r.headers.get("x-rb-gate")]).toEqual([429, "deferred"]);
    }
    expect(sent).toEqual([]);
    expect(held.asked()).toBe(2);
    expect((await f("https://boards-api.greenhouse.io/v1/boards/acme/jobs/1?questions=false", {})).status).toBe(200);
    expect([sent, held.asked()]).toEqual([["https://boards-api.greenhouse.io/v1/boards/acme/jobs/1?questions=false"], 2]);
  });

  it("a slot admitted after the fetch's own deadline has passed sends nothing either", async () => {
    const sent: string[] = [];
    const f = pacedFetch(async (u) => { sent.push(u); return new Response("{}"); }, () => slotDeps(null));
    const ctrl = new AbortController();
    ctrl.abort();
    expect((await f(POSTING_API, { signal: ctrl.signal })).status).toBe(429);
    expect(sent).toEqual([]);
  });

  it("through readPosting: a held slot reads the posting's own page; a pasted API link is refused with nothing sent", async () => {
    const sent: string[] = [];
    const raw: Send = async (u) => { sent.push(u); return new URL(u).host === "jobs.lever.co" ? new Response(LD_PAGE, asHtml) : new Response(LEVER_JSON, asJson); };
    const fetch = pacedFetch(raw, heldGate().gate);
    const viaPage = await readPosting(new URL(POSTING_LINK), "lever", { fetch, resolve: async () => [PUBLIC_V4] });
    expect([viaPage.ok, viaPage.ok && viaPage.source, sent]).toEqual([true, "json_ld", [POSTING_LINK]]);
    sent.length = 0;
    const pasted = await readPosting(new URL(POSTING_API), "lever", { fetch, resolve: async () => [PUBLIC_V4] });
    expect([pasted.ok, sent]).toEqual([false, []]);
  });

  it("a paced host spelled with a trailing dot, in capitals or on a port of its own is judged by its bare name: held, nothing is sent", async () => {
    const sent: string[] = [];
    const raw: Send = async (u) => { sent.push(u); return new Response(LEVER_JSON, asJson); };
    const held = heldGate();
    const f = pacedFetch(raw, held.gate);
    const spelled = [
      `https://api.lever.co./v0/postings/acme/${UUID}?mode=json`,
      `https://API.LEVER.CO./v0/postings/acme/${UUID}?mode=json`,
      `https://api.eu.lever.co./v0/postings/acme/${UUID}?mode=json`,
      `https://api.lever.co../v0/postings/acme/${UUID}?mode=json`,
      `https://api.lever.co%2E/v0/postings/acme/${UUID}?mode=json`,
      `https://api.lever.co:8443/v0/postings/acme/${UUID}?mode=json`,
    ];
    for (const u of spelled) expect([u, (await f(u, {})).headers.get("x-rb-gate")]).toEqual([u, "deferred"]);
    expect(sent).toEqual([]);
    // Five took the gate's turn; the port of its own is answered without one (the table keys no such host).
    expect(held.asked()).toBe(5);
    // TEETH: as spelled, neither host is one the gate's table names, so judged as given they would have been sent.
    expect([hostDelayOf(spelled[0]), hostDelayOf(spelled[5])]).toEqual([null, null]);
  });

  it("an admitted dotted spelling takes the bare host's row and is sent under the bare name", async () => {
    const db = new FakeDb({ job_board_meta: ["k"] });
    const sent: string[] = [];
    const f = pacedFetch(async (u) => { sent.push(u); return new Response(LEVER_JSON, asJson); }, () => slotDeps(metaGateStore(db)));
    expect((await f(`https://api.lever.co./v0/postings/acme/${UUID}?mode=json`, {})).status).toBe(200);
    expect(sent).toEqual([POSTING_API]);
    expect(Object.keys(pacingOf(db.rows("job_board_meta") as MetaRow[]))).toEqual(["api.lever.co"]);
  });

  it("through readPosting: a pasted dotted API link, and a page that redirects to one, send nothing to the API while the slot is held", async () => {
    const sent: string[] = [];
    const dotted = `https://api.eu.lever.co./v0/postings/acme/${UUID}?mode=json`;
    const raw: Send = async (u) => {
      sent.push(u);
      return new URL(u).host === "jobs.lever.co" ? new Response(null, { status: 302, headers: { location: dotted } }) : new Response(LEVER_JSON, asJson);
    };
    const fetch = pacedFetch(raw, heldGate().gate);
    const deps = { fetch, resolve: async () => [PUBLIC_V4] };
    const pasted = await readPosting(new URL(`https://api.lever.co./v0/postings/acme/${UUID}?mode=json`), "lever", deps);
    expect([pasted.ok, sent]).toEqual([false, []]);
    const redirected = await readPosting(new URL(POSTING_LINK), "lever", deps);
    expect([redirected.ok, sent]).toEqual([false, [POSTING_LINK]]);
  });

  it("the wait for a slot leaves the request at least 5 s of its fetch deadline", () => {
    expect(SLOT_WAIT_MS + 5_000).toBeLessThanOrEqual(FETCH_DEADLINE_MS);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// The shipped bundle.
// ─────────────────────────────────────────────────────────────────────────────

const post = (url: string) =>
  new Request("https://h.supabase.co/functions/v1/fetch-job-posting", {
    method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.50" }, body: JSON.stringify({ url }),
  });

describe("the shipped fetch-job-posting bundle", () => {
  it("a Lever read takes its slot on job-board's job_board_meta row; with the row held, nothing reaches the API host", async () => {
    const g = globalThis as Record<string, unknown>;
    const db = new FakeDb({ job_board_meta: ["k"] });
    db.rpcs.check_rate_limit = () => ({ data: true, error: null });
    db.rpcs.job_board_anon_check = () => ({ data: [{ is_allowed: true }], error: null });
    const env: Record<string, string> = { SUPABASE_URL: "https://h.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc-key" };
    const realFetch = globalThis.fetch;
    const sent: string[] = [];
    g.__leverGateDb = db;
    g.Deno = {
      env: { get: (k: string) => env[k] },
      serve: (h: unknown) => { g.__edgeHandler = h; },
      resolveDns: async (_n: string, t: string) => (t === "A" ? [PUBLIC_V4] : []),
    };
    globalThis.fetch = (async (input: string | URL | Request) => {
      const u = input instanceof Request ? input.url : String(input);
      sent.push(u);
      return new URL(u).host === "jobs.lever.co" ? new Response(LD_PAGE, asHtml) : new Response(LEVER_JSON, asJson);
    }) as typeof fetch;
    try {
      const handler = await loadEdgeHandler("fetch-job-posting", {
        "https://esm.sh/@supabase/supabase-js@2": "export function createClient() { return globalThis.__leverGateDb; }",
      });
      const first = await handler(post(POSTING_LINK));
      expect(buildIsAtLeast(first.headers.get("x-fn-build"), "fetch-job-posting", "2026-11-19", 1)).toBe(true);
      expect(await first.json()).toMatchObject({ ok: true, source: "vendor_api" });
      expect(sent).toEqual([POSTING_API]);
      const rows = db.rows("job_board_meta") as MetaRow[];
      expect(pacingOf(rows)).toEqual({ "api.lever.co": { reads: 1, minGapMs: null, since: expect.any(String) } });

      // job-board holds the next slot for a minute: the read goes to the posting's own page.
      const row = rows.find((r) => r.k === "host_gate:api.lever.co")!;
      row.v = { ...row.v, next_at: new Date(Date.now() + 60_000).toISOString() };
      row.updated_at = new Date().toISOString();
      sent.length = 0;
      const second = await handler(post(POSTING_LINK));
      expect(await second.json()).toMatchObject({ ok: true, source: "json_ld" });
      expect(sent).toEqual([POSTING_LINK]);

      // A pasted API link has no page to fall back to: refused, nothing sent.
      sent.length = 0;
      const third = await handler(post(POSTING_API));
      expect(await third.json()).toMatchObject({ ok: false });
      expect(sent).toEqual([]);
      // The same link with the API host spelled with a trailing dot, which the host list admits: refused, nothing sent.
      const fourth = await handler(post(`https://api.lever.co./v0/postings/acme/${UUID}?mode=json`));
      expect(await fourth.json()).toMatchObject({ ok: false });
      expect(sent).toEqual([]);
      expect(pacingOf(rows)["api.lever.co"].reads).toBe(1);
    } finally {
      globalThis.fetch = realFetch;
      delete g.Deno;
      delete g.__leverGateDb;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// By code.
// ─────────────────────────────────────────────────────────────────────────────

const PACED = Object.keys(HOST_DELAY_MS);
const SCAN_ROOTS = ["supabase", "scripts", "worker", "src"];
const SCANNED = /\.(ts|tsx|js|mjs|cjs|sh|py|sql)$/;
type Style = "c" | "hash" | "sql";
const styleOf = (f: string): Style => (/\.(sh|py)$/.test(f) ? "hash" : f.endsWith(".sql") ? "sql" : "c");

/**
 * The text with LINE-LEADING comments gone and nothing else. A mid-line `//`
 * or `#` is as often inside a URL or a string as it starts a comment, so it
 * stays: a stray hit there fails loudly, a stripped URL would pass silently.
 */
function leadingCommentsGone(src: string, style: Style): string {
  const out: string[] = [];
  let inBlock = false;
  for (const line of src.split("\n")) {
    const t = line.trimStart();
    if (inBlock) {
      const end = line.indexOf("*/");
      if (end < 0) { out.push(""); continue; }
      inBlock = false;
      out.push(line.slice(end + 2));
      continue;
    }
    const lineComment = style === "hash" ? t.startsWith("#") && !t.startsWith("#!") : style === "sql" ? t.startsWith("--") : t.startsWith("//");
    if (lineComment) { out.push(""); continue; }
    if (style !== "hash" && t.startsWith("/*")) {
      const end = t.indexOf("*/", 2);
      if (end < 0) { inBlock = true; out.push(""); continue; }
      out.push(t.slice(end + 2));
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

/** The paced hosts a file's code names. The packed catalogue separates fields with escapes, so those read as spaces. */
function namedHosts(code: string): string[] {
  const flat = code.replace(/\\[nrtv]/g, " ");
  return PACED.filter((h) => new RegExp(`(?<![A-Za-z0-9.-])${h.replace(/\./g, "\\.")}(?![A-Za-z0-9-])`, "i").test(flat));
}

function* filesUnder(dir: string): Generator<string> {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* filesUnder(p);
    else if (SCANNED.test(name)) yield p;
  }
}

let scanned: { named: Record<string, string[]>; code: Record<string, string>; files: number } | null = null;
function scan() {
  if (scanned) return scanned;
  const named: Record<string, string[]> = {};
  const code: Record<string, string> = {};
  let files = 0;
  for (const root of SCAN_ROOTS) {
    for (const f of filesUnder(join(ROOT, root))) {
      const rel = relative(ROOT, f);
      if (rel.startsWith("src/test/")) continue;
      files++;
      const c = leadingCommentsGone(readFileSync(f, "utf8"), styleOf(f));
      const hit = namedHosts(c);
      if (hit.length) { named[rel] = hit; code[rel] = c; }
    }
  }
  return (scanned = { named, code, files });
}

type Pin = { hosts: string[]; why: string };

/** Ways one host can be spelled in a link or a redirect: as catalogued, in capitals, with trailing dots, an encoded or ideographic dot, a port. */
const spellingsOf = (h: string) => [h, h.toUpperCase(), `${h}.`, `${h.toUpperCase()}.`, `${h}..`, `${h}%2E`, `${h}\u3002`, `${h}:443`, `${h}.:443`, `${h}:8443`];

/** Whether fetch-job-posting's fence (checked on every hop) lets a request go to this spelling. */
function admits(spelling: string): boolean {
  try { return checkFetchUrl(new URL(`https://${spelling}/v0/x`)).ok === true; } catch { return false; }
}

/** The admitted spellings of `hosts` that `wrap` sends while the gate's row holds the next slot a minute out. */
async function sentWhileHeld(wrap: (send: Send, gate: () => GateDeps) => Send, hosts: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const s of hosts.flatMap(spellingsOf).filter((x) => admits(x))) {
    const sent: string[] = [];
    await wrap(async (u) => { sent.push(u); return new Response("{}"); }, heldGate().gate)(new URL(`https://${s}/v0/x`).toString(), {});
    if (sent.length) out.push(s);
  }
  return out;
}
const LEVER_BOTH = ["api.lever.co", "api.eu.lever.co"];

/** Edge code that builds a request to a paced host, each proven on the gate by a test that runs it. */
const GATED: Record<string, Pin> = {
  "supabase/functions/_shared/host-gate.ts": { hosts: PACED, why: "the gate itself: the table of stated delays" },
  "supabase/functions/job-board/normalize.ts": { hosts: LEVER_BOTH, why: "leverApi; job-board sends through fetchWithTimeout, which takes hostSlot first (run above and in a-stated-crawl-delay-holds-across-every-lane)" },
  "supabase/functions/fetch-job-posting/extract.ts": { hosts: LEVER_BOTH, why: "the Lever plan; the shipped handler sends through pacedFetch (the bundle above)" },
};

/** Edge code that names a paced host and sends nothing itself (asserted: no fetch call in its code). */
const NAMES_ONLY: Record<string, Pin> = {
  "supabase/functions/fetch-job-posting/hosts.ts": { hosts: LEVER_BOTH, why: "the fetcher's host list admits; every request it admits goes through pacedFetch" },
  "supabase/functions/job-board/sources.ts": { hosts: ["careers.84lumber.com", "careers.petsmart.com", "careers.aarp.org"], why: "catalogue tokens, read through fetchWithTimeout" },
  "supabase/functions/job-board/employer-aliases.ts": { hosts: ["careers.84lumber.com"], why: "an employer's board token, for its name" },
  "supabase/functions/job-board/vendor-canary.ts": { hosts: ["careers.84lumber.com"], why: "the canary's reference board, read through job-board's own fetch path" },
  "supabase/functions/layoff-filings/board-sources.ts": { hosts: ["careers.84lumber.com", "careers.petsmart.com", "careers.aarp.org"], why: "a byte copy of the catalogue, read for names; layoff-filings asks no board" },
  "supabase/functions/layoff-filings/board-employer-aliases.ts": { hosts: ["careers.84lumber.com"], why: "a byte copy of the aliases, read for names" },
};

/**
 * THE CURRENT EXCEPTIONS: tools run by hand on the Mac. The gate's row lives
 * in the production database, which no Mac tool writes, so these pace
 * themselves or do not.
 */
const OFF_EDGE: Record<string, Pin> = {
  "scripts/discovery/ats-move-detector.mjs": { hosts: ["api.lever.co"], why: "the move detector's one feed read per carried Lever board, robots first, 1.6 s or the Crawl-delay from the end of the last response, stopped at a 429" },
  "scripts/employer-reads.mjs": { hosts: LEVER_BOTH, why: "one GET per posting it is asked about, retried once after 1.5 s" },
  "scripts/mill-screen-all.mjs": { hosts: LEVER_BOTH, why: "one list read per Lever board screened, boards 250 ms apart plus the read: can fall under the stated 1 s" },
  "scripts/verify-all.mjs": { hosts: LEVER_BOTH, why: "the census probe: one feed read per Lever token, curl with its own retries, not on politeSlot" },
  "scripts/verify-deploy.sh": { hosts: ["api.lever.co"], why: "the verify run's one feed read per named Lever board" },
  "scripts/verify-deploy.d/89-job-board-ingest.sh": { hosts: ["api.lever.co"], why: "the verify run's one feed read per named Lever board" },
  "scripts/verify-deploy.d/99zzzz-board-fields.sh": { hosts: ["api.lever.co"], why: "one posting read, after a 1.2 s sleep" },
  "scripts/verify-deploy.d/99zzzzzzzz-board-103.sh": { hosts: ["api.lever.co"], why: "reads our own status.pacing for the host; sends nothing to Lever" },
  "scripts/verify-deploy.d/99zzzzzzzz-board-104.sh": { hosts: ["api.lever.co"], why: "reads our own status.pacing for the host (LV1) and lists it among the carried hosts it never re-reads; sends nothing to Lever" },
};

const sameOrder = (hosts: string[]) => PACED.filter((h) => hosts.includes(h));
const pinnedMap = () => Object.fromEntries(
  Object.entries({ ...GATED, ...NAMES_ONLY, ...OFF_EDGE }).map(([f, p]): [string, string[]] => [f, sameOrder(p.hosts)]).sort(([a], [b]) => a.localeCompare(b)),
);

/** A raw `fetch(` call, by its enclosing top-level declaration and its first argument. */
type RawFetch = { file: string; top: string; arg: string; kind: "gated" | "self" | "unknown" };
const SELF_URL = "`${Deno.env.get(\"SUPABASE_URL\")}/functions/v1/job-board`";

/**
 * Every raw fetch call in a source: inside fetchWithTimeout (which takes
 * hostSlot first) is gated; a first argument whose nearest declaration in an
 * enclosing scope is job-board's own URL is a call to itself; anything else is
 * unknown and must be pinned.
 */
function rawFetches(file: string, src: string): RawFetch[] {
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.ES2022, true);
  const out: RawFetch[] = [];
  const decls: ts.VariableDeclaration[] = [];
  const collect = (n: ts.Node) => { if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name)) decls.push(n); ts.forEachChild(n, collect); };
  collect(sf);
  const scopeOf = (n: ts.Node): ts.Node => { let p = n.parent; while (p && !ts.isBlock(p) && !ts.isSourceFile(p)) p = p.parent; return p ?? sf; };
  const encloses = (outer: ts.Node, inner: ts.Node) => inner.getStart(sf) >= outer.getStart(sf) && inner.getEnd() <= outer.getEnd();
  const selfAddressed = (call: ts.CallExpression): boolean => {
    const a = call.arguments[0];
    if (!a || !ts.isIdentifier(a)) return false;
    const seen = decls
      .filter((d) => (d.name as ts.Identifier).text === a.text && d.getStart(sf) < call.getStart(sf) && encloses(scopeOf(d), call))
      .sort((x, y) => y.getStart(sf) - x.getStart(sf))[0];
    return !!seen?.initializer && seen.initializer.getText(sf) === SELF_URL;
  };
  for (const st of sf.statements) {
    const top = ts.isFunctionDeclaration(st) ? st.name?.text ?? "?" : ts.isVariableStatement(st) ? st.declarationList.declarations.map((d) => d.name.getText(sf)).join(",") : ts.SyntaxKind[st.kind];
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "fetch") {
        const arg = n.arguments[0]?.getText(sf) ?? "";
        out.push({ file, top, arg, kind: top === "fetchWithTimeout" ? "gated" : selfAddressed(n) ? "self" : "unknown" });
      }
      ts.forEachChild(n, visit);
    };
    visit(st);
  }
  return out;
}

/** The raw fetches in job-board that take no slot and may reach a paced host: THE CURRENT EXCEPTION, by key. */
const JOB_BOARD_UNGATED: Record<string, string> = {
  "index.ts|handleRequest|`https://${host}/`":
    "the host sweep HEADs each apply host's root once per sweep cycle without a slot; an apply host can be a paced iCIMS custom domain. job-board/index.ts is not this lane's file: raised for the next job-board build",
};

describe("by code: every caller of a paced host is on the gate or named here", () => {
  it("every file whose code names a paced host is gated, names only, or a pinned off-edge exception, and every pin still holds", () => {
    const { named, files } = scan();
    expect(files).toBeGreaterThan(1_000);
    expect(PACED).toEqual(expect.arrayContaining(LEVER_BOTH));
    const found = Object.fromEntries(Object.entries(named).filter(([f]) => styleOf(f) !== "sql").sort(([a], [b]) => a.localeCompare(b)));
    expect(found).toEqual(pinnedMap());
  });

  it("a names-only edge file sends nothing itself", () => {
    const { code } = scan();
    for (const f of Object.keys(NAMES_ONLY)) expect([f, /(^|[^.\w$])fetch\s*\(/.test(code[f] ?? "")]).toEqual([f, false]);
  });

  it("SQL names a paced host only as evidence: no migration that names one calls pg_net", () => {
    const { named, code } = scan();
    const sql = Object.keys(named).filter((f) => styleOf(f) === "sql");
    expect(sql.length).toBeGreaterThan(0);
    expect(sql.filter((f) => /\bnet\.http_|\bhttp_(get|post)\s*\(/i.test(code[f]))).toEqual([]);
  });

  it("every raw fetch in job-board is the gated one, a call to job-board itself, or the pinned exception", () => {
    const dir = join(ROOT, "supabase/functions/job-board");
    const all = readdirSync(dir).filter((n) => n.endsWith(".ts")).flatMap((n) => rawFetches(n, readFileSync(join(dir, n), "utf8")));
    expect(all.filter((c) => c.kind === "gated")).toEqual([{ file: "index.ts", top: "fetchWithTimeout", arg: "url", kind: "gated" }]);
    expect(all.filter((c) => c.kind === "self").length).toBeGreaterThan(10);
    const unknown = all.filter((c) => c.kind === "unknown").map((c) => `${c.file}|${c.top}|${c.arg}`);
    expect(unknown.sort()).toEqual(Object.keys(JOB_BOARD_UNGATED).sort());
  });

  it("fetch-job-posting's one raw fetch is the send pacedFetch wraps (and the resolver's fixed DNS host)", () => {
    const dir = join(ROOT, "supabase/functions/fetch-job-posting");
    const all = readdirSync(dir).filter((n) => n.endsWith(".ts")).flatMap((n) => rawFetches(n, readFileSync(join(dir, n), "utf8")));
    expect(all.map((c) => `${c.file}|${c.top}|${c.arg}`)).toEqual(["index.ts|fetchImpl|url"]);
  });

  it("no host job-board paces, in any spelling the fence admits, is one fetch-job-posting may ask without the gate", async () => {
    const icims = JOB_SOURCES.filter((s) => s.source === "icims").map((s) => s.token.toLowerCase());
    expect(icims.length).toBeGreaterThan(0);
    const hosts = [...PACED, ...icims];
    const admitted = hosts.flatMap(spellingsOf).filter((s) => admits(s));
    // The fence forgives a trailing dot and capitals, so those spellings reach the fetch: the line after this one is not vacuous.
    expect(admitted).toEqual(expect.arrayContaining([...LEVER_BOTH, "api.lever.co.", "API.LEVER.CO.", "api.eu.lever.co.", "api.lever.co%2E"]));
    expect(await sentWhileHeld(pacedFetch, hosts)).toEqual([]);
    // TEETH: a gate that judges the URL as given (the build the review of 2026-11-18 caught) sends every dotted spelling.
    const asGiven = (send: Send, gate: () => GateDeps): Send => async (url, init) =>
      !hostDelayOf(url) || (await awaitHostSlot(url, gate())) ? send(url, init) : new Response(null, { status: 429 });
    expect(await sentWhileHeld(asGiven, ["api.lever.co"])).toEqual(["api.lever.co.", "API.LEVER.CO.", "api.lever.co%2E", "api.lever.co\u3002", "api.lever.co.:443"]);
    // TEETH: an iCIMS tenant on the vendor's own subdomain is admitted and unpaced, so a catalogue token of that
    // shape would fail the line above.
    expect([vendorOfHost("acme.icims.com"), hostDelayOf("https://acme.icims.com/")]).toEqual(["icims", null]);
    expect(await sentWhileHeld(pacedFetch, ["acme.icims.com"])).toContain("acme.icims.com");
  });
});

describe("TEETH: the scanner and the classifier can fail", () => {
  it("a host in code, a string, a packed catalogue entry or a shell line is found; the same host in a line-leading comment is not", () => {
    const c = (s: string) => namedHosts(leadingCommentsGone(s, "c"));
    expect(c("// https://api.lever.co/v0/postings/a\nconst a = 1;")).toEqual([]);
    expect(c("/*\n * https://api.lever.co/v0\n */\nconst a = 1;")).toEqual([]);
    expect(c('const u = "https://api.lever.co/v0/postings/a"; // a URL a comment-stripper would cut')).toEqual(["api.lever.co"]);
    expect(c("const a = 1; // api.eu.lever.co")).toEqual(["api.eu.lever.co"]);
    expect(c('...u("84 Lumber\\v14\\vcareers.84lumber.com\\nAARP\\v14\\vcareers.aarp.org"),')).toEqual(["careers.84lumber.com", "careers.aarp.org"]);
    // Board .126's spelling: a template literal with a raw line break between boards and a raw U+000B between fields.
    expect(c("...u(`84 Lumber\u000b14\u000bcareers.84lumber.com\nAARP\u000b14\u000bcareers.aarp.org`),")).toEqual(["careers.84lumber.com", "careers.aarp.org"]);
    expect(c('const x = "myapi.lever.co";')).toEqual([]);
    expect(namedHosts(leadingCommentsGone('# curl https://api.lever.co/v0\ncurl -s "https://api.lever.co/v0/postings/x"', "hash"))).toEqual(["api.lever.co"]);
    expect(namedHosts(leadingCommentsGone("-- https://api.lever.co\nSELECT net.http_get('https://api.lever.co/v0');", "sql"))).toEqual(["api.lever.co"]);
  });

  it("an unclassified fetch and a shadowed self-URL are unknown; job-board's own URL in scope is self", () => {
    const kinds = (src: string) => rawFetches("x.ts", src).map((c) => c.kind);
    expect(kinds("function a(u: string) { return fetch(u); }")).toEqual(["unknown"]);
    expect(kinds(`function b() { const url = ${SELF_URL}; return fetch(url, {}); }`)).toEqual(["self"]);
    expect(kinds(`function c() { const url = ${SELF_URL}; if (x) { const url = pick(); fetch(url); } }`)).toEqual(["unknown"]);
    expect(kinds("async function fetchWithTimeout(url: string) { return fetch(url); }")).toEqual(["gated"]);
  });
});
