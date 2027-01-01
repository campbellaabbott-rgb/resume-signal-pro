// @vitest-environment node
/**
 * THE BOARD .104 CATALOGUE CARRIES THE MANIFEST (job-board 2026-09-09.104; src/test/fixtures/board-104-manifest.json).
 *
 * The owner asked on 2026-11-19 for every job that needs nobody's permission. Board .104's catalogue is .103's
 * 44,163 boards plus exactly the M-104 manifest, revised with the reads of 2026-11-19:
 *
 *  - C1 and A1: thirty-two boards follow their employer onto Ashby in place (the thirty .103 held for the
 *    owner's OD14(b), and Whoop and Qonto off Lever); each old key joins RETIRED_TWIN_KEYS.
 *  - Twenty-nine appends after .103's last board, so no board's place moves: the five Workable recruitment
 *    firms back as labelled agencies (C3, OD1), seven employers from the registers (C4), Lyzr on its own host
 *    (C6), Radfield Home Care and Vår Omtanke, the eleven AI-startup boards row A held (C2) and three Ashby
 *    boards whose names carry a space (C5). The boards that need no Ashby gate come first, the conditional
 *    two last, so any split is a cut from the end.
 *  - C7 names four boards as their employers print them; C8 retires ApexFocusGroup's Workable twin of
 *    bamboohr:afg; A2 prunes Kraken's old Lever board (carried as ashby:kraken.com). A3's four empty boards
 *    stay until a second read at the freeze.
 *
 * Every board newly read on Ashby rides only while the Ashby gate is open (helpers/ashby-gate.ts): the
 * owner's OD14-ASHBY answer is in the ledger, and no function makes the robots-disallowed form request. On
 * this branch the shared reader still makes it until main's lane SH stop is merged in; that one assertion
 * is the merge's precondition, and it names what keeps the gate shut.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JOB_SOURCES as LIVE_SOURCES, type JobSource } from "../../supabase/functions/job-board/sources";
import { as110, twins110 } from "./helpers/board-111-demand";
import { EMPLOYER_ALIASES } from "../../supabase/functions/job-board/employer-aliases";
import { codeOf } from "./helpers/strip-comments";
import { ashbyGate, newAshbyBoards } from "./helpers/ashby-gate";
import { as103, LEFT_104, M104 } from "./helpers/board-104-manifest";
import { as121 } from "./board-1230/as121";
import { as122, twins122 } from "./board-1230/as122";
import { as123, twins123 } from "./board-1230/as123";
import { as124 } from "./board-1230/as124";
import { as126 } from "./board-1230/as126";
import { as127 } from "./board-1230/as127";
import { as128 } from "./board-1230/as128";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const key = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
const tokenOf = (k: string) => k.slice(k.indexOf(":") + 1);
/** The catalogue as .104-.110 left it: .111's demand adds undone (helpers/board-111-demand.ts). */
const JOB_SOURCES = as110(as121(as122(as123(as124(as126(as127(as128(LIVE_SOURCES))))))));
const KEYS = JOB_SOURCES.map(key);
const HAS = new Set(KEYS);
const BY_KEY = new Map(JOB_SOURCES.map((s) => [key(s), s] as [string, JobSource]));
const INDEX = codeOf(read("supabase/functions/job-board/index.ts"));
const TWINS = twins110(twins122(twins123(JSON.parse(`[${/const RETIRED_TWIN_KEYS: readonly string\[\] = \[([^\]]*)\];/.exec(INDEX)?.[1] ?? ""}]`) as string[])));
const BOARDS_103 = as103(JOB_SOURCES.map((s) => ({ key: key(s), name: s.name })));

describe("the catalogue is .103's plus the manifest", () => {
  it("44,190 boards, inside the manifest's range, and .104's changes undone give .103's 44,163 ending at its last board", () => {
    expect(JOB_SOURCES.length).toBe(M104.catalogue.after);
    expect(M104.catalogue.after).toBeGreaterThanOrEqual(M104.catalogue.min);
    expect(M104.catalogue.after).toBeLessThanOrEqual(M104.catalogue.max);
    expect(BOARDS_103).toHaveLength(M104.base.catalogSize);
    expect(BOARDS_103[BOARDS_103.length - 1].key).toBe(M104.base.appendedAfter);
    expect(new Set(KEYS).size, "a key is carried twice").toBe(KEYS.length);
  });

  it("the arithmetic: .103 plus the appends less the two that left", () => {
    expect(JOB_SOURCES.length).toBe(M104.base.catalogSize + M104.appended.length - LEFT_104.length);
    expect(M104.appended).toHaveLength(29);
  });
});

describe("the appends", () => {
  it("follow .103's last board in the manifest's order, at the manifest's index, under its name, flags and host", () => {
    const at = KEYS.indexOf(M104.base.appendedAfter);
    expect(KEYS.slice(at + 1)).toEqual(M104.appended.map((a) => a.key));
    for (const a of M104.appended) {
      const s = BY_KEY.get(a.key)!;
      expect(KEYS.indexOf(a.key), a.key).toBe(a.index);
      expect(s.name, a.key).toBe(a.name);
      expect(s.agency === true, `${a.key} agency`).toBe(a.agency === true);
      expect(s.host, `${a.key} host`).toBe(a.host);
    }
  });

  it("any split is a cut from the end: ungated boards first, then the Ashby-gated, then the conditional ones", () => {
    const rank = (a: (typeof M104.appended)[number]) => (a.condition ? 2 : a.ashbyGated ? 1 : 0);
    const ranks = M104.appended.map(rank);
    expect([...ranks].sort((x, y) => x - y)).toEqual(ranks);
    for (const a of M104.appended) expect(a.ashbyGated, a.key).toBe(a.key.startsWith("ashby:"));
    expect(M104.appended.filter((a) => a.condition).map((a) => a.key)).toEqual(["ashby:surveymonkey", "ashby:genspark"]);
  });

  it("each token is new to the catalogue, carried by one vendor only", () => {
    const toks = new Set(BOARDS_103.map((b) => tokenOf(b.key).toLowerCase()));
    for (const a of M104.appended) {
      expect(toks.has(tokenOf(a.key).toLowerCase()), `${a.key} was already carried`).toBe(false);
      expect(JOB_SOURCES.filter((s) => s.token.toLowerCase() === tokenOf(a.key).toLowerCase()).map(key), a.key).toEqual([a.key]);
    }
  });

  it("the five recruitment firms are labelled agencies on Workable, and their two aliases are back", () => {
    const c3 = M104.appended.filter((a) => a.item === "C3");
    expect(c3.map((a) => a.key)).toEqual(["workable:nogigiddy", "workable:weekday-1", "workable:hire-resolve-the-top-recruitment-agency", "workable:mercier-consultancy", "workable:mercier-consultancy-group"]);
    for (const a of c3) expect(BY_KEY.get(a.key)?.agency, a.key).toBe(true);
    for (const al of M104.aliases) {
      expect(EMPLOYER_ALIASES[al.alias], al.alias).toBeDefined();
      expect(read("supabase/functions/job-board/employer-aliases.ts")).toContain(al.line);
    }
  });

  it("each board read on 2026-11-19 was read after its host's robots and answered, and lists 3 or more inside the window unless it waits on that", () => {
    const read1119 = M104.appended.filter((a) => a.reads);
    expect(read1119.map((a) => a.key)).toEqual(expect.arrayContaining(["ashby:mistral.ai", "ashby:Hippocratic AI", "teamtailor:lyzr", "teamtailor:radfieldhomecare", "teamtailor:varomtanke-1636017729"]));
    for (const a of read1119) {
      const r = a.reads!;
      expect(r.read.status, a.key).toBe(200);
      expect(r.robots.length, `${a.key}: no robots read`).toBeGreaterThan(0);
      for (const rb of r.robots) expect(rb.at < r.read.at, `${a.key}: robots after the read`).toBe(true);
      expect(r.inWindow, a.key).toBeLessThanOrEqual(r.total);
      if (r.inWindow < 3) expect(a.condition ?? "", `${a.key} has ${r.inWindow} in the window and no condition`).toMatch(/G3/);
    }
  });

  it("the jobs the reads measured: C2 165 (545 listed), C5 33, Lyzr 5, Radfield 31, Vår Omtanke 10", () => {
    const sum = (item: string, f: "inWindow" | "total") => M104.appended.filter((a) => a.item === item && a.reads).reduce((n, a) => n + a.reads![f], 0);
    expect([sum("C2", "inWindow"), sum("C2", "total"), sum("C5", "inWindow")]).toEqual([165, 545, 33]);
    const w = (k: string) => M104.appended.find((a) => a.key === k)!.reads!.inWindow;
    expect([w("teamtailor:lyzr"), w("teamtailor:radfieldhomecare"), w("teamtailor:varomtanke-1636017729")]).toEqual([5, 31, 10]);
  });

  it("what was left out stays out: Lindy (robots), 8090 (404), Artificial Analysis (G3)", () => {
    for (const k of ["teamtailor:lindy", "ashby:8090", "ashby:artificialanalysis"]) {
      expect(M104.notAdded.map((n) => n.key), k).toContain(k);
      expect(HAS.has(k), k).toBe(false);
    }
  });
});

describe("the repoints, renames and removals", () => {
  it("each repoint's new key sits where its record was, under the manifest's name, and its old key is gone", () => {
    expect(M104.repointed).toHaveLength(32);
    for (const r of M104.repointed) {
      const shift = LEFT_104.filter(([i]) => i < r.index103).length;
      expect(KEYS[r.index103 - shift], r.to).toBe(r.to);
      expect(r.index, r.to).toBe(r.index103 - shift);
      expect(BY_KEY.get(r.to)!.name, r.to).toBe(r.name);
      expect(HAS.has(r.from), `${r.from} is still carried`).toBe(false);
      expect(tokenOf(r.to), "a repoint keeps its token").toBe(tokenOf(r.from));
      expect(r.to.startsWith("ashby:"), r.to).toBe(true);
      expect(r.inWindow, `${r.to}: a repoint needs a posting inside the window`).toBeGreaterThanOrEqual(1);
    }
    expect(M104.repointed.reduce((n, r) => n + r.inWindow, 0), "C1 252 and A1's 63").toBe(252 + 63);
  });

  it("C7's four boards carry their employers' names", () => {
    for (const r of M104.renamed) expect(BY_KEY.get(r.key)?.name, r.key).toBe(r.name);
  });

  it("C8 and A2 leave: afg's Workable twin while bamboohr:afg stays, Kraken's Lever board while its Ashby board stays", () => {
    expect(HAS.has("workable:afg")).toBe(false);
    expect(HAS.has("bamboohr:afg")).toBe(true);
    expect(HAS.has("lever:kraken123")).toBe(false);
    expect(HAS.has("ashby:kraken.com")).toBe(true);
    expect(JOB_SOURCES.some((s) => s.token === "kraken123"), "no vendor still carries kraken123, so the orphan prune takes its rows").toBe(false);
  });

  it("A3's four boards stay until a second empty read at the freeze", () => {
    for (const p of M104.pruneIfDead) expect(HAS.has(p.key), p.key).toBe(true);
  });

  it("RETIRED_TWIN_KEYS ends with .104's: every key that left while another vendor keeps its token", () => {
    expect(TWINS.slice(-M104.retiredTwinKeysAdded.length)).toEqual(M104.retiredTwinKeysAdded);
    const tokens = new Set(JOB_SOURCES.map((s) => s.token));
    const leftWithToken = [...M104.repointed.map((r) => r.from), ...LEFT_104.map(([, k]) => k)].filter((k) => tokens.has(tokenOf(k)));
    expect(new Set(M104.retiredTwinKeysAdded)).toEqual(new Set(leftWithToken));
    for (const k of M104.retiredTwinKeysAdded) expect(HAS.has(k), `${k} is a twin key the catalogue still carries`).toBe(false);
  });

  it("the Workable hold is empty: the five it held are catalogued again", () => {
    expect(M104.workableOversizeHeld).toEqual([]);
    expect(INDEX).toMatch(/const WORKABLE_OVERSIZE_HELD: ReadonlySet<string> = new Set\(\[\]\);/);
  });
});

describe("the Ashby gate", () => {
  const ashbyNow = KEYS.filter((k) => k.startsWith("ashby:")).length;
  const ashby103 = BOARDS_103.filter((b) => b.key.startsWith("ashby:")).length;
  const n = newAshbyBoards({
    ashby102: ashby103,
    ashbyNow,
    leftAshby: LEFT_104.filter(([, k]) => k.startsWith("ashby:")).length,
    repointedTo: M104.repointed.filter((r) => !r.from.startsWith("ashby:")).map((r) => r.to),
    added: M104.appended.map((a) => a.key),
  });

  it("every Ashby board is accounted for: .103's, the thirty-two repoints and the sixteen gated appends", () => {
    expect(n.unaccounted, "an Ashby board the manifest does not account for").toBe(0);
    expect(n.boards).toHaveLength(32 + 16);
  });

  it("no board is new to Ashby while the gate is shut (merge main's lane SH stop to open it)", () => {
    const gate = ashbyGate();
    expect(gate.open ? [] : n.boards.slice(0, 3), `the gate is shut: ${gate.why.join("; ")}`).toEqual([]);
  });
});
