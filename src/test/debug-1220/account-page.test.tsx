/**
 * THE ACCOUNT PAGE, MOUNTED (debug 2026-12-20). Each case failed before its fix;
 * its own comment says what the person saw.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET } from "../helpers/mount-budget";
import { weekStart } from "@/lib/weekly-goal";

type Row = Record<string, unknown>;
type Op = "select" | "update" | "insert" | "upsert" | "delete";

const world = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  reads: [] as Array<{ table: string }>,
  fail: [] as Array<{ table: string; op: string; code?: string }>,
  toasts: { error: [] as string[], success: [] as string[] },
  inserts: 0,
  inserted: null as Row | null,
  fit: null as null | Promise<unknown>,
  noRow: [] as string[],
  pinFails: false,
}));

vi.mock("sonner", () => ({
  toast: Object.assign(() => undefined, {
    error: (m: string) => { world.toasts.error.push(m); },
    success: (m: string) => { world.toasts.success.push(m); },
  }),
}));
vi.mock("@/integrations/supabase/client", () => {
  const query = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op: Op = "select";
    let written: Row | null = null;
    let limit = Infinity; let from = 0; let to = Infinity; let count = false;
    const refused = () => world.fail.find((f) => f.table === table && f.op === op);
    const rows = () => [...(world.db[table] ?? [])].filter((r) => filters.every((f) => f(r)));
    const run = () => {
      const f = refused();
      if (f) return { data: null, error: { code: f.code ?? "42501", message: "refused" }, count: null };
      if (op === "update" && world.noRow.includes(table)) return { data: [], error: null };
      if (op !== "select") return { data: written ? [written] : [], error: null };
      world.reads.push({ table });
      const all = rows();
      return { data: all.slice(from, Math.min(to + 1, from + limit)), error: null, count: count ? all.length : null };
    };
    const impl: Record<string, (...a: unknown[]) => unknown> = {
      select: (_c?: unknown, o?: unknown) => { if ((o as { count?: string } | undefined)?.count) count = true; return chain; },
      eq: (c, v) => { filters.push((r) => !((c as string) in r) || r[c as string] === v); return chain; },
      neq: (c, v) => { filters.push((r) => r[c as string] !== v); return chain; },
      limit: (n) => { limit = n as number; return chain; },
      range: (a, b) => { from = a as number; to = b as number; return chain; },
      update: () => { op = "update"; written = { id: "x" }; return chain; },
      insert: (r) => { op = "insert"; world.inserts++; world.inserted = r as Row; written = { id: "app-new", status: "applied", applied_at: "2026-12-19", ...(r as Row) }; return chain; },
      upsert: () => { op = "upsert"; written = {}; return chain; },
      delete: () => { op = "delete"; written = { id: "x" }; return chain; },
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
      rpc: async () => ({ data: null, error: null }),
      functions: {
        invoke: async (fn: string) => (fn === "get-account-data"
          ? { data: { credits: 0, purchases: [], passes: [], orders: [], mailboxProven: true }, error: null }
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
vi.mock("@/hooks/use-pro-subscription", () => ({ useProSubscription: () => ({ pro: { active: false } }) }));
vi.mock("@/pages/Jobs", async () => ({
  FILL_RATE_MIN_TRACKING_DAYS: (await import("@/lib/hiring-record-gate")).FILL_RATE_MIN_TRACKING_DAYS,
  gatedVerdict: () => "unknown", growthVerdict: () => "unknown", activelyHiringVerdict: () => "unknown",
}));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/ProSubscriptionCard", () => ({ ProSubscriptionCard: () => null }));
vi.mock("@/components/account/SavedSearchesCard", () => ({ SavedSearchesCard: () => null }));
vi.mock("@/components/account/ApplyKitPanel", () => ({ ApplyKitPanel: () => null }));
vi.mock("@/components/account/ApplyCopilotPanel", () => ({ ApplyCopilotPanel: () => null }));
vi.mock("@/components/account/MorningQueuePanel", () => ({ MorningQueuePanel: () => null }));
vi.mock("@/components/account/ApplyProfilePanel", () => ({ ApplyProfilePanel: () => null }));
vi.mock("@/components/account/PendingQuestionsPanel", () => ({ PendingQuestionsPanel: () => null }));
vi.mock("@/components/account/ApplyQueuePanel", () => ({ ApplyQueuePanel: () => null }));
vi.mock("@/components/account/AccountNav", () => ({ AccountNav: () => null, SettingsJumps: () => null }));
vi.mock("@/components/account/GapReport", () => ({ GapReport: () => null }));
vi.mock("@/components/account/AgentBridgeCard", () => ({ AgentBridgeCard: () => null }));
vi.mock("@/components/account/AgentStatusBand", () => ({ AgentStatusBand: () => null }));
vi.mock("@/components/account/NotificationsPanel", () => ({ NotificationsPanel: () => null }));
vi.mock("@/components/account/CreditsAndPurchases", () => ({ CreditsAndPurchases: () => null }));
vi.mock("@/components/account/SecurityCard", () => ({ SecurityCard: () => null }));
vi.mock("@/components/account/DataPrivacyCard", () => ({ DataPrivacyCard: () => null }));
vi.mock("@/components/account/ConnectedAIsCard", () => ({ AccountSettingsCards: () => null }));
vi.mock("@/components/account/WithdrawalPanel", () => ({ WithdrawalPanel: () => null }));
vi.mock("@/components/account/ClosedReplacementsPanel", () => ({ ClosedReplacementsPanel: () => null }));
vi.mock("@/components/account/LocalHistoryOffer", () => ({ LocalHistoryOffer: () => null }));
vi.mock("@/components/account/JobsForYouCard", () => ({ JobsForYouCard: ({ resumeText }: { resumeText: string | null }) => <div data-testid="jfy">{resumeText}</div> }));

import Account from "../../pages/Account";
import { EveryAccountView, openView } from "../helpers/account-views";

vi.setConfig(MOUNT_TEST_BUDGET);

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const monday = weekStart(new Date());
const app = (n: number, over: Row = {}): Row => ({
  id: `app-${n}`, company: `Employer ${n}`, role: `Role ${n}`, status: "applied", scan_id: null, scan_score: null,
  created_at: new Date(Date.now() - n * 60_000).toISOString(), applied_at: ymd(monday), job_id: null, posting_closed_at: null, ...over,
});
const SCAN = { id: "s1", ats_score: 70, label: "Analyst CV", industry: "tech", created_at: "2026-12-01T00:00:00Z", resume_text: "Data analyst with SQL and Python. ".repeat(10) };
const settle = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const mount = async () => { const v = render(<EveryAccountView><Account /></EveryAccountView>); await settle(); return v; };

beforeEach(() => {
  world.db = { user_scans: [SCAN], user_profiles: [], user_applications: [] };
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] }; world.inserts = 0; world.fit = null; world.noRow = []; world.pinFails = false;
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  localStorage.clear(); sessionStorage.clear();
});
afterEach(() => { vi.useRealTimers(); cleanup(); });

const inDays = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return `${ymd(d)}T00:00:00+00:00`; };

// The column's default is the server's UTC date: an application added on a
// Sunday evening in the Americas was dated Monday and counted in next week.
it("an application added by hand is dated the reader's own day", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const tz = process.env.TZ; process.env.TZ = "America/New_York";
  try {
    vi.setSystemTime(new Date("2026-12-21T02:00:00Z")); // Sunday the 20th, 9 pm in New York
    world.db.user_applications = [app(1)];
    await mount();
    fireEvent.change(screen.getByRole("textbox", { name: "Job link or company" }), { target: { value: "Acme" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    await settle();
    expect(world.inserted).toMatchObject({ company: "Acme", applied_at: "2026-12-20" });
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

// A rejection keeps the interview date for the record; the page went on
// announcing "Interview with Turned Down Co in 3 days".
it("an interview on a rejected or closed-out application is not announced", async () => {
  world.db.user_applications = [
    app(1, { status: "rejected", interview_at: inDays(3), company: "Turned Down Co" }),
    app(2, { status: "no_response", interview_at: inDays(4), company: "Silent Co" }),
    app(3, { status: "interviewing", interview_at: inDays(5), company: "Live Co" }),
  ];
  await mount();
  expect(document.body.textContent).toContain("Interview with Live Co in 5 days");
  expect(document.body.textContent).not.toMatch(/Interview with (Turned Down|Silent) Co/);
  expect(document.body.textContent).not.toMatch(/In [34] days/);
});

// Do next named the interview, then the card right under it listed it again.
it("one interview is announced once, with its date", async () => {
  world.db.user_applications = [app(1, { status: "interviewing", interview_at: inDays(3), company: "Once Co" })];
  await mount();
  expect(document.body.textContent).toMatch(/Interview with Once Co in 3 days — Role 1 · \d/);
  expect(screen.queryByText("Upcoming interviews")).toBeNull();
});

it("interviews past the three Do next has room for are still listed", async () => {
  world.db.user_applications = [1, 2, 3, 4].map((n) => app(n, { status: "interviewing", interview_at: inDays(n), company: `Co${n}` }));
  await mount();
  const card = screen.getByText("Upcoming interviews").closest("div.rounded-2xl")!;
  expect(card.textContent).toContain("Co4");
  expect(card.textContent).not.toMatch(/Co[123]/);
});

// The read's error was dropped, so an account whose only résumé was pasted got
// the new-account welcome asking it to paste one.
it("a failed read of the matching résumé is said, and is not a new account", async () => {
  world.db.user_scans = [];
  world.fail = [{ table: "user_profiles", op: "select" }];
  await mount();
  expect(screen.getByRole("alert").textContent).toContain("We couldn't load your matching résumé");
  expect(screen.queryByTestId("welcome-resume")).toBeNull();

  world.fail = [];
  world.db.user_profiles = [{ user_id: "u1", matching_scan_id: null, matching_resume_text: SCAN.resume_text, target_score: 80 }];
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await settle();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(document.body.textContent).toContain("Pasted résumé (");
});

it("positive control: an account with nothing saved is still welcomed as new", async () => {
  world.db.user_scans = [];
  await mount();
  expect(screen.getByTestId("welcome-resume")).toBeTruthy();
});

// An update that matches no row answers with no error, and the page kept
// showing the new stage as saved.
it("a stage change that updated no row goes back and says so", async () => {
  world.db.user_applications = [app(1, { status: "applied" })];
  world.noRow = ["user_applications"];
  await mount();
  const stage = () => screen.getAllByRole("combobox", { name: "Application status" }).filter((s) => !s.closest("form")).find((s) => (s as HTMLSelectElement).value === "applied" || (s as HTMLSelectElement).value === "offer") as HTMLSelectElement;
  fireEvent.change(stage(), { target: { value: "offer" } });
  expect(stage().value).toBe("offer");
  await settle();
  expect(stage().value).toBe("applied");
  expect(world.toasts.error).toEqual(["Couldn't save that status — please try again."]);
});

it("positive control: a stage change that lands stays, with no message", async () => {
  world.db.user_applications = [app(1, { status: "applied" })];
  await mount();
  const stage = screen.getAllByRole("combobox", { name: "Application status" }).filter((s) => !s.closest("form")).find((s) => (s as HTMLSelectElement).value === "applied") as HTMLSelectElement;
  fireEvent.change(stage, { target: { value: "offer" } });
  await settle();
  expect(stage.value).toBe("offer");
  expect(world.toasts.error).toEqual([]);
});

// Both writes ignored their answer: the fit and the tick were gone on the next load.
it.each(["error", "no row"])("a fit check whose save fails (%s) is not shown as saved, and keeps the posting", async (how) => {
  world.db.user_applications = [app(1, { scan_id: "s1", scan_score: 70 })];
  if (how === "error") world.fail = [{ table: "user_applications", op: "update" }]; else world.noRow = ["user_applications"];
  world.fit = Promise.resolve({ data: { success: true, data: { pct: 40, missing: ["dbt"] } }, error: null });
  await mount();
  fireEvent.click(screen.getByRole("button", { name: "check fit" }));
  const box = () => screen.getByRole("textbox", { name: /Paste the job posting here/ }) as HTMLTextAreaElement;
  const posting = "We need SQL, Python, Tableau and dbt. ".repeat(5);
  fireEvent.change(box(), { target: { value: posting } });
  fireEvent.click(screen.getByRole("button", { name: "Check fit" }));
  await settle();
  expect(world.toasts.error).toEqual(["Fit check failed. Try again shortly."]);
  expect(screen.queryByRole("button", { name: "fit 40%" })).toBeNull();
  expect(box().value).toBe(posting);
});

it.each(["error", "no row"])("a fix-list tick whose save fails (%s) goes back and says so", async (how) => {
  world.db.user_scans = [{ ...SCAN, fix_plan: [{ step: "Add numbers", done: false }] }];
  world.db.user_applications = [app(1)];
  if (how === "error") world.fail = [{ table: "user_scans", op: "update" }]; else world.noRow = ["user_scans"];
  await mount();
  await openView("resume");
  const tick = () => screen.getAllByRole("checkbox")[0] as HTMLInputElement;
  fireEvent.click(tick());
  expect(tick().checked).toBe(true);
  await settle();
  expect(tick().checked).toBe(false);
  expect(world.toasts.error).toEqual(["That didn't work. Try again in a minute."]);
});

it("a version name whose save changes no row goes back and says so", async () => {
  world.db.user_scans = [SCAN, { ...SCAN, id: "s0", label: "Older CV" }]; world.noRow = ["user_scans"];
  await mount();
  await openView("resume");
  fireEvent.click(screen.getAllByTitle("Click to name this version")[0]);
  const box = screen.getByRole("textbox", { name: "Name this version…" });
  fireEvent.change(box, { target: { value: "Renamed CV" } });
  fireEvent.blur(box);
  await settle();
  expect(document.body.textContent).toContain("Analyst CV");
  expect(document.body.textContent).not.toContain("Renamed CV");
  expect(world.toasts.error).toContain("That didn't work. Try again in a minute.");
});

// The draft said "I applied on" with the day of the last stage change.
it("the follow-up draft names the day applied, and no date when there is none", async () => {
  const copied: string[] = [];
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (s: string) => { copied.push(s); } } });
  const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  world.db.user_applications = [
    app(1, { applied_at: "2026-03-04", status_changed_at: ago(20) }),
    app(2, { applied_at: null, status_changed_at: ago(15) }),
  ];
  await mount();
  for (const b of screen.getAllByRole("button", { name: "Copy follow-up draft", hidden: true }).slice(0, 2)) fireEvent.click(b);
  await settle();
  expect(copied[0]).toMatch(/I applied for the Role 1 role on (4 Mar|Mar 4),? 2026 and/);
  expect(copied[1]).toContain("I applied for the Role 2 role and remain");
});

const FIFTY = Array.from({ length: 50 }, (_, i) => ({ ...SCAN, id: `new-${i}`, label: `New ${i}` }));
const OLD = { ...SCAN, id: "old", label: "Chosen CV", resume_text: "Ward nurse, twelve years in intensive care. ".repeat(6) };
const pinned = [{ user_id: "u1", matching_scan_id: "old", matching_resume_text: null, target_score: 80 }];

// The page reads the newest 50 scans; a pin older than those matched against
// the latest scan while the card said it was gone.
it("a pinned scan older than the newest 50 is read by its id and used", async () => {
  world.db.user_scans = [...FIFTY, OLD]; world.db.user_profiles = pinned;
  await mount();
  expect(document.body.textContent).toContain("Pinned: Chosen CV");
  expect(screen.getByTestId("jfy").textContent).toContain("Ward nurse");
});

it("a pinned scan that was deleted is said to be gone, and one that could not be read is said to have failed", async () => {
  world.db.user_scans = [...FIFTY]; world.db.user_profiles = pinned;
  await mount();
  expect(document.body.textContent).toContain("Pinned scan (no longer in your history)");
  cleanup();
  world.db.user_scans = [...FIFTY, OLD]; world.pinFails = true;
  await mount();
  expect(screen.getByRole("alert").textContent).toContain("We couldn't load your matching résumé");
});
