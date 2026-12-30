// @vitest-environment node
/**
 * EVERY WELL-KNOWN EMPLOYER IS A BOARD WE CARRY
 * (src/components/companies/well-known.ts, the editorial list).
 *
 * The snapshot beside this file is the live facet read anonymously on
 * 2026-12-27 (the round-2 additions on 2026-12-28, through get_company_suggest) (get_job_board_facets: companiesFacet names, companiesOpen
 * counts) for every board the list names. Each entry's boards are in it,
 * every one under exactly the entry's name, and the entry had open roles
 * that day. No entry repeats a board, a group stays within what the /jobs
 * lander keeps, and the page heading names no partnership.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { KNOWN_CATEGORIES, WELL_KNOWN } from "@/components/companies/well-known";
import { COMPANY_SCOPE_MAX } from "@/lib/company-scope";

const SNAP = JSON.parse(readFileSync(resolve(__dirname, "well-known-boards-2026-12-27.json"), "utf8")) as {
  as_of: string;
  as_of_additions?: string;
  boards: Record<string, { name: string; open: number }>;
};
const EN = JSON.parse(readFileSync(resolve(__dirname, "../../i18n/shards/company/en.json"), "utf8")) as { companyProfile: { directory: Record<string, string> } };

describe("the well-known list", () => {
  it("puts every entry in one sector of the rail, and every sector fills a row of tiles", () => {
    for (const e of WELL_KNOWN) expect(KNOWN_CATEGORIES, e.name).toContain(e.category);
    for (const c of KNOWN_CATEGORIES) expect(WELL_KNOWN.filter((e) => e.category === c).length, c).toBeGreaterThanOrEqual(4);
  });

  it("holds tier 1 before tier 2, and enough names to fill the first screen", () => {
    const tiers = WELL_KNOWN.map((e) => e.tier);
    expect(tiers.indexOf(2)).toBeGreaterThan(12);
    expect(tiers.slice(tiers.indexOf(2))).not.toContain(1);
  });

  it.each(WELL_KNOWN.map((e) => [e.name, e] as const))("%s resolves to carried boards under exactly that name, with open roles", (_n, e) => {
    expect(e.tokens.length).toBeGreaterThan(0);
    expect(e.tokens.length).toBeLessThanOrEqual(COMPANY_SCOPE_MAX);
    let open = 0;
    for (const tok of e.tokens) {
      const b = SNAP.boards[tok];
      expect(b, `${e.name}: ${tok} is not in the facet snapshot`).toBeDefined();
      expect(b.name, `${e.name}: ${tok}`).toBe(e.name);
      open += b.open;
    }
    expect(open).toBeGreaterThan(0);
  });

  it("names every board once and every employer once", () => {
    const toks = WELL_KNOWN.flatMap((e) => e.tokens);
    expect(new Set(toks).size).toBe(toks.length);
    const names = WELL_KNOWN.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("the snapshot is the dated live read, and holds nothing the list does not name", () => {
    expect(SNAP.as_of).toMatch(/^2026-12-27T/);
    // The round-2 additions were read on their own date (get_company_suggest, anon).
    expect(SNAP.as_of_additions).toMatch(/^2026-12-28T/);
    expect(Object.keys(SNAP.boards).sort()).toEqual(WELL_KNOWN.flatMap((e) => e.tokens).sort());
  });

  it("the section is labelled plainly: no featured, partner or sponsored wording", () => {
    const d = EN.companyProfile.directory;
    for (const k of ["knownTitle", "knownIntro", "knownBasisCount", "knownBasisRead"]) expect(d[k], k).not.toMatch(/featured|partner|sponsor|endorse|promoted/i);
    expect(d.knownTitle).toBe("Well-known employers hiring now");
  });
});
