/**
 * The self-post automatic checks (design §4, §11, §12.3; round R3). Pure and deterministic:
 * `runChecks(fields, facts)` reads no clock, network or database. R2 gathers the facts
 * (apply-page fetch, MX/RDAP, carried-domain index, duplicates, owner rules) and calls this.
 *
 *   refused  → the post stays a draft; the poster sees each refusal's reason (some may "Ask for a review")
 *   flagged  → waiting_review (or, for a live post's edit, a pending revision): the owner decides
 *   clean    → live
 * A post goes live only with zero flags and zero refusals.
 */
import { emailRule, linkCount, linkRules, linksInText } from "./links.ts";
import { textViews } from "./normalize.ts";
import { payLawRules, projectBudgetRules, rolePayBait, rolePayRules } from "./pay.ts";
import { duplicateRules, structureRules, touchedHosts, trustRules } from "./post-rules.ts";
import { simhash64 } from "./similar.ts";
import { ownerPhraseHits, textRules } from "./text-rules.ts";
import type { CheckFacts, CheckOutput, PostFields, RuleResult } from "./types.ts";

export * from "./types.ts";
export { LIMITS, titleLocationKey } from "./post-rules.ts";
export { looksLikeContractJob, projectTotalUsd } from "./pay.ts";
export { hamming, lookalikeOf, simhash64 } from "./similar.ts";
export { parseLink } from "./links.ts";
export { FX_AS_OF } from "./money.ts";
export { nextState, type PostEvent, type PostState, type Transition } from "./state.ts";

/** Stored on each revision (`self_post_revisions.checks_version`). Bump on any rule or list change. */
export const CHECKS_VERSION = 1;

/** The rules a poster may turn from refuse into review (phrase-based only; structural refusals stay hard). */
export const REVIEWABLE_RULES: readonly string[] = ["M1", "M2", "M3", "M7", "PJ1", "PJ3", "PJ4", "PJ7", "PJ8", "PJ9", "PJ10", "PB3", "OWNER"];

export function postText(f: PostFields): string {
  return [f.title, f.description, f.pay?.note, f.budget?.note, f.benefitsLine].filter((x) => typeof x === "string" && x.trim()).join("\n");
}

export function runChecks(fields: PostFields, facts: CheckFacts): CheckOutput {
  const f = fields;
  const asked = new Set((f.reviewRequest?.rules ?? []).filter((r) => REVIEWABLE_RULES.includes(r)));
  const reviewRequested = (rule: string) => asked.has(rule);
  const text = postText(f);
  const results: RuleResult[] = [];

  results.push(...structureRules(f, linkCount(f.description ?? ""), facts.poster.kind));

  // Pay / budget.
  if (f.kind === "role") results.push(...rolePayRules(f), payLawRules(f, textViews(text).plain));
  else results.push(...projectBudgetRules(f, facts.poster));

  // Links.
  const applyUrl = typeof f.apply?.url === "string" && f.apply.url.trim() ? f.apply.url.trim() : undefined;
  const applyEmail = typeof f.apply?.email === "string" && f.apply.email.trim() ? f.apply.email.trim() : undefined;
  // Links are read in every free-text field (pay note, budget note, benefits line too), not only the description.
  const freeText = [f.description, f.pay?.note, f.budget?.note, f.benefitsLine].filter((x) => typeof x === "string" && x.trim()).join("\n");
  const links = linkRules({ applyUrl, description: freeText, domain: facts.poster.domain, displayName: facts.poster.displayName, fetch: applyUrl ? facts.applyFetch : undefined });
  results.push(...links.results);
  results.push(emailRule({ email: applyEmail, posterKind: facts.poster.kind, domain: facts.poster.domain, provenEmail: facts.poster.provenEmail, facts: facts.applyEmail }));

  // Text.
  const textResults = textRules({ kind: f.kind, text, description: f.description ?? "", payInBaitBand: f.kind === "role" && rolePayBait(f), reviewRequested });
  results.push(...textResults);

  // A9 page content: the apply page's text goes through M1-M5 (the off-site half of a clean-looking post).
  if (applyUrl && typeof facts.applyFetch?.pageText === "string" && facts.applyFetch.pageText.trim()) {
    const page = textRules({ kind: f.kind, text: facts.applyFetch.pageText, description: facts.applyFetch.pageText, payInBaitBand: false, reviewRequested: () => false })
      .filter((r) => ["M1", "M2", "M3", "M4", "M5", "M6", "PJ3", "PJ7", "PJ8"].includes(r.rule) && r.outcome !== "pass");
    if (page.length) {
      const a9 = results.find((r) => r.rule === "A9")!;
      a9.outcome = "flag";
      a9.evidence.push(...page.flatMap((r) => r.evidence.map((e) => ({ ...e, detail: `apply page ${r.rule}: ${e.detail}` }))));
    }
  }

  // Owner phrase rules (self_post_rules kind=phrase).
  const ownerPhrases = (facts.ownerRules ?? []).filter((r) => r.kind === "phrase");
  const ownerHits = ownerPhraseHits(text, ownerPhrases);
  if (ownerHits.some((h) => h.effect === "refuse")) {
    const ask = reviewRequested("OWNER");
    results.push({ rule: "OWNER", outcome: ask ? "flag" : "refuse", reviewable: true, ...(ask ? { reviewRequested: true } : {}), evidence: ownerHits.map((h) => ({ detail: `owner phrase rule (${h.effect})`, match: h.value, view: h.view })) });
  } else if (ownerHits.length) results.push({ rule: "OWNER", outcome: "flag", evidence: ownerHits.map((h) => ({ detail: "owner phrase rule (flag)", match: h.value, view: h.view })) });
  else results.push({ rule: "OWNER", outcome: "pass", evidence: [] });

  // Trust and duplicates.
  const { links: descLinks } = linksInText(freeText);
  const hosts = touchedHosts([...(applyUrl ? [applyUrl] : []), ...(facts.applyFetch?.chain ?? []), ...descLinks]);
  results.push(...trustRules({ fields: f, facts, hosts, applyEmail }));
  const simhash = simhash64(f.description ?? "");
  results.push(...duplicateRules(f, facts, simhash));

  // A poster's review request carries their note on every converted rule.
  if (f.reviewRequest?.note) for (const r of results) if (r.reviewRequested) r.evidence.push({ detail: "poster asked for a review", match: f.reviewRequest.note.slice(0, 120) });

  const outcome = results.some((r) => r.outcome === "refuse") ? "refused" : results.some((r) => r.outcome === "flag") ? "flagged" : "clean";
  return { outcome, version: CHECKS_VERSION, results, plainTextLinks: links.plainTextLinks, simhash };
}
