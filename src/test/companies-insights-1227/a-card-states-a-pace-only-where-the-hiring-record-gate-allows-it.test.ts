// @vitest-environment node
/**
 * A CARD STATES A PACE ONLY WHERE THE HIRING-RECORD GATE ALLOWS IT
 * (src/components/companies/CompanyDetails.tsx, paceOf).
 *
 * The "More about" panel reads one board's get_company_fill_curve row through
 * hiringRecordGate, the gate the company page uses: the median prints only
 * when the gate allows the median and the curve reached one half; "fewer
 * than half within 30 days" only when its own bound is allowed; every
 * refusal, and no row, prints the plain "no pace" line.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: async () => ({ data: [] }) } }));
import { paceOf } from "@/components/companies/CompanyDetails";

const READABLE = {
  company_token: "acme",
  sufficient: true,
  dated_coverage: 0.9,
  tracking_days: 60,
  observability_bucket: "full_read",
  watched_from: "2026-09-01",
  fill_rate_14: 0.55, fill_rate_14_lo: 0.5, fill_rate_14_hi: 0.6,
  still_open_14: 0.4,
  median_censored: false,
  median_days_to_fill: 9,
  sufficient_30: true,
  still_open_30_lo: 0.2,
  filled_roles_90d: 50, relisted_roles_90d: 5, multi_site_title_share: 0.05,
};

describe("the pace a card may state", () => {
  it("a readable record states its median", () => {
    expect(paceOf(READABLE)).toEqual({ kind: "median", days: 9 });
  });

  it("a board read by laps states none (the gate's 'lap')", () => {
    expect(paceOf({ ...READABLE, observability_bucket: "lap_proven" })).toEqual({ kind: "none" });
  });

  it("a read we have not proven states none", () => {
    expect(paceOf({ ...READABLE, watched_from: null })).toEqual({ kind: "none" });
  });

  it("too few dated postings states none", () => {
    expect(paceOf({ ...READABLE, dated_coverage: 0.1 })).toEqual({ kind: "none" });
  });

  it("a censored median states 'fewer than half' only when the thirty-day bound is above one half", () => {
    const censored = { ...READABLE, median_censored: true, median_days_to_fill: null };
    expect(paceOf({ ...censored, still_open_30_lo: 0.7 })).toEqual({ kind: "slow" });
    expect(paceOf({ ...censored, still_open_30_lo: 0.4 })).toEqual({ kind: "none" });
  });

  it("no row states none", () => {
    expect(paceOf(null)).toEqual({ kind: "none" });
  });
});
