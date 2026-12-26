/**
 * SIX ACCOUNT DEFECTS THE 2026-12-19 DEBUG PASS FOUND, MOUNTED ON THE PAGE.
 *
 *  A  a new session object for the same person (the hourly token refresh)
 *     re-runs no read;
 *  B  a refused matching-résumé save says so in the page's words, changes
 *     nothing on screen and keeps the pasted text;
 *  C  the "Applied this week" tile counts the Monday week in the reader's
 *     calendar, as the weekly goal does;
 *  D  a failed scans read with matching pinned to a scan is not "add your
 *     résumé";
 *  E  a refused interview date, delete or add says so and keeps what was
 *     there (the add keeps what was typed); the tracker's row cap is named;
 *  F  the week counts read every sent application, not the first page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET } from "./helpers/mount-budget";
import accountEn from "../i18n/shards/account/en.json";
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
vi.mock("@/components/account/JobsForYouCard", () => ({
  JobsForYouCard: ({ resumeText }: { resumeText: string | null }) => <div data-testid="jfy">{resumeText ? "matches" : "Add my résumé"}</div>,
}));

import Account from "../pages/Account";
import { EveryAccountView, openView } from "./helpers/account-views";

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
  const view = render(<EveryAccountView><Account /></EveryAccountView>);
  await settle();
  return view;
};
const goalLine = () => screen.getByTestId("weekly-goal-line").textContent;

beforeEach(() => {
  world.db = { user_scans: [], user_profiles: [], user_applications: [] };
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] };
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  localStorage.clear(); sessionStorage.clear();
});
afterEach(cleanup);

describe("A: the reads key on who is signed in", () => {
  it("a refreshed session for the same person re-runs no read", async () => {
    world.db.user_applications = [app(1)];
    const view = await mount();
    const before = world.reads.length;
    expect(before).toBeGreaterThan(0);
    auth.session = { access_token: "jwt-refreshed", user: { id: "u1" } };
    view.rerender(<EveryAccountView><Account /></EveryAccountView>);
    await settle();
    expect(world.reads.length).toBe(before);
  });
});

describe("B: a refused matching save changes nothing and keeps the text", () => {
  const mountResume = async () => { const v = await mount(); await openView("resume"); return v; };
  it("says so in the page's words, and the paste box keeps what was pasted", async () => {
    world.db.user_scans = [{ id: "s1", ats_score: 70, created_at: "2026-12-01T00:00:00Z", resume_text: "x".repeat(200) }];
    world.fail = [{ table: "user_profiles", op: "upsert" }];
    await mountResume();
    fireEvent.click(screen.getByRole("button", { name: "Paste a résumé" }));
    const box = screen.getByRole("textbox", { name: /Paste your résumé text here/ }) as HTMLTextAreaElement;
    const text = "Registered nurse with ten years of ward experience. ".repeat(4);
    fireEvent.change(box, { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: "Use this résumé for matching" }));
    await settle();
    expect(world.toasts.error).toContain(av.matchingSaveFailed);
    expect(world.toasts.success).toEqual([]);
    expect((screen.getByRole("textbox", { name: /Paste your résumé text here/ }) as HTMLTextAreaElement).value).toBe(text);
  });

  it("positive control: a save that lands closes the box", async () => {
    world.db.user_scans = [{ id: "s1", ats_score: 70, created_at: "2026-12-01T00:00:00Z", resume_text: "x".repeat(200) }];
    await mountResume();
    fireEvent.click(screen.getByRole("button", { name: "Paste a résumé" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Paste your résumé text here/ }), { target: { value: "y".repeat(150) } });
    fireEvent.click(screen.getByRole("button", { name: "Use this résumé for matching" }));
    await settle();
    expect(world.toasts.error).toEqual([]);
    expect(screen.queryByRole("textbox", { name: /Paste your résumé text here/ })).toBeNull();
  });
});

describe("C and F: one week, counted over every sent application", () => {
  it("the weekly goal counts the Monday week; last Sunday is last week", async () => {
    world.db.user_applications = [app(1), app(2), app(3, { applied_at: ymd(sunday) }), app(4, { status: "saved" })];
    await mount();
    expect(goalLine()).toMatch(/^2 applied this week/);
  });

  it("150 applications this week read as 150 though the page holds 100", async () => {
    world.db.user_applications = Array.from({ length: 150 }, (_, i) => app(i + 1));
    await mount();
    expect(goalLine()).toMatch(/^150 applied this week/);
    expect(document.querySelector("[data-week-capped]")).toBeNull();
  });
});

describe("D: a failed read is not 'add your résumé'", () => {
  it("with the scans read failing and matching pinned to a scan, Jobs for you waits", async () => {
    world.db.user_profiles = [{ user_id: "u1", matching_scan_id: "s1", matching_resume_text: null }];
    world.fail = [{ table: "user_scans", op: "select" }];
    await mount();
    expect(screen.queryByTestId("jfy")).toBeNull();
  });

  it("positive control: scans with no text, read fine, ask for a résumé", async () => {
    world.db.user_scans = [{ id: "s1", ats_score: 70, created_at: "2026-12-01T00:00:00Z", resume_text: null }];
    await mount();
    expect(screen.getByTestId("jfy").textContent).toBe("Add my résumé");
  });
});

describe("E: a refused write says so and keeps what was there", () => {
  it("an interview date the database refuses goes back and says so", async () => {
    world.db.user_applications = [app(1, { status: "interviewing", interview_at: null })];
    world.fail = [{ table: "user_applications", op: "update" }];
    await mount();
    const input = document.getElementById("iv-app-1") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "2026-12-30" } });
    await settle();
    expect((document.getElementById("iv-app-1") as HTMLInputElement).value).toBe("");
    expect(world.toasts.error).toContain(av.interviewSaveFailed);
  });

  it("a delete the database refuses leaves the row and says so", async () => {
    world.db.user_applications = [app(1)];
    world.fail = [{ table: "user_applications", op: "delete" }];
    // The delete is sent once its Undo has gone (acct 2026-12-24).
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    try {
      await mount();
      fireEvent.click(screen.getByRole("button", { name: /^Delete from tracker: / }));
      await act(async () => { await vi.advanceTimersByTimeAsync(6100); });
    } finally { vi.useRealTimers(); }
    await settle();
    expect(document.body.textContent).toContain("Employer 1");
    expect(world.toasts.error).toContain(av.deleteFailed);
  });

  it("a refused add keeps what was typed; the tracker's cap is named", async () => {
    world.db.user_applications = [app(1)];
    world.fail = [{ table: "user_applications", op: "insert" }];
    await mount();
    const company = screen.getByRole("textbox", { name: "Job link or company" }) as HTMLInputElement;
    fireEvent.change(company, { target: { value: "Acme" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    await settle();
    expect(company.value).toBe("Acme");
    expect(world.toasts.error).toContain(av.trackerAddFailed);
    world.fail = [{ table: "user_applications", op: "insert", code: "54000" }];
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    await settle();
    expect(world.toasts.error.at(-1)).toMatch(/limit of 2,000 applications/);
  });

  it("positive control: an add that lands clears the form", async () => {
    world.db.user_applications = [app(1)];
    await mount();
    const company = screen.getByRole("textbox", { name: "Job link or company" }) as HTMLInputElement;
    fireEvent.change(company, { target: { value: "Acme" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    await settle();
    expect(company.value).toBe("");
    expect(world.toasts.error).toEqual([]);
  });
});
