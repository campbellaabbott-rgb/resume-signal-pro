/**
 * THE ACCOUNT PAGE'S CARDS SHARE ONE TRACKER, AND NONE UNDOES ANOTHER
 * (account debug2, 2026-12-19). Each case failed before its fix:
 *
 *  1  Enter in the role box and a press on Add made two rows of one application;
 *  2  a fit check that answered after Jobs for you saved a job wrote the tracker
 *     back as it was when the check began, and the saved job vanished;
 *  3  Jobs for you's follow-on (description and fit) put back a row the person
 *     had just deleted;
 *  4  the tracker row said "sent", "score", "applied with score", "fit" and
 *     "check fit" in English in every language;
 *  5  Do next said "in 1 day(s)".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET } from "../helpers/mount-budget";
import accountEn from "../../i18n/shards/account/en.json";
import { weekStart } from "@/lib/weekly-goal";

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
vi.mock("@/components/account/ClosedReplacementsPanel", () => ({ ClosedReplacementsPanel: () => null }));
vi.mock("@/components/account/LocalHistoryOffer", () => ({ LocalHistoryOffer: () => null }));
// Jobs for you, reduced to the two calls it makes into the page: a save, and
// the save's follow-on (the posting's description and fit) a moment later.
vi.mock("@/components/account/JobsForYouCard", () => ({
  JobsForYouCard: ({ onTracked }: { onTracked?: (row: Record<string, unknown>, opts?: { update?: boolean }) => void }) => (
    <div data-testid="jfy">
      <button type="button" onClick={() => onTracked?.({ id: "app-jfy", company: "Saved Co", role: "Analyst", status: "saved", applied_at: "2026-12-19", job_id: null })}>jfy save</button>
      <button type="button" onClick={() => onTracked?.({ id: "app-jfy", company: "Saved Co", role: "Analyst", status: "saved", fit_pct: 31 }, { update: true })}>jfy enrich</button>
    </div>
  ),
}));

import Account from "../../pages/Account";
import { EveryAccountView, openView } from "../helpers/account-views";

vi.setConfig(MOUNT_TEST_BUDGET);

const av = accountEn.accountView as Record<string, string>;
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
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] }; world.inserts = 0; world.fit = null;
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  localStorage.clear(); sessionStorage.clear();
});
afterEach(cleanup);

describe("1. one add at a time", () => {
  it("Enter in the role box and a press on Add before the answer insert one row", async () => {
    world.db.user_applications = [app(1)];
    await mount();
    fireEvent.change(screen.getByRole("textbox", { name: "Job link or company" }), { target: { value: "Acme" } });
    const role = screen.getByRole("textbox", { name: "Role" });
    fireEvent.change(role, { target: { value: "Analyst" } });
    fireEvent.keyDown(role, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    await settle();
    expect(world.inserts).toBe(1);
    expect(screen.getAllByText("Acme")).toHaveLength(1);
  });
});

describe("2. a fit check keeps what landed while it ran", () => {
  it("a job saved from Jobs for you during the check is still in the tracker after it", async () => {
    world.db.user_applications = [app(1, { scan_id: "s1", scan_score: 70 })];
    let answer!: (v: unknown) => void;
    world.fit = new Promise((r) => { answer = r; });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: av.rowCheckFit }));
    fireEvent.change(screen.getByRole("textbox", { name: /Paste the job posting here/ }), { target: { value: "We need SQL, Python, Tableau and dbt. ".repeat(5) } });
    fireEvent.click(screen.getByRole("button", { name: "Check fit" }));
    fireEvent.click(screen.getByRole("button", { name: "jfy save", hidden: true }));
    await settle();
    expect(document.body.textContent).toContain("Saved Co");
    await act(async () => { answer({ data: { success: true, data: { pct: 40, missing: ["dbt"] } }, error: null }); });
    await settle();
    expect(document.body.textContent).toContain("Saved Co");
    expect(screen.getByRole("button", { name: "fit 40%" })).toBeTruthy();
  });
});

describe("3. Jobs for you's follow-on never puts a deleted row back", () => {
  it("a row deleted before its description and fit land stays deleted", async () => {
    world.db.user_applications = [app(1)];
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "jfy save", hidden: true }));
    await settle();
    expect(document.body.textContent).toContain("Saved Co");
    const before = screen.getByText("2 tracked");
    expect(before).toBeTruthy();
    const rowDelete = screen.getByRole("button", { name: "Delete Analyst at Saved Co from your tracker" });
    fireEvent.click(rowDelete);
    await settle();
    expect(document.body.textContent).not.toContain("Saved Co");
    fireEvent.click(screen.getByRole("button", { name: "jfy enrich", hidden: true }));
    await settle();
    expect(document.body.textContent).not.toContain("Saved Co");
    expect(screen.getByText("1 tracked")).toBeTruthy();
  });

  it("positive control: the follow-on lands on a row still there", async () => {
    world.db.user_applications = [app(1)];
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "jfy save", hidden: true }));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "jfy enrich", hidden: true }));
    await settle();
    expect(screen.getByText("2 tracked")).toBeTruthy();
    expect(document.body.textContent).toContain("Saved Co");
  });
});

describe("4. the tracker row speaks the page's language", () => {
  it("the sent version, its score and the fit button come from the account strings", async () => {
    world.db.user_applications = [app(1, { scan_id: "s1", scan_score: 70 }), app(2, { scan_score: 55 })];
    await mount();
    expect(document.body.textContent).toContain("sent “Analyst CV” (score 70)");
    expect(document.body.textContent).toContain("applied with score 55");
    // Both rows: the second, sent with no version, is checked against the matching résumé (acct 2026-12-24).
    expect(screen.getAllByRole("button", { name: av.rowCheckFit })).toHaveLength(2);
    const page = readFileSync(resolve(__dirname, "../../pages/Account.tsx"), "utf8");
    expect(page).not.toMatch(/` · sent "|` · applied with score|`fit \$\{|: "check fit"/);
  });
});

describe("5. Do next counts its days", () => {
  it("an interview tomorrow says tomorrow, and one in three days says 3 days", async () => {
    const at = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return `${ymd(d)}T00:00:00Z`; };
    world.db.user_applications = [
      app(1, { status: "interviewing", interview_at: at(1), company: "Tomorrow Co" }),
      app(2, { status: "interviewing", interview_at: at(3), company: "Later Co" }),
    ];
    await mount();
    expect(document.body.textContent).toContain("Interview with Tomorrow Co tomorrow — Role 1");
    expect(document.body.textContent).toContain("Interview with Later Co in 3 days — Role 2");
    expect(document.body.textContent).not.toMatch(/day\(s\)/);
  });
});
