/**
 * THE TRACKER'S BOARD FACTS AND THE APPLICATION INSIGHTS (account, 2026-12-19).
 *
 * Tracker intelligence: each row prints only what a read answered (checked
 * time from the lifecycle read, an unstated posting date, the board's positive
 * "Actively hiring" verdict, a layoff filing with its source link, pay the
 * saved posting states); a shared board name gets no employer fact; the
 * employer reads are one batched call for every row and a remount asks
 * nothing; a failed read prints nothing.
 *
 * Insights: computed from the person's own rows, with the floors before a
 * rate, a median or a comparison prints, and one next step from the numbers;
 * loading, empty and failed states.
 */
import { activelyHiringVerdict, gatedVerdict, growthVerdict } from "@/pages/Jobs";
import type { HiringVerdictFn } from "@/lib/tracker-intel";
import type { FillCurve } from "@/lib/board-job";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({
  rpcs: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  growth: [] as Array<Record<string, unknown>>,
  layoffs: [] as Array<Record<string, unknown>>,
  growthDown: false,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      h.rpcs.push({ fn, args });
      if (fn === "get_company_growth") return h.growthDown ? { data: null, error: { message: "down" } } : { data: h.growth, error: null };
      if (fn === "get_employer_layoff_filings") return { data: h.layoffs, error: null };
      return { data: null, error: null };
    }),
    from: () => ({}),
    functions: { invoke: vi.fn() },
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));

import { boardToken, employerToken, hasIntel, hiringSignal, rowIntel, statedPay, trackerTokens, type IntelRow } from "@/lib/tracker-intel";
import { clearTrackerIntelCache, TrackerRowIntel, useTrackerIntel } from "@/components/account/TrackerRowIntel";
import { BOARD_COLLISION_ROWS } from "@/lib/board-collisions";
import { computeInsights, daysToReply, median, roleKey, sourceOf, type InsightRow } from "@/lib/application-insights";
import { ApplicationInsights } from "@/components/account/ApplicationInsights";

const SHARED = BOARD_COLLISION_ROWS[0][0];
const PAY_TEXT = "We are hiring a data analyst to join our team in Austin. The salary range for this role is $120,000 - $140,000 per year, plus benefits and equity.";

beforeEach(() => {
  h.rpcs = []; h.growth = []; h.layoffs = []; h.growthDown = false;
  clearTrackerIntelCache();
});
afterEach(cleanup);


/** What the account page hands the tracker: the board page's own verdict. */
const boardVerdict: HiringVerdictFn = (curve, growth) =>
  activelyHiringVerdict(gatedVerdict((curve ?? undefined) as FillCurve | undefined), growthVerdict(growth ?? null));

describe("tracker intel: the data shapes", () => {
  it("reads the board token from a posting id, and none for a shared board name", () => {
    expect(boardToken("greenhouse:acme:123")).toBe("acme");
    expect(boardToken(null)).toBeNull();
    expect(boardToken("manual")).toBeNull();
    expect(employerToken("greenhouse:acme:1")).toBe("acme");
    expect(employerToken(`lever:${SHARED}:1`)).toBeNull();
  });

  it("asks about each employer once, first rows first, within the cap", () => {
    const rows = [{ job_id: "gh:a:1" }, { job_id: "gh:a:2" }, { job_id: null }, { job_id: "gh:b:1" }, { job_id: `gh:${SHARED}:1` }, { job_id: "gh:c:1" }];
    expect(trackerTokens(rows)).toEqual(["a", "b", "c"]);
    expect(trackerTokens(rows, 2)).toEqual(["a", "b"]);
  });

  it("states pay only where the saved posting states it", () => {
    expect(statedPay(PAY_TEXT)).toMatch(/120/);
    expect(statedPay("A great team, a great mission, and lots of interesting problems to work on every day.")).toBeNull();
    expect(statedPay(null)).toBeNull();
  });

  it("prints 'Actively hiring' only for a positive verdict; no rows is unknown, never no", () => {
    expect(hiringSignal(null, null, boardVerdict)).toBe("unknown");
    expect(hiringSignal(null, { verdict: "grew" }, boardVerdict)).toBe("positive");
    expect(hiringSignal(null, { verdict: "no-growth" }, boardVerdict)).toBe("unknown");
    expect(hiringSignal(null, { verdict: "something-new" }, boardVerdict)).toBe("unknown");
    // A curve with no 90-day record at all is our side, not the employer's.
    expect(hiringSignal({ filled_roles_90d: 0, relisted_roles_90d: 0 }, { verdict: "no-growth" }, boardVerdict)).toBe("unknown");
  });

  it("says checked only when the lifecycle read answered, and an unstated date only on a listed posting with none", () => {
    const none = () => undefined;
    const base: IntelRow = { status: "applied", job_id: "gh:a:1" };
    expect(rowIntel({ ...base, posting_checked_at: "2026-12-19T10:00:00Z" }, none, none, boardVerdict).checkedAt).toBeNull();
    const answered = rowIntel({ ...base, lifecycle_outcome: "still_standing", days_standing: null, posting_checked_at: "2026-12-19T10:00:00Z" }, none, none, boardVerdict);
    expect(answered).toMatchObject({ checkedAt: "2026-12-19T10:00:00Z", ageUnstated: true, activelyHiring: false, pay: null, token: "a" });
    expect(rowIntel({ ...base, lifecycle_outcome: "still_standing", days_standing: 12 }, none, none, boardVerdict).ageUnstated).toBe(false);
    expect(rowIntel({ ...base, lifecycle_outcome: "came_down", days_standing: null }, none, none, boardVerdict).ageUnstated).toBe(false);
    expect(hasIntel(rowIntel(base, none, none, boardVerdict), false)).toBe(false);
    expect(hasIntel(rowIntel(base, none, none, boardVerdict), true)).toBe(true);
  });
});

function Rows({ rows }: { rows: IntelRow[] }) {
  const intel = useTrackerIntel(rows, {}, boardVerdict);
  return <>{rows.map((r, i) => <div key={i} data-row={i}><TrackerRowIntel app={r} intel={intel} /></div>)}</>;
}
const LAYOFF = {
  lf_company_token: "acme", lf_source: "sec_8k_205", lf_relation: "filer", lf_filer: "Acme Corp",
  lf_event_date: "2026-11-20", lf_public_date: "2026-11-21", lf_source_url: "https://www.sec.gov/Archives/acme-8k.htm",
  lf_source_name: "SEC EDGAR", lf_read_at: "2026-12-19T08:00:00Z", lf_form: "8-K", lf_workforce: true,
};

describe("tracker intel: the row line", () => {
  it("shows every fact a read answered, from one batched read per kind for all the rows", async () => {
    h.growth = [{ company_token: "acme", verdict: "grew" }, { company_token: "beta", verdict: "no-growth" }];
    h.layoffs = [LAYOFF, { lf_company_token: "beta", lf_source: null }];
    const rows: IntelRow[] = [
      { status: "applied", job_id: "gh:acme:1", job_posting: PAY_TEXT, lifecycle_outcome: "still_standing", days_standing: null, posting_checked_at: "2026-12-19T10:00:00Z" },
      { status: "saved", job_id: "gh:acme:2" },
      { status: "applied", job_id: "gh:beta:1" },
    ];
    render(<Rows rows={rows} />);
    await waitFor(() => expect(document.querySelectorAll('[data-intel="actively-hiring"]').length).toBe(2));
    const first = document.querySelector('[data-row="0"]')!;
    expect(first.textContent).toMatch(/Checked/);
    expect(first.textContent).toMatch(/Posting date not given by the employer/);
    expect(first.textContent).toMatch(/Pay stated in the posting: .*120/);
    await waitFor(() => expect(first.querySelector('[data-intel="layoff"] a')?.getAttribute("href")).toBe(LAYOFF.lf_source_url));
    // beta: no growth and no filing -> nothing prints for it, not a "no".
    expect(document.querySelector('[data-row="2"]')!.textContent).toBe("");
    const growthCalls = h.rpcs.filter((r) => r.fn === "get_company_growth");
    const layoffCalls = h.rpcs.filter((r) => r.fn === "get_employer_layoff_filings");
    expect(growthCalls).toHaveLength(1);
    expect(growthCalls[0].args.p_tokens).toEqual(["acme", "beta"]);
    expect(layoffCalls).toHaveLength(1);
  });

  it("a remount in the same tab asks the growth reader nothing", async () => {
    h.growth = [{ company_token: "acme", verdict: "grew" }];
    const rows: IntelRow[] = [{ status: "applied", job_id: "gh:acme:1" }];
    const first = render(<Rows rows={rows} />);
    await screen.findByText("Actively hiring");
    first.unmount();
    render(<Rows rows={rows} />);
    expect(screen.getByText("Actively hiring")).toBeTruthy();
    expect(h.rpcs.filter((r) => r.fn === "get_company_growth")).toHaveLength(1);
  });

  it("a failed read prints nothing, and a shared board name is never asked", async () => {
    h.growthDown = true;
    render(<Rows rows={[{ status: "applied", job_id: "gh:acme:1" }, { status: "applied", job_id: `gh:${SHARED}:1`, job_posting: PAY_TEXT }]} />);
    await waitFor(() => expect(h.rpcs.some((r) => r.fn === "get_company_growth")).toBe(true));
    expect(document.querySelector('[data-intel="actively-hiring"]')).toBeNull();
    expect(h.rpcs.find((r) => r.fn === "get_company_growth")!.args.p_tokens).toEqual(["acme"]);
    // The shared board's row still shows the posting's own pay: that is not an employer fact.
    expect(document.querySelector('[data-row="1"] [data-intel="pay"]')).toBeTruthy();
    expect(document.querySelector('[data-row="0"]')!.textContent).toBe("");
  });
});

// Friday 19 December 2026, local.
const NOW = new Date(2026, 11, 19, 15, 0, 0);
const app = (over: Partial<InsightRow> = {}): InsightRow => ({ status: "applied", applied_at: "2026-12-01", role: "Data Analyst", job_id: "gh:a:1", ...over });

describe("insights: the arithmetic", () => {
  it("a reply is Interviewing, Offer or Rejected; Saved is not an application", () => {
    const rows = [app(), app({ status: "interviewing" }), app({ status: "rejected" }), app({ status: "offer" }), app({ status: "no_response" }), app({ status: "saved" })];
    const ins = computeInsights(rows, NOW);
    expect(ins).toMatchObject({ applications: 5, replies: 3, replyRate: 60 });
  });

  it("counts this month in the reader's calendar", () => {
    const ins = computeInsights([app({ applied_at: "2026-12-01" }), app({ applied_at: "2026-11-30" }), app({ applied_at: "2026-12-19T23:30:00Z" }), app({ applied_at: null })], NOW);
    expect(ins.appliedThisMonth).toBe(2);
  });

  it("days to a reply run from the applied day to the stage move, and need three before a median prints", () => {
    expect(daysToReply(app({ status: "interviewing", applied_at: "2026-12-01", status_changed_at: "2026-12-08T09:00:00" }))).toBe(7);
    expect(daysToReply(app({ status: "interviewing", applied_at: "2026-12-10", status_changed_at: "2026-12-08T09:00:00" }))).toBeNull();
    expect(daysToReply(app({ status: "applied", status_changed_at: "2026-12-08T09:00:00" }))).toBeNull();
    expect(daysToReply(app({ status: "rejected", status_changed_at: null }))).toBeNull();
    expect(median([7, 3, 10])).toBe(7);
    expect(median([2, 4])).toBe(3);
    const two = [app({ status: "interviewing", status_changed_at: "2026-12-05T10:00:00" }), app({ status: "rejected", status_changed_at: "2026-12-11T10:00:00" })];
    expect(computeInsights(two, NOW).medianDaysToReply).toBeNull();
    const three = [...two, app({ status: "offer", status_changed_at: "2026-12-15T10:00:00" })];
    expect(computeInsights(three, NOW)).toMatchObject({ medianDaysToReply: 10, datedReplies: 3 });
  });

  it("no rate under five applications", () => {
    expect(computeInsights([app(), app({ status: "interviewing" })], NOW).replyRate).toBeNull();
  });

  it("groups by source and folds role spellings", () => {
    expect(sourceOf({ job_id: "gh:a:1" })).toBe("board");
    expect(sourceOf({ job_id: null })).toBe("manual");
    expect(sourceOf({ job_id: "gh:a:1", written_by: "service" })).toBe("service");
    expect(roleKey("Senior Data Analyst (Remote)")).toBe(roleKey("data analyst"));
    // Under the five-application floor neither tally prints: "1 of 1 replied" is one row (audit 2026-12-19).
    const few = computeInsights([app({ status: "interviewing" }), app({ role: "Sr. Data Analyst" }), app({ role: "Designer", job_id: null })], NOW);
    expect(few.repliedRoles).toEqual([]);
    expect(few.bySource).toEqual([]);
    // Over it, the group is named by the title most of its rows carry, and a role needs three applications.
    const ins = computeInsights([
      app({ status: "interviewing", role: "Sr. Data Analyst" }), app(), app(),
      app({ status: "interviewing", role: "Designer", job_id: null }), app({ role: "Designer", job_id: null }),
    ], NOW);
    expect(ins.repliedRoles).toEqual([{ role: "Data Analyst", applied: 3, replies: 1 }]);
    expect(ins.bySource).toEqual([{ source: "board", applied: 3, replies: 1 }, { source: "manual", applied: 2, replies: 1 }]);
  });

  it("picks one next step from the numbers", () => {
    const many = (n: number, over: Partial<InsightRow> = {}) => Array.from({ length: n }, () => app(over));
    expect(computeInsights(many(15), NOW).next).toEqual({ kind: "noReplies", n: 15 });
    expect(computeInsights(many(14), NOW).next).toEqual({ kind: "lowRate", pct: 0, n: 14 });
    const board = [...many(3, { status: "interviewing" }), ...many(3)];
    const manual = many(6, { job_id: null, role: "Analyst" });
    expect(computeInsights([...board, ...manual], NOW).next).toMatchObject({ kind: "sourceEdge", better: "board", worse: "manual", a: { applied: 6, replies: 3 }, b: { applied: 6, replies: 0 } });
    const roles = [...many(3, { status: "interviewing", role: "Nurse" }), ...many(9, { role: "Clerk" })];
    expect(computeInsights(roles, NOW).next).toMatchObject({ kind: "roleEdge", role: "Nurse", tally: { applied: 3, replies: 3 } });
    // Two of two is not a pattern: a role needs three applications before it is named.
    const two = [...many(2, { status: "interviewing", role: "Nurse" }), ...many(6, { role: "Clerk" })];
    expect(computeInsights(two, NOW).next).not.toMatchObject({ kind: "roleEdge" });
    expect(computeInsights([app({ applied_at: "2026-10-01" })], NOW).next).toEqual({ kind: "nothingThisMonth" });
    expect(computeInsights([app()], NOW).next).toEqual({ kind: "keepLogging", need: 4 });
    expect(computeInsights([app({ status: "saved" })], NOW).next).toBeNull();
  });
});

const panel = (props: Parameters<typeof ApplicationInsights>[0]) => render(<MemoryRouter><ApplicationInsights {...props} /></MemoryRouter>);

describe("insights: the panel's states", () => {
  it("loading", () => {
    panel({ rows: [], loading: true });
    expect(document.querySelector('[data-insights-state="loading"]')).toBeTruthy();
  });

  it("empty: only saved jobs says what to do", () => {
    panel({ rows: [app({ status: "saved" })], now: NOW });
    expect(document.querySelector('[data-insights-state="empty"]')).toBeTruthy();
    expect(screen.queryByTestId("insights-next")).toBeNull();
  });

  it("failed: renders nothing (the page already says the read failed)", () => {
    panel({ rows: [app()], failed: true, now: NOW });
    expect(screen.queryByTestId("application-insights")).toBeNull();
  });

  it("ready: figures, their floors, what got replies and the next step with its link", () => {
    const rows = [
      app({ status: "interviewing", status_changed_at: "2026-12-05T10:00:00" }),
      app({ status: "rejected", status_changed_at: "2026-12-11T10:00:00" }),
      app({ role: "Designer", job_id: null }),
    ];
    panel({ rows, now: NOW });
    expect(document.querySelector('[data-insight="month"]')!.textContent).toMatch(/^3/);
    expect(document.querySelector('[data-insight="replies"]')!.textContent).toMatch(/^2Replies of 3 applications/);
    expect(document.querySelector('[data-insight="rate"]')!.textContent).toMatch(/Shown from 5 applications/);
    expect(document.querySelector('[data-insight="median"]')!.textContent).toMatch(/Shown from 3 dated replies/);
    // Three applications: no "what got replies" tallies yet.
    expect(screen.queryByTestId("insights-what-worked")).toBeNull();
    expect(screen.getByTestId("insights-next").getAttribute("data-next")).toBe("keepLogging");
  });

  it("no replies after fifteen points at the tracker's fit check", () => {
    panel({ rows: Array.from({ length: 15 }, () => app()), now: NOW });
    const next = screen.getByTestId("insights-next");
    expect(next.textContent).toMatch(/No replies after 15 applications/);
    expect(next.querySelector("a")!.getAttribute("href")).toBe("#pipeline");
  });
});
