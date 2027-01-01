/**
 * THE ACCOUNT PAGE HANDS ITS TOOLS THE RIGHT RÉSUMÉ, THE BOARD ID AND A PLACE
 * TO PASTE THE POSTING (acct round 1). Each case failed before its fix:
 *  T6   the co-pilot tailored the newest scan, not the chosen matching résumé;
 *  T13  the row's fit check sent no board posting id (no minimum years);
 *  T3   a row at Interviewing with no posting could never get its prep sheet;
 *  T1   the row kit got no row id, saved kit, title or company.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET } from "../../helpers/mount-budget";

type Row = Record<string, unknown>;
type Op = "select" | "update" | "insert" | "upsert" | "delete";

const world = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  reads: [] as Array<{ table: string }>,
  fail: [] as Array<{ table: string; op: string; code?: string }>,
  toasts: { error: [] as string[], success: [] as string[] },
  plain: [] as Array<{ m: string; o?: { action?: { label: string; onClick: () => void }; duration?: number } }>,
  deleted: [] as string[],
  fitBodies: [] as unknown[],
  posting: null as string | null,
  inserts: 0,
  inserted: null as Row | null,
  fit: null as null | Promise<unknown>,
  noRow: [] as string[],
  pinFails: false,
  accountDown: false,
  updated: [] as Array<{ table: string; patch: Row; hit: number }>,
}));

vi.mock("sonner", () => ({
  toast: Object.assign((m: string, o?: never) => { world.plain.push({ m, o }); }, {
    error: (m: string) => { world.toasts.error.push(m); },
    success: (m: string) => { world.toasts.success.push(m); },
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
      if (op === "delete") {
        const hit = rows();
        world.deleted.push(...hit.map((r) => String(r.id)));
        world.db[table] = (world.db[table] ?? []).filter((r) => !hit.includes(r));
        return { data: hit.map((r) => ({ id: r.id })), error: null };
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
      insert: (r) => { op = "insert"; world.inserts++; world.inserted = r as Row; written = { id: "app-new", status: "applied", applied_at: "2026-12-19", ...(r as Row) }; (world.db[table] ??= []).push(written); return chain; },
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
        invoke: async (fn: string, o?: { body?: unknown }) => (fn === "application-fit" && world.fitBodies.push(o?.body), fn === "get-account-data"
        ? world.accountDown ? { data: null, error: { message: "down" } } : { data: { credits: 0, purchases: [], passes: [], orders: [], mailboxProven: true }, error: null }
          : fn === "application-fit" && world.fit ? world.fit
          : fn === "application-fit" ? { data: { success: true, data: { pct: 37, missing: ["tableau"] } }, error: null }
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
  readJobLink: async () => ({ company: "Acme", role: "Analyst", jobId: null, location: null, posting: world.posting }),
}));
vi.mock("@/hooks/use-pro-subscription", () => ({ useProSubscription: () => ({ pro: { active: false } }) }));
vi.mock("@/pages/Jobs", async () => ({
  FILL_RATE_MIN_TRACKING_DAYS: (await import("@/lib/hiring-record-gate")).FILL_RATE_MIN_TRACKING_DAYS,
  gatedVerdict: () => "unknown", growthVerdict: () => "unknown", activelyHiringVerdict: () => "unknown",
}));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/ProSubscriptionCard", () => ({ ProSubscriptionCard: () => null }));
const seen = vi.hoisted(() => ({ resumeFor: null as null | ((a: Record<string, unknown>) => string | null), kits: [] as Array<Record<string, unknown>> }));
vi.mock("@/components/account/ApplyCopilotPanel", () => ({ ApplyCopilotPanel: (p: { resumeFor: (a: Record<string, unknown>) => string | null }) => { seen.resumeFor = p.resumeFor; return null; } }));
vi.mock("@/components/account/ApplyKitPanel", () => ({ ApplyKitPanel: (p: Record<string, unknown>) => { seen.kits.push(p); return null; } }));
vi.mock("@/components/account/MorningQueuePanel", () => ({ MorningQueuePanel: () => null }));
vi.mock("@/components/account/WithdrawalPanel", () => ({ WithdrawalPanel: () => null }));
vi.mock("@/components/account/ClosedReplacementsPanel", () => ({ ClosedReplacementsPanel: () => null }));
vi.mock("@/components/account/LocalHistoryOffer", () => ({ LocalHistoryOffer: () => null }));
vi.mock("@/components/account/JobsForYouCard", () => ({ JobsForYouCard: ({ resumeText }: { resumeText: string | null }) => <section id="jobs-for-you">{resumeText}</section> }));

import Account from "../../../pages/Account";

vi.setConfig(MOUNT_TEST_BUDGET);

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
const app = (n: number, over: Row = {}): Row => ({
  id: `app-${n}`, company: `Employer ${n}`, role: `Role ${n}`, status: "applied", scan_id: null, scan_score: null,
  created_at: new Date(Date.now() - n * 60_000).toISOString(), applied_at: ymd(new Date()), status_changed_at: new Date().toISOString(),
  job_id: null, posting_closed_at: null, user_id: "u1", ...over,
});
const CV = "Data analyst with SQL and Python. ".repeat(10);
const SCAN_NEW = { id: "s-new", ats_score: 80, label: "Newest", industry: "tech", created_at: "2026-12-20T00:00:00Z", resume_text: null };
const SCAN_OLD = { id: "s-old", ats_score: 60, label: "Pinned CV", industry: "tech", created_at: "2026-11-01T00:00:00Z", resume_text: CV };
const POSTING = "We need SQL, Python, Tableau and stakeholder reporting. ".repeat(4);
const settle = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const mount = async (path: string) => { render(<MemoryRouter initialEntries={[path]}><Account /></MemoryRouter>); await settle(); };
const box = () => screen.getByRole("textbox", { name: "Job link or company" });
const addTyped = async (company: string) => {
  fireEvent.change(box(), { target: { value: company } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  await settle();
};
const strip = () => document.getElementById("pipeline")!.parentElement!.textContent ?? "";

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => { f(0); return 1; });
  Element.prototype.scrollIntoView = () => undefined;
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
  world.db = { user_scans: [SCAN_NEW, SCAN_OLD], user_profiles: [], user_applications: [] };
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] }; world.inserts = 0; world.inserted = null; world.fit = null; world.noRow = []; world.pinFails = false; world.accountDown = false; world.updated = [];
  world.plain = []; world.deleted = []; world.fitBodies = []; world.posting = null;
  localStorage.clear(); sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });


describe("the tools get what the page knows", () => {
  it("the co-pilot tailors the matching résumé, not the newest scan", async () => {
    world.db.user_scans = [{ ...SCAN_NEW, resume_text: "NEWEST SCAN TEXT ".repeat(10) }, SCAN_OLD];
    world.db.user_profiles = [{ user_id: "u1", matching_scan_id: null, matching_resume_text: CV }];
    world.db.user_applications = [app(1, { status: "saved", scan_id: "s-new", job_posting: POSTING })];
    await mount("/account?view=applications");
    expect(seen.resumeFor!({ id: "app-1", scan_id: "s-new" })).toBe(CV);
  });

  it("the row's fit check names the board posting", async () => {
    world.db.user_profiles = [{ user_id: "u1", matching_scan_id: null, matching_resume_text: CV }];
    world.db.user_applications = [app(1, { job_posting: POSTING, job_id: "greenhouse:acme:1" })];
    await mount("/account?view=applications");
    fireEvent.click(screen.getByRole("button", { name: "check fit" }));
    const before = world.fitBodies.length;
    fireEvent.click(screen.getByRole("button", { name: "Check fit" }));
    await settle();
    expect(world.fitBodies.slice(before)).toEqual([{ jobPosting: POSTING, resumeText: CV, jobId: "greenhouse:acme:1" }]);
    // The gap report's own re-measures name it too.
    for (const b of world.fitBodies) expect(b).toMatchObject({ jobId: "greenhouse:acme:1" });
  });

  it("the row kit gets the row, its saved kit, title and company, and a place to paste", async () => {
    const kit = { tailoredResume: {} };
    world.db.user_profiles = [{ user_id: "u1", matching_scan_id: null, matching_resume_text: CV }];
    world.db.user_applications = [app(1, { kit })];
    await mount("/account?view=applications");
    const p = seen.kits.at(-1)!;
    expect(p).toMatchObject({ appId: "app-1", savedKit: kit, jobTitle: "Role 1", jobCompany: "Employer 1" });
    expect(typeof p.onPosting).toBe("function");
  });

  it("an interview with no posting takes a pasted one and builds the prep sheet", async () => {
    world.db.user_profiles = [{ user_id: "u1", matching_scan_id: null, matching_resume_text: CV }];
    world.db.user_applications = [app(1, { status: "interviewing" })];
    await mount("/account?view=applications");
    fireEvent.click(screen.getAllByRole("button", { name: "Prepare for this interview" })[0]);
    fireEvent.change(screen.getByRole("textbox", { name: "Paste the job posting" }), { target: { value: POSTING } });
    fireEvent.click(screen.getByRole("button", { name: "Save the posting" }));
    await settle();
    expect(world.updated.find((u) => "job_posting" in u.patch)?.patch).toEqual({ job_posting: POSTING.trim() });
    expect(document.querySelector('[data-prep="no-posting"]')).toBeNull();
    expect(world.fitBodies).toContainEqual({ jobPosting: POSTING.trim(), resumeText: CV });
  });
});
