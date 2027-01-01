/**
 * ACCT ROUND 6: THE TRACKER READS IN THE ORDER YOU ACT ON IT (X8–X11).
 *
 * BEFORE. Rows came in the order they were added, so a three-week-old
 * interview sat under five newer Saved rows, and Rejected rows sat among the
 * live ones (X8). ➜ Interviewing changed a chip and nothing else; the date
 * was an 11px box further down the row (X9). The trash was a 14px button
 * right beside the status select (X10). Every row's controls were called
 * "Application status" and "Delete application", so a screen reader heard
 * eight identical rows (X11). "View in tracker" from Jobs for you landed on
 * the tracker without saying which row (r5 #12).
 * NOW. Offer, Interviewing, Applied (waiting longest first), Saved; closed
 * rows fold into "Closed (N)". Moving to Interviewing asks when, on the row,
 * with a 16px, 44px-tall date box and Skip. Delete lives in Details with its
 * Undo. Each control names its row.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
vi.mock("@/components/account/JobsForYouCard", () => ({
  JobsForYouCard: ({ onViewTracked }: { onViewTracked?: (id: string) => void }) => (
    <section id="jobs-for-you"><button type="button" onClick={() => onViewTracked?.("app-3")}>View in tracker</button></section>
  ),
}));
vi.mock("@/components/account/MorningQueuePanel", () => ({ MorningQueuePanel: () => null }));
vi.mock("@/components/account/WithdrawalPanel", () => ({ WithdrawalPanel: () => null }));
vi.mock("@/components/account/ClosedReplacementsPanel", () => ({ ClosedReplacementsPanel: () => null }));
vi.mock("@/components/account/LocalHistoryOffer", () => ({ LocalHistoryOffer: () => null }));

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
const scrolled: string[] = [];

beforeEach(() => {
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this.id); };
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => { f(0); return 1; });
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
  world.db = { user_scans: [SCAN], user_profiles: [], user_applications: [] };
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] }; world.inserts = 0; world.fit = null; world.noRow = []; world.pinFails = false; world.accountDown = false; world.updated = []; world.toastOpts = []; world.plain = [];
  world.db.user_applications = [1, 2, 3, 4, 5, 6].map((n) => app(n));
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  auth.user = { ...auth.user, id: "u1", email: "u@example.com" };
  localStorage.clear(); sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const liveIds = () => [...document.querySelectorAll<HTMLElement>("[data-tracker-live] > [id^='app-row-']")].map((e) => e.id.replace("app-row-", ""));
const closedGroup = () => document.querySelector<HTMLDetailsElement>("details[data-closed-rows]");
const rowEl = (id: string) => document.getElementById(`app-row-${id}`)!;

describe("X8: stage order, closed rows folded", () => {
  beforeEach(() => {
    world.db.user_applications = [
      app(1, { status: "saved" }),
      app(2, { applied_at: "2026-12-20" }),
      app(3, { applied_at: "2026-11-02" }),
      app(4, { status: "rejected" }),
      app(5, { status: "interviewing", interview_at: "2027-01-06T00:00:00+00:00" }),
      app(6, { status: "no_response" }),
      app(7, { status: "offer" }),
      app(8, { status: "interviewing", interview_at: "2027-01-03T00:00:00+00:00" }),
    ];
  });
  it("Offer, Interviewing (soonest first), Applied (waiting longest first), Saved; Rejected and No response in Closed (2), shut", async () => {
    await mount("/account?view=applications");
    expect(liveIds()).toEqual(["app-7", "app-8", "app-5", "app-3", "app-2", "app-1"]);
    const g = closedGroup()!;
    expect(g, "a Closed group").not.toBeNull();
    expect(g.open).toBe(false);
    expect(g.querySelector("summary")!.textContent).toBe("Closed (2)");
    expect(g.querySelector("#app-row-app-4")).not.toBeNull();
    expect(g.querySelector("#app-row-app-6")).not.toBeNull();
  });
  it("a row moved to Rejected folds into Closed, said with Undo", async () => {
    world.db.user_applications = [app(1), app(2)];
    await mount("/account?view=applications");
    await act(async () => { fireEvent.change(screen.getByRole("combobox", { name: "Status for Role 1 at Employer 1" }), { target: { value: "rejected" } }); });
    await settle();
    expect(liveIds()).toEqual(["app-2"]);
    expect(closedGroup()!.querySelector("summary")!.textContent).toBe("Closed (1)");
    const said = world.plain.at(-1)!;
    expect(said.msg).toBe("Moved Employer 1 to Rejected. It is under Closed at the foot of the tracker.");
    await act(async () => { said.opts!.action!.onClick(); });
    await settle();
    expect(liveIds()).toEqual(["app-1", "app-2"]);
    expect(closedGroup()).toBeNull();
  });
  it("the Rejected chip shows its rows flat, not folded", async () => {
    await mount("/account?view=applications");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Rejected \d+$/ })); });
    expect(liveIds()).toEqual(["app-4"]);
    expect(closedGroup()).toBeNull();
  });
});

describe("X9: moving to Interviewing asks when", () => {
  it("➜ Interviewing opens a focused 16px, 44px date box on the row; a date is saved and said", async () => {
    world.db.user_applications = [app(1)];
    await mount("/account?view=applications");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Move Role 1 at Employer 1 to Interviewing" })); });
    await settle();
    const ask = within(rowEl("app-1")).getByTestId("interview-ask");
    const box = within(ask).getByLabelText("When is the interview with Employer 1?") as HTMLInputElement;
    expect(box.type).toBe("date");
    expect(box.className).toMatch(/\btext-base\b/);
    expect(box.className).toMatch(/\bmin-h-11\b/);
    expect(document.activeElement).toBe(box);
    await act(async () => { fireEvent.change(box, { target: { value: "2027-01-08" } }); });
    // Round 12: the ask also takes the time of day, so the date alone no longer saves; Save does.
    expect(world.updated.some((u) => u.table === "user_applications" && "interview_at" in u.patch)).toBe(false);
    await act(async () => { fireEvent.click(within(ask).getByRole("button", { name: "Save" })); });
    await settle();
    expect(world.updated.some((u) => u.table === "user_applications" && u.patch.interview_at === "2027-01-08")).toBe(true);
    expect(world.toasts.success.at(-1)).toMatch(/^Added: interview with Employer 1 on .+\. It is on Today's Do next\.$/);
    expect(screen.queryByTestId("interview-ask")).toBeNull();
  });
  it("the status select asks too, and Skip leaves it with no write", async () => {
    world.db.user_applications = [app(1)];
    await mount("/account?view=applications");
    await act(async () => { fireEvent.change(screen.getByRole("combobox", { name: "Status for Role 1 at Employer 1" }), { target: { value: "interviewing" } }); });
    await settle();
    expect(screen.getByTestId("interview-ask")).toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId("interview-ask")).getByRole("button", { name: "Skip" }));
    expect(screen.queryByTestId("interview-ask")).toBeNull();
    expect(world.updated.some((u) => "interview_at" in u.patch)).toBe(false);
    // The row's own date box is still there for later, at a readable size.
    expect((screen.getByLabelText("Interview date:") as HTMLInputElement).className).toMatch(/\bcoarse:min-h-11\b/);
  });
  it("under the Applied chip, the moved row and its ask stay on screen", async () => {
    world.db.user_applications = [app(1), app(2)];
    await mount("/account?view=applications");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Applied \d+$/ })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Move Role 1 at Employer 1 to Interviewing" })); });
    await settle();
    expect(screen.getByTestId("interview-ask")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^All \d+$/ })).toHaveAttribute("aria-pressed", "true");
  });
  it("a stage chip whose last row moved away lets the list show every stage", async () => {
    world.db.user_applications = [app(1, { status: "saved" }), app(2)];
    await mount("/account?view=applications");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Saved \d+$/ })); });
    expect(liveIds()).toEqual(["app-1"]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Move Role 1 at Employer 1 to Applied" })); });
    await settle();
    expect(liveIds().sort()).toEqual(["app-1", "app-2"]);
    expect(rowEl("app-1").hasAttribute("data-just-added"), "the moved row is outlined where it went").toBe(true);
    expect(scrolled).toContain("app-row-app-1");
    expect(screen.getByRole("button", { name: /^All \d+$/ })).toHaveAttribute("aria-pressed", "true");
  });
  it("a row that already has a date is not asked again", async () => {
    world.db.user_applications = [app(1, { interview_at: "2027-01-08T00:00:00+00:00" })];
    await mount("/account?view=applications");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Move Role 1 at Employer 1 to Interviewing" })); });
    await settle();
    expect(screen.queryByTestId("interview-ask")).toBeNull();
  });
});

describe("X10 + X11: touch-size controls that name their row; delete away from status", () => {
  it("the strip holds no delete; Details holds it, named for the row, with Undo", async () => {
    world.db.user_applications = [app(1, { apply_url: "https://jobs.example.com/1" }), app(2, { role: null })];
    await mount("/account?view=applications");
    const strip = within(rowEl("app-1")).getByTestId("tracker-row-strip");
    expect(within(strip).queryByRole("button", { name: /delete/i })).toBeNull();
    const sel = within(strip).getByRole("combobox", { name: "Status for Role 1 at Employer 1" });
    expect(sel.className).toMatch(/\bmin-h-11\b/);
    const link = within(strip).getByRole("link", { name: "Open the posting for Role 1 at Employer 1" });
    expect(link.className).toMatch(/\bmin-h-11\b/);
    expect(link.className).toMatch(/\bmin-w-11\b/);
    expect(within(strip).getByRole("button", { name: "Move Role 1 at Employer 1 to Interviewing" }).className).toMatch(/\bmin-h-11\b/);
    // A row with no role is named by its company alone.
    expect(screen.getByRole("combobox", { name: "Status for Employer 2" })).toBeInTheDocument();
    const details = rowEl("app-1").querySelector("details[data-row-details]")!;
    expect(details.querySelector("summary")!.className).toMatch(/\bmin-h-11\b/);
    const del = details.querySelector<HTMLButtonElement>("[data-testid='row-delete']")!;
    expect(del.getAttribute("aria-label")).toBe("Delete from tracker: Role 1 at Employer 1");
    expect(del.className).toMatch(/\bmin-h-11\b/);
    await act(async () => { fireEvent.click(del); });
    expect(document.getElementById("app-row-app-1")).toBeNull();
    const said = world.plain.at(-1)!;
    expect(said.msg).toBe("Deleted Employer 1 from your tracker.");
    await act(async () => { said.opts!.action!.onClick(); });
    expect(document.getElementById("app-row-app-1")).not.toBeNull();
  });
  it("every row has Details, so every row can be deleted", async () => {
    world.db.user_applications = [app(1), app(2)];
    await mount("/account?view=applications");
    expect(document.querySelectorAll("[data-tracker-live] [data-testid='row-delete']").length).toBe(2);
  });
  it("the stage chips are 44px on touch", async () => {
    world.db.user_applications = [app(1)];
    await mount("/account?view=applications");
    expect(screen.getByRole("button", { name: /^All \d+$/ }).className).toMatch(/\bcoarse:min-h-11\b/);
  });
});

describe("View in tracker lands on the saved row", () => {
  it("opens the tracker and outlines the row", async () => {
    world.db.user_applications = [app(1), app(2), app(3, { status: "saved" })];
    await mount("/account");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "View in tracker" })); });
    await settle();
    expect(at).toContain("#pipeline");
    expect(rowEl("app-3").hasAttribute("data-just-added")).toBe(true);
    expect(scrolled).toContain("app-row-app-3");
  });
});

describe("panel buttons left at 36px become 44px on touch", () => {
  it("no min-h-9 without coarse:min-h-11 in the account panels", async () => {
    const fs = await import("node:fs");
    const files = ["account/CompaniesYouFollow.tsx", "account/ApplyKitPanel.tsx", "account/ApplyCopilotPanel.tsx", "account/SavedSearchNews.tsx",
      "account-tools/NegotiationPanel.tsx", "account-tools/InterviewPrepPanel.tsx", "account-tools/YourMarketCard.tsx"];
    for (const f of files) {
      const src = fs.readFileSync(`src/components/${f}`, "utf8");
      const bad = src.split("\n").filter((l) => /\bmin-h-9\b/.test(l) && !/coarse:min-h-11/.test(l));
      expect(bad, f).toEqual([]);
    }
  });
});
