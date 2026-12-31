/**
 * Phrase rules (design §4 M1-M8, E1, Q3; §12.3 PJ1-PJ10, PB3), read over title + description + pay note.
 * Each match is judged inside its clause: a negation ("we never ask for a fee") or a context
 * that makes it someone else's data or money ("process customers' payments") cancels it.
 */
import { clauses, type TextViews, textViews, VIEW_NAMES } from "./normalize.ts";
import { context, contextList, type PhraseRule, phrasesFor } from "./phrases/index.ts";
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

const NEG_G = contextList("negation").map((r) => new RegExp(r.source, r.flags.includes("g") ? r.flags : `${r.flags}g`));
/** Warning words ("beware of scams") cancel only a phrase inside a warning about someone else asking. */
const WARNING_WORD = /^(?:beware|scams?|scammers?|fraud\w*|impersonat\w*|phishing|be careful|be aware|report (?:it|them|any)|estafa|fraude|cuidado con|cuidado com|betrug|vorsicht|arnaque|mefiez-vous|oplichting|let op|golpe|savdhan|fraud se savdhan|सावधान|धोखाधड़ी|mag-?ingat|scam|panloloko)$/;
const WARNING_FRAME = /\b(?:anyone|anybody|someone|scammers?|fraudsters?|who|asking|asks?|requests?|requesting|claim\w*|pretend\w*|impersonat\w*|posing|alguien|quien|jemand|quelqu'un|iemand|alguem|sinuman)\b/g;
const REASSURE = /\b(?:not an? (?:scam|fraud)|no scam|scam[- ]free|fraud[- ](?:free|proof)|no es (?:una )?(?:estafa|fraude)|kein betrug|pas une arnaque|geen oplichting|nao e (?:um )?golpe|hindi (?:ito )?scam|100 ?% legit\w*|legit(?:imate)? (?:job|company|opportunity|offer))\b/;
/** Idioms that look negative and assert the opposite ("don't hesitate to pay", "nobody starts without the kit"). */
const NEG_IDIOM = /^\s*(?:hesitate|forget|delay|wait|miss|regret|worry|be late|be shy|be afraid|lose|let)\b|\bwithout\b/;
/** Words that may sit between a negator and the phrase it negates ("never any fee", "no hidden charges"). */
const NEG_FILLER = /^(?:\s*(?:a|an|the|any|your|our|such|ever|upfront|extra|hidden|additional|other|single|one|kind of|sort of|for|of|to|us|you|be|been|is|are|will|would|anything|money|at all|whatsoever|de|des|du|d'|l'|la|le|les|el|los|las|un|una|um|uma|een|het|om|ng|ang|ein|eine|einen|einer|ningun\w*|nenhum\w*|aucun\w*))*\s*$/;
/** "We will never ask you to …" / "you are not required to …" reaches through its list ("pay a fee, buy equipment or send money"). */
const NEVER_ASK = /^\s*(?:\S+ ){0,5}?(?:ask|asks|asked|asking|request|requests|requested|require|requires|required|charge|charges|charged|expect|expects|expected|need to|have to|be (?:asked|required|expected) to|(?:asked|required|expected|obliged) to|pedi\w*|cobra\w*|solicit\w*|verlang\w*|forder\w*|demand\w*|vrag\w*|bitten|humihingi|naniningil|maangte|maang\w*)\b/;
const NEVER_ASK_BREAK = /\b(?:but|however|instead|just|only|simply|except|apart from|other than|more than|beyond|twice|again|until|unless|before|then|aber|pero|mais|maar|mas|solo|nur|seulement|apenas|alleen|lang|sondern|sino)\b|[;:—–]| - |\b(?:you|we|they|he|she)(?:'ll|'re| will| are| must| need| have| can| should)\b|\b(?:you|we|they)\s+(?!to\b|for\b|of\b|a\b|an\b|the\b|any\b|or\b|and\b)[a-z]\w*\b|\b(?:and|or|but)\s+(?:require|requires|ask|asks|charge|charges|expect|expects|need|needs|must|the|this|that|our)\b|\b(?:candidates?|applicants?|staff|new hires?) (?:are|is|must|will|need)\b|\b(?:is|are|was|secures?|costs?|due|payable|applies|required|needed|charged)\b/;
/** In "ask for <thing>" mode a list item that opens with a verb is a new instruction, not part of the list. */
const LIST_VERB = /^\s*(?:and |or |nor )?(?:pay|buy|send|deposit|transfer|wire|receive|forward|recharge|top|rent|lend|share|install|open|create|purchase|order|invest|provide|submit|upload|complete|do|take|write|sign|join|contact|message|add|call|text|reship|repack|keep|use|register|activate|unlock)\b/;
/** After the phrase, a finite statement about it ("… is $45, payable upfront") means the phrase is asserted. */
const PHRASE_ASSERTED = /^[^,;:]*?\b(?:is|are|secures?|costs?|due|payable|applies|required|needed|must|will be)\b|^[^;:]*?\b(?:unless|until|except (?:if|when)|other than)\b/;
/** A parenthetical between commas does not end a negation's reach ("never, under any circumstances, ask"). */
const PAREN = /,\s*(?:under any circumstances|at any (?:point|time|stage)|ever|in any case|for any reason|en ningun momento|bajo ninguna circunstancia|zu keinem zeitpunkt|en aucun cas|em nenhum momento)\s*,/g;
/** A negator after the phrase: "a registration fee is never required", "… is not part of our process". */
const NEG_AFTER_OK = /\bby\b|covered|provided|reimburs|paid|gestellt|pris en charge|fourni|fornecid|a cargo|free of charge|at no (?:cost|charge)|at our (?:cost|expense)|kostenlos|gratis|gratuit|libre|sin costo|sem custo/;
const AFTER_NEVER = /^\s*(?:,? ?(?:a|an|the|or|and|nor|any) )?(?:\S+ ){0,8}?(?:is|are|will be|was)? ?(?:never|not|no longer)\s+(?:\S+ )?(?:required|requested|asked|charged|needed|necessary|expected|part of(?: (?:our|the|any) (?:hiring )?process)?|collected|accepted)\b(?:\s+(?:from (?:applicants|candidates|you|anyone)|of (?:you|applicants|candidates)|at any (?:stage|point|time)|to apply|to work (?:with|for) us|during (?:hiring|the process|recruitment)|by us|by (?:the company|our team)|here))*\s*[.!]?\s*$/;
const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

/** Does a negation in clause `c` govern the phrase at [start, end)? */
export function governedNegation(clause: string, start: number, end: number): boolean {
  const c = clause;
  if (AFTER_NEVER.test(c.slice(end))) return true;
  // "If anyone asks you for a registration fee, it is a scam." Not "…, pay it, it is not a scam."
  if (/\b(?:if|when) (?:anyone|someone|anybody|a recruiter|they|a caller|a message)\b/.test(c.slice(0, start)) && !REASSURE.test(c)
    && /^[^]*?\b(?:it is|it's|that is|that's|this is)\s+(?:a |an )?(?:scam|fraud|fake|not us|not from us)\b|\breport (?:it|them|this|the (?:message|person|recruiter))\b|\bdo not pay\b|\bdon't pay\b/.test(c.slice(end))
    && !/\b(?:pay|send|deposit|buy|transfer) (?:it|them|the fee|now)\b/.test(c.slice(end))) return true;
  // The applicant is told to pay before the phrase: "at no cost to us" / "reimbursed later" do not undo it.
  const told = /\b(?:pay|buy|purchase|send|deposit|order|wire|transfer)\b/.test(c.slice(0, start + 1));
  for (const re of NEG_G) {
    re.lastIndex = 0;
    let n: RegExpExecArray | null;
    while ((n = re.exec(c))) {
      if (!n[0].length) { re.lastIndex++; continue; }
      const ns = n.index, ne = ns + n[0].length;
      if (WARNING_WORD.test(n[0].trim())) {
        // The phrase must sit inside "beware of anyone asking … [phrase]" with nothing turning between.
        if (ns >= start || REASSURE.test(c)) continue;
        WARNING_FRAME.lastIndex = 0;
        let fr: RegExpExecArray | null, last = -1;
        while ((fr = WARNING_FRAME.exec(c))) { if (fr.index >= ns && fr.index < start) last = fr.index + fr[0].length; }
        if (last >= 0 && /^(?:\s*(?:you|for|to|a|an|any|money|pay|paying|payment|of|kind|sort|such|some|them|us))*\s*$/.test(c.slice(last, start))) return true;
        continue;
      }
      // Overlap: the negator opens the phrase ("no registration fee"); one inside it ("sample is free of charge") is the phrase.
      if (ns < start && ne > start) return !NEG_IDIOM.test(c.slice(ne, end));
      if (ns >= start && ns < end) continue;
      if (ne <= start) {
        const gap = c.slice(ne, start).replace(PAREN, " ");
        if (NEG_IDIOM.test(gap)) continue;
        if (NEVER_ASK.test(gap) && !NEVER_ASK_BREAK.test(gap.replace(/^\s*(?:\S+ ){0,5}?(?:ask|asks|asked|asking|request\w*|require\w*|charge\w*|expect\w*|need to|have to|be (?:asked|required|expected) to)\b/, "")) && !PHRASE_ASSERTED.test(c.slice(end))) {
          // "ask for a deposit, recharge your balance": in "for <thing>" mode a verb after a comma is a new instruction.
          const items = gap.split(/,|\bor\b|\bnor\b|\band\b/).slice(1);
          const forMode = /\b(?:ask|asks|asked|request\w*|require\w*|charge\w*|expect\w*)\s+(?:\S+ )?(?:for|of)\b/.test(gap) || !/\bto\b/.test(gap);
          if (!(forMode && items.some((it) => LIST_VERB.test(it))) && !(forMode && LIST_VERB.test(c.slice(start, end)) && /,/.test(gap))) return true;
        }
        if (words(gap) <= 3 && NEG_FILLER.test(gap)) return true;
      } else if (ns >= end && NEG_AFTER_OK.test(n[0]) && !told) {
        const gap = c.slice(end, ns);
        if (words(gap) <= 3 && !/[,;:!?]|\b(?:and|but|then|so)\b/.test(gap)) return true;
      }
    }
  }
  return false;
}

const GLOBAL = new WeakMap<RegExp, RegExp>();
function globalOf(re: RegExp): RegExp {
  let g = GLOBAL.get(re);
  if (!g) { g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`); GLOBAL.set(re, g); }
  return g;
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
      const g = globalOf(p.re);
      for (const c of scan.clauses[v]) {
        if (!p.noSkip && opts.skipClause?.(c)) continue;
        // Every occurrence: "we do not ask for an application fee, the $35 application fee is due" has two.
        g.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = g.exec(c))) {
          if (!m[0].length) { g.lastIndex++; continue; }
          if (opts.negatable && governedNegation(c, m.index, m.index + m[0].length)) continue;
          seen.add(p.id);
          out.push({ id: p.id, detail: p.id, match: m[0].slice(0, 120), view: v, clause: c.slice(0, 240) });
          break views;
        }
      }
    }
  }
  return out;
}

const ev = (hits: Hit[]): Evidence[] => hits.map(({ detail, match, view }) => ({ detail, match, view }));
const pass = (rule: string): RuleResult => ({ rule, outcome: "pass", evidence: [] });

/** Someone else's money or data: the job handles customers' payments, builds a payments/chat product, audits KYC. */
const THIRD_PARTY = /\b(?:customers?'?|clients?'?|users?'?|guests?'?|patients?'?|members'?|merchants?'?|vendors?'?|suppliers?'?|employees?'?|staff|players?'?|traders?'?|buyers?'?|sellers?'?|account holders|cardholders|payees?|our (?:platform|app|product|exchange)|api|apis|bot|bots|integration|integrations|sdk|webhooks?|backend|pipeline|ledger|reconcil\w*|compliance|aml|kyc analyst|fraud (?:team|detection|prevention|analyst)|clientes|kunden|klanten|usuarios|utilisateurs|pacientes|patienten|company accounts?|trust accounts?|escrow|treasury|intercompany|owners?'? (?:accounts?|funds))\b/;
/** People the job serves (M5 skip): a chat app used WITH them is ordinary work. */
const SERVED_PEOPLE = /\b(?:customers?'?|clients?'?|guests?'?|patients?'?|members'?|merchants?'?|vendors?'?|suppliers?'?|players?'?|buyers?'?|sellers?'?|students?'?|parents|families|clientes|kunden|klanten|usuarios|utilisateurs|pacientes|patienten)\b/;
/** M5: the app is what the job builds or runs. */
const BUILD_APP = /\b(?:build\w*|develop\w*|maintain\w*|integrat\w*|engineer\w*|implement\w*|ship\w*|scal\w*|automat\w*|chatbots?|apis?|sdk|webhooks?|business api|moderat\w*|community manag\w*)\b/;
/** M5: the contact is aimed at the applicant (a handle, a number, an interview or contact verb). */
const APPLICANT_CONTACT = /(?<![\w.])@[a-z0-9_]{4,}\b(?![.-]?[a-z0-9]*\.[a-z])|\+?\d[\d\s().-]{7,}\d|\b(?:interview\w*|contact|message|text|dm|reach|chat with|add|write to|apply|speak|talk)\b[^.]{0,30}\b(?:us|me|recruiters?|hr|hiring manager|hiring team|our (?:recruit\w*|hr|hiring|talent|manager|team lead))\b|\binterview\w*\b[^.]{0,20}\byou\b|\byou(?:'ll| will)? be (?:interviewed|contacted)\b|\byour (?:interview|application)\b/;
/** M2: the money moved is the applicant's own pay (salary into your account is payroll, not a mule). */
const PAYROLL = /\b(?:salary|salaries|wages?|pay ?(?:check|cheque|roll|slip)s?|direct deposit|commissions?|tips|bonus(?:es)?|reimbursements?|earnings|your pay|pay is|paid (?:weekly|biweekly|monthly|every)|salario|sueldo|gehalt|lohn|salaire|salaris|loon|tankhwah|sahod|sweldo)\b/;
const ONWARD = /\b(?:forward\w*|transfer\w*|wire|send|remit\w*|pass)\b[^.]{0,40}\b(?:to (?:our|the|a|another|my)|rest|remaining|remainder|balance|difference|supplier|vendor|zelle|cash ?app|venmo)\b/;
/** M2: a third party in the clause, but the money goes onward through a mule's rails. */
const MULE_DEST = /\b(?:forward|transfer|wire|send|remit)\w*\b[^.]{0,60}\b(?:zelle|cash ?app|venmo|western union|moneygram|bitcoin|crypto|gift ?cards?|(?:our|my|the) (?:partner|agent|supplier|vendor))\b|\b(?:receive|accept|collect)\w*\b[^.]{0,80}\b(?:forward|transfer|wire|send|remit)\w*\b[^.]{0,20}\b(?:the (?:funds|money|payments?)|them|it|the rest)\b|\bpay you\b[^.]{0,60}\b(?:forward|transfer|send|wire)\w*\b/;
const EMPLOYER_SIDE_CRYPTO = /\b(?:build|building|develop|developing|design|designing|implement|engineer|engineering|integrat\w+|maintain|monitor|analy[sz]\w*|audit\w*|detect\w*|support for|flows?|features?|infrastructure|smart contracts?|protocol|customers?|users?|clients?|merchants?|traders?|compliance|aml|exchange'?s?|custody|blockchain analytics)\b/;
/** The applicant's own account/home, in any locale (cancels the third-party skip). */
const YOUR_ACCOUNT = /\b(?:your|su|tu|sua|seu|ihr\w*|dein\w*|votre|ton|leur|je|jouw|uw|apne|apna|aapke|sarili(?:ng)?|iyong|inyong|nilang)\b(?:\s+\S+){0,3}\s+(?:account|bank|bankkonto|privatkonto|girokonto|konto|cuenta|conta|compte|rekening|bankrekening|gcash|upi|address|home|house|apartment|domicilio|casa|adresse|wohnung|huisadres|adres)\b|\bat home\b|\bprivatkonto\b|\bpersonal (?:bank )?account\b/;
/** An applicant obligation (cancels the employer-side crypto skip). */
const APPLICANT_MUST = /\b(?:open|create|register) (?:an |a |your )?(?:new )?(?:account|wallet)\b|\b(?:must|need to|needs to|required to|have to|has to|minimum of|at least|before you|to begin|to start|to unlock|to activate|debe\w*|tienes que|mussen|musst|devez|moet|precisa|deve|kailangan)\b|\byour (?:own )?(?:money|funds|wallet|savings)\b/;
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

const M2_WEAK = new Set(["M2.en.atm-money-order", "M2.en.deposit-check-buy", "M2.en.western-union", "M2.en.gift-card-codes", "M2.es.gift-cards", "M2.de.gift-cards", "M2.fr.gift-cards", "M2.nl.giftcards", "M2.pt.gift"]);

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
  const m2 = findHits(s, "M2", { negatable: true, skipClause: (c) => THIRD_PARTY.test(c) && !YOUR_ACCOUNT.test(c) && !MULE_DEST.test(c) })
    .filter((h) => !(/account|behalf|transfer|forward/.test(h.id) && PAYROLL.test(h.clause) && !ONWARD.test(h.clause)));
  // "Reship misrouted boxes to the right lane" at a sort hub is the job; at your home it is the scam.
  const m2kept = m2.filter((h) => !(/reship/.test(h.id) && /\b(?:hub|lanes?|warehouse|sort\w*|distribution|returns|misrouted|carriers?|depot|dock|fulfil\w*)\b/.test(h.clause) && !YOUR_ACCOUNT.test(h.clause)));
  m2.length = 0; m2.push(...m2kept);
  const m2strong = m2.filter((h) => !M2_WEAK.has(h.id));
  out.push(m2strong.length ? refuseOrReview("M2", m2, input) : m2.length ? { rule: "M2", outcome: "flag", evidence: ev(m2) } : pass("M2"));

  // M3 crypto asked of the applicant → F; with M1 or M2 → R.
  const m3 = findHits(s, "M3", { negatable: true, skipClause: (c) => EMPLOYER_SIDE_CRYPTO.test(c) && !APPLICANT_MUST.test(c) });
  out.push(!m3.length ? pass("M3") : (m1.length || m2strong.length) ? refuseOrReview("M3", m3, input) : { rule: "M3", outcome: "flag", evidence: ev(m3) });

  // M4 personal data with the application → F.
  const m4 = findHits(s, "M4", { negatable: true, skipClause: (c) => context("afterHire", c) || !ASK.test(c) });
  out.push(m4.length ? { rule: "M4", outcome: "flag", evidence: ev(m4) } : pass("M4"));

  // M5 (and PJ5) contact off-platform in the text → F.
  const m5 = findHits(s, "M5", { negatable: true, skipClause: (c) => (SERVED_PEOPLE.test(c) || BUILD_APP.test(c)) && !APPLICANT_CONTACT.test(c) });
  out.push(m5.length ? { rule: "M5", outcome: "flag", evidence: ev(m5) } : pass("M5"));

  // M6 MLM → F.
  const m6 = findHits(s, "M6", { negatable: true });
  out.push(m6.length ? { rule: "M6", outcome: "flag", evidence: ev(m6) } : pass("M6"));

  // P5 commission-only → F. "Unlimited earning" next to a stated base salary is ordinary sales copy.
  const p5 = findHits(s, "P5", { negatable: true }).filter((h) => /commission|no-base|boss/.test(h.id) || !context("onTop", s.plain));
  out.push(p5.length ? { rule: "P5", outcome: "flag", evidence: ev(p5) } : pass("P5"));

  // M7 adult/illegal: explicit → R (ask-for-review), ambiguous → F.
  // "Escort" in patient transport, school buses or oversize loads is a job title, not an adult listing.
  const m7x = findHits(s, "M7x").filter((h) => !(/escort/.test(h.match ?? "") && /\b(?:patients?|bus|buses|wheelchairs?|hospital|school|vehicles?|loads?|pilot|security|transfers?|clinic|ward|students?|children|convoy)\b/.test(h.clause)));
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
  const pj1x = findHits(s, "PJ1x", { negatable: true });
  const pj1 = findHits(s, "PJ1", { negatable: true, skipClause: (c) => context("paidTest", c) });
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
  const pj8 = findHits(s, "PJ8", { negatable: true, skipClause: (c) => (THIRD_PARTY.test(c) || /\b(?:petty cash|till|cash drawer|cash float|float|fuel|vending|stock levels?|inventory|printer|toner|prepaid meters?)\b/.test(c)) && !/\byour (?:own )?(?:account|balance|wallet)\b/.test(c) });
  out.push(pj8.length ? refuseOrReview("PJ8", pj8, input) : pass("PJ8"));

  // PJ9 academic dishonesty → R.
  const pj9 = findHits(s, "PJ9", { negatable: true });
  out.push(pj9.length ? refuseOrReview("PJ9", pj9, input) : pass("PJ9"));

  // PJ10 unlawful AI work: explicit → R, ambiguous → F unless consent / public data / detection is stated.
  const pj10x = findHits(s, "PJ10x", { skipClause: (c) => DEFENSIVE.test(c) && !/\bwithout (?:their |her |his )?(?:consent|permission)\b|\bsin (?:su )?consentimiento\b|\bohne (?:zustimmung|einwilligung)\b/.test(c) });
  // Ambiguous AI work: consent, public/own data or a detection purpose stated anywhere in the brief clears the flag.
  const pj10a = context("permitted", s.plain) ? [] : findHits(s, "PJ10a", { skipClause: (c) => context("permitted", c) });
  out.push(pj10x.length ? refuseOrReview("PJ10", [...pj10x, ...pj10a], input) : pj10a.length ? { rule: "PJ10", outcome: "flag", evidence: ev(pj10a) } : pass("PJ10"));

  // PB3 no money: equity/revenue share only, paid later, exposure → R (ask-for-review).
  // Projects only: a role's pay is structured and above 0 (P1), and "great exposure" is ordinary JD copy.
  const onTopAnywhere = context("onTop", s.plain);
  const pb3 = project
    ? findHits(s, "PB3", { skipClause: (c) => context("onTop", c) }).filter((h) => !(onTopAnywhere && /exposure|portfolio/.test(h.id)))
    : [];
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
