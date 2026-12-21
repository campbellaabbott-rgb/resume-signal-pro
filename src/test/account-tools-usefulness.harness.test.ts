/**
 * THE ACCOUNT TOOLS ON REAL DATA (audit 2026-12-19, owner: "A lot of hr tools
 * are bs. Make sure these are actually usable and add value").
 *
 * Five fictional résumés and five tracker rows each, built from REAL live
 * postings read once from the public board (fixtures/account-tools-usefulness-
 * 2026-12-19/responses.json). Every account tool's own lib runs on them here,
 * with the network replaced by those recorded answers, and the test holds the
 * things the audit found misleading to their fixed form. With HARNESS_OUT set
 * it also writes what each persona would see, for the audit doc.
 *
 * A call the fixture lacks is listed in wanted.json (HARNESS_RECORD=1) and
 * answered as a failed read, never invented.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

import { resumeRoleTerms, resumeYears } from "../../supabase/functions/_shared/fit-score";
import { placeSearch, readResumePlace } from "../../supabase/functions/job-fit/resume-place";

const FX = path.resolve(__dirname, "fixtures/account-tools-usefulness-2026-12-19");
const responses: Record<string, { status: number; data: unknown }> = fs.existsSync(path.join(FX, "responses.json"))
  ? JSON.parse(fs.readFileSync(path.join(FX, "responses.json"), "utf8"))
  : {};
const wanted: Array<Record<string, unknown>> = [];
const keyOf = (fn: string, body: unknown) => crypto.createHash("sha1").update(fn + "\n" + JSON.stringify(body)).digest("hex").slice(0, 20);

/**
 * fit-terms is pure CPU: it is answered by the job-fit code on this branch
 * (the résumé's place and years included), not the deployed copy, which on
 * 2026-12-19 answered terms only and so searched every list nationwide.
 */
function localFitTerms(resumeText: string) {
  const place = readResumePlace(resumeText);
  return { terms: resumeRoleTerms(resumeText, 4), place, placeSearch: placeSearch(place), years: resumeYears(resumeText) };
}

function replay(fn: string, body: unknown): { data: unknown; error: unknown } {
  const b = body as { action?: string; resumeText?: string };
  if (fn === "job-fit" && b?.action === "fit-terms" && !process.env.HARNESS_DEPLOYED_FIT_TERMS) return { data: localFitTerms(b.resumeText ?? ""), error: null };
  const key = keyOf(fn, body);
  const hit = responses[key];
  if (!hit) {
    wanted.push({ key, fn, body });
    return { data: null, error: { name: "FunctionsHttpError", context: { status: 503, json: async () => ({}) } } };
  }
  if (hit.status >= 400) {
    return { data: null, error: { name: "FunctionsHttpError", context: { status: hit.status, json: async () => hit.data, clone() { return this; } } } };
  }
  return { data: hit.data, error: null };
}

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: async (fn: string, opts: { body?: unknown }) => replay(fn, opts?.body ?? {}) },
    rpc: async (name: string, args: unknown) => {
      const key = keyOf("rpc:" + name, args);
      const hit = responses[key];
      if (!hit) { wanted.push({ key, rpc: name, args }); return { data: null, error: { message: "unrecorded" } }; }
      return hit.status >= 400 ? { data: null, error: hit.data } : { data: hit.data, error: null };
    },
  },
}));
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: async (opts: { body?: unknown }) => replay("job-board", opts?.body ?? {}),
  BOARD_COUNTED_ACTIONS: new Set(["list"]),
}));

import { fetchMarket, type MarketSummary } from "@/lib/market-sample";
import { fetchRolePay, postingPay, counterAsk, parseAmount, annualOf, placeIn, type OfferPeriod, type RolePay } from "@/lib/negotiation";
import { buildPrep, type PrepModel } from "@/lib/interview-prep";
import { computeInsights } from "@/lib/application-insights";
import { closeWindow, employerPace, type WindowCurve } from "@/lib/closing-window";
import { findResumeMatches, fitTier, type ResumeMatchResult } from "@/lib/resume-matches";
import { weeklyProgress } from "@/lib/weekly-goal";
import { daysQuiet, needsFollowUp } from "@/lib/follow-up";
import { employerToken } from "@/lib/tracker-intel";

const resumes: Record<string, string> = JSON.parse(fs.readFileSync(path.join(FX, "resumes.json"), "utf8"));
const NOW = new Date("2026-12-19T17:00:00Z");
const INDUSTRY: Record<string, string> = { nurse: "healthcare", accountant: "finance", engineer: "technology", warehouse: "logistics", marketing: "marketing" };
/** The offer each persona types (a plausible offer for the row at Offer). */
const OFFER: Record<string, { amount: string; currency: string; period: OfferPeriod }> = {
  nurse: { amount: "38", currency: "USD", period: "hour" },
  accountant: { amount: "68,000", currency: "USD", period: "year" },
  engineer: { amount: "175,000", currency: "USD", period: "year" },
  warehouse: { amount: "21", currency: "USD", period: "hour" },
  marketing: { amount: "46,000", currency: "USD", period: "year" },
};
const STATUSES = ["saved", "saved", "applied", "interviewing", "offer"] as const;
const DAYS_AGO = [2, 9, 12, 20, 30];

type Row = { id: string; job_id: string; company: string; role: string; location: string; status: string; applied_at: string | null; status_changed_at: string; posting: string; postedAt: string | null; salary: string | null };

const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString().slice(0, 10);

/** Five tracker rows from the live sample: distinct employers, the Offer row one that states pay where any does. */
function trackerRows(raw: Array<Record<string, unknown>>): Array<Omit<Row, "posting">> {
  const seen = new Set<string>();
  const pick: Array<Record<string, unknown>> = [];
  const paid = raw.filter((j) => typeof j.salary === "string" && j.salary);
  for (const j of [...raw.filter((j) => !paid.includes(j)), ...paid]) {
    const c = String(j.company ?? "").toLowerCase();
    if (!c || seen.has(c)) continue;
    seen.add(c);
    pick.push(j);
  }
  const offer = pick.find((j) => paid.includes(j)) ?? pick[pick.length - 1];
  const rest = pick.filter((j) => j !== offer).slice(0, 4);
  return [...rest, offer].filter(Boolean).slice(0, 5).map((j, i) => ({
    id: `row-${i}`,
    job_id: String(j.id),
    company: String(j.company ?? ""),
    role: String(j.title ?? ""),
    location: String(j.location ?? ""),
    status: STATUSES[i],
    applied_at: STATUSES[i] === "saved" ? null : day(DAYS_AGO[i]),
    status_changed_at: new Date(NOW.getTime() - (STATUSES[i] === "applied" ? DAYS_AGO[i] : 3) * 86_400_000).toISOString(),
    postedAt: typeof j.postedAt === "string" ? j.postedAt : null,
    salary: typeof j.salary === "string" ? j.salary : null,
  }));
}

function descriptionOf(id: string): string {
  const r = replay("job-board", { action: "detail", id });
  const d = (r.data as { description?: unknown } | null)?.description;
  return typeof d === "string" ? d.replace(/<\/(p|li|h\d|div|br)>/gi, "\n").replace(/<br\s*\/?>/gi, "\n").replace(/<li[^>]*>/gi, "• ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim() : "";
}

export interface PersonaOut {
  persona: string;
  jobsForYou: ResumeMatchResult | null;
  market: MarketSummary | null;
  rows: Row[];
  prep: { row: string; model: PrepModel; fit: { matched: string[]; missing: string[] } | null } | null;
  rolePay: { row: string; pay: RolePay | null; posting: ReturnType<typeof postingPay>; offerAnnual: number | null; ask: ReturnType<typeof counterAsk> | null; placement: string | null } | null;
  insights: ReturnType<typeof computeInsights>;
  weekly: ReturnType<typeof weeklyProgress>;
  followUps: Array<{ company: string; quiet: number | null; nudge: boolean }>;
  closing: Array<{ company: string; age: number | null; window: ReturnType<typeof closeWindow>; pace: ReturnType<typeof employerPace> }>;
  errors: string[];
}

const out: PersonaOut[] = [];

beforeAll(async () => {
  for (const [persona, resume] of Object.entries(resumes)) {
    const errors: string[] = [];
    const jobsForYou = await findResumeMatches(resume, INDUSTRY[persona]).catch((e) => { errors.push(`jobs-for-you: ${String(e?.message ?? e)}`); return null; });
    const market = await fetchMarket(resume, INDUSTRY[persona], () => NOW).catch((e) => { errors.push(`market: ${String(e?.message ?? e)}`); return null; });
    const listKey = market?.search ? { action: "list", limit: 50, ...market.search } : null;
    const raw = listKey ? (((replay("job-board", listKey).data as { jobs?: Array<Record<string, unknown>> } | null)?.jobs) ?? []).filter((j) => j.matchScope !== "description") : [];
    const rows: Row[] = trackerRows(raw).map((r) => ({ ...r, posting: descriptionOf(r.job_id) }));

    const iv = rows.find((r) => r.status === "interviewing");
    let prep: PersonaOut["prep"] = null;
    if (iv && iv.posting) {
      const f = replay("application-fit", { jobPosting: iv.posting, resumeText: resume, jobId: iv.job_id });
      const d = (f.data as { data?: { matched?: string[]; missing?: string[] } } | null)?.data;
      const fit = d ? { matched: d.matched ?? [], missing: d.missing ?? [] } : null;
      prep = { row: `${iv.role} at ${iv.company}`, model: buildPrep(iv.posting, resume, fit), fit };
    }

    const of = rows.find((r) => r.status === "offer");
    let rolePay: PersonaOut["rolePay"] = null;
    if (of) {
      const pay = await fetchRolePay(of.role, of.location, resume, () => NOW).catch((e) => { errors.push(`role-pay: ${String(e?.message ?? e)}`); return null; });
      const posting = postingPay(of.posting) ?? (of.salary ? postingPay(`Pay: ${of.salary}`) : null);
      const o = OFFER[persona];
      const amount = parseAmount(o.amount);
      const offerAnnual = amount ? annualOf(amount, o.period) : null;
      const ask = amount ? counterAsk({ amount, currency: o.currency, period: o.period }, pay?.pay ?? null, posting) : null;
      rolePay = { row: `${of.role} at ${of.company}`, pay, posting, offerAnnual, ask, placement: pay?.pay && offerAnnual ? placeIn(offerAnnual, pay.pay) : null };
    }

    const saved = rows.filter((r) => r.status === "saved");
    const tokens = [...new Set(saved.map((r) => employerToken(r.job_id)).filter((t): t is string => !!t))];
    let curves: WindowCurve[] = [];
    if (tokens.length) {
      const { supabase } = await import("@/integrations/supabase/client");
      const res = await (supabase as unknown as { rpc: (n: string, a: unknown) => Promise<{ data: unknown }> }).rpc("get_company_fill_curve", { p_tokens: tokens });
      curves = Array.isArray(res.data) ? res.data as WindowCurve[] : [];
    }
    const closing = saved.map((r) => {
      const tok = employerToken(r.job_id);
      const curve = curves.find((c) => (c as { company_token?: string }).company_token === tok) ?? null;
      const win = closeWindow(curve);
      const age = r.postedAt ? Math.floor((NOW.getTime() - new Date(r.postedAt).getTime()) / 86_400_000) : null;
      return { company: r.company, age, window: win, pace: employerPace(curve, age) };
    });

    out.push({
      persona, jobsForYou, market, rows, prep, rolePay,
      insights: computeInsights(rows, NOW),
      weekly: weeklyProgress(rows, 5, NOW),
      followUps: rows.map((r) => ({ company: r.company, quiet: daysQuiet(r as never, NOW.getTime()), nudge: needsFollowUp(r as never, NOW.getTime()) })),
      closing,
      errors,
    });
  }
  if (process.env.HARNESS_RECORD) fs.writeFileSync(path.join(FX, "wanted.json"), JSON.stringify(wanted, null, 1));
  if (process.env.HARNESS_OUT) fs.writeFileSync(process.env.HARNESS_OUT, JSON.stringify(out, null, 1));
}, 60_000);

describe("the account tools on five real job searches", () => {
  it("reads every persona from recorded answers", () => {
    expect(out).toHaveLength(5);
    // Your market asks for the city before the state since 2026-12-20, after
    // these answers were recorded: each is answered as a failed read, so the
    // recorded state sample still stands. Any other missing call fails here.
    const cityFirst = wanted.filter((w) => {
      const b = w.body as { action?: string; limit?: number; location?: string } | undefined;
      return w.fn === "job-board" && b?.action === "list" && b.limit === 50 && /^[^,]+, [A-Z]{2}$/.test(b.location ?? "");
    });
    expect(cityFirst.length).toBeLessThanOrEqual(out.length);
    if (!process.env.HARNESS_RECORD) expect(wanted.filter((w) => !cityFirst.includes(w)).map((w) => w.fn ?? w.rpc)).toEqual([]);
  });
  void fitTier;

  const by = (p: string) => out.find((o) => o.persona === p)!;

  it("lists no generic word as what postings ask for, and only terms a fifth of them name", () => {
    for (const o of out) {
      const t = o.market?.terms;
      if (!t) continue;
      for (const term of t.top) {
        expect(["education", "requirements", "development", "software", "design", "patients", "documentation"], `${o.persona} ${term.term}`).not.toContain(term.term);
        expect(term.postings, `${o.persona} ${term.term}`).toBeGreaterThanOrEqual(Math.max(3, Math.ceil(t.read * 0.2)));
      }
    }
  });

  it("searches the résumé's city before its state, and says when it widened (round 3)", () => {
    const nurse = by("nurse").jobsForYou!;
    expect(nurse.retrieval).toMatchObject({ place: { kind: "near", label: "Columbus, OH" } });
    expect(nurse.matches.length).toBeGreaterThan(0);
    for (const m of nurse.matches) expect(m.location, m.title).toMatch(/Columbus, OH/);
    // Dallas, TX holds too few shift-lead postings: the state answers, and the card says why.
    expect(by("warehouse").jobsForYou!.retrieval).toMatchObject({ place: { kind: "near", label: "Texas", widenedFrom: "Dallas, TX" } });
  });

  it("shows the nine-year engineer no entry, early-career, I or II title in the top six (round 3)", () => {
    for (const m of by("engineer").jobsForYou!.matches) expect(m.title).not.toMatch(/early[- ]career|\bentry\b|intern|\bII?\b(?!I)/i);
  });

  it("says a no-period posting's figures were read as an hourly rate (round 3)", () => {
    expect(by("marketing").rolePay!.posting).toMatchObject({ text: "$30.32-$41.68", period: "hour", hourlyBySize: true, low: 63_066 });
  });

  it("reads the nine-year engineer's pay range without the intern and early-career postings", () => {
    const m = by("engineer").market!;
    expect(m.payLevel?.level).toBe("senior");
    expect(m.payLevel!.leftOut).toBeGreaterThan(0);
    expect(m.pay!.low).toBeGreaterThan(52_999);
  });

  it("asks for a figure only with something to lean on, and never past the posting's own top", () => {
    for (const o of out) {
      const r = o.rolePay;
      if (!r?.ask) continue;
      if (r.ask.basis === "none") expect(r.ask.ask, o.persona).toBeNull();
      if (r.ask.ask !== null && r.posting?.high && r.ask.basis === "posting" && r.offerAnnual! < r.posting.high) {
        const mult = r.posting.period === "hour" ? 2080 : 1;
        expect(r.ask.ask * (OFFER[o.persona].period === "hour" ? 2080 : 1), o.persona).toBeLessThanOrEqual(r.posting.high + mult);
      }
    }
    expect(by("warehouse").rolePay!.ask).toMatchObject({ ask: null, basis: "none" });
    expect(by("accountant").rolePay!.ask).toMatchObject({ ask: 115_000, basis: "posting" });
  });

  it("asks interview questions about named skills only, never a heading or half a sentence", () => {
    for (const o of out) {
      const qs = o.prep?.model.questions ?? [];
      expect(qs[qs.length - 1]?.kind, o.persona).toBe("why");
      for (const q of qs.filter((x) => x.kind !== "why" && x.kind !== "years")) {
        expect(q.topic.split(" ").length, `${o.persona} ${q.topic}`).toBeLessThanOrEqual(4);
        expect(q.topic, o.persona).not.toMatch(/^(?:education|requirements|the following|shall|licenses)/i);
      }
    }
  });

  it("prints no reply tally from three applications", () => {
    for (const o of out) {
      expect(o.insights.replyRate).toBeNull();
      expect(o.insights.repliedRoles).toEqual([]);
      expect(o.insights.next).toEqual({ kind: "keepLogging", need: 2 });
    }
  });
});
