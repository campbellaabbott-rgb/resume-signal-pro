/**
 * Phrase rules (design §4 M1-M8, E1, Q3; §12.3 PJ1-PJ10, PB3), read over title + description + pay note.
 * Each match is judged inside its clause: a negation ("we never ask for a fee") or a context
 * that makes it someone else's data or money ("process customers' payments") cancels it.
 */
import { clauses, type TextViews, textViews, VIEW_NAMES } from "./normalize.ts";
import { context, type PhraseRule, phrasesFor } from "./phrases/index.ts";
import { payInText } from "./money.ts";
import type { Evidence, PostKind, RuleResult } from "./types.ts";

export interface Hit extends Evidence {
  id: string;
  clause: string;
}

export interface Scan {
  views: TextViews;
  clauses: Record<(typeof VIEW_NAMES)[number], string[]>;
  /** The plain view, for whole-text tests. */
  plain: string;
}

export function scanText(text: string): Scan {
  const views = textViews(text);
  const cl = {} as Scan["clauses"];
  for (const v of VIEW_NAMES) cl[v] = clauses(views[v]);
  return { views, clauses: cl, plain: views.plain };
}

interface HitOpts {
  /** A negation in the clause cancels the match. */
  negatable?: boolean;
  /** A clause that matches this is not the applicant's business (customers' data, an API to build). */
  skipClause?: (clause: string) => boolean;
}

export function findHits(scan: Scan, rule: PhraseRule, opts: HitOpts = {}): Hit[] {
  const out: Hit[] = [];
  const seen = new Set<string>();
  for (const p of phrasesFor(rule)) {
    if (seen.has(p.id)) continue;
    views: for (const v of VIEW_NAMES) {
      if (p.whole) {
        const m = p.re.exec(scan.views[v]);
        if (m) { seen.add(p.id); out.push({ id: p.id, detail: p.id, match: m[0].slice(0, 120), view: v, clause: m[0].slice(0, 240) }); break views; }
        continue;
      }
      for (const c of scan.clauses[v]) {
        const m = p.re.exec(c);
        if (!m) continue;
        if (opts.negatable && context("negation", c)) continue;
        if (!p.noSkip && opts.skipClause?.(c)) continue;
        seen.add(p.id);
        out.push({ id: p.id, detail: p.id, match: m[0].slice(0, 120), view: v, clause: c.slice(0, 240) });
        break views;
      }
    }
  }
  return out;
}

const ev = (hits: Hit[]): Evidence[] => hits.map(({ detail, match, view }) => ({ detail, match, view }));
const pass = (rule: string): RuleResult => ({ rule, outcome: "pass", evidence: [] });

/** Someone else's money or data: the job handles customers' payments, builds a payments/chat product, audits KYC. */
const THIRD_PARTY = /\b(?:customers?'?|clients?'?|users?'?|guests?'?|patients?'?|members'?|merchants?'?|vendors?'?|suppliers?'?|employees?'?|staff|players?'?|traders?'?|buyers?'?|sellers?'?|account holders|cardholders|payees?|our (?:platform|app|product|exchange)|api|apis|bot|bots|integration|integrations|sdk|webhooks?|backend|pipeline|ledger|reconcil\w*|compliance|aml|kyc analyst|fraud (?:team|detection|prevention|analyst)|clientes|kunden|klanten|usuarios|utilisateurs|pacientes|patienten)\b/;
const EMPLOYER_SIDE_CRYPTO = /\b(?:build|building|develop|developing|design|designing|implement|engineer|engineering|integrat\w+|maintain|monitor|analy[sz]\w*|audit\w*|detect\w*|support for|flows?|features?|infrastructure|smart contracts?|protocol|customers?|users?|clients?|merchants?|traders?|compliance|aml|exchange'?s?|custody|blockchain analytics)\b/;
/** The applicant's own account/home, in any locale (cancels the third-party skip). */
const YOUR_ACCOUNT = /\b(?:your|su|tu|sua|seu|ihr\w*|dein\w*|votre|ton|leur|je|jouw|uw|apne|apna|aapke|sarili(?:ng)?|iyong|inyong|nilang)\b(?:\s+\S+){0,3}\s+(?:account|bank|bankkonto|privatkonto|girokonto|konto|cuenta|conta|compte|rekening|bankrekening|gcash|upi|address|home|house|apartment|domicilio|casa|adresse|wohnung|huisadres|adres)\b|\bat home\b|\bprivatkonto\b|\bpersonal (?:bank )?account\b/;
/** An applicant obligation (cancels the employer-side crypto skip). */
const APPLICANT_MUST = /\b(?:must|need to|needs to|required to|have to|has to|minimum of|at least|before you|to begin|to start|to unlock|to activate|debe\w*|tienes que|mussen|musst|devez|moet|precisa|deve|kailangan)\b|\byour (?:own )?(?:money|funds|wallet|savings)\b/;
/** PJ10: the work is against the harm (detect, flag, block), in any locale. */
const DEFENSIVE = /\b(?:detect\w*|classif\w+|identif\w+|flag\w*|spot\w*|prevent\w*|protect\w*|defen[cs]\w+|against|block\w*|stop\w*|moderat\w*|markier\w*|erkenn\w*|detectar|deteccion|detecter|detecteren|herkennen|identificar|sinalizar|marcar|signaler|bloquear|bloquer)\b/;
/** M4: a request to the applicant, in any locale. */
const ASK = /\b(?:send\w*|provid\w*|submit\w*|includ\w*|shar(?:e|ing)|upload\w*|attach\w*|enter\w*|need\w*|requir\w*|with your|to apply|verif\w*|regist\w*|fill\w*|giv(?:e|ing)|bring|cop(?:y|ies)|scan\w*|photo\w*|confirm\w*|asap|envi\w*|proporcion\w*|adjunt\w*|necesit\w*|requerid\w*|senden|schick\w*|ubermitt\w*|benotig\w*|fournir|joindre|joignez|stuur|sturen|opsturen|inform\w*|mand\w*|bhej\w*|dein|share karein|ipadala|i-?send|kailangan|mandatory|obligatori\w*)\b|भेजें|दें|साझा|जमा करें/;

export interface TextRuleInput {
  kind: PostKind;
  /** title + description + pay note + budget note + benefits line. */
  text: string;
  description: string;
  /** Structured pay sits in the bait band (P2). */
  payInBaitBand: boolean;
  reviewRequested: (rule: string) => boolean;
}

function refuseOrReview(rule: string, hits: Hit[], input: TextRuleInput): RuleResult {
  const asked = input.reviewRequested(rule);
  return { rule, outcome: asked ? "flag" : "refuse", evidence: ev(hits), reviewable: true, ...(asked ? { reviewRequested: true } : {}) };
}

const M2_WEAK = new Set(["M2.en.deposit-check-buy", "M2.en.western-union", "M2.en.gift-card-codes", "M2.es.gift-cards", "M2.de.gift-cards", "M2.fr.gift-cards", "M2.nl.giftcards", "M2.pt.gift"]);

export function textRules(input: TextRuleInput): RuleResult[] {
  const s = scanText(input.text);
  const out: RuleResult[] = [];
  const project = input.kind === "project";

  // M1 fees asked of applicants: one → F, two distinct → R (ask-for-review).
  const m1 = findHits(s, "M1", { negatable: true, skipClause: (c) => THIRD_PARTY.test(c) && !/\b(?:you|your|applicants?|candidates?)\b/.test(c) });
  // Two or more separate fee asks refuse; several phrases inside ONE sentence are one ask (flag).
  const m1Asks = new Set(m1.map((h) => h.clause.replace(/[^\p{L}]+/gu, "").slice(0, 60))).size;
  out.push(m1Asks >= 2 ? refuseOrReview("M1", m1, input) : m1.length ? { rule: "M1", outcome: "flag", evidence: ev(m1) } : pass("M1"));

  // M2 money mule / reshipping / fake cheque → R (ask-for-review); weak-only signals → F.
  const m2 = findHits(s, "M2", { negatable: true, skipClause: (c) => THIRD_PARTY.test(c) && !YOUR_ACCOUNT.test(c) });
  const m2strong = m2.filter((h) => !M2_WEAK.has(h.id));
  out.push(m2strong.length ? refuseOrReview("M2", m2, input) : m2.length ? { rule: "M2", outcome: "flag", evidence: ev(m2) } : pass("M2"));

  // M3 crypto asked of the applicant → F; with M1 or M2 → R.
  const m3 = findHits(s, "M3", { negatable: true, skipClause: (c) => EMPLOYER_SIDE_CRYPTO.test(c) && !APPLICANT_MUST.test(c) });
  out.push(!m3.length ? pass("M3") : (m1.length || m2strong.length) ? refuseOrReview("M3", m3, input) : { rule: "M3", outcome: "flag", evidence: ev(m3) });

  // M4 personal data with the application → F.
  const m4 = findHits(s, "M4", { negatable: true, skipClause: (c) => context("afterHire", c) || !ASK.test(c) });
  out.push(m4.length ? { rule: "M4", outcome: "flag", evidence: ev(m4) } : pass("M4"));

  // M5 (and PJ5) contact off-platform in the text → F.
  const m5 = findHits(s, "M5", { negatable: true, skipClause: (c) => THIRD_PARTY.test(c) });
  out.push(m5.length ? { rule: "M5", outcome: "flag", evidence: ev(m5) } : pass("M5"));

  // M6 MLM → F.
  const m6 = findHits(s, "M6", { negatable: true });
  out.push(m6.length ? { rule: "M6", outcome: "flag", evidence: ev(m6) } : pass("M6"));

  // P5 commission-only → F. "Unlimited earning" next to a stated base salary is ordinary sales copy.
  const p5 = findHits(s, "P5", { negatable: true }).filter((h) => /commission|no-base|boss/.test(h.id) || !context("onTop", s.plain));
  out.push(p5.length ? { rule: "P5", outcome: "flag", evidence: ev(p5) } : pass("P5"));

  // M7 adult/illegal: explicit → R (ask-for-review), ambiguous → F.
  const m7x = findHits(s, "M7x");
  const m7a = findHits(s, "M7a", { negatable: true });
  out.push(m7x.length ? refuseOrReview("M7", [...m7x, ...m7a], input) : m7a.length ? { rule: "M7", outcome: "flag", evidence: ev(m7a) } : pass("M7"));

  // M8 work-from-home + no experience + bait pay → F.
  const wfh = findHits(s, "M8wfh");
  const easy = findHits(s, "M8easy", { negatable: true });
  const textPay = payInText(s.plain).filter((p) =>
    (p.period === "hour" && p.usd >= 75) || (p.period === "day" && p.usd >= 250) || (p.period === "week" && p.usd >= 1200) || (p.period === "month" && p.usd >= 6000)
  );
  const hugePay = payInText(s.plain).filter((p) => (p.period === "day" && p.usd >= 500) || (p.period === "week" && p.usd >= 2500) || (p.period === "hour" && p.usd >= 150));
  const m8 = wfh.length > 0 && ((easy.length > 0 && (textPay.length > 0 || input.payInBaitBand)) || hugePay.length > 0);
  out.push(m8 ? { rule: "M8", outcome: "flag", evidence: [...ev(wfh), ...ev(easy), ...textPay.map((p) => ({ detail: "M8.pay", match: p.phrase }))] } : pass("M8"));

  // E1 discrimination → F, never R (some are lawful occupational requirements; the owner decides).
  const e1 = findHits(s, "E1", { skipClause: (c) => context("eeo", c) });
  out.push(e1.length ? { rule: "E1", outcome: "flag", evidence: ev(e1) } : pass("E1"));

  // Q3 says nothing about the work → F.
  const hasDuty = context("duty", s.plain);
  out.push(hasDuty ? pass("Q3") : { rule: "Q3", outcome: "flag", evidence: [{ detail: "Q3.no-duties" }] });

  // PJ1 unpaid test tasks (roles too: an unpaid "trial shift" is the same ask).
  const pj1x = findHits(s, "PJ1x", { negatable: false, skipClause: (c) => /\b(?:not|never|no)\b[^.]{0,20}\bunpaid\b/.test(c) });
  const pj1 = findHits(s, "PJ1", { skipClause: (c) => context("paidTest", c) || context("negation", c) });
  out.push(pj1x.length ? refuseOrReview("PJ1", pj1x, input) : pj1.length && project ? { rule: "PJ1", outcome: "flag", evidence: ev(pj1) } : pass("PJ1"));

  // PJ2 spec work / contests → F (projects).
  const pj2 = project ? findHits(s, "PJ2", { negatable: true }) : [];
  out.push(pj2.length ? { rule: "PJ2", outcome: "flag", evidence: ev(pj2) } : pass("PJ2"));

  // PJ3 pay to apply → R (both kinds).
  const pj3 = findHits(s, "PJ3", { negatable: true });
  out.push(pj3.length ? refuseOrReview("PJ3", pj3, input) : pass("PJ3"));

  // PJ4 crypto pay (projects) → F; with a deposit/top-up → R.
  const pj4 = project ? findHits(s, "PJ4", { negatable: true, skipClause: (c) => EMPLOYER_SIDE_CRYPTO.test(c) && !/\b(?:paid|pay|payment|budget|reward)\b/.test(c) }) : [];
  const pj4x = project ? findHits(s, "PJ4x", { negatable: true, skipClause: (c) => EMPLOYER_SIDE_CRYPTO.test(c) && !/\byour\b/.test(c) }) : [];
  out.push(pj4.length && pj4x.length ? refuseOrReview("PJ4", [...pj4, ...pj4x], input) : pj4.length ? { rule: "PJ4", outcome: "flag", evidence: ev(pj4) } : pass("PJ4"));

  // PJ6 NDA-gated bait (projects): the NDA hides the work and the brief names none.
  if (project) {
    const pj6 = findHits(s, "PJ6");
    const rest = s.clauses.plain.filter((c) => !/\b(?:nda|non[- ]disclosure|confidentiality)\b/.test(c)).join(" ");
    const thin = input.description.trim().length < 300 || !context("duty", rest);
    out.push(pj6.length && thin ? { rule: "PJ6", outcome: "flag", evidence: ev(pj6) } : pass("PJ6"));
  }

  // PJ7 account rental / identity use → R (both kinds).
  const pj7 = findHits(s, "PJ7", { negatable: true });
  out.push(pj7.length ? refuseOrReview("PJ7", pj7, input) : pass("PJ7"));

  // PJ8 task-and-recharge → R (both kinds: the IC3 "task" job scam is posted as a role too).
  const pj8 = findHits(s, "PJ8", { negatable: true, skipClause: (c) => THIRD_PARTY.test(c) && !/\byour (?:own )?(?:account|balance|wallet)\b/.test(c) });
  out.push(pj8.length ? refuseOrReview("PJ8", pj8, input) : pass("PJ8"));

  // PJ9 academic dishonesty → R.
  const pj9 = findHits(s, "PJ9");
  out.push(pj9.length ? refuseOrReview("PJ9", pj9, input) : pass("PJ9"));

  // PJ10 unlawful AI work: explicit → R, ambiguous → F unless consent / public data / detection is stated.
  const pj10x = findHits(s, "PJ10x", { skipClause: (c) => DEFENSIVE.test(c) && !/\bwithout (?:their |her |his )?(?:consent|permission)\b|\bsin (?:su )?consentimiento\b|\bohne (?:zustimmung|einwilligung)\b/.test(c) });
  // Ambiguous AI work: consent, public/own data or a detection purpose stated anywhere in the brief clears the flag.
  const pj10a = context("permitted", s.plain) ? [] : findHits(s, "PJ10a", { skipClause: (c) => context("permitted", c) });
  out.push(pj10x.length ? refuseOrReview("PJ10", [...pj10x, ...pj10a], input) : pj10a.length ? { rule: "PJ10", outcome: "flag", evidence: ev(pj10a) } : pass("PJ10"));

  // PB3 no money: equity/revenue share only, paid later, exposure → R (ask-for-review).
  const pb3 = findHits(s, "PB3", { skipClause: (c) => context("onTop", c) || context("negation", c) });
  out.push(pb3.length ? refuseOrReview("PB3", pb3, input) : pass("PB3"));

  return out;
}

/** Owner phrase rules (`self_post_rules` kind=phrase): a folded substring in any view. */
export function ownerPhraseHits(text: string, phrases: Array<{ value: string; effect: "refuse" | "flag" }>): Array<{ value: string; effect: "refuse" | "flag"; view: string }> {
  if (!phrases.length) return [];
  const v = textViews(text);
  const out: Array<{ value: string; effect: "refuse" | "flag"; view: string }> = [];
  for (const p of phrases) {
    const needle = textViews(p.value).plain;
    if (!needle) continue;
    // A one-word needle of 6+ letters is also looked for with the text's spaces taken out ("Quantum G a i n").
    const joined = !/\s/.test(needle) && needle.length >= 6;
    for (const name of VIEW_NAMES) {
      if (v[name].includes(needle) || (joined && v[name].replace(/\s+/g, "").includes(needle))) { out.push({ ...p, view: name }); break; }
    }
  }
  return out;
}
