/**
 * ACCT ROUND 7: "DID YOU APPLY?" ON RETURN (U3, T7), A HEADING THAT SAYS WHAT
 * THE PAGE IS (X13), THE EMPTY TRACKER POINTS AT YOUR MATCHES (r6 #3), AND A
 * ROW ADDED FROM A LINK SAYS ITS FIT IS BEING CHECKED (r6 #6).
 *
 * BEFORE. Opening an employer's page from Do next, the closed-job
 * replacements or Jobs for you recorded nothing, so the person had to come
 * back and move the row by hand, or Do next kept saying "not applied yet".
 * The page's h1 was the email address, and Sign out sat in the top corner.
 * The empty tracker sent people off to /jobs. A row added from a link with a
 * posting showed nothing while its fit was measured.
 * NOW. Back on the tab, one question: "Did you apply?" Yes marks the row
 * Applied with today's date (or adds the job as Applied); Not yet and Close
 * leave it; the same job is never asked about twice. The h1 is "Your job
 * search", the address is said quietly beneath it, and Sign out is at the
 * top of Settings. The empty tracker links to /account#jobs-for-you. The new
 * row's Details says "checking your fit…" until the fit lands.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET } from "../../helpers/mount-budget";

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
  posting: null as string | null,
  noRow: [] as string[],
  pinFails: false,
  accountDown: false,
  updated: [] as Array<{ table: string; patch: Row; hit: number }>,
  toastOpts: [] as Array<{ msg: string; opts?: { action?: { label: string; onClick: () => void } } }>,
  plain: [] as Array<{ msg: string; opts?: { action?: { label: string; onClick: () => void } } }>,
}));

vi.mock("sonner", () => ({
  toast: Object.assign((m: string, opts?: { action?: { label: string; onClick: () => void } }) => { world.plain.push({ msg: m, opts }); }, {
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
vi.mock("@/components/account/ApplyCopilotPanel", () => ({ ApplyCopilotPanel: () => null }));
const JFY_JOB = { jobId: "greenhouse:newco:9", company: "NewCo", title: "Data Analyst", applyUrl: "https://newco.example/jobs/9", location: "Leeds" };
vi.mock("@/components/account/JobsForYouCard", () => ({
  JobsForYouCard: ({ onApplyOpen }: { onApplyOpen?: (j: unknown) => void }) => (
    <section id="jobs-for-you"><a href={JFY_JOB.applyUrl} target="_blank" rel="noreferrer" onClick={(e) => { e.preventDefault(); onApplyOpen?.(JFY_JOB); }}>Open NewCo</a></section>
  ),
}));
vi.mock("@/components/account/MorningQueuePanel", () => ({ MorningQueuePanel: () => null }));
vi.mock("@/components/account/WithdrawalPanel", () => ({ WithdrawalPanel: () => null }));
vi.mock("@/components/account/ClosedReplacementsPanel", () => ({ ClosedReplacementsPanel: () => null }));
vi.mock("@/components/account/LocalHistoryOffer", () => ({ LocalHistoryOffer: () => null }));
vi.mock("@/components/account/SecurityCard", () => ({ SecurityCard: () => null }));

import Account from "@/pages/Account";
import { applyKey, markAsked, readAsked } from "@/lib/apply-return";

vi.setConfig(MOUNT_TEST_BUDGET);

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const DAY = 86_400_000;
const today = () => ymd(new Date());
const SAVED_8 = {
  id: "app-1", company: "Acme", role: "Analyst", status: "saved", scan_id: null, scan_score: null,
  created_at: new Date(Date.now() - 8 * DAY).toISOString(), status_changed_at: new Date(Date.now() - 8 * DAY).toISOString(),
  applied_at: ymd(new Date(Date.now() - 8 * DAY)), job_id: "greenhouse:acme:1", apply_url: "https://acme.example/jobs/1", posting_closed_at: null,
};
const SCAN = { id: "s1", ats_score: 70, label: "Analyst CV", industry: "tech", created_at: "2026-12-01T00:00:00Z", resume_text: "Data analyst with SQL and Python. ".repeat(10) };
const settle = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const mount = async (path: string) => render(<MemoryRouter initialEntries={[path]}><Account /></MemoryRouter>);

let vis: DocumentVisibilityState = "visible";
const leave = async () => { await act(async () => { vis = "hidden"; document.dispatchEvent(new Event("visibilitychange")); }); };
const comeBack = async () => { await act(async () => { vis = "visible"; document.dispatchEvent(new Event("visibilitychange")); }); await settle(); };
const prompt = () => document.querySelector<HTMLElement>('[data-testid="did-you-apply"]');

beforeEach(() => {
  Element.prototype.scrollIntoView = function () {};
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => { f(0); return 1; });
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => vis });
  vis = "visible";
  world.db = { user_scans: [SCAN], user_profiles: [], user_applications: [{ ...SAVED_8 }] };
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] }; world.inserts = 0; world.inserted = null; world.fit = null; world.noRow = []; world.pinFails = false; world.accountDown = false; world.posting = null; world.updated = []; world.toastOpts = []; world.plain = [];
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  auth.user = { ...auth.user, id: "u1", email: "u@example.com" };
  localStorage.clear(); sessionStorage.clear();
  // A navigation jsdom cannot do: the click's own work is what is judged.
  document.addEventListener("click", stopNav, true);
});
const stopNav = (e: Event) => { if ((e.target as Element | null)?.closest?.("a[target='_blank']")) e.preventDefault(); };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.removeEventListener("click", stopNav, true); });

describe("U3: Do next's Apply now asks on return", () => {
  it("asks once the person is back, and Yes marks the row Applied with today's date", async () => {
    await mount("/account");
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("link", { name: "Apply now" })); });
    expect(prompt(), "asked before the person had even left").toBeNull();
    await leave();
    await comeBack();
    expect(prompt()).not.toBeNull();
    expect(prompt()!.textContent).toContain("Did you apply for Analyst at Acme?");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Yes, I applied" })); });
    await settle();
    const write = world.updated.find((u) => u.table === "user_applications" && u.patch.status === "applied");
    expect(write, "Yes wrote nothing").toBeTruthy();
    expect(write!.patch.applied_at).toBe(today());
    expect(prompt()).toBeNull();
    expect(world.toasts.success).toContain("Marked Acme as applied today.");
  });

  it("Not yet leaves the row Saved, and the same job is never asked about again", async () => {
    await mount("/account");
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("link", { name: "Apply now" })); });
    await leave(); await comeBack();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Not yet" })); });
    expect(prompt()).toBeNull();
    expect(world.updated.filter((u) => u.patch.status === "applied")).toHaveLength(0);
    await act(async () => { fireEvent.click(screen.getByRole("link", { name: "Apply now" })); });
    await leave(); await comeBack();
    expect(prompt(), "asked twice about the same job").toBeNull();
  });

  it("the close button puts it away too", async () => {
    await mount("/account");
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("link", { name: "Apply now" })); });
    await leave(); await comeBack();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Close" })); });
    expect(prompt()).toBeNull();
    expect(world.updated.filter((u) => u.patch.status === "applied")).toHaveLength(0);
  });

  it("a phone that dropped the tab still asks after the reload", async () => {
    const first = await mount("/account");
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("link", { name: "Apply now" })); });
    await leave();
    first.unmount();
    vis = "visible";
    await mount("/account");
    await settle();
    expect(prompt()).not.toBeNull();
  });
});

describe("U3: a Jobs for you posting not yet tracked", () => {
  it("Yes adds it to the tracker as Applied today", async () => {
    world.db.user_applications = [];
    await mount("/account");
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("link", { name: "Open NewCo" })); });
    await leave(); await comeBack();
    expect(prompt()!.textContent).toContain("Did you apply for Data Analyst at NewCo?");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Yes, I applied" })); });
    await settle();
    expect(world.inserted).toMatchObject({ company: "NewCo", role: "Data Analyst", job_id: "greenhouse:newco:9", status: "applied", applied_at: today() });
    expect(world.toasts.success).toContain("Marked NewCo as applied today.");
  });
});

describe("the asked list", () => {
  it("one key per job, whichever place opened it, kept per account", () => {
    expect(applyKey({ jobId: "j1", rowId: "r1", applyUrl: "u" })).toBe(applyKey({ jobId: "j1", applyUrl: "other" }));
    markAsked("u1", "job:j1");
    expect(readAsked("u1")).toEqual(["job:j1"]);
    expect(readAsked("u2")).toEqual([]);
  });
});

describe("X13: the heading says what the page is; Sign out is in Settings", () => {
  it("the h1 is 'Your job search', the address is said quietly, and the header has no Sign out", async () => {
    await mount("/account");
    await settle();
    // Round 11: the h1 counts what Do next lists, else it is "Your job search".
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/^(Your job search|1 thing to do today|[2-3] things to do today)$/);
    expect(document.querySelector("[data-account-identity]")!.textContent).toContain("u@example.com");
    expect(screen.queryByRole("button", { name: "Sign out" }), "Sign out is still in the page's corner").toBeNull();
  });
  it("Settings opens with who is signed in and a full-width Sign out", async () => {
    await mount("/account?view=settings");
    await settle();
    const box = document.querySelector<HTMLElement>('[data-testid="settings-sign-out"]')!;
    expect(box.textContent).toContain("Signed in as u@example.com");
    const btn = within(box).getByRole("button", { name: "Sign out" });
    expect(btn.className).toContain("min-h-11");
    expect(btn.className).toContain("w-full");
  });
});

describe("r6 #3: the empty tracker points at your own matches", () => {
  it("links to /account#jobs-for-you, not /jobs", async () => {
    world.db.user_applications = [];
    await mount("/account?view=applications");
    await settle();
    const cta = document.querySelector<HTMLAnchorElement>('[data-testid="tracker-empty-cta"]')!;
    expect(cta.getAttribute("href")).toBe("/account#jobs-for-you");
    expect(cta.textContent).toBe("See your best matches on Today — saving one starts your tracker");
  });
});

describe("r6 #6: a row added from a link with a posting says its fit is being checked", () => {
  it("Details reads 'checking your fit…' while the fit is measured", async () => {
    world.db.user_applications = [];
    world.posting = "We want a data analyst with SQL, Python, dashboards and stakeholder reporting. ".repeat(4);
    world.fit = new Promise(() => {});
    await mount("/account?view=applications");
    await settle();
    fireEvent.change(screen.getByRole("textbox", { name: "Job link or company" }), { target: { value: "https://boards.greenhouse.io/acme/jobs/77" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Add" })); });
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Add" })); });
    await settle();
    const summary = document.querySelector("#app-row-app-new [data-row-details] summary");
    expect(summary, "the row was not added").not.toBeNull();
    expect(summary!.textContent).toContain("checking your fit…");
  });
});
