/**
 * THE ACCOUNT PAGE'S FOUR VIEWS (2026-12-21): Today, Applications, Résumé,
 * Settings. Every section link ever mailed, printed on the board or returned
 * to by Stripe must open the view that holds its section; a view opened once
 * is only hidden, so going back reads nothing twice.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { MOUNT_TEST_BUDGET } from "../helpers/mount-budget";
import { ACCOUNT_VIEWS, SECTION_VIEW, accountViewHref, accountViewOf } from "@/lib/account-views";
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
vi.mock("@/components/account/ApplyCopilotPanel", () => ({ ApplyCopilotPanel: () => null }));
vi.mock("@/components/account/MorningQueuePanel", () => ({ MorningQueuePanel: () => null }));
vi.mock("@/components/account/WithdrawalPanel", () => ({ WithdrawalPanel: () => null }));
vi.mock("@/components/account/ClosedReplacementsPanel", () => ({ ClosedReplacementsPanel: () => null }));
vi.mock("@/components/account/LocalHistoryOffer", () => ({ LocalHistoryOffer: () => null }));
vi.mock("@/components/account/JobsForYouCard", () => ({ JobsForYouCard: ({ resumeText }: { resumeText: string | null }) => <section id="jobs-for-you">{resumeText}</section> }));

import Account from "../../pages/Account";

vi.setConfig(MOUNT_TEST_BUDGET);

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const monday = weekStart(new Date());
const app = (n: number, over: Row = {}): Row => ({
  id: `app-${n}`, company: `Employer ${n}`, role: `Role ${n}`, status: "applied", scan_id: null, scan_score: null,
  created_at: new Date(Date.now() - n * 60_000).toISOString(), applied_at: ymd(monday), job_id: null, posting_closed_at: null, ...over,
});
const SCAN = { id: "s1", ats_score: 70, label: "Analyst CV", industry: "tech", created_at: "2026-12-01T00:00:00Z", resume_text: "Data analyst with SQL and Python. ".repeat(10) };
const settle = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };
let at = "";
function Where() { const l = useLocation(); at = l.pathname + l.search + l.hash; return null; }
const mount = async (path: string) => { const v = render(<MemoryRouter initialEntries={[path]}><Account /><Where /></MemoryRouter>); await settle(); return v; };
const shown = () => [...document.querySelectorAll<HTMLElement>("[data-account-view]")].filter((v) => !v.hidden).map((v) => v.dataset.accountView);
const scrolled: string[] = [];

beforeEach(() => {
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this.id); };
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => { f(0); return 1; });
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
  world.db = { user_scans: [SCAN], user_profiles: [], user_applications: [] };
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] }; world.inserts = 0; world.fit = null; world.noRow = []; world.pinFails = false;
  world.db.user_applications = [1, 2, 3, 4, 5, 6].map((n) => app(n));
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  localStorage.clear(); sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const root = resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");

describe("a link to a section opens the view that holds it", () => {
  // The agent sections show only while its switch is on, and searches/mail sit inside #emails.
  const ALWAYS = Object.keys(SECTION_VIEW).filter((id) => !["agent", "apply-profile"].includes(id));
  it.each(ALWAYS)("#%s", async (id) => {
    await mount(`/account#${id}`);
    const el = document.getElementById(id);
    expect(el, `nothing on the page is #${id}`).not.toBeNull();
    expect(shown()).toEqual([SECTION_VIEW[id]]);
    expect(el!.closest("[data-account-view]")!.getAttribute("data-account-view")).toBe(SECTION_VIEW[id]);
    expect(scrolled).toContain(id);
    // A keyboard or a screen reader starts where the link pointed.
    expect(document.activeElement).toBe(el);
  });

  it("a section's own link wins over ?view", () => {
    expect(accountViewOf("?view=resume", "#security")).toBe("settings");
    expect(accountViewOf("?utm_source=email&utm_medium=agent_digest", "#agent")).toBe("applications");
  });

  it("both ways back from Stripe land on the plan", async () => {
    for (const q of ["?pro=success&session_id=cs_test_1", "?portal=return"]) expect(accountViewOf(q, ""), q).toBe("settings");
    await mount("/account?portal=return");
    expect(shown()).toEqual(["settings"]);
    expect(scrolled).toContain("plan");
  });

  it("an unknown id or view is Today, never a blank page", () => {
    for (const [q, h] of [["", ""], ["?view=nope", ""], ["", "#constructor"], ["?view=__proto__", "#x"]]) expect(accountViewOf(q, h)).toBe("today");
  });

  it("every #section the app, its mails and the board send people to is known", () => {
    const files = ["src/pages/Jobs.tsx", "src/pages/Account.tsx", "supabase/functions/send-agent-digest/index.ts",
      "src/components/account/InterviewsHub.tsx", "src/components/account/JobsForYouCard.tsx", "src/components/account/AgentBridgeCard.tsx", "src/components/account/AccountNav.tsx"];
    const ids = files.flatMap((f) => {
      const src = read(f);
      const own = f.includes("/account/") || f.endsWith("Account.tsx");
      return [...src.matchAll(own ? /["'`]#([a-z][a-z-]+)["'`]/g : /\/account[^\s"'`<]*#([a-z][a-z-]+)/g)].map((m) => m[1]);
    });
    expect(ids).toEqual(expect.arrayContaining(["pipeline", "agent", "matching-resume", "privacy"]));
    for (const id of ids) expect(Object.keys(SECTION_VIEW), id).toContain(id);
  });
});

describe("the four links", () => {
  it("are links, one marked as the current page, and each goes to its view", async () => {
    await mount("/account");
    const nav = document.querySelector("nav[aria-label]")!;
    const links = [...nav.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(ACCOUNT_VIEWS.map(accountViewHref));
    for (const [i, a] of links.entries()) {
      fireEvent.click(a);
      await settle();
      expect(at).toBe(accountViewHref(ACCOUNT_VIEWS[i]));
      expect(shown()).toEqual([ACCOUNT_VIEWS[i]]);
      expect([...nav.querySelectorAll('[aria-current="page"]')]).toEqual([a]);
    }
  });

  it("going back to a view reads nothing again and keeps what was typed", async () => {
    await mount("/account");
    const go = async (i: number) => { fireEvent.click(document.querySelectorAll("nav[aria-label] a")[i]); await settle(); };
    for (const i of [1, 2, 3, 1]) await go(i);
    const box = screen.getByRole("textbox", { name: "Job link or company" }) as HTMLInputElement;
    fireEvent.change(box, { target: { value: "Half typed Co" } });
    const before = world.reads.length;
    for (const i of [0, 1, 2, 3, 1]) await go(i);
    expect(world.reads.length).toBe(before);
    expect(box.value).toBe("Half typed Co");
    expect(box).toBeVisible();
  });

  it("each section, and so each write, is on the page once", async () => {
    await mount("/account");
    for (const i of [1, 2, 3]) { fireEvent.click(document.querySelectorAll("nav[aria-label] a")[i]); await settle(); }
    const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });
});

describe("what a person must always find is one tap away", () => {
  it("Settings holds the plan, purchases, every email, delete and export", async () => {
    await mount("/account?view=settings");
    const s = document.querySelector('[data-account-view="settings"]')!;
    expect(s).toHaveTextContent("Delete my account");
    expect(s).toHaveTextContent("Download all my data");
    for (const id of ["plan", "orders", "emails", "connected", "security", "privacy"]) expect(s.querySelector(`#${id}`), id).not.toBeNull();
    for (const a of s.querySelectorAll("[data-settings-jumps] a")) expect(s.querySelector(a.getAttribute("href")!), a.getAttribute("href")!).not.toBeNull();
  });

  it("signed out, the section a mail named is kept through sign-in", () => {
    expect(read("src/pages/Account.tsx")).toMatch(/location\.pathname[^;]*location\.search[^;]*location\.hash/);
  });
});

describe("numbers wait until they mean something", () => {
  it("under five sent applications there are no statistics; from five there are", async () => {
    world.db.user_applications = [1, 2, 3, 4].map((n) => app(n));
    await mount("/account?view=applications");
    expect(document.querySelector("[data-outcomes]")).toBeNull();
    cleanup();
    world.db.user_applications = [1, 2, 3, 4, 5].map((n) => app(n));
    await mount("/account?view=applications");
    expect(document.querySelector("[data-outcomes], [data-testid='application-insights']")).not.toBeNull();
  });

  it("one scan has no history to chart; two do", async () => {
    await mount("/account?view=resume");
    expect(document.querySelector('[data-testid="score-history-row"]')).toBeNull();
    cleanup();
    world.db.user_scans = [SCAN, { ...SCAN, id: "s0", label: "Older CV" }];
    await mount("/account?view=resume");
    expect(document.querySelectorAll('[data-testid="score-history-row"]')).toHaveLength(2);
  });
});
