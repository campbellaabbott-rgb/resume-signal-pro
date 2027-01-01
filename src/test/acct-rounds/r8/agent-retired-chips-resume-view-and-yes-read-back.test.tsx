/**
 * ACCT ROUND 8: THE RETIRED AGENT LEAVES THE ACCOUNT (U9), TRACKER ROWS READ
 * AS CHIPS (X14), THE MATCHING RÉSUMÉ CAN BE SEEN AND RESET SAFELY (X15), AND
 * "YES, I APPLIED" SAYS WHAT REALLY HAPPENED (r7 #14, #17).
 *
 * BEFORE. Account.tsx imported the agent's queue, profile and questions panels
 * and its bridge card and band, all rendering nothing while the agent is off,
 * and #apply-profile named no element. A row said its date with no label
 * (a Saved row's date read as an application date) and its posting's state as
 * an 11px paragraph. The matching résumé could not be read, and "Reset to
 * latest scan" deleted a pasted one in one tap, even with no scan to go back
 * to. Yes about a row deleted while away put the job back as Applied unasked,
 * and a refused write that returned no error said "Marked".
 * NOW. The agent's panels are gone from the page; #agent and #apply-profile
 * open the tracker. A row's strip carries short chips (Saved/Applied date,
 * Open/Closed/Reposted, fit tier, Follow-up due), the long sentence is in
 * Details. "View or edit" opens the text in use; Reset shows only with a scan
 * to go back to, asks on a pasted résumé, and its toast has Undo. Yes reads
 * back: a removed row is said to be removed with "Add it as applied".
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
  upserts: [] as Row[],
  lifecycle: null as unknown,
  toastOpts: [] as Array<{ msg: string; opts?: { action?: { label: string; onClick: () => void } } }>,
  plain: [] as Array<{ msg: string; opts?: { action?: { label: string; onClick: () => void } } }>,
}));

vi.mock("sonner", () => ({
  toast: Object.assign((m: string, opts?: { action?: { label: string; onClick: () => void } }) => { world.plain.push({ msg: m, opts }); }, {
    error: (m: string) => { world.toasts.error.push(m); },
    info: (m: string) => { world.toasts.success.push(m); },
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
      upsert: (r) => { op = "upsert"; world.upserts.push(r as Row); written = {}; return chain; },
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
      rpc: async (fn: string) => ({ data: fn === "get_application_lifecycle" ? world.lifecycle : null, error: null }),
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
import { markTrackedJobApplied } from "@/lib/account-job-actions";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.setConfig(MOUNT_TEST_BUDGET);

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const DAY = 86_400_000;
const SAVED_8 = {
  id: "app-1", company: "Acme", role: "Analyst", status: "saved", scan_id: null, scan_score: null,
  created_at: new Date(Date.now() - 8 * DAY).toISOString(), status_changed_at: new Date(Date.now() - 8 * DAY).toISOString(),
  applied_at: ymd(new Date(Date.now() - 8 * DAY)), job_id: "greenhouse:acme:1", apply_url: "https://acme.example/jobs/1", posting_closed_at: null,
};
const APPLIED_10 = {
  id: "app-2", company: "Beta", role: "Engineer", status: "applied", scan_id: null, scan_score: null, fit_pct: 25,
  created_at: new Date(Date.now() - 12 * DAY).toISOString(), status_changed_at: new Date(Date.now() - 10 * DAY).toISOString(),
  applied_at: ymd(new Date(Date.now() - 10 * DAY)), job_id: "greenhouse:beta:2", apply_url: "https://beta.example/jobs/2", posting_closed_at: null,
};
const SCAN = { id: "s1", ats_score: 70, label: "Analyst CV", industry: "tech", created_at: "2026-12-01T00:00:00Z", resume_text: "Data analyst with SQL and Python. ".repeat(10) };
const PASTED = "Pasted résumé: product designer, Figma, research, prototyping, accessibility. ".repeat(4);
const settle = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const mount = async (path: string) => render(<MemoryRouter initialEntries={[path]}><Account /></MemoryRouter>);
const row = (id: string) => document.getElementById(`app-row-${id}`)!;
const chips = (id: string) => [...row(id).querySelectorAll("[data-row-chips] > li")].map((c) => c.textContent);

let vis: DocumentVisibilityState = "visible";
const leave = async () => { await act(async () => { vis = "hidden"; document.dispatchEvent(new Event("visibilitychange")); }); };
const prompt = () => document.querySelector<HTMLElement>('[data-testid="did-you-apply"]');

beforeEach(() => {
  Element.prototype.scrollIntoView = function () {};
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => { f(0); return 1; });
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => vis });
  vis = "visible";
  world.db = { user_scans: [SCAN], user_profiles: [], user_applications: [{ ...SAVED_8 }] };
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] }; world.inserts = 0; world.inserted = null; world.fit = null; world.noRow = []; world.pinFails = false; world.accountDown = false; world.posting = null; world.updated = []; world.toastOpts = []; world.plain = []; world.upserts = []; world.lifecycle = null;
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  auth.user = { ...auth.user, id: "u1", email: "u@example.com" };
  localStorage.clear(); sessionStorage.clear();
  document.addEventListener("click", stopNav, true);
});
const stopNav = (e: Event) => { if ((e.target as Element | null)?.closest?.("a[target='_blank']")) e.preventDefault(); };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.removeEventListener("click", stopNav, true); });

describe("U9: nothing of the retired agent on the account", () => {
  const page = readFileSync(resolve(__dirname, "../../../pages/Account.tsx"), "utf8");
  it.each(["MorningQueuePanel", "ApplyProfilePanel", "PendingQuestionsPanel", "AgentBridgeCard", "AgentStatusBand", "seedTitles", "agentCanApply", "openAgent"])("the page no longer carries %s", (name) => {
    expect(page).not.toContain(name);
  });
  it("Applications says nothing about an agent, and the old #agent and #apply-profile links open the tracker", async () => {
    await mount("/account#apply-profile");
    await settle();
    expect(document.getElementById("pipeline"), "#apply-profile did not open Applications").not.toBeNull();
    for (const id of ["agent", "apply-profile"]) {
      const el = document.getElementById(id);
      expect(el, `#${id} names no element`).not.toBeNull();
      expect(el!.nextElementSibling === document.getElementById("apply-profile") || el!.previousElementSibling === document.getElementById("agent") || el!.previousElementSibling === document.getElementById("pipeline")).toBe(true);
    }
    expect(document.body.textContent ?? "").not.toMatch(/\bagent\b/i);
  });
});

describe("X14: a row reads as short chips", () => {
  it("a Saved row's date says Saved, an Applied row's says Applied, with the fit tier and a follow-up due", async () => {
    world.db.user_applications = [{ ...SAVED_8 }, { ...APPLIED_10 }];
    world.lifecycle = [
      { job_id: "greenhouse:acme:1", outcome: "still_standing", closed_at: null, days_standing: 12, relisted: false },
      { job_id: "greenhouse:beta:2", outcome: "came_down", closed_at: "2026-12-01T00:00:00Z", days_standing: 20, relisted: false, closed_at_is_observation: true },
    ];
    await mount("/account?view=applications");
    await settle();
    const saved = chips("app-1");
    expect(saved[0]).toMatch(/^Saved /);
    expect(saved).toContain("● Open");
    const applied = chips("app-2");
    expect(applied[0]).toMatch(/^Applied /);
    expect(applied.some((c) => /^Closed · by /.test(c ?? ""))).toBe(true);
    expect(applied).toContain("Strong match");
    // r9 (r8 #15): the follow-up is said by the nudge under the strip, with its days, not again as a chip.
    expect(row("app-2").querySelector('[data-testid="follow-up-nudge"]')).not.toBeNull();
    // The honest sentence moved into Details, not away.
    const strip = row("app-2").querySelector('[data-testid="tracker-row-strip"]')!;
    expect(strip.textContent).not.toContain("re-read in full");
    expect(row("app-2").querySelector("[data-row-details]")!.textContent).toContain("re-read in full");
  });
  it("a posting with no answer yet says so once, as a chip", async () => {
    await mount("/account?view=applications");
    await settle();
    expect(chips("app-1")).toContain("Not checked yet");
    expect(row("app-1").querySelectorAll("[data-lifecycle-unchecked]")).toHaveLength(1);
  });
});

describe("X15: the matching résumé can be read, and Reset cannot wipe a pasted one in a tap", () => {
  it("View or edit opens the pasted text in the box", async () => {
    world.db.user_profiles = [{ user_id: "u1", matching_resume_text: PASTED, matching_scan_id: null }];
    await mount("/account?view=resume");
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "View or edit" })); });
    expect((screen.getByRole("textbox", { name: /Paste your résumé text here/ }) as HTMLTextAreaElement).value).toBe(PASTED);
  });
  it("Reset asks first, then its toast's Undo puts the pasted résumé back", async () => {
    world.db.user_profiles = [{ user_id: "u1", matching_resume_text: PASTED, matching_scan_id: null }];
    await mount("/account?view=resume");
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Reset to latest scan" })); });
    expect(world.upserts, "one tap deleted the pasted résumé").toHaveLength(0);
    expect(screen.getByTestId("matching-reset-ask").textContent).toContain("Stop matching against your pasted résumé?");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Use my latest scan" })); });
    await settle();
    expect(world.upserts).toHaveLength(1);
    expect(world.upserts[0].matching_resume_text).toBeNull();
    const t = world.toastOpts.find((x) => x.msg === "Back to your latest scan.");
    expect(t?.opts?.action?.label).toBe("Undo");
    await act(async () => { t!.opts!.action!.onClick(); });
    await settle();
    expect(world.upserts[1].matching_resume_text).toBe(PASTED.slice(0, 50000));
  });
  it("Keep leaves it alone, and with no scan to go back to there is no Reset at all", async () => {
    world.db.user_profiles = [{ user_id: "u1", matching_resume_text: PASTED, matching_scan_id: null }];
    world.db.user_scans = [{ ...SCAN, resume_text: null }];
    await mount("/account?view=resume");
    await settle();
    expect(screen.queryByRole("button", { name: "Reset to latest scan" })).toBeNull();
    expect(screen.getByRole("button", { name: "View or edit" })).toBeTruthy();
  });
});

describe("r7 #14: Yes about a job removed while away", () => {
  it("says it was removed and offers Add it as applied, instead of re-adding it unasked", async () => {
    const first = await mount("/account");
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("link", { name: "Apply now" })); });
    await leave();
    first.unmount();
    world.db.user_applications = [];
    vis = "visible";
    await mount("/account");
    await settle();
    expect(prompt()).not.toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Yes, I applied" })); });
    await settle();
    expect(world.inserts, "the removed job was put back unasked").toBe(0);
    const said = world.plain.find((p) => p.msg.startsWith("You removed Acme from your tracker"));
    expect(said?.opts?.action?.label).toBe("Add it as applied");
    await act(async () => { said!.opts!.action!.onClick(); });
    await settle();
    expect(world.inserted).toMatchObject({ company: "Acme", job_id: "greenhouse:acme:1", status: "applied" });
  });
});

describe("r7 #17: markTrackedJobApplied reads back what changed", () => {
  it.each([
    ["applied", [{ user_id: "u1", id: "r1", job_id: "j1", status: "saved" }], false],
    ["already", [{ user_id: "u1", id: "r1", job_id: "j1", status: "interviewing" }], false],
    ["gone", [], false],
    ["failed", [{ user_id: "u1", id: "r1", job_id: "j1", status: "saved" }], true],
  ])("%s", async (want, rows, refusedSilently) => {
    world.db = { user_applications: rows as Row[] };
    if (refusedSilently) world.noRow = ["user_applications"];
    expect(await markTrackedJobApplied("u1", { jobId: "j1" }, "2026-12-25")).toBe(want);
  });
});
