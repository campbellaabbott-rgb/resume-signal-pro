/**
 * APPLY BEFORE IT CLOSES, AGAINST REAL CURVES (2026-12-19).
 *
 * The strip read dark for everyone, so get_company_fill_curve was read
 * (anon, read-only) for 47 employers on 2026-12-19. The rows below are those
 * answers, cut to the fields the window reads. They pin that the client gate
 * is not what keeps the strip dark: the one employer of the 47 whose fill
 * median reached one half inside 30 days on a sufficient record (Canva, 26
 * days) gets its window, and every other one is refused for the RPC's own
 * reason:
 *
 *  - a full-read board whose fills never reach half inside 30 days (Stripe,
 *    and Toast even at a 25% fourteen-day share): median_censored is true.
 *    Across the 39 full-read boards, the typical employer still had 67% of its
 *    postings up at day 30 and had filled 25%;
 *  - a board read in laps or not yet proven (Target, CVS): nothing is at risk
 *    by design, so no share and no median;
 *  - a median on an insufficient record (Northwestern Mutual, 17 days over 11
 *    roles at risk): the page would not print it, so neither does the strip.
 */
import { describe, expect, it } from "vitest";
import { closeWindow, type WindowCurve } from "@/lib/closing-window";

const LIVE: Record<string, WindowCurve> = {
  Canva: { observability_bucket: "full_read", watched_from: "2026-08-02", sufficient: true, dated_coverage: 1.0, tracking_days: 90, fill_rate_14: 0.3498, fill_rate_14_lo: 0.2831, fill_rate_14_hi: 0.4258, median_days_to_fill: 26, median_censored: false, dated_n: 286 },
  stripe: { observability_bucket: "full_read", watched_from: "2026-08-02", sufficient: true, dated_coverage: 1.0, tracking_days: 90, fill_rate_14: 0.1082, fill_rate_14_lo: 0.0912, fill_rate_14_hi: 0.1279, median_days_to_fill: null, median_censored: true, dated_n: 1106 },
  toast: { observability_bucket: "full_read", watched_from: "2026-08-02", sufficient: true, dated_coverage: 1.0, tracking_days: 90, fill_rate_14: 0.2497, fill_rate_14_lo: 0.2269, fill_rate_14_hi: 0.274, median_days_to_fill: null, median_censored: true, dated_n: 887 },
  "northwesternmutual~wd5~CORPORATE-CAREERS": { observability_bucket: "full_read", watched_from: "2026-12-02", sufficient: false, dated_coverage: 1.0, tracking_days: 90, fill_rate_14: 0.2637, fill_rate_14_lo: 0.1324, fill_rate_14_hi: 0.4831, median_days_to_fill: 17, median_censored: false, dated_n: 301 },
  "target~wd5~targetcareers": { observability_bucket: "lap_pending", watched_from: null, sufficient: false, dated_coverage: 1.0, tracking_days: 90, fill_rate_14: null, fill_rate_14_lo: null, fill_rate_14_hi: null, median_days_to_fill: null, median_censored: true, dated_n: 9992 },
  "cvshealth~wd1~CVS_Health_Careers": { observability_bucket: "lap_proven", watched_from: null, sufficient: false, dated_coverage: 1.0, tracking_days: 57, fill_rate_14: null, fill_rate_14_lo: null, fill_rate_14_hi: null, median_days_to_fill: null, median_censored: true, dated_n: 82766 },
};

describe("the window on real fill curves", () => {
  it("is stated for an employer whose fills reached half inside 30 days on a sufficient record", () => {
    expect(closeWindow(LIVE.Canva)).toEqual({ days: 26, sample: 286, coverage: "plain" });
  });

  it("is not stated where half the roles were not filled inside 30 days, however good the record", () => {
    expect(closeWindow(LIVE.stripe)).toBeNull();
    expect(closeWindow(LIVE.toast)).toBeNull();
  });

  it("is not stated on a median the employer page would refuse", () => {
    expect(closeWindow(LIVE["northwesternmutual~wd5~CORPORATE-CAREERS"])).toBeNull();
  });

  it("is not stated on a board read in laps or not yet proven", () => {
    expect(closeWindow(LIVE["target~wd5~targetcareers"])).toBeNull();
    expect(closeWindow(LIVE["cvshealth~wd1~CVS_Health_Careers"])).toBeNull();
  });
});
