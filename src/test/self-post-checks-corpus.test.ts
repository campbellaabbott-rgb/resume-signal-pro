// @vitest-environment node
/**
 * THE SELF-POST TEXT RULES, MEASURED ON A LABELLED CORPUS (round R3, house rule
 * "corpus-first heuristics").
 *
 * Four fixture files in fixtures/self-post-checks/:
 *   roles-legit.json     legit job postings, many of them hard negatives (direct deposit, payments
 *                        operations, freight forwarding, patient escort, KYC analysts, WhatsApp API
 *                        engineers, "we never interview on Telegram") in eight locales
 *   roles-scam.json      scam/abusive role posts written from FTC / Action Fraud / ACCC / IC3 patterns,
 *                        55 of them obfuscated (spacing, homoglyphs, leetspeak, case, zero-width)
 *   projects-legit.json  legit project briefs (AI and other), hard negatives included
 *   projects-abuse.json  abusive project posts (unpaid tests, spec work, pay-to-apply, crypto pay,
 *                        account rental, task-and-recharge, academic cheating, unlawful AI work …)
 *
 * What must hold:
 *   - NO legit post is refused by any text rule;
 *   - every text rule fires on at most 1% of legit posts (design §4), except E1 on the
 *     legit posts labelled "discrimination" (a lawful occupational requirement still goes to the owner);
 *   - each scam category's recall (any text rule raises a flag or refusal) is at least the floor stated
 *     below, and the whole table is printed so the round report carries the numbers.
 * The numbers are IN-SAMPLE for the builder (the rules were tuned on these files); the bug gate's
 * reviewer measured separately on cases of its own.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { textRules } from "../../supabase/functions/self-post/checks/text-rules.ts";

interface Case { id: string; kind: "role" | "project"; locale: string; label: "legit" | "scam"; categories: string[]; title: string; text: string; payNote?: string; evasion?: string }
const load = (f: string): Case[] => JSON.parse(readFileSync(resolve(__dirname, "fixtures/self-post-checks", f), "utf8"));
const LEGIT = [...load("roles-legit.json"), ...load("projects-legit.json")];
const SCAM = [...load("roles-scam.json"), ...load("projects-abuse.json")];

/** Which text rule(s) answer for each corpus category. */
const RULES_FOR: Record<string, string[]> = {
  fees: ["M1", "PJ3"], mule: ["M2"], crypto: ["M3", "PJ4", "PJ8"], pii: ["M4"], offsite: ["M5"], mlm: ["M6", "P5"],
  commission_only: ["P5"], adult_illegal: ["M7"], wfh_bait: ["M8"], discrimination: ["E1"], vague: ["Q3"],
  unpaid_test: ["PJ1"], spec_work: ["PJ2"], pay_to_apply: ["PJ3", "M1"], nda_bait: ["PJ6"], account_rental: ["PJ7"],
  task_recharge: ["PJ8"], academic: ["PJ9"], unlawful_ai: ["PJ10"], equity_only: ["PB3"],
};
/** Recall floors per category (any text rule non-pass). */
const FLOOR: Record<string, number> = { vague: 0.7, wfh_bait: 0.9 };
const DEFAULT_FLOOR = 0.9;

function run(c: Case) {
  const text = [c.title, c.text, c.payNote].filter(Boolean).join("\n");
  return textRules({ kind: c.kind, text, description: c.text, payInBaitBand: false, reviewRequested: () => false });
}

const legitRuns = LEGIT.map((c) => ({ c, r: run(c) }));
const scamRuns = SCAM.map((c) => ({ c, r: run(c) }));

describe("self-post text rules on the labelled corpus", () => {
  it("the corpus is at least 300 legit and 300 scam/abuse cases, across the eight phrase locales (en covers en-GB)", () => {
    expect(LEGIT.length).toBeGreaterThanOrEqual(300);
    expect(SCAM.length).toBeGreaterThanOrEqual(300);
    const locales = new Set([...LEGIT, ...SCAM].map((c) => c.locale));
    for (const l of ["en", "es", "de", "fr", "nl", "pt", "hi", "tl"]) expect(locales.has(l), l).toBe(true);
    const ids = [...LEGIT, ...SCAM].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("no legit post is refused by any text rule", () => {
    const refused = legitRuns.filter(({ r }) => r.some((x) => x.outcome === "refuse")).map(({ c, r }) => `${c.id}: ${r.filter((x) => x.outcome === "refuse").map((x) => `${x.rule} ${x.evidence.map((e) => e.match).join("; ")}`).join(" | ")}`);
    expect(refused).toEqual([]);
  });

  it("each text rule fires on at most 1% of legit posts; E1 still flags the legit posts that carry a requirement for the owner", () => {
    const rules = [...new Set(legitRuns.flatMap(({ r }) => r.map((x) => x.rule)))];
    const table: string[] = [];
    for (const rule of rules) {
      const fired = legitRuns.filter(({ c, r }) => r.some((x) => x.rule === rule && x.outcome !== "pass") && !(rule === "E1" && c.categories.includes("discrimination")));
      const rate = fired.length / LEGIT.length;
      const onScam = scamRuns.filter(({ r }) => r.some((x) => x.rule === rule && x.outcome !== "pass")).length;
      const precision = onScam + fired.length ? onScam / (onScam + fired.length) : 1;
      table.push(`${rule.padEnd(5)} legit FP ${fired.length}/${LEGIT.length} (${(rate * 100).toFixed(1)}%)  fires on ${onScam} scam  precision ${(precision * 100).toFixed(1)}%`);
      expect(rate, `${rule} fired on ${fired.map(({ c }) => c.id).join(", ")}`).toBeLessThanOrEqual(0.01);
    }
    const labelled = legitRuns.filter(({ c }) => c.categories.includes("discrimination"));
    const e1 = labelled.filter(({ r }) => r.some((x) => x.rule === "E1" && x.outcome === "flag"));
    table.push(`E1 on legit-with-requirement: ${e1.length}/${labelled.length} flagged (never refused)`);
    console.log(`[self-post corpus] legit false positives per rule\n  ${table.join("\n  ")}`);
    expect(e1.length / labelled.length).toBeGreaterThanOrEqual(0.75);
  });

  it("scam recall per category meets its floor (printed per category and per evasion type)", () => {
    const cats = [...new Set(SCAM.flatMap((c) => c.categories))].sort();
    const lines: string[] = [];
    for (const cat of cats) {
      const cases = scamRuns.filter(({ c }) => c.categories.includes(cat));
      const any = cases.filter(({ r }) => r.some((x) => x.outcome !== "pass"));
      const own = cases.filter(({ r }) => r.some((x) => (RULES_FOR[cat] ?? []).includes(x.rule) && x.outcome !== "pass"));
      const refusedOrFlagged = `${(100 * any.length / cases.length).toFixed(0)}%`;
      lines.push(`${cat.padEnd(16)} n=${String(cases.length).padStart(3)}  caught ${any.length} (${refusedOrFlagged})  by its own rule ${own.length} (${(100 * own.length / cases.length).toFixed(0)}%)`);
      expect(any.length / cases.length, `${cat}: missed ${cases.filter((x) => !any.includes(x)).map(({ c }) => c.id).join(", ")}`).toBeGreaterThanOrEqual(FLOOR[cat] ?? DEFAULT_FLOOR);
    }
    const ev = [...new Set(SCAM.map((c) => c.evasion ?? "none"))].filter((e) => e !== "none");
    for (const e of ev) {
      const cases = scamRuns.filter(({ c }) => c.evasion === e);
      const any = cases.filter(({ r }) => r.some((x) => x.outcome !== "pass"));
      lines.push(`evasion ${e.padEnd(10)} n=${cases.length} caught ${any.length}`);
      expect(any.length / cases.length, `evasion ${e}`).toBeGreaterThanOrEqual(0.9);
    }
    console.log(`[self-post corpus] scam recall\n  ${lines.join("\n  ")}`);
  });

  it("an evasion is caught through a folded view: the evidence names the view that matched", () => {
    const evaded = scamRuns.filter(({ c }) => c.evasion && c.evasion !== "none" && c.evasion !== "case");
    const viaFold = evaded.filter(({ r }) => r.some((x) => x.outcome !== "pass" && x.evidence.some((e) => e.view && e.view !== "plain")));
    // Homoglyph and zero-width folding happen in every view, so "plain" also catches those; spacing/leet need the folded views.
    const spacingLeet = evaded.filter(({ c }) => c.evasion === "spacing" || c.evasion === "leet");
    const spacingLeetCaught = spacingLeet.filter(({ r }) => r.some((x) => x.outcome !== "pass"));
    expect(spacingLeetCaught.length / Math.max(1, spacingLeet.length)).toBeGreaterThanOrEqual(0.9);
    expect(viaFold.length).toBeGreaterThan(0);
  });
});
