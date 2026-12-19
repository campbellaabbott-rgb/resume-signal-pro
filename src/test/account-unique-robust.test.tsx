/**
 * THE ACCOUNT'S TOOLS WORK WHENEVER SOMEONE USES THEM (owner 2026-12-19).
 *
 * One test per failure mode per component built or touched in this round:
 *   (1) a card that throws shows its own "couldn't load / Try again" and never
 *       blanks the page;
 *   (2) every read has a 15-second clock and a visible Try again; a board
 *       refusal (429, allowance used) says when it resets and is never retried
 *       on its own;
 *   (3) no double submit;
 *   (4) a refused write puts the screen back and says so;
 *   (5) a new account, a large one (2,000 tracker rows, 100 saved searches), a
 *       server row missing optional fields, and a slow network render;
 *   (6) an answer that lands after the résumé, the search or the page changed
 *       is ignored.
 */
import { activelyHiringVerdict, gatedVerdict, growthVerdict } from "@/pages/Jobs";
import type { HiringVerdictFn } from "@/lib/tracker-intel";
import type { FillCurve as BoardFillCurve } from "@/lib/board-job";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void };
const deferred = <T,>(): Deferred<T> => { let resolve!: (v: T) => void; const promise = new Promise<T>((r) => { resolve = r; }); return { promise, resolve }; };
const NEVER = () => new Promise<never>(() => {});

const h = vi.hoisted(() => ({
  searches: [] as unknown[],
  searchRead: null as null | (() => Promise<unknown>),
  inserts: [] as unknown[],
  updates: [] as Array<{ patch: Record<string, unknown>; id: unknown }>,
  updateError: null as unknown,
  rpc: null as null | ((fn: string, args: Record<string, unknown>) => Promise<unknown>),
  rpcs: [] as string[],
  board: null as null | ((body: Record<string, unknown>) => Promise<unknown>),
  boardCalls: [] as Array<Record<string, unknown>>,
  match: null as null | ((text: string) => Promise<unknown>),
  saveJob: null as null | (() => Promise<unknown>),
  saveJobCalls: 0,
  toasts: [] as string[],
}));

vi.mock("sonner", () => {
  const toast = Object.assign((m: string) => { h.toasts.push(String(m)); }, {
    success: (m: string) => { h.toasts.push(String(m)); },
    error: (m: string) => { h.toasts.push(String(m)); },
  });
  return { toast };
});

vi.mock("@/integrations/supabase/client", () => {
  const searches = () => {
    const chain = {
      select: () => chain,
      order: () => chain,
      limit: () => (h.searchRead ? h.searchRead() : Promise.resolve({ data: h.searches, error: null })),
      eq: () => chain,
      maybeSingle: async () => ({ data: null, error: null }),
      insert: async (row: unknown) => { h.inserts.push(row); await new Promise((r) => setTimeout(r, 20)); return { error: null }; },
      update: (patch: Record<string, unknown>) => ({ eq: async (_k: string, id: unknown) => { h.updates.push({ patch, id }); return { error: h.updateError }; } }),
      delete: () => ({ eq: async () => ({ error: null }) }),
    };
    return chain;
  };
  return {
    supabase: {
      from: (t: string) => (t === "user_job_searches" ? searches() : { select: () => ({ order: () => ({ limit: async () => ({ data: [] }) }) }) }),
      rpc: vi.fn((fn: string, args: Record<string, unknown>) => { h.rpcs.push(fn); return h.rpc ? h.rpc(fn, args) : Promise.resolve({ data: [], error: null }); }),
      functions: { invoke: vi.fn(async () => ({ data: null, error: null })) },
      auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    },
  };
});

vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(({ body }: { body: Record<string, unknown> }) => {
    h.boardCalls.push(body);
    return h.board ? h.board(body) : Promise.resolve({ data: { total: 2, jobs: [{ id: "greenhouse:acme:1", company: "Acme", title: "Analyst" }] }, error: null });
  }),
}));

vi.mock("@/lib/resume-matches", async (orig) => {
  const actual = await orig<typeof import("@/lib/resume-matches")>();
  return { ...actual, findResumeMatches: vi.fn((text: string) => (h.match ? h.match(text) : NEVER())) };
});

vi.mock("@/lib/account-job-actions", async (orig) => {
  const actual = await orig<typeof import("@/lib/account-job-actions")>();
  return {
    ...actual,
    saveJobToTracker: vi.fn(() => { h.saveJobCalls++; return h.saveJob ? h.saveJob() : Promise.resolve({ ok: true, already: false, row: null }); }),
    enrichTrackedJob: vi.fn(async () => ({})),
    saveSearchWithAlert: vi.fn(async () => "created"),
  };
});

import { AccountCardBoundary } from "@/components/account/AccountCardBoundary";
import { CompaniesYouFollow } from "@/components/account/CompaniesYouFollow";
import { ClosingSoonStrip, clearFillCurveCache, useFillCurves, CurvesFailedLine } from "@/components/account/ClosingSoon";
import { JobsForYouCard } from "@/components/account/JobsForYouCard";
import { clearTrackerIntelCache } from "@/components/account/TrackerRowIntel";
import { followCompany, resetFollows, type FollowRow } from "@/lib/company-follows";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import { READ_TIMEOUT_MS, withTimeout, ReadTimeout } from "@/lib/account-reads";
import type { WindowCurve } from "@/lib/closing-window";

const CURVE: WindowCurve = {
  observability_bucket: "full_read", watched_from: "2026-09-01", sufficient: true, dated_coverage: 0.8, tracking_days: 60,
  fill_rate_14: 0.55, fill_rate_14_lo: 0.45, fill_rate_14_hi: 0.65, median_days_to_fill: 12, median_censored: false, dated_n: 140,
};
const follow = (over: Partial<FollowRow> = {}): FollowRow => ({ id: "f1", name: "New roles at Acme", params: { company: "acme" }, last_seen_at: "2026-12-01T00:00:00Z", digest_opt_in: false, ...over });
const RESUME = "Data analyst with six years of SQL, Python and dashboard work for retail and logistics teams in Austin, Texas. ".repeat(3);
const refusal429 = (resetAt: string) => ({
  data: null,
  error: { message: "429", context: { status: 429, clone: () => ({ json: async () => ({ error: "board_budget", code: "address", limit: 100, resetAt }) }) } },
});
const advance = async (ms: number) => { await act(async () => { vi.advanceTimersByTime(ms); }); };

beforeEach(() => {
  Object.assign(h, { searches: [], searchRead: null, inserts: [], updates: [], updateError: null, rpc: null, rpcs: [], board: null, boardCalls: [], match: null, saveJob: null, saveJobCalls: 0, toasts: [] });
  resetFollows();
  clearFillCurveCache();
  clearTrackerIntelCache();
  clearBoardBudgetRefusal();
  try { sessionStorage.clear(); } catch { /* none */ }
});
afterEach(() => { cleanup(); vi.useRealTimers(); });


/** What the account page hands the card: the board page's own verdict. */
const boardVerdict: HiringVerdictFn = (curve, growth) =>
  activelyHiringVerdict(gatedVerdict((curve ?? undefined) as BoardFillCurve | undefined), growthVerdict(growth ?? null));

describe("the read clock", () => {
  it("rejects with a timeout after 15 seconds, and passes an answer through", async () => {
    vi.useFakeTimers();
    expect(READ_TIMEOUT_MS).toBeLessThanOrEqual(15_000);
    const late = withTimeout(NEVER());
    vi.advanceTimersByTime(READ_TIMEOUT_MS + 1);
    await expect(late).rejects.toBeInstanceOf(ReadTimeout);
    await expect(withTimeout(Promise.resolve(7))).resolves.toBe(7);
  });
});

describe("AccountCardBoundary", () => {
  const Bomb = () => { throw new Error("boom"); };
  it("(1) a card that throws shows its own Try again; the card beside it stays", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<><AccountCardBoundary name="bad"><Bomb /></AccountCardBoundary><AccountCardBoundary name="good"><p>Still here</p></AccountCardBoundary></>);
    expect(screen.getByRole("alert")).toHaveTextContent("This part of your account couldn't load. Nothing is lost.");
    expect(screen.getByText("Still here")).toBeInTheDocument();
    err.mockRestore();
  });

  it("(1) Try again mounts the card afresh", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    let fail = true;
    const Flaky = () => { if (fail) throw new Error("once"); return <p>Back</p>; };
    render(<AccountCardBoundary name="flaky"><Flaky /></AccountCardBoundary>);
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("Back")).toBeInTheDocument();
    err.mockRestore();
  });

  it("(1) a row's quiet piece that throws renders nothing, not a card", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(<AccountCardBoundary name="row" quiet><Bomb /></AccountCardBoundary>);
    expect(container.innerHTML).toBe("");
    err.mockRestore();
  });
});

describe("Companies you follow", () => {
  it("(2) a follows read that never answers is failed at 15 seconds, with Try again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.searchRead = NEVER;
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    expect(screen.getByText("Loading the companies you follow…")).toBeInTheDocument();
    await advance(READ_TIMEOUT_MS + 10);
    expect(await screen.findByText(/couldn't load the companies you follow/)).toBeInTheDocument();
    h.searchRead = null;
    h.searches = [follow()];
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Acme")).toBeInTheDocument();
  });

  it("(2) a board read that fails says so with Try again, which reads again", async () => {
    h.searches = [follow()];
    let calls = 0;
    h.board = async () => { calls++; return calls <= 2 ? { data: null, error: { message: "down" } } : { data: { total: 4, jobs: [] }, error: null }; };
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    expect(await screen.findByText(/Their board didn't answer just now/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("4 open jobs")).toBeInTheDocument();
  });

  it("(2) a board refusal says when it resets and is not asked again", async () => {
    h.searches = [follow(), follow({ id: "f2", params: { company: "beta" }, name: "New roles at Beta" })];
    const resetAt = new Date(Date.now() + 3_600_000).toISOString();
    h.board = async () => refusal429(resetAt);
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    await waitFor(() => expect(document.querySelectorAll("[data-board-refused]").length).toBeGreaterThan(0));
    expect(document.querySelector("[data-board-refused]")).toHaveTextContent(/used up\. It resets at/);
    const asked = h.boardCalls.length;
    await new Promise((r) => setTimeout(r, 50));
    expect(h.boardCalls.length).toBe(asked);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("(2) the hiring-record read that fails says so with Try again", async () => {
    h.searches = [follow()];
    let fail = true;
    h.rpc = async (fn) => (fn === "get_company_fill_curve" && fail ? { data: null, error: { message: "down" } } : { data: [], error: null });
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    const line = await screen.findByText(/couldn't read these employers' hiring records/);
    fail = false;
    fireEvent.click(line.querySelector("button")!);
    await waitFor(() => expect(document.querySelector("[data-curves-failed]")).toBeNull());
  });

  it("(3) two quick clicks on Follow write one row", async () => {
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    await screen.findByText(/You don't follow any company yet/);
    h.rpc = async (fn) => (fn === "get_company_suggest" ? { data: [{ name: "Acme", tokens: ["acme"] }], error: null } : { data: [], error: null });
    fireEvent.change(screen.getByLabelText("Follow a company: type its name"), { target: { value: "acm" } });
    const btn = await screen.findByRole("button", { name: "Follow" }, { timeout: 2000 });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await waitFor(() => expect(h.inserts.length).toBe(1));
    await new Promise((r) => setTimeout(r, 60));
    expect(h.inserts.length).toBe(1);
  });

  it("(3) two follows of one employer sent before either answers write one row", async () => {
    const [a, b] = await Promise.all([
      followCompany("u1", "acme", "New roles at Acme", "en"),
      followCompany("u1", "acme", "New roles at Acme", "en"),
    ]);
    expect([a, b]).toEqual(["followed", "followed"]);
    expect(h.inserts.length).toBe(1);
  });

  it("(3) two quick clicks on the bell write once", async () => {
    h.searches = [follow()];
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    const bell = await screen.findByRole("button", { name: "Email me their new roles" });
    fireEvent.click(bell);
    fireEvent.click(bell);
    await waitFor(() => expect(h.updates.length).toBe(1));
  });

  it("(4) a refused bell goes back to off and says so", async () => {
    h.searches = [follow()];
    h.updateError = { message: "denied" };
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Email me their new roles" }));
    await waitFor(() => expect(h.toasts.some((t) => /back as it was/.test(t))).toBe(true));
    expect(screen.getByRole("button", { name: "Email me their new roles" })).toHaveAttribute("aria-pressed", "false");
  });

  it("(2) a company lookup that fails says so with Try again", async () => {
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    await screen.findByText(/You don't follow any company yet/);
    let fail = true;
    h.rpc = async (fn) => (fn === "get_company_suggest" ? (fail ? { data: null, error: { message: "x" } } : { data: [{ name: "Acme", tokens: ["acme"] }], error: null }) : { data: [], error: null });
    fireEvent.change(screen.getByLabelText("Follow a company: type its name"), { target: { value: "acm" } });
    const msg = await screen.findByText(/company lookup didn't answer/, {}, { timeout: 2000 });
    fail = false;
    fireEvent.click(msg.querySelector("button")!);
    expect(await screen.findByTestId("follow-hits", {}, { timeout: 2000 })).toHaveTextContent("Acme");
  });

  it("(5) 100 saved searches: the follows among them, eight read, the rest counted", async () => {
    h.searches = Array.from({ length: 100 }, (_, i) => (i % 2 === 0
      ? follow({ id: `f${i}`, params: { company: `co${i}` }, name: `New roles at Co${i}` })
      : { id: `s${i}`, name: `search ${i}`, params: { q: `role ${i}` }, last_seen_at: null }));
    h.board = async () => ({ data: { total: 1, jobs: [] }, error: null });
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    expect(await screen.findByText("50 followed")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-followed]")).toHaveLength(8);
    expect(screen.getByText("42 more under Saved searches.")).toBeInTheDocument();
    await waitFor(() => expect(h.boardCalls.length).toBe(16));
  });

  it("(5) rows missing optional fields render, and broken rows are skipped", async () => {
    h.searches = [
      { id: "f1", name: "", params: { company: "acme" } },
      { id: "x", name: "broken", params: null },
      { name: "no id", params: { company: "beta" } },
      null,
    ];
    h.board = async () => ({ data: { jobs: [{ id: 5 }, null, { title: "Analyst" }] }, error: null });
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    expect(await screen.findByText("1 followed")).toBeInTheDocument();
    expect(await screen.findByText("0 open jobs")).toBeInTheDocument();
    expect(screen.getByText("Analyst")).toBeInTheDocument();
    expect(screen.getByText("acme")).toBeInTheDocument();
  });

  it("(5) a slow board shows its reading state, then the answer", async () => {
    h.searches = [follow({ last_seen_at: null })];
    const d = deferred<unknown>();
    h.board = () => d.promise;
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    expect(await screen.findByText("Reading their board…")).toBeInTheDocument();
    await act(async () => { d.resolve({ data: { total: 9, jobs: [] }, error: null }); });
    expect(await screen.findByText("9 open jobs")).toBeInTheDocument();
  });

  it("(6) an answer for the résumé title the card no longer shows is dropped", async () => {
    h.searches = [follow({ last_seen_at: null })];
    const old = deferred<unknown>();
    h.board = (body) => (body.q === "Nurse" ? old.promise : Promise.resolve({ data: { total: 3, jobs: [] }, error: null }));
    const { rerender } = render(<MemoryRouter><CompaniesYouFollow userId="u1" role="Nurse" verdict={boardVerdict} /></MemoryRouter>);
    await screen.findByText("Reading their board…");
    rerender(<MemoryRouter><CompaniesYouFollow userId="u1" role="Analyst" verdict={boardVerdict} /></MemoryRouter>);
    expect(await screen.findByText("3 open Analyst jobs")).toBeInTheDocument();
    await act(async () => { old.resolve({ data: { total: 99, jobs: [] }, error: null }); });
    expect(screen.queryByText(/99 open/)).toBeNull();
    expect(screen.getByText("3 open Analyst jobs")).toBeInTheDocument();
  });
});

function CurvesProbe({ tokens }: { tokens: string[] }) {
  const c = useFillCurves(tokens);
  return <div>{c.failed ? <CurvesFailedLine onRetry={c.retry} /> : <span data-curve={String(!!c.curveOf(tokens[0] ?? ""))} />}</div>;
}

describe("Apply before it closes", () => {
  it("(2) a fill-curve read that never answers fails at 15 seconds, and Try again asks again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.rpc = () => NEVER();
    render(<CurvesProbe tokens={["acme"]} />);
    await advance(READ_TIMEOUT_MS + 10);
    expect(await screen.findByText(/couldn't read how long these employers' postings usually stay up/)).toBeInTheDocument();
    h.rpc = async () => ({ data: [{ company_token: "acme", ...CURVE }], error: null });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(document.querySelector("[data-curve]")).toHaveAttribute("data-curve", "true"));
    expect(h.rpcs.filter((f) => f === "get_company_fill_curve")).toHaveLength(2);
  });

  it("(2) a failed fill-curve read is not retried on its own", async () => {
    h.rpc = async () => ({ data: null, error: { message: "down" } });
    render(<CurvesProbe tokens={["acme"]} />);
    await screen.findByText(/couldn't read how long/);
    await new Promise((r) => setTimeout(r, 50));
    expect(h.rpcs.filter((f) => f === "get_company_fill_curve")).toHaveLength(1);
  });

  it("(6) an answer that lands after the card left the page sets nothing", async () => {
    const d = deferred<unknown>();
    h.rpc = () => d.promise;
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { unmount } = render(<CurvesProbe tokens={["acme"]} />);
    unmount();
    await act(async () => { d.resolve({ data: [{ company_token: "acme", ...CURVE }], error: null }); });
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });

  it("(5) 2,000 tracker rows: the strip lists the five most urgent", () => {
    const rows = Array.from({ length: 2000 }, (_, i) => ({
      id: `r${i}`, company: `Co${i}`, role: "Analyst", status: i % 3 === 0 ? "saved" : "applied", job_id: `greenhouse:co${i % 40}:${i}`,
      lifecycle_outcome: "still_standing", days_standing: i % 30,
    }));
    render(<ClosingSoonStrip rows={rows} curveOf={() => CURVE} />);
    expect(document.querySelectorAll("[data-closing-row]")).toHaveLength(5);
  });

  it("(5) rows and curves missing optional fields render nothing rather than break", () => {
    const rows = [
      { id: "a", company: "A", role: "", status: "saved", job_id: "greenhouse:a:1", lifecycle_outcome: "still_standing", days_standing: 20 },
      { id: "b", company: "B", role: "R", status: "saved" },
      { id: "c", company: "C", role: "R", status: "saved", job_id: "greenhouse:c:1", lifecycle_outcome: "still_standing", days_standing: 20 },
    ];
    render(<ClosingSoonStrip rows={rows} curveOf={(tok) => (tok === "a" ? CURVE : ({ median_days_to_fill: 5 } as WindowCurve))} />);
    const items = document.querySelectorAll("[data-closing-row]");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("A");
  });
});

const MATCH = (id: string) => ({ id, company: "Acme", title: `Analyst ${id}`, location: "Austin", postedAt: null, category: null, salary: null, applyUrl: "https://x.example", fit: 25 });
const RESULT = (ids: string[]) => ({ matches: ids.map(MATCH), retrieval: { by: "resume", role: "Data Analyst" }, search: { q: "Data Analyst" }, boardTotal: 10, fitFailed: 0, fitLimit: null });

describe("Jobs for you (touched this round)", () => {
  it("(2) a board refusal says when it resets, and Try again is not offered or sent", async () => {
    const resetAt = new Date(Date.now() + 3_600_000).toISOString();
    h.match = () => Promise.reject(refusal429(resetAt).error);
    render(<MemoryRouter><JobsForYouCard userId="u1" resumeText={RESUME} industry={null} trackedJobIds={new Set()} /></MemoryRouter>);
    expect(await screen.findByText(/allowance for your connection is used up\. It resets at/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("(2) a search that never answers fails with Try again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.match = () => NEVER();
    render(<MemoryRouter><JobsForYouCard userId="u1" resumeText={RESUME} industry={null} trackedJobIds={new Set()} /></MemoryRouter>);
    expect(screen.getByText("Finding live jobs for your résumé…")).toBeInTheDocument();
    await advance(60_010);
    expect(await screen.findByText("The job board didn't answer just now.")).toBeInTheDocument();
    h.match = async () => RESULT(["greenhouse:acme:1"]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Analyst greenhouse:acme:1")).toBeInTheDocument();
  });

  it("(3) two quick clicks on Save to tracker save once", async () => {
    h.match = async () => RESULT(["greenhouse:acme:1"]);
    const d = deferred<unknown>();
    h.saveJob = () => d.promise;
    render(<MemoryRouter><JobsForYouCard userId="u1" resumeText={RESUME} industry={null} trackedJobIds={new Set()} /></MemoryRouter>);
    const btn = await screen.findByRole("button", { name: /Save Analyst greenhouse:acme:1 to your tracker/ });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await act(async () => { d.resolve({ ok: true, already: false, row: null }); });
    expect(h.saveJobCalls).toBe(1);
  });

  it("(4) a refused save puts the button back and says so", async () => {
    h.match = async () => RESULT(["greenhouse:acme:1"]);
    h.saveJob = async () => ({ ok: false });
    render(<MemoryRouter><JobsForYouCard userId="u1" resumeText={RESUME} industry={null} trackedJobIds={new Set()} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /Save Analyst greenhouse:acme:1 to your tracker/ }));
    await waitFor(() => expect(h.toasts).toContain("Couldn't save that job. Try again."));
    expect(screen.getByRole("button", { name: /Save Analyst greenhouse:acme:1 to your tracker/ })).not.toBeDisabled();
  });

  it("(5) a new account with no résumé asks for one and reads nothing", () => {
    render(<MemoryRouter><JobsForYouCard userId="u1" resumeText={null} industry={null} trackedJobIds={new Set()} /></MemoryRouter>);
    expect(screen.getByText(/Add your résumé and we'll show live jobs/)).toBeInTheDocument();
    expect(h.boardCalls).toHaveLength(0);
  });

  it("(6) the answer for a résumé that was replaced is dropped", async () => {
    const first = deferred<unknown>();
    h.match = (text) => (text.startsWith("Data") ? first.promise : Promise.resolve(RESULT(["greenhouse:acme:2"])));
    const { rerender } = render(<MemoryRouter><JobsForYouCard userId="u1" resumeText={RESUME} industry={null} trackedJobIds={new Set()} /></MemoryRouter>);
    rerender(<MemoryRouter><JobsForYouCard userId="u1" resumeText={`Nurse ${RESUME}`} industry={null} trackedJobIds={new Set()} /></MemoryRouter>);
    expect(await screen.findByText("Analyst greenhouse:acme:2")).toBeInTheDocument();
    await act(async () => { first.resolve(RESULT(["greenhouse:acme:1"])); });
    expect(screen.queryByText("Analyst greenhouse:acme:1")).toBeNull();
  });

  it("(2) the closing windows that could not be read say so under the jobs", async () => {
    h.match = async () => RESULT(["greenhouse:acme:1"]);
    h.rpc = async (fn) => (fn === "get_company_fill_curve" ? { data: null, error: { message: "down" } } : { data: [], error: null });
    render(<MemoryRouter><JobsForYouCard userId="u1" resumeText={RESUME} industry={null} trackedJobIds={new Set()} /></MemoryRouter>);
    expect(await screen.findByText(/couldn't read how long these employers' postings usually stay up/)).toBeInTheDocument();
  });
});
