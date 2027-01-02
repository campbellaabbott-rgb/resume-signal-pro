// @vitest-environment node
/**
 * THE TEAMTAILOR, PERSONIO AND RECRUITEE BOARDS EMPLOYERS' OWN SITES NAMED JOIN (job-board 2026-09-09.138,
 * layoff-filings 2027-01-01.3, public-api and agent-mcp 2027-01-01.1; src/test/fixtures/board-1230-free-jobs-search-r13.json).
 *
 * Owner, 2026-12-30: add every board readable without permission. Rounds 2, 5 and 12 scanned employers' own sites
 * (the UK sponsor register, the Department of Labor's H-1B LCA and PERM filers) and recorded 146 that showed a
 * Teamtailor, Personio or Recruitee board, without reading those boards. Free jobs search round 13 read each board
 * once on its vendor's public feed and ships 69:
 *  - appended after .137's last (Cloudywing Technologies), in the fixture's order: 14 packed; 52 Teamtailor boards on
 *    the employer's own host (careers.oatly.com) or a North America tenant host, as object rows with `host` (53 with
 *    the agency below);
 *  - round 12's two token collisions of different employers (Aristotle Capital Management on JazzHR beside
 *    workable:aristotle, Polar IT Services on BambooHR beside ashby:polar) under source-scoped keys with `board`, and
 *    _shared/vendor-boards.ts lists both (public-api and agent-mcp carry it);
 *  - International Recruiting, an executive-search firm, last with the agency label;
 *  - 8 bulk re-publishes wait for the owner; nothing is repointed, renamed or removed, RETIRED_TWIN_KEYS is unchanged;
 *  - three feeds that list another board's postings are left out (the review's live reads): MDPI's group feed over its
 *    carried country boards, Sprintax's tenant inside the carried CluneTech feed, and Adesis, whose postings all sit in
 *    the Universal Display Corporation group feed that joins instead.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { JOB_SOURCES as LIVE } from "../../../supabase/functions/job-board/sources";
import { JOB_SOURCES as COPY_LIVE } from "../../../supabase/functions/layoff-filings/board-sources";
import { SCOPED_BOARDS, vendorBoardOf } from "../../../supabase/functions/_shared/vendor-boards";
import { APPENDED_138, as137 } from "./as137";
import { as128 } from "./as128";
import { CATALOG as CATALOG_LIVE } from "../helpers/catalog";
import { as138 } from "./as138";
import { RAW_TRIGGER, ESCAPED_TRIGGER } from "../../../scripts/job-board-upload-size.mjs";

type Board = {
  key: string; name: string; total: number; inWindow: number | null; more?: boolean; applyHosts: string[]; host?: string; board?: string;
  agency?: boolean; sameDayShare?: string; nameEvidence: string; employers: Array<{ name: string; domain: string; round: string; how: string }>;
};
type Fx = {
  build: string; readOn: string; base: { catalogSize: number; appendedAfter: string };
  requests: Record<string, number>; readAt: { from: string; to: string };
  discovery: { employers: number; hostsStopped429: number; hostsStoppedChallenge: number };
  catalogue: { before: number; appended: number; after: number };
  bytes: { sourcesBefore: number; sourcesAfter: number; uploadBefore: number; uploadAfter: number; trigger: number; escapedUploadBefore: number; escapedUploadAfter: number; escapedTrigger: number };
  repointed: unknown[]; retiredTwinKeysAdded: unknown[]; appended: Board[]; notAdded: Array<{ key: string; why: string; ownerDecides?: boolean }>;
};

/** .138's catalogue: .139 (free jobs search R14) appends after it, undone here (as138.ts). */
const JOB_SOURCES = as138(LIVE);
const COPY = as138(COPY_LIVE);
const CATALOG = as138(CATALOG_LIVE);
const ROOT = resolve(__dirname, "../../..");
const FX = JSON.parse(readFileSync(resolve(ROOT, "src/test/fixtures/board-1230-free-jobs-search-r13.json"), "utf8")) as Fx;
const INDEX = readFileSync(resolve(ROOT, "supabase/functions/job-board/index.ts"), "utf8");
const LAYOFF_INDEX = readFileSync(resolve(ROOT, "supabase/functions/layoff-filings/index.ts"), "utf8");
const FN_BUILD = (fn: string) => /const FN_BUILD = "([^"]+)"/.exec(readFileSync(resolve(ROOT, `supabase/functions/${fn}/index.ts`), "utf8"))?.[1] ?? "";
const key = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const seq = (b: string) => Number(/\.(\d+)$/.exec(b)?.[1]);
const BY_KEY = new Map(JOB_SOURCES.map((s) => [key(s), s]));
const AT137 = as137(LIVE);
/** sha256 of JSON.stringify(JOB_SOURCES) under Deno: .137 (= .133's string, round 12) and .138. */
const DUMP_137 = { boards: 45_399, sha256: "fe531881af3a053ae1bf937f2240f622f5d5a42b94172f6a7a8d2c1339f98f97" };
const DUMP_138 = { boards: 45_468, sha256: "2e0b325eafecc957d57cf77c34ff81cbde488424a0a2470c9771450616791b32" };
const VD = "scripts/verify-deploy.d/99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-freejobs0101r13.sh";
/** The vendors round 13 reads: the three carried feeds, and JazzHR / BambooHR for the two scoped re-reads. */
const READ = /^(teamtailor|personio|recruitee|applytojob\.com|bamboohr\.com) /;
const NEVER = /workday|rippling|workable|smartrecruiters|pinpoint|eightfold|ukg|ultipro|breezy|join\.com|commoncrawl|google|bing/i;

describe(".138 is .137 with the fixture's appends and nothing else", () => {
  it("undone, it is exactly .137's catalogue, and .128's under that", () => {
    expect(AT137.length).toBe(FX.base.catalogSize);
    expect(key(AT137.at(-1)!)).toBe(FX.base.appendedAfter);
    expect(sha(JSON.stringify(AT137))).toBe(DUMP_137.sha256);
    expect(() => as128(LIVE)).not.toThrow();
  });

  it("the whole catalogue decodes to .138's dump, the digest the verify section expects", () => {
    expect(JOB_SOURCES.length).toBe(DUMP_138.boards);
    expect(sha(JSON.stringify(JOB_SOURCES))).toBe(DUMP_138.sha256);
    const vd = readFileSync(resolve(ROOT, VD), "utf8");
    expect(vd).toContain(`VDFJ13_DIGEST=${DUMP_138.sha256.slice(0, 16)}`);
    expect(vd).toContain("board-1230-free-jobs-search-r13.json");
  });

  it("layoff-filings carries the same catalogue", () => {
    expect(sha(JSON.stringify(COPY))).toBe(DUMP_138.sha256);
  });

  it("the builds that ship it", () => {
    expect(FX.build).toBe("2026-09-09.138");
    const built = /const BUILD_VERSION = "([^"]+)"/.exec(INDEX)?.[1] ?? "";
    expect(built.startsWith("2026-09-09.") && seq(built) >= seq(FX.build), built).toBe(true);
    const layoff = /export const BUILD_VERSION = "([^"]+)"/.exec(LAYOFF_INDEX)?.[1] ?? "";
    expect(layoff.startsWith("2027-01-01.") && seq(layoff) >= 3, `layoff-filings ships the copy as ${layoff}`).toBe(true);
    // _shared/vendor-boards.ts moved, so both functions that import it carry a new build.
    expect(FN_BUILD("public-api") >= "public-api.2027-01-01.1", FN_BUILD("public-api")).toBe(true);
    expect(FN_BUILD("agent-mcp") >= "agent-mcp.2027-01-01.1", FN_BUILD("agent-mcp")).toBe(true);
  });

  it("the sizes add up, the catalogue grows, and no key is carried twice", () => {
    expect(JOB_SOURCES.length).toBe(FX.catalogue.after);
    expect(FX.catalogue.before).toBe(FX.base.catalogSize);
    expect(FX.catalogue.before + FX.catalogue.appended).toBe(FX.catalogue.after);
    expect(FX.appended.length).toBe(FX.catalogue.appended);
    expect(APPENDED_138).toEqual(FX.appended.map((a) => a.key));
    expect(new Set(JOB_SOURCES.map((s) => `${s.source}:${s.token.toLowerCase()}`)).size).toBe(JOB_SOURCES.length);
    expect(FX.repointed).toEqual([]);
    expect(FX.retiredTwinKeysAdded).toEqual([]);
  });

  it("the bytes: recorded before and after, and the upload stays under both triggers", () => {
    const now = statSync(resolve(ROOT, "supabase/functions/job-board/sources.ts")).size;
    expect(now, "sources.ts is at least the size the fixture recorded").toBeGreaterThanOrEqual(FX.bytes.sourcesAfter);
    expect(FX.bytes.sourcesAfter).toBeGreaterThan(FX.bytes.sourcesBefore);
    expect(FX.bytes.uploadAfter).toBeGreaterThan(FX.bytes.uploadBefore);
    expect(FX.bytes.uploadAfter).toBeLessThan(FX.bytes.trigger);
    expect(FX.bytes.escapedUploadAfter).toBeLessThan(FX.bytes.escapedTrigger);
    expect(FX.bytes.trigger).toBe(RAW_TRIGGER);
    expect(FX.bytes.escapedTrigger).toBe(ESCAPED_TRIGGER);
  });
});

describe("the appends", () => {
  it("are the last boards, in the fixture's order, under the fixture's names", () => {
    expect(JOB_SOURCES.slice(-FX.appended.length).map(key)).toEqual(FX.appended.map((a) => a.key));
    for (const a of FX.appended) {
      const s = BY_KEY.get(a.key)!;
      expect(s.name, a.key).toBe(a.name);
      expect(s.name.trim(), `${a.key}: no stray space`).toBe(s.name);
      expect(s.name, `${a.key}: no HTML entity in a name`).not.toMatch(/&#|&amp;/);
      const want = ["name", "source", "token", ...(a.host ? ["host"] : []), ...(a.board ? ["board"] : []), ...(a.agency ? ["agency"] : [])].sort();
      expect(Object.keys(s).sort(), `${a.key}: host, board and the agency flag only where the fixture says`).toEqual(want);
      expect(s.host, a.key).toBe(a.host);
      expect(s.board, a.key).toBe(a.board);
    }
  });

  it("each is on a vendor round 13 reads, with roles, and a dated one has a role since 2025-12-31 (the stale gate)", () => {
    for (const a of FX.appended) {
      expect(["teamtailor", "personio", "recruitee", "jazzhr", "bamboohr"], a.key).toContain(a.key.split(":")[0]);
      expect(a.total, a.key).toBeGreaterThan(0);
      if (a.inWindow !== null) expect(a.inWindow, a.key).toBeLessThanOrEqual(a.total);
      expect(a.employers.length, a.key).toBeGreaterThan(0);
      expect(a.nameEvidence.length, a.key).toBeGreaterThan(10);
    }
    // the bulk gate: no dated add has more than half its postings on one day
    for (const a of FX.appended.filter((x) => x.sameDayShare)) {
      const [n, d] = /^(\d+)\/(\d+)/.exec(a.sameDayShare!)!.slice(1).map(Number);
      expect(d < 3 || n / d <= 0.5, `${a.key} ${a.sameDayShare}`).toBe(true);
    }
  });

  it("a Teamtailor board on its own host is read there: a bare hostname, never the vendor's app host or a sandbox", () => {
    const hosted = FX.appended.filter((a) => a.host);
    expect(hosted.length).toBe(53);
    for (const a of hosted) {
      expect(a.key.startsWith("teamtailor:"), a.key).toBe(true);
      expect(a.host, a.key).toMatch(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/);
      expect(a.host, a.key).not.toMatch(/(^|\.)(app|www)\.(na\.|eu\.)?teamtailor\.com$|sandbox|demo/);
    }
  });

  it("a token is never one another vendor carries (the company-key rule), so a hosted board's key is its own", () => {
    const others = new Map<string, string>();
    for (const s of AT137) others.set(s.token.toLowerCase(), key(s));
    for (const a of FX.appended) {
      const t = a.key.slice(a.key.indexOf(":") + 1).toLowerCase();
      expect(others.get(t), `${a.key} collides with ${others.get(t)}`).toBeUndefined();
    }
  });

  it("no Teamtailor add is a second tenant of a carried one (clunetech-sprintax sits inside clunetech's feed), and the three group-feed overlaps are left out", () => {
    const carried = new Set(AT137.filter((s) => s.source === "teamtailor").map((s) => s.token.toLowerCase()));
    for (const a of FX.appended.filter((x) => x.key.startsWith("teamtailor:"))) {
      const t = a.key.slice("teamtailor:".length).toLowerCase();
      const parent = [...carried].find((c) => t.startsWith(`${c}-`) || c.startsWith(`${t}-`));
      expect(parent, `${a.key} shares a tenant with teamtailor:${parent}`).toBeUndefined();
    }
    const out = FX.notAdded.map((n) => n.key);
    for (const k of ["teamtailor:careers.mdpi.com", "teamtailor:clunetech-sprintax.teamtailor.com", "teamtailor:careers.adesisinc.com"]) expect(out, k).toContain(k);
    expect(FX.appended.map((a) => a.key)).not.toContain("teamtailor:mdpi");
  });

  it("the two scoped boards are asked for by their own names, and _shared/vendor-boards.ts lists them", () => {
    const scoped = FX.appended.filter((a) => a.board);
    expect(scoped.map((a) => [a.key, a.board])).toEqual([["jazzhr:aristotle-jazzhr", "aristotle"], ["bamboohr:polar-bamboohr", "polar"]]);
    for (const a of scoped) {
      const [src, tok] = a.key.split(":");
      expect(tok).toBe(`${a.board}-${src}`);
      expect(SCOPED_BOARDS[a.key]).toBe(a.board);
      expect(vendorBoardOf(src, tok)).toBe(a.board);
      // the token the board name would have taken is another employer's, on another vendor
      expect(AT137.some((s) => s.token.toLowerCase() === a.board && s.source !== src), a.key).toBe(true);
    }
  });

  it("only International Recruiting carries the agency label, and the catalogue parser reads every append", () => {
    expect(FX.appended.filter((a) => a.agency).map((a) => a.key)).toEqual(["teamtailor:internationalrecruit"]);
    const tail = CATALOG.slice(-FX.appended.length);
    expect(tail.map((e) => `${e.source}:${e.token}`)).toEqual(FX.appended.map((a) => a.key));
    for (const e of tail) expect(e.host, `${e.source}:${e.token}`).toBe(FX.appended.find((a) => a.key === `${e.source}:${e.token}`)!.host);
  });

  it("left-out boards are not carried, and the owner's holds are named", () => {
    for (const n of FX.notAdded) {
      const [v, rest] = [n.key.slice(0, n.key.indexOf(":")), n.key.slice(n.key.indexOf(":") + 1)];
      const hostOrToken = rest.toLowerCase();
      // a `<tenant>.teamtailor.com` (or .na / .eu) key is carried under its bare tenant token
      const tenant = /^([a-z0-9-]+)\.(?:(?:na|eu)\.)?teamtailor\.com$/.exec(hostOrToken)?.[1];
      const hit = (s: { source: string; token: string; host?: string }) => s.source === v && (s.host === hostOrToken || s.token.toLowerCase() === hostOrToken || (tenant !== undefined && s.token.toLowerCase() === tenant));
      expect(JOB_SOURCES.some((s) => hit(s) && FX.appended.every((a) => a.key !== key(s))), n.key).toBe(false);
    }
    expect(FX.notAdded.filter((n) => n.ownerDecides).length).toBe(8);
  });
});

describe("the reads", () => {
  it("met no 429 and no challenge, and read no host the round may not", () => {
    expect(Object.keys(FX.requests).length).toBeGreaterThan(0);
    for (const k of Object.keys(FX.requests)) {
      expect(k, k).not.toMatch(/ 429|challenge/);
      expect(k, `${k}: a host round 13 does not read`).toMatch(READ);
      expect(k, k).not.toMatch(NEVER);
    }
    expect(FX.discovery.hostsStopped429).toBe(0);
    expect(FX.discovery.hostsStoppedChallenge).toBe(0);
    expect(FX.readAt.from < FX.readAt.to).toBe(true);
  });
});
