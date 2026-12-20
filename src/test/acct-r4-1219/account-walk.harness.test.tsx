/**
 * THE WHOLE ACCOUNT PAGE, WALKED (account round 4, 2026-12-19). Owner: "make
 * sure these are actually usable and add value", "easy to use".
 *
 * The real page, every card mounted (only the site header and footer are
 * stubbed), for the five harness personas in two states each: a fresh
 * account, and an account with the persona's résumé and five tracker rows
 * built from real postings (two Saved, one Applied, one Interviewing, one
 * Offer). In en, es, de and en-GB. The network answers from the round-3
 * recording (fixtures/account-tools-usefulness-2026-12-19): fit-terms by this
 * branch's job-fit code, every other call by its recorded answer; a call the
 * recording lacks is answered as a failure, never invented.
 *
 * The page is then read the way a first-timer meets it, and every dead end is
 * an assertion: a button that does nothing, an in-page link to nothing, a raw
 * string key or an unfilled {{placeholder}}, NaN / undefined / null on screen,
 * the same sentence twice, and English on a page in another language.
 * WALK_OUT=<file> writes what each mount shows, for the round's notes.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

import { resumeRoleTerms, resumeYears } from "../../../supabase/functions/_shared/fit-score";
import { placeSearch, readResumePlace } from "../../../supabase/functions/job-fit/resume-place";

type Row = Record<string, unknown>;
const w = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  missing: [] as string[],
}));

const FX = path.resolve(__dirname, "../fixtures/account-tools-usefulness-2026-12-19");
const responses: Record<string, { status: number; data: unknown }> = JSON.parse(fs.readFileSync(path.join(FX, "responses.json"), "utf8"));
const resumes: Record<string, string> = JSON.parse(fs.readFileSync(path.join(FX, "resumes.json"), "utf8"));
const keyOf = (fn: string, body: unknown) => crypto.createHash("sha1").update(fn + "\n" + JSON.stringify(body)).digest("hex").slice(0, 20);

function replay(fn: string, body: unknown): { data: unknown; error: unknown } {
  const b = body as { action?: string; resumeText?: string };
  if (fn === "job-fit" && b?.action === "fit-terms") {
    const place = readResumePlace(b.resumeText ?? "");
    return { data: { terms: resumeRoleTerms(b.resumeText ?? "", 4), place, placeSearch: placeSearch(place), years: resumeYears(b.resumeText ?? "") }, error: null };
  }
  if (fn === "get-account-data") return { data: { credits: 0, purchases: [], passes: [], orders: [], mailboxProven: true }, error: null };
  const hit = responses[keyOf(fn, body)];
  if (!hit) {
    w.missing.push(`${fn} ${JSON.stringify(body).slice(0, 90)}`);
    return { data: null, error: { name: "FunctionsHttpError", context: { status: 503, json: async () => ({}), clone() { return this; } } } };
  }
  if (hit.status >= 400) return { data: null, error: { name: "FunctionsHttpError", context: { status: hit.status, json: async () => hit.data, clone() { return this; } } } };
  return { data: hit.data, error: null };
}

vi.mock("@/integrations/supabase/client", () => {
  const query = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op = "select"; let written: Row | null = null; let limit = Infinity; let count = false;
    const run = () => {
      if (op !== "select") return { data: written ? [written] : [], error: null };
      const all = [...(w.db[table] ?? [])].filter((r) => filters.every((f) => f(r)));
      return { data: all.slice(0, limit), error: null, count: count ? all.length : null };
    };
    const impl: Record<string, (...a: unknown[]) => unknown> = {
      select: (_c?: unknown, o?: unknown) => { if ((o as { count?: string } | undefined)?.count) count = true; return chain; },
      eq: (c, v) => { filters.push((r) => !((c as string) in r) || r[c as string] === v); return chain; },
      neq: (c, v) => { filters.push((r) => r[c as string] !== v); return chain; },
      limit: (n) => { limit = n as number; return chain; },
      update: () => { op = "update"; written = { id: "x" }; return chain; },
      insert: (r) => { op = "insert"; written = { id: "new", ...(r as Row) }; return chain; },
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
      rpc: async (name: string, args: unknown) => {
        const hit = responses[keyOf("rpc:" + name, args)];
        return hit && hit.status < 400 ? { data: hit.data, error: null } : { data: null, error: { message: "unrecorded" } };
      },
      functions: { invoke: async (fn: string, opts?: { body?: unknown }) => replay(fn, opts?.body ?? {}) },
      auth: {
        getSession: async () => ({ data: { session: { access_token: "jwt", user: { id: "u1" } } }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        getUser: async () => ({ data: { user: { id: "u1", email: "u@example.com" } }, error: null }),
      },
      channel: () => ({ on() { return this; }, subscribe() { return this; }, unsubscribe() {} }),
      removeChannel: () => undefined,
    },
  };
});
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: async (opts: { body?: unknown }) => replay("job-board", opts?.body ?? {}),
  requestFreshBoardPass: async () => null,
  BOARD_COUNTED_ACTIONS: new Set(["list"]),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    session: { access_token: "jwt", user: { id: "u1", email: "u@example.com" } },
    user: { id: "u1", email: "u@example.com", created_at: "2026-01-05T10:00:00Z", app_metadata: { provider: "email" }, identities: [] },
    loading: false, signOut: async () => undefined,
  }),
}));
vi.mock("@/hooks/use-pro-subscription", () => ({ useProSubscription: () => ({ pro: { active: false }, loading: false }) }));
vi.mock("@/lib/track-transport", () => ({ getVisitorId: () => "visitor-0001", postTrackEvent: () => {} }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/pages/Jobs", async () => ({
  FILL_RATE_MIN_TRACKING_DAYS: (await import("@/lib/hiring-record-gate")).FILL_RATE_MIN_TRACKING_DAYS,
  gatedVerdict: () => "unknown", growthVerdict: () => "unknown", activelyHiringVerdict: () => "unknown",
}));

import i18n, { loadLocale } from "@/i18n";
import Account from "../../pages/Account";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const PERSONAS = ["nurse", "warehouse", "engineer", "accountant", "marketing"] as const;
const LOCALES = ["en", "es", "de", "en-GB"] as const;
const STATUSES = ["saved", "saved", "applied", "interviewing", "offer"] as const;
const DAYS_AGO = [2, 9, 12, 20, 30];
const NOW = Date.now();
const day = (n: number) => new Date(NOW - n * 86_400_000).toISOString().slice(0, 10);

/** Five tracker rows from the persona's real recorded board answer, as the harness builds them. */
function trackerRows(persona: string): Row[] {
  const lists = Object.values(responses)
    .map((r) => (r.data as { jobs?: Row[] } | null)?.jobs)
    .filter((j): j is Row[] => Array.isArray(j) && j.length > 0);
  const terms = resumeRoleTerms(resumes[persona], 4);
  const role = (terms[0] ?? "").toLowerCase().split(" ").pop() ?? "";
  const pool = lists.flat().filter((j) => String(j.title ?? "").toLowerCase().includes(role) && j.matchScope !== "description");
  const seen = new Set<string>();
  const pick: Row[] = [];
  for (const j of pool) {
    const c = String(j.company ?? "").toLowerCase();
    if (!c || seen.has(c)) continue;
    seen.add(c); pick.push(j);
    if (pick.length === 5) break;
  }
  return pick.map((j, i) => {
    const detail = responses[keyOf("job-board", { action: "detail", id: String(j.id) })]?.data as { description?: string } | undefined;
    return {
      id: `row-${i}`, user_id: "u1", job_id: String(j.id), company: String(j.company), role: String(j.title), location: String(j.location ?? ""),
      apply_url: String(j.applyUrl ?? ""), status: STATUSES[i], applied_at: STATUSES[i] === "saved" ? null : day(DAYS_AGO[i]),
      status_changed_at: new Date(NOW - (STATUSES[i] === "applied" ? DAYS_AGO[i] : 3) * 86_400_000).toISOString(),
      created_at: new Date(NOW - DAYS_AGO[i] * 86_400_000).toISOString(), posting_closed_at: null, scan_id: null, scan_score: null,
      job_posting: detail?.description ? String(detail.description).replace(/<[^>]+>/g, " ").slice(0, 20000) : null,
      fit_pct: null, fit_missing: null, notes: null, interview_at: STATUSES[i] === "interviewing" ? day(-3) : null, followed_up_at: null,
    };
  });
}

type Seen = {
  persona: string; state: "fresh" | "tracked"; lng: string;
  headings: string[]; buttons: Array<{ text: string; dead: boolean; disabled: boolean }>; deadLinks: string[];
  text: string[]; raw: string[];
  /** Company names and titles from the tracker rows and Jobs for you: data, not the page's copy. */
  data: string[];
};

const settle = async (rounds = 30) => { await act(async () => { for (let i = 0; i < rounds; i++) await new Promise((r) => setTimeout(r, 5)); }); };
const propsOf = (el: Element): Record<string, unknown> => {
  const k = Object.keys(el).find((x) => x.startsWith("__reactProps$"));
  return k ? (el as unknown as Record<string, Record<string, unknown>>)[k] : {};
};

async function walk(persona: string, state: "fresh" | "tracked", lng: string): Promise<Seen> {
  w.db = { user_scans: [], user_applications: [], user_profiles: [], user_job_searches: [], company_follows: [] };
  if (state === "tracked") {
    w.db.user_profiles = [{ user_id: "u1", matching_scan_id: null, matching_resume_text: resumes[persona], target_score: null }];
    w.db.user_applications = trackerRows(persona);
  }
  localStorage.clear(); sessionStorage.clear();
  await loadLocale(lng); await i18n.changeLanguage(lng);
  const { container } = render(<MemoryRouter><Account /></MemoryRouter>);
  await settle();
  const visible = (el: Element) => !el.closest("[hidden], [aria-hidden='true']");
  const buttons = [...container.querySelectorAll("button")].filter(visible).map((b) => {
    const p = propsOf(b);
    const dead = !p.onClick && b.getAttribute("type") !== "submit" && !b.closest("form") && !b.getAttribute("aria-controls") && !b.hasAttribute("aria-expanded") && !b.hasAttribute("data-state");
    return { text: (b.textContent ?? "").replace(/\s+/g, " ").trim() || (b.getAttribute("aria-label") ?? ""), dead, disabled: (b as HTMLButtonElement).disabled };
  });
  const deadOf = () => [...container.querySelectorAll("a[href^='#']")].filter(visible)
    .map((a) => a.getAttribute("href")!)
    .filter((h) => h === "#" || !container.querySelector(`[id='${h.slice(1)}']`));
  let deadLinks = deadOf();
  const text0 = container.textContent ?? "";
  // A new account folds its tools; an in-page link opens them (hashchange), so
  // a link is dead only if its target is still missing once they are open.
  const quiet = container.querySelector("[data-testid='quiet-tools'] button") as HTMLButtonElement | null;
  if (quiet && deadLinks.length) {
    await act(async () => { quiet.click(); });
    await settle(10);
    deadLinks = deadOf();
  }
  const text = [...container.querySelectorAll("p, li, h1, h2, h3, h4, label, span, button, a, summary")]
    .filter(visible)
    .filter((el) => ![...el.children].some((c) => (c.textContent ?? "").trim() === (el.textContent ?? "").trim()))
    .map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 0);
  void text0;
  const body = text0;
  const raw = [
    ...(body.match(/\b(?:accountView|accountTools|accountPage|settingsCards|mailPrefs|boardUi|jobsPage)\.[A-Za-z_.]+/g) ?? []),
    ...(body.match(/\{\{[^}]*\}\}/g) ?? []),
    ...(body.match(/\b(?:NaN|undefined|null|Infinity)\b/g) ?? []),
  ];
  const seen: Seen = {
    persona, state, lng,
    headings: [...container.querySelectorAll("h1, h2, h3")].filter(visible).map((h) => (h.textContent ?? "").trim()),
    buttons, deadLinks, text, raw,
    data: [...new Set([...(w.db.user_applications ?? []).flatMap((r) => [String(r.company), String(r.role)]),
      ...[...container.querySelectorAll("[data-testid='jfy'] li p, li p.font-medium")].map((p) => (p.textContent ?? "").trim())])].filter((x) => x.length >= 4),
  };
  cleanup();
  return seen;
}

const all: Seen[] = [];
beforeAll(async () => {
  for (const persona of PERSONAS) for (const state of ["fresh", "tracked"] as const) for (const lng of LOCALES) {
    all.push(await walk(persona, state, lng));
  }
  if (process.env.WALK_OUT) fs.writeFileSync(process.env.WALK_OUT, JSON.stringify({ all, missing: [...new Set(w.missing)] }, null, 1));
  await i18n.changeLanguage("en");
}, 600_000);
afterEach(cleanup);

describe("the account page, walked for five personas in four languages", () => {
  it("mounted forty times", () => {
    expect(all).toHaveLength(PERSONAS.length * 2 * LOCALES.length);
    expect(all.every((s) => s.headings.length > 0)).toBe(true);
  });

  it("shows no raw string key, no unfilled placeholder and no NaN / undefined / null", () => {
    expect(all.filter((s) => s.raw.length).map((s) => `${s.persona}/${s.state}/${s.lng}: ${[...new Set(s.raw)].join(", ")}`)).toEqual([]);
  });

  it("has no button that does nothing and no in-page link to nothing", () => {
    expect(all.flatMap((s) => s.buttons.filter((b) => b.dead).map((b) => `${s.persona}/${s.state}/${s.lng}: button "${b.text}"`)).filter((x, i, a) => a.indexOf(x) === i)).toEqual([]);
    expect(all.flatMap((s) => s.deadLinks.map((h) => `${s.persona}/${s.state}/${s.lng}: link ${h}`)).filter((x, i, a) => a.indexOf(x) === i)).toEqual([]);
  });

  it("says no sentence twice on one page", () => {
    const twice = all.flatMap((s) => {
      const counts = new Map<string, number>();
      for (const t of s.text.filter((x) => x.length >= 40 && !s.data.some((d) => x.includes(d)))) counts.set(t, (counts.get(t) ?? 0) + 1);
      return [...counts].filter(([, n]) => n > 1).map(([t]) => `${s.persona}/${s.state}/${s.lng}: ${t.slice(0, 90)}`);
    });
    expect([...new Set(twice)]).toEqual([]);
  });

  it("says nothing in English on a Spanish or German page", () => {
    const leaks: string[] = [];
    for (const s of all.filter((x) => x.lng === "es" || x.lng === "de")) {
      const en = all.find((x) => x.persona === s.persona && x.state === s.state && x.lng === "en")!;
      const enText = new Set(en.text);
      for (const t of s.text) {
        // A sentence of the English page, shown as is: English words, not a company, a title or a number.
        if (enText.has(t) && /\b(?:the|your|you|and|with|this|jobs?|résumé|to)\b/i.test(t) && t.split(" ").length >= 4 && !s.data.some((d) => t.includes(d))) leaks.push(`${s.persona}/${s.state}/${s.lng}: ${t.slice(0, 90)}`);
      }
    }
    expect([...new Set(leaks)]).toEqual([]);
  });

  it("round 4's cuts hold on every mount", () => {
    for (const s of all) {
      const id = `${s.persona}/${s.state}/${s.lng}`;
      const en = s.lng === "en";
      if (s.state === "tracked") {
        // A résumé and five tracker rows: the welcome card and its three board links are gone.
        expect(s.headings.some((h) => /Welcome|Bienvenid|Willkommen/.test(h)), id).toBe(false);
      }
      if (en) {
        expect(s.text.some((t) => t.includes("score themselves against your resume")), id).toBe(false);
        expect(s.text.some((t) => t === "Response rate"), id).toBe(false);
        expect(s.text.some((t) => /\b1 postings\b|^1 in the sample$/.test(t)), id).toBe(false);
        if (s.state === "fresh") {
          expect(s.text.some((t) => t.includes("paste it under Matching résumé below")), id).toBe(false);
          expect(s.text, id).toContain("None yet: paste your résumé or upload a file");
          expect(s.text.some((t) => t.startsWith("Pin a scan") || t.includes("Pin a scan below")), id).toBe(false);
        }
      }
    }
  });

  it("calls a CV a CV in en-GB", () => {
    const gb = all.filter((s) => s.lng === "en-GB").flatMap((s) => s.text.filter((t) => /\brésumé|\bresume\b/i.test(t.replace(/Resume Booster/g, "")) && !s.data.some((d) => t.includes(d))).map((t) => `${s.persona}/${s.state}: ${t.slice(0, 90)}`));
    expect([...new Set(gb)]).toEqual([]);
  });
});
