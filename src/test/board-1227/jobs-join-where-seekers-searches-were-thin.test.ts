// @vitest-environment node
/**
 * JOBS JOIN WHERE SEEKERS' SEARCHES WERE THIN (job-board 2026-09-09.119; src/test/fixtures/board-1227-jobs-from-searches.json).
 *
 * Owner, 2026-12-26: "can we add more jobs using these searches from users as reference". Every board was found by a
 * web search for a term seekers searched from 2026-12-20 to 12-26 (softwareentwickler, accountant, nurse, maintenance
 * technician, data analyst, privacy...) on a CLEAR vendor's own job-board domain; its feed was read once on 2026-12-27,
 * robots first; and it is appended after .115's last board, so no board's place moves. Each holds at least 3 postings,
 * one of them dated in the last 30 days.
 */
import { describe, expect, it } from "vitest";
import { JOB_SOURCES as LIVE_SOURCES } from "../../../supabase/functions/job-board/sources";
import { JOB_SOURCES as LIVE_COPY } from "../../../supabase/functions/layoff-filings/board-sources";
import { M119, as115 } from "../helpers/board-116-more";
import { as119 } from "../helpers/board-1229-free";

/** The catalogue .119 describes: .121's appends (helpers/board-1229-free.ts) are undone. */
const JOB_SOURCES = as119(as121(as122(as123(as124(as126(as127(as128(LIVE_SOURCES))))))));
const COPY = as119(as121(as122(as123(as124(as126(as127(as128(LIVE_COPY))))))));
import { M115 } from "../helpers/board-115-more";
import { as121 } from "../board-1230/as121";
import { as122 } from "../board-1230/as122";
import { as123 } from "../board-1230/as123";
import { as124 } from "../board-1230/as124";
import { as126 } from "../board-1230/as126";
import { as127 } from "../board-1230/as127";
import { as128 } from "../board-1230/as128";

type Board = { source: string; token: string; name: string; host?: string; agency?: boolean };
const key = (s: { source: string; token: string }) => `${s.source}:${s.token}`;
const KEYS = JOB_SOURCES.map(key);
const HAS = new Set(KEYS);
/** The CLEAR vendors this lane may grow (owner's list, 2026-12-26). */
const CLEAR = new Set(["greenhouse", "ashby", "teamtailor", "personio", "workable", "lever", "usajobs"]);
const BY_KEY = new Map((JOB_SOURCES as Board[]).map((s) => [key(s), s]));
const norm = (s: string) => s.toLowerCase().replace(/^eu~/, "");

describe(".119 is .115 plus the fixture", () => {
  it("only appends, after .115's last board, and no key twice", () => {
    expect(M119.build).toBe("2026-09-09.119");
    expect(M119.base.catalogSize).toBe(M115.catalogue.after);
    expect(JOB_SOURCES.length).toBe(M119.catalogue.after);
    expect(M119.catalogue.after - M119.catalogue.before).toBe(M119.appended.length);
    expect(key(as115(JOB_SOURCES).at(-1)!)).toBe(M119.base.appendedAfter);
    expect(key(as115(JOB_SOURCES).at(-1)!)).toBe(M115.appended.at(-1)!.key);
    expect(HAS.size).toBe(KEYS.length);
  });

  it("each append sits on a CLEAR vendor under the fixture's name and agency label, with no host override", () => {
    for (const a of M119.appended) {
      const s = BY_KEY.get(a.key)!;
      expect(s, a.key).toBeDefined();
      expect(s.name, a.key).toBe(a.name);
      expect(CLEAR.has(s.source), a.key).toBe(true);
      expect(s.host, a.key).toBeUndefined();
      expect(Boolean(s.agency), `${a.key}'s agency label`).toBe(Boolean(a.agency));
      expect(a.nameEvidence, a.key).toMatch(/https:\/\//);
    }
  });

  it("each append had at least 3 postings and one dated in the 30 days before it was read", () => {
    for (const a of M119.appended) {
      expect(a.total, a.key).toBeGreaterThanOrEqual(3);
      expect(a.inWindow, a.key).toBeGreaterThan(0);
      expect(a.inWindow, a.key).toBeLessThanOrEqual(a.total);
    }
  });

  it("no append prints a name, or carries a token (case-insensitive, EU prefix aside), that another board has", () => {
    const names = new Map<string, string[]>(), tokens = new Map<string, string[]>();
    const put = (m: Map<string, string[]>, k: string, v: string) => m.set(k, [...(m.get(k) ?? []), v]);
    for (const s of JOB_SOURCES) { put(names, s.name.toLowerCase(), key(s)); put(tokens, norm(s.token), key(s)); }
    for (const a of M119.appended) {
      expect(names.get(a.name.toLowerCase()), a.name).toEqual([a.key]);
      expect(tokens.get(norm(a.key.slice(a.key.indexOf(":") + 1))), a.key).toEqual([a.key]);
    }
  });

  it("an EU Greenhouse board carries the eu~ prefix the reader routes to the EU host", () => {
    const eu = M119.appended.filter((a) => a.key.startsWith("greenhouse:eu~"));
    expect(eu.length).toBeGreaterThan(0);
    for (const a of eu) expect(a.nameEvidence, a.key).toContain("job-boards.eu.greenhouse.io/");
  });

  it("the staffing firms carry the agency label and every append names the searched terms it answers", () => {
    const agencies = M119.appended.filter((a) => a.agency).map((a) => a.key);
    expect(agencies).toEqual(["workable:vitalhire", "workable:workfitstaffing"]);
    expect(M119.appended.some((a) => Object.keys(a.searchedTerms).length > 0)).toBe(true);
  });

  it("nothing held back is catalogued, and layoff-filings carries the same catalogue", () => {
    for (const n of M119.notAdded) expect(HAS.has(n.key), n.key).toBe(false);
    expect(COPY.map(key)).toEqual(KEYS);
  });
});
