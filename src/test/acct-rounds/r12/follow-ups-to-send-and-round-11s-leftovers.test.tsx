/**
 * ACCT ROUND 12: FOLLOW-UPS TO SEND, AND ROUND 11'S LEFTOVERS.
 *
 * THE NEW TOOL. Today lists every application gone quiet a week or more that
 * Do next has no room for, each with its follow-up draft one tap from the
 * clipboard and "Mark followed up" beside it; the draft greets the recruiter
 * by name when the row's notes name them in a labelled line.
 * A1. The "moved to Interviewing" ask takes the time of day and saves on Save.
 * A2. The stage chips and "Closed (N)" count every row, not the loaded page.
 * A3. A saved-search count the board did not answer says "couldn't check".
 * A4. A ready saved row with no link offers "I applied: mark it"; Do next names
 *     the one saved row that is ready to apply.
 * C.  Companies you follow retries a failed first read once by itself.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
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
  boardTotal: null as number | null,
  searchReadsFail: 0,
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
      if (table === "user_job_searches" && op === "select" && world.searchReadsFail > 0) { world.searchReadsFail--; return { data: null, error: { code: "57014", message: "timeout" }, count: null }; }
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
          : fn === "job-board" && world.boardTotal !== null ? { data: { jobs: [], total: world.boardTotal }, error: null }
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
import { recruiterFromNotes, namedFollowUpDraft, followUpQueue } from "@/lib/follow-up-queue";
import { interviewValue, interviewLabel } from "@/lib/interview-time";
import { FOLLOW_RETRY_MS } from "@/components/account/CompaniesYouFollow";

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
  world.noRow = []; world.pro = false; world.pinFails = false; world.accountDown = false; world.posting = null; world.fit = null; world.lifecycle = null; world.boardTotal = null; world.searchReadsFail = 0;
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  auth.user = { ...auth.user, id: "u1", email: "u@example.com" };
  localStorage.clear(); sessionStorage.clear();
  resetSavedSearchesRead(); resetFollows(); resetHiddenSavedSearches();
});
afterEach(async () => { cleanup(); vi.unstubAllGlobals(); if (i18n.language !== "en") await i18n.changeLanguage("en"); });

vi.setConfig({ testTimeout: 30_000 });

const DAY = 86_400_000;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const ago = (n: number) => new Date(Date.now() - n * DAY).toISOString();
const SCANS = [
  { id: "s1", ats_score: 70, projected_score: 82, label: "Analyst CV", industry: "tech", verdict: "ok", red_flag_count: 1, fix_plan: [], created_at: ago(3), resume_text: "Data analyst with SQL and Python. ".repeat(10) },
];
const settle = async (n = 25) => { await act(async () => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const mount = (path: string) => render(<MemoryRouter initialEntries={[path]}><Account /></MemoryRouter>);
const row = (over: Record<string, unknown> = {}) => ({
  id: "sv1", user_id: "u1", company: "Acme", role: "Analyst", status: "saved", scan_id: null, scan_score: null, fit_pct: null,
  created_at: ago(2), status_changed_at: ago(2), applied_at: ymd(new Date(Date.now() - 2 * DAY)), job_id: "greenhouse:acme:1",
  apply_url: "https://acme.example/jobs/1", posting_closed_at: null, interview_at: null, notes: null, job_posting: null, location: null, followed_up_at: null, kit: null, ...over,
});
const POSTING = "Requirements: SQL, Python, Tableau and stakeholder reporting for a growing analytics team. ".repeat(2);
const rowEl = (id: string) => document.getElementById(`app-row-${id}`)!;
const quiet = (id: string, days: number, over: Record<string, unknown> = {}) => row({
  id, company: `Co ${id}`, role: `Role ${id}`, status: "applied", created_at: ago(days + 1), status_changed_at: ago(days),
  applied_at: ymd(new Date(Date.now() - days * DAY)), job_id: `greenhouse:co${id}:1`, ...over,
});

// ─── A1: the "moved to Interviewing" ask takes the time too ────────────────────
describe("the interview ask has a time box and a Save", () => {
  it("a day alone does not save; Save sends the day and the time as the local instant, and the toast says the time", async () => {
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [row({ status: "applied" })], user_job_searches: [] };
    mount("/account?view=applications");
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Move Analyst at Acme to Interviewing" })); });
    await settle();
    const ask = screen.getByTestId("interview-ask");
    const day = ymd(new Date(Date.now() + 4 * DAY));
    await act(async () => { fireEvent.change(within(ask).getByLabelText("When is the interview with Acme?"), { target: { value: day } }); });
    expect(world.updated.some((u) => "interview_at" in u.patch), "no write on the date's change").toBe(false);
    const time = within(ask).getByLabelText("Time (optional)") as HTMLInputElement;
    expect(time.type).toBe("time");
    expect(time.className).toMatch(/\bmin-h-11\b/);
    await act(async () => { fireEvent.change(time, { target: { value: "09:45" } }); });
    await act(async () => { fireEvent.click(within(ask).getByRole("button", { name: "Save" })); });
    await settle();
    const v = interviewValue(day, "09:45")!;
    expect(world.updated.filter((u) => "interview_at" in u.patch).at(-1)!.patch.interview_at).toBe(v);
    expect(world.toasts.success.at(-1)).toBe(`Added: interview with Acme on ${interviewLabel(v, "en")}. It is on Today's Do next.`);
    expect(world.toasts.success.at(-1)).toMatch(/\b0?9:45\b/);
    expect(screen.queryByTestId("interview-ask")).toBeNull();
    expect((screen.getByLabelText("Time of the interview for Analyst at Acme") as HTMLInputElement).value).toBe("09:45");
  });
  it("Save with no day writes nothing and keeps the ask open", async () => {
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [row({ status: "applied" })], user_job_searches: [] };
    mount("/account?view=applications");
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Move Analyst at Acme to Interviewing" })); });
    await settle();
    await act(async () => { fireEvent.submit(screen.getByTestId("interview-ask")); });
    await settle(3);
    expect(world.updated.some((u) => "interview_at" in u.patch)).toBe(false);
    expect(screen.getByTestId("interview-ask")).toBeTruthy();
  });
});

// ─── A2: stage chips and Closed (N) count every row ───────────────────────────
describe("the stage counts read every row, not the loaded page", () => {
  it("150 rows: the 50 older rejected ones are counted on the chip and in Closed, which says where they are", async () => {
    const newest = Array.from({ length: 100 }, (_, i) => quiet(`n${i}`, 1, { created_at: ago(1 + i / 1000) }));
    const older = Array.from({ length: 50 }, (_, i) => quiet(`o${i}`, 40, { status: "rejected", created_at: ago(60 + i) }));
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [...newest, ...older], user_job_searches: [] };
    mount("/account?view=applications");
    await settle(40);
    expect(screen.getByRole("button", { name: /^All 150$/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Applied 100$/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Rejected 50$/ }), "a stage with only older rows still has its chip and its count").toBeTruthy();
    const closed = document.querySelector("[data-closed-rows]")!;
    expect(closed.querySelector("summary")!.textContent).toBe("Closed (50)");
    expect(closed.querySelector("[data-closed-more]")!.textContent).toBe("50 more are among your older applications: Load older applications shows them.");
  }, 120_000);
  it("with every row loaded the counts are the page's, and a moved row moves its count", async () => {
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [quiet("a", 2), quiet("b", 2, { status: "rejected" })], user_job_searches: [] };
    mount("/account?view=applications");
    await settle();
    expect(document.querySelector("[data-closed-rows] summary")!.textContent).toBe("Closed (1)");
    expect(document.querySelector("[data-closed-more]")).toBeNull();
    await act(async () => { fireEvent.change(screen.getByRole("combobox", { name: "Status for Role a at Co a" }), { target: { value: "rejected" } }); });
    await settle();
    expect(document.querySelector("[data-closed-rows] summary")!.textContent).toBe("Closed (2)");
  });
});

// ─── A3: a count the board did not answer ─────────────────────────────────────
const SEARCHES = [{ id: "q1", name: "Data analyst", params: { q: "Data analyst" }, last_seen_at: ago(2), digest_opt_in: false, fit_threshold: 0, digest_cadence: "weekly", created_at: ago(9) }];
describe("a saved search the board could not count says so", () => {
  it("Today's line and the Saved searches row say they couldn't check, never nothing new", async () => {
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [], user_job_searches: SEARCHES };
    mount("/account");
    await settle(40);
    expect(document.querySelector("[data-search-quiet]")).toBeTruthy();
    expect(document.querySelector("[data-search-unchecked]")!.textContent).toBe("We couldn't check for new jobs just now. We'll check again on your next visit.");
    cleanup();
    mount("/account?view=settings");
    await settle(40);
    const r = document.querySelector('[data-notif-search="q1"]')!;
    expect(r.querySelector("[data-new-unchecked]")!.textContent).toBe("couldn't check for new jobs");
    expect(r.textContent).not.toMatch(/\b0 new\b/);
  });
  it("a count the board answered with 0 is quiet, with no 'couldn't check'", async () => {
    world.boardTotal = 0;
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [], user_job_searches: SEARCHES };
    mount("/account");
    await settle(40);
    expect(document.querySelector("[data-search-quiet]")).toBeTruthy();
    expect(document.querySelector("[data-search-unchecked]")).toBeNull();
  });
});

// ─── A4: Ready to apply, next ──────────────────────────────────────────────────
describe("a ready saved row moves in one tap", () => {
  const readyRow = (over: Record<string, unknown> = {}) => row({ job_posting: POSTING, fit_pct: 61, ...over });
  it("with no posting link, the Ready line offers 'I applied: mark it', which moves the row to Applied", async () => {
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [readyRow({ apply_url: null })], user_job_searches: [] };
    mount("/account?view=applications");
    await settle();
    const ready = rowEl("sv1").querySelector<HTMLElement>("[data-apply-ready]")!;
    expect(ready.getAttribute("data-apply-ready")).toBe("ready");
    const b = within(ready).getByRole("button", { name: "I applied: mark it" });
    expect(b.getAttribute("data-track")).toBe("account-ready-mark-applied");
    await act(async () => { fireEvent.click(b); });
    await settle();
    expect(world.updated.some((u) => u.table === "user_applications" && u.patch.status === "applied")).toBe(true);
  });
  it("Do next names the ready row (the best fit), with Apply now or the mark, and leaves out a row not ready", async () => {
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [
      readyRow({ id: "r1", company: "Lowfit", fit_pct: 30 }),
      readyRow({ id: "r2", company: "Bestfit", fit_pct: 80 }),
      row({ id: "r3", company: "Notready" }),
    ], user_job_searches: [] };
    mount("/account");
    await settle();
    const item = document.querySelector('[data-do-ready]')!;
    expect(item.getAttribute("data-do-ready")).toBe("r2");
    expect(item.closest("li")!.textContent).toContain("Ready to apply: Analyst at Bestfit. The posting, your résumé and the fit are done.");
    expect((item as HTMLAnchorElement).getAttribute("href")).toBe("https://acme.example/jobs/1");
    expect(document.querySelectorAll("[data-do-ready]").length).toBe(1);
    cleanup();
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [readyRow({ apply_url: null })], user_job_searches: [] };
    mount("/account");
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "I applied: mark it" })); });
    await settle();
    expect(world.updated.some((u) => u.patch.status === "applied")).toBe(true);
  });
  it("Pro: a row without its kit is not ready yet, so Do next does not call it ready", async () => {
    world.pro = true;
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [readyRow()], user_job_searches: [] };
    mount("/account");
    await settle();
    expect(document.querySelector("[data-do-ready]")).toBeNull();
  });
});

// ─── B: follow-ups to send ─────────────────────────────────────────────────────
describe("recruiterFromNotes", () => {
  it("reads a labelled contact line and nothing else", () => {
    const yes: Array<[string, string]> = [
      ["Recruiter: Jane Doe", "Jane Doe"],
      ["recruiter - Sam O'Neil, said 2 weeks", "Sam O'Neil"],
      ["Applied via site.\nHiring manager: Priya Patel (team lead)", "Priya Patel"],
      ["Kontakt: Anna-Lena Schmidt", "Anna-Lena Schmidt"],
      ["Spoke with Tom on Monday", "Tom"],
      ["Recruiter is Maria José García López", "Maria José García"],
      ["Notes. Recruiter: Ana", "Ana"],
      ["Recrutadora: Joana", "Joana"],
      ["Recruteuse : Élodie Martin", "Élodie Martin"],
    ];
    for (const [n, want] of yes) expect(recruiterFromNotes(n), n).toBe(want);
    const no = ["", null, "Recruiter: tbd", "Recruiter: unknown", "recruiter jane", "I contacted Jane", "Contact: HR", "Great call with the recruiter", "Recruiter:", "Spoke with the team"];
    for (const n of no) expect(recruiterFromNotes(n as string | null), String(n)).toBeNull();
  });
  it("greets the contact in every language's draft, and keeps the team greeting without one", async () => {
    for (const lng of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      await loadLocale(lng); await i18n.changeLanguage(lng);
      const tr = (k: string, d: string, o?: Record<string, unknown>) => i18n.t(k, { defaultValue: d, ...o }) as string;
      const plain = namedFollowUpDraft(tr, { company: "Acme", role: "Analyst", notes: null }, "");
      const named = namedFollowUpDraft(tr, { company: "Acme", role: "Analyst", notes: "Recruiter: Jane Doe" }, "");
      expect(plain.name, lng).toBeNull();
      expect(named.name, lng).toBe("Jane Doe");
      const p = plain.draft.split("\n\n"), q = named.draft.split("\n\n");
      expect(q.length, lng).toBe(p.length);
      expect(q[1], lng).toContain("Jane Doe");
      expect(q[1], lng).not.toContain("Acme");
      expect([q[0], ...q.slice(2)], `${lng}: only the greeting changes`).toEqual([p[0], ...p.slice(2)]);
    }
    await i18n.changeLanguage("en");
  });
  it("the queue is every quiet application but the ones Do next shows, the 7–21 day window first", () => {
    const now = Date.now();
    const rows = [quiet("a", 40), quiet("b", 9), quiet("c", 15), quiet("d", 3), row({ id: "s", status: "saved", status_changed_at: ago(30), applied_at: null })];
    expect(followUpQueue(rows as never, new Set(), now).map((r) => r.id)).toEqual(["c", "b", "a"]);
    expect(followUpQueue(rows as never, new Set(["c"]), now).map((r) => r.id)).toEqual(["b", "a"]);
  });
});

describe("the follow-up queue on Today", () => {
  it("lists the follow-ups Do next has no room for, with the named draft, Copy and Mark followed up", async () => {
    const rows = [quiet("a", 8), quiet("b", 9), quiet("c", 10), quiet("d", 11, { notes: "Recruiter: Jane Doe" }), quiet("e", 12)];
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: rows, user_job_searches: [] };
    let copied = "";
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (s: string) => { copied = s; } } });
    mount("/account");
    await settle();
    const q = screen.getByTestId("follow-up-queue");
    // Do next shows three (the window, nearest its end first: e, d, c); the queue the other two.
    const ids = [...q.querySelectorAll("[data-fuq-row]")].map((e) => e.getAttribute("data-fuq-row"));
    expect(ids).toEqual(["b", "a"]);
    expect(within(q).getByRole("heading", { level: 2 }).textContent).toBe("2 follow-ups to send");
    cleanup();
    // With Do next holding none of them (an interview fills it), the named one is in the queue.
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [quiet("d", 11, { notes: "Recruiter: Jane Doe" })], user_job_searches: [] };
    mount("/account");
    await settle();
    // Do next carries d itself here, so the queue renders nothing.
    expect(screen.queryByTestId("follow-up-queue")).toBeNull();
    // The Do next copy greets Jane.
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy follow-up draft" })); });
    await settle(3);
    expect(copied.split("\n\n")[1]).toBe("Hi Jane Doe,");
  });
  it("in the queue: To: the name, the draft read and copied, and Mark followed up writes the row", async () => {
    const rows = [quiet("e", 12), quiet("f", 13), quiet("g", 14), quiet("d", 11, { notes: "Hiring manager: Jane Doe" })];
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: rows, user_job_searches: [] };
    let copied = "";
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (s: string) => { copied = s; } } });
    mount("/account");
    await settle();
    const q = screen.getByTestId("follow-up-queue");
    const d = q.querySelector<HTMLElement>('[data-fuq-row="d"]')!;
    expect(d.querySelector("[data-fuq-to]")!.textContent).toBe("To: Jane Doe (from your notes)");
    const read = within(d).getByRole("button", { name: "Read the draft: Role d at Co d" });
    await act(async () => { fireEvent.click(read); });
    expect(read.getAttribute("aria-expanded")).toBe("true");
    const box = within(d).getByRole("textbox") as HTMLTextAreaElement;
    expect(read.getAttribute("aria-controls")).toBe(box.id);
    expect(box.value.split("\n\n")[1]).toBe("Hi Jane Doe,");
    await act(async () => { fireEvent.click(within(d).getByRole("button", { name: "Copy follow-up draft: Role d at Co d" })); });
    await settle(3);
    expect(copied).toBe(box.value);
    await act(async () => { fireEvent.click(within(d).getByRole("button", { name: "Mark followed up: Role d at Co d" })); });
    await settle();
    expect(world.updated.some((u) => typeof u.patch.followed_up_at === "string")).toBe(true);
    expect(document.querySelector('[data-fuq-row="d"]'), "a followed-up row leaves the queue").toBeNull();
  });
  it("a new member and a member with nothing quiet see no queue", async () => {
    world.db = { user_scans: [], user_profiles: [], user_applications: [quiet("x", 3)], user_job_searches: [] };
    mount("/account");
    await settle();
    expect(screen.queryByTestId("follow-up-queue")).toBeNull();
  });
});

// ─── C: Companies you follow retries its first read once ──────────────────────
describe("Companies you follow asks again once before saying it couldn't load", () => {
  it("one failed first read: 'Loading', then the list, never the error", async () => {
    world.searchReadsFail = 1;
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [], user_job_searches: [{ id: "f1", name: "Acme", params: { companies: ["greenhouse:acme"] }, last_seen_at: ago(2), digest_opt_in: false, fit_threshold: 0, digest_cadence: "weekly", created_at: ago(7) }] };
    mount("/account?view=applications");
    await settle();
    const card = () => screen.getByTestId("companies-you-follow");
    expect(card().textContent).not.toContain("We couldn't load the companies you follow");
    expect(card().textContent, "still loading while it asks again").toContain("Loading the companies you follow…");
    await act(async () => { await new Promise((r) => setTimeout(r, FOLLOW_RETRY_MS + 50)); });
    await settle();
    expect(card().textContent).not.toContain("We couldn't load the companies you follow");
    expect(card().textContent).toContain("1 followed");
  });
  it("two failed reads: the error and its Try again", async () => {
    world.searchReadsFail = 50;
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: [], user_job_searches: [] };
    mount("/account?view=applications");
    await settle();
    await act(async () => { await new Promise((r) => setTimeout(r, FOLLOW_RETRY_MS + 50)); });
    await settle();
    const card = screen.getByTestId("companies-you-follow");
    expect(card.textContent).toContain("We couldn't load the companies you follow. Nothing is lost.");
    expect(within(card).getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
