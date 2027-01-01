/**
 * ACCOUNTS-TOOLS ROUND 3: SAVED JOBS AND THE TRACKER (2026-12-30).
 *
 * M2, M3. The Today panels read the tracker's first page (100 rows) only: an
 * interview on row 101 never reached Do next, quiet applications past the
 * page never reached the follow-up queue, and the insights printed a reply
 * rate over 100 rows of 130. They now read the whole pipeline (lib/tracker-pipeline).
 * L3. A stage chip counting more rows than are loaded says how many are shown.
 * M4. A delete waiting in its Undo window is sent when the tab closes or the
 * page is put away, not only when the page unmounts.
 * M7, L1. An Undo of a stage move puts back exactly what the move changed
 * (the applied day too); a refused Undo leaves the row at the move.
 * F1. Reminders on rows: Remind me on a row, the reminders card on Today, no
 * mail; before migration 20261230100000 nothing shows.
 *
 * Review of round 3: PostgREST answers at most 1,000 rows per response (the
 * fake does too), so the whole-tracker reads come in two ranges and say when
 * they stopped at the 2,000 cap; a delete sent as the tab closes is a
 * keepalive fetch, and on a desktop a tab switch does not end the Undo window.
 *
 * The real Account page, with the database faked as the round-10 sweep fakes it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
type Row = Record<string, unknown>;
type Op = "select" | "update" | "insert" | "upsert" | "delete";

const world = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  reads: [] as Array<{ table: string; from?: number; to?: number; cols?: string }>,
  leave: [] as Array<{ url: string; method?: string; keepalive?: boolean; auth?: string }>,
  fail: [] as Array<{ table: string; op: string; code?: string }>,
  toasts: { error: [] as string[], success: [] as string[] },
  inserts: 0,
  inserted: null as Row | null,
  fit: null as null | Promise<unknown>,
  posting: null as string | null,
  noRow: [] as string[],
  pinFails: false,
  accountDown: false,
  updated: [] as Array<{ table: string; patch: Row; hit: number }>,
  deleted: [] as Array<{ table: string; at: number }>,
  noReminderColumn: false,
  upserts: [] as Row[],
  lifecycle: null as unknown,
  toastOpts: [] as Array<{ msg: string; opts?: { action?: { label: string; onClick: () => void } } }>,
  plain: [] as Array<{ msg: string; opts?: { action?: { label: string; onClick: () => void } } }>,
}));

vi.mock("sonner", () => ({
  toast: Object.assign((m: string, opts?: { action?: { label: string; onClick: () => void } }) => { world.plain.push({ msg: m, opts }); }, {
    error: (m: string) => { world.toasts.error.push(m); },
    info: (m: string) => { world.toasts.success.push(m); },
    success: (m: string, opts?: { action?: { label: string; onClick: () => void } }) => { world.toasts.success.push(m); world.toastOpts.push({ msg: m, opts }); },
  }),
}));
vi.mock("@/integrations/supabase/client", () => {
  const query = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op: Op = "select";
    let written: Row | null = null; let patch: Row | null = null;
    let limit = Infinity; let from = 0; let to = Infinity; let count = false; let missingColumn = false; let cols = "";
    const refused = () => world.fail.find((f) => f.table === table && f.op === op);
    const rows = () => [...(world.db[table] ?? [])].filter((r) => filters.every((f) => f(r)));
    const run = () => {
      if (missingColumn) return { data: null, error: { code: "42703", message: "column user_applications.remind_on does not exist" }, count: null };
      const f = refused();
      if (f) return { data: null, error: { code: f.code ?? "42501", message: "refused" }, count: null };
      if (op === "update" && world.noRow.includes(table)) return { data: [], error: null };
      if (op === "update") {
        const hit = rows();
        world.updated.push({ table, patch: patch!, hit: hit.length });
        return { data: hit.map((r) => ({ ...r, ...patch })), error: null };
      }
      if (op !== "select") return { data: written ? [written] : [], error: null };
      world.reads.push({ table, from, to: Number.isFinite(to) ? to : undefined, cols });
      const all = rows();
      // PostgREST's max-rows: never more than 1,000 rows in one answer, whatever was asked.
      return { data: all.slice(from, Math.min(to + 1, from + limit, from + 1000)), error: null, count: count ? all.length : null };
    };
    const impl: Record<string, (...a: unknown[]) => unknown> = {
      select: (c?: unknown, o?: unknown) => { cols = typeof c === "string" ? c : ""; if ((o as { count?: string } | undefined)?.count) count = true; return chain; },
      eq: (c, v) => { filters.push((r) => !((c as string) in r) || r[c as string] === v); return chain; },
      neq: (c, v) => { filters.push((r) => r[c as string] !== v); return chain; },
      not: (c, _op, _v) => { if (c === "remind_on" && world.noReminderColumn) missingColumn = true; filters.push((r) => r[c as string] != null); return chain; },
      limit: (n) => { limit = n as number; return chain; },
      range: (a, b) => { from = a as number; to = b as number; return chain; },
      update: (r) => { op = "update"; patch = r as Row; return chain; },
      insert: (r) => { op = "insert"; world.inserts++; world.inserted = r as Row; written = { id: "app-new", status: "applied", applied_at: "2026-12-19", ...(r as Row) }; return chain; },
      upsert: (r) => { op = "upsert"; world.upserts.push(r as Row); written = {}; return chain; },
      delete: () => { op = "delete"; world.deleted.push({ table, at: Date.now() }); written = { id: "x" }; return chain; },
      maybeSingle: async () => { if (table === "user_scans" && world.pinFails) return { data: null, error: { code: "57014" } }; const r = run(); return { ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data }; },
      single: async () => { const r = run(); return { ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data }; },
    };
    const chain: Record<string, unknown> = new Proxy({}, {
      get: (_t, p) => {
        if (p === "then") return (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad);
        if (typeof p === "string" && p in impl) return impl[p];
        return () => chain;
      },
    });
    return chain;
  };
  return {
    supabase: {
      from: (t: string) => query(t),
      rpc: async (fn: string) => ({ data: fn === "get_application_lifecycle" ? world.lifecycle : null, error: null }),
      functions: {
        invoke: async (fn: string) => (fn === "get-account-data"
        ? world.accountDown ? { data: null, error: { message: "down" } } : { data: { credits: 0, purchases: [], passes: [], orders: [], mailboxProven: true }, error: null }
          : fn === "application-fit" && world.fit ? world.fit
          : { data: null, error: null }),
      },
      auth: { getSession: async () => ({ data: { session: null }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    },
  };
});
const auth = vi.hoisted(() => ({
  session: { access_token: "jwt", user: { id: "u1" } } as { access_token: string; user: { id: string } },
  user: { id: "u1", email: "u@example.com", created_at: "2026-01-05T10:00:00Z" },
  loading: false,
  signOut: async () => undefined,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ ...auth }) }));
vi.mock("@/lib/job-link", async (orig) => ({
  ...(await orig<typeof import("@/lib/job-link")>()),
  readJobLink: async () => ({ company: "Acme", role: "Analyst", jobId: "greenhouse:acme:77", location: null, posting: world.posting }),
}));
vi.mock("@/hooks/use-pro-subscription", () => ({ useProSubscription: () => ({ pro: { active: false } }) }));
vi.mock("@/pages/Jobs", async () => ({
  FILL_RATE_MIN_TRACKING_DAYS: (await import("@/lib/hiring-record-gate")).FILL_RATE_MIN_TRACKING_DAYS,
  gatedVerdict: () => "unknown", growthVerdict: () => "unknown", activelyHiringVerdict: () => "unknown",
}));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/ProSubscriptionCard", () => ({ ProSubscriptionCard: () => null }));
import Account from "@/pages/Account";
import { resetSavedSearchesRead } from "@/lib/saved-searches-read";
import { resetFollows } from "@/lib/company-follows";
import { resetHiddenSavedSearches } from "@/lib/saved-search-hidden";
import { dayFromToday } from "@/lib/tracker-reminders";

vi.setConfig({ testTimeout: 30_000 });

const DAY = 86_400_000;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const ago = (n: number) => new Date(Date.now() - n * DAY).toISOString();
const ahead = (n: number) => `${ymd(new Date(Date.now() + n * DAY))}T00:00:00Z`;
const settle = async (n = 25) => { await act(async () => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const mount = async (path: string) => { render(<MemoryRouter initialEntries={[path]}><Account /></MemoryRouter>); await settle(); };
const row = (i: number, extra: Row = {}): Row => ({
  id: `a-${i}`, user_id: "u1", company: `Fresh${i}`, role: `Role${i}`, status: "applied", scan_id: null, scan_score: null, fit_pct: null,
  created_at: ago(1), status_changed_at: ago(1), applied_at: ymd(new Date(Date.now() - DAY)), job_id: null, apply_url: null,
  posting_closed_at: null, interview_at: null, notes: null, job_posting: null, location: null, followed_up_at: null, ...extra,
});
/**
 * 130 rows: the newest 100 (the first page) were sent yesterday; past them an
 * interview tomorrow and 29 applications quiet for ten days.
 */
const bigTracker = () => [
  ...Array.from({ length: 100 }, (_, i) => row(i)),
  row(100, { company: "OldInterviewCo", role: "Analyst", status: "interviewing", interview_at: ahead(1), status_changed_at: ago(20), applied_at: ymd(new Date(Date.now() - 30 * DAY)) }),
  ...Array.from({ length: 29 }, (_, i) => row(101 + i, { company: `Quiet${101 + i}`, status_changed_at: ago(10), applied_at: ymd(new Date(Date.now() - 10 * DAY)) })),
];

let vis: DocumentVisibilityState = "visible";
beforeEach(() => {
  Element.prototype.scrollIntoView = function () {};
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => vis });
  vis = "visible";
  world.leave = [];
  vi.stubGlobal("fetch", async (url: unknown, init?: RequestInit) => {
    const u = String(url);
    if (u.includes("/rest/v1/")) {
      world.leave.push({ url: u, method: init?.method, keepalive: init?.keepalive, auth: (init?.headers as Record<string, string> | undefined)?.Authorization });
      if (init?.method === "DELETE") world.deleted.push({ table: "user_applications", at: Date.now() });
      return new Response(JSON.stringify([{ id: "x" }]), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ jobs: [], total: 0 }), { status: 200, headers: { "content-type": "application/json" } });
  });
  world.db = { user_scans: [], user_profiles: [], user_applications: [], user_job_searches: [] };
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] }; world.updated = []; world.deleted = []; world.toastOpts = []; world.plain = []; world.upserts = [];
  world.noRow = []; world.pinFails = false; world.accountDown = false; world.posting = null; world.fit = null; world.lifecycle = null; world.noReminderColumn = false;
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  auth.user = { ...auth.user, id: "u1", email: "u@example.com" };
  localStorage.clear(); sessionStorage.clear();
  resetSavedSearchesRead(); resetFollows(); resetHiddenSavedSearches();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });
const coarse = (on: boolean) => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: on && q === "(pointer: coarse)", media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }));
};

describe("M2, M3: Today reads the whole tracker, not its first page", () => {
  it("an interview on row 101 reaches Do next, and the quiet applications past the page reach the follow-up queue", async () => {
    world.db.user_applications = bigTracker();
    await mount("/account");
    expect(document.body.textContent).toContain("Interview with OldInterviewCo tomorrow");
    // 29 quiet past the page; Do next carries two of them (after the interview), the queue the other 27.
    const q = screen.getByTestId("follow-up-queue");
    expect(q.querySelector("h2")!.textContent).toContain("27 follow-ups to send");
  });

  it("Mark followed up on a row past the page writes it and takes it off the queue", async () => {
    world.db.user_applications = bigTracker();
    await mount("/account");
    const q = screen.getByTestId("follow-up-queue");
    const first = q.querySelector<HTMLElement>("[data-fuq-row]")!;
    const id = first.getAttribute("data-fuq-row")!;
    expect(Number(id.replace("a-", ""))).toBeGreaterThanOrEqual(100);
    await act(async () => { fireEvent.click(within(first).getByRole("button", { name: /^Mark followed up/ })); });
    await settle();
    expect(world.updated.some((u) => u.table === "user_applications" && "followed_up_at" in u.patch)).toBe(true);
    expect(screen.getByTestId("follow-up-queue").querySelector(`[data-fuq-row="${id}"]`)).toBeNull();
    expect(screen.getByTestId("follow-up-queue").querySelector("h2")!.textContent).toContain("26 follow-ups to send");
  });

  it("the insights count all 130 applications, not the 100 on the page", async () => {
    world.db.user_applications = bigTracker();
    await mount("/account?view=applications");
    const replies = document.querySelector("[data-insight='replies']")!;
    expect(replies.textContent).toContain("Replies of 130 applications");
  });

  it("review: the pipeline is read in two answers of 1,000, so an interview on row 1,250 of 1,300 reaches Do next", async () => {
    world.db.user_applications = [
      ...Array.from({ length: 1249 }, (_, i) => row(i)),
      row(5000, { company: "DeepInterviewCo", role: "Analyst", status: "interviewing", interview_at: ahead(1), status_changed_at: ago(40), applied_at: ymd(new Date(Date.now() - 40 * DAY)) }),
      ...Array.from({ length: 50 }, (_, i) => row(6000 + i)),
    ];
    await mount("/account");
    const pipe = world.reads.filter((r) => r.table === "user_applications" && r.cols?.startsWith("id, status, applied_at"));
    expect(pipe.map((r) => [r.from, r.to])).toEqual([[0, 999], [1000, 1999]]);
    expect(document.body.textContent).toContain("Interview with DeepInterviewCo tomorrow");
    // Off the page: Do next names it, with no prep link to a row that is not drawn.
    expect(document.querySelector("[data-do-prep='a-5000']")).toBeNull();
    expect(document.querySelector("[data-pipeline-capped]")).toBeNull();
  });

  it("review: a read that reaches the 2,000 cap says the counts read the newest 2,000", async () => {
    world.db.user_applications = Array.from({ length: 2000 }, (_, i) => row(i));
    await mount("/account");
    expect(document.querySelector("[data-pipeline-capped]")!.textContent).toBe("These counts read your 2,000 newest applications, the tracker's limit. Older ones are not counted.");
  });

  it("review: one short answer is one request", async () => {
    world.db.user_applications = bigTracker();
    await mount("/account");
    const pipe = world.reads.filter((r) => r.table === "user_applications" && r.cols?.startsWith("id, status, applied_at"));
    expect(pipe.map((r) => [r.from, r.to])).toEqual([[0, 999]]);
  });

  it("L3: a stage chip that counts more rows than are loaded says so, with Load older beside it", async () => {
    world.db.user_applications = bigTracker();
    await mount("/account?view=applications");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Interviewing \d+$/ })); });
    const note = document.querySelector("[data-stage-loaded-note]");
    expect(note!.textContent).toContain("Showing 0 of 1 here");
    expect(within(note as HTMLElement).getByRole("button", { name: "Load older applications" })).toBeInTheDocument();
  });
});

describe("M4: a closed tab sends the deletes still waiting", () => {
  it("pagehide inside the Undo window sends the delete at once, as a keepalive fetch with the member's token", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://proj.example.co");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "pk_test");
    world.db.user_applications = [row(1), row(2)];
    await mount("/account?view=applications");
    const del = document.getElementById("app-row-a-1")!.querySelector<HTMLButtonElement>("[data-testid='row-delete']")!;
    await act(async () => { fireEvent.click(del); });
    expect(world.deleted).toHaveLength(0);
    // fetch is called inside the event (no await first): a desktop tab close cannot cancel it before it starts.
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    expect(world.leave).toEqual([{ url: "https://proj.example.co/rest/v1/user_applications?id=eq.a-1&select=id", method: "DELETE", keepalive: true, auth: "Bearer jwt" }]);
    await settle(5);
    // Sent once, and not again through the client.
    expect(world.deleted).toHaveLength(1);
    expect(world.toasts.error).toEqual([]);
  });

  it("on a desktop, a tab switch (hidden) sends nothing and Undo still brings the row back", async () => {
    coarse(false);
    world.db.user_applications = [row(1), row(2)];
    await mount("/account?view=applications");
    const del = document.getElementById("app-row-a-1")!.querySelector<HTMLButtonElement>("[data-testid='row-delete']")!;
    await act(async () => { fireEvent.click(del); });
    const said = world.plain.at(-1)!;
    vis = "hidden";
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    await settle(5);
    expect(world.deleted).toHaveLength(0);
    vis = "visible";
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    await act(async () => { said.opts!.action!.onClick(); });
    await settle(5);
    expect(document.getElementById("app-row-a-1")).not.toBeNull();
    expect(world.deleted).toHaveLength(0);
  });

  it("the page put away on a phone (hidden) sends it, and a later Undo cannot bring back a row already deleted", async () => {
    coarse(true);
    world.db.user_applications = [row(1), row(2)];
    await mount("/account?view=applications");
    const del = document.getElementById("app-row-a-1")!.querySelector<HTMLButtonElement>("[data-testid='row-delete']")!;
    await act(async () => { fireEvent.click(del); });
    const said = world.plain.at(-1)!;
    vis = "hidden";
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    await settle(5);
    expect(world.deleted).toHaveLength(1);
    vis = "visible";
    await act(async () => { said.opts!.action!.onClick(); });
    await settle(5);
    expect(document.getElementById("app-row-a-1")).toBeNull();
  });
});

describe("M7, L1: an Undo puts back exactly what the move changed", () => {
  it("Saved → Rejected → Undo puts back Saved and the day it was saved, not today", async () => {
    world.db.user_applications = [row(1, { status: "saved", applied_at: "2026-11-02" }), row(2)];
    await mount("/account?view=applications");
    await act(async () => { fireEvent.change(screen.getByRole("combobox", { name: "Status for Role1 at Fresh1" }), { target: { value: "rejected" } }); });
    await settle();
    const moved = world.updated.at(-1)!;
    expect(moved.patch).toMatchObject({ status: "rejected" });
    expect(moved.patch.applied_at).not.toBe("2026-11-02");
    const said = world.plain.at(-1)!;
    await act(async () => { said.opts!.action!.onClick(); });
    await settle();
    expect(world.updated.at(-1)!.patch).toMatchObject({ status: "saved", applied_at: "2026-11-02" });
  });

  it("a refused Undo leaves the row at the stage the database holds (the move), not the stage before it", async () => {
    world.db.user_applications = [row(1), row(2)];
    await mount("/account?view=applications");
    await act(async () => { fireEvent.change(screen.getByRole("combobox", { name: "Status for Role1 at Fresh1" }), { target: { value: "rejected" } }); });
    await settle();
    const said = world.plain.at(-1)!;
    world.fail = [{ table: "user_applications", op: "update" }];
    await act(async () => { said.opts!.action!.onClick(); });
    await settle();
    expect(world.toasts.error.at(-1)).toBe("Couldn't save that status — please try again.");
    const sel = screen.getByRole("combobox", { name: "Status for Role1 at Fresh1" }) as HTMLSelectElement;
    expect(sel.value).toBe("rejected");
  });
});

describe("F1: reminders on tracker rows, in the app", () => {
  it("a row carries Remind me; In a week writes that day and the row then names it", async () => {
    world.db.user_applications = [row(1, { remind_on: null }), row(2, { remind_on: null })];
    await mount("/account?view=applications");
    const strip = document.getElementById("app-row-a-1")!;
    await act(async () => { fireEvent.click(within(strip).getByRole("button", { name: "Set a reminder: Role1 at Fresh1" })); });
    await act(async () => { fireEvent.click(within(strip).getByRole("button", { name: "In a week" })); });
    await settle();
    expect(world.updated.at(-1)!.patch).toEqual({ remind_on: dayFromToday(7) });
    expect(within(strip).getByRole("button", { name: /^Reminder on .+: Role1 at Fresh1\. Change it$/ })).toBeInTheDocument();
  });

  it("Today lists what is due, an old row's too, soonest first; Done clears it and Next week moves it", async () => {
    world.db.user_applications = [
      row(1, { remind_on: dayFromToday(0), company: "TodayCo" }),
      row(2, { remind_on: dayFromToday(30), company: "LaterCo" }),
      ...Array.from({ length: 100 }, (_, i) => row(10 + i, { remind_on: null })),
      row(200, { remind_on: dayFromToday(-2), company: "OverdueCo" }),
    ];
    await mount("/account");
    const card = screen.getByTestId("reminders-card");
    expect(card.querySelector("h2")!.textContent).toContain("2 reminders due");
    const names = [...card.querySelectorAll("[data-reminder-row]")].map((e) => e.getAttribute("data-reminder-row"));
    expect(names).toEqual(["a-200", "a-1"]);
    expect(card.textContent).toContain("was due 2 days ago");
    expect(card.textContent).not.toContain("LaterCo");
    // The old row is off the page: no Open link; the row on the page has one.
    expect(within(card.querySelector<HTMLElement>("[data-reminder-row='a-200']")!).queryByRole("link")).toBeNull();
    expect(within(card.querySelector<HTMLElement>("[data-reminder-row='a-1']")!).getByRole("link", { name: /Open the row/ })).toBeInTheDocument();
    await act(async () => { fireEvent.click(within(card).getByRole("button", { name: /^Done: .*OverdueCo/ })); });
    await settle();
    expect(world.updated.at(-1)!.patch).toEqual({ remind_on: null });
    await act(async () => { fireEvent.click(within(screen.getByTestId("reminders-card")).getByRole("button", { name: /^Remind me next week instead: .*TodayCo/ })); });
    await settle();
    expect(world.updated.at(-1)!.patch).toEqual({ remind_on: dayFromToday(7) });
    // Nothing is due now; TodayCo's reminder is a week on, still inside the week the card lists.
    expect(screen.getByTestId("reminders-card").querySelector("h2")!.textContent).toContain("1 reminder this week");
    expect(screen.getByTestId("reminders-card").querySelector("[data-reminder-when='7']")).not.toBeNull();
  });

  it("review: what the card does not show is said apart, overdue as due and never as this week", async () => {
    world.db.user_applications = [
      ...Array.from({ length: 7 }, (_, i) => row(i, { remind_on: dayFromToday(-1 - i), company: `Late${i}` })),
      row(50, { remind_on: dayFromToday(3), company: "SoonCo" }),
    ];
    await mount("/account");
    const card = screen.getByTestId("reminders-card");
    expect(card.querySelectorAll("[data-reminder-row]")).toHaveLength(5);
    expect(card.querySelector("[data-reminders-more-due]")!.textContent).toBe("2 more due");
    expect(card.querySelector("[data-reminders-more-week]")!.textContent).toBe("1 more this week");
  });

  it("a refused reminder write is put back and said", async () => {
    world.db.user_applications = [row(1, { remind_on: dayFromToday(0), company: "TodayCo" })];
    await mount("/account");
    world.fail = [{ table: "user_applications", op: "update" }];
    await act(async () => { fireEvent.click(within(screen.getByTestId("reminders-card")).getByRole("button", { name: /^Done: .*TodayCo/ })); });
    await settle();
    expect(world.toasts.error.at(-1)).toBe("Couldn't save that reminder, so it is as it was. Try again.");
    expect(screen.getByTestId("reminders-card").querySelector("[data-reminder-row='a-1']")).not.toBeNull();
  });

  it("before the column exists: no control on a row, no card, nothing said", async () => {
    world.noReminderColumn = true;
    world.db.user_applications = [row(1), row(2)];
    await mount("/account?view=applications");
    expect(document.querySelector("[data-row-reminder]")).toBeNull();
    cleanup();
    await mount("/account");
    expect(screen.queryByTestId("reminders-card")).toBeNull();
    expect(document.querySelector("[data-reminders-failed]")).toBeNull();
  });

  it("nothing is emailed: no reminder write reaches a mail table or function", async () => {
    world.db.user_applications = [row(1, { remind_on: dayFromToday(0) })];
    await mount("/account");
    expect(within(screen.getByTestId("reminders-card")).getByText("The days you set on your applications. They show here; we don't email them.")).toBeTruthy();
    await act(async () => { fireEvent.click(within(screen.getByTestId("reminders-card")).getByRole("button", { name: /^Done:/ })); });
    await settle();
    expect(world.updated.map((u) => u.table)).toEqual(["user_applications"]);
    // The last reminder done: the card goes.
    expect(screen.queryByTestId("reminders-card")).toBeNull();
  });
});
