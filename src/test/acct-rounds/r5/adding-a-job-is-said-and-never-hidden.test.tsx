/**
 * ACCT ROUND 5: ADDING A JOB IS SAID, AND NEVER HIDDEN (X16), AND AN OLD
 * SHORT PASTE STILL LEADS SOMEWHERE (r4 leftovers #12, #14).
 *
 * X16 BEFORE. A successful add cleared the form and put the row at the top
 * with no toast; with a stage filter on that the new row did not match (e.g.
 * "Saved" while adding as Applied) the row was filtered out, so it looked as
 * if nothing happened and a second Add said "Already in your tracker".
 * X16 NOW. The filter steps aside, the row is outlined and scrolled to, and
 * the toast names it with Undo.
 *
 * SHORT PASTE. Accounts that saved an 80-99 character paste before round 4
 * matched on text the fit scorer refuses: Jobs for you asked for a résumé and
 * the welcome card was gone. Matching now falls back to the latest scan, the
 * welcome card returns when there is none, and the Résumé view says why.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { MOUNT_TEST_BUDGET } from "../../helpers/mount-budget";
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
  accountDown: false,
  updated: [] as Array<{ table: string; patch: Row; hit: number }>,
  toastOpts: [] as Array<{ msg: string; opts?: { action?: { label: string; onClick: () => void } } }>,
}));

vi.mock("sonner", () => ({
  toast: Object.assign(() => undefined, {
    error: (m: string) => { world.toasts.error.push(m); },
    success: (m: string, opts?: { action?: { label: string; onClick: () => void } }) => { world.toasts.success.push(m); world.toastOpts.push({ msg: m, opts }); },
  }),
}));
vi.mock("@/integrations/supabase/client", () => {
  const query = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op: Op = "select";
    let written: Row | null = null; let patch: Row | null = null;
    let limit = Infinity; let from = 0; let to = Infinity; let count = false;
    const refused = () => world.fail.find((f) => f.table === table && f.op === op);
    const rows = () => [...(world.db[table] ?? [])].filter((r) => filters.every((f) => f(r)));
    const run = () => {
      const f = refused();
      if (f) return { data: null, error: { code: f.code ?? "42501", message: "refused" }, count: null };
      if (op === "update" && world.noRow.includes(table)) return { data: [], error: null };
      if (op === "update") {
        const hit = rows();
        world.updated.push({ table, patch: patch!, hit: hit.length });
        return { data: hit.map((r) => ({ ...r, ...patch })), error: null };
      }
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
      update: (r) => { op = "update"; patch = r as Row; return chain; },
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
  readJobLink: async () => ({ company: "Acme", role: "Analyst", jobId: "greenhouse:acme:77", location: null, posting: null }),
}));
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

import Account from "@/pages/Account";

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
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] }; world.inserts = 0; world.fit = null; world.noRow = []; world.pinFails = false; world.accountDown = false; world.updated = []; world.toastOpts = [];
  world.db.user_applications = [1, 2, 3, 4, 5, 6].map((n) => app(n));
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  auth.user = { ...auth.user, id: "u1", email: "u@example.com" };
  localStorage.clear(); sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });


const addTyped = async (company: string, role: string, status: "applied" | "saved") => {
  fireEvent.change(screen.getByRole("textbox", { name: "Job link or company" }), { target: { value: company } });
  fireEvent.change(screen.getByRole("textbox", { name: "Role" }), { target: { value: role } });
  fireEvent.change(document.querySelector('[data-testid="add-application"] select')!, { target: { value: status } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Add" })); });
  await settle();
};

describe("X16: an add is said, and a filter never hides it", () => {
  it("with Saved on, an add as Applied clears the filter, outlines and scrolls to the row, and the toast names it with Undo", async () => {
    world.db.user_applications = [...[1, 2, 3].map((n) => app(n)), app(7, { status: "saved" })];
    await mount("/account?view=applications");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Saved \d+$/ })); });
    expect(screen.getByRole("button", { name: /^Saved \d+$/ })).toHaveAttribute("aria-pressed", "true");
    await addTyped("Globex", "Designer", "applied");
    expect(world.inserts).toBe(1);
    expect(screen.getByRole("button", { name: /^All \d+$/ })).toHaveAttribute("aria-pressed", "true");
    const row = document.getElementById("app-row-app-new")!;
    expect(row, "the new row is on screen").not.toBeNull();
    expect(row.textContent).toContain("Globex");
    expect(row.hasAttribute("data-just-added")).toBe(true);
    expect(scrolled).toContain("app-row-app-new");
    const said = world.toastOpts.at(-1)!;
    expect(said.msg).toBe("Added Globex · Designer to your tracker.");
    expect(said.opts?.action?.label).toBe("Undo");
  });

  it("a filter the new row matches stays on", async () => {
    world.db.user_applications = [app(1), app(7, { status: "saved" })];
    await mount("/account?view=applications");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Saved \d+$/ })); });
    await addTyped("Initech", "", "saved");
    expect(screen.getByRole("button", { name: /^Saved \d+$/ })).toHaveAttribute("aria-pressed", "true");
    expect(document.getElementById("app-row-app-new")?.textContent).toContain("Initech");
    expect(world.toastOpts.at(-1)!.msg).toBe("Added Initech to your tracker.");
  });
});

describe("an 80-99 character paste saved before round 4", () => {
  const SHORT = "Data analyst, SQL, Python, Tableau. Five years in retail reporting, Chicago.";
  it("with a scan, Jobs for you matches on the scan; the Résumé view says the paste is too short", async () => {
    world.db.user_profiles = [{ user_id: "u1", target_score: null, matching_scan_id: null, matching_resume_text: SHORT + " Extra words." }];
    await mount("/account");
    expect(document.getElementById("jobs-for-you")?.textContent).toBe(SCAN.resume_text);
    cleanup();
    await mount("/account?view=resume");
    expect(screen.getByTestId("matching-paste-short")).toHaveTextContent(/too short to match jobs \(\d+ of 100 characters\)/);
  });
  it("with no scan, the welcome card asks for the résumé again", async () => {
    world.db.user_scans = [];
    world.db.user_applications = [];
    world.db.user_profiles = [{ user_id: "u1", target_score: null, matching_scan_id: null, matching_resume_text: SHORT + " Extra words." }];
    await mount("/account");
    expect(screen.getByTestId("welcome-resume")).toBeInTheDocument();
  });
});

describe("the Résumé view's upload is a touch-size button", () => {
  it("is outlined and min-h-11, not a text link", async () => {
    await mount("/account?view=resume");
    const btn = document.querySelector("#matching-resume [data-testid='resume-file-button']")!;
    expect(btn.className).toMatch(/\bmin-h-11\b/);
    expect(btn.className).toMatch(/\bborder\b/);
  });
});
