// The plain-language parser's CONTRACT, as ONE table.
//
// WHY THIS FILE EXISTS
// nl-search had three hand-maintained copies of "what the board can filter by":
// the prompt's "EXACTLY these filters" list, the tool schema's `properties`, and
// the server-side validator. They agreed on ELEVEN filters. The board's own
// normalizeFilters() reads TWENTY-THREE wire params. So a sentence like
//
//   "part-time hourly nursing jobs under 3 years experience that state pay"
//
// arrived as {q:"nursing jobs", category:"healthcare"} — four of its five
// clauses deleted, with nothing on screen saying so, because a filter the
// prompt never names is a filter the model cannot ask for and the validator
// would not have recognised anyway.
//
// That is the same defect job-board/filters.ts was written to end, one runtime
// upstream: a filter is never silently ignored. Three lists that must agree is
// not a thing to test for agreement — it is a thing to stop having. So the
// prompt line, the tool-schema property and the validation rule for every
// filter live in ONE entry of NL_FILTERS below, and the three artefacts are
// DERIVED from it. A filter cannot be added to one without the others because
// there are no longer three places to add it to.
//
// WHAT IS DELIBERATELY NOT HERE
// See NL_DECLINED. Seven of the board's wire params are refused on purpose, each
// with its reason; the guard test asserts that emitted + declined is EXACTLY
// the board's param list, so a filter added to filters.ts fails this repo's
// tests until somebody decides which pile it belongs in.
//
// WHAT THE PAGE OWES THIS FILE
// Every key in the response's `applied` must be either APPLIED from the parse
// or RESET by applyNlSearch in src/pages/Jobs.tsx — a filter left switched on
// from before is a constraint the interpretation chips do not mention and the
// reader cannot see the source of. The guard test asserts that fork for every
// emitted filter, and today the eight new ones take the RESET branch: they
// narrow nothing until the page reads them. That is safe but not finished. An
// interpreted chip is written by the model, so until the page applies them a
// chip can say "Part-time" over a board that is not filtered to part-time —
// which is why the page wiring belongs in the SAME deploy as this file, and why
// `applied` exists for the disclosure line to be rendered from.
//
// WHY THE DOMAINS ARE COPIED RATHER THAN IMPORTED
// filters.ts is the authority for every value list below, and importing it
// would be the honest shape — except that it reaches ../job-board/sources.ts
// (2.6MB), and a nl-search bundle that crosses the deploy size cliff deploys
// "successfully" while serving the previous version. The lists are copied and
// then PINNED, in both directions, by
// src/test/a-sentence-the-parser-could-only-half-hear.test.ts, which imports
// the real modules and compares. Same contract BOARD_VENDORS itself holds
// against sources.ts, enforced by a test instead of the typechecker because
// this side of the wire cannot afford the import.

/** Mirrors JOB_CATEGORIES in ../job-board/categories.ts. */
export const CATEGORIES = [
  "engineering", "data_ai", "design", "product", "marketing", "sales",
  "customer", "finance", "legal", "people_hr", "operations", "healthcare",
  "science", "education", "hospitality_retail", "security", "admin", "other",
] as const;
/** Mirrors EXPERIENCE_BANDS in ../job-board/experience.ts. */
export const EXPERIENCE = ["entry", "mid", "senior", "expert"] as const;
/** Mirrors WORK_MODES in ../job-board/filters.ts. */
export const WORK_MODES = ["remote", "hybrid", "onsite"] as const;
/** Mirrors EMPLOYMENT_TYPES in ../job-board/filters.ts. */
export const EMPLOYMENT_TYPES = ["full_time", "part_time", "contract", "temporary", "internship"] as const;
/** Mirrors PAY_BASES in ../job-board/filters.ts. */
export const PAY_BASES = ["hourly", "salaried"] as const;
/** Mirrors BOARD_VENDORS in ../job-board/filters.ts. */
export const VENDORS = [
  "greenhouse", "lever", "ashby", "smartrecruiters", "workable", "bamboohr",
  "recruitee", "teamtailor", "personio", "breezy", "rippling", "workday",
  "pinpoint", "oracle", "icims", "usajobs", "paylocity", "ukg", "adp", "jazzhr", "appvault",
] as const;

/**
 * The board's own caps, by wire name. Not a nicety: normalizeFilters TRUNCATES
 * an over-long list and REPORTS the truncation in ignoredFilters, so a parse
 * that emits six categories produces a visible "we couldn't do that" on a
 * request the parser itself over-reached on. Capping here means the refusal
 * belongs to the parse, where it can be named in `dropped`, instead of to the
 * board, where it reads as the board declining the reader's own request.
 */
export const CAPS = {
  category: 3,
  country: 5,
  experience: EXPERIENCE.length,
  workMode: WORK_MODES.length,
  employmentType: EMPLOYMENT_TYPES.length,
  vendor: 8,
} as const;

export type NlValue = string | number | boolean;

export type NlFilter = {
  /** The WIRE name — what job-board/filters.ts reads off the body. Not a
   *  page-side spelling: `vendor` is singular, `hasStatedPay` is the checkbox
   *  labelled "States pay". A page-side spelling is a filter the server
   *  silently ignores. */
  key: string;
  /** The prompt's line for this filter, after "- <key>: ". */
  prompt: string;
  /** JSON-schema type. Lists ride as comma-separated STRINGS, the same shape
   *  the board takes and the same shape the page's URL carries. */
  type: "string" | "number" | "boolean";
  /** The tool schema's description. */
  schema: string;
  /**
   * The value to SEND, or undefined to DROP it.
   *
   * `already` is the filter object built so far, in NL_FILTERS order — which is
   * why salaryCeiling sits after salaryFloor: an inverted band is refused here
   * rather than forwarded for the board to refuse, because the board's refusal
   * arrives as ignoredFilters on a search the reader never mis-stated.
   */
  take: (raw: unknown, already: Readonly<Record<string, NlValue>>) => NlValue | undefined;
};

/**
 * Lowercase, trim, and fold separators to the underscore the board's domains
 * actually use. "Part-Time" and "part time" are the SAME VALUE as part_time
 * spelled differently — canonicalising a separator is not guessing at an
 * unknown value, and no member of any domain here contains a space or hyphen,
 * so nothing else can change meaning under it. Anything still outside the
 * domain after this is dropped, never mapped to a neighbour.
 */
const canon = (v: unknown): string => String(v ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");

/**
 * A closed-domain list, as the comma-joined string the board takes.
 *
 * Accepts an ARRAY too: the gateway routinely answers a string-typed tool
 * parameter with a one-element array, and a filter lost to the model's JSON
 * shaping is the same lost filter as one lost to a bad value.
 *
 * Unknown members are DROPPED (they cannot match a posting) but a request whose
 * members are ALL unknown returns undefined, so the caller is told the filter
 * was refused rather than silently searching without it.
 */
const list = (domain: readonly string[], cap: number) => (raw: unknown): string | undefined => {
  const asked = (Array.isArray(raw) ? raw : String(raw ?? "").split(","))
    .map(canon)
    .filter(Boolean);
  const good = [...new Set(asked.filter((v) => domain.includes(v)))].slice(0, cap);
  return good.length ? good.join(",") : undefined;
};

/** Literal true only, the sendableOnly rule — a narrowing must never ride a
 *  truthy string, and the board takes `=== true`. */
const flag = (raw: unknown): boolean | undefined => (raw === true ? true : undefined);

/**
 * THE BOARD COMPARES PAY IN APPROXIMATE US DOLLARS (S11-026).
 *
 * salaryFloor and salaryCeiling bind salary_rank_usd, a generated column that
 * multiplies each posting's annual figure by one of these factors (the CASE
 * arms of 20260716180000; pinned equal by
 * src/test/a-pay-request-is-compared-in-the-boards-currency.test.ts, since SQL
 * cannot be imported). The prompt asked for a figure "with no currency symbol"
 * and never said so, so "£45,000" became a $45k floor that admits £37,080
 * roles, and "¥8,000,000" or "20 lakh" were clamped to a $2M floor that
 * returns nothing under a chip claiming the reader's own threshold. The model
 * now names the currency it read (salaryCurrency) and the figure is converted
 * here; a currency the board cannot rank is dropped and named, never guessed.
 */
export const BOARD_USD_FACTORS: Readonly<Record<string, number>> = {
  USD: 1.0, EUR: 1.08, GBP: 1.27, CAD: 0.73, AUD: 0.66, NZD: 0.61, CHF: 1.12, SEK: 0.095, DKK: 0.145,
  NOK: 0.094, PLN: 0.25, INR: 0.012, SGD: 0.74, JPY: 0.0066, BRL: 0.18, MXN: 0.055, PHP: 0.017,
};
/** The largest annual figure a pay filter takes, in US dollars. Above it the
 *  request is dropped and named; clamping it made a floor nobody asked for. */
export const MAX_ANNUAL_USD = 2_000_000;

/** The USD factor for the currency the model read, 1 when it named none, null when the board cannot rank it. */
export function usdFactor(raw: unknown): number | null {
  const code = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (!code) return 1;
  return Object.prototype.hasOwnProperty.call(BOARD_USD_FACTORS, code) ? BOARD_USD_FACTORS[code] : null;
}

/** An annual pay figure in US dollars. Strict `number`: a model that answers
 *  "150k" has not answered the question the schema asked, and parsing its
 *  prose here is how a filter starts meaning whatever the string happened to
 *  look like. Above MAX_ANNUAL_USD it is refused, not clamped. */
const money = (raw: unknown): number | undefined => {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) return undefined;
  const n = Math.round(raw);
  return n > MAX_ANNUAL_USD ? undefined : n;
};

/**
 * EVERY FILTER THE PARSER CAN EMIT, in the order the prompt lists them and the
 * order the validator applies them. Grouped the way a person describes a job:
 * what it is, how senior, where and how, what it pays, who published it, how
 * fresh.
 */
export const NL_FILTERS: readonly NlFilter[] = [
  {
    key: "q",
    prompt:
      'the role/title/skill keywords to search (e.g. "product manager", "kubernetes"). Put here anything that describes the JOB itself — and NOTHING you expressed as a filter below. q is matched against the posting TITLE, so a leftover "part time" or "100k" ANDs against every title and returns almost nothing.',
    type: "string",
    schema: "Role/title/skill keywords, with every word you turned into a filter removed",
    take: (raw) => (typeof raw === "string" && raw.trim() ? raw.trim().slice(0, 120) : undefined),
  },
  {
    key: "category",
    // ONLY WITHOUT ROLE WORDS (full debug D1, 2026-12-31). Live on job-board .126, "data analyst" found 1,516
    // and the same q with category data_ai 879: a field filter beside the role's own words hides every analyst
    // filed under another field and the quarter of the board filed under none, and it switched off the
    // description-match segment ("remote entry-level data analyst, this week": 23 rows, 2 with the field).
    prompt: `up to ${CAPS.category}, comma-separated, from [${CATEGORIES.join(", ")}]. The posting's FIELD, ONLY when the user names a field and no role, title or skill ("healthcare jobs in Leeds"). When q has role words, leave category out: q already finds the role, and a field beside it hides the same roles filed under another field. "manager jobs in finance" is q "finance manager", no category.`,
    type: "string",
    schema: `Comma-separated, max ${CAPS.category}, from: ${CATEGORIES.join(", ")}`,
    take: list(CATEGORIES, CAPS.category),
  },
  {
    key: "experience",
    prompt:
      `up to ${CAPS.experience}, comma-separated, from [${EXPERIENCE.join(", ")}]. What the POSTING demands: "entry"=junior/new-grad, "mid"=3-5y, "senior"=6-9y, "expert"=10y+/principal.`,
    type: "string",
    schema: `Comma-separated bands from: ${EXPERIENCE.join(", ")}`,
    take: list(EXPERIENCE, CAPS.experience),
  },
  {
    key: "maxYears",
    prompt:
      'a whole number 1-20. What the PERSON has, not what the posting wants: "under 3 years experience", "nothing asking for more than 5 years" -> 3, 5. Leave out unless the user states a ceiling on the years demanded.',
    type: "number",
    schema: "Whole number 1-20: the most years of experience a posting may demand",
    // 1..20, REFUSED outside it rather than clamped, and WHOLE — both rules are
    // filters.ts's, for its reasons: clamping 99 to 20 invents a narrowing the
    // caller never asked for, and min_years is a SMALLINT, so {maxYears:3.5}
    // renders as a literal Postgres refuses (22P02) and 400s the list query.
    take: (raw) => (typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= 20 ? raw : undefined),
  },
  {
    key: "remote",
    prompt: "true only if the user clearly wants remote work.",
    type: "boolean",
    schema: "true only when the user clearly wants remote work",
    take: flag,
  },
  {
    key: "workMode",
    prompt:
      `comma-separated from [${WORK_MODES.join(", ")}] when the user names work modes ("hybrid or remote in Berlin", "in-office jobs"). Set remote true as well when workMode is exactly "remote".`,
    type: "string",
    schema: `Comma-separated from: ${WORK_MODES.join(", ")}`,
    take: list(WORK_MODES, CAPS.workMode),
  },
  {
    key: "employmentType",
    prompt:
      `comma-separated from [${EMPLOYMENT_TYPES.join(", ")}] — exactly these spellings. "part-time"->part_time, "contract/contractor/freelance"->contract, "temp/seasonal"->temporary, "intern/placement"->internship. Only nine of sixteen hiring systems state this, so the rest are hidden while it is on.`,
    type: "string",
    schema: `Comma-separated from: ${EMPLOYMENT_TYPES.join(", ")}`,
    take: list(EMPLOYMENT_TYPES, CAPS.employmentType),
  },
  {
    key: "salaryFloor",
    prompt:
      'a number (ANNUAL, no currency symbol, no "k") when the user states a minimum, in the currency they state it in ("20 lakh" is 2000000, "¥8M" is 8000000); name that currency in salaryCurrency. An hourly rate is not an annual figure — for "over $30/hr" set payBasis "hourly" and leave this out.',
    type: "number",
    schema: "Annual minimum as a plain number in the user's currency (see salaryCurrency), no symbol",
    take: money,
  },
  {
    key: "salaryCeiling",
    prompt: 'a number (ANNUAL, in the same currency as salaryFloor) when the user states a maximum ("up to 90k", "under 120k"). Must be above salaryFloor.',
    type: "number",
    schema: "Annual maximum as a plain number in the user's currency, above salaryFloor",
    // A band that closes below its own floor is REFUSED here, not forwarded.
    // filters.ts refuses it too — and names it in ignoredFilters, which on this
    // path would tell the reader the BOARD declined a filter, when what actually
    // happened is that the parse contradicted itself. Refusing here puts the
    // refusal in `dropped`, where it belongs to the parse.
    take: (raw, already) => {
      const n = money(raw);
      if (n === undefined) return undefined;
      const floor = already.salaryFloor;
      return typeof floor === "number" && n < floor ? undefined : n;
    },
  },
  {
    key: "payBasis",
    prompt:
      '"hourly" when the user asks for hourly / per-hour / "$X an hour" work; "salaried" for salaried / annual pay. Only ~10% of postings state a pay period and the rest are hidden while this is on, so set it only when the user really means it.',
    type: "string",
    schema: `One of: ${PAY_BASES.join(", ")}`,
    take: (raw) => {
      const v = canon(raw);
      return (PAY_BASES as readonly string[]).includes(v) ? v : undefined;
    },
  },
  {
    key: "hasStatedPay",
    prompt:
      'true when the user asks for postings that STATE the pay ("that say what they pay", "salary listed", "no hidden pay"). ~28% of postings do (2026-09-27), counting hourly and per-shift rates — the filter asks whether the employer published a figure, not whether we turned it into a yearly amount.',
    type: "boolean",
    schema: "true only when the user asks for postings that publish a pay figure",
    take: flag,
  },
  {
    key: "country",
    prompt: `up to ${CAPS.country} 2-letter ISO codes, comma-separated, only if countries are named (US, GB, CA, DE...).`,
    type: "string",
    schema: `Comma-separated 2-letter ISO codes, max ${CAPS.country}`,
    take: (raw) => {
      const asked = (Array.isArray(raw) ? raw : String(raw ?? "").split(","))
        .map((c) => String(c ?? "").trim())
        .filter((c) => /^[A-Za-z]{2}$/.test(c))
        .map((c) => c.toUpperCase());
      const good = [...new Set(asked)].slice(0, CAPS.country);
      return good.length ? good.join(",") : undefined;
    },
  },
  {
    key: "location",
    prompt: "a city/region string if a specific place is named (not a country).",
    type: "string",
    schema: "City or region (not a country)",
    take: (raw) => (typeof raw === "string" && raw.trim() ? raw.trim().slice(0, 80) : undefined),
  },
  {
    key: "department",
    prompt:
      'a team/department name, matched as a substring of the posting\'s own department field ("in the nursing department", "the growth team"). Use `category` when the user names a FIELD; use this only when they name a team. ~40% of postings state one.',
    type: "string",
    schema: "A department/team name, matched as a substring",
    // ILIKE '%s%', so the ILIKE WILDCARDS COME OUT — the same set filters.ts
    // strips, for the same reason: a surviving `%` turns "eng%" into a prefix
    // match nobody asked for and `_` matches any single character. A non-string
    // is refused rather than coerced; String({}) is "[object Object]", which
    // would bind as a real predicate and return an empty page under a filter
    // the reader never expressed.
    take: (raw) => {
      if (typeof raw !== "string" && typeof raw !== "number") return undefined;
      const d = String(raw).replace(/[%_\\|"]/g, "").trim().slice(0, 60).trim();
      return d || undefined;
    },
  },
  {
    key: "vendor",
    prompt:
      `up to ${CAPS.vendor}, comma-separated, from [${VENDORS.join(", ")}] — the hiring system a posting was published on. ONLY when the user names one of these by name. An employer is not a vendor.`,
    type: "string",
    schema: `Comma-separated hiring systems, max ${CAPS.vendor}, from: ${VENDORS.join(", ")}`,
    take: list(VENDORS, CAPS.vendor),
  },
  {
    key: "excludeAgencies",
    prompt:
      'true when the user asks to leave out staffing agencies / recruiters ("direct employers only", "no agencies", "no recruiters"). Agencies are carried and badged by default; this is the reader declining them.',
    type: "boolean",
    schema: "true only when the user asks to exclude staffing agencies",
    take: flag,
  },
  {
    key: "maxAgeDays",
    prompt:
      '1 for "today", 7 for "this week"/"recent"/"new", or N for "last N days" / "past N weeks" (a whole number of days, up to 30).',
    type: "number",
    schema: "Whole days, 1-30: 1 for today, 7 for this week/recent, or N for 'last N days'",
    // 1..30, the same window the board and applyNlSearch accept — NOT just 1 or
    // 7. A "last 14 days" intent used to be dropped here while its interpreted
    // chip still claimed it; that is the whole reason `dropped` now exists, and
    // why the window is the API's rather than the two the chips once offered.
    take: (raw) => {
      if (typeof raw !== "number" || !Number.isFinite(raw)) return undefined;
      const days = Math.round(raw);
      return days >= 1 && days <= 30 ? days : undefined;
    },
  },
  {
    key: "activelyHiring",
    // THE MODEL'S WORDS COME BACK ON SCREEN. Jobs.tsx renders the parser's
    // `interpreted` chips verbatim beside the results, so the prompt has to
    // carry the same words and the same honesty as the chip it maps to. The
    // chip reads "Actively hiring" again (owner decision, 2026-09-09) and since
    // migration 20260909227000 the measure behind it has two halves, combined
    // once in Jobs.tsx activelyHiringVerdict: postings we watched come off the
    // board and stay off, OR a board serving more roles than it did seven days
    // earlier on our own daily observation. So the prompt names the label AND
    // both halves in one breath, and says outright that a takedown is not a
    // hire and a rise in roles served is not a headcount — "fill" and "proven
    // hirers" stay out, because either would reassert a hire that neither
    // observation can evidence.
    prompt: "true when the user asks for employers that are actively hiring. On this board that means one of two observed things: employers whose postings we have watched come off the board and stay off — a takedown is not a hire — or a board serving more roles than it did seven days earlier, on our own daily observation of that board, which is not a headcount. Also true for: employers that move their roles / no ghost jobs / teams that are growing.",
    type: "boolean",
    schema: "true only when the user wants employers that are actively hiring — meaning, here, employers whose postings we have watched come down and stay down, or whose board serves more roles than it did seven days earlier",
    take: flag,
  },
  {
    key: "sort",
    prompt: '"salary" when they ask for highest-paying/best-paid first; "newest" when they explicitly ask newest-first.',
    type: "string",
    schema: "salary for highest-paying first, newest for newest first",
    take: (raw) => (raw === "salary" || raw === "newest" ? raw : undefined),
  },
];

/**
 * The board wire params this parser refuses to produce, and why.
 *
 * A LIST WITH REASONS, not an omission. The guard test asserts that these plus
 * NL_FILTERS' keys are EXACTLY the params job-board/filters.ts reads, so the
 * day the board grows a filter this file fails until somebody puts it in one
 * pile or the other. "Nobody thought about it" stops being a possible state.
 */
export const NL_DECLINED: Readonly<Record<string, string>> = {
  // NOT A SENTENCE ANYONE SAYS. Added to the board on 2026-09-04 for the
  // résumé browse: "only rows the scorer can actually read" — a retrieval
  // constraint, not a description of a job. Nobody asks for postings that have
  // a description; they ask for nursing work in Leeds and expect the board to
  // handle the rest. Emitting it would also cost the interpretation its
  // ranking, since no search RPC binds it and carrying it routes the request
  // through buildQuery. The client sets it directly where it means something.
  hasDescription: "an internal retrieval constraint for the résumé browse, not an intent a sentence can carry; the client sets it directly",
  // A WIDENER, and the parser has never emitted it. Recorded on the board side
  // too (Jobs.tsx resets it before every interpreted search): a stale
  // "+ unsorted" reactivating under an interpretation that never mentions it is
  // exactly the defect the reset exists for. A sentence cannot ask to be shown
  // MORE than it asked for, and a model that decided to widen a search on its
  // own would be un-auditable from the chips.
  includeUncategorised: "widens the result set; a parse may only narrow",
  // The other widener, same rule. It relaxes an active pay floor to re-admit
  // postings with no stated pay — the opposite of every clause a sentence
  // contains.
  includeUnstatedPay: "widens the result set; a parse may only narrow",
  // Needs an opaque company TOKEN (19,701 of them), not a name. A model cannot
  // know the token, and inventing one returns an empty page that reads as "this
  // employer has nothing open". Employer names belong in notMapped.
  companies: "requires an opaque company token the model cannot know",
  // An ABSOLUTE date, and this function is never told today's date. A relative
  // window is what sentences actually carry ("this week", "last 14 days") and
  // maxAgeDays carries it exactly.
  postedAfter: "an absolute date the model has no clock for; maxAgeDays carries the intent",
  // The paid agent's "only jobs it can apply to" — 5.4% of the board, gated on
  // an entitlement this function cannot see. A sentence like "jobs I can apply
  // to" means the ordinary thing, not the product.
  sendableOnly: "a paid-capability gate, not a description of a job",
  // The saved-search digest's discovery window (wave 2 email-ops, n306b): an
  // instant the mailer sets from its own cursor, never something a reader asks.
  newSince: "the saved-search digest's discovery instant, set by the mailer from its cursor; not an intent a sentence carries",
};

/** The prompt's filter list, DERIVED — never written out a second time. */
export const FILTER_LIST = NL_FILTERS.map((f) => `- ${f.key}: ${f.prompt}`).join("\n");

export const SYSTEM_PROMPT =
  `You convert a job seeker's plain-language search into structured filters for a job board. Output ONLY via the tool call.

The board has EXACTLY these filters — never invent others:
${FILTER_LIST}

RULES:
- Only set a filter when the query clearly implies it. When unsure, leave it out and let it fall into q or notMapped.
- Use the EXACT spellings listed above. A value outside the list is dropped by the server, not guessed at.
- NEVER widen. Every filter here narrows; there is no way to ask for more than the board already shows.
- Pay: write salaryFloor and salaryCeiling in the currency the user used, and set salaryCurrency to its ISO code (GBP for £, EUR for €, INR for ₹ or lakh, JPY for ¥, CAD, AUD...). Leave salaryCurrency out for US dollars or when no currency is named. The board compares pay in approximate US dollars; the server converts.
- Concepts the board CANNOT filter (company size, "startup", funding stage, "no degree required", visa sponsorship, benefits, a named employer, industry-of-company) must go in notMapped as short phrases — never faked into a filter.
- interpreted: 2-6 short human-readable chips describing ONLY what you put into the filters above (e.g. "Remote", "Part-time", "$150k+ minimum"). This is shown to the user, so a chip for something you did not filter on is a lie — put that in notMapped instead.`;

/** The tool's `parameters`, DERIVED from the same table as the prompt.
 *  No `enum` in the schema (some gateways reject it in tool params); the valid
 *  values are stated in the prompt and enforced by validateParse below, which
 *  is the real guard either way. */
export const TOOL_PARAMETERS = {
  type: "object",
  properties: {
    ...Object.fromEntries(NL_FILTERS.map((f) => [f.key, { type: f.type, description: f.schema }])),
    // Not a filter: the unit of the two pay filters, converted by validateParse (S11-026).
    salaryCurrency: { type: "string", description: "ISO code of the currency salaryFloor/salaryCeiling are stated in; omit for US dollars" },
    interpreted: { type: "array", items: { type: "string" }, description: "2-6 short chips of what was understood" },
    notMapped: { type: "array", items: { type: "string" }, description: "Concepts with no matching filter" },
  },
  required: ["interpreted"],
} as const;

export type NlParse = {
  /** Exactly the board's wire params, with the board's own spellings. */
  filters: Record<string, NlValue>;
  /** Every filter that survived, by wire name — the disclosure line's data. */
  applied: string[];
  /** Filters the model ASKED for and validation refused: an unknown enum
   *  member, a number out of range, a band that closes below its floor. Without
   *  this they vanished between the model and the client while the model's own
   *  chip went on claiming them. */
  dropped: string[];
  interpreted: string[];
  notMapped: string[];
};

/**
 * The model's tool arguments, reduced to what the board will actually bind.
 *
 * Iterates NL_FILTERS, never the parsed object: a key the table does not carry
 * cannot reach the client no matter what the gateway returns. That is the whole
 * point of validating here — the client trusts what we send, so anything
 * off-contract dies at this line and is named, not forwarded.
 */
export function validateParse(parsed: Record<string, unknown>): NlParse {
  const filters: Record<string, NlValue> = {};
  const dropped: string[] = [];
  // The pay filters' unit (S11-026): the board compares approximate US dollars.
  const fx = usdFactor(parsed.salaryCurrency);

  for (const f of NL_FILTERS) {
    let raw = parsed[f.key];
    // NOT ASKED is not the same as REFUSED, and only the second is reported.
    // `false` is a boolean control at rest, `0` is the off position for every
    // numeric one (filters.ts reads them the same way), and an empty string or
    // list is the model declining to answer. Naming those would hang a
    // "we couldn't do that" on filters nobody requested.
    if (raw === undefined || raw === null || raw === false || raw === 0) continue;
    if (typeof raw === "string" && !raw.trim()) continue;
    if (Array.isArray(raw) && raw.length === 0) continue;

    // A pay figure is converted to the dollars the board compares; one in a
    // currency the board cannot rank is refused and named.
    if ((f.key === "salaryFloor" || f.key === "salaryCeiling") && typeof raw === "number") {
      if (fx === null) { dropped.push(f.key); continue; }
      raw = raw * fx;
    }

    const v = f.take(raw, filters);
    if (v === undefined) dropped.push(f.key);
    else filters[f.key] = v;
  }

  // A field beside role words narrows past the role (the category prompt above), so it is left out here too.
  // SILENTLY: `dropped` makes the page print "isn't a value that filter takes", which the reader never asked for
  // (review of the D1 change). Kept when q is only the field's own words ("healthcare" + healthcare): that is the
  // field the reader asked for, not a role.
  if (typeof filters.q === "string" && typeof filters.category === "string" && !qIsTheField(filters.q, filters.category)) {
    const { category: field, ...rest } = filters;
    // The model's own chip for the field goes with it: the page builds "Read as:" from `interpreted` when nothing
    // was dropped, and a "Data & AI" chip there would state a filter the board never applied (re-review, live
    // interpreted ["Remote","Entry-level","Data & AI"]). A chip goes when it has a word of the field's that q does not.
    const fieldWords = new Set(String(field).toLowerCase().split(/[,_\s]+/).filter(Boolean));
    const qWords = new Set(String(filters.q).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
    const chips = Array.isArray(parsed.interpreted)
      ? parsed.interpreted.filter((c) => {
        if (typeof c !== "string") return false;
        const words = c.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
        return !words.some((w) => (fieldWords.has(w) || fieldWords.has(w.replace(/s$/, ""))) && !qWords.has(w));
      })
      : parsed.interpreted;
    return finish(rest, dropped, { ...parsed, interpreted: chips });
  }
  return finish(filters, dropped, parsed);
}

/** q is only the words of the field(s) it sits beside ("healthcare", "data ai"), not a role. */
function qIsTheField(q: string, category: string): boolean {
  const fieldWords = new Set(category.toLowerCase().split(/[,_\s]+/).filter(Boolean));
  const words = q.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && w !== "jobs" && w !== "job" && w !== "roles");
  return words.length > 0 && words.every((w) => fieldWords.has(w));
}

function finish(filters: Record<string, NlValue>, dropped: string[], parsed: Record<string, unknown>): NlParse {
  const strings = (v: unknown, n: number): string[] =>
    Array.isArray(v)
      ? v.filter((x): x is string => typeof x === "string").map((s) => s.trim()).filter(Boolean).slice(0, n)
      : [];

  return {
    filters,
    applied: Object.keys(filters),
    dropped,
    interpreted: strings(parsed.interpreted, 6),
    notMapped: strings(parsed.notMapped, 4),
  };
}
