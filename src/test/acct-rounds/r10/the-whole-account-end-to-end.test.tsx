/**
 * ACCT ROUND 10 (THE LAST): THE WHOLE ACCOUNT, END TO END, AND FOUR SMALL
 * ONES ROUND 9 LEFT (r9 #14, #15, #17).
 *
 * THE SWEEP. The real Account page renders in every view (Today,
 * Applications, Résumé, Settings) for a brand-new member (no résumé, no rows)
 * and a busy one (rows in every stage, notes, interviews, two scans, saved
 * searches and a follow), in all nine languages. Each render must ask for no
 * key its language lacks (the English fallback is switched off for the seven
 * translated ones, so a missing key shows), show no English the English render
 * of the same page shows (fixture names aside), say CV in en-GB and Sie in
 * German, name every control, point every aria reference at something there,
 * nest no control in another, and carry no positive tabindex.
 * FOUND AND FIXED. Tagalog showed "Application tracker", "Reply rate",
 * "Response rate", "Scan credits", "On-site" and "Interview:" in English. The
 * Résumé view's score history wrapped each row in a <label>, so the compare
 * box's name was the whole row ("70 Analyst CV ✎ copy pin for matching…") and
 * an unnamed scan's name button read only "✎".
 * r9 #15. Notes typed and then the tab closed (or the phone switched app)
 * inside the 0.9 s wait were lost: pagehide and visibilitychange now save.
 * r9 #14. The notes reach the interview: a short read-only line on the
 * Upcoming interviews card and in the prep sheet, and the whole notes as the
 * copied or printed sheet's last section.
 * r9 #17. A résumé file used over a scan says the scan is replaced, with Undo;
 * over a pasted résumé it has Undo too.
 * r6 #10. An Interviewing row whose date was skipped is asked again in Do
 * next, with "Add the date" opening the row's own ask.
 * r6 #11. A Do next interview has its own "Prep sheet" link, as the
 * Upcoming interviews card does.
 * r6 #12. A row moved into Closed no longer drops keyboard focus to the page:
 * it lands on the Closed summary (or the row's status box when Closed is open).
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

import Account from "@/pages/Account";
import i18n, { loadLocale } from "@/i18n";
import { loadAuthStrings } from "@/i18n/auth/load";
import { resetSavedSearchesRead } from "@/lib/saved-searches-read";
import { resetFollows } from "@/lib/company-follows";
import { resetHiddenSavedSearches } from "@/lib/saved-search-hidden";
import { RowNotes, NOTES_DEBOUNCE_MS } from "@/components/account/RowNotes";
import { InterviewsHub } from "@/components/account/InterviewsHub";
import { notesLine } from "@/lib/account-views";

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
/** Round 12's member: one saved row ready to apply with no posting link, five applications quiet 8–12 days. */
const readyRows = () => [
  { ...busyRows()[0], id: "rd-0", company: "Company40", role: "Role40", status: "saved", fit_pct: 72, apply_url: null, posting_closed_at: null, notes: null,
    job_posting: "Requirements: SQL, Python, Tableau and stakeholder reporting for a growing analytics team. ".repeat(2), status_changed_at: ago(1), created_at: ago(1) },
  ...[8, 9, 10, 11, 12].map((d, i) => ({ ...busyRows()[1], id: `rd-${i + 1}`, company: `Company4${i + 1}`, role: `Role4${i + 1}`, status: "applied",
    status_changed_at: ago(d), created_at: ago(d + 1), applied_at: ymd(new Date(Date.now() - d * DAY)), posting_closed_at: null,
    job_id: `greenhouse:co4${i + 1}:1`, notes: i === 0 || i === 4 ? `Recruiter: Person4${i + 1}. Next step: call back.` : null })),
];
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
  world.noRow = []; world.pinFails = false; world.accountDown = false; world.posting = null; world.fit = null; world.lifecycle = null;
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  auth.user = { ...auth.user, id: "u1", email: "u@example.com" };
  localStorage.clear(); sessionStorage.clear();
  resetSavedSearchesRead(); resetFollows(); resetHiddenSavedSearches();
});
afterEach(async () => { cleanup(); vi.unstubAllGlobals(); if (i18n.language !== "en") await i18n.changeLanguage("en"); });

// ─── the sweep ────────────────────────────────────────────────────────────────
const LNGS = ["en", "en-GB", "es", "fr", "de", "pt", "nl", "hi", "tl"] as const;
const VIEWS = ["today", "applications", "resume", "settings"] as const;
/** What the fixture itself put on the page, and words that are the same in the language. */
const FIXTURE = /Company\d|Role\d|Person\d|example\.com|^Data analyst$|^Remote BI$|^Acme$|Analyst CV|^Add numbers$|Google Calendar|^JSON$|Shortlist|Stripe/;
const SAME_WORD: Partial<Record<(typeof LNGS)[number], RegExp>> = { es: /^Plan$/, de: /^Details$/, nl: /^(Details|\d+ scans)$/ };

const pageText = () => {
  const out = new Set<string>();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) { const s = (n.textContent ?? "").trim(); if (s) out.add(s); }
  document.body.querySelectorAll("[aria-label],[title],[placeholder]").forEach((e) => ["aria-label", "title", "placeholder"].forEach((a) => { const v = e.getAttribute(a)?.trim(); if (v) out.add(v); }));
  return out;
};
const nameOf = (el: HTMLElement) => el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.getAttribute("title")
  || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim()) || el.closest("label")?.textContent?.trim() || (el.textContent ?? "").trim();

const enSeen: Record<string, Set<string>> = {};
describe("the whole account: every view, a new and a busy member, nine languages", () => {
  // "ready" (round 12): a saved row ready to apply with no link, and five quiet applications, two with a
  // named recruiter, so Do next's ready line, the follow-up queue and "I applied: mark it" render in every language.
  for (const member of ["new", "busy", "ready"] as const) for (const lng of LNGS) for (const view of VIEWS) {
    it(`${member} member · ${lng} · ${view}`, async () => {
      if (member === "busy") world.db = { user_scans: SCANS, user_profiles: [{ user_id: "u1", matching_resume_text: null, matching_scan_id: null }], user_applications: busyRows(), user_job_searches: SEARCHES };
      if (member === "ready") world.db = { user_scans: SCANS, user_profiles: [], user_applications: readyRows(), user_job_searches: SEARCHES.slice(0, 1) };
      await loadLocale(lng); await loadAuthStrings(lng); await i18n.changeLanguage(lng);
      const missing: string[] = [];
      const opts = i18n.options as Record<string, unknown>;
      const fallback = opts.fallbackLng;
      // en-GB is English with its own words on top: its fallback to en is the design.
      if (lng !== "en" && lng !== "en-GB") opts.fallbackLng = false;
      opts.saveMissing = true;
      opts.missingKeyHandler = (_l: unknown, _n: unknown, key: string) => { missing.push(key); };
      try {
        mount(view === "today" ? "/account" : `/account?view=${view}`);
        await settle();
        document.querySelectorAll("details").forEach((d) => { (d as HTMLDetailsElement).open = true; });
        await settle(5);
      } finally { opts.fallbackLng = fallback; opts.saveMissing = false; opts.missingKeyHandler = undefined; }

      expect([...new Set(missing)], "keys this language does not have").toEqual([]);
      const text = pageText();
      const key = `${member}-${view}`;
      if (lng === "en") enSeen[key] = text;
      expect([...text].filter((s) => /\b(accountView|accountPage|accountTools|accountSettings|settingsCards)\.[a-zA-Z]/.test(s)), "a raw key on screen").toEqual([]);
      if (lng !== "en" && lng !== "en-GB" && enSeen[key]) {
        const same = [...text].filter((s) => enSeen[key].has(s) && /[a-z]{3,}/i.test(s) && !FIXTURE.test(s) && !SAME_WORD[lng]?.test(s));
        expect(same, "English left in the page").toEqual([]);
      }
      if (lng === "en-GB") expect([...text].filter((s) => /r[ée]sum[ée]/i.test(s.replace(/\S+@\S+/g, ""))), "en-GB says CV").toEqual([]);
      if (lng === "de") expect([...text].filter((s) => /\b(du|dein\w*|dich|dir)\b/i.test(s)), "German says Sie").toEqual([]);

      const controls = [...document.querySelectorAll<HTMLElement>("button, a[href], input:not([type=hidden]), textarea, select")].filter((e) => !e.closest("[aria-hidden=true]"));
      expect(controls.filter((e) => !nameOf(e)).map((e) => e.outerHTML.slice(0, 120)), "a control with no name").toEqual([]);
      const dangling = [...document.querySelectorAll("[aria-describedby],[aria-labelledby],[aria-controls],label[for]")].flatMap((e) =>
        ["aria-describedby", "aria-labelledby", "aria-controls", "for"].flatMap((a) => (e.getAttribute(a) ?? "").split(/\s+/).filter(Boolean).filter((id) => !document.getElementById(id))));
      expect(dangling, "an aria reference to nothing").toEqual([]);
      expect([...document.querySelectorAll("a button, button a, button button, a a, summary button, label button, label a")].map((e) => e.outerHTML.slice(0, 120)), "a control inside another").toEqual([]);
      expect([...document.querySelectorAll("[tabindex]")].filter((e) => Number(e.getAttribute("tabindex")) > 0), "a positive tabindex").toHaveLength(0);
      const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
      expect(ids.filter((x, i) => ids.indexOf(x) !== i), "an id used twice").toEqual([]);
      expect(document.querySelectorAll("h1")).toHaveLength(1);
      // Label in name (WCAG 2.5.3, round 12): a control's visible words are inside its accessible name.
      const visibleOf = (e: HTMLElement) => { const c = e.cloneNode(true) as HTMLElement; c.querySelectorAll(".sr-only,[aria-hidden=true],svg").forEach((x) => x.remove()); return (c.textContent ?? "").replace(/\s+/g, " ").trim(); };
      const fold = (x: string) => x.toLocaleLowerCase(lng).replace(/[\s\u00a0]+/g, " ").replace(/[→➜✓✎…]/g, "").trim();
      expect(controls.filter((e) => /^(BUTTON|A)$/.test(e.tagName) && e.hasAttribute("aria-label") && visibleOf(e) && !fold(e.getAttribute("aria-label")!).includes(fold(visibleOf(e))))
        .map((e) => `${visibleOf(e)} ⟶ ${e.getAttribute("aria-label")}`).filter((x, i, a) => a.indexOf(x) === i), "a control whose name leaves out its visible words").toEqual([]);
      if (member === "ready" && view === "today") {
        expect(document.querySelector("[data-do-ready]"), "Do next names the ready row").toBeTruthy();
        expect(document.querySelectorAll("[data-fuq-row]").length, "the follow-up queue lists the rest").toBe(3);
        expect(document.querySelectorAll("[data-fuq-to]").length, "with the recruiter's name").toBe(1);
      }
      if (member === "ready" && view === "applications") expect(document.querySelector('[data-apply-ready="ready"] button'), "the Ready line's mark").toBeTruthy();
      // Keyboard order: the page heading, then the four views, then the view itself.
      const nav = document.querySelector('nav[aria-label]')!;
      expect(nav.querySelectorAll("a")).toHaveLength(4);
      expect(document.querySelector("h1")!.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  }
});

// ─── r9 #15: notes typed just before the tab goes ───────────────────────────────
const notesUpdates = () => world.updated.filter((u) => u.table === "user_applications" && "notes" in u.patch);
describe("r9 #15: notes typed just before leaving are kept", () => {
  afterEach(() => { vi.useRealTimers(); });
  it.each([
    ["the tab closes (pagehide)", () => window.dispatchEvent(new Event("pagehide"))],
    ["the phone switches app (visibilitychange: hidden)", () => { vis = "hidden"; document.dispatchEvent(new Event("visibilitychange")); }],
  ])("%s inside the wait: the save goes out at once", async (_what, leave) => {
    vi.useFakeTimers();
    world.db.user_applications = [{ id: "a1", notes: null }];
    render(<RowNotes appId="a1" company="Acme" initial={null} />);
    await act(async () => { fireEvent.change(screen.getByRole("textbox"), { target: { value: "Recruiter: Dana, call Tue" } }); });
    await act(async () => { await vi.advanceTimersByTimeAsync(NOTES_DEBOUNCE_MS / 3); });
    expect(notesUpdates()).toHaveLength(0);
    await act(async () => { leave(); await vi.advanceTimersByTimeAsync(1); });
    expect(notesUpdates().map((u) => u.patch)).toEqual([{ notes: "Recruiter: Dana, call Tue" }]);
    await act(async () => { await vi.advanceTimersByTimeAsync(NOTES_DEBOUNCE_MS * 2); });
    expect(notesUpdates(), "the wait wrote it a second time").toHaveLength(1);
  });
  it("leaving with nothing typed writes nothing", async () => {
    world.db.user_applications = [{ id: "a1", notes: "x" }];
    render(<RowNotes appId="a1" company="Acme" initial="x" />);
    await act(async () => { window.dispatchEvent(new Event("pagehide")); });
    await settle(3);
    expect(notesUpdates()).toHaveLength(0);
  });
});

// ─── r9 #14: the notes reach the interview ─────────────────────────────────────
describe("r9 #14: notes on the interview card and in the prep sheet", () => {
  const LONG = `Recruiter: Priya Shah (priya@acme.example). ${"Panel of three, bring the dashboard case study. ".repeat(6)}`;
  it("notesLine folds whitespace and cuts long notes at a word", () => {
    expect(notesLine("  a\n\n b  ")).toBe("a b");
    expect(notesLine("   ")).toBeNull();
    expect(notesLine(null)).toBeNull();
    const cut = notesLine(LONG)!;
    expect(cut.length).toBeLessThanOrEqual(141);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut.startsWith("Recruiter: Priya Shah")).toBe(true);
  });
  it("the Upcoming interviews card shows a short read-only line of the notes, and nothing for a row without", () => {
    render(<MemoryRouter><InterviewsHub applications={[
      { id: "i1", company: "Acme", role: "Analyst", status: "interviewing", interview_at: ahead(3), notes: LONG } as never,
      { id: "i2", company: "Beta", role: "Engineer", status: "interviewing", interview_at: ahead(4), notes: null } as never,
    ]} /></MemoryRouter>);
    const a = document.querySelector('[data-interview-row="i1"] [data-interview-notes]');
    expect(a?.textContent).toBe(`Your notes: ${notesLine(LONG)}`);
    expect(a?.querySelector("textarea, input")).toBeNull();
    expect(document.querySelector('[data-interview-row="i2"] [data-interview-notes]')).toBeNull();
  });
  it("on the page, the prep sheet shows the notes and the copied sheet ends with them in full", async () => {
    const rows = busyRows().filter((r) => r.status === "interviewing").map((r) => ({ ...r, notes: null as string | null }));
    rows[0].notes = LONG;
    world.db = { user_scans: SCANS, user_profiles: [], user_applications: rows, user_job_searches: [] };
    const wrote: string[] = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (s: string) => { wrote.push(s); } } });
    mount("/account?view=applications");
    await settle();
    const row = document.getElementById(`app-row-${rows[0].id}`)!;
    await act(async () => { fireEvent.click(within(row).getByRole("button", { name: "Prepare for this interview" })); });
    await settle();
    const prep = within(row).getByTestId("interview-prep");
    expect(prep.querySelector("[data-prep-notes]")?.textContent).toBe(`Your notes: ${notesLine(LONG)}`);
    await act(async () => { fireEvent.click(within(prep).getByRole("button", { name: "Copy prep sheet" })); });
    await settle(5);
    expect(wrote).toHaveLength(1);
    expect(wrote[0].endsWith(`\n\nYour notes\n${LONG.trim()}`)).toBe(true);
    const other = document.getElementById(`app-row-${rows[1].id}`)!;
    await act(async () => { fireEvent.click(within(other).getByRole("button", { name: "Prepare for this interview" })); });
    await settle();
    expect(within(other).getByTestId("interview-prep").querySelector("[data-prep-notes]")).toBeNull();
  });
});

// ─── r9 #17: a résumé file over a scan or a paste ──────────────────────────────
describe("r9 #17: using a résumé file says what it replaced, with Undo", () => {
  const FILE_TEXT = "Résumé from a file: data analyst, SQL, Python, Looker, dbt, five years in retail analytics. ".repeat(3);
  const useFile = async () => {
    const input = screen.getByTestId("resume-file-input");
    await act(async () => { fireEvent.change(input, { target: { files: [new File([FILE_TEXT], "cv.txt", { type: "text/plain" })] } }); });
    await settle();
    const box = screen.getByRole("textbox", { name: "Text read from your résumé file" });
    const use = within(box.parentElement!).queryByRole("button", { name: "Use this résumé for matching" })
      ?? within(box.parentElement!.parentElement!).getByRole("button", { name: "Use this résumé for matching" });
    await act(async () => { fireEvent.click(use); });
    await settle();
  };
  it("over a pinned scan: the scan is named as replaced, and Undo pins it again", async () => {
    world.db.user_scans = SCANS;
    world.db.user_profiles = [{ user_id: "u1", matching_resume_text: null, matching_scan_id: "s1" }];
    mount("/account?view=resume");
    await settle();
    await useFile();
    expect(world.upserts.at(-1)).toMatchObject({ matching_scan_id: null, matching_resume_text: FILE_TEXT.trim() });
    const t = world.toastOpts.find((x) => x.msg.startsWith("Saved. Matching now uses this file instead of the scan"));
    expect(t?.opts?.action?.label).toBe("Undo");
    await act(async () => { t!.opts!.action!.onClick(); });
    await settle();
    expect(world.upserts.at(-1)).toMatchObject({ matching_scan_id: "s1", matching_resume_text: null });
  });
  it("over a pasted résumé: Undo puts the pasted text back", async () => {
    const PASTED = "Pasted résumé: product designer, Figma, research, prototyping, accessibility. ".repeat(3);
    world.db.user_profiles = [{ user_id: "u1", matching_resume_text: PASTED, matching_scan_id: null }];
    mount("/account?view=resume");
    await settle();
    await useFile();
    const t = world.toastOpts.find((x) => x.msg === "Saved. Matching now uses this résumé.");
    expect(t?.opts?.action?.label).toBe("Undo");
    await act(async () => { t!.opts!.action!.onClick(); });
    await settle();
    expect(world.upserts.at(-1)!.matching_resume_text).toBe(PASTED);
  });
  it("with nothing before it: no Undo to offer", async () => {
    mount("/account?view=resume");
    await settle();
    await useFile();
    const t = world.toastOpts.find((x) => x.msg === "Saved. Matching now uses this résumé.");
    expect(t).toBeTruthy();
    expect(t!.opts?.action).toBeUndefined();
  });
});

// ─── found in the sweep: the score history's compare box ─────────────────────
describe("the score history: each compare box has its own name", () => {
  it("the box is named by its scan's date and score, and the name and pin buttons sit outside its label", async () => {
    world.db.user_scans = SCANS;
    mount("/account?view=resume");
    await settle();
    const rows = screen.getAllByTestId("score-history-row");
    expect(rows[0].tagName).toBe("DIV");
    const box = within(rows[0]).getByRole("checkbox");
    expect(box.getAttribute("aria-label")).toMatch(/^Compare the scan from .+, score 70$/);
    expect(rows[0].querySelector("label button")).toBeNull();
    // A scan with no name and no field: its name button says what it does.
    expect(within(rows[1]).getByRole("button", { name: "Name this version…" })).toBeTruthy();
    await act(async () => { fireEvent.click(within(rows[0]).getByRole("button", { name: "pin for matching" })); });
    await settle();
    expect((box as HTMLInputElement).checked, "pinning ticked the compare box").toBe(false);
  });
});

// ─── r6 #10 and #12 ────────────────────────────────────────────────────────────
const APPLIED = { id: "app-a", company: "Beta", role: "Engineer", status: "applied", scan_id: null, scan_score: null, created_at: ago(5), status_changed_at: ago(2), applied_at: ymd(new Date(Date.now() - 5 * DAY)), job_id: null, apply_url: null, posting_closed_at: null };
describe("r6 #10: an Interviewing row with no date is asked again", () => {
  it("Do next asks when the interview is, and Add the date opens the row's own ask", async () => {
    world.db.user_scans = SCANS;
    world.db.user_applications = [{ ...APPLIED, id: "app-iv", company: "Gamma", status: "interviewing", interview_at: null }];
    mount("/account");
    await settle();
    expect(screen.getByText("Gamma is at Interviewing: when is the interview?")).toBeTruthy();
    const add = screen.getByRole("link", { name: "Add the date" });
    expect(add.getAttribute("href")).toBe("#pipeline");
    await act(async () => { fireEvent.click(add); window.dispatchEvent(new HashChangeEvent("hashchange")); });
    await settle();
    const row = document.getElementById("app-row-app-iv")!;
    expect(row, "the tracker did not open").toBeTruthy();
    expect(within(row).getByTestId("interview-ask")).toBeTruthy();
  });
  it("a dated interview is not asked again", async () => {
    world.db.user_scans = SCANS;
    world.db.user_applications = [{ ...APPLIED, id: "app-iv", company: "Gamma", status: "interviewing", interview_at: ahead(3) }];
    mount("/account");
    await settle();
    expect(screen.queryByText(/when is the interview\?/)).toBeNull();
  });
});

describe("r6 #11: a Do next interview opens its prep sheet", () => {
  it("Prep sheet on Do next goes to the row's prep, open", async () => {
    world.db.user_scans = SCANS;
    world.db.user_applications = [{ ...APPLIED, id: "app-iv", company: "Gamma", status: "interviewing", interview_at: ahead(2), job_posting: "Requirements\n- SQL\n- Python" }];
    // The real router: the prep panel opens from the address bar's own #prep-<id>.
    history.replaceState(null, "", "/account");
    render(<BrowserRouter><Account /></BrowserRouter>);
    await settle();
    const link = document.querySelector<HTMLAnchorElement>('[data-do-prep="app-iv"]')!;
    expect(link.getAttribute("href")).toBe("#prep-app-iv");
    expect(link.getAttribute("aria-label")).toBe("Open the interview prep sheet for Gamma");
    await act(async () => { fireEvent.click(link); });
    await settle();
    expect(window.location.hash).toBe("#prep-app-iv");
    const prep = document.getElementById("prep-app-iv");
    expect(prep, "the prep sheet is not on the page").toBeTruthy();
    expect(within(prep!).getByRole("button", { name: "Hide interview prep" })).toBeTruthy();
    history.replaceState(null, "", "/");
  });
});

describe("r6 #12: moving a row into Closed keeps keyboard focus", () => {
  it("focus goes to the Closed summary, not the page", async () => {
    world.db.user_applications = [{ ...APPLIED }, { ...APPLIED, id: "app-b", company: "Delta" }];
    mount("/account?view=applications");
    await settle();
    const sel = within(document.getElementById("app-row-app-a")!).getByRole("combobox", { name: /^Status for/ });
    sel.focus();
    await act(async () => { fireEvent.change(sel, { target: { value: "rejected" } }); });
    await settle();
    const summary = document.querySelector("[data-closed-rows] > summary");
    expect(summary?.textContent).toBe("Closed (1)");
    expect(document.activeElement).toBe(summary);
  });
  it("with Closed open, focus stays on the row's own status box", async () => {
    world.db.user_applications = [{ ...APPLIED }, { ...APPLIED, id: "app-b", company: "Delta", status: "rejected" }];
    mount("/account?view=applications");
    await settle();
    const details = document.querySelector<HTMLDetailsElement>("[data-closed-rows]")!;
    await act(async () => { details.open = true; details.dispatchEvent(new Event("toggle")); });
    const sel = within(document.getElementById("app-row-app-a")!).getByRole("combobox", { name: /^Status for/ });
    sel.focus();
    await act(async () => { fireEvent.change(sel, { target: { value: "no_response" } }); });
    await settle();
    expect(document.activeElement).toBe(within(document.getElementById("app-row-app-a")!).getByRole("combobox", { name: /^Status for/ }));
  });
});
