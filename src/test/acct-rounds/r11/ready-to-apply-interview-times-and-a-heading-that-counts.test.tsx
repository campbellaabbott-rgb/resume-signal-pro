/**
 * ACCT ROUND 11: READY TO APPLY, AN INTERVIEW'S TIME OF DAY, AND THE SMALL
 * ONES ROUND 10 LEFT.
 *
 * THE NEW TOOL. A Saved row says what stands between it and an application
 * ("Before you apply: 1 of 3 done": the posting on the row, a résumé, the fit
 * checked, and for Pro the application kit made), from the row alone, with one tap
 * for the next step. When everything is done it says "Ready to apply" with the
 * posting's own link.
 * r6 #2. An interview keeps its time of day: the row's time box writes the
 * local instant, every reader reads it in the viewer's zone, and a day with no
 * time is still that day in every zone. Tested in five zones.
 * X13. The h1 counts what Do next lists ("3 things to do today"), and is
 * "Your job search" when nothing waits.
 * Found in R10. The saved-search email switch keeps one name (its state is
 * aria-pressed). Delete and Follow say their visible words first. The English
 * account says résumé where it said resume. Check fit says why it waits (100
 * characters), says when everything is covered, and points a member with no
 * résumé at the Résumé view instead of showing nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { BrowserRouter, MemoryRouter } from "react-router-dom";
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
  pro: false,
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
vi.mock("@/hooks/use-pro-subscription", () => ({ useProSubscription: () => ({ pro: { active: world.pro } }) }));
vi.mock("@/pages/Jobs", async () => ({
  FILL_RATE_MIN_TRACKING_DAYS: (await import("@/lib/hiring-record-gate")).FILL_RATE_MIN_TRACKING_DAYS,
  gatedVerdict: () => "unknown", growthVerdict: () => "unknown", activelyHiringVerdict: () => "unknown",
}));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/ProSubscriptionCard", () => ({ ProSubscriptionCard: () => null }));

import Account from "@/pages/Account";
import i18n, { loadLocale } from "@/i18n";
import { loadAuthStrings } from "@/i18n/auth/load";
import { resetSavedSearchesRead } from "@/lib/saved-searches-read";
import { resetFollows } from "@/lib/company-follows";
import { resetHiddenSavedSearches } from "@/lib/saved-search-hidden";
import { InterviewsHub } from "@/components/account/InterviewsHub";
import { applyReadySteps } from "@/lib/account-views";
import { interviewDayMs, interviewHasTime, interviewLabel, interviewLocalDay, interviewLocalTime, interviewValue } from "@/lib/interview-time";
import { buildInterviewIcs } from "@/lib/interview-calendar";
import { calendarDaysUntil, isUpcomingInterview } from "@/lib/interviewAttribution";

vi.setConfig({ testTimeout: 30_000 });

const DAY = 86_400_000;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const ago = (n: number) => new Date(Date.now() - n * DAY).toISOString();
/** A local calendar day n days ahead, stored as the tracker stores a picked day (midnight UTC of that day). */
const ahead = (n: number) => `${ymd(new Date(Date.now() + n * DAY))}T00:00:00Z`;
const STAGES = ["saved", "applied", "interviewing", "offer", "rejected", "no_response"];
const busyRows = () => Array.from({ length: 36 }, (_, i) => {
  const st = STAGES[i % 6];
  return {
    id: `app-${i}`, user_id: "u1", company: `Company${i}`, role: `Role${i}`, status: st, scan_id: null, scan_score: null, fit_pct: i % 3 ? 40 + i : null,
    created_at: ago(i + 1), status_changed_at: ago(i % 12), applied_at: ymd(new Date(Date.now() - (i + 1) * DAY)),
    job_id: `greenhouse:co${i}:${i}`, apply_url: `https://co${i}.example/jobs/${i}`, posting_closed_at: i % 7 === 0 ? ago(1) : null,
    interview_at: st === "interviewing" ? ahead((i % 4) + 2) : null,
    notes: i % 4 === 2 || i % 2 ? `Recruiter: Person${i}. Next step: call back.` : null,
    job_posting: st === "interviewing" ? "Requirements\n- 3+ years SQL\n- Python\nNice to have\n- Tableau" : null,
    location: "Leeds", followed_up_at: null,
  };
});
const SCANS = [
  { id: "s1", ats_score: 70, projected_score: 82, label: "Analyst CV", industry: "tech", verdict: "ok", red_flag_count: 1, fix_plan: [{ step: "Add numbers", done: false }], created_at: ago(3), resume_text: "Data analyst with SQL and Python. ".repeat(10) },
  { id: "s2", ats_score: 55, projected_score: null, label: null, industry: null, verdict: null, red_flag_count: 0, fix_plan: null, created_at: ago(30), resume_text: null },
];
const SEARCHES = [
  { id: "q1", name: "Data analyst", params: { q: "Data analyst" }, last_seen_at: ago(2), digest_opt_in: true, fit_threshold: 0, digest_cadence: "daily", created_at: ago(9) },
  { id: "q2", name: "Remote BI", params: { q: "BI", remote: true }, last_seen_at: ago(2), digest_opt_in: false, fit_threshold: 0, digest_cadence: "weekly", created_at: ago(8) },
  { id: "f1", name: "Acme", params: { companies: ["greenhouse:acme"] }, last_seen_at: ago(2), digest_opt_in: true, fit_threshold: 0, digest_cadence: "daily", created_at: ago(7) },
];
const settle = async (n = 25) => { await act(async () => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const mount = (path: string) => render(<MemoryRouter initialEntries={[path]}><Account /></MemoryRouter>);

let vis: DocumentVisibilityState = "visible";
beforeEach(() => {
  Element.prototype.scrollIntoView = function () {};
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => vis });
  vis = "visible";
  // Nothing leaves the test: every board read answers empty.
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ jobs: [], total: 0 }), { status: 200, headers: { "content-type": "application/json" } }));
  world.db = { user_scans: [], user_profiles: [], user_applications: [], user_job_searches: [] };
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] }; world.updated = []; world.toastOpts = []; world.plain = []; world.upserts = [];
  world.noRow = []; world.pro = false; world.pinFails = false; world.accountDown = false; world.posting = null; world.fit = null; world.lifecycle = null;
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  auth.user = { ...auth.user, id: "u1", email: "u@example.com" };
  localStorage.clear(); sessionStorage.clear();
  resetSavedSearchesRead(); resetFollows(); resetHiddenSavedSearches();
});
afterEach(async () => { cleanup(); vi.unstubAllGlobals(); if (i18n.language !== "en") await i18n.changeLanguage("en"); });

// ─── r6 #2: the time of day, in five zones ────────────────────────────────────
const ZONES = ["UTC", "America/Los_Angeles", "Europe/London", "Asia/Kolkata", "Pacific/Kiritimati"];
describe("an interview's day and time read the same in every zone", () => {
  const before = process.env.TZ;
  afterEach(() => { process.env.TZ = before; });
  for (const tz of ZONES) {
    it(`in ${tz}`, () => {
      process.env.TZ = tz;
      // A day alone, as written before round 11 and read back from timestamptz.
      for (const v of ["2026-12-30", "2026-12-30T00:00:00+00:00", "2026-12-30T00:00:00.000Z"]) {
        expect(interviewHasTime(v), v).toBe(false);
        expect(interviewLocalDay(v), v).toBe("2026-12-30");
        expect(interviewLocalTime(v), v).toBe("");
        expect(interviewLabel(v, "en"), v).toBe("30 Dec 2026");
      }
      // A day and a time: the local instant, back as the same day and time here.
      for (const time of ["10:30", "00:00", "23:59", "01:00"]) {
        const v = interviewValue("2026-12-30", time)!;
        expect(v).toMatch(/Z$/);
        expect(interviewHasTime(v), `${time} keeps its time`).toBe(true);
        expect(interviewLocalDay(v)).toBe("2026-12-30");
        expect(interviewLocalTime(v)).toBe(time);
      }
      expect(interviewValue("2026-12-30", "")).toBe("2026-12-30");
      expect(interviewValue("", "10:30")).toBeNull();
      // Whole days to it from 9 pm the evening before, local: tomorrow, in every zone.
      const evening = new Date(2026, 11, 29, 21, 0, 0).getTime();
      expect(calendarDaysUntil("2026-12-30T00:00:00+00:00", evening)).toBe(1);
      expect(calendarDaysUntil(interviewValue("2026-12-30", "08:00")!, evening)).toBe(1);
      expect(isUpcomingInterview(interviewValue("2026-12-29", "08:00")!, evening), "this morning's interview is today's").toBe(true);
      expect(interviewDayMs(interviewValue("2026-12-30", "23:59")!)).toBe(new Date(2026, 11, 30).getTime());
    });
  }
  it("the calendar file holds the hour in UTC, to the minute, and a day stays all-day", () => {
    process.env.TZ = "America/Los_Angeles";
    const ics = buildInterviewIcs({ id: "r1", company: "Acme", role: "Analyst", interview_at: interviewValue("2026-12-30", "10:30")! }, "Interview: Acme")!;
    expect(ics).toContain("DTSTART:20261230T183000Z");
    expect(ics).toContain("DTEND:20261230T193000Z");
    process.env.TZ = "Europe/London";
    const mid = buildInterviewIcs({ id: "r1", company: "Acme", interview_at: interviewValue("2026-12-30", "00:00")! }, "x")!;
    expect(mid, "the second that keeps a midnight time is not in the file").toContain("DTSTART:20261230T000000Z");
    const day = buildInterviewIcs({ id: "r1", company: "Acme", interview_at: "2026-12-30T00:00:00+00:00" }, "x")!;
    expect(day).toContain("DTSTART;VALUE=DATE:20261230");
  });
  it("the Upcoming interviews card prints the time when one is kept", () => {
    const tomorrow = new Date(Date.now() + DAY);
    const v = interviewValue(ymd(tomorrow), "14:05")!;
    render(<MemoryRouter><InterviewsHub applications={[{ id: "i1", company: "Acme", role: "Analyst", status: "interviewing", interview_at: v } as never]} /></MemoryRouter>);
    expect(document.querySelector('[data-interview-row="i1"]')!.textContent).toContain("14:05");
  });
});

// ─── the new tool: ready to apply ───────────────────────────────────────────────
describe("applyReadySteps", () => {
  const P = "Requirements: SQL, Python, Tableau, stakeholder reporting. ".repeat(3);
  it("is only for Saved rows, counts from the row alone, and names the next step", () => {
    expect(applyReadySteps({ status: "applied" }, { hasResume: true, kitOffered: false })).toBeNull();
    const a = applyReadySteps({ status: "saved" }, { hasResume: false, kitOffered: false })!;
    expect([a.done, a.total, a.next]).toEqual([0, 3, "posting"]);
    expect(applyReadySteps({ status: "saved", job_posting: "too short" }, { hasResume: true, kitOffered: false })!.next).toBe("posting");
    expect(applyReadySteps({ status: "saved", job_posting: P }, { hasResume: true, kitOffered: false })!.next).toBe("fit");
    const pro = applyReadySteps({ status: "saved", job_posting: P, fit_pct: 30 }, { hasResume: true, kitOffered: true })!;
    expect([pro.done, pro.total, pro.next]).toEqual([3, 4, "kit"]);
    expect(applyReadySteps({ status: "saved", job_posting: P, fit_pct: 0 }, { hasResume: true, kitOffered: false })!.next, "a fit of 0 is a checked fit").toBeNull();
  });
});

const saved = (over: Record<string, unknown> = {}) => ({
  id: "sv1", user_id: "u1", company: "Acme", role: "Analyst", status: "saved", scan_id: null, scan_score: null, fit_pct: null,
  created_at: ago(2), status_changed_at: ago(2), applied_at: ymd(new Date(Date.now() - 2 * DAY)), job_id: "greenhouse:acme:1",
  apply_url: "https://acme.example/jobs/1", posting_closed_at: null, interview_at: null, notes: null, job_posting: null, location: null, followed_up_at: null, ...over,
});
const POSTING = "Requirements: SQL, Python, Tableau and stakeholder reporting for a growing analytics team. ".repeat(2);
const rowEl = (id: string) => document.getElementById(`app-row-${id}`)!;
const readyOf = (id: string) => rowEl(id).querySelector<HTMLElement>("[data-apply-ready]");

describe("ready to apply, on the page", () => {
  it("a saved row with no posting says 1 of 3 and opens the fit box with focus, and says why Check fit waits", async () => {
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [saved()], user_job_searches: [] };
    mount("/account?view=applications");
    await settle();
    const ready = readyOf("sv1")!;
    expect(ready.getAttribute("data-apply-ready")).toBe("posting");
    expect(ready.textContent).toContain("Before you apply: 1 of 3 done");
    await act(async () => { fireEvent.click(within(ready).getByRole("button", { name: "Paste the posting" })); await new Promise((r) => requestAnimationFrame(() => r(null))); });
    await settle(3);
    expect((rowEl("sv1").querySelector("[data-row-details]") as HTMLDetailsElement).open).toBe(true);
    const box = document.getElementById("fit-posting-sv1")!;
    expect(document.activeElement).toBe(box);
    expect(document.getElementById(box.getAttribute("aria-describedby")!)!.textContent).toBe("Paste the whole posting: at least 100 characters (0 so far).");
    await act(async () => { fireEvent.change(box, { target: { value: POSTING } }); });
    expect(box.getAttribute("aria-describedby")).toBeNull();
    expect(within(rowEl("sv1")).getByRole("button", { name: "Check fit" })).not.toBeDisabled();
  });

  it("a saved posting is checked in one tap, then the row is Ready to apply with the posting's link", async () => {
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [saved({ job_posting: POSTING })], user_job_searches: [] };
    let answer!: (v: unknown) => void;
    world.fit = new Promise((r) => { answer = r; });
    mount("/account?view=applications");
    await settle();
    await act(async () => { fireEvent.click(within(readyOf("sv1")!).getByRole("button", { name: "Check my fit" })); });
    expect(within(readyOf("sv1")!).getByRole("status").textContent).toContain("checking your fit…");
    await act(async () => { answer({ data: { success: true, data: { pct: 42, missing: [] } }, error: null }); });
    await settle();
    const ready = readyOf("sv1")!;
    expect(ready.getAttribute("data-apply-ready")).toBe("ready");
    expect(ready.textContent).toContain("Ready to apply");
    expect(within(ready).getByRole("link", { name: "Open the posting to apply" }).getAttribute("href")).toBe("https://acme.example/jobs/1");
    expect(world.updated.some((u) => u.table === "user_applications" && u.patch.fit_pct === 42)).toBe(true);
  });

  it("a fit that fails says so instead of going quiet", async () => {
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [saved({ job_posting: POSTING })], user_job_searches: [] };
    world.fit = Promise.resolve({ data: { success: false }, error: null });
    mount("/account?view=applications");
    await settle();
    await act(async () => { fireEvent.click(within(readyOf("sv1")!).getByRole("button", { name: "Check my fit" })); });
    await settle();
    expect(world.toasts.error).toContain("Fit check failed. Try again shortly.");
    expect(readyOf("sv1")!.getAttribute("data-apply-ready")).toBe("fit");
  });

  it("Pro adds the application kit step; a member with no résumé is pointed at the Résumé view", async () => {
    world.pro = true;
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [saved({ job_posting: POSTING, fit_pct: 30 })], user_job_searches: [] };
    mount("/account?view=applications");
    await settle();
    expect(readyOf("sv1")!.textContent).toContain("3 of 4 done");
    expect(within(readyOf("sv1")!).getByRole("button", { name: "Make my application kit" })).toBeTruthy();
    cleanup();
    world.pro = false;
    world.db = { user_scans: [], user_profiles: [], user_applications: [saved()], user_job_searches: [] };
    mount("/account?view=applications");
    await settle();
    expect(within(readyOf("sv1")!).queryByRole("button", { name: "Paste the posting" })).toBeTruthy();
    expect(within(rowEl("sv1")).getByRole("link", { name: "Add your résumé to check your fit for this job" }).getAttribute("href")).toBe("/account?view=resume");
  });

  it("is not on a row past Saved, nor on a posting that came down", async () => {
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [saved({ id: "ap1", status: "applied" }), saved({ id: "gone", posting_closed_at: ago(1) })], user_job_searches: [] };
    mount("/account?view=applications");
    await settle();
    expect(readyOf("ap1")).toBeNull();
    expect(readyOf("gone")).toBeNull();
  });
});

// ─── the time box on the row ───────────────────────────────────────────────────
describe("the row's interview time box", () => {
  it("writes the local instant for the picked day and time, and keeps the day when the date changes", async () => {
    const day = ymd(new Date(Date.now() + 5 * DAY));
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [saved({ id: "iv1", status: "interviewing", interview_at: `${day}T00:00:00+00:00` })], user_job_searches: [] };
    mount("/account?view=applications");
    await settle();
    const time = screen.getByLabelText("Time of the interview for Analyst at Acme") as HTMLInputElement;
    expect(time.value).toBe("");
    await act(async () => { fireEvent.change(time, { target: { value: "14:30" } }); });
    await settle(3);
    const patch = world.updated.filter((u) => "interview_at" in u.patch).at(-1)!.patch.interview_at as string;
    expect(patch).toBe(interviewValue(day, "14:30"));
    expect((screen.getByLabelText("Interview date for Analyst at Acme") as HTMLInputElement).value).toBe(day);
    expect((screen.getByLabelText("Time of the interview for Analyst at Acme") as HTMLInputElement).value).toBe("14:30");
    const later = ymd(new Date(Date.now() + 6 * DAY));
    await act(async () => { fireEvent.change(screen.getByLabelText("Interview date for Analyst at Acme"), { target: { value: later } }); });
    await settle(3);
    expect(world.updated.filter((u) => "interview_at" in u.patch).at(-1)!.patch.interview_at, "the time stays with a new day").toBe(interviewValue(later, "14:30"));
  });
});

// ─── X13 and the small ones ─────────────────────────────────────────────────────
describe("the heading, the switch's name and the visible words first", () => {
  it("the h1 is 'Your job search' with nothing to do, and counts Do next when something waits", async () => {
    mount("/account");
    await settle();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Your job search");
    cleanup();
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: busyRows(), user_job_searches: SEARCHES };
    mount("/account");
    await settle();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("3 things to do today");
    cleanup();
    mount("/account?view=settings");
    await settle();
    expect(within(screen.getByRole("heading", { level: 1 })).getByRole("link", { name: "3 things to do today" }).getAttribute("href")).toBe("/account");
  });

  it("the saved-search email switch keeps one name; its state is aria-pressed", async () => {
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [], user_job_searches: SEARCHES };
    mount("/account?view=settings");
    await settle();
    const on = await screen.findByRole("button", { name: "Daily email for Data analyst" });
    expect(on.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Weekly email for Remote BI" }).getAttribute("aria-pressed")).toBe("false");
    await act(async () => { fireEvent.click(on); });
    await settle(5);
    expect(screen.getByRole("button", { name: "Daily email for Data analyst" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("Delete and Follow say their visible words first (voice control)", async () => {
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [saved({ status: "applied" })], user_job_searches: [] };
    mount("/account?view=applications");
    await settle();
    const del = within(rowEl("sv1")).getByTestId("row-delete");
    expect(del.getAttribute("aria-label")!.startsWith(del.textContent!.trim())).toBe(true);
    const follow = rowEl("sv1").querySelector<HTMLElement>("[data-follow]");
    if (follow) expect(follow.getAttribute("aria-label")!.startsWith(follow.textContent!.trim())).toBe(true);
  });

  it("the English account says résumé, and en-GB says CV, on the strings round 10 found", async () => {
    await loadLocale("en"); await loadLocale("en-GB");
    for (const k of ["accountPage.versionSent", "accountPage.versionSentLabel", "accountPage.scanCta", "accountPage.whichResumeTitle", "accountPage.akButton", "accountPage.akBlurb", "accountView.readyResume", "accountView.fitNeedsResume"]) {
      expect(i18n.t(k, { lng: "en" }), k).toMatch(/résumé/i);
      expect(i18n.t(k, { lng: "en" }), k).not.toMatch(/\bresume\b/);
      expect(i18n.t(k, { lng: "en-GB" }), k).toMatch(/\bCV\b/);
    }
  });
});
