// THE INDEXES NAME EACH HIRING SYSTEM AS IT NAMES ITSELF, AND NEVER THE
// FEDERAL JOBS SITE (indexes round 1, 2026-12-31).
//
// Live 2026-12-31: the Ghost Job Index's "Which postings carry a real posted
// date?" table printed each feed's raw key through CSS capitalize --
// "Smartrecruiters", "Ukg", "Adp", "Jazzhr", "Bamboohr" and "Usajobs" -- and
// the listing-age study (browser and bake alike) listed "USAJOBS" among the
// systems whose dates move on edit. The programme's rule is that public copy
// never names that site. Red before this change: both surfaces named it.
import { describe, it, expect, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { publicSourceLabel, FEDERAL_FEED_LABEL } from "@/lib/public-source-label";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LISTING_AGE_LATEST, listingAgeHtml, listingAgeSystems, listingAgeClasses } from "@/lib/studies/listing-age-study";

const STUDY_EN = JSON.parse(readFileSync(resolve(__dirname, "../../i18n/shards/data-study/en.json"), "utf8")).dataStudy as Record<string, string>;

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    functions: { invoke: async () => ({ data: {} }) },
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

import GhostJobIndex from "@/pages/GhostJobIndex";

const FEDERAL = /usajobs/i;
const at = "2026-12-31T23:00:00Z";
const COVERAGE = [
  { source: "workday", total: 348094, dated: 347064, computed_at: at },
  { source: "smartrecruiters", total: 63756, dated: 63756, computed_at: at },
  { source: "ukg", total: 26174, dated: 26174, computed_at: at },
  { source: "adp", total: 10255, dated: 10255, computed_at: at },
  { source: "usajobs", total: 7821, dated: 7821, computed_at: at },
];

describe("publicSourceLabel", () => {
  it("is the vendor's own spelling, and a description for the federal feed", () => {
    expect(publicSourceLabel("smartrecruiters")).toBe("SmartRecruiters");
    expect(publicSourceLabel(" UKG ")).toBe("UKG Pro Recruiting");
    expect(publicSourceLabel("usajobs")).toBe(FEDERAL_FEED_LABEL);
    expect(FEDERAL_FEED_LABEL).not.toMatch(FEDERAL);
    expect(publicSourceLabel("constructor")).toBeNull();
  });
});

describe("the listing-age study", () => {
  it("never names the federal jobs site, in its HTML or in its system and class lists", () => {
    const html = listingAgeHtml(LISTING_AGE_LATEST, STUDY_EN, { site: "https://resumebooster.work" });
    const visible = html.replace(/<[^>]+>/g, " ");
    expect(visible).not.toMatch(FEDERAL);
    expect(listingAgeSystems(LISTING_AGE_LATEST).map((r) => r.label).join("|")).not.toMatch(FEDERAL);
    expect(listingAgeClasses(LISTING_AGE_LATEST).flatMap((c) => c.systems).join("|")).not.toMatch(FEDERAL);
    // The federal rows are still counted, under their description.
    expect(listingAgeSystems(LISTING_AGE_LATEST).some((r) => r.label === FEDERAL_FEED_LABEL)).toBe(true);
  });
});

describe("the Ghost Job Index date-coverage table", () => {
  it("prints each system's own name and never the federal site's", async () => {
    rpc.mockImplementation((fn: string) => Promise.resolve({
      data: fn === "get_stats_cache"
        ? { computed_at: at, stale_parts: [], date_coverage: COVERAGE, ghost_stats: { total_open: 1000, total_company_names: 10, closed_90d: 0, median_days_open: 16, computed_at: at } }
        : null,
    }));
    const { container } = render(<HelmetProvider><MemoryRouter><GhostJobIndex /></MemoryRouter></HelmetProvider>);
    await waitFor(() => expect(container.textContent).toContain("Which postings carry a real posted date?"), { timeout: 4000 });
    const table = [...container.querySelectorAll("table")].find((t) => t.textContent?.includes("State a post date"))!;
    const names = [...table.querySelectorAll("tbody tr td:first-child")].map((td) => td.textContent);
    expect(names).toEqual(["Workday", "SmartRecruiters", "UKG Pro Recruiting", "ADP Workforce Now", FEDERAL_FEED_LABEL]);
    expect(table.innerHTML).not.toMatch(/capitalize/);
    expect(container.textContent).not.toMatch(FEDERAL);
  }, 10_000);
});
