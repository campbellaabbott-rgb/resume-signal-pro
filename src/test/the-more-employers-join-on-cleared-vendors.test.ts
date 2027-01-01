// @vitest-environment node
/**
 * THE MORE EMPLOYERS JOIN ON CLEARED VENDORS (job-board 2026-09-09.113; src/test/fixtures/board-1219-more-employers.json).
 *
 * Owner, 2026-12-19: "Ok add everything else except those then": every lawful source but Workday, Oracle and
 * BambooHR (counsel) and SmartRecruiters, UKG, Breezy and ADP (AT RISK). Pinpoint's and JazzHR's terms were read
 * and bind only their customers, so both are CLEAR; Rippling's render only in a browser and stay CONDITIONAL.
 *
 *  - Seven boards whose employer left without a sound (the old feed answers 404 or no postings) follow the
 *    employer's own careers link in place. Where the old token stays carried by the new vendor, the old key
 *    joins RETIRED_TWIN_KEYS so the token-keyed orphan prune still takes its rows.
 *  - 137 boards are appended after .111's last board, so no board's place moves: JazzHR tenants found in
 *    JazzHR's own job sitemap and read once on their own list page, and two Greenhouse retailers. Staffing
 *    firms among them carry agency: true.
 *  - Nothing on an excluded vendor is added; moves onto one are listed for the owner.
 *  - scripts/discovery/ats-move-detector.mjs, the tool that found the moves, reads robots first and links only.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JOB_SOURCES as LIVE_SOURCES } from "../../supabase/functions/job-board/sources";
import { JOB_SOURCES as LIVE_COPY } from "../../supabase/functions/layoff-filings/board-sources";
import { codeOf } from "./helpers/strip-comments";
import { M112, as111 } from "./helpers/board-112-more";
import { as113 } from "./helpers/board-115-more";
import { M111 } from "./helpers/board-111-demand";
import { as121 } from "./board-1230/as121";
import { as122, twins122 } from "./board-1230/as122";
import { as123, twins123 } from "./board-1230/as123";
import { as124 } from "./board-1230/as124";
import { as126 } from "./board-1230/as126";
import { as127 } from "./board-1230/as127";
import { as128 } from "./board-1230/as128";

const ROOT = resolve(__dirname, "../..");
const INDEX = codeOf(readFileSync(resolve(ROOT, "supabase/functions/job-board/index.ts"), "utf8"));
const key = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
/** The catalogue .113 describes: .115's appends (helpers/board-115-more.ts) are undone. */
const JOB_SOURCES = as113(as121(as122(as123(as124(as126(as127(as128(LIVE_SOURCES))))))));
const COPY = as113(as121(as122(as123(as124(as126(as127(as128(LIVE_COPY))))))));
const KEYS = JOB_SOURCES.map(key);
const HAS = new Set(KEYS);
/** RETIRED_TWIN_KEYS as .113 left it: .123's keys (board-1230/as122.ts) are cut from the end. */
const TWINS = twins122(twins123(JSON.parse(`[${/const RETIRED_TWIN_KEYS: readonly string\[\] = \[([^\]]*)\];/.exec(INDEX)?.[1] ?? ""}]`) as string[]));
/** The vendors the owner allows growth on, 2026-12-19. */
const CLEAR = new Set(["greenhouse", "lever", "ashby", "workable", "teamtailor", "personio", "recruitee", "pinpoint", "jazzhr", "icims"]);
const EXCLUDED = new Set(["workday", "oracle", "bamboohr", "smartrecruiters", "ukg", "breezy", "adp", "rippling", "paylocity"]);
const BY_KEY = new Map(JOB_SOURCES.map((s) => [key(s), s]));

describe(".113 is .111 plus the fixture", () => {
  it("44,328 boards: .111's 44,191 and 137 appends, no key twice", () => {
    expect(M112.build).toBe("2026-09-09.113");
    expect(M112.base.catalogSize).toBe(M111.catalogue.after);
    expect(JOB_SOURCES.length).toBe(M112.catalogue.after);
    expect(M112.catalogue.after - M112.catalogue.before).toBe(M112.appended.length);
    expect(as111(JOB_SOURCES)).toHaveLength(M112.base.catalogSize);
    expect(key(as111(JOB_SOURCES).at(-1)!)).toBe(M112.base.appendedAfter);
    expect(HAS.size).toBe(KEYS.length);
  });

  it("the appends are last, in the fixture's order, each under its own name on a CLEAR vendor", () => {
    expect(KEYS.slice(-M112.appended.length)).toEqual(M112.appended.map((a) => a.key));
    for (const a of M112.appended) {
      const s = BY_KEY.get(a.key)!;
      expect(s.name, a.key).toBe(a.name);
      expect(CLEAR.has(s.source), a.key).toBe(true);
      expect(a.total, `${a.key} lists postings`).toBeGreaterThan(0);
      expect(Boolean(s.agency), `${a.key}'s agency label`).toBe(Boolean(a.agency));
    }
  });

  it("no append prints a name another board prints", () => {
    const names = new Map<string, string[]>();
    for (const s of JOB_SOURCES) names.set(s.name.toLowerCase(), [...(names.get(s.name.toLowerCase()) ?? []), key(s)]);
    for (const a of M112.appended) expect(names.get(a.name.toLowerCase()), a.name).toEqual([a.key]);
  });

  it("each repoint sits at its old board's place, under its old name, on a CLEAR vendor, and the old key is gone", () => {
    const old = as111(JOB_SOURCES);
    for (const r of M112.repointed) {
      const i = KEYS.indexOf(r.to);
      expect(i, r.to).toBeGreaterThanOrEqual(0);
      expect(key(old[i])).toBe(r.from);
      expect(JOB_SOURCES[i].name).toBe(r.name);
      expect(HAS.has(r.from), `${r.from} is still carried`).toBe(false);
      expect(CLEAR.has(JOB_SOURCES[i].source), r.to).toBe(true);
      expect(r.total, `${r.to} lists postings`).toBeGreaterThan(0);
    }
  });

  it("a repoint whose token another vendor keeps leaves by its twin key, after .111's; one whose token changed needs none", () => {
    expect(TWINS.slice(-M112.retiredTwinKeysAdded.length)).toEqual(M112.retiredTwinKeysAdded);
    const tokens = new Set(JOB_SOURCES.map((s) => s.token));
    for (const r of M112.repointed) {
      const tk = r.from.slice(r.from.indexOf(":") + 1);
      expect(tokens.has(tk), r.from).toBe(r.twinKey);
      expect(TWINS.includes(r.from), r.from).toBe(r.twinKey);
    }
  });

  it("nothing held back is catalogued, and no move onto an excluded vendor is followed", () => {
    for (const n of M112.notAdded) expect(HAS.has(n.key), n.key).toBe(false);
    const moves = (M112 as unknown as { movesToExcludedVendors: Array<{ from: string; to: string }> }).movesToExcludedVendors;
    expect(moves.length).toBeGreaterThan(0);
    for (const m of moves) {
      expect(HAS.has(m.to), m.to).toBe(false);
      expect(EXCLUDED.has(m.to.split(":")[0]) || !CLEAR.has(m.to.split(":")[0]) || m.to.startsWith("pinpoint:"), m.to).toBe(true);
    }
    for (const a of M112.appended) expect(EXCLUDED.has(a.key.split(":")[0]), a.key).toBe(false);
  });

  it("layoff-filings carries the same catalogue", () => {
    expect(COPY.map(key)).toEqual(KEYS);
  });
});

describe("the move detector reads what robots allow and nothing else", () => {
  it("finds every vendor's link and the token the catalogue would carry", async () => {
    const { atsLinks } = await import("../../scripts/discovery/ats-move-detector.mjs");
    const page = `<a href="https://boards.greenhouse.io/acme/jobs/1">x</a> <iframe src="https://boards.greenhouse.io/embed/job_board?for=beta">
      https://jobs.lever.co/gamma/abc https://aah.wd115.myworkdayjobs.com/en-US/External/login https://jobs.ashbyhq.com/delta
      https://foo.applytojob.com/apply https://recruiting2.ultipro.com/HOW1004HWBH/JobBoard/x https://ats.rippling.com/conductor/jobs`;
    expect(atsLinks(page)).toEqual(expect.arrayContaining([
      { vendor: "greenhouse", token: "acme" }, { vendor: "greenhouse", token: "beta" }, { vendor: "lever", token: "gamma" },
      { vendor: "ashby", token: "delta" }, { vendor: "jazzhr", token: "foo" }, { vendor: "workday", token: "aah~wd115~External" },
      { vendor: "ukg", token: "HOW1004HWBH" }, { vendor: "rippling", token: "conductor" },
    ]));
  });

  it("reads robots by the longest match, Allow winning a tie, and obeys Crawl-delay", async () => {
    const { parseRobots, allowed } = await import("../../scripts/discovery/ats-move-detector.mjs");
    const r = parseRobots("User-agent: SemrushBot\nDisallow: /\n\nUser-agent: *\n\nAllow: /$\nDisallow: /\nAllow: /legal*\nCrawl-delay: 5\n");
    expect(allowed(r.rules, "/legal/user")).toBe(true);
    expect(allowed(r.rules, "/internal")).toBe(false);
    expect(r.delay).toBe(5);
    const p = parseRobots("User-Agent: *\nDisallow: /mydata\nDisallow: /postings/ee1ec20e\n");
    expect(allowed(p.rules, "/postings.json")).toBe(true);
    expect(allowed(p.rules, "/postings/ee1ec20e")).toBe(false);
  });

  it("never names Common Crawl or an archive CDX, and stops a host at a 429 or a challenge", () => {
    const src = readFileSync(resolve(ROOT, "scripts/discovery/ats-move-detector.mjs"), "utf8");
    const code = codeOf(src);
    expect(code).not.toMatch(/commoncrawl|index\.commoncrawl|web\.archive\.org/i);
    expect(code).toMatch(/status === 429/);
    expect(code).toMatch(/stopped\.add\(host\)/);
    expect(code).toMatch(/robots\.txt/);
    expect(code).not.toMatch(/method:\s*["']POST/);
  });
});
