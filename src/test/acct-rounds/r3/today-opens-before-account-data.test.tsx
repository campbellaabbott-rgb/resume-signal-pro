/**
 * TODAY OPENS ON THE TRACKER AND PROFILE READS (acct round 3: X1, X7, X17).
 *
 * BEFORE. loadAll held the whole page until five reads answered, one of them
 * get-account-data (credits, orders, mailbox proof), which only Settings
 * uses. Until it answered, Today was blank: no welcome card, no Jobs for you.
 * The tracker said "0 tracked" and "saving one starts your tracker" to a
 * member with rows while they were being read, and the first paint was a
 * bare spinner with no header and no words.
 *
 * MEASURED HERE: with get-account-data held unanswered, what renders once
 * only the tracker and profile reads have answered. Before the fix: nothing
 * of Today (no Jobs for you, no welcome card). After: both, and Settings'
 * credits card still says it is loading until its own read lands.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MOUNT_TEST_BUDGET } from "../../helpers/mount-budget";
import accountEn from "../../../i18n/shards/account/en.json";

type Row = Record<string, unknown>;
type Op = "select" | "update" | "insert" | "upsert" | "delete";

const world = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  reads: [] as Array<{ table: string }>,
  fail: [] as Array<{ table: string; op: string; code?: string }>,
  toasts: { error: [] as string[], success: [] as string[] },
  /** A table whose reads wait until the test opens it. */
  hold: {} as Record<string, Promise<void>>,
  /** get-account-data answers only when this opens. */
  accountGate: null as Promise<void> | null,
  accountAsked: 0,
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
      insert: (r) => { op = "insert"; written = { id: "app-new", status: "applied", applied_at: "2026-12-19", ...(r as Row) }; return chain; },
      upsert: () => { op = "upsert"; written = {}; return chain; },
      delete: () => { op = "delete"; written = { id: "x" }; return chain; },
      maybeSingle: async () => { await world.hold[table]; const r = run(); return { ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data }; },
      single: async () => { const r = run(); return { ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data }; },
    };
    const chain: Record<string, unknown> = new Proxy({}, {
      get: (_t, p) => {
        if (p === "then") return (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(world.hold[table]).then(() => run()).then(ok, bad);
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
        invoke: async (fn: string) => {
          if (fn !== "get-account-data") return { data: null, error: null };
          world.accountAsked++;
          await world.accountGate;
          return { data: { credits: 7, purchases: [], passes: [], orders: [], mailboxProven: true }, error: null };
        },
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
vi.mock("@/components/Header", () => ({ Header: () => <header data-testid="site-header" /> }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/ProSubscriptionCard", () => ({ ProSubscriptionCard: () => null }));
vi.mock("@/components/account/SavedSearchesCard", () => ({ SavedSearchesCard: () => null }));
vi.mock("@/components/account/ApplyKitPanel", () => ({ ApplyKitPanel: () => null }));
vi.mock("@/components/account/ApplyCopilotPanel", () => ({ ApplyCopilotPanel: () => null }));
vi.mock("@/components/account/MorningQueuePanel", () => ({ MorningQueuePanel: () => null }));
vi.mock("@/components/account/ApplyProfilePanel", () => ({ ApplyProfilePanel: () => null }));
vi.mock("@/components/account/PendingQuestionsPanel", () => ({ PendingQuestionsPanel: () => null }));
vi.mock("@/components/account/ApplyQueuePanel", () => ({ ApplyQueuePanel: () => null }));
vi.mock("@/components/account/AccountNav", () => ({ AccountNav: () => <nav data-testid="account-nav" />, SettingsJumps: () => null }));
vi.mock("@/components/account/InterviewsHub", () => ({ InterviewsHub: () => null }));
vi.mock("@/components/account/AgentBridgeCard", () => ({ AgentBridgeCard: () => null }));
vi.mock("@/components/account/AgentStatusBand", () => ({ AgentStatusBand: () => null }));
vi.mock("@/components/account/NotificationsPanel", () => ({ NotificationsPanel: () => null }));
vi.mock("@/components/account/CreditsAndPurchases", () => ({
  CreditsAndPurchases: ({ fetching, account }: { fetching: boolean; account: { credits: number } | null }) => <div data-testid="credits">{fetching ? "loading" : account ? `credits ${account.credits}` : "none"}</div>,
}));
vi.mock("@/components/account/SecurityCard", () => ({ SecurityCard: () => null }));
vi.mock("@/components/account/DataPrivacyCard", () => ({ DataPrivacyCard: () => null }));
vi.mock("@/components/account/ConnectedAIsCard", () => ({ AccountSettingsCards: () => null }));
vi.mock("@/components/account/WithdrawalPanel", () => ({ WithdrawalPanel: () => null }));
vi.mock("@/components/account/ClosedReplacementsPanel", () => ({ ClosedReplacementsPanel: () => null }));
vi.mock("@/components/account/LocalHistoryOffer", () => ({ LocalHistoryOffer: () => null }));
vi.mock("@/components/account/JobsForYouCard", () => ({
  JobsForYouCard: ({ resumeText }: { resumeText: string | null }) => <div data-testid="jfy">{resumeText ? "matches" : "Add my résumé"}</div>,
}));

import Account from "../../../pages/Account";
import { EveryAccountView, openView } from "../../helpers/account-views";

vi.setConfig(MOUNT_TEST_BUDGET);

const av = accountEn.accountView as Record<string, string>;
const RESUME = "Jordan Lee, Austin TX. Warehouse shift lead at Acme Logistics 2019 to 2025: ran a crew of 12, forklift certified, inventory counts, shipping and receiving, safety audits.";
const app = (n: number): Row => ({
  id: `app-${n}`, company: `Employer ${n}`, role: `Role ${n}`, status: "applied", scan_id: null, scan_score: null,
  created_at: new Date(Date.now() - n * 60_000).toISOString(), applied_at: "2026-12-20", job_id: null, posting_closed_at: null,
});
const settle = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };
function gate() { let open!: () => void; const p = new Promise<void>((r) => { open = r; }); return { p, open }; }

beforeEach(() => {
  world.db = { user_scans: [], user_profiles: [{ user_id: "u1", target_score: null, matching_scan_id: null, matching_resume_text: RESUME }], user_applications: [] };
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] };
  world.hold = {}; world.accountGate = null; world.accountAsked = 0;
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  auth.loading = false;
  localStorage.clear(); sessionStorage.clear();
});
afterEach(cleanup);

describe("Today does not wait for credits and orders", () => {
  it("shows Jobs for you once the tracker and profile reads answer, with get-account-data still out", async () => {
    const account = gate();
    world.accountGate = account.p;
    render(<EveryAccountView end="today"><Account /></EveryAccountView>);
    await settle();
    expect(world.accountAsked, "the account read was asked").toBe(1);
    expect(screen.getByTestId("jfy")).toHaveTextContent("matches");
    expect(document.querySelector("[data-today-loading]"), "no loading state once Today can show").toBeNull();
    // Settings' own card waits for its own read, and says so.
    expect(screen.getByTestId("credits")).toHaveTextContent("loading");
    await act(async () => { account.open(); });
    await settle();
    expect(screen.getByTestId("credits")).toHaveTextContent("credits 7");
  });

  it("a new member's welcome card shows without the account read too", async () => {
    world.db.user_profiles = [];
    world.accountGate = new Promise(() => undefined);
    render(<EveryAccountView end="today"><Account /></EveryAccountView>);
    await settle();
    expect(screen.getByLabelText(av.welcomeResumeLabel)).toBeInTheDocument();
  });

  it("while the tracker read runs, Today says what it is loading at the cards' size", async () => {
    const tracker = gate();
    world.hold.user_applications = tracker.p;
    render(<EveryAccountView end="today"><Account /></EveryAccountView>);
    await settle();
    const status = document.querySelector("[data-today-loading]")!;
    expect(status).not.toBeNull();
    expect(status.getAttribute("role")).toBe("status");
    expect(status).toHaveTextContent(av.todayLoading);
    expect(status.querySelector("[data-today-skeleton]")).not.toBeNull();
    await act(async () => { tracker.open(); });
    await settle();
    expect(document.querySelector("[data-today-loading]")).toBeNull();
  });
});

describe("the tracker never says it is empty while it is being read (X7)", () => {
  it("no 0 tracked and no empty-tracker link until the rows land", async () => {
    world.db.user_applications = [app(1), app(2), app(3)];
    const tracker = gate();
    world.hold.user_applications = tracker.p;
    render(<EveryAccountView end="applications"><Account /></EveryAccountView>);
    await settle();
    await openView("applications");
    const view = document.querySelector('[data-account-view="applications"]')!;
    expect(view.querySelector("[data-tracked-count]")).toBeNull();
    expect(view).not.toHaveTextContent("saving one starts your tracker");
    const loadingRows = view.querySelector("[data-tracker-loading]")!;
    expect(loadingRows).not.toBeNull();
    expect(loadingRows).toHaveTextContent(av.trackerLoading);
    await act(async () => { tracker.open(); });
    await settle();
    expect(view.querySelector("[data-tracked-count]")).toHaveTextContent("3 tracked");
    expect(view.querySelector("[data-tracker-loading]")).toBeNull();
  });

  it("an account with no rows gets the empty state once the read has answered", async () => {
    render(<EveryAccountView end="applications"><Account /></EveryAccountView>);
    await settle();
    await openView("applications");
    const view = document.querySelector('[data-account-view="applications"]')!;
    expect(view).toHaveTextContent("saving one starts your tracker");
    expect(view.querySelector("[data-tracked-count]")).toHaveTextContent("0 tracked");
  });
});

describe("the first paint is the page (X17)", () => {
  it("while sign-in resolves: the header, the views and a named loading state", async () => {
    auth.loading = true;
    render(<EveryAccountView end="today"><Account /></EveryAccountView>);
    await settle();
    expect(screen.getByTestId("site-header")).toBeInTheDocument();
    expect(screen.getByTestId("account-nav")).toBeInTheDocument();
    const status = document.querySelector("[data-account-opening]")!;
    expect(status.getAttribute("role")).toBe("status");
    expect(status).toHaveTextContent(av.opening);
  });
});
