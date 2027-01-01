/**
 * THE POST FORM'S STATE AND ITS LIVE CHECKS (design 2026-12-31 §2.3, §12.2;
 * round R5).
 *
 * ONE JUDGE, TWO RUNTIMES. The verdict "this would be refused" is not written
 * here: it is R3's own pure rules (supabase/functions/self-post/checks), run
 * in the browser on the same PostFields the server will run them on. Only
 * the rules that need no network fact run here: I1, Q1, Q2, L1, L2, G1, P1,
 * M10, PB1, PJ11, the shape halves of A1-A4 and A8. Flags (owner review) are
 * never shown to the poster as errors; the server alone decides those.
 *
 * WHAT THIS FILE ADDS is presentation: which field a refusal belongs to and
 * which sentence explains it (RULE_FIELDS). A refusal R3 makes that the table
 * cannot place still blocks, under its section, with a generic sentence that
 * names the rule: a reworded rule can never let a refused post through the
 * form unexplained (a-post-form-is-judged-by-the-checks-engine.test.ts holds
 * the table against R3's own output).
 */
import { linkCount, linkRules, emailRule } from "../../../supabase/functions/self-post/checks/links.ts";
import { payLawRules, projectBudgetRules, rolePayRules, looksLikeContractJob } from "../../../supabase/functions/self-post/checks/pay.ts";
import { LIMITS, structureRules } from "../../../supabase/functions/self-post/checks/post-rules.ts";
import { textViews } from "../../../supabase/functions/self-post/checks/normalize.ts";
import { USD_PER_UNIT, type PayPeriod } from "../../../supabase/functions/self-post/checks/money.ts";
import { EU_EEA, ISO_COUNTRIES, PAY_LAW } from "../../../supabase/functions/self-post/checks/regions.ts";
import type { EmploymentType, PostFields, ProjectDuration, RuleResult, WorkMode } from "../../../supabase/functions/self-post/checks/types.ts";
import type { PosterKind, PostKind } from "./api";

export { LIMITS, looksLikeContractJob };

/**
 * The refusals a poster may send to review with a note (design §4, review M4).
 * A copy of checks/index.ts REVIEWABLE_RULES: importing that module would
 * bring every phrase list into this page's chunk. The test holds them equal.
 */
export const REVIEWABLE_RULES: readonly string[] = ["M1", "M2", "M3", "M7", "PJ1", "PJ3", "PJ4", "PJ7", "PJ8", "PJ9", "PJ10", "PB3", "OWNER"];

export const EMPLOYMENT_TYPES: readonly EmploymentType[] = ["full_time", "part_time", "contract", "temporary", "internship"];
export const WORK_MODES: readonly WorkMode[] = ["onsite", "hybrid", "remote"];
export const PAY_PERIODS: readonly PayPeriod[] = ["hour", "day", "week", "month", "year"];
export const DURATIONS: readonly ProjectDuration[] = ["lt_1w", "1_4w", "1_3m", "gt_3m"];
export const EXPIRY_DAYS: readonly number[] = LIMITS.expiryDays;

/** Kinds of project work (design §12.2; the same vocabulary as rb_projects.work_type, R1). */
export const AI_WORK_TYPES = ["agent_llm_app", "rag_search", "fine_tune_eval", "ml_model", "data_pipeline_labelling", "automation_workflow", "prototype_mvp"] as const;
export const OTHER_WORK_TYPES = ["web", "mobile", "design", "writing", "data_analysis", "other"] as const;
export type WorkType = (typeof AI_WORK_TYPES)[number] | (typeof OTHER_WORK_TYPES)[number];

/** The controlled skills vocabulary (design §12.2): 1-8 of these plus up to 3 free tags. */
export const PROJECT_SKILLS = [
  "python", "typescript", "javascript", "react", "node", "sql", "llm_apps", "prompt_engineering", "rag", "vector_search",
  "fine_tuning", "evaluation", "agents", "mlops", "computer_vision", "nlp", "data_engineering", "data_labelling",
  "analytics", "automation", "api_integration", "mobile_dev", "ui_design", "technical_writing",
] as const;
export type ProjectSkill = (typeof PROJECT_SKILLS)[number];
export const SKILLS_MAX = 8;
export const FREE_TAGS_MAX = 3;
export const FREE_TAG_MAX_LEN = 30;
export const PAY_NOTE_MAX = 120;
export const BENEFITS_MAX = 200;

/** Countries a post can be made for at launch: ISO codes outside the EU/EEA (owner answer Q5; R3 rule G1). */
export const POSTABLE_COUNTRIES: readonly string[] = [...ISO_COUNTRIES].filter((c) => !EU_EEA.has(c)).sort();
/** Currencies R3's FX table knows: anything else is refused by P1/PB1. */
export const CURRENCIES: readonly string[] = Object.keys(USD_PER_UNIT).sort();

/** The usual currency of a country, to default the pay currency (the poster can change it). */
const COUNTRY_CURRENCY: Readonly<Record<string, string>> = {
  US: "USD", CA: "CAD", GB: "GBP", AU: "AUD", NZ: "NZD", IN: "INR", PH: "PHP", SG: "SGD", ZA: "ZAR", MX: "MXN",
  BR: "BRL", JP: "JPY", CH: "CHF", AE: "AED", SA: "SAR", NG: "NGN", KE: "KES", IL: "ILS", HK: "HKD", KR: "KRW",
  MY: "MYR", ID: "IDR", TH: "THB", VN: "VND", PK: "PKR", BD: "BDT", EG: "EGP", AR: "ARS", CL: "CLP", CO: "COP",
  PE: "PEN", TR: "TRY", UA: "UAH", GH: "GHS", MA: "MAD", QA: "QAR", KW: "KWD", TW: "TWD", CN: "CNY",
};
export const currencyFor = (country: string): string | undefined => COUNTRY_CURRENCY[country.toUpperCase()];

/** US states and Canadian provinces: the pay-law rows are per region (M10), so these two countries ask for one. */
export const REGIONS: Readonly<Record<string, ReadonlyArray<readonly [string, string]>>> = {
  US: [
    ["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"], ["CO", "Colorado"],
    ["CT", "Connecticut"], ["DE", "Delaware"], ["DC", "District of Columbia"], ["FL", "Florida"], ["GA", "Georgia"],
    ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"], ["IA", "Iowa"], ["KS", "Kansas"],
    ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"], ["MD", "Maryland"], ["MA", "Massachusetts"],
    ["MI", "Michigan"], ["MN", "Minnesota"], ["MS", "Mississippi"], ["MO", "Missouri"], ["MT", "Montana"],
    ["NE", "Nebraska"], ["NV", "Nevada"], ["NH", "New Hampshire"], ["NJ", "New Jersey"], ["NM", "New Mexico"],
    ["NY", "New York"], ["NC", "North Carolina"], ["ND", "North Dakota"], ["OH", "Ohio"], ["OK", "Oklahoma"],
    ["OR", "Oregon"], ["PA", "Pennsylvania"], ["RI", "Rhode Island"], ["SC", "South Carolina"], ["SD", "South Dakota"],
    ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"], ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"],
    ["WV", "West Virginia"], ["WI", "Wisconsin"], ["WY", "Wyoming"],
  ],
  CA: [
    ["AB", "Alberta"], ["BC", "British Columbia"], ["MB", "Manitoba"], ["NB", "New Brunswick"], ["NL", "Newfoundland and Labrador"],
    ["NS", "Nova Scotia"], ["NT", "Northwest Territories"], ["NU", "Nunavut"], ["ON", "Ontario"], ["PE", "Prince Edward Island"],
    ["QC", "Quebec"], ["SK", "Saskatchewan"], ["YT", "Yukon"],
  ],
};

/** The pay-law row the place falls under (M10), so the form can ask the extra questions up front. */
export function payLawRow(country: string, region: string) {
  return PAY_LAW.find((r) => r.country === country.toUpperCase() && r.region === region.toUpperCase());
}

/** What the form holds: strings as typed, parsed only when checked or sent. */
export interface PostDraft {
  kind: PostKind;
  title: string;
  description: string;
  workMode: WorkMode | "";
  country: string;
  regionCode: string;
  city: string;
  applicantCountries: string[];
  // roles
  employmentType: EmploymentType | "";
  payMin: string;
  payMax: string;
  payCurrency: string;
  payPeriod: PayPeriod | "";
  plusCommission: boolean;
  payNote: string;
  benefitsLine: string;
  existingVacancy: "" | "yes" | "no";
  aiScreening: "" | "yes" | "no";
  // projects
  workType: WorkType | "";
  skills: ProjectSkill[];
  freeTags: string[];
  budgetType: "fixed" | "rate" | "";
  budgetMin: string;
  budgetMax: string;
  budgetCurrency: string;
  budgetPer: "hour" | "day" | "";
  deliveryBonus: boolean;
  budgetNote: string;
  duration: ProjectDuration | "";
  hoursPerWeek: string;
  startDate: string;
  timezone: string;
  // both
  applyBy: "url" | "email";
  applyUrl: string;
  applyEmail: string;
  expiryDays: number;
}

export function emptyDraft(kind: PostKind): PostDraft {
  return {
    kind, title: "", description: "", workMode: "", country: "", regionCode: "", city: "", applicantCountries: [],
    employmentType: "", payMin: "", payMax: "", payCurrency: "", payPeriod: "", plusCommission: false, payNote: "",
    benefitsLine: "", existingVacancy: "", aiScreening: "",
    workType: "", skills: [], freeTags: [], budgetType: "", budgetMin: "", budgetMax: "", budgetCurrency: "", budgetPer: "",
    deliveryBonus: false, budgetNote: "", duration: "", hoursPerWeek: "", startDate: "", timezone: "",
    applyBy: "url", applyUrl: "", applyEmail: "", expiryDays: 30,
  };
}

/** Project-only fields R3's PostFields does not carry: stored with the revision for the /projects board (P1). */
export interface ProjectExtras {
  workType?: WorkType;
  skills: string[];
  freeTags: string[];
  startDate?: string;
  timezone?: string;
}
/** What the form sends: R3's PostFields plus the project extras. */
export type SelfPostFields = PostFields & { project?: ProjectExtras };

/**
 * A typed amount: digits with optional grouping and one decimal mark. "80,000"
 * and "80 000" read 80000; "12.50" reads 12.5; anything else (letters, two
 * decimal marks, "1e9") is not a number and P1/PB1 say so.
 */
export function parseAmount(raw: string): number | undefined {
  const s = raw.trim().replace(/[\s\u00a0\u202f']/g, "");
  if (!s) return undefined;
  if (!/^\d[\d.,]*$/.test(s)) return Number.NaN;
  // A trailing ",dd" or ".dd" is the decimal part; every other mark groups thousands.
  const m = s.match(/^(.*?)[.,](\d{1,2})$/);
  const whole = (m ? m[1] : s).replace(/[.,]/g, "");
  if (!/^\d+$/.test(whole)) return Number.NaN;
  const n = Number(m ? `${whole}.${m[2]}` : whole);
  return Number.isFinite(n) ? n : Number.NaN;
}

/** "acme.com/careers" → "https://acme.com/careers" (on blur, so the poster sees it). Anything with a scheme is left alone. */
export function withHttps(raw: string): string {
  const s = raw.trim();
  if (!s || /^[a-z][a-z0-9+.-]*:/i.test(s) || s.startsWith("//")) return s;
  return /^[^\s/]+\.[^\s/]+/.test(s) ? `https://${s}` : s;
}

const opt = (s: string) => (s.trim() ? s.trim() : undefined);
const yesNo = (v: "" | "yes" | "no") => (v === "" ? undefined : v === "yes");

/** The draft as the server will read it. */
export function toPostFields(d: PostDraft): SelfPostFields {
  const place = d.workMode === "remote"
    ? { workMode: d.workMode, applicantCountries: d.applicantCountries }
    : { workMode: (d.workMode || undefined) as WorkMode, country: opt(d.country), regionCode: opt(d.regionCode), city: opt(d.city) };
  const base = {
    kind: d.kind,
    title: d.title.trim(),
    description: d.description.trim(),
    ...place,
    apply: d.applyBy === "url" ? { url: opt(d.applyUrl) } : { email: opt(d.applyEmail) },
    expiryDays: d.expiryDays,
  };
  if (d.kind === "role") {
    const min = parseAmount(d.payMin), max = parseAmount(d.payMax);
    const anyPay = min !== undefined || max !== undefined || d.payCurrency || d.payPeriod;
    return {
      ...base,
      employmentType: (d.employmentType || undefined) as EmploymentType,
      ...(anyPay ? { pay: { min: min as number, max: max as number, currency: d.payCurrency, period: d.payPeriod as PayPeriod, ...(d.plusCommission ? { plusCommission: true } : {}), ...(opt(d.payNote) ? { note: d.payNote.trim() } : {}) } } : {}),
      ...(opt(d.benefitsLine) ? { benefitsLine: d.benefitsLine.trim() } : {}),
      ...(yesNo(d.existingVacancy) !== undefined ? { existingVacancy: yesNo(d.existingVacancy) } : {}),
      ...(yesNo(d.aiScreening) !== undefined ? { aiScreening: yesNo(d.aiScreening) } : {}),
    } as SelfPostFields;
  }
  const bmin = parseAmount(d.budgetMin), bmaxRaw = parseAmount(d.budgetMax);
  // A single figure is a budget too: max = min.
  const bmax = bmaxRaw === undefined ? bmin : bmaxRaw;
  const anyBudget = bmin !== undefined || bmaxRaw !== undefined || d.budgetType || d.budgetCurrency;
  const hours = d.hoursPerWeek.trim() ? Number(d.hoursPerWeek.trim()) : undefined;
  return {
    ...base,
    ...(anyBudget ? { budget: { type: d.budgetType as "fixed" | "rate", min: bmin as number, max: bmax as number, currency: d.budgetCurrency, ...(d.budgetType === "rate" ? { per: (d.budgetPer || undefined) as "hour" | "day" } : {}), ...(d.deliveryBonus ? { deliveryBonus: true } : {}), ...(opt(d.budgetNote) ? { note: d.budgetNote.trim() } : {}) } } : {}),
    ...(d.duration ? { duration: d.duration } : {}),
    ...(hours !== undefined ? { hoursPerWeek: hours } : {}),
    project: {
      ...(d.workType ? { workType: d.workType } : {}),
      skills: d.skills,
      freeTags: d.freeTags.map((x) => x.trim()).filter(Boolean),
      ...(opt(d.startDate) ? { startDate: d.startDate.trim() } : {}),
      ...(opt(d.timezone) ? { timezone: d.timezone.trim() } : {}),
    },
  } as SelfPostFields;
}

/** The form back from a stored revision (edit = a new revision of this). */
export function fromPostFields(f: SelfPostFields): PostDraft {
  const d = emptyDraft(f.kind);
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? String(x) : "");
  return {
    ...d,
    title: f.title ?? "", description: f.description ?? "", workMode: f.workMode ?? "", country: f.country ?? "",
    regionCode: f.regionCode ?? "", city: f.city ?? "", applicantCountries: f.applicantCountries ?? [],
    employmentType: f.employmentType ?? "",
    payMin: n(f.pay?.min), payMax: n(f.pay?.max), payCurrency: f.pay?.currency ?? "", payPeriod: f.pay?.period ?? "",
    plusCommission: f.pay?.plusCommission === true, payNote: f.pay?.note ?? "", benefitsLine: f.benefitsLine ?? "",
    existingVacancy: f.existingVacancy === undefined ? "" : f.existingVacancy ? "yes" : "no",
    aiScreening: f.aiScreening === undefined ? "" : f.aiScreening ? "yes" : "no",
    workType: (f.project?.workType ?? "") as WorkType | "",
    skills: (f.project?.skills ?? []).filter((s): s is ProjectSkill => (PROJECT_SKILLS as readonly string[]).includes(s)),
    freeTags: f.project?.freeTags ?? [],
    budgetType: f.budget?.type ?? "", budgetMin: n(f.budget?.min), budgetMax: f.budget && f.budget.max !== f.budget.min ? n(f.budget.max) : "",
    budgetCurrency: f.budget?.currency ?? "", budgetPer: f.budget?.per ?? "", deliveryBonus: f.budget?.deliveryBonus === true,
    budgetNote: f.budget?.note ?? "", duration: f.duration ?? "", hoursPerWeek: n(f.hoursPerWeek),
    startDate: f.project?.startDate ?? "", timezone: f.project?.timezone ?? "",
    applyBy: f.apply?.email ? "email" : "url", applyUrl: f.apply?.url ?? "", applyEmail: f.apply?.email ?? "",
    expiryDays: EXPIRY_DAYS.includes(f.expiryDays) ? f.expiryDays : 30,
  };
}

/** The fields an error can sit under. Each is one control id in the form. */
export type FieldName =
  | "kind" | "title" | "description" | "workMode" | "country" | "regionCode" | "city" | "applicantCountries"
  | "employmentType" | "payMin" | "payMax" | "payCurrency" | "payPeriod" | "benefitsLine" | "existingVacancy" | "aiScreening"
  | "workType" | "skills" | "budgetType" | "budgetMin" | "budgetMax" | "budgetCurrency" | "budgetPer" | "duration" | "hoursPerWeek"
  | "apply" | "applyUrl" | "applyEmail" | "expiryDays";

export interface FieldError {
  field: FieldName;
  /** A key under selfPost.errors. */
  code: string;
  /** Values for the sentence. */
  params?: Record<string, string | number>;
  /** The R3 rule this explains, or "form" for a field R3 does not judge. */
  rule: string;
}

/** Where each R3 refusal goes and how it is said. The first pattern that matches an evidence line wins. */
export const RULE_FIELDS: ReadonlyArray<{ rule: string; detail: RegExp; field: FieldName; code: string }> = [
  { rule: "I1", detail: /^individuals may post projects only/, field: "kind", code: "individualRole" },
  { rule: "Q1", detail: /^title must be/, field: "title", code: "titleLength" },
  { rule: "Q1", detail: /^title holds a link/, field: "title", code: "titleLink" },
  { rule: "Q1", detail: /^title holds an email/, field: "title", code: "titleEmail" },
  { rule: "Q1", detail: /^title holds a phone/, field: "title", code: "titlePhone" },
  { rule: "Q1", detail: /^title holds an emoji/, field: "title", code: "titleEmoji" },
  { rule: "Q1", detail: /^title holds a money sign/, field: "title", code: "titleMoney" },
  { rule: "Q1", detail: /^title holds !!/, field: "title", code: "titleBang" },
  { rule: "Q1", detail: /^description must be/, field: "description", code: "descriptionLength" },
  { rule: "Q1", detail: /^at most \d+ links/, field: "description", code: "tooManyLinks" },
  { rule: "Q1", detail: /^expiry must be/, field: "expiryDays", code: "expiry" },
  { rule: "Q1", detail: /^hours a week must be/, field: "hoursPerWeek", code: "hoursRange" },
  { rule: "Q1", detail: /^a rate budget needs hours/, field: "hoursPerWeek", code: "hoursNeeded" },
  { rule: "Q1", detail: /^employment type/, field: "employmentType", code: "employmentType" },
  { rule: "Q1", detail: /^give exactly one/, field: "apply", code: "applyOne" },
  { rule: "Q2", detail: /capitals$/, field: "description", code: "shouting" },
  { rule: "Q2", detail: /symbols$/, field: "description", code: "symbols" },
  { rule: "L1", detail: /^work mode/, field: "workMode", code: "workMode" },
  { rule: "L1", detail: /needs a country/, field: "country", code: "countryRequired" },
  { rule: "L1", detail: /needs a city/, field: "city", code: "cityRequired" },
  { rule: "L1", detail: /^remote roles name/, field: "applicantCountries", code: "applicantsRequired" },
  { rule: "L2", detail: /^unknown country/, field: "country", code: "countryUnknown" },
  { rule: "L2", detail: /^unknown applicant country/, field: "applicantCountries", code: "countryUnknown" },
  { rule: "L2", detail: /^the city holds/, field: "city", code: "cityJunk" },
  { rule: "G1", detail: /^work in /, field: "country", code: "euNotYet" },
  { rule: "G1", detail: /^remote hiring in /, field: "applicantCountries", code: "euNotYet" },
  { rule: "P1", detail: /^no pay range/, field: "payMin", code: "payRequired" },
  { rule: "P1", detail: /^min and max must be numbers/, field: "payMin", code: "payNumbers" },
  { rule: "P1", detail: /^min must be above 0/, field: "payMin", code: "payPositive" },
  { rule: "P1", detail: /^max is below min/, field: "payMax", code: "payOrder" },
  { rule: "P1", detail: /^unsupported currency/, field: "payCurrency", code: "currency" },
  { rule: "P1", detail: /^unknown period/, field: "payPeriod", code: "period" },
  { rule: "M10", detail: /benefits and other pay/, field: "benefitsLine", code: "benefitsRequired" },
  { rule: "M10", detail: /^Ontario: the range spans/, field: "payMax", code: "ontarioSpread" },
  { rule: "M10", detail: /existing vacancy/, field: "existingVacancy", code: "answerRequired" },
  { rule: "M10", detail: /AI is used/, field: "aiScreening", code: "answerRequired" },
  { rule: "PB1", detail: /^no budget/, field: "budgetMin", code: "budgetRequired" },
  { rule: "PB1", detail: /^budget type/, field: "budgetType", code: "budgetType" },
  { rule: "PB1", detail: /must be numbers/, field: "budgetMin", code: "payNumbers" },
  { rule: "PB1", detail: /must be above 0/, field: "budgetMin", code: "payPositive" },
  { rule: "PB1", detail: /^max is below min/, field: "budgetMax", code: "payOrder" },
  { rule: "PB1", detail: /^unsupported currency/, field: "budgetCurrency", code: "currency" },
  { rule: "PB1", detail: /^a rate is per hour or per day/, field: "budgetPer", code: "ratePer" },
  { rule: "PJ11", detail: /^an individual's/, field: "budgetMax", code: "individualCap" },
  { rule: "A1", detail: /^apply:/, field: "applyUrl", code: "applyUrlShape" },
  { rule: "A1", detail: /^description link/, field: "description", code: "descriptionLinkShape" },
  { rule: "A2", detail: /^apply:/, field: "applyUrl", code: "shortener" },
  { rule: "A2", detail: /^description/, field: "description", code: "shortenerText" },
  { rule: "A3", detail: /^apply:/, field: "applyUrl", code: "chatApp" },
  { rule: "A3", detail: /^description/, field: "description", code: "chatAppText" },
  { rule: "A4", detail: /resumebooster\.work/, field: "applyUrl", code: "ownHost" },
  { rule: "A8", detail: /not a plain email/, field: "applyEmail", code: "applyEmailShape" },
];

/** The field a refusal goes under when no pattern places it (the section's first control). */
const RULE_SECTION: Readonly<Record<string, FieldName>> = {
  I1: "kind", Q1: "title", Q2: "description", L1: "workMode", L2: "country", G1: "country", P1: "payMin", M10: "payMin",
  PB1: "budgetMin", PJ11: "budgetMax", A1: "applyUrl", A2: "applyUrl", A3: "applyUrl", A4: "applyUrl", A8: "applyEmail",
};

/** The R3 rules the form runs (no network fact needed). Their refusals block; their flags are left to the server. */
export const CLIENT_RULES: readonly string[] = Object.keys(RULE_SECTION);

export interface CheckContext {
  posterKind: PosterKind;
  /** company/agency: the registrable domain the post is made under. */
  domain?: string;
  displayName: string;
}

/** R3's own rules over the draft: the refusals that need no network fact. */
export function clientRefusals(d: PostDraft, ctx: CheckContext): RuleResult[] {
  const f = toPostFields(d);
  const out: RuleResult[] = [];
  out.push(...structureRules(f, linkCount(f.description ?? ""), ctx.posterKind));
  if (f.kind === "role") {
    const text = [f.title, f.description, f.pay?.note, f.benefitsLine].filter(Boolean).join("\n");
    out.push(...rolePayRules(f), payLawRules(f, textViews(text).plain));
  } else out.push(...projectBudgetRules(f, { kind: ctx.posterKind, priorProjects: 99 }));
  const freeText = [f.description, f.pay?.note, f.budget?.note, f.benefitsLine].filter((x) => typeof x === "string" && x.trim()).join("\n");
  const applyUrl = f.apply.url?.trim() || undefined;
  out.push(...linkRules({ applyUrl, description: freeText, domain: ctx.domain, displayName: ctx.displayName }).results);
  if (f.apply.email?.trim()) out.push(emailRule({ email: f.apply.email.trim(), posterKind: ctx.posterKind, domain: ctx.domain, facts: { registrableDomain: "", freeMail: false, disposable: false } }));
  return out.filter((r) => r.outcome === "refuse" && CLIENT_RULES.includes(r.rule));
}

/** The sentence parameters a code needs, from the draft and the limits (never parsed out of R3's English). */
function paramsFor(code: string, d: PostDraft): Record<string, string | number> | undefined {
  const lim = d.kind === "project" ? LIMITS.description.project : LIMITS.description.role;
  switch (code) {
    case "titleLength": return { min: LIMITS.title.min, max: LIMITS.title.max };
    case "descriptionLength": return { min: lim.min, max: lim.max, now: d.description.trim().length };
    case "tooManyLinks": return { max: LIMITS.maxLinks };
    case "hoursRange": return { min: 1, max: 80 };
    default: return undefined;
  }
}

/**
 * Every problem with the draft, one per field (the first is the one shown),
 * in form order. Blocking problems are R3's refusals placed on their fields,
 * plus the few choices R3 cannot see as missing (the kind of work, the skills).
 */
export function validateDraft(d: PostDraft, ctx: CheckContext): FieldError[] {
  const errors: FieldError[] = [];
  const add = (e: FieldError) => { if (!errors.some((x) => x.field === e.field)) errors.push(e); };
  for (const r of clientRefusals(d, ctx)) {
    let placed = false;
    for (const ev of r.evidence) {
      const hit = RULE_FIELDS.find((x) => x.rule === r.rule && x.detail.test(ev.detail));
      if (!hit) continue;
      placed = true;
      add({ field: hit.field, code: hit.code, rule: r.rule, params: paramsFor(hit.code, d) });
    }
    if (!placed) add({ field: RULE_SECTION[r.rule] ?? "title", code: "rule", rule: r.rule, params: { rule: r.rule } });
  }
  // Choices R3 does not read, required by the form (design §12.2).
  if (d.kind === "project") {
    if (!d.workType) add({ field: "workType", code: "workTypeRequired", rule: "form" });
    if (d.skills.length + d.freeTags.filter((x) => x.trim()).length < 1) add({ field: "skills", code: "skillsRequired", rule: "form" });
    if (!d.duration) add({ field: "duration", code: "durationRequired", rule: "form" });
  }
  // Region: M10 can only flag a US/CA role without one; asking for it up front saves the poster a review.
  if (d.kind === "role" && (d.workMode === "onsite" || d.workMode === "hybrid") && REGIONS[d.country.toUpperCase()] && !d.regionCode) {
    add({ field: "regionCode", code: "regionRequired", rule: "form" });
  }
  return orderErrors(errors);
}

/** Form order, so the summary and the first focus follow the page. */
export const FIELD_ORDER: readonly FieldName[] = [
  "kind", "title", "workType", "skills", "employmentType", "workMode", "country", "regionCode", "city", "applicantCountries",
  "payMin", "payMax", "payCurrency", "payPeriod", "benefitsLine", "existingVacancy", "aiScreening",
  "budgetType", "budgetMin", "budgetMax", "budgetCurrency", "budgetPer", "duration", "hoursPerWeek",
  "description", "apply", "applyUrl", "applyEmail", "expiryDays",
];
function orderErrors(errors: FieldError[]): FieldError[] {
  return [...errors].sort((a, b) => FIELD_ORDER.indexOf(a.field) - FIELD_ORDER.indexOf(b.field));
}

/** The DOM id of a field's control (the form and the error summary agree on it). */
export const fieldId = (f: FieldName) => `sp-${f}`;
