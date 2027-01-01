/**
 * The checks engine's contract with R2 (design §9: `runChecks(fields, facts) → {outcome, results[]}`).
 * `fields` = what the poster typed (normalised by R2's form parser, never trusted).
 * `facts`  = everything the network/DB knows, gathered by R2/R8 BEFORE the call. The engine does no I/O.
 * A fact R2 could not gather is left undefined: every rule that needs it then fails closed (flags), never passes.
 */
import type { PayPeriod } from "./money.ts";

export type Outcome = "refuse" | "flag" | "pass";
export type PostKind = "role" | "project";
export type WorkMode = "onsite" | "hybrid" | "remote";
export type EmploymentType = "full_time" | "part_time" | "contract" | "temporary" | "internship";

export interface Evidence {
  /** What matched: a phrase id + the matched text, a host, a duplicate id. */
  detail: string;
  /** The matched text where there is one (≤ 120 chars). */
  match?: string;
  /** Which text view matched (plain, squashed, leetA, leetB) — an evasion shows up as a non-plain view. */
  view?: string;
}

export interface RuleResult {
  rule: string;
  outcome: Outcome;
  evidence: Evidence[];
  /** A phrase-based refusal the poster may turn into a flag with "Ask for a review" (design §4, review M4). */
  reviewable?: boolean;
  /** Set when the poster asked for a review and the refusal was converted to a flag. */
  reviewRequested?: boolean;
}

export interface CheckOutput {
  outcome: "refused" | "flagged" | "clean";
  version: number;
  /** Every rule that ran, including passes, so the stored revision shows what was checked. */
  results: RuleResult[];
  /** Description links that failed a link rule: rendered as plain text, never an anchor (review M9). */
  plainTextLinks: string[];
  /** 64-bit simhash (16 hex) of the description, for R2 to store for later D3 checks. */
  simhash: string;
}

export interface RolePay {
  min: number;
  max: number;
  currency: string;
  period: PayPeriod;
  plusCommission?: boolean;
  note?: string;
}

export interface ProjectBudget {
  type: "fixed" | "rate";
  min: number;
  /** A single figure: max = min. */
  max: number;
  currency: string;
  /** For a rate. */
  per?: "hour" | "day";
  deliveryBonus?: boolean;
  note?: string;
}

export type ProjectDuration = "lt_1w" | "1_4w" | "1_3m" | "gt_3m";

export interface ApplyHow {
  url?: string;
  email?: string;
}

export interface PostFields {
  kind: PostKind;
  title: string;
  description: string;
  workMode: WorkMode;
  /** ISO-3166 alpha-2, for onsite/hybrid. */
  country?: string;
  city?: string;
  /** ISO-3166-2 subdivision code without the country prefix (`CO`, `ON`), for pay-law rows. R5's select fills it. */
  regionCode?: string;
  /** Remote: the countries the employer hires in. */
  applicantCountries?: string[];
  employmentType?: EmploymentType;
  pay?: RolePay;
  /** M10: "benefits and other pay" line. */
  benefitsLine?: string;
  /** M10 Ontario answers. */
  existingVacancy?: boolean;
  aiScreening?: boolean;
  budget?: ProjectBudget;
  duration?: ProjectDuration;
  hoursPerWeek?: number;
  apply: ApplyHow;
  expiryDays: number;
  /** Rules the poster asked to turn from refuse into review ("Ask for a review"), with their note. */
  reviewRequest?: { rules: string[]; note: string };
}

export type PosterKind = "company" | "agency" | "individual";

/** The fetched apply page (R2 at submit, R8 daily): safeFetch result, read but never fetched here. */
export interface ApplyFetch {
  /** The URL that was fetched (the poster's). */
  requested: string;
  ok: boolean;
  httpStatus?: number;
  /** Every hop, first = requested, last = final (meta-refresh and inline `location=` hops included, review L5). */
  chain: string[];
  /** Visible text of the final page (≤ 50 KB), for A9. */
  pageText?: string;
  /** `name`/`id`/label text of form fields on the final page, for A9. */
  formFields?: string[];
  /** The board-UA and browser-UA bodies differ materially (R2/R8 decide "materially"). */
  cloaked?: boolean;
  error?: string;
}

export interface OwnerRule {
  kind: "phrase" | "host" | "domain" | "email";
  value: string;
  effect: "refuse" | "flag";
}

export interface DuplicateCandidate {
  postId: string;
  status: "live" | "waiting_review" | "closed" | "expired" | "draft" | "rejected" | "removed" | "suspended";
  /** ISO time it closed/expired, for the 7-day window. */
  endedAt?: string;
  sameAuthor: boolean;
  renewals: number;
}

export interface CheckFacts {
  /** ISO now (the engine never reads the clock). */
  now: string;
  /** The post being checked (an edit or renewal), so its own earlier revision is not its duplicate. */
  postId?: string;
  poster: {
    kind: PosterKind;
    /** Registrable domain the post is made under (company/agency). Individuals: undefined. */
    domain?: string;
    displayName: string;
    status: "active" | "suspended";
    /** The account has never posted before (T5: no change to outcomes, recorded only). */
    firstPostByAccount: boolean;
    /** Individuals: the account's code-proven email (A8 compares the respond address to it). */
    provenEmail?: string;
    /** Individuals: projects posted before this one (N1i counts the first 2). */
    priorProjects?: number;
    /** Individuals: an owner-raised fixed-budget cap in USD (default 25,000). */
    budgetCapUsd?: number;
  };
  employer?: {
    status: "active" | "held" | "banned";
    carriedTokens: string[];
    /** Owner-approved posts at this domain, ever. */
    approvedPosts: number;
    /** RDAP registration date (YYYY-MM-DD), null when RDAP answered without one / failed. undefined = not looked up. */
    rdapCreated?: string | null;
    /** Posts at this domain before this one. */
    priorPosts: number;
    /** A shared-mailbox domain (T6: .edu, ISP mail, alumni.*). */
    sharedMailbox: boolean;
    /** N1 homepage: resolved, and mentions the display name. undefined = not fetched. */
    homepage?: { resolved: boolean; mentionsName: boolean };
    /** The registrable domains of this employer's own carried boards (so they are never "lookalikes" of themselves). */
    ownCarriedDomains?: string[];
  };
  /** T2: registrable domains of carried employers (R2's domain index). */
  carriedDomains?: string[];
  /** T3: carried employers whose normalised name equals the display name's (R2 looks them up by name). */
  carriedNameMatches?: Array<{ name: string; token: string; domains: string[] }>;
  /** A1-A9 for the apply URL. undefined when the apply is by email, or the fetch was not made (→ A7 flags). */
  applyFetch?: ApplyFetch;
  /** A8: the apply/respond address's facts (R2 owns free-mail.ts and the PSL). */
  applyEmail?: { registrableDomain: string; freeMail: boolean; disposable: boolean };
  /** D1: a carried posting with the same clusterKey / title-trigram ≥ 0.9 in the same country. */
  carriedDuplicate?: { postingId: string; url?: string } | null;
  /** D2: same domain, same normalised title + location (see `titleLocationKey`). */
  sameDomainDuplicates?: DuplicateCandidate[];
  /** D3: simhashes of rb revisions from the last 120 days (any domain; the engine drops the poster's own). */
  recentSimhashes?: Array<{ hash: string; domain: string; postId: string }>;
  ownerRules?: OwnerRule[];
}
