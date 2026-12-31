/**
 * GOOGLE FOR JOBS READINESS: THE GUARD EVERY JOBPOSTING BLOCK IS READ BACK
 * AGAINST (get-found round 3, 2026-12-30).
 *
 * The owner's STOP switch (src/config/seo-switches.ts) has kept every
 * JobPosting off since 2026-11-29. Turning it back on is the owner's decision
 * after the clean-days check (scripts/google-for-jobs-clean-days.mjs). This
 * module is what makes the switch the only remaining step: it states, field by
 * field, what Google requires and recommends, and it refuses any value the
 * posting's own row did not state.
 *
 * TWO READS:
 *   - jobPostingProblems(ld, row, description): the markup against the row it
 *     was built from, in two layers. (a) INDEPENDENT OF THE PRODUCER: each
 *     value is re-derived from the raw row with no helper postingJsonLdShape
 *     uses (rawRowProblems): datePosted is the row's own postedAt day (or
 *     today, never later); validThrough ends no later than that day + 30, the
 *     employer's own end date and the day the feed dropped the posting; every
 *     employmentType is the stated type or a word in the employer's own title;
 *     TELECOMMUTE stands only on a remote row the hiring system flagged; the
 *     description is a slice of the employer's text. (b) The producer's exact
 *     values, so drift between the two shows. A key this module does not know
 *     is an invented field.
 *   - servedJobPostingProblems(ld, html): the markup a baked page serves,
 *     against the page under it (the date it prints, the place it prints, the
 *     Remote word). The built-output guard reads every posting page with it.
 *
 * WHAT IS LEFT OUT ON PURPOSE, AND STAYS OUT:
 *   - baseSalary: owner decision (growth decision 1, SEO-016). Google's
 *     reference says only the employer may provide it, and the board's figure
 *     is our reading of the employer's text, annualised. The employer's words
 *     stay on the visible page.
 *   - hiringOrganization.sameAs and logo: the board carries no employer-stated
 *     website or logo. A Workday or Greenhouse host is the vendor's, not the
 *     employer's own site, and a guessed domain is an invented field.
 */
import {
  BOARD_FRESH_WINDOW_DAYS,
  jdTextOnce,
  localityProblem,
  postingDatePosted,
  postingEmployer,
  postingEmploymentTypes,
  postingMarkupGate,
  postingMarkupTitle,
  postingPagePath,
  postingPathParts,
  postingValidThrough,
  type PostingRow,
} from "./posting-page";

/** Google's required JobPosting properties (developers.google.com/search/docs/appearance/structured-data/job-posting). */
export const G4J_REQUIRED = Object.freeze(["title", "description", "datePosted", "hiringOrganization", "jobLocation"] as const);

/** Google's recommended JobPosting properties. */
export const G4J_RECOMMENDED = Object.freeze([
  "applicantLocationRequirements",
  "baseSalary",
  "directApply",
  "employmentType",
  "identifier",
  "jobLocationType",
  "validThrough",
] as const);

/** Every key a JobPosting here may carry. Anything else is an invented field. baseSalary is not one of them (SEO-016). */
export const G4J_ALLOWED_KEYS: ReadonlySet<string> = new Set([
  "@context",
  "@type",
  "title",
  "description",
  "datePosted",
  "validThrough",
  "hiringOrganization",
  "jobLocation",
  "applicantLocationRequirements",
  "jobLocationType",
  "employmentType",
  "directApply",
  "identifier",
  "url",
]);

/** hiringOrganization's keys: no sameAs or logo, because the board states neither. */
const ORG_KEYS: ReadonlySet<string> = new Set(["@type", "name"]);
const ADDRESS_KEYS: ReadonlySet<string> = new Set(["@type", "streetAddress", "addressLocality", "addressRegion", "postalCode", "addressCountry"]);
/** Google's employmentType values. */
export const G4J_EMPLOYMENT_TYPES: ReadonlySet<string> = new Set(["FULL_TIME", "PART_TIME", "CONTRACTOR", "TEMPORARY", "INTERN", "VOLUNTEER", "PER_DIEM", "OTHER"]);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const nonEmpty = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const END_OF_DAY = /^(\d{4}-\d{2}-\d{2})T23:59:59\+00:00$/;
const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined ? [] : [v]);

/**
 * THE SHAPE RULES: what any JobPosting here must be, with no row to compare.
 * Required fields present, no key outside the allowed set, values in Google's
 * shapes, TELECOMMUTE only as the pair Google describes.
 */
export function jobPostingShapeProblems(ld: unknown): string[] {
  const out: string[] = [];
  if (!isObj(ld)) return ["not an object"];
  if (ld["@type"] !== "JobPosting") out.push(`@type is ${JSON.stringify(ld["@type"])}, not JobPosting`);
  if (ld["@context"] !== "https://schema.org") out.push("@context is not https://schema.org");
  for (const k of Object.keys(ld)) if (!G4J_ALLOWED_KEYS.has(k)) out.push(`invented field ${k}`);
  if (!nonEmpty(ld.title)) out.push("required title missing");
  if (!nonEmpty(ld.description)) out.push("required description missing");
  // Google reads the description as HTML; a script, style or frame tag in it
  // is never the employer's job text.
  else if (/<\s*\/?\s*(script|style|iframe|object|embed)\b/i.test(ld.description)) out.push("description carries a script, style or frame tag");
  if (!(typeof ld.datePosted === "string" && DAY.test(ld.datePosted))) out.push("required datePosted missing or not a day");
  const org = ld.hiringOrganization;
  if (!isObj(org) || org["@type"] !== "Organization" || !nonEmpty(org.name)) out.push("required hiringOrganization missing");
  else for (const k of Object.keys(org)) if (!ORG_KEYS.has(k)) out.push(`invented field hiringOrganization.${k}`);
  if ("validThrough" in ld) {
    const m = typeof ld.validThrough === "string" ? END_OF_DAY.exec(ld.validThrough) : null;
    if (!m) out.push("validThrough is not an end-of-day stamp");
    else if (typeof ld.datePosted === "string" && DAY.test(ld.datePosted)) {
      if (m[1] < ld.datePosted) out.push("validThrough before datePosted");
      if (m[1] > addDays(ld.datePosted, BOARD_FRESH_WINDOW_DAYS)) out.push(`validThrough past datePosted + ${BOARD_FRESH_WINDOW_DAYS} days`);
    }
  }
  const telecommute = ld.jobLocationType === "TELECOMMUTE";
  if ("jobLocationType" in ld && !telecommute) out.push(`jobLocationType ${JSON.stringify(ld.jobLocationType)}`);
  if (telecommute) {
    const req = ld.applicantLocationRequirements;
    if (!isObj(req) || req["@type"] !== "Country" || !nonEmpty(req.name)) out.push("TELECOMMUTE without an applicant country");
  } else if ("applicantLocationRequirements" in ld) out.push("applicantLocationRequirements without TELECOMMUTE");
  const place = ld.jobLocation;
  if (place !== undefined) {
    const address = isObj(place) ? place.address : null;
    if (!isObj(place) || place["@type"] !== "Place" || !isObj(address) || address["@type"] !== "PostalAddress") out.push("jobLocation is not a Place with a PostalAddress");
    else {
      for (const k of Object.keys(address)) if (!ADDRESS_KEYS.has(k)) out.push(`invented field jobLocation.address.${k}`);
      if (!(typeof address.addressCountry === "string" && /^[A-Z]{2}$/.test(address.addressCountry))) out.push("jobLocation without a two-letter addressCountry");
      const locality = address.addressLocality;
      if (locality !== undefined) {
        const why = typeof locality === "string" ? localityProblem(locality, address) : "not a string";
        if (why) out.push(`addressLocality ${JSON.stringify(locality)}: ${why}`);
        if (typeof locality === "string" && /\bremote\b/i.test(locality)) out.push("Remote in the locality slot");
      }
    }
  } else if (!telecommute) out.push("required jobLocation missing (and not TELECOMMUTE)");
  for (const t of asList(ld.employmentType)) if (typeof t !== "string" || !G4J_EMPLOYMENT_TYPES.has(t)) out.push(`employmentType ${JSON.stringify(t)} is not one of Google's`);
  if ("directApply" in ld && ld.directApply !== false) out.push("directApply is not false (the application happens on the employer's system)");
  if ("identifier" in ld) {
    const id = ld.identifier;
    if (!isObj(id) || id["@type"] !== "PropertyValue" || !nonEmpty(id.name) || !nonEmpty(id.value)) out.push("identifier is not a PropertyValue with a name and a value");
  }
  return out;
}

/**
 * THE MARKUP AGAINST THE ROW IT WAS BUILT FROM. Returns every problem, or []
 * when each value is the one the row states. `opts.now` is the bake's clock.
 */
export function jobPostingProblems(
  ld: unknown,
  row: PostingRow,
  description: string | null | undefined,
  opts: { site: string; now?: Date },
): string[] {
  const out = jobPostingShapeProblems(ld);
  if (!isObj(ld)) return out;
  const now = opts.now ?? new Date();
  for (const p of rawRowProblems(ld, row, description, now)) if (!out.includes(p)) out.push(p);
  const job = postingMarkupGate(row, description, { now });
  if (!job) return [...out, "markup for a row the bake's gate refuses"];
  if (!job.postedAt) return out;
  const want = (k: string, v: unknown, why: string) => {
    if (JSON.stringify(ld[k]) !== JSON.stringify(v)) out.push(`${k} ${JSON.stringify(ld[k])} is not ${why} (${JSON.stringify(v)})`);
  };
  want("title", postingMarkupTitle(job), "the employer's own title");
  want("description", typeof description === "string" ? jdTextOnce(description).trim() : "", "the employer's own description");
  // THE EMPLOYER'S DATE, NEVER OURS (stat provenance): datePosted is the row's
  // postedAt, which the board fills only from the employer's system.
  want("datePosted", postingDatePosted(job.postedAt, now), "the employer's stated date");
  const through = postingValidThrough(job, now);
  if (through === null) {
    if ("validThrough" in ld) out.push("validThrough with no window to state");
  } else want("validThrough", `${through}T23:59:59+00:00`, "the employer's end date or the board's window, whichever ends first");
  const employer = postingEmployer(job);
  const org = ld.hiringOrganization;
  if (isObj(org) && org.name !== employer) out.push(`hiringOrganization ${JSON.stringify(org.name)} is not the employer the page names (${JSON.stringify(employer)})`);
  const path = postingPagePath(job.id);
  want("url", path ? `${opts.site}${path}` : null, "the page's own address");
  want("directApply", false, "false");
  const key = postingPathParts(job.id)?.key ?? null;
  if (isObj(ld.identifier) && (ld.identifier.value !== key || ld.identifier.name !== employer)) out.push("identifier is not the employer's own requisition key under its name");
  // REMOTE: TELECOMMUTE only on the hiring system's own remote field, and only
  // where the board's trinary work mode says remote.
  if (ld.jobLocationType === "TELECOMMUTE") {
    if (job.workMode !== "remote") out.push(`TELECOMMUTE on a row whose work mode is ${JSON.stringify(job.workMode ?? null)}`);
    else if (job.workModeSource !== "vendor") out.push("TELECOMMUTE from a location label, not the hiring system's own remote field");
    const req = ld.applicantLocationRequirements;
    if (isObj(req) && req.name !== job.country) out.push("applicant country is not the row's country");
  }
  const address = isObj(ld.jobLocation) && isObj(ld.jobLocation.address) ? ld.jobLocation.address : null;
  if (address && address.addressCountry !== String(job.country ?? "").trim().toUpperCase()) out.push("addressCountry is not the row's country");
  // THE STATED TYPE, OR NONE: the employer's own type and what its own title says.
  const types = postingEmploymentTypes(job, typeof description === "string" ? jdTextOnce(description).trim() : "");
  const got = asList(ld.employmentType);
  if (JSON.stringify(got) !== JSON.stringify(types)) out.push(`employmentType ${JSON.stringify(got)} is not what the employer stated (${JSON.stringify(types)})`);
  return out;
}

/** The schema job types the stated type can name, read without the producer's table. */
const STATED_TYPE: Record<string, string> = {
  full_time: "FULL_TIME", "full time": "FULL_TIME", "full-time": "FULL_TIME", fulltime: "FULL_TIME",
  part_time: "PART_TIME", "part time": "PART_TIME", "part-time": "PART_TIME", parttime: "PART_TIME",
  contract: "CONTRACTOR", contractor: "CONTRACTOR", temporary: "TEMPORARY", temp: "TEMPORARY", seasonal: "TEMPORARY",
  intern: "INTERN", internship: "INTERN", per_diem: "PER_DIEM", "per diem": "PER_DIEM", volunteer: "VOLUNTEER",
};
/** The job types the employer's own title words can justify (a superset of what the producer reads). */
const TITLE_TYPE: [RegExp, string][] = [
  [/\bcontract(?:or)?\b/i, "CONTRACTOR"],
  [/\b(?:seasonal|temporary|temp)\b/i, "TEMPORARY"],
  [/\bintern(?:ship)?s?\b|\bco-?op\b|\bpraktikum\b|\bstagiaire\b|\bstage\b/i, "INTERN"],
  [/\bpart[\s-]?time\b/i, "PART_TIME"],
  [/\bfull[\s-]?time\b/i, "FULL_TIME"],
  [/\bper[\s-]?diem\b|\bprn\b/i, "PER_DIEM"],
];
/** Text compared as text: the common entities decoded, the feed's stray "undefined" lines out, spaces collapsed, case folded. */
const plain = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/^[ \t]*undefined[ \t]*$/gm, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/**
 * THE MARKUP AGAINST THE RAW ROW, WITH NO HELPER THE PRODUCER USES: the
 * independent half of jobPostingProblems, so a bug in a shared helper (a
 * window that forgets the employer's end date, a type guessed from a
 * description) is still caught.
 */
export function rawRowProblems(ld: Record<string, unknown>, row: PostingRow, description: string | null | undefined, now: Date): string[] {
  const out: string[] = [];
  const today = now.toISOString().slice(0, 10);
  const posted = typeof row.postedAt === "string" && /^\d{4}-\d{2}-\d{2}/.test(row.postedAt) ? row.postedAt.slice(0, 10) : null;
  if (!posted) return ["markup for a row with no date its employer stated"];
  const wantPosted = posted > today ? today : posted;
  if (ld.datePosted !== wantPosted) out.push(`datePosted ${JSON.stringify(ld.datePosted)} is not the row's own posted day (${wantPosted})`);
  const ends = [addDays(wantPosted, BOARD_FRESH_WINDOW_DAYS)];
  if (typeof row.employerValidThrough === "string" && /^\d{4}-\d{2}-\d{2}/.test(row.employerValidThrough)) ends.push(row.employerValidThrough.slice(0, 10));
  if (typeof row.missingSince === "string" && /^\d{4}-\d{2}-\d{2}/.test(row.missingSince)) ends.push(row.missingSince.slice(0, 10));
  const latest = ends.reduce((a, b) => (b < a ? b : a));
  const vt = typeof ld.validThrough === "string" ? ld.validThrough.slice(0, 10) : null;
  if (vt && vt > latest) out.push(`validThrough ${vt} runs past the row's own end (${latest}: posted + ${BOARD_FRESH_WINDOW_DAYS}, the employer's end date, the day the feed dropped it)`);
  if (vt && vt < today) out.push("validThrough already past: an expired posting is marked up");
  if (row.missingSince) out.push("markup on a posting its employer's feed no longer serves");
  const stated = row.employmentType ? STATED_TYPE[String(row.employmentType).toLowerCase().replace(/\s+/g, " ").trim()] : undefined;
  const title = String(row.title ?? "");
  for (const t of asList(ld.employmentType)) {
    if (t === stated) continue;
    if (TITLE_TYPE.some(([re, type]) => type === t && re.test(title))) continue;
    out.push(`employmentType ${JSON.stringify(t)} is neither the stated type nor a word in the employer's title`);
  }
  if (ld.jobLocationType === "TELECOMMUTE" && !(row.workMode === "remote" && row.workModeSource === "vendor")) out.push("TELECOMMUTE on a row the hiring system did not flag remote");
  if ("baseSalary" in ld) out.push("baseSalary (owner decision SEO-016: pay is never in the markup)");
  if (typeof ld.description === "string" && typeof description === "string") {
    // Every line of the markup's description is a line of the employer's text
    // (the producer only drops whole lines: a repeated paragraph, "undefined").
    const src = plain(description);
    for (const line of ld.description.split("\n")) {
      const l = plain(line);
      if (l && !src.includes(l)) { out.push(`description carries text that is not the employer's ("${l.slice(0, 80)}")`); break; }
    }
  }
  if (isObj(ld.hiringOrganization) && !nonEmpty(row.company)) out.push("hiringOrganization on a row that names no employer");
  return out;
}

/** Which of Google's required and recommended fields a JobPosting carries. */
export function jobPostingCoverage(ld: unknown): Record<string, boolean> {
  const o = isObj(ld) ? ld : {};
  const has = (k: string) => k in o && o[k] !== undefined && o[k] !== null;
  const cov: Record<string, boolean> = {};
  for (const k of G4J_REQUIRED) cov[k] = k === "jobLocation" ? has("jobLocation") || o.jobLocationType === "TELECOMMUTE" : has(k);
  for (const k of G4J_RECOMMENDED) cov[k] = has(k);
  const org = isObj(o.hiringOrganization) ? o.hiringOrganization : {};
  cov["hiringOrganization.sameAs"] = "sameAs" in org;
  const address = isObj(o.jobLocation) && isObj(o.jobLocation.address) ? o.jobLocation.address : {};
  cov["jobLocation.addressLocality"] = "addressLocality" in address;
  return cov;
}

/** The JSON-LD blocks of a page's HTML, parsed; a block that does not parse is returned as the string "unparsable". */
export function jsonLdBlocks(html: string): unknown[] {
  const out: unknown[] = [];
  for (const m of String(html).matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const v = JSON.parse(m[1]);
      for (const x of Array.isArray(v) ? v : [v]) out.push(x);
    } catch {
      out.push("unparsable");
    }
  }
  return out;
}

/** Every JobPosting among a page's JSON-LD blocks, @graph members included. */
export function jobPostingsIn(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const visit = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(visit);
    if (!isObj(v)) return;
    if (v["@type"] === "JobPosting" || (Array.isArray(v["@type"]) && v["@type"].includes("JobPosting"))) out.push(v);
    if (Array.isArray(v["@graph"])) v["@graph"].forEach(visit);
  };
  jsonLdBlocks(html).forEach(visit);
  return out;
}

/**
 * THE MARKUP A BAKED PAGE SERVES, AGAINST THE PAGE UNDER IT. The page prints
 * "Posted YYYY-MM-DD, as stated by the employer" and, right under its h1, its
 * employer and place line ("— Remote" where the row is remote): the markup
 * may not claim more. `opts.buildDay` is the day the page was built: a
 * datePosted one day before the printed date is the clamp only when the
 * printed date is after it.
 */
export function servedJobPostingProblems(ld: unknown, html: string, opts: { buildDay?: string } = {}): string[] {
  const out = jobPostingShapeProblems(ld);
  if (!isObj(ld)) return out;
  const text = String(html);
  // A system that moves its date prints it as a feed date (full debug D2): the same day, hedged.
  const said = /Posted (\d{4}-\d{2}-\d{2}), as stated by the employer|Feed date (\d{4}-\d{2}-\d{2});/.exec(text);
  const printed = said ? said[1] ?? said[2] ?? null : null;
  const clampOk = (d: string) => (opts.buildDay ? printed! > opts.buildDay && d === opts.buildDay : d === addDays(printed!, -1));
  if (!printed) out.push("the page prints no employer-stated date");
  else if (typeof ld.datePosted === "string" && ld.datePosted > printed) out.push(`datePosted ${ld.datePosted} is later than the date the page prints (${printed})`);
  else if (typeof ld.datePosted === "string" && ld.datePosted < printed && !clampOk(ld.datePosted)) out.push(`datePosted ${ld.datePosted} is earlier than the date the page prints (${printed})`);
  if (opts.buildDay && typeof ld.validThrough === "string" && ld.validThrough.slice(0, 10) < opts.buildDay) out.push("validThrough already past when the page was built");
  if (/<meta[^>]+name=["']robots["'][^>]*noindex|<meta[^>]+content=["'][^"']*noindex[^"']*["'][^>]+name=["']robots["']/i.test(text)) out.push("JobPosting on a noindex page");
  if (/This posting is no longer listed|This posting no longer has a page of its own/.test(text)) out.push("JobPosting on a closed or retired posting's page");
  // The posting's own line: the first paragraph after its h1.
  const ownLine = /<\/h1>\s*<p>([\s\S]*?)<\/p>/.exec(text)?.[1] ?? "";
  if (ld.jobLocationType === "TELECOMMUTE" && !/ — Remote$/.test(ownLine.trim())) out.push("TELECOMMUTE on a page whose own line does not say Remote");
  const org = isObj(ld.hiringOrganization) ? ld.hiringOrganization.name : null;
  if (typeof org === "string" && ownLine && !ownLine.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').startsWith(org)) out.push(`hiringOrganization ${JSON.stringify(org)} is not the employer the page names`);
  if (/"baseSalary"/.test(text)) out.push("baseSalary somewhere on the page");
  return out;
}
