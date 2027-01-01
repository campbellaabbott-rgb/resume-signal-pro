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
import {
  AU_STATES, AU_STATES_SHARED, BR_STATES, CITIES, countrySignals, IE_COUNTIES, IE_COUNTY_CITY,
  PARIS_DEPARTEMENTS, REGIONS, UK_AREAS,
} from "./place-tables.ts";

// 2026-12-24.1 (match1224): the headers the 12-24 accuracy run could not read
// (place-tables.ts), each only where its shape is unambiguous, and only after
// every comma-structured read above has found nothing. Corpus and per-case
// main-vs-new: src/test/match-1224/resume-place-corpus.json.
export const RESUME_PLACE_VERSION = "2026-12-24.1";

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
const NOT_A_CITY = /^(remote|hybrid|onsite|on-site|usa|us|uk|phone|email|mobile|tel|linkedin|github|portfolio|address|location|inc|llc|ltd|corp|co|unit|suite|apt|flat|building|floor|room|block|sector|box|po box|p\.o\. box)$/i;

/** Words that open a segment without being part of the place ("Location: Austin, TX"). */
const LEAD_LABEL = /^(?:(?:home\s+)?address|location|located in|based in|lives in|residence|city|home)\s*[:\-–]?\s*/i;

/** Lines that start the body: a section heading. */
const HEADING = /^(?:professional\s+|work\s+|relevant\s+|clinical\s+|teaching\s+|career\s+)?(?:experience|employment(?: history)?|work history|career history|education|skills|technical skills|core competencies|summary|professional summary|profile|professional profile|objective|career objective|certifications?|licen[cs]es?(?: (?:&|and) certifications?)?|projects?|volunteer(?:ing)?|publications|awards|qualifications|about(?: me)?|highlights)\s*:?$|^(?:pers[öo]nliche daten|personal details|kontakt|datos personales|informations personnelles|personalia|berufserfahrung|berufliche erfahrung|ausbildung|kenntnisse|kurzprofil|profil|exp[ée]riences?(?: professionnelles?)?|formation|comp[ée]tences|werkervaring|opleiding|vaardigheden|experiencia(?: laboral| profesional)?|formaci[óo]n|educaci[óo]n|habilidades|perfil|esperienz[ae](?: lavorative?| professionali?)?|istruzione|competenze|experi[êe]ncia(?: profissional)?|forma[çc][ãa]o|do[śs]wiadczenie(?: zawodowe)?|wykszta[łl]cenie|umiej[ęe]tno[śs]ci)\s*:?$/i;
/** A date range, the mark of a job or degree line. */
const DATE_RANGE = /\b(?:19|20)\d\d\s*(?:[-–—]|to|bis|à|a|al|até|tot)\s*(?:(?:19|20)\d\d|present|current|now|heute|aktuell|today|aujourd['’]hui|actualidad|presente|hoy|actual|atual|heden|oggi|obecnie)(?![\p{L}])|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(?:19|20)\d\d\b|\b(?:summer|spring|fall|autumn|winter)\s+(?:19|20)\d\d\b/iu;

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


// ---------------------------------------------------------------------------
// THE WIDER READS (2026-12-24.1). Each runs only when every comma-structured
// read above found nothing on any header line, so a header main already read
// reads the same. Each needs its own unambiguous shape; a header's phone code
// or email domain that names a different country vetoes the read.
// ---------------------------------------------------------------------------

type Place = Omit<ResumePlace, "source" | "remote">;

/** True when nothing in the header contradicts the country, or it says the same one. */
const agrees = (cc: string, sig: Set<string>): boolean => sig.size === 0 || sig.has(cc);

/** Everything the header points at is this one country. */
const onlyHere = (cc: string, sig: Set<string>): boolean => sig.has(cc) && [...sig].every((x) => x === cc);

/**
 * A gazetteer city: a sure one unless the header points elsewhere; a shared
 * name only when everything in the header points here (a North American
 * phone number says US as much as Canada, so it never makes "Vancouver"
 * Canadian).
 */
function gazetteer(name: string, sig: Set<string>): Place | null {
  const hit = CITIES.get(name.trim().toLowerCase());
  if (!hit) return null;
  const [, cc, sure] = hit;
  if (sure ? !agrees(cc, sig) : !onlyHere(cc, sig)) return null;
  return { city: name.trim(), country: cc };
}

/** "detroit mi 48205" → "Detroit". Only an all-lower-case name is recased. */
const recase = (s: string): string =>
  s === s.toLowerCase() ? s.replace(/(^|[\s-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase()) : s;

const LOOSE_CITY = /^[\p{L}][\p{L}.'’ -]{1,40}$/u;
const okCity = (s: string): boolean =>
  LOOSE_CITY.test(s) && !NOT_A_CITY.test(s) && s.split(/\s+/).length <= 4 && !/^(?:co\.?|county)\s/i.test(s);

/** "Dublin 7" and "Dublin 15" are Dublin; an Indian PIN after a state is dropped. */
const tidyPart = (p: string): string =>
  p.trim().replace(/^(dublin)\s+\d{1,2}w?$/i, "$1").replace(/\s+\d{3}\s?\d{3}$/, "").replace(US_ZIP, "").trim();

/** "Co. Cork" / "County Kildare" → the county, or null. */
function irishCounty(p: string): string | null {
  const m = /^(?:co\.?|county)\s+([a-z]+)$/i.exec(p.trim());
  return m && IE_COUNTIES.has(m[1].toLowerCase()) ? m[1] : null;
}

/**
 * Reads main's comma reader gets wrong: "Perth, WA" is Western Australia and
 * "Recife, PE" is Pernambuco, not Washington or Prince Edward Island. Only a
 * known Australian or Brazilian city before the code, and never against a
 * North American phone number.
 */
function overrideSegment(rawSeg: string, sig: Set<string>): Place | null {
  const seg = rawSeg.replace(LEAD_LABEL, "").trim();
  const m = /^([\p{L}][\p{L}.'’ -]{1,40}),\s*([A-Z]{2})$/u.exec(seg);
  if (!m || sig.has("US")) return null;
  const hit = CITIES.get(m[1].trim().toLowerCase());
  if (!hit) return null;
  if (hit[1] === "AU" && AU_STATES_SHARED.has(m[2])) return { city: m[1].trim(), country: "AU" };
  if (hit[1] === "BR" && BR_STATES.has(m[2])) return { city: m[1].trim(), country: "BR" };
  return null;
}

/** The shapes that carry a postcode, on one candidate string. */
function readPostcoded(last: string, sig: Set<string>): Place | null {
  let m: RegExpExecArray | null;
  // US with the zip, whatever the case or comma: "detroit mi 48205", "south philly, PA 19148".
  if ((m = /^(.+?),?\s+([A-Za-z]{2})\s+\d{5}(?:-\d{4})?$/.exec(last))) {
    const city = tidyPart(m[1]), st = stateCode(m[2]);
    if (st && !CA_PROVINCES.has(st) && okCity(city) && agrees("US", sig)) return { city: recase(city), state: st, country: "US" };
  }
  // Canada with the postal code and no comma: "Halifax NS B3H 1A1".
  if ((m = /^(.+?),?\s+([A-Z]{2})\s+[A-CEGHJ-NPR-TVXY]\d[A-Z]\s?\d[A-Z]\d$/.exec(last))) {
    const city = m[1].trim(), st = m[2];
    if (CA_PROVINCES.has(st) && okCity(city) && agrees("CA", sig)) return { city, state: st, country: "CA" };
  }
  // Australia: "Joondalup WA 6027", "Carlton VIC 3053"; without the postcode only
  // the codes no US state shares ("Parramatta NSW").
  if ((m = /^(.+?),?\s+(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)(?:\s+(\d{4}))?$/.exec(last))) {
    const city = m[1].trim();
    if (AU_STATES.has(m[2]) && (m[3] || !AU_STATES_SHARED.has(m[2])) && okCity(city) && agrees("AU", sig)) return { city, country: "AU" };
  }
  // A UK outward code alone after the city: "Leeds LS11", "Peckham, London SE15".
  if ((m = /^(.+?)\s+([A-Z]{1,2})(\d[A-Z\d]?)$/.exec(last))) {
    const city = m[1].trim();
    if (UK_AREAS.has(m[2]) && okCity(city) && agrees("GB", sig)) return { city, country: "GB" };
  }
  // The Netherlands: "1012 AB Amsterdam". Not the US street directions.
  if ((m = /^(\d{4})\s?([A-Z]{2})\s+(.+)$/.exec(last))) {
    const city = m[3].trim();
    if (!/^(?:SA|SD|SS|NE|NW|SE|SW)$/.test(m[2]) && okCity(city) && !/\b(?:st|street|ave|avenue|rd|road|blvd|dr|drive|ln|lane|way)\.?$/i.test(city) && agrees("NL", sig)) {
      return { city, country: "NL" };
    }
  }
  // Portugal: "1000-001 Lisboa".
  if ((m = /^\d{4}-\d{3}\s+(.+)$/.exec(last)) && okCity(m[1].trim()) && agrees("PT", sig)) return { city: m[1].trim(), country: "PT" };
  // A postcode before the city: "10115 Berlin", "75011 Paris", "00184 Roma".
  if ((m = /^(\d{4,5})\s+(.+)$/.exec(last))) {
    const city = m[2].trim();
    if (okCity(city)) {
      const g = gazetteer(city, sig);
      if (g) return g;
      // A city we do not list, when the phone or domain names exactly one country that writes five digits first.
      const five = [...sig].filter((x) => ["DE", "FR", "ES", "IT"].includes(x));
      if (m[1].length === 5 && five.length === 1 && sig.size === five.length) return { city, country: five[0] };
    }
  }
  return null;
}

function readWide(rawSeg: string, sig: Set<string>): Place | null {
  const seg = rawSeg.replace(LEAD_LABEL, "").replace(/\s+/g, " ").trim();
  if (!seg || /@|https?:|www\./i.test(seg)) return null;
  const tail = seg.split(",").map((p) => p.trim()).filter(Boolean);
  // The postcode shapes are read on the last comma part ("Leeds LS11") and on
  // the last two ("south philly, PA 19148", "Bunbury, WA 6230").
  for (const last of [tail[tail.length - 1] ?? "", tail.slice(-2).join(", ")]) {
    const hit = readPostcoded(last, sig);
    if (hit) return hit;
  }
  let m: RegExpExecArray | null;

  // "Getafe (Madrid)", "Boulogne-Billancourt (92)", "Bordeaux (33)".
  if ((m = /^(.+?)\s*\(([^)]+)\)$/.exec(seg))) {
    const town = m[1].trim(), inner = m[2].trim();
    if (/^\d{2}$/.test(inner) && okCity(town) && agrees("FR", sig)) {
      return { city: PARIS_DEPARTEMENTS.has(inner) ? "Paris" : town, country: "FR" };
    }
    if (okCity(town)) {
      const g = gazetteer(inner, sig);
      if (g) return g;
    }
  }
  // "Co. Galway" on its own.
  const county = irishCounty(seg);
  if (county && agrees("IE", sig)) return { city: county, country: "IE" };

  // "Town, Region" and "Area, City".
  const parts = seg.replace(/\((?:[^)]*)\)/g, " ").split(",").map(tidyPart).filter(Boolean);
  const joined = parts.join(", ");
  if (joined !== seg) {
    const again = readSegment(joined);
    if (again && agrees(again.country ?? "", sig)) return again;
  }
  for (let i = 0; i + 1 < parts.length && i < 3; i++) {
    const town = parts[i], region = parts[i + 1];
    if (!okCity(town) || /\d/.test(town)) continue;
    const ie = irishCounty(region);
    if (ie && agrees("IE", sig)) return { city: IE_COUNTY_CITY.has(ie.toLowerCase()) ? ie : town, country: "IE" };
    const rc = REGIONS.get(region.toLowerCase());
    if (rc && agrees(rc, sig)) return { city: town, country: rc };
    const g = gazetteer(region, sig);
    if (g) return g;
    // "Wrocław, Polska": a city the capitalised-ASCII reader above cannot spell.
    const whole = wholeCountry(region);
    if (whole && agrees(whole, sig) && !stateCode(region)) return { city: town, country: whole };
  }
  return null;
}

/** On the contact line only: a city alone between separators ("Bristol | ..."), "Glasgow (Southside)", "Dublin 15". */
function readBare(rawSeg: string, sig: Set<string>): Place | null {
  const seg = tidyPart(rawSeg.replace(LEAD_LABEL, "").replace(/\((?:[^)]*)\)/g, " ").replace(/\s+/g, " "));
  if (!seg || seg.includes(",")) return null;
  return gazetteer(seg, sig);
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
  const sig = countrySignals(lines.join(" | "));
  for (const l of ordered) {
    for (const seg of l.split(SEGMENT_SPLIT)) {
      if (!found) found = overrideSegment(seg, sig) ?? readSegment(seg);
    }
  }
  // Only when no line held a comma-structured place: the wider shapes, then a
  // bare city on the contact line.
  for (const l of ordered) {
    for (const seg of l.split(SEGMENT_SPLIT)) {
      if (!found) found = readWide(seg, sig);
    }
  }
  for (const l of lines.filter(contact)) {
    for (const seg of l.split(SEGMENT_SPLIT)) {
      if (!found) found = readBare(seg, sig);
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
