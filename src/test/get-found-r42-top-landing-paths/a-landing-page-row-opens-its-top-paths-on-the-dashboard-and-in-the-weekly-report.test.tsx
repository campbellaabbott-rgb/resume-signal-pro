/**
 * GET FOUND ROUND 42, THE READERS: the Sources panel's landing-page table
 * opens a family's top landing paths (by_path, migration 20261231050000) when
 * its row is clicked, says when the migration is not applied, and the weekly
 * report prints each family's paths under the landing pages. The
 * analytics-dashboard function is unchanged (2026-12-31.1 passes the answer
 * through), so no build moves.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { FN_BUILD } from "../../../supabase/functions/analytics-dashboard/handler";
import type { Row } from "@/pages/admin/analytics/api";
import { pathLabel, pathsOf } from "@/pages/admin/analytics/getfound";
import { RO, renderAt, server } from "../analytics-v2-ui/fixture";
import { formatReport, pathLabelOf } from "../../../scripts/get-found-weekly-report.mjs";

beforeEach(() => { (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= RO; });
afterEach(() => cleanup());
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";

const stage = (visits: number, rest: Partial<Record<string, number>> = {}) => ({
  visits, people: rest.people ?? visits, searched: 0, alert_signups: 0, alert_confirmed: 0, shared: 0, applied: 0, signed_up: 0, ...rest,
});
const path = (family: string, p: string | null, rank: number | null, visits: number, rest: Partial<Record<string, number>> = {}, isRest = false, paths = 1) =>
  ({ family, path: p, rank, rest: isRest, paths, ...stage(visits, rest) });
const BASE: Row = {
  totals: stage(130, { alert_signups: 9, alert_confirmed: 4 }),
  by_group: [{ key: "search", label: "Search engines", ...stage(130, { alert_signups: 9, alert_confirmed: 4 }) }],
  by_family: [
    { key: "field_city", label: "Field × city pages", ...stage(120, { alert_signups: 9, alert_confirmed: 4 }) },
    { key: "posting", label: "Postings", ...stage(10) },
    { key: "city", label: "City pages", ...stage(0) },
  ],
  by_host: [], hosts: 0, shares_recorded: { posting_share: true, page_share: false },
  unattributed: {}, alerts_table: { available: false, reason: "x" }, alert_surfaces: [],
  range: { from: "2026-12-20T15:00:00Z", to: "2026-12-27T15:00:00Z" }, as_of: "2026-12-27T15:00:01Z", basis: { humans: "bots left out" },
};
const ANSWER: Row = {
  ...BASE,
  by_path: [
    path("field_city", "/jobs/field/healthcare/chicago-il", 1, 100, { alert_signups: 8, alert_confirmed: 4 }),
    path("field_city", "/jobs/field/healthcare/denver-co", 2, 15, { alert_signups: 1 }),
    path("field_city", null, null, 5, {}, true, 3),
    path("posting", "/jobs/posting/:id", 1, 10),
  ],
  paths_per_family: 2,
  path_counts: { field_city: 5, posting: 1 },
};

describe("the panel's drill", () => {
  const panel = (c: HTMLElement) => c.querySelector("#get-found") as HTMLElement;

  it("opens a family's top paths on a click, with the rest as one row, and closes again", async () => {
    const { container } = renderAt("?s=sources", server({ get_found: () => ANSWER }));
    await waitFor(() => expect(panel(container).querySelector('[data-table="get_found_by_family"]')).toBeTruthy());
    const p = panel(container);
    expect(text(p.querySelector("[data-gf-paths-hint]"))).toContain("Choose a landing page");
    // A family with no visit has nothing to open.
    expect(p.querySelector('[data-gf-family-open="city"]')).toBeNull();
    const btn = p.querySelector('[data-gf-family-open="field_city"]') as HTMLElement;
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(btn);
    await waitFor(() => expect(p.querySelector('[data-gf-paths="field_city"]')).toBeTruthy());
    const drill = p.querySelector('[data-gf-paths="field_city"]') as HTMLElement;
    expect(text(drill)).toContain("Top landing pages: Field × city pages");
    expect(text(drill.querySelector("[data-gf-paths-count]"))).toContain("the 2 with the most visits of 5, then the rest as one row");
    const t = text(drill.querySelector('[data-table="get_found_paths_field_city"]'));
    expect(t).toContain("/jobs/field/healthcare/chicago-il");
    expect(t).toContain("/jobs/field/healthcare/denver-co");
    expect(t).toContain("3 other pages");
    expect(t).toContain("50.0%"); // 4 confirmed of 8 sign-ups on chicago-il
    expect(t).not.toContain("/jobs/posting");
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    // Another family replaces it; Close shuts it.
    fireEvent.click(p.querySelector('[data-gf-family-open="posting"]') as HTMLElement);
    await waitFor(() => expect(p.querySelector('[data-gf-paths="posting"]')).toBeTruthy());
    expect(p.querySelector('[data-gf-paths="field_city"]')).toBeNull();
    expect(text(p.querySelector('[data-gf-paths="posting"] [data-gf-paths-count]'))).toMatch(/^\(1 path;/);
    fireEvent.click(p.querySelector("[data-gf-paths-close]") as HTMLElement);
    await waitFor(() => expect(p.querySelector("[data-gf-paths]")).toBeNull());
  });

  it("says the paths are not listed while migration 20261231050000 is not applied, and the family rows stay", async () => {
    const { container } = renderAt("?s=sources", server({ get_found: () => BASE }));
    await waitFor(() => expect(panel(container).querySelector('[data-table="get_found_by_family"]')).toBeTruthy());
    const p = panel(container);
    expect(text(p.querySelector("[data-gf-paths-off]"))).toContain("migration 20261231050000 not applied");
    expect(p.querySelector("[data-gf-family-open]")).toBeNull();
    expect(text(p.querySelector('[data-table="get_found_by_family"]'))).toContain("Field × city pages");
  });

  it("names the rest row and a path never recorded, and keeps one family's rows", () => {
    expect(pathLabel({ rest: true, paths: 1 })).toBe("1 other page");
    expect(pathLabel({ rest: true, paths: 12 })).toBe("12 other pages");
    expect(pathLabel({ path: null, rest: false })).toBe("(not recorded)");
    expect(pathsOf(ANSWER.by_path, "field_city")).toHaveLength(3);
    expect(pathsOf(undefined, "field_city")).toEqual([]);
    expect(pathLabelOf({ rest: true, paths: 3 })).toBe("3 other pages");
    expect(pathLabelOf({ path: "/jobs" })).toBe("/jobs");
  });

  it("needs no build of its own: 2026-12-31.1 passed the answer through, and round 43's 2026-12-31.2 still does", () => {
    expect(FN_BUILD).toBe("analytics-dashboard.2026-12-31.2");
  });
});

describe("the weekly report", () => {
  it("prints each family with a visit and its top paths, the rest as one row", () => {
    const out = formatReport({ week: { data: ANSWER } });
    expect(out).toContain("TOP LANDING PATHS (last 7 days;");
    expect(out).toContain("Field × city pages: 120 visits on 5 paths");
    expect(out).toMatch(/\/jobs\/field\/healthcare\/chicago-il\s+100\s+100\s+0\s+8\s+4\s+0\s+0\s+0\s+8\.0%/);
    expect(out).toMatch(/3 other pages\s+5\s+5/);
    expect(out).toContain("Postings: 10 visits on 1 path");
    expect(out).not.toContain("City pages: 0 visits");
    // Without path_counts the count is the rows' own, and one is "path".
    expect(formatReport({ week: { data: { ...ANSWER, path_counts: undefined } } })).toContain("Postings: 10 visits on 1 path\n");
  });

  it("says the paths are not listed yet when the reader has none", () => {
    const out = formatReport({ week: BASE });
    expect(out).toContain("not listed yet: the reader has no by_path (migration 20261231050000 not applied)");
  });
});
