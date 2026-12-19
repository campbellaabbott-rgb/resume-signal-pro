/**
 * WHERE THE PERSON ON THIS RÉSUMÉ CAN WORK, READ OFF ITS HEADER.
 *
 * Measured live 2026-12-19 on twelve synthetic résumés (match bench): the
 * site's "jobs for my résumé" flow searched the résumé's first title with no
 * place at all, and 93.8% of its top-20 rows were in places the person cannot
 * work. A Chicago accountant was shown New Zealand, Tokyo and Riyadh; a
 * Seattle new grad got Mauritius at #1. P@10 5.8%. Passing the résumé's own
 * place to the same search, nothing else changed, gave 64.2%.
 *
 * THE HEADER ONLY. A résumé states where its writer lives once, in the contact
 * block above the first section heading ("Columbus, OH 43215 | maria@..."),
 * and names other places all through its job history ("Staff Accountant,
 * Grant Thornton, Chicago, IL, 2022 - Present"). A past employer's city is not
 * where the person lives, so a line under a heading, or any line that carries
 * a date range, is never read. A header that names no place answers
 * `source: "none"`; the caller then searches without one, which is what every
 * reader had before this existed. A wrong place hides every job the reader
 * could have had, so no answer always beats a guessed one.
 *
 * WHAT COUNTS AS A PLACE, all comma-structured, because a bare capitalised
 * word in a header is as often a name or an employer as a city:
 *   - "City, ST" / "City, State" / "City, ST 12345", US states and Canadian
 *     provinces from the board's own alias table (location-terms.ts);
 *   - "City, Country" where the country segment is a whole country name the
 *     authorisation reader already knows (work-countries.ts), "UK" included;
 *   - "City, England/Scotland/Wales/Greater Manchester";
 *   - "City POSTCODE" for a UK postcode ("Leeds LS1 4AP") or a Canadian one.
 * Remote intent is a header word: "Remote", "(remote)", "open to remote",
 * "remote-first". "Remote sensing" and similar compounds are not intent.
 *
 * Pure, deterministic, no model call, no network: job-fit's fit-terms returns
 * it beside the terms, and the site turns it into a visible, clearable chip.
 */
import { STATE_ALIASES } from "../_shared/location-terms.ts";
import { countryMentions } from "../_shared/work-countries.ts";

export const RESUME_PLACE_VERSION = "2026-12-19.1";

export interface ResumePlace {
  city?: string;
  /** US state or Canadian province code ("OH", "ON"). */
  state?: string;
  /** ISO-3166 alpha-2. */
  country?: string;
  remote?: boolean;
  source: "header" | "none";
}

/** The board list filter a place becomes, and the one it widens to when thin. */
export interface PlaceFilter { location?: string; country?: string; workMode?: "remote" }
export interface PlaceSearch {
  kind: "near" | "remote";
  /** What the chip names: a state for a US city, a city elsewhere, a country for remote. */
  label: string;
  filter: PlaceFilter;
  /** Same country, remote. null when there is nothing wider that is still a place the person can work. */
  wider: { kind: "remote"; label: string; filter: PlaceFilter } | null;
}

const CA_PROVINCES = new Set(["AB", "BC", "MB", "NB", "NL", "NS", "ON", "PE", "QC", "SK", "NT", "NU", "YT"]);
const GB_REGION = /^(england|scotland|wales|northern ireland|greater manchester|greater london|west midlands|west yorkshire|merseyside)$/i;
const UK_POSTCODE = /\b([A-Z]{1,2}\d[A-Z\d]?)\s?(\d[A-Z]{2})\b/;
const CA_POSTCODE = /\b[A-CEGHJ-NPR-TVXY]\d[A-Z]\s?\d[A-Z]\d\b/;
const US_ZIP = /\s+\d{5}(?:-\d{4})?$/;

/** A city segment: capitalised words, no digits, no @, at most four words. */
const CITY = /^[A-ZÀ-Ý][A-Za-zÀ-ÿ.'’ -]{1,40}$/;
const NOT_A_CITY = /^(remote|hybrid|onsite|on-site|usa|us|uk|phone|email|mobile|tel|linkedin|github|portfolio|address|location|inc|llc|ltd|corp|co)$/i;

/** Words that open a segment without being part of the place ("Location: Austin, TX"). */
const LEAD_LABEL = /^(?:(?:home\s+)?address|location|located in|based in|lives in|residence|city|home)\s*[:\-–]?\s*/i;

/** Lines that start the body: a section heading. */
const HEADING = /^(?:professional\s+|work\s+|relevant\s+|clinical\s+|teaching\s+|career\s+)?(?:experience|employment(?: history)?|work history|career history|education|skills|technical skills|core competencies|summary|professional summary|profile|professional profile|objective|career objective|certifications?|licen[cs]es?(?: (?:&|and) certifications?)?|projects?|volunteer(?:ing)?|publications|awards|qualifications|about(?: me)?|highlights)\s*:?$/i;
/** A date range, the mark of a job or degree line. */
const DATE_RANGE = /\b(?:19|20)\d\d\s*(?:[-–—]|to)\s*(?:(?:19|20)\d\d|present|current|now)\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(?:19|20)\d\d\b|\b(?:summer|spring|fall|autumn|winter)\s+(?:19|20)\d\d\b/i;

const REMOTE_WORD = /\bremote\b(?!\s*(?:sens|monitor|patient|access|support tool|control|pilot|operat))/i;
const REMOTE_WISH = /\b(?:open to|seeking|looking for|prefer(?:s|ring)?|available for|interested in)\b[^.;]{0,40}\bremote\b/i;
/** Remote said as a constraint, not as intent ("no remote", "not open to remote"). */
const NOT_REMOTE = /\b(?:no|not|non)[\s-]+(?:open to\s+)?remote\b/i;

function stateCode(word: string): string | null {
  const w = word.trim().replace(/\.$/, "").toLowerCase();
  const hit = STATE_ALIASES[w];
  if (!hit) return null;
  const code = hit.names.find((n) => /^, [A-Z]{2}$/.test(n));
  return code ? code.slice(2) : null;
}

/** A whole segment that IS a country name ("United Kingdom", "UK", "USA"), never one that only contains one. */
function wholeCountry(seg: string): string | null {
  const norm = seg.replace(/\b([A-Za-z])\.(?=[A-Za-z]\.)/g, "$1").replace(/\./g, "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!norm) return null;
  // "us" is also a pronoun; as a whole comma segment of a place it is the country.
  if (norm === "us" || norm === "usa" || norm === "u s a") return "US";
  const hit = countryMentions(norm).find((m) => m.before === "" && m.alias === norm);
  return hit ? hit.code : null;
}

/** "Columbus, OH 43215", "Toronto, Ontario, Canada", "Manchester, United Kingdom". */
function readSegment(rawSeg: string): Omit<ResumePlace, "source" | "remote"> | null {
  let seg = rawSeg.replace(LEAD_LABEL, "").replace(/\((?:[^)]*)\)/g, " ").replace(/\s+/g, " ").trim();
  if (!seg || /@|https?:|www\./i.test(seg)) return null;

  // UK / Canadian postcode with a city before it, no comma needed.
  const uk = UK_POSTCODE.exec(seg);
  if (uk && !/\d{5}/.test(seg)) {
    const before = seg.slice(0, uk.index).replace(/,\s*$/, "").trim();
    const city = before.split(",").map((p) => p.trim()).filter(Boolean).pop() ?? "";
    if (city && CITY.test(city) && !NOT_A_CITY.test(city) && city.split(/\s+/).length <= 3) return { city, country: "GB" };
  }
  const caPost = CA_POSTCODE.exec(seg);
  if (caPost) seg = seg.replace(CA_POSTCODE, "").trim();

  const parts = seg.split(",").map((p) => p.trim().replace(US_ZIP, "").replace(UK_POSTCODE, "").trim()).filter(Boolean);
  if (parts.length < 2) return null;
  // Walk adjacent pairs so a street before the city does not sink the read:
  // "12 Elm St, Springfield, IL 62701".
  for (let i = 0; i + 1 < parts.length && i < 3; i++) {
    const city = parts[i];
    if (!CITY.test(city) || /\d/.test(city) || NOT_A_CITY.test(city) || city.split(/\s+/).length > 4) continue;
    const rest = parts.slice(i + 1);
    const region = rest[0];
    // A two-letter region must be written in capitals ("OH"), so "Columbus, oh" or a
    // stray word cannot become a state.
    const st = /^[A-Z]{2}\.?$/.test(region) || region.length > 2 ? stateCode(region) : null;
    if (st) {
      const isCa = CA_PROVINCES.has(st);
      const tail = rest.slice(1).map(wholeCountry).find(Boolean) ?? null;
      // "Toronto, CA" is California to the alias table; a trailing country decides.
      if (tail && tail !== (isCa ? "CA" : "US")) {
        if (tail === "CA" && st === "CA") continue;
        return { city, country: tail };
      }
      return { city, state: st, country: isCa ? "CA" : "US" };
    }
    if (GB_REGION.test(region)) return { city, country: "GB" };
    const cc = wholeCountry(region);
    if (cc) return { city, country: cc };
    if (caPost && rest.length >= 1) continue;
  }
  return null;
}

/** The lines above the first heading, stopping at the first dated (job or degree) line. At most eight. */
export function headerLines(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.length <= 48 && HEADING.test(line.replace(/[#*_=\-–—]+/g, " ").trim())) break;
    if (DATE_RANGE.test(line)) break;
    out.push(line);
    if (out.length >= 8) break;
  }
  return out;
}

const SEGMENT_SPLIT = /\s*(?:\||•|·|•|\t|\s{3,}|\s[-–—]\s(?=\S))\s*/;

export function readResumePlace(text: string): ResumePlace {
  const lines = headerLines(String(text ?? "").slice(0, 4000));
  let found: Omit<ResumePlace, "source" | "remote"> | null = null;
  let remote = false;
  let remoteCountry: string | null = null;
  // The contact line (the one with an email or phone) first, then the rest in order.
  const contact = (l: string) => /@|\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}|\+\d/.test(l);
  const ordered = [...lines.filter(contact), ...lines.filter((l) => !contact(l))];
  for (const l of ordered) {
    for (const seg of l.split(SEGMENT_SPLIT)) {
      if (!found) found = readSegment(seg);
    }
  }
  for (const l of lines) {
    if (NOT_REMOTE.test(l)) continue;
    // A short line (contact, headline) says it outright; in a sentence only a
    // stated wish counts, so "led remote teams" is not a remote seeker.
    if (l.length <= 90 ? REMOTE_WORD.test(l) : REMOTE_WISH.test(l)) {
      remote = true;
      // "Remote (US)", "Remote - United States", "US Remote"
      const m = /\bremote\b\s*[(\-–—,:]?\s*(?:in\s+(?:the\s+)?)?([A-Za-z. ]{2,20}?)\s*\)?\s*(?:$|[|,;•·])/i.exec(l) ?? /\b([A-Za-z.]{2,4})\s+remote\b/i.exec(l);
      const cc = m ? wholeCountry(m[1]) : null;
      if (cc) remoteCountry = cc;
    }
  }
  const out: ResumePlace = { source: "none" };
  if (found) Object.assign(out, found);
  if (remote) {
    out.remote = true;
    if (!out.country && remoteCountry) out.country = remoteCountry;
  }
  if (out.country) out.source = "header";
  return out;
}

const stateName = (code: string): string => {
  const hit = STATE_ALIASES[code.toLowerCase()];
  return hit?.names[0] ?? code;
};

/**
 * The board filter for a place. A US or Canadian city searches its STATE or
 * province, because the board's location filter takes one and a metro alone
 * is often a thin pool; elsewhere the city and its country. A remote seeker
 * searches remote roles in their country. No country, no search.
 */
export function placeSearch(p: ResumePlace | null | undefined): PlaceSearch | null {
  if (!p || p.source !== "header" || !p.country) return null;
  const cc = p.country;
  const remoteHere = { kind: "remote" as const, label: cc, filter: { workMode: "remote" as const, country: cc } };
  if (p.remote) return { kind: "remote", label: cc, filter: remoteHere.filter, wider: null };
  if (p.state && (cc === "US" || cc === "CA")) {
    return { kind: "near", label: stateName(p.state), filter: { location: stateName(p.state), country: cc }, wider: remoteHere };
  }
  if (p.city) return { kind: "near", label: p.city, filter: { location: p.city, country: cc }, wider: remoteHere };
  return null;
}
