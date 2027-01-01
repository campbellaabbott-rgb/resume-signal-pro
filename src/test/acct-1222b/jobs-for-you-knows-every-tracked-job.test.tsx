/**
 * JOBS FOR YOU NEVER SUGGESTS A JOB ALREADY TRACKED (acct 2026-12-22).
 *
 * The page knew the tracked postings only from the tracker rows it had read:
 * the first page of 100. A job tracked further down could come back on Jobs
 * for you, and as a replacement for a closed posting. The page now reads
 * every tracked posting id once on load (one short column, the account's own
 * rows) and merges it with the rows on the page; deleting a row lets its
 * posting be suggested again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MOUNT_TEST_BUDGET } from "../helpers/mount-budget";

const seen = vi.hoisted(() => ({ tracked: null as null | ReadonlySet<string>, exclude: "" }));
type Row = Record<string, unknown>;
type Op = "select" | "update" | "insert" | "upsert" | "delete";

const world = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  reads: [] as Array<{ table: string }>,
  fail: [] as Array<{ table: string; op: string; code?: string }>,
  toasts: { error: [] as string[], success: [] as string[] },
  inserts: 0,
  fit: null as null | Promise<unknown>,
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
      insert: (r) => { op = "insert"; world.inserts++; written = { id: "app-new", status: "applied", applied_at: "2026-12-19", ...(r as Row) }; return chain; },
      upsert: () => { op = "upsert"; written = {}; return chain; },
      delete: () => { op = "delete"; written = { id: "x" }; return chain; },
      maybeSingle: async () => { const r = run(); return { ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data }; },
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
vi.mock("@/components/account/InterviewsHub", () => ({ InterviewsHub: () => null }));
vi.mock("@/components/account/AgentBridgeCard", () => ({ AgentBridgeCard: () => null }));
vi.mock("@/components/account/AgentStatusBand", () => ({ AgentStatusBand: () => null }));
vi.mock("@/components/account/NotificationsPanel", () => ({ NotificationsPanel: () => null }));
vi.mock("@/components/account/CreditsAndPurchases", () => ({ CreditsAndPurchases: () => null }));
vi.mock("@/components/account/SecurityCard", () => ({ SecurityCard: () => null }));
vi.mock("@/components/account/DataPrivacyCard", () => ({ DataPrivacyCard: () => null }));
vi.mock("@/components/account/ConnectedAIsCard", () => ({ AccountSettingsCards: () => null }));
vi.mock("@/components/account/WithdrawalPanel", () => ({ WithdrawalPanel: () => null }));
vi.mock("@/components/account/LocalHistoryOffer", () => ({ LocalHistoryOffer: () => null }));
vi.mock("@/components/account/ClosedReplacementsPanel", () => ({
  ClosedReplacementsPanel: ({ excludeKey }: { excludeKey?: string }) => { seen.exclude = excludeKey ?? ""; return null; },
}));
vi.mock("@/components/account/JobsForYouCard", () => ({
  JobsForYouCard: ({ trackedJobIds }: { trackedJobIds: ReadonlySet<string> }) => { seen.tracked = trackedJobIds; return null; },
}));

import Account from "../../pages/Account";
import { EveryAccountView } from "../helpers/account-views";

vi.setConfig(MOUNT_TEST_BUDGET);

const app = (n: number, over: Row = {}): Row => ({
  id: `app-${n}`, company: `Employer ${n}`, role: `Role ${n}`, status: "saved", scan_id: null, scan_score: null,
  created_at: new Date(Date.now() - n * 60_000).toISOString(), applied_at: "2026-12-01", job_id: `greenhouse:acme:${n}`, posting_closed_at: null, ...over,
});
const SCAN = { id: "s1", ats_score: 70, label: "Analyst CV", industry: "tech", created_at: "2026-12-01T00:00:00Z", resume_text: "Data analyst with SQL and Python. ".repeat(10) };
const settle = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const mount = async () => { const v = render(<EveryAccountView><Account /></EveryAccountView>); await settle(); return v; };

beforeEach(() => {
  world.db = { user_scans: [SCAN], user_profiles: [], user_applications: Array.from({ length: 150 }, (_, i) => app(i + 1)) };
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] }; world.inserts = 0; world.fit = null;
  seen.tracked = null; seen.exclude = "";
  localStorage.clear(); sessionStorage.clear();
});
afterEach(cleanup);

describe("every tracked posting is known to Jobs for you", () => {
  it("a job tracked past the first page of the tracker is never suggested", async () => {
    await mount();
    expect(seen.tracked?.has("greenhouse:acme:1")).toBe(true);
    expect(seen.tracked?.has("greenhouse:acme:150"), "row 150 is past the first 100 the page reads").toBe(true);
    expect(seen.tracked?.size).toBe(150);
    expect(seen.exclude.split("|")).toContain("greenhouse:acme:150");
  });

  it("a deleted row's posting can be suggested again", async () => {
    await mount();
    expect(seen.tracked?.size).toBe(150);
    fireEvent.click(screen.getAllByRole("button", { name: /^Delete from tracker: / })[0]);
    await settle();
    expect(seen.tracked?.size).toBe(149);
    expect(seen.tracked?.has("greenhouse:acme:150")).toBe(true);
    const left = new Set((world.db.user_applications ?? []).map((r) => r.job_id));
    expect(left.size, "the fake does not delete; the page's own state is judged").toBe(150);
  });
});
