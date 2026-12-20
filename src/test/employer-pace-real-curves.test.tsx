/**
 * HOW FAST THIS EMPLOYER MOVES, AGAINST REAL CURVES (2026-12-19).
 *
 * "Apply before it closes" printed each employer's fill median, which is
 * censored for 46 of 47 employers read (closing-window-real-curves), so the
 * line was dark. It now says the employer's pace where the record supports it.
 * The rows are get_company_fill_curve's own answers for five employers, read
 * once on 2026-12-19 (fixtures/fill-curves-2026-12-19.json):
 *
 *  - Toast: fourteen-day share 25% [22.7%, 27.4%] over 398 postings: "about 1
 *    in 4 ... within 14 days" on a young posting, nothing on an old one;
 *  - Canva: 35% [28.3%, 42.6%]: "about 1 in 3";
 *  - Stripe: 11% at fourteen days (lower bound under 20%), but 73% still up at
 *    day 30 [69.5%, 76.5%]: "Most of Stripe's postings stay up past a month";
 *  - Target, CVS: read in laps, so nothing at all.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import "@/i18n";
import { employerPace, type WindowCurve } from "@/lib/closing-window";
import { CloseWindowLine } from "@/components/account/ClosingSoon";

const FIX = JSON.parse(readFileSync(resolve(__dirname, "fixtures/fill-curves-2026-12-19.json"), "utf8")) as { rows: Array<WindowCurve & { company_token: string }> };
const row = (tok: string) => {
  const r = FIX.rows.find((x) => x.company_token === tok);
  if (!r) throw new Error(`no fixture row ${tok}`);
  return r;
};

describe("the employer's pace on real rows", () => {
  it("Toast: about 1 in 4 within 14 days, on a posting under 14 days old", () => {
    expect(employerPace(row("toast"), 6)).toEqual({ kind: "fast", oneIn: 4, age: 6, sample: 398, days: 90 });
    expect(employerPace(row("toast"), 0)).toMatchObject({ kind: "fast", age: 0 });
  });

  it("Toast says nothing on a posting 14 days old or older, or with no employer date", () => {
    expect(employerPace(row("toast"), 14)).toBeNull();
    expect(employerPace(row("toast"), 40)).toBeNull();
    expect(employerPace(row("toast"), null)).toBeNull();
  });

  it("Canva: about 1 in 3", () => {
    expect(employerPace(row("Canva"), 3)).toEqual({ kind: "fast", oneIn: 3, age: 3, sample: 78, days: 90 });
  });

  it("Stripe: no fourteen-day line (its lower bound is under 20%), the month line at any age", () => {
    expect(employerPace(row("stripe"), 2)).toMatchObject({ kind: "slow" });
    expect(employerPace(row("stripe"), null)).toMatchObject({ kind: "slow" });
  });

  it("Target and CVS, read in laps, print nothing", () => {
    for (const tok of ["target~wd5~targetcareers", "cvshealth~wd1~CVS_Health_Careers"]) {
      for (const age of [0, 5, 30, null]) expect(employerPace(row(tok), age), `${tok} ${age}`).toBeNull();
    }
  });

  it("never rounds outside the interval: a share whose 1-in-N falls outside it prints nothing", () => {
    // 0.42 rounds to 1 in 2 (50%), outside [0.40, 0.44].
    expect(employerPace({ ...row("Canva"), fill_rate_14: 0.42, fill_rate_14_lo: 0.4, fill_rate_14_hi: 0.44 }, 3)).toBeNull();
  });

  it("no row, or a row missing its sample, prints nothing", () => {
    expect(employerPace(null, 3)).toBeNull();
    expect(employerPace({ ...row("toast"), n_at_risk_14: null, still_open_30: null }, 3)).toBeNull();
  });
});

describe("the pace line", () => {
  it("prints Toast's line with its basis in the title", () => {
    render(<CloseWindowLine company="Toast" age={6} curve={row("toast")} />);
    const line = screen.getByTestId("close-window");
    expect(line).toHaveAttribute("data-pace", "fast");
    expect(line).toHaveTextContent("Toast takes down about 1 in 4 of its postings within 14 days — this one is 6 days old.");
    expect(line).toHaveAttribute("title", "Over 398 postings Toast dated itself, last 90 days.");
  });

  it("prints Stripe's month line", () => {
    render(<CloseWindowLine company="Stripe" age={20} curve={row("stripe")} />);
    expect(screen.getByTestId("close-window")).toHaveTextContent("Most of Stripe's postings stay up past a month — no rush, but don't wait for it.");
  });

  it("prints nothing for Target, and no window or 'Apply this week' for anyone", () => {
    const { container, rerender } = render(<CloseWindowLine company="Target" age={3} curve={row("target~wd5~targetcareers")} />);
    expect(container.innerHTML).toBe("");
    rerender(<CloseWindowLine company="Canva" age={20} curve={row("Canva")} />);
    expect(container.innerHTML).toBe("");
    rerender(<CloseWindowLine company="Canva" age={3} curve={row("Canva")} />);
    expect(container).not.toHaveTextContent(/Apply this week|Half of/);
  });
});
