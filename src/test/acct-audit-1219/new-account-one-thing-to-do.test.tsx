/**
 * A NEW ACCOUNT SEES ONE THING TO DO (ease audit 2026-12-19).
 *
 *  - The welcome card carries the résumé box and one "Show my jobs" button: one
 *    tap from paste to Jobs for you.
 *  - Until there is a résumé or a tracker row, the tools that would only say
 *    "nothing yet" wait behind "Show all account tools".
 *  - Target score and the "? / ? / 0" score tiles are cut; the weekly goal
 *    waits for the first application; one stat-tile set and one skill-gap list.
 *  - The tracker row strip, the score tiles and the score-history rows wrap at 360px.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
vi.mock("@/components/account/AccountNav", () => ({ AccountNav: () => null }));
vi.mock("@/components/account/InterviewsHub", () => ({ InterviewsHub: () => null }));
vi.mock("@/components/account/SetupChecklist", () => ({ SetupChecklist: () => null }));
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
vi.mock("@/components/account/JobsForYouCard", () => ({
  JobsForYouCard: ({ resumeText }: { resumeText: string | null }) => <div data-testid="jfy">{resumeText ? "matches" : "Add my résumé"}</div>,
}));

import Account from "../../pages/Account";

vi.setConfig(MOUNT_TEST_BUDGET);

const av = accountEn.accountView as Record<string, string>;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const monday = weekStart(new Date());
const sunday = new Date(monday); sunday.setDate(sunday.getDate() - 1);
const app = (n: number, over: Row = {}): Row => ({
  id: `app-${n}`, company: `Employer ${n}`, role: `Role ${n}`, status: "applied", scan_id: null, scan_score: null,
  created_at: new Date(Date.now() - n * 60_000).toISOString(), applied_at: ymd(monday), job_id: null, posting_closed_at: null, ...over,
});

const settle = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const mount = async () => {
  const view = render(<MemoryRouter><Account /></MemoryRouter>);
  await settle();
  return view;
};
const weekTile = () => {
  const label = [...document.querySelectorAll("p")].find((p) => p.textContent === "Applied this week");
  return label?.previousElementSibling?.textContent ?? null;
};

const page = readFileSync(resolve(__dirname, "../../pages/Account.tsx"), "utf8");

beforeEach(() => {
  world.db = { user_scans: [], user_profiles: [], user_applications: [] };
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] };
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  localStorage.clear(); sessionStorage.clear();
});
afterEach(cleanup);

const RESUME = "Jordan Lee, Austin TX. Warehouse shift lead at Acme Logistics 2019 to 2025: ran a crew of 12, forklift certified, inventory counts, shipping and receiving, safety audits.";

describe("a new account", () => {
  it("sees the résumé box, one Show my jobs button, and the tools folded away", async () => {
    await mount();
    expect(screen.getByLabelText(av.welcomeResumeLabel)).toBeInTheDocument();
    expect(screen.getByTestId("welcome-show-jobs")).toBeDisabled();
    expect(screen.getByTestId("quiet-tools")).toHaveTextContent(av.quietToolsShow);
    expect(screen.queryByText("Application tracker")).toBeNull();
    expect(screen.queryByTestId("weekly-goal-line")).toBeNull();
    expect(screen.queryByTestId("score-tiles")).toBeNull();
    expect(document.body).not.toHaveTextContent(/Target score|Scan credits/);
  });

  it("one tap after pasting saves the résumé and Jobs for you answers; the tools unfold", async () => {
    await mount();
    fireEvent.change(screen.getByLabelText(av.welcomeResumeLabel), { target: { value: RESUME } });
    const go = screen.getByTestId("welcome-show-jobs");
    expect(go).toBeEnabled();
    fireEvent.click(go);
    await settle();
    expect(world.toasts.success.length).toBe(1);
    expect(screen.getByTestId("jfy")).toHaveTextContent("matches");
    expect(screen.queryByTestId("quiet-tools")).toBeNull();
    expect(screen.getByText("Application tracker")).toBeInTheDocument();
  });

  it("Show all account tools opens the rest", async () => {
    await mount();
    fireEvent.click(screen.getByText(av.quietToolsShow));
    await settle();
    expect(screen.getByText("Application tracker")).toBeInTheDocument();
    expect(screen.queryByTestId("quiet-tools")).toBeNull();
  });

  it("an in-page link (the nav) opens the rest too", async () => {
    await mount();
    await act(async () => { window.location.hash = "#pipeline"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
    await settle();
    expect(screen.getByText("Application tracker")).toBeInTheDocument();
    window.location.hash = "";
  });
});

describe("an account with a tracker", () => {
  it("is never folded, and the weekly goal shows once there is an application", async () => {
    world.db.user_applications = [app(1)];
    await mount();
    expect(screen.queryByTestId("quiet-tools")).toBeNull();
    expect(screen.getByTestId("weekly-goal-line")).toBeInTheDocument();
  });

  it("hides the weekly goal while every row is only saved", async () => {
    world.db.user_applications = [app(1, { status: "saved" })];
    await mount();
    expect(screen.queryByTestId("quiet-tools")).toBeNull();
    expect(screen.queryByTestId("weekly-goal-line")).toBeNull();
  });
});

describe("the page source", () => {
  it("cuts Target score, the HQ duplicate tiles and the inline gap list", () => {
    for (const gone of ["accountPage.targetScore", "accountPage.goalProgress", "accountPage.hqSaved", "accountPage.skillGapTitle", "accountPage.topGapLabel", "<ClosingSoonStrip"]) {
      expect(page, gone).not.toContain(gone);
    }
    expect(page.match(/<GapReport\b/g)).toHaveLength(1);
    expect(page).toContain("{latest && (");
  });

  it("wraps the tracker strip, the score tiles and the score-history rows at 360px", () => {
    expect(page).toContain('className="flex flex-wrap items-center gap-2" data-testid="tracker-row-strip"');
    expect(page).toContain('<div className="flex-1 min-w-[12rem]">');
    expect(page).toContain('className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6" data-testid="score-tiles"');
    expect(page).toMatch(/data-testid="score-history-row" className=\{`flex flex-wrap/);
  });
});

describe("the cards", () => {
  const jfy = readFileSync(resolve(__dirname, "../../components/account/JobsForYouCard.tsx"), "utf8");
  const prep = readFileSync(resolve(__dirname, "../../components/account-tools/InterviewPrepPanel.tsx"), "utf8");
  const mkt = readFileSync(resolve(__dirname, "../../components/account-tools/YourMarketCard.tsx"), "utf8");

  it("Jobs for you has one filled button: See all on the board", () => {
    const rows = jfy.slice(jfy.indexOf('data-testid="jfy-row-actions"'), jfy.indexOf("accountView.jfySeeAll"));
    expect(rows).not.toMatch(/bg-primary text-primary-foreground/);
    expect(jfy.slice(jfy.indexOf("accountView.jfySeeAll") - 300, jfy.indexOf("accountView.jfySeeAll"))).toMatch(/bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground/);
  });

  it("Interview prep hides a questions list that holds only \"why us\", and reads the résumé's years", () => {
    expect(prep).toContain('model.questions.some((q) => q.kind !== "why") && <div data-prep="questions">');
    expect(prep).toContain("buildPrep(posting, resume, fit, years ?? null)");
  });

  it("Your market says how many postings at another level it set aside from pay", () => {
    expect(mkt).toContain("summary.payLevel?.leftOut");
    expect(mkt).toContain("accountTools.mktPayLevelLeftOut");
  });
});
