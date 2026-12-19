/**
 * FOLLOW A COMPANY, AND APPLY BEFORE IT CLOSES, ON THE PAGE (account, 2026-12-19).
 *
 * A follow is a saved search with the employer scope and nothing else, the
 * row the employer page's watch writes, saved with its email OFF; the card's
 * bell turns the existing daily digest on. A board name two hiring systems
 * share cannot be followed. The Companies you follow card shows the board's
 * positive hiring verdict only, open jobs in the résumé's title, new since
 * the last visit, and a layoff filing made public in the last 90 days; it has
 * loading, empty and failed states. The window line and the closing-soon
 * strip print only a stated window, with its sample.
 */
import { activelyHiringVerdict, gatedVerdict, growthVerdict } from "@/pages/Jobs";
import type { HiringVerdictFn } from "@/lib/tracker-intel";
import type { FillCurve as BoardFillCurve } from "@/lib/board-job";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({
  searches: [] as unknown[],
  readFails: false,
  inserts: [] as Array<Record<string, unknown>>,
  insertError: null as null | { code?: string; message?: string },
  updates: [] as Array<{ patch: Record<string, unknown>; id: unknown }>,
  deletes: [] as unknown[],
  heldByName: null as null | Record<string, unknown>,
  rpcs: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  curves: [] as Array<Record<string, unknown>>,
  growth: [] as Array<Record<string, unknown>>,
  layoffs: [] as Array<Record<string, unknown>>,
  board: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/integrations/supabase/client", () => {
  const searches = () => {
    const q: Record<string, unknown> = {};
    const chain = {
      select: (cols: string) => { q.cols = cols; return chain; },
      order: () => chain,
      limit: async () => (h.readFails ? { data: null, error: { message: "down" } } : { data: h.searches, error: null }),
      eq: (k: string, v: unknown) => { q[k] = v; return chain; },
      maybeSingle: async () => ({ data: h.heldByName, error: null }),
      insert: async (row: Record<string, unknown>) => { h.inserts.push(row); return { error: h.insertError }; },
      update: (patch: Record<string, unknown>) => ({ eq: async (_k: string, id: unknown) => { h.updates.push({ patch, id }); return { error: null }; } }),
      delete: () => ({ eq: async (_k: string, id: unknown) => { h.deletes.push(id); return { error: null }; } }),
    };
    return chain;
  };
  return {
    supabase: {
      from: (t: string) => (t === "user_job_searches" ? searches() : {}),
      rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
        h.rpcs.push({ fn, args });
        if (fn === "get_company_fill_curve") return { data: h.curves, error: null };
        if (fn === "get_company_growth") return { data: h.growth, error: null };
        if (fn === "get_employer_layoff_filings") return { data: h.layoffs, error: null };
        if (fn === "get_company_suggest") return { data: [{ name: "Acme Corp", tokens: ["acme", "acmeeu"], open_roles: 42 }], error: null };
        return { data: null, error: null };
      }),
      functions: { invoke: vi.fn() },
      auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    },
  };
});

vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => {
    h.board.push(body);
    if (body.countOnly) return { data: { total: 3 }, error: null };
    return { data: { total: 7, jobs: [{ id: "greenhouse:acme:1", company: "Acme Corp", title: "Data Analyst" }, { id: "greenhouse:acme:2", company: "Acme Corp", title: "Senior Data Analyst" }] }, error: null };
  }),
}));

import { followCompany, followParams, follows, followableToken, isFollow, loadFollows, resetFollows, setFollowMail, type FollowRow } from "@/lib/company-follows";
import { CompaniesYouFollow, FollowButton, filedWithin } from "@/components/account/CompaniesYouFollow";
import { ClosingSoonStrip, CloseWindowLine, clearFillCurveCache } from "@/components/account/ClosingSoon";
import { clearTrackerIntelCache } from "@/components/account/TrackerRowIntel";
import { BOARD_COLLISION_ROWS } from "@/lib/board-collisions";
import type { WindowCurve } from "@/lib/closing-window";

const CURVE: WindowCurve = {
  observability_bucket: "full_read", watched_from: "2026-09-01", sufficient: true, dated_coverage: 0.8, tracking_days: 60,
  fill_rate_14: 0.55, fill_rate_14_lo: 0.45, fill_rate_14_hi: 0.65, median_days_to_fill: 12, median_censored: false, dated_n: 140,
};

const SHARED = BOARD_COLLISION_ROWS[0][0];
const follow = (over: Partial<FollowRow> = {}): FollowRow => ({
  id: "f1", name: "New roles at Acme Corp", params: { company: "acme" }, last_seen_at: "2026-12-01T00:00:00Z", digest_opt_in: false, ...over,
});
const today = new Date().toISOString().slice(0, 10);
const LAYOFF = {
  lf_company_token: "acme", lf_source: "state_warn", lf_relation: "filer", lf_filer: "Acme Corp", lf_source_url: "https://example.gov/warn/1",
  lf_source_name: "State WARN", lf_read_at: new Date().toISOString(), lf_event_date: today, lf_public_date: today, lf_workers: 120,
};

beforeEach(() => {
  Object.assign(h, { searches: [], readFails: false, inserts: [], insertError: null, updates: [], deletes: [], heldByName: null, rpcs: [], curves: [], growth: [], layoffs: [], board: [] });
  resetFollows();
  clearFillCurveCache();
  clearTrackerIntelCache();
});
afterEach(cleanup);


/** What the account page hands the card: the board page's own verdict. */
const boardVerdict: HiringVerdictFn = (curve, growth) =>
  activelyHiringVerdict(gatedVerdict((curve ?? undefined) as BoardFillCurve | undefined), growthVerdict(growth ?? null));

describe("a follow is a saved search with the employer scope", () => {
  it("is an employer scope and nothing else", () => {
    expect(isFollow({ company: "acme" })).toBe(true);
    expect(isFollow({ company: "acme", companies: ["acme", "acmeeu"] })).toBe(true);
    expect(isFollow({ company: "acme", q: "analyst" })).toBe(false);
    expect(isFollow({ q: "analyst" })).toBe(false);
    expect(isFollow({ company: "acme", remote: false, q: "" })).toBe(true);
    expect(isFollow(null)).toBe(false);
  });

  it("saves the board first, with the employer's other boards", () => {
    expect(followParams("acme")).toEqual({ company: "acme" });
    expect(followParams("acme", ["acme", "acmeeu"])).toEqual({ company: "acme", companies: ["acme", "acmeeu"] });
  });

  it("knows which boards are followed, and never offers a shared board name", () => {
    expect(follows([follow({ params: { company: "acme", companies: ["acme", "acmeeu"] } })], "acmeeu")).toBe(true);
    expect(follows([follow()], "other")).toBe(false);
    expect(followableToken(SHARED)).toBe(false);
    expect(followableToken("acme")).toBe(true);
    expect(followableToken("")).toBe(false);
  });
});

describe("following writes the watch's row with its email off", () => {
  it("inserts the employer scope, digest off", async () => {
    expect(await followCompany("u1", "acme", "New roles at Acme Corp", "en")).toBe("followed");
    expect(h.inserts).toHaveLength(1);
    expect(h.inserts[0]).toMatchObject({ user_id: "u1", name: "New roles at Acme Corp", params: { company: "acme" }, digest_opt_in: false });
    expect(h.inserts[0]).not.toHaveProperty("digest_cadence");
  });

  it("an employer already followed is not written twice", async () => {
    h.searches = [follow()];
    expect(await followCompany("u1", "acme", "New roles at Acme Corp", "en")).toBe("already");
    expect(h.inserts).toHaveLength(0);
  });

  it("a name already held counts only when it holds this employer's scope", async () => {
    h.insertError = { code: "23505" };
    h.heldByName = { params: { company: "acme" } };
    expect(await followCompany("u1", "acme", "New roles at Acme Corp", "en")).toBe("already");
    h.heldByName = { params: { q: "acme" } };
    expect(await followCompany("u1", "acme", "New roles at Acme Corp", "en")).toBe("failed");
  });

  it("refuses a shared board name and says a refused write", async () => {
    expect(await followCompany("u1", SHARED, "x", "en")).toBe("failed");
    h.insertError = { code: "42501", message: "denied" };
    expect(await followCompany("u1", "acme", "New roles at Acme Corp", "en")).toBe("failed");
  });

  it("the bell turns the existing daily digest on, and off", async () => {
    expect(await setFollowMail("f1", true, "en")).toBe(true);
    expect(h.updates[0].patch).toMatchObject({ digest_opt_in: true, digest_cadence: "daily" });
    expect(await setFollowMail("f1", false, "en")).toBe(true);
    expect(h.updates[1].patch).toMatchObject({ digest_opt_in: false });
  });
});

describe("the Follow button", () => {
  it("follows from a job row and then reads Following", async () => {
    render(<MemoryRouter><FollowButton userId="u1" token="acme" company="Acme Corp" /></MemoryRouter>);
    const btn = await screen.findByRole("button", { name: "Follow Acme Corp" });
    await waitFor(() => expect(btn).not.toBeDisabled());
    h.searches = [follow()];
    fireEvent.click(btn);
    await waitFor(() => expect(screen.getByRole("button", { name: "You follow Acme Corp" })).toHaveAttribute("data-follow", "on"));
    expect(h.inserts[0]).toMatchObject({ params: { company: "acme" }, digest_opt_in: false });
  });

  it("renders nothing for a shared board name or a row with no board", () => {
    const { container } = render(<MemoryRouter><FollowButton userId="u1" token={SHARED} company="X" /><FollowButton userId="u1" token={null} company="Y" /></MemoryRouter>);
    expect(container.querySelector("[data-follow]")).toBeNull();
  });
});

describe("Companies you follow", () => {
  it("says it is loading, then that nothing is followed yet", async () => {
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role="Data Analyst" verdict={boardVerdict} /></MemoryRouter>);
    expect(screen.getByText("Loading the companies you follow…")).toBeInTheDocument();
    expect(await screen.findByText(/You don't follow any company yet/)).toBeInTheDocument();
  });

  it("says a failed read, and Try again reads again", async () => {
    h.readFails = true;
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    expect(await screen.findByText(/couldn't load the companies you follow/)).toBeInTheDocument();
    h.readFails = false;
    h.searches = [follow()];
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Acme Corp")).toBeInTheDocument();
  });

  it("shows the hiring verdict, open jobs in the résumé's title, new since the last visit and a recent layoff filing", async () => {
    h.searches = [follow(), { id: "s2", name: "analyst", params: { q: "analyst" }, last_seen_at: null }];
    h.growth = [{ company_token: "acme", verdict: "grew" }];
    h.layoffs = [LAYOFF];
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role="Data Analyst" verdict={boardVerdict} /></MemoryRouter>);
    expect(await screen.findByText("Acme Corp")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").filter((li) => li.hasAttribute("data-followed"))).toHaveLength(1);
    expect(await screen.findByText("7 open Data Analyst jobs")).toBeInTheDocument();
    expect(screen.getByText("3 new since your last visit")).toBeInTheDocument();
    expect(screen.getByText("Senior Data Analyst")).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector("[data-follow-hiring]")).not.toBeNull());
    await waitFor(() => expect(document.querySelector("[data-follow-layoff] [data-layoff-filing]")).not.toBeNull());
    const list = h.board.find((b) => !b.countOnly)!;
    expect(list).toMatchObject({ action: "list", companies: ["acme"], q: "Data Analyst" });
    const fresh = h.board.find((b) => b.countOnly)!;
    expect(fresh).toMatchObject({ companies: ["acme"], newSince: "2026-12-01T00:00:00Z" });
    // One batched read per fact for every followed employer.
    expect(h.rpcs.filter((r) => r.fn === "get_company_growth")).toHaveLength(1);
    expect(h.rpcs.find((r) => r.fn === "get_company_fill_curve")?.args).toEqual({ p_tokens: ["acme"] });
  });

  it("an unknown verdict and an old filing print nothing", async () => {
    h.searches = [follow()];
    h.growth = [{ company_token: "acme", verdict: "no-growth" }];
    h.layoffs = [{ ...LAYOFF, lf_public_date: "2026-01-02", lf_event_date: "2026-01-02" }];
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    expect(await screen.findByText("7 open jobs")).toBeInTheDocument();
    expect(document.querySelector("[data-follow-hiring]")).toBeNull();
    expect(document.querySelector("[data-follow-layoff]")).toBeNull();
    expect(filedWithin({ publicDate: today })).toBe(true);
    expect(filedWithin({ publicDate: "2020-01-01" })).toBe(false);
  });

  it("the bell switches the digest on for that employer, and Unfollow deletes the search", async () => {
    h.searches = [follow()];
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Email me their new roles" }));
    await waitFor(() => expect(h.updates[0]).toMatchObject({ id: "f1", patch: { digest_opt_in: true, digest_cadence: "daily" } }));
    expect(await screen.findByRole("button", { name: "Emailing you new roles daily" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Stop following/ }));
    await waitFor(() => expect(h.deletes).toEqual(["f1"]));
  });

  it("follows by name through the board's employer lookup, with every board of the employer", async () => {
    render(<MemoryRouter><CompaniesYouFollow userId="u1" role={null} verdict={boardVerdict} /></MemoryRouter>);
    await screen.findByText(/You don't follow any company yet/);
    fireEvent.change(screen.getByLabelText("Follow a company: type its name"), { target: { value: "acm" } });
    const hit = await screen.findByTestId("follow-hits", {}, { timeout: 2000 });
    expect(hit).toHaveTextContent("Acme Corp");
    fireEvent.click(screen.getByRole("button", { name: "Follow" }));
    await waitFor(() => expect(h.inserts[0]).toMatchObject({ params: { company: "acme", companies: ["acme", "acmeeu"] }, digest_opt_in: false }));
  });

  it("loadFollows keeps only employer scopes", async () => {
    h.searches = [follow(), { id: "s2", name: "x", params: { q: "x", company: "acme" }, last_seen_at: null }];
    await loadFollows();
    expect(follows([follow()], "acme")).toBe(true);
  });
});

describe("the window line and the closing-soon strip", () => {
  it("states the window with its sample, and marks a posting past it", () => {
    render(<CloseWindowLine company="Acme" age={14} curve={CURVE} />);
    const line = screen.getByTestId("close-window");
    expect(line).toHaveAttribute("data-urgency", "past");
    expect(line).toHaveTextContent("Apply this week");
    expect(line).toHaveTextContent("Posted 14 days ago.");
    expect(line).toHaveTextContent("Half of Acme's postings are taken down, and not put back up, within 12 days: measured over 140 postings Acme dated itself.");
  });

  it("an early posting gets the line and no marker; no age says so; no window prints nothing", () => {
    const { rerender, container } = render(<CloseWindowLine company="Acme" age={2} curve={CURVE} />);
    expect(screen.getByTestId("close-window")).not.toHaveTextContent("Apply this week");
    rerender(<CloseWindowLine company="Acme" age={null} curve={CURVE} />);
    expect(screen.getByTestId("close-window")).toHaveTextContent("The employer gives no posting date.");
    rerender(<CloseWindowLine company="Acme" age={20} curve={{ ...CURVE, median_censored: true }} />);
    expect(container.querySelector("[data-testid=close-window]")).toBeNull();
  });

  it("lists the urgent Saved rows, most urgent first, with the apply link", () => {
    const rows = [
      { id: "1", company: "Beta", role: "Analyst", status: "saved", job_id: "greenhouse:beta:1", lifecycle_outcome: "still_standing", days_standing: 8, apply_url: "https://beta.example/apply" },
      { id: "2", company: "Acme", role: "Engineer", status: "saved", job_id: "greenhouse:acme:1", lifecycle_outcome: "still_standing", days_standing: 30, apply_url: null },
      { id: "3", company: "Acme", role: "Old", status: "applied", job_id: "greenhouse:acme:2", lifecycle_outcome: "still_standing", days_standing: 30 },
    ];
    render(<ClosingSoonStrip rows={rows} curveOf={() => CURVE} />);
    const strip = screen.getByTestId("closing-soon");
    expect(strip).toHaveTextContent("Closing soon at these employers");
    const items = strip.querySelectorAll("[data-closing-row]");
    expect([...items].map((i) => i.getAttribute("data-closing-row"))).toEqual(["2", "1"]);
    expect(items[0]).toHaveTextContent("Posted 30 days ago; half of Acme's postings are down by day 12.");
    expect(items[1]).toHaveTextContent("Posted 8 days ago; half of Beta's postings are down by day 12, 4 days from now.");
    expect(items[1]).toHaveTextContent("From 140 postings it dated itself.");
    expect(items[1].querySelector("a")).toHaveAttribute("href", "https://beta.example/apply");
  });

  it("renders nothing when no Saved row is near its window", () => {
    const { container } = render(<ClosingSoonStrip rows={[]} curveOf={() => CURVE} />);
    expect(container.innerHTML).toBe("");
  });
});
