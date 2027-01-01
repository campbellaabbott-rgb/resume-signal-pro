/**
 * ONE POSTING, ONE URL — the pure half, shared by the React page and the bake.
 *
 * A posting had no address. The board renders it in a dialog over the list, so
 * the only thing that ever identified it was a query parameter on the list URL,
 * and a query parameter is not a page: measured 2026-09-23 under a Googlebot
 * user-agent, /jobs?job=<any id> returned the SAME 12,377 bytes as /jobs, MD5
 * identical, with a canonical naming /jobs and no JobPosting markup in the
 * served bytes. A nonexistent id returned those same bytes too.
 *
 * Everything a posting page needs to be TRUE lives here, in one module, so the
 * static file the bake writes and the page React renders over it cannot drift:
 * the URL, the head copy, the structured data and the honesty gates on all of
 * it. scripts/prerender-seo.mjs imports this module through its esbuild data
 * entry; src/pages/JobPosting.tsx imports it directly.
 */

import { boardNamesItsHirer, decodeNameEntities, employerName, possessive } from "../../lib/company-display";

// The bake's own name gate and its rule for which rows get a page, read here
// so the job markup the app writes is the markup the bake writes (see
// postingMarkupGate below). Both modules are plain JavaScript with no imports
// of their own, which is how plain node runs them for the bake.
import { bakeEmployerName, type BakeEmployerName } from "../../../scripts/prerender-names.mjs";
import { internalOnlyTextReason, paidSurveyAdReason, postingRowEligible } from "../../../scripts/prerender-posting-rule.mjs";
import { isCodeShapedName } from "../../lib/company-display";
// The owner's STOP switch for Google for Jobs (B01): read by postingJsonLd below.
import { JOB_POSTING_MARKUP } from "../../config/seo-switches";
// Relative, as above: the bake bundles this module with esbuild, which knows no alias.
import { titleFromCapitals } from "../../lib/seo/display-case";
// What a posting's employer states, applied by the bake and again here (B06).
import { applyEmployerStatements } from "../../../scripts/employer-statements.mjs";
// The board's own labels for a job type, which the posting page prints (STRUCTURED-B18).
import { EMPLOYMENT_TYPE_FALLBACK } from "../../lib/listing/types";
// The systems that move their feed date (the baked Posted sentence hedges theirs).
import { isRedatingSource, listingSource } from "../../lib/listing/redating";

/**
 * THE BOARD'S OWN SERVING WINDOW, MIRRORED — and the mirror is the point.
 *
 * The number is declared in supabase/functions/job-board/index.ts (a Deno
 * runtime this bundle cannot import) and it is what makes the expiry date on
 * every posting page true: the board hard-drops a dated posting once it passes
 * that many days, so the URL genuinely stops serving the posting then. A copy
 * of a constant in another runtime is the exact shape that goes false in
 * silence, so a test reads that file and fails when the two disagree.
 */
export const BOARD_FRESH_WINDOW_DAYS = 30;

/**
 * THE EMPLOYER, BY THE NAME IT USES. The board stores some Workday tenants by
 * their system code ("Ms" for Morgan Stanley, "Rmit"), and every place a page
 * names the employer (title, meta description, hiringOrganization) used to
 * print that code straight into Google for Jobs (SEO report 2026-10-08, F1:
 * 292 of 399 posting pages). One function names it for every reader.
 *
 * A site named by its publisher (LCS's two career sites, whose postings name
 * the communities it manages) states no hirer for a posting, so this names
 * none: "", which postingJsonLd refuses and the bake gives no page.
 */
export function postingEmployer(job: Pick<PostingRow, "id" | "token" | "company">): string {
  const token = job.token ?? postingPathParts(job.id)?.token ?? null;
  if (!boardNamesItsHirer(token)) return "";
  return employerName(token, job.company);
}

/** The path prefix every posting page lives under. */
export const POSTING_PATH_PREFIX = "/jobs/posting";

/**
 * THE ONE SLOT THE JOB MARKUP LIVES IN, spelled once for both runtimes.
 *
 * The bake writes a JobPosting block into the static head; the React page
 * takes that same element over on hydration so a live posting is never
 * described twice and a posting that went stale since the bake has its markup
 * REMOVED rather than left standing beside a "no longer live" heading. The id
 * was declared only on the React side at first, and the bake wrote its block
 * with no id at all — so the takeover matched nothing, every live page ended
 * up with two JobPosting entities, and every retracted one kept the baked
 * entity while the page said the posting was gone. Both sides read this.
 */
export const POSTING_LD_TAG_ID = "posting-jsonld";

/**
 * A posting row as the board's list and detail actions return it. Only the
 * fields a page renders or reasons about are named; the board returns more.
 */
export interface PostingRow {
  id: string;
  title?: string | null;
  company?: string | null;
  location?: string | null;
  country?: string | null;
  workMode?: string | null;
  remote?: boolean | null;
  employmentType?: string | null;
  category?: string | null;
  token?: string | null;
  source?: string | null;
  postedAt?: string | null;
  missingSince?: string | null;
  applyUrl?: string | null;
  salary?: string | null;
  salaryMinAnnual?: number | null;
  salaryMaxAnnual?: number | null;
  salaryPeriod?: string | null;
  salaryCurrency?: string | null;
  recheckedAt?: string | null;
  /**
   * The board's own staffing-agency flag, NOT NULL on every row and carried by
   * both the list and the detail exits. It is read here because a posting page
   * makes a categorical claim beside the employer's name — "never an
   * aggregator, never a repost" — and for an agency row that claim is false and
   * `hiringOrganization` names the agency rather than the employer.
   */
  agency?: boolean | null;
  /**
   * WHERE THE WORK MODE CAME FROM. "vendor" only when the hiring system's own
   * structured remote field said it (Workday remoteType, the Greenhouse, Lever
   * and SmartRecruiters remote fields); anything else, or nothing, means the
   * board read it off a location label. Not carried by the board yet (SEO-003
   * hand-off to job-board/normalize.ts): until it is, no row is "vendor".
   */
  workModeSource?: string | null;
  /**
   * THE EMPLOYER'S OWN END DATE for the posting, when its system states one
   * (Workday jobPostingInfo.endDate). Not carried by the board yet (SEO-004
   * hand-off); when it is, the markup's expiry never runs past it.
   */
  employerValidThrough?: string | null;
  /**
   * THE COUNTRY THE EMPLOYER'S OWN SYSTEM FILES THE POSTING UNDER (F08), as a
   * two-letter code, when the bake's employer read states one (Workday's
   * requisition location, Oracle's primary location). Kept beside `country`,
   * never over it: postingCountryMismatch withholds the markup when they
   * disagree.
   */
  employerCountry?: string | null;
}

/**
 * THE URL IS THREE SEGMENTS, NOT ONE ENCODED ONE, AND THAT IS A MEASURED CHOICE.
 *
 * A board id is `<source>:<token>:<requisition>` — measured over 25,108 live
 * ids from the board's own posting sitemap, every one had exactly two colons
 * and drew only from letters, digits and ._~@=+- besides. So the id maps
 * losslessly onto three path segments and needs no escaping at all.
 *
 * The alternative — one segment carrying the colons, escaped or raw — puts a
 * character class this host has never served into a path, and that is precisely
 * how 25 of 485 company URLs shipped dead: the host read a dot in the last
 * segment as a file extension and returned a 9-byte 404 to crawlers AND to
 * humans (see the publicHref note in scripts/prerender-seo.mjs). Slashes and
 * tildes are already proven on /jobs/company/<token>. This uses only those.
 */
const SEGMENT = /^[A-Za-z0-9._~@=+-]+$/;

/** The three parts of a board id, or null when the id is not the three-part shape. */
export function postingPathParts(id: string): { source: string; token: string; key: string } | null {
  if (typeof id !== "string") return null;
  const parts = id.split(":");
  if (parts.length !== 3) return null;
  const [source, token, key] = parts;
  if (!SEGMENT.test(source) || !SEGMENT.test(token) || !SEGMENT.test(key)) return null;
  return { source, token, key };
}

/**
 * The page path for a posting, or null when its id cannot be a path.
 *
 * A last segment carrying a dot gets a trailing slash, because this host reads
 * the dot as a file extension and answers a bare 404 — to crawlers and to
 * people — instead of falling through to the app. The slash is put on HERE
 * rather than at each use site so that the route, the written file, the
 * canonical, the structured data's own url and the sitemap all carry one
 * spelling of the address.
 */
export function postingPagePath(id: string): string | null {
  const p = postingPathParts(id);
  if (!p) return null;
  const path = `${POSTING_PATH_PREFIX}/${p.source}/${p.token}/${p.key}`;
  return p.key.includes(".") ? `${path}/` : path;
}

/** The board id a three-segment route resolves to, or null when a segment is missing. */
export function postingIdFromParams(
  source?: string | null,
  token?: string | null,
  key?: string | null,
): string | null {
  if (!source || !token || !key) return null;
  const id = `${source}:${token}:${key}`;
  return postingPathParts(id) ? id : null;
}

/** The board id a posting page path names, or null when the path is not one. */
export function postingIdFromPath(path: string): string | null {
  if (typeof path !== "string") return null;
  const parts = path.replace(/\/+$/, "").split("/").filter(Boolean);
  // jobs / posting / source / token / key
  if (parts.length !== 5) return null;
  if (`/${parts[0]}/${parts[1]}` !== POSTING_PATH_PREFIX) return null;
  return postingIdFromParams(parts[2], parts[3], parts[4]);
}

/**
 * Residual entities the ingest text-extraction missed. The stored description
 * is plain text (verified against the live detail action), so this decodes
 * rather than parses — nothing here may introduce markup.
 */
export function decodeJdEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => {
      const code = parseInt(h, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : " ";
    })
    .replace(/&#(\d+);/g, (_m, d) => {
      const code = parseInt(d, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : " ";
    })
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/ /g, " ");
}

/**
 * The description's text: decoded, with the lines that are only the word
 * "undefined" taken out. The board's Workday description assembly writes that
 * word where a section it joins is missing ("...processes.\nundefined\nThis
 * role..." on zeissgroup 1054265 and nike R-94383), and it reached the visible
 * page and the markup's description. It is no part of the employer's text.
 */
export function jdText(description: string): string {
  return decodeJdEntities(description).replace(/^[ \t]*undefined[ \t]*(?:\r?\n|$)/gm, "");
}

/** A line this long that repeats an earlier one is a duplicated paragraph, not a repeated heading or bullet. */
const JD_REPEAT_MIN_CHARS = 80;
/** A line its text carries this many times or more is a list's recurring item, never a pasted copy. */
const JD_RECURRING_TIMES = 3;

/** A line as a repeat is recognised: one space for each run, case folded, typographic quotes as plain ones. */
const jdLineKey = (line: string): string =>
  line.replace(/\s+/g, " ").trim().toLowerCase().replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"');

/**
 * THE DESCRIPTION WITH EACH OF THE EMPLOYER'S PARAGRAPHS ONCE (SEO audit
 * 2026-11-18, STRUCTURED-3). Some feeds hand the board one body twice: iCIMS
 * repeats whole sections (keo 12843 printed its paragraphs 6-30 again as
 * 40-63) and Lever joins its body to its lists (Mobileye 0d17f0b5 printed its
 * whole body twice), and the bake printed every copy on the page and in the
 * markup's description; 25 of the 500 served descriptions were a tenth or
 * more repeated text. A later copy of a line of JD_REPEAT_MIN_CHARS or more
 * with a letter in it is dropped, compared with its whitespace collapsed, its
 * case folded and a curly apostrophe read as a straight one (iCIMS's second
 * copy of keo's "Project’s" is "Project's"). It is the rule the board's pane
 * applies (src/lib/listing/description.ts collapseRepeatedParagraphs, which
 * counts what it drops and so reads jdText, not this), with two lines it
 * leaves alone: a rule of underscores is not a paragraph, and a line carried
 * JD_RECURRING_TIMES times or more is the employer's own list repeating an
 * item under each heading (WVU Medicine JR24-50138 requires the same
 * competency at levels 3, 4, 5 and 6). Shorter lines ("Requirements:",
 * "• Python") repeat legitimately and stay. A text with nothing dropped is
 * jdText's own, byte for byte: 465 of the 500 served descriptions.
 */
export function jdTextOnce(description: string): string {
  const text = jdText(description);
  const lines = text.split("\n");
  const keys = lines.map(jdLineKey);
  const times = new Map<string, number>();
  for (const k of keys) times.set(k, (times.get(k) ?? 0) + 1);
  const seen = new Set<string>();
  const kept: string[] = [];
  let dropped = 0;
  lines.forEach((line, i) => {
    const key = keys[i];
    if (key.length >= JD_REPEAT_MIN_CHARS && /\p{L}/u.test(key) && (times.get(key) ?? 0) < JD_RECURRING_TIMES) {
      if (seen.has(key)) { dropped++; return; }
      seen.add(key);
    }
    kept.push(line);
  });
  // A dropped block leaves its blank-line padding behind.
  return dropped ? kept.join("\n").replace(/\n{3,}/g, "\n\n") : text;
}

/** The description as display paragraphs: decoded, each repeat dropped (jdTextOnce), blank-line split, empties dropped. */
export function jdParagraphs(description: string): string[] {
  return jdTextOnce(description)
    .split(/\n\s*\n/)
    .map((p) => p.replace(/[ \t]+\n/g, "\n").trim())
    .filter((p) => p.length > 0);
}

/**
 * THE LANGUAGE A DESCRIPTION IS WRITTEN IN, or null when the text does not say
 * clearly (SEO-034). Every one of 500 baked posting pages was lang="en",
 * including Spanish and German postings. The board carries no language for a
 * posting and no tenant locale, so this reads the employer's own words: each
 * language's commonest function words, counted over the whole description
 * (a bilingual posting with an English intro is judged on all of it). It
 * answers only when one language leads the next by at least two to one with
 * enough hits to mean it; a mixed or short text answers null and the page
 * keeps the site's language rather than a guess.
 *
 * A LEAD MUST BE SPREAD OVER SEVERAL WORDS (SEO check 2026-11-15, F28). A
 * Czech JYSK posting (744000157667379) was served lang="pt": Czech was on no
 * list, its prepositions are spelled like two of Portuguese's words, and one
 * of them 13 times was a lead of 15 to nothing. Norwegian, Swedish and Danish
 * postings read as French the same way, Polish and Slovak ones as
 * Portuguese. So a lead now counts only when at least LANG_MIN_DISTINCT
 * different words of the leader's list were seen, and Czech, Slovak, Polish,
 * Danish, Norwegian and Swedish have lists of their own, of words the other
 * lists do not share (a word two close languages share would split their
 * count and leave both unread). French's list lost "et" and "du", which are
 * also everyday Danish and Norwegian words ("a" and "you"). The same floor
 * holds for the runner-up the lead is compared with: a rival made of one or
 * two shared words ("en" on the Dutch list, a French preposition) does not
 * block a lead, which left French-only postings unread (review of
 * 2026-11-15, Groupe MIRADOR).
 * Measured on 463 labelled real postings in 21 languages
 * (src/test/fixtures/posting-language-corpus-2026-11-15.json): the old rule
 * named a wrong language on 24 of them, this rule on none, and it is never
 * worse on any case. A language with no list (Finnish, Hungarian, Romanian,
 * Croatian, Slovenian...) answers null.
 */
const LANG_MARKERS: Record<string, string[]> = {
  en: ["the", "and", "with", "you", "our", "will", "your", "this", "that", "are", "for", "have", "from", "we"],
  es: ["el", "los", "las", "para", "con", "por", "una", "del", "nuestro", "nuestra", "experiencia", "que", "y", "trabajo"],
  fr: ["les", "des", "pour", "avec", "une", "vous", "nous", "est", "dans", "sur", "au", "votre"],
  de: ["der", "die", "das", "und", "mit", "für", "ist", "wir", "sie", "ein", "eine", "von", "zu", "den", "bei", "oder"],
  pt: ["os", "com", "uma", "do", "da", "dos", "das", "você", "na", "no", "em", "não", "seu", "sua"],
  nl: ["het", "een", "en", "van", "voor", "met", "je", "wij", "zijn", "op", "te", "ons", "als", "bij"],
  it: ["il", "di", "per", "con", "una", "che", "della", "nel", "sono", "gli", "nostro", "nostra"],
  cs: ["jsou", "které", "který", "která", "kteří", "nebo", "jsme", "také", "při", "jako", "pro", "této", "jste", "práce", "zkušenosti", "nabízíme", "hledáme", "společnosti", "můžete", "ve"],
  sk: ["sú", "ktoré", "ktorý", "ktorá", "ktorí", "alebo", "sme", "tiež", "pri", "ako", "pre", "tejto", "ste", "práca", "skúsenosti", "ponúkame", "hľadáme", "spoločnosti", "môžete", "vo", "sa", "aj"],
  pl: ["jest", "się", "nie", "oraz", "dla", "są", "który", "która", "które", "lub", "przez", "będzie", "pracy", "doświadczenie", "oferujemy", "wymagania", "naszego", "naszej", "jesteś"],
  da: ["af", "vores", "efter", "søger", "blive", "jeres", "meget", "gerne", "arbejde", "virksomhed", "medarbejdere", "mulighed", "ansøgning", "nogle", "hvad"],
  no: ["våre", "etter", "søker", "dere", "mye", "gjerne", "arbeid", "bedrift", "medarbeidere", "mulighet", "søknad", "noen", "hva", "meg", "deg", "seg", "jobbe"],
  sv: ["och", "att", "är", "för", "inte", "också", "erfarenhet", "söker", "vill", "ska", "från", "när", "inom", "våra", "arbeta", "arbetar", "tjänst", "möjlighet", "ansökan", "vad", "några", "mycket", "hur"],
};
/** The fewest different words of the leading language's list a lead must be made of. */
const LANG_MIN_DISTINCT = 5;
export function postingLanguage(description: string | null | undefined): string | null {
  const text = jdText(String(description ?? ""));
  // CHINESE, JAPANESE AND KOREAN ARE READ BY SCRIPT, not by function words: an
  // all-Chinese Abbott posting (31140324) was served lang="en" because no word
  // list here could see it. Kana marks Japanese, Hangul Korean, Han alone
  // Chinese; the script has to be most of the letters to answer at all.
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const han = text.match(/\p{Script=Han}/gu)?.length ?? 0;
  const kana = text.match(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu)?.length ?? 0;
  const hangul = text.match(/\p{Script=Hangul}/gu)?.length ?? 0;
  if (letters >= 60 && han + kana + hangul >= letters * 0.5) {
    if (hangul >= (han + kana) ) return "ko";
    if (kana >= (han + kana) * 0.1) return "ja";
    return "zh";
  }
  const words = text.toLowerCase().match(/[\p{L}]+/gu)?.slice(0, 3000) ?? [];
  if (words.length < 40) return null;
  const sets = Object.entries(LANG_MARKERS).map(([lang, ws]) => [lang, new Set(ws)] as const);
  const score = sets
    .map(([lang, set]) => {
      const hits = words.filter((w) => set.has(w));
      return [lang, hits.length, new Set(hits).size] as const;
    })
    .sort((a, b) => b[1] - a[1]);
  const [top] = score;
  if (!top || top[1] < 12) return null;
  if (top[2] < LANG_MIN_DISTINCT) return null;
  // The runner-up must stand on the same floor to block a lead: one or two
  // words another list shares are no rival ("en", French's preposition, on
  // the Dutch list; review of 2026-11-15).
  const second = score.slice(1).find((x) => x[2] >= LANG_MIN_DISTINCT);
  if (second && top[1] < second[1] * 2) return null;
  return top[0];
}

/**
 * The identity a DUPLICATE shares. One requisition appears as N rows across a
 * tenant's career sites (measured ~23k duplicated rows on this board), and
 * Google's guidance for several copies of one posting under different URLs is
 * to canonicalise them. Nothing here can canonicalise across ids it never saw,
 * so the bake instead PICKS ONE per identity and gives the others no page at
 * all — a URL that does not exist cannot compete with itself.
 *
 * IT DOES NOT KEEP THE SERVED TITLES DISTINCT, and the first version of this
 * comment claimed it did. Identity is company|title|location; the page title
 * is then clamped to a SERP budget, and the clamp used to drop the location
 * first — so two rows with distinct identities collapsed onto one title. The
 * built tree shipped 15 posting URLs across 6 titles (five Target stores under
 * one "Guest Advocate (Cashier), General Merchandise, Inbound (Stoc…"), which
 * is what Search Console reports as "Duplicate without user-selected
 * canonical". Distinctness is the title builders' job now: postingPageTitle
 * keeps the employer and the town, and postingPageTitleAvoiding, which the
 * bake runs with every title it has written, separates what still repeats. It
 * is asserted directly rather than inferred from this function.
 */
export function postingIdentity(job: PostingRow): string {
  return [job.company, job.title, job.location]
    .map((v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().toLowerCase() : ""))
    .join("|");
}

/**
 * THE SAME REQUISITION UNDER ONE EMPLOYER'S SEVERAL CAREER SITES. The identity
 * above compares the printed company name, and a UKG client publishes one
 * requisition under two sites with two names: on 2026-10-18 the same
 * "Quality (QA) Technician" (requisition 68926f4c-…) was live and indexable
 * twice, as "O'Neal Manufacturing Services" and "O'Neal Industries", the only
 * duplicate title among the sitemap's 1,368 URLs. The requisition key is the
 * employer's own identifier, so the same key under the same employer is one
 * posting whatever the site calls the company. The employer is the bake's
 * segment rule (scripts/prerender-pages.mjs bakeEmployerKey): the client on a
 * UKG token, the tenant on Workday and Oracle, the whole token otherwise.
 * Null when the id is not the three-part shape.
 */
export function postingRequisitionIdentity(job: Pick<PostingRow, "id">): string | null {
  const p = postingPathParts(job.id);
  if (!p) return null;
  const parts = p.token.split("~");
  const first = parts[0];
  const employer = (first === "recruiting" || first === "recruiting2") && parts.length >= 2
    ? `${first}~${parts[1]}`
    : first === "eu" ? p.token
      : parts.length >= 2 ? first
        : p.token;
  return `${p.source}:${employer}:${p.key}`.toLowerCase();
}

/** The employer segment of a board token, as the bake's bakeEmployerKey (scripts/prerender-pages.mjs) reads it. */
function postingEmployerKey(token: string | null | undefined): string {
  const t = String(token ?? "").trim();
  const parts = t.split("~");
  const first = parts[0];
  if ((first === "recruiting" || first === "recruiting2") && parts.length >= 2) return `ukg:${first}~${parts[1]}`;
  if (first === "eu" && parts.length >= 2) return `eu:${t}`;
  if (parts.length >= 3 && /^wd\d+$/.test(parts[1])) return `workday:${first}`;
  if (parts.length >= 3) return `tenant3:${first}`;
  if (parts.length === 2) return `tenant2:${first}`;
  return `slug:${t}`;
}

/** A word that ends a company's name without naming a different company ("think-cell Software" is think-cell). */
const CORPORATE_SUFFIX = /\s+(?:inc|incorporated|llc|l\.l\.c|ltd|limited|plc|gmbh|ag|se|sa|s\.a|sas|sarl|bv|b\.v|nv|n\.v|ab|a\/s|oy|spa|s\.p\.a|srl|co|company|corp|corporation|group|holdings?|software|technologies|technology|systems|solutions)\.?$/i;
function companyCore(name: string | null | undefined): string {
  let s = decodeNameEntities(String(name ?? "")).replace(/[,]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  for (let i = 0; i < 3 && CORPORATE_SUFFIX.test(s); i++) s = s.replace(CORPORATE_SUFFIX, "").trim();
  return s;
}

/** Levenshtein distance, stopping once it passes `max`. */
function editDistanceWithin(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}

/** The description as a set of six-word runs, the audit's measure of two texts being one. */
const SHINGLE_WORDS = 6;
const shingleCache = new Map<string, Set<string>>();
function descriptionShingles(description: string): Set<string> {
  const hit = shingleCache.get(description);
  if (hit) return hit;
  const words = jdTextOnce(description).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const out = new Set<string>();
  if (words.length < SHINGLE_WORDS) out.add(words.join(" "));
  for (let i = 0; i + SHINGLE_WORDS <= words.length; i++) out.add(words.slice(i, i + SHINGLE_WORDS).join(" "));
  if (shingleCache.size > 4000) shingleCache.clear();
  shingleCache.set(description, out);
  return out;
}
/** Jaccard similarity of two descriptions' six-word runs. */
export function descriptionSimilarity(a: string, b: string): number {
  const x = descriptionShingles(a);
  const y = descriptionShingles(b);
  const [small, big] = x.size <= y.size ? [x, y] : [y, x];
  let both = 0;
  for (const s of small) if (big.has(s)) both++;
  const either = x.size + y.size - both;
  return either ? both / either : 0;
}

/** The most two titles may differ by and still be one job's: a typo fixed ("Develper"). */
export const SAME_JOB_TITLE_EDITS = 2;

/**
 * Two titles of one job: the same, or a typo apart inside one long word. A
 * changed number or a short word is another job, however close the
 * spelling: Suddath's "Equipment Operator - 2nd. Shift" and "- 3rd. Shift"
 * are two edits apart with descriptions 0.99 the same, and are two openings
 * at two rates of pay; "Engineer I" and "Engineer II" are two levels.
 */
function sameJobTitle(a: string, b: string): boolean {
  if (a === b) return true;
  if (!editDistanceWithin(a, b, SAME_JOB_TITLE_EDITS)) return false;
  const wa = a.split(" ");
  const wb = b.split(" ");
  if (wa.length !== wb.length) return false;
  return wa.every((w, i) => w === wb[i] || (!/\d/.test(w + wb[i]) && Math.min(w.length, wb[i].length) >= 5));
}
/** How much of two descriptions must be the same text for them to be one job's. */
export const SAME_JOB_DESCRIPTION_SHARE = 0.95;

/**
 * ONE JOB UNDER TWO URLS THE EXACT IDENTITY MISSES (SEO audit 2026-11-18,
 * CONTENT-9). postingIdentity compares the printed company, title and place
 * exactly, and postingRequisitionIdentity the requisition key under one
 * employer, so two pairs went out as four indexable pages: think-cell's
 * "Customer Success Manager (m/f/d), Strategic Accounts" in Berlin under two
 * Greenhouse boards ("think-cell Software" and "think-cell", 5013527101 and
 * 5008812101, descriptions 0.97 the same), and ABB's "R&D Lead Software
 * Develper" and "... Developer" in Hangzhou under two requisitions
 * (JR00050697-3 and JR00050703, the same description). Two rows are one job
 * when all four hold: the same employer (the bake's employer segment of the
 * token, or the same name once a corporate suffix is dropped), the same
 * place, titles at most SAME_JOB_TITLE_EDITS edits apart inside one long
 * word (sameJobTitle: never a number or a level), and descriptions
 * at least SAME_JOB_DESCRIPTION_SHARE the same six-word runs. Measured over
 * every pair of the 500 served posting pages
 * (src/test/fixtures/served-postings-2026-11-18.json.gz): of the 34 pairs
 * whose descriptions are 0.6 or more the same by this measure (the audit's
 * scan counted 37 on its own text), exactly those two are one job.
 */
export function postingSameJob(
  a: { job: Pick<PostingRow, "token" | "company" | "title" | "location" | "country">; description: string },
  b: { job: Pick<PostingRow, "token" | "company" | "title" | "location" | "country">; description: string },
): boolean {
  const ja = a.job;
  const jb = b.job;
  const sameEmployer = (!!ja.token && postingEmployerKey(ja.token) === postingEmployerKey(jb.token))
    || (companyCore(ja.company).length >= 2 && companyCore(ja.company) === companyCore(jb.company));
  if (!sameEmployer) return false;
  if (String(ja.country ?? "").toUpperCase() !== String(jb.country ?? "").toUpperCase()) return false;
  if (postingText(ja.location).toLowerCase() !== postingText(jb.location).toLowerCase()) return false;
  if (!sameJobTitle(postingText(ja.title).toLowerCase(), postingText(jb.title).toLowerCase())) return false;
  return descriptionSimilarity(a.description, b.description) >= SAME_JOB_DESCRIPTION_SHARE;
}

/**
 * A title, a name or a place as one line: an employer's double space is not
 * part of the job, and neither is an empty part between commas. A feed that
 * sends a town and a country with no region between them ("bengaluru, ,
 * India", SmartRecruiters and Workday) printed "Santiago, , Chile" into a
 * page's <title>, its description and every board row that names the place
 * (SEO audit 2026-12-22, S22-02; 2026-12-08, S08-17).
 */
export const postingText = (s: string | null | undefined): string =>
  decodeNameEntities(String(s ?? ""))
    .replace(/\s+/g, " ")
    .replace(/\s*,(?:\s*,)+/g, ",")
    .replace(/^[\s,]+|[\s,]+$/g, "")
    .trim();

/**
 * A posting's job title as the page, its head and its markup print it: the
 * employer's text on one line, and a title its employer typed in capitals in
 * title case with its initialisms kept ("MFG PEE PH PR TECH" is "Mfg PEE PH PR
 * Tech"). Google's content policy for job postings asks for no all caps, and
 * the markup must say what the page shows, so the markup, the <title>, the
 * meta description and the page heading all print it (SEO check 2026-11-15,
 * F12). Any other title is the employer's own casing.
 */
export const postingTitleText = (s: string | null | undefined): string => titleFromCapitals(postingText(s));

/** A separator between the parts of a title: a dash or a bar, spaced, or a dash before a number. */
const TITLE_SEP_RE = String.raw`\s+[-–—|]\s+`;
/** Pay as a whole: "$23 per hour", "$17.00", "$15.50/hr", "£12-£14 an hour". */
const TITLE_PAY = String.raw`(?:up to |from |starting at )?[$£€]\s?\d[\d,]*(?:\.\d{1,2})?(?:\s?(?:-|–|to)\s?[$£€]?\s?\d[\d,]*(?:\.\d{1,2})?)?(?:\s?(?:\/\s?(?:hr|hour|h|yr|year)|per hour|an hour|hourly|per year|a year))?\+?`;
/** A street address as a whole: a number, at most five words, and a street word. */
const TITLE_STREET = String.raw`\d+[A-Za-z]?\s+(?:[\w.'-]+\s+){0,5}?(?:Street|St|Avenue|Ave|Road|Rd|Highway|Hwy|Boulevard|Blvd|Drive|Dr|Lane|Ln|Parkway|Pkwy|Way|Court|Ct|Place|Pl|Pike|Circle|Cir|Trail|Route|Rte)\.?(?:\s+\d+)?(?:\s+(?:N|S|E|W|NE|NW|SE|SW)\.?)?(?:,?\s+(?:Suite|Ste|Unit)\.?\s*[\w-]+)?`;
const reEscape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * THE JOB TITLE THE MARKUP NAMES: the job and nothing else (SEO audit
 * 2026-11-18, STRUCTURED-5). Google's JobPosting title guidance asks for no
 * job codes, addresses, dates, salaries or company names in the title, and
 * 20 of the 492 served titles carried one: Domino's store codes and streets
 * ("General Manager (05867) - 602 11th Avenue NW"), pay ("$15.50/hr ... -
 * Regal King of Prussia", "- $23 per hour"), a ZIP ("Seasonal Sales
 * Associate-106 Marlton, NJ 08053"), the employer's name after a separator
 * (" - Johnson & Johnson MedTech, Orthopaedics") and the row's own
 * requisition key ("(N134928)"). Each is taken off the title the markup
 * names, and only there: the page's heading and <title> keep the employer's
 * words, which contain it. Only a whole part goes: a store code in brackets
 * (a year never), pay that is the whole part, a street or a town with a
 * state and a ZIP that is the last part, a part that opens with the
 * employer's own name and runs to the end (balanced brackets inside it), and
 * the requisition key the posting's own address carries. A company name
 * inside the job's own words ("Prodejní Asistent v Prodejně JYSK Olomouc",
 * "Becas Alcoa") is left, since no part can go without taking words of the
 * job with it. A title the rules would empty keeps its own text. Measured on
 * the 492 served titles (src/test/fixtures/served-postings-2026-11-18.json.gz):
 * it changes the 18 read by hand and no other.
 */
export function postingMarkupTitle(job: Pick<PostingRow, "id" | "title" | "company"> & { location?: string | null }): string {
  const own = postingTitleText(job.title);
  let t = own;
  // RESIDUAL SHAPES (SEO audit 2026-11-18, STRUCTURED-B5), each a whole part:
  // a leading tag in square brackets ("[쿠팡] 물류부동산 ..." is Coupang's own
  // name in Hangul), read before anything else.
  t = t.replace(/^\s*\[[^\]]{1,24}\]\s*(?=\p{L})/u, "");
  // The row's own requisition key, in brackets or as a whole word.
  const key = postingPathParts(job.id)?.key ?? "";
  if (key.length >= 4 && !/^\d{1,4}$/.test(key)) {
    t = t.replace(new RegExp(String.raw`\s*[([]\s*${reEscape(key)}\s*[)\]]|(?<![\w-])${reEscape(key)}(?![\w-])`, "g"), "");
  }
  // A store code in brackets, and a street address after it.
  t = t.replace(new RegExp(String.raw`\s*\((?!(?:19|20)\d{2}\))\d{4,5}\)(?:\s*(?:[-–—]\s*)?${TITLE_STREET})?(?=$|\s)`, "g"), "");
  // The employer's own name opening a part, to the end.
  const names = [...new Set([postingText(job.company), postingEmployer(job as PostingRow) ?? ""].filter((n) => n.length >= 2))];
  for (const n of names) {
    t = t.replace(new RegExp(String.raw`${TITLE_SEP_RE}${reEscape(n)}(?![\w&])(?:[^()]|\([^()]*\))*$`, "i"), "");
  }
  // STRUCTURED-B5: the employer's brand opening the title where the brand is
  // its name with a short group prefix dropped ("Finish Line Macy's Store
  // Management" at "JD Finish Line"), when two words are left after it. Its
  // whole name opening a title is left alone: "Cineplex Strawberry Hill -
  // Cast Member", "Regal Cinemas Northampton - ..." and "Tencent Cloud - ..."
  // would lead with a place or a product once it went. And a last part naming
  // one of its sites by the name's first word ("Cook - Brookdale Memorial
  // Oaks" at "Brookdale Senior Living").
  for (const n of names) {
    const brandLead = n.replace(/^[A-Z]{1,3}\s+(?=\p{L}{3,})/u, "");
    if (brandLead !== n && brandLead.length >= 4) {
      const rest = t.replace(new RegExp(String.raw`^${reEscape(brandLead)}\s+(?=\p{L})`, "iu"), "");
      if (rest !== t && (rest.match(/\p{L}+/gu)?.length ?? 0) >= 2) t = rest;
    }
    const brand = /^\p{L}{5,}/u.exec(n)?.[0];
    if (brand && brand.toLowerCase() !== n.toLowerCase()) t = t.replace(new RegExp(String.raw`${TITLE_SEP_RE}${reEscape(brand)}(?:\s+[\p{Lu}][\p{L}'.&-]*){1,4}$`, "u"), "");
  }
  // STRUCTURED-B5: a last part that is a shopping mall ("- Wenatchee Valley
  // Mall"); a French contract code standing as a part ("- CDI -"); a last part
  // listing places with slashes where one is remote or the row's own town
  // ("Marseille / Paris / Remote"); and a last part "Region, Town, ST" whose
  // town the row's own location names ("- Micronesia, Dededo, GU").
  t = t.replace(/\s+[-–—|]\s+(?:[\p{Lu}][\p{L}.'&-]*\s+){1,4}(?:Mall|Galleria|Outlets?|Shopping (?:Center|Centre))(?:,\s*[\p{L} ]+)?$/u, "");
  t = t.replace(/\s+[-–—|]\s+(?:CDI|CDD)(?=\s+[-–—|]\s+|$)/g, "");
  const where = postingText(job.location).toLowerCase();
  const places = /\s+[-–—|]\s+((?:[\p{Lu}][\p{L}'-]+(?:\s[\p{Lu}][\p{L}'-]+)?\s*\/\s*){1,5}[\p{Lu}][\p{L}'-]+(?:\s[\p{Lu}][\p{L}'-]+)?)$/u.exec(t);
  if (places && places[1].split("/").map((x) => x.trim().toLowerCase()).some((x) => /^(?:remote|hybrid|t[ée]l[ée]travail)$/.test(x) || (!!where && where.includes(x)))) t = t.slice(0, places.index);
  const regionTown = /\s+[-–—|]\s+[\p{L} .'-]+,\s*([\p{L} .'-]+),\s*[A-Z]{2}$/u.exec(t);
  if (regionTown && where && where.includes(regionTown[1].trim().toLowerCase())) t = t.slice(0, regionTown.index);
  // Pay: a leading figure, or a part that is only pay.
  t = t.replace(new RegExp(String.raw`^${TITLE_PAY}\s+(?=\p{L})`, "iu"), "");
  t = t.replace(new RegExp(String.raw`${TITLE_SEP_RE}${TITLE_PAY}(?=${TITLE_SEP_RE}|$)`, "gi"), "");
  // A last part that is a street, or a town with a state and a ZIP.
  t = t.replace(new RegExp(String.raw`${TITLE_SEP_RE}${TITLE_STREET}$`, "i"), "");
  // The separator is spaced, or a dash before a store number ("Associate-106 Marlton, NJ 08053"):
  // never the hyphen inside a word ("Co-op").
  t = t.replace(/(?:\s+[-–—|]\s+|\s*[-–—]\s*(?=\d))\d*\s*\p{L}[^-–—|]*,\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?$/u, "");
  t = t.replace(/(?:\s*[-–—|,:])+\s*$/, "").replace(/^\s*[-–—|,:]+\s*/, "").replace(/\s+/g, " ").trim();
  return (t.match(/\p{L}/gu)?.length ?? 0) >= 3 ? t : own;
}

/**
 * A SPONTANEOUS OR OPEN APPLICATION, OR A TALENT POOL, IS NOT A JOB (SEO
 * audit 2026-11-18, STRUCTURED-5). Google's policy for job postings:
 * "Publishers may solicit resume collections for open positions only", and
 * santander Req0843024 "Candidatura Spontanea per Internship" was served with
 * a JobPosting. Read from the title alone: a real job's description may well
 * mention a talent pool. The only such title among the 492 served.
 */
const OPEN_APPLICATION_TITLE = /\b(?:spontaneous|unsolicited|speculative|open|general)\s+application\b|\bcandidatura\s+(?:spontanea|espont[aá]nea|spont[aâ]nea)\b|\bcandidature\s+spontan[ée]e\b|\bsolicitud\s+espont[aá]nea\b|\b(?:initiativ|spontan|blind)bewerbung\b|\bopen\s+sollicitatie\b|\btalent\s+(?:pool|community)\b/i;
export function openApplicationTitle(title: string | null | undefined): boolean {
  return OPEN_APPLICATION_TITLE.test(postingText(title));
}

/** UTC calendar day of an ISO stamp. */
const day = (iso: string): string => iso.slice(0, 10);

/**
 * datePosted, clamped to today. A date-only stamp from a vendor parses as a
 * future UTC midnight for western timezones and Google rejects a future
 * datePosted; an employer's "tomorrow" is, for every honest purpose, today.
 */
export function postingDatePosted(postedAt: string, now: Date = new Date()): string {
  const stated = day(postedAt);
  const today = now.toISOString().slice(0, 10);
  return stated > today ? today : stated;
}

/**
 * THE BAKED PAGE'S POSTED SENTENCE (full debug D2, 2026-12-31). The bake
 * printed the raw stated day, "as stated by the employer", for every row: a
 * vendor's "tomorrow" showed as a future day beside markup that clamps it, and
 * a Breezy, Paylocity or UKG date, which their systems move when a posting is
 * edited, was printed as the employer's posting date while the board's own
 * pane hedges it. The day is postingDatePosted's; the words are the pane's
 * (listing-text.ts postedFactText, English, as the bake writes).
 */
export function postingPostedSentence(job: { id?: unknown; source?: unknown; postedAt?: unknown }, now: Date = new Date()): string | null {
  if (typeof job.postedAt !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(job.postedAt)) return null;
  const shown = postingDatePosted(job.postedAt, now);
  return isRedatingSource(listingSource(job))
    ? `Feed date ${shown}; this hiring system can move this date when a posting is edited, so it may be older.`
    : `Posted ${shown}, as stated by the employer.`;
}

/**
 * validThrough, honest against BOTH rules that end a posting here.
 *
 * It is not an employer's application deadline — we do not know one and must
 * not invent one. It is the date THIS URL stops serving the posting, which is
 * what the property means for the page it sits on:
 *   - the board's serving window closes at posted_at + BOARD_FRESH_WINDOW_DAYS;
 *   - a posting the employer's own feed stopped serving is stamped gone, and
 *     from that day it is not live at all, so the window ends there instead.
 * Computed from the RAW stated date, never the clamped one, so an already-old
 * posting gets a past date — which Google reads as expired, and it is.
 *
 * WHAT THE STATIC FILE CANNOT DO, said plainly so it is not mistaken for an
 * oversight. Between two bakes the file cannot retract: if the employer pulls
 * the job tomorrow, the bytes keep this date until the next publish. Three
 * things bound that and none of them is a promise this date makes:
 *   - the board stops serving the posting the moment its feed drops it, and
 *     JobPosting.tsx removes this markup on hydration for a posting that is
 *     gone (src/test/a-posting-that-is-gone-must-not-be-served-as-live.tsx);
 *   - every already-published posting URL is re-verified by id on every bake
 *     and dropped when the posting is dead, so a bake is a retraction pass —
 *     which it was NOT while the carry set was an intersection with the
 *     newest window and 395 of 397 URLs churned out per bake;
 *   - this date is an upper bound in the first place: the board hard-drops a
 *     dated posting at BOARD_FRESH_WINDOW_DAYS, so the URL genuinely stops
 *     serving it then.
 *
 * SHORTENING IT TO `bake + expected publish interval` WAS PROPOSED AND
 * REFUSED. There is no such interval to name: publishes here are manual and
 * no workflow in .github/workflows schedules one (the three cron entries are
 * the botwall sweep, board health and the apply worker). Writing a shorter
 * expiry would put a date on the page that neither the employer nor the board
 * ever stated, chosen from a cadence nobody measured — an invented figure in
 * markup, which is the one thing this module refuses everywhere else.
 */
export function postingValidThrough(job: PostingRow, now: Date = new Date()): string | null {
  if (!job.postedAt) return null;
  // FROM THE DAY datePosted STATES (postingDatePosted): an employer's
  // "tomorrow" is today there, and a window counted from the later day gave
  // three pages a 31-day span between their own two dates. A past date is
  // unchanged, so an already-old posting still gets a past date.
  const capped = new Date(Date.parse(postingDatePosted(job.postedAt, now)) + BOARD_FRESH_WINDOW_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);
  // THE EMPLOYER'S OWN END DATE, WHEN ITS SYSTEM STATES ONE (SEO-004). Every
  // one of 500 baked pages carried posted + 30 days exactly, because the board
  // discarded Workday's jobPostingInfo.endDate; a page whose markup says the
  // posting runs past the day its employer closes it is a claim no one made.
  // Only ever shortens the window: the visible page keeps the employer's dates
  // as stated, and this is the day this URL stops serving the posting.
  const ends = [capped];
  if (job.missingSince) ends.push(day(job.missingSince));
  const stated = typeof job.employerValidThrough === "string" && /^\d{4}-\d{2}-\d{2}/.test(job.employerValidThrough)
    ? day(job.employerValidThrough)
    : null;
  if (stated) ends.push(stated);
  return ends.reduce((a, b) => (b < a ? b : a));
}

/**
 * Is this posting live RIGHT NOW by the board's own two rules? A posting that
 * is gone must never be served as live, and Google does not allow an expired
 * posting to be marked up at all.
 */
export function isPostingLive(job: PostingRow, now: Date = new Date()): boolean {
  if (job.missingSince) return false;
  if (!job.postedAt) return false;
  const through = postingValidThrough(job, now);
  return !!through && through >= now.toISOString().slice(0, 10);
}

/**
 * A LOCALITY IS A TOWN. THE BOARD'S LOCATION COLUMN IS A SENTENCE.
 *
 * `addressLocality` was being handed the board's whole free-text location
 * string. Measured over the 399 pages this bake wrote: 211 of them (52.9%)
 * carried something that is not a locality — "1144 State Route 303,
 * Streetsboro, OH 44241-5266", "5100 Kings Plaza, Ste 2201, Brooklyn,NY
 * 11234-5208", "Aurora St Lukes Medical Center - 2900 W Oklahoma Ave" (9
 * pages, no town in the string at all), "United States-Florida-Melbourne".
 * Google's reference asks for `addressLocality`, `addressRegion`,
 * `postalCode` and `streetAddress` as separate properties; a street in the
 * locality slot is a locality Google cannot match, and it is untrue markup by
 * this module's own standard — the property says locality and the value is a
 * street.
 *
 * SO THE STRING IS DECOMPOSED, OR THE LOCALITY IS LEFT OUT. Two shapes are
 * recognised, and nothing else is guessed at:
 *
 *   COMMA FORM   `[street…], locality, REGION[ postal][, country name]`
 *                the ordinary postal order, which is what the ATS feeds
 *                emit when they emit an address at all.
 *   DASH FORM    `COUNTRY - REGION - locality`, Workday's own spelling
 *                ("USA - CO - Denver", "United States-Florida-Melbourne").
 *                Recognised ONLY by the subdivision token in the middle, so
 *                no country-name vocabulary is invented here to find it.
 *
 * Anything else yields `addressCountry` alone, plus `addressRegion` when a
 * subdivision is nonetheless unambiguous. That follows the same rule the rest
 * of this module follows: an absent fact is said to be absent, never filled in
 * with the nearest string to hand.
 */

/** Subdivisions are read only where they are unambiguous: the two countries whose codes we know. */
const US_STATE_CODES = new Set(
  ("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY " +
    "NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR VI GU AS MP").split(" "),
);

/**
 * Spelled-out state names. Georgia is present here and absent from the board's
 * own table for a reason that does not apply on this side: there the string
 * arrives with no country and "Georgia" may be the country, here the country
 * has already been read off the row and this branch runs only when it is US.
 */
const US_STATE_NAMES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO",
  connecticut: "CT", delaware: "DE", "district of columbia": "DC", florida: "FL", georgia: "GA",
  hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY",
  louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
  mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV",
  "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY",
  "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR",
  pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD",
  tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT", virginia: "VA", washington: "WA",
  "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "puerto rico": "PR",
};

const CA_PROVINCE_CODES = new Set("AB BC MB NB NL NS NT NU ON PE QC SK YT".split(" "));
const CA_PROVINCE_NAMES: Record<string, string> = {
  alberta: "AB", "british columbia": "BC", manitoba: "MB", "new brunswick": "NB",
  "newfoundland and labrador": "NL", "nova scotia": "NS", "northwest territories": "NT",
  nunavut: "NU", ontario: "ON", "prince edward island": "PE", quebec: "QC", québec: "QC",
  saskatchewan: "SK", yukon: "YT",
};

/**
 * A postal code written before its town, as most of Europe writes it: four or
 * five digits (DE, FR, IT, ES, CH, AT, BE, DK, NO), "12-345" (PL), "123 45"
 * (SE, CZ, SK), "1234 AB" (NL), "1234-567" (PT).
 */
const POSTAL_THEN_TOWN = /^(\d{4,5}|\d{2}-\d{3}|\d{3}\s\d{2}|\d{4}\s?[A-Z]{2}|\d{4}-\d{3})\s+(\D.*)$/;

/** US ZIP or ZIP+4, and the Canadian postal code. */
const US_ZIP = /^\d{5}(?:-\d{4})?$/;
const CA_POSTAL = /^[A-Za-z]\d[A-Za-z]\s?\d[A-Za-z]\d$/;

/** A segment that is an address line rather than a town. */
const STREETISH =
  /(?:^\d)|\b(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|pkwy|parkway|hwy|highway|suite|ste|floor|fl|unit|rte|route|bldg|building|campus|center|centre|hospital|plaza|tower)\b\.?/i;

/**
 * A facility, not a town ("Shenzhen Office", "Las Vegas Service Center"): never the locality, never a street either.
 * "office" is read inside a word too: "Kantharyar OfficeTower" is a building.
 */
const FACILITY = /office|\b(?:headquarters?|hq|plant|warehouse|factory|depot)\b/i;

/**
 * A STORE OR A SITE, NOT A TOWN (B07, SD-03). The 2026-11-07 audit read
 * "West Edmonton Mall", "Woodfield Mall Location", "Toronto II", "Sungai
 * Pikan Plasma", "Grand Z Casino Hotel" and "River Stone Chophouse" as the
 * addressLocality of live JobPostings. A place carrying one of these words is
 * a store, a site or a venue; a numbered second store ("Toronto II") is too.
 */
const SITE_WORD = /\b(?:mall|plaza|plasma|casino|hotel|resort|chophouse|restaurant|stores?|outlets?|shopping|locations?|campus|airport|cemetery|club|clinic|court)\b|\s(?:II|III|IV)$/i;

/**
 * Words that name no town, whatever column they arrive in. The work-mode words
 * are here because Workday writes them into the location string ("Remote - US",
 * "Hybrid - Chicago"), and a leading one changes what the rest of the string
 * is: "Remote - Poland" names a country, not a town in it. A continent, a
 * region of a country and a placeholder are not towns either (B07: "Gabon,
 * Africa", "New England - MA", "HK, HKSAR" and "United States Of America, New
 * Mexico, Other" each read one into the town slot).
 */
const NOT_A_TOWN =/^(?:remote|hybrid|onsite|on-site|office|various|multiple|flexible|anywhere|home|work from home|wfh|virtual|field|nationwide|n\/a|tbd|apac|emea|latam|amer|americas|europe|asia|asia pacific|africa|oceania|middle east|mena|benelux|dach|nordics|caribbean|(?:north|south|central|latin) america|new england|midwest|pacific northwest|(?:east|west|gulf) coast|bay area|tri-?state(?: area)?|global|international|worldwide|other|others|unknown|sar|hksar|macao sar|macau sar|clients?|client sites?|customer sites?)$/i;

/**
 * "Client" is no town either (SEO audit 2026-11-18, STRUCTURED-7): Syneos
 * Health's "CHN-Client" (the client's site, in China) was served as
 * addressLocality "Client".
 */
/** A country written where a town should be. Three letters is the shortest town we will publish. */
const NOT_A_TOWN_BUT_A_COUNTRY = /^(?:usa|u\.?s\.?a?\.?|uk|u\.?k\.?|eu)$/i;

/**
 * A WORK-MODE WORD INSIDE A SEGMENT. Employers write the mode into the place
 * ("Germany - Bayern Remote", "Remote Worker France", "Utah | Hybrid"), and
 * every one of those strings reached addressLocality whole in the 2026-10-18
 * bake (SEO-003). A segment carrying one is not a town; what is left once it
 * is taken out may still be a place.
 */
const WORK_MODE_WORD = /\b(?:remote|hybrid|on-?site|telecommute|telework|work from home|wfh|home[- ]based|virtual)\b/i;
const WORK_MODE_WORDS = new RegExp(WORK_MODE_WORD.source, "gi");

/** Characters no town name carries: a site code path, a note in brackets, a list separator. */
const NOT_IN_A_TOWN = /[/_()|\\[\]]/;

/**
 * Country names, from the runtime's own region names (every two-letter code
 * the platform names), plus the spellings hiring systems use that it does not
 * ("United States of America", "UK", "Czech Republic"). Built once, on first
 * use. Withdrawn and pseudo codes are left out so a name maps to the code in
 * use ("Myanmar (Burma)" is MM, not the withdrawn BU).
 *
 * The runtime names a withdrawn code after the country that holds its
 * current code, so an A-Z walk that kept the first code met the old one
 * first for Vietnam, Zimbabwe and Vanuatu and filed every row there as
 * "another country" (SEO-035 withheld their markup). A code is kept only
 * when the runtime files it under itself (its canonical region is the same
 * code); the fixed list below also names every withdrawn code the runtime
 * still prints, for a runtime that does not canonicalise regions.
 */
const WITHDRAWN_REGIONS = new Set((
  // Withdrawn from ISO 3166-1, or never in it, though the runtime prints a name for them.
  "AN BU CS DD DY FX HV NH NT QU RH SU TP UK VD YD YU ZR " +
  // Groupings, pseudo codes and the unknown region.
  "EU EZ QO UN XA XB ZZ " +
  // Exceptionally reserved codes and the US minor outlying islands, which no hiring system files a row under.
  "UM AC CP CQ DG EA IC TA"
).split(" "));
/** The code the runtime files a region under, or the code itself when it cannot say. */
function canonicalRegion(code: string): string {
  try {
    return Intl.getCanonicalLocales(`und-${code}`)[0]?.split("-")[1] ?? code;
  } catch {
    return code;
  }
}
const COUNTRY_ALIASES: Record<string, string> = {
  usa: "US", "u s": "US", "u s a": "US", us: "US", "united states of america": "US", america: "US",
  uk: "GB", "u k": "GB", "great britain": "GB", britain: "GB", england: "GB", scotland: "GB", wales: "GB", "northern ireland": "GB",
  "czech republic": "CZ", russia: "RU", "russian federation": "RU", korea: "KR", "south korea": "KR", "republic of korea": "KR",
  "viet nam": "VN", turkey: "TR", turkiye: "TR", "türkiye": "TR", uae: "AE", "hong kong": "HK", "hong kong sar": "HK", macau: "MO", macao: "MO",
  "the netherlands": "NL", holland: "NL", "ivory coast": "CI", "cote d ivoire": "CI", "côte d ivoire": "CI", "mainland china": "CN",
  "peoples republic of china": "CN", "the philippines": "PH", "kingdom of saudi arabia": "SA", ksa: "SA", "the bahamas": "BS",
  "bosnia": "BA", "trinidad": "TT", "myanmar": "MM", burma: "MM", "eswatini": "SZ", swaziland: "SZ", "cabo verde": "CV",
  "taiwan roc": "TW", "republic of ireland": "IE", eire: "IE", "slovak republic": "SK", "deutschland": "DE", "españa": "ES", espana: "ES",
};
const countryKey = (s: string): string => s.toLowerCase().replace(/&/g, " and ").replace(/[.’'`,]/g, " ").replace(/\s+/g, " ").trim();
let COUNTRY_BY_NAME: Map<string, string> | null = null;
function countryTable(): Map<string, string> {
  if (COUNTRY_BY_NAME) return COUNTRY_BY_NAME;
  const m = new Map<string, string>();
  try {
    const dn = new Intl.DisplayNames(["en"], { type: "region" });
    for (let a = 65; a < 91; a++) {
      for (let b = 65; b < 91; b++) {
        const code = String.fromCharCode(a, b);
        if (WITHDRAWN_REGIONS.has(code) || canonicalRegion(code) !== code) continue;
        let name: string | undefined;
        try { name = dn.of(code); } catch { name = undefined; }
        if (!name || name === code) continue;
        const k = countryKey(name);
        if (!m.has(k)) m.set(k, code);
        // "Hong Kong SAR China", "Myanmar (Burma)": the short form too.
        const short = countryKey(name.replace(/\s*\(.*\)\s*$/, "").replace(/\s+SAR\s+China$/i, ""));
        if (short && !m.has(short)) m.set(short, code);
      }
    }
  } catch { /* no Intl.DisplayNames: the aliases below still answer */ }
  for (const [k, v] of Object.entries(COUNTRY_ALIASES)) m.set(countryKey(k), v);
  COUNTRY_BY_NAME = m;
  return m;
}

/** Every country name the reader knows, with the code it reads it as (tests read the whole table). */
export function countryNameTable(): ReadonlyMap<string, string> {
  return countryTable();
}

/** The two-letter code a whole string names as a country, or null ("United States of America" -> "US"). */
export function countryCodeOfName(s: string | null | undefined): string | null {
  const k = countryKey(String(s ?? ""));
  if (k.length < 2) return null;
  return countryTable().get(k) ?? null;
}

/**
 * Territories and the country that governs each. A board files a territory's
 * rows under either code, so either way round names one place: "San Juan,
 * Puerto Rico" on a US row, "Charlotte Amalie, Virgin Islands, U.S." on a VI
 * row, "Kowloon, China" on an HK row, "Fort-de-France, Martinique" on an FR row.
 */
const GOVERNED_BY: Readonly<Record<string, string>> = {
  PR: "US", GU: "US", VI: "US", AS: "US", MP: "US", UM: "US",
  HK: "CN", MO: "CN",
  GP: "FR", MQ: "FR", GF: "FR", RE: "FR", YT: "FR", NC: "FR", PF: "FR", PM: "FR", WF: "FR", BL: "FR", MF: "FR", TF: "FR",
  JE: "GB", GG: "GB", IM: "GB", GI: "GB", BM: "GB", KY: "GB", VG: "GB", AI: "GB", MS: "GB", TC: "GB", FK: "GB", SH: "GB", IO: "GB", PN: "GB", GS: "GB",
  AW: "NL", CW: "NL", SX: "NL", BQ: "NL",
  GL: "DK", FO: "DK", SJ: "NO", BV: "NO", AX: "FI",
  CX: "AU", CC: "AU", NF: "AU", HM: "AU", CK: "NZ", NU: "NZ", TK: "NZ",
};
const sameJurisdiction = (a: string, b: string): boolean => a === b || GOVERNED_BY[a] === b || GOVERNED_BY[b] === a;

/**
 * The marks that separate one place from the next inside a location string:
 * "Munich, Germany; London, United Kingdom", "Remote USA · Berlin, Germany",
 * "Remote • UK, France", "London, UK or Zurich, Switzerland". The lower-case
 * word only: "OR" is Oregon.
 */
const PLACE_LIST = /;|·|•|\s\|\s|\s+or\s+/;

/** The subdivision code a segment names for this country, or null. */
function subdivisionOf(segment: string, country: string): string | null {
  const s = segment.trim();
  if (!s) return null;
  if (country === "US") {
    if (US_STATE_CODES.has(s.toUpperCase()) && s.length === 2) return s.toUpperCase();
    return US_STATE_NAMES[s.toLowerCase()] ?? null;
  }
  if (country === "CA") {
    if (CA_PROVINCE_CODES.has(s.toUpperCase()) && s.length === 2) return s.toUpperCase();
    return CA_PROVINCE_NAMES[s.toLowerCase()] ?? null;
  }
  return null;
}

/** Punctuation at either end of a word or segment: "USA-" is "USA" once the joined "REMOTE" is out. */
const trimEdges = (s: string): string => s.replace(/^[\s\-–_/,.:]+|[\s\-–_/,.:]+$/g, "");

/**
 * The words that may stand beside a country's name in a real town's name:
 * "Panama City", "Mexico City", "Jersey City", "West Jordan", "South
 * Holland". Anything else beside it ("Movie Park Germany", "Remote Worker
 * France") is a facility or a label with the country written on the end.
 */
const TOWN_WORD_BESIDE_A_COUNTRY = /^(?:city|town|west|east|north|south|new|port|fort|lake|mount|mt|saint|st)$/i;

/** Does this phrase carry a country's whole name as one or more of its words? */
function namesACountryInside(s: string): boolean {
  const words = s.split(/\s+/).map(trimEdges).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    for (let n = 1; n <= 4 && i + n <= words.length; n++) {
      if (!countryCodeOfName(words.slice(i, i + n).join(" "))) continue;
      const rest = [...words.slice(0, i), ...words.slice(i + n)];
      if (rest.length === 1 && TOWN_WORD_BESIDE_A_COUNTRY.test(rest[0])) continue;
      return true;
    }
  }
  return false;
}

/**
 * WHY A STRING IS NOT A TOWN WE WOULD PUBLISH, or null when nothing says so.
 * The producer (isLocality) and the bake's markup guard read the same rules:
 * a site code, a bracket or a list separator, the word "only", a work-mode
 * word, punctuation at either end ("USA-" from "USA-REMOTE"), a store or site
 * word, or a country's name inside it ("Movie Park Germany").
 *
 * Read with the address it sits in, two towns carry a country's name and are
 * still towns (B07): a city-state's one town ("Singapore" in SG), and a US or
 * Canadian town beside its state or province ("Lebanon" in PA, "Peru" in IL).
 */
export function localityProblem(locality: string, address?: { addressCountry?: unknown; addressRegion?: unknown } | null): string | null {
  const s = String(locality ?? "").trim();
  if (NOT_IN_A_TOWN.test(s)) return "a site code, a bracket or a list separator";
  if (/\bonly\b/i.test(s)) return "the word only";
  if (WORK_MODE_WORD.test(s)) return "a work-mode word";
  if (trimEdges(s) !== s) return "punctuation at one end";
  if (SITE_WORD.test(s)) return "a store or site word";
  if (namesACountryInside(s)) {
    const own = String(address?.addressCountry ?? "").trim().toUpperCase();
    if (own && CITY_STATES[own] === s) return null;
    if (own && address?.addressRegion && countryNamedTown(s, own)) return null;
    return "a country's name";
  }
  return null;
}

/**
 * THE EMPLOYER'S NAME WRITTEN BEFORE ITS SITE (B07): "Darwill McCook" for
 * Darwill, Inc., "Eberhard Strongsville" for Eberhard Manufacturing, "Lady
 * Nomada Central Park" for Lady Nomada/Perdida. The place opens with the
 * employer's first word and goes on past it, so it names a site and not a town.
 * An employer named after its town ("Kansas City Southern" in "Kansas City")
 * starts with the whole place, and a first word that opens town names ("New",
 * "Fort", "Saint") is never read this way.
 */
function employerBeforeItsSite(place: string, employer: string): boolean {
  const core = employer.split(/[/,(]/)[0].replace(/\s+/g, " ").trim().toLowerCase();
  const first = core.split(" ")[0] ?? "";
  if (first.length < 4 || TOWN_PREFIX.test(first)) return false;
  const p = place.replace(/\s+/g, " ").trim().toLowerCase();
  return p.startsWith(`${first} `) && !core.startsWith(p);
}

/** Is this segment a town name we are willing to publish as one? */
function isLocality(segment: string, country = "", employer = ""): boolean {
  const s = segment.trim();
  if (s.length < 3 || s.length > 60) return false;
  if (NOT_A_TOWN.test(s) || NOT_A_TOWN_BUT_A_COUNTRY.test(s)) return false;
  // A code, not a town: "SGP" (Singapore,SGP), "ANN", "WFM" (B07).
  if (/^[A-Z]{2,3}$/.test(s)) return false;
  // The row's own country code is not a town in it. A live remote posting
  // shipped addressLocality "US" from a location string that was just "US".
  if (country && s.toUpperCase() === country.toUpperCase()) return false;
  if (/\d/.test(s)) return false;
  if (/\s-\s|--/.test(s)) return false;
  // HALF A NAME (B07): "Korea, Republic of" left "Republic of", and "Taiwan,
  // East District" a district of no one town.
  if (/\s(?:of|the|and|or)$/i.test(s)) return false;
  if (/^(?:central|north|south|east|west|northern|southern|eastern|western)\s+(?:district|region|area|province|zone)$/i.test(s)) return false;
  // A district or a province is no town ("Tel Aviv District", "Cairo
  // Governorate Desert"): the town, when written, is beside it.
  if (/\sdistrict$|\b(?:governorate|prefecture|oblast|voivodeship)\b/i.test(s)) return false;
  // THE 2026-10-18 BAKE'S ELEVEN (SEO-003): "Bangalore ONLY)", "Utah | Hybrid",
  // "FXE_APAC/VNM/VNHANHQ/Hanoi Rep Office", "Remote Worker France",
  // "PARSIPPANY (NJPAR)", "Houston (Corporate Office)", "Ottawa (Kanata)",
  // "Bayern Remote" and "Poland" all went into the town slot. A site code, a
  // note in brackets, a list separator, the word "only", a work-mode word, a
  // country's name or the employer's own name is not a town: the locality is
  // left out and the region and the country stand.
  // THE ROUND'S OWN BAKE (2026-10-24) still shipped two: "USA-" from
  // "USA-REMOTE" and "Movie Park Germany". Punctuation at an end and a
  // country's name anywhere inside are refused with the rest (localityProblem).
  if (localityProblem(s)) return false;
  if (FACILITY.test(s)) return false;
  if (countryCodeOfName(s)) return false;
  const emp = employer.trim().toLowerCase();
  if (emp.length >= 3 && s.toLowerCase().includes(emp)) return false;
  if (employerBeforeItsSite(s, employer)) return false;
  return !STREETISH.test(s);
}

/** A segment with its work-mode words and bracket and list marks taken out ("Utah | Hybrid" -> "Utah"). */
const placeOfSegment = (segment: string): string => trimEdges(segment
  .replace(WORK_MODE_WORDS, " ")
  .replace(/[|()[\]]/g, " ")
  .replace(/\s+/g, " ")
  .trim());

/** Words that are neither a work mode nor a place: what is left of "Remote Worker France" once both are out. */
const PLACE_NOISE = new Set("worker workers based anywhere any location locations from in the of only nationwide countrywide country wide home office field various multiple flexible tbd n/a and or within fully first".split(" "));

/**
 * WHETHER A REMOTE ROW'S LOCATION NAMES A PLACE BELOW ITS COUNTRY. "Remote -
 * US", "United States (Remote)", "Remote Worker France" and an empty location
 * name none; "Germany - Bayern Remote", "Remote, Arizona" and "Chicago" name
 * one. Hyphenated towns split into words that still name one.
 */
export function remoteLocationNamesAPlace(job: Pick<PostingRow, "location" | "country">): boolean {
  const raw = String(job.location ?? "");
  const own = String(job.country ?? "").trim().toUpperCase();
  for (const piece of raw.split(/[,;|/()[\]]+|\s[-–]\s|\s-|-\s/)) {
    let rest = placeOfSegment(piece);
    if (!rest) continue;
    if (own && rest.toUpperCase() === own) continue;
    if (countryCodeOfName(rest)) continue;
    // A country named inside a longer phrase ("Worker France") comes out too.
    // Each word without the punctuation that joined it to a work mode
    // ("USA-REMOTE" leaves "USA-", which is the country, not a place in it).
    const words = rest.split(" ").map(trimEdges).filter((w) => w && !PLACE_NOISE.has(w.toLowerCase()));
    rest = words.join(" ");
    if (!rest) continue;
    if (countryCodeOfName(rest) || (own && rest.toUpperCase() === own)) continue;
    const kept = words.filter((w) => !countryCodeOfName(w) && !(own && w.toUpperCase() === own));
    if (kept.join("").replace(/[^A-Za-zÀ-ÿ]/g, "").length >= 2) return true;
  }
  return false;
}

/**
 * WHY A ROW MAY BE MARKED UP AS WORKED FROM ANYWHERE, or null when it may not.
 *
 *   "vendor"     the hiring system's own structured remote field said so;
 *   "place-free" the board says remote and the location names no place below
 *                the country ("Remote - US"), so remote is all the row states.
 *
 * THE INTERIM ASYMMETRIC RULE (SEO-003). The board sets workMode "remote" from
 * a location label, and Dyson's in-store sales jobs in Bavaria are labelled
 * "Germany - Bayern Remote": four of them shipped TELECOMMUTE. Until the board
 * carries workModeSource, a remote row whose location names a region or a town
 * is marked up as that place, never as TELECOMMUTE. Wrong in that direction a
 * remote job reads as located where its employer said; wrong in the other, a
 * shop-floor job reads as work from anywhere.
 */
export function postingRemoteBasis(job: PostingRow): "vendor" | "place-free" | null {
  if (job.workMode !== "remote") return null;
  if (job.workModeSource === "vendor") return "vendor";
  return remoteLocationNamesAPlace(job) ? null : "place-free";
}

/**
 * A LOCATION THAT PLACES THE JOB IN ANOTHER COUNTRY (SEO-035). The board's
 * country reader files "City, LA, Nigeria" and "City, GA, Ghana" as US by the
 * state code, and USAJOBS files "Ramstein, Germany" as US; markup built on
 * that row puts a Nigerian job in Louisiana. The row's country is not trusted,
 * and the page carries no job markup, when a place in the location is written
 * town first and ends in another country's whole name.
 *
 * WHAT IS NOT ANOTHER COUNTRY, each one a live row this rule once withheld:
 *   - the location names the row's own country anywhere, or one of its
 *     states or provinces at the end of a place, as one of several places or
 *     at the front ("USA - New York - Malta", "Hong Kong, China" on an HK row,
 *     "Munich, Germany; London, United Kingdom" on a GB row, "Toronto,
 *     Canada; Denver, Colorado" on a US row);
 *   - the place opens with the two-letter code of one of the row's own
 *     states or provinces, so it is written state first and its last segment
 *     is the town ("MI - Holland", "NY - Jamaica", "PA - Lebanon"). A code is
 *     never a town; a full name can be one ("New Brunswick - NJ - US" is a
 *     town in New Jersey, on a CA row), so only the code says the order;
 *   - a place of two segments opens with the employer's own name, which is
 *     a site label, so the other segment is its town ("ENTEK - Lebanon");
 *   - the named country governs the row's territory or the other way round
 *     ("Kowloon, China" on HK, "Virgin Islands, U.S." on VI).
 * Without a list of every town, "Biloxi, MS, Algeria" (a vendor's default
 * country after a Mississippi town) reads the same as "Lagos, LA, Nigeria"
 * and is still withheld; docs/seo-round/README.md counts these.
 *
 * THE EMPLOYER'S OWN SYSTEM IS ASKED FIRST (F08). The board read UPS's
 * "AR - BUENOS AIRES (ARBUO)" as Arkansas, US, and Workday's own answer
 * files it under Argentina: a row whose employer's country (employerCountry,
 * from the bake's employer read) is another jurisdiction than its own is a
 * mismatch, whatever its location string says.
 */
export function postingCountryMismatch(job: Pick<PostingRow, "location" | "country"> & Partial<Pick<PostingRow, "company" | "employerCountry">>): boolean {
  const own = String(job.country ?? "").trim().toUpperCase();
  if (!own) return false;
  const stated = String(job.employerCountry ?? "").trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(stated) && !sameJurisdiction(own, stated)) return true;
  const places = String(job.location ?? "").split(PLACE_LIST)
    .map((p) => p.split(/,|\s[-–]\s/).map((s) => placeOfSegment(s)).filter(Boolean))
    .filter((segs) => segs.length > 0);
  const isOwn = (s: string): boolean => {
    const code = countryCodeOfName(s);
    return s.toUpperCase() === own || (code !== null && sameJurisdiction(own, code));
  };
  // "United States and Ontario, Canada": each side of an "and" is read too.
  const namesOwn = (s: string): boolean => isOwn(s) || s.split(/\s+(?:and|&)\s+/i).some((part) => part !== s && isOwn(part.trim()));
  if (places.some((segs) => segs.some(namesOwn) || !!subdivisionOf(segs[segs.length - 1], own))) return false;
  const employer = String(job.company ?? "").trim().toLowerCase();
  for (const segs of places) {
    if (segs.length < 2) continue;
    if (/^[A-Za-z]{2}$/.test(segs[0]) && subdivisionOf(segs[0], own)) continue;
    if (segs.length === 2 && employer.length >= 3 && segs[0].toLowerCase().includes(employer)) continue;
    const code = countryCodeOfName(segs[segs.length - 1]);
    if (code && !sameJurisdiction(own, code)) return true;
  }
  return false;
}

/**
 * THE CITY-STATES (B07, SD-03): a row filed under one of these is in its one
 * city, whatever the location string calls the district or the site
 * ("Singapore", "Fab 10A, Singapore", "Singapore,SGP" were country-only).
 */
const CITY_STATES: Readonly<Record<string, string>> = { SG: "Singapore", HK: "Hong Kong", MO: "Macau", MC: "Monaco", GI: "Gibraltar", VA: "Vatican City" };

/** Does this whole segment name the row's own country (or the one governing it, or one it governs)? */
function namesOwnCountry(segment: string, country: string): boolean {
  const s = trimEdges(placeOfSegment(segment));
  if (!s) return false;
  if (s.toUpperCase() === country) return true;
  const code = countryCodeOfName(s);
  return code !== null && sameJurisdiction(country, code);
}

/** The words that may open a hyphenated town ("Saint-Denis", "Port-au-Prince"): such a first part is never a town alone. */
const TOWN_PREFIX = /^(?:saint|sainte|st|ste|san|santa|são|sao|port|fort|mont|le|la|les|el|los|las|new|north|south|east|west|lake|mount|mt|bad|ville)$/i;
/** Words that name a part of a country, never a town ("Central Mexico"). */
const NOT_A_TOWN_WORD = /^(?:central|north|south|east|west|northern|southern|eastern|western|greater|metro|rural|upper|lower|inner|outer|coastal|mainland|region|area|district|province|state|county|island|islands|sar|the|great|latin|republic|united|federal|democratic|islamic|kingdom)$/i;

/** A US ZIP or Canadian postal code at the end of a segment ("TX 75163"). */
const TRAILING_POSTAL = /\s+(?:\d{5}(?:-\d{4})?|[A-Za-z]\d[A-Za-z]\s?\d[A-Za-z]\d)$/;

/**
 * WHETHER A PLACE GIVES POSITIVE EVIDENCE OF THE ROW'S OWN COUNTRY: it names
 * the country, or one of its US states or Canadian provinces, by name or by
 * code ("Denver, Colorado", "Lebanon IN", "Remote USA", "London, United
 * Kingdom"). A place that names nothing ("East Coast") gives none.
 */
function placeIsInOwnCountry(place: string, country: string): boolean {
  // A postal code after the state is not part of it ("Trinidad, TX 75163").
  const segs = place.split(/,|\s[-–]\s|\s*[-–]\s*/).map((x) => placeOfSegment(x.trim().replace(TRAILING_POSTAL, ""))).filter(Boolean);
  if (segs.some((x) => namesOwnCountry(x, country) || !!subdivisionOf(x, country))) return true;
  const words = placeOfSegment(place).split(/\s+/).map(trimEdges).filter(Boolean);
  const last = words[words.length - 1] ?? "";
  if (/^[A-Z]{2}$/.test(last) && subdivisionOf(last, country)) return true;
  for (let i = 0; i < words.length; i++) {
    for (let n = 1; n <= 4 && i + n <= words.length; n++) if (namesOwnCountry(words.slice(i, i + n).join(" "), country)) return true;
  }
  return false;
}

/**
 * ONE PLACE OUT OF A LIST (B07). "Munich, Germany; London, United Kingdom" on
 * a GB row was read as a town in its first segment, Munich, filed in the UK;
 * "Toronto, Canada; Denver, Colorado" on a US row named no town at all. A list
 * is read as the first place in it that names the row's own country or one of
 * its subdivisions, the place the employer listed first of those in the row's
 * country; none leaves the country alone. A string with no list mark is itself.
 */
function onePlaceOf(raw: string, country: string): string | null {
  const places = raw.split(PLACE_LIST).map((x) => x.trim()).filter(Boolean);
  if (places.length <= 1) return raw;
  return places.find((x) => placeIsInOwnCountry(x, country)) ?? null;
}

/**
 * A TOWN THAT SHARES A COUNTRY'S NAME, beside one of the row's own states
 * ("Lebanon, PA", "Peru, NY", "Holland, MI", "South Jordan UT"). Read only
 * where a US state or a Canadian province anchors the place, and only as the
 * country's whole name or a town word beside it: "China Chilcano DC" is a
 * restaurant, and stays unread.
 */
function countryNamedTown(segment: string, country: string): boolean {
  if (country !== "US" && country !== "CA") return false;
  const s = segment.trim();
  if (s.length < 3 || /\d/.test(s) || NOT_IN_A_TOWN.test(s) || WORK_MODE_WORD.test(s) || SITE_WORD.test(s) || NOT_A_TOWN.test(s) || trimEdges(s) !== s) return false;
  if (namesOwnCountry(s, country)) return false;
  if (countryCodeOfName(s)) return true;
  const words = s.split(/\s+/);
  return words.length === 2 && TOWN_WORD_BESIDE_A_COUNTRY.test(words[0]) && !!countryCodeOfName(words[1]);
}

/** Why a region read off a label is not one we would publish, or null ("Peru;", "Israel-Caesarea", "Fully"). */
function regionProblem(region: string): string | null {
  if (/[;·•|]/.test(region) || NOT_IN_A_TOWN.test(region)) return "a list mark or a bracket";
  if (namesACountryInside(region.replace(/[-–]/g, " "))) return "a country's name";
  if (NOT_A_TOWN.test(region) || PLACE_NOISE.has(region.toLowerCase())) return "not a place";
  return localityProblem(region);
}

/**
 * A STREET LINE NAMES A STREET (SEO audit 2026-11-18, STRUCTURED-7). What is
 * left in front of the town was published as streetAddress whenever it
 * opened with a digit, and "01147 - Cinemark Renaissance Marketplace and XD"
 * (a theatre's number and name) was a street. A street line now carries a
 * street word as well.
 */
const STREET_WORD = /\b(?:st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|pkwy|parkway|hwy|highway|rte|route|circle|cir|court|ct|place|pl|pike|trail|square|terrace|crescent|suite|ste|floor|fl|unit|bldg|building)\b/i;

/**
 * A FIRST SEGMENT THAT IS NOT THE TOWN, BEFORE ONE THAT IS (STRUCTURED-7): a
 * German district ("Rheingau-Taunus-Kreis, Idstein, Deutschland" is Idstein)
 * or a store named after its town with more words after the town's name
 * ("LS FIRENZE SPEZIALI, Firenze, Italy" is Firenze). Each was served as
 * addressLocality. Read only when the segment after it is itself a town, and
 * held to the reviewed corpus (fixtures/posting-locations.json), so it is
 * narrow on purpose: a town named after its county ("Târgu Mures, Mures"),
 * an employer's site ("OCBC Malaysia, Kulaijaya") and a district written in
 * English before its city ("Yeongdeungpo District, Seoul") keep main's
 * reading there.
 */
const DISTRICT_SEGMENT = /(?:^|[\s-])(?:kreis|landkreis|regierungsbezirk|bezirk)$/i;
function notTheTownBefore(first: string, next: string): boolean {
  const f = ` ${first.replace(/\s+/g, " ").trim().toLowerCase()} `;
  const n = next.replace(/\s+/g, " ").trim().toLowerCase();
  if (DISTRICT_SEGMENT.test(first.trim())) return true;
  // The town's name inside the store's, with a word after it: never a town
  // named after its county, whose county's name ends it.
  const at = f.indexOf(` ${n} `);
  return n.length >= 3 && at >= 0 && f.slice(at + n.length + 2).trim().length > 0;
}

/** A trailing bracket holding an address line or a number ("(1361 Heather Street)", "(10178)"): a note, not the place. */
const STREET_NOTE = /\s*\((?=[^)]*\d)[^)]*\)\s*$/;

/**
 * The posting's place as separate postal properties, or null when the row
 * states no country (in which case it gets no markup at all upstream).
 *
 * THE SHAPES THE 2026-11-07 AUDIT READ AS A COUNTRY ALONE (B07, SD-03), each
 * read now, with refusal still the default: "India, Hyderabad" (the country
 * first), "Shanghai China" (one town word and the country), "Mumbai-
 * Maharashtra-India" (town, region, country), "SD, Watertown" and "US, CA,
 * Santa Clara" (the state first), "Harrisburg-Pennsylvania" (town and
 * state), a city-state ("Singapore"), a list of places with one in the row's
 * country, and a store or site written before its town ("Store 1357-Citadel
 * Mall-ANN-Charleston, SC"). A store or site word is never a town (SITE_WORD),
 * and a region read off a label must name a place (regionProblem).
 */
export function postingPostalAddress(job: PostingRow): Record<string, unknown> | null {
  const country = (job.country ?? "").trim().toUpperCase();
  if (!country) return null;
  // Entities decoded once, and the zero-width marks some feeds leave in.
  const raw0 = decodeNameEntities(String(job.location ?? "")).replace(/[\u200b-\u200d\ufeff]/g, "").trim();
  // THE COUNTRY AFTER A COLON (SEO audit 2026-11-18, STRUCTURED-B7): Suddath's
  // "Jessup,Maryland: United States of America" named no region. A colon
  // whose whole tail is the row's own country is the comma before it.
  const colon = /^([^:]+):\s*([^:,]+)$/.exec(raw0);
  const whole = colon && namesOwnCountry(colon[2].trim(), country) ? `${colon[1].trim()}, ${colon[2].trim()}` : raw0;
  const one = whole ? onePlaceOf(whole, country) : "";
  const address = postalAddressOf(one === null ? "" : one.replace(STREET_NOTE, "").trim() || one, country, job);
  if (!address.addressLocality && CITY_STATES[country] && one !== null && whole) {
    address.addressLocality = CITY_STATES[country];
    delete address.addressRegion;
  }
  return address;
}

function postalAddressOf(raw: string, country: string, job: PostingRow): Record<string, unknown> {
  const address: Record<string, unknown> = { "@type": "PostalAddress", addressCountry: country };
  if (!raw) return address;
  // The employer's own name is never its town (SEO-003): read once, compared
  // inside isLocality.
  const employer = job.company ? postingEmployer(job) : "";
  const town = (seg: string) => isLocality(seg, country, employer);
  // A subdivision read through a work-mode word or a bracket ("Utah | Hybrid").
  const sub = (seg: string) => subdivisionOf(seg, country) ?? subdivisionOf(placeOfSegment(seg), country);

  const put = (region: string | null, locality: string | null, street: string | null, postal: string | null) => {
    if (region) address.addressRegion = region;
    if (locality) address.addressLocality = locality;
    if (street) address.streetAddress = street;
    if (postal) address.postalCode = postal;
    return address;
  };

  // "<PLACE> Remote": THE WORK-MODE WORD COMES OUT AND THE PLACE STAYS (SEO-003).
  // "Germany - Bayern Remote" names Bavaria, a region, and not a town in it;
  // which of the two a bare name is cannot be told outside the two countries
  // whose subdivisions are listed here, so it is given as the region, the less
  // specific claim. In the US and Canada a listed subdivision is the region
  // and anything else that reads as a town is the town.
  const remoteLabel = (seg: string): { region: string | null; locality: string | null } | null => {
    if (!WORK_MODE_WORD.test(seg)) return null;
    // "Location-Basel" is Basel (B07: Agilent's "Location-Ahmedabad" was a region).
    const words = placeOfSegment(seg).split(" ").map((w) => trimEdges(trimEdges(w).replace(/^locations?[-:]+/i, "")))
      .filter((w) => w && !PLACE_NOISE.has(w.toLowerCase()) && !countryCodeOfName(w) && w.toUpperCase() !== country);
    const rest = words.join(" ");
    if (!rest || countryCodeOfName(rest) || rest.length < 3 || rest.length > 40 || /\d/.test(rest) || NOT_IN_A_TOWN.test(rest) || /\bonly\b/i.test(rest)) return null;
    const code = subdivisionOf(rest, country);
    if (code) return { region: code, locality: null };
    if (country === "US" || country === "CA") return town(rest) ? { region: null, locality: rest } : null;
    // A REGION MUST NAME A PLACE (B07): "Peru;", "Israel-Caesarea", "Fully"
    // and "· Krakow ·" were addressRegion on live JobPostings.
    return regionProblem(rest) ? null : { region: rest, locality: null };
  };

  // A TOWN WRITTEN FIRST, before its region or its country (B07): "Mumbai-
  // Maharashtra-India", "Vancouver-British Columbia-Canada", "Fresno-CA-US",
  // and before its state alone: "Harrisburg-Pennsylvania". A first part that
  // opens a hyphenated town ("Saint-Denis") or a lower-case joining word
  // ("Aix-en-Provence", "Stratford-upon-Avon") is never read this way.
  const townFirst = (parts: string[], at: number): string | null => {
    const n = parts.length;
    const lastIsOwn = namesOwnCountry(parts[n - 1], country);
    const shapeOk = (lastIsOwn && (n === 3 || n === 4) && (at === -1 || (at > 0 && at < n - 1))) || (n === 2 && at === 1);
    if (!shapeOk || TOWN_PREFIX.test(parts[0])) return null;
    if (parts.slice(1).some((x) => !/^[\p{Lu}\d]/u.test(x))) return null;
    // "Neuquen Argentina-Neuquen-Argentina": the country written into the town too.
    const words = parts[0].split(/\s+/);
    const first = words.length > 1 && namesOwnCountry(words[words.length - 1], country) ? words.slice(0, -1).join(" ") : parts[0];
    return town(first) || countryNamedTown(first, country) ? first.trim() : null;
  };

  // A TOWN BEFORE ITS STATE OR ITS COUNTRY, WITH NO MARK BETWEEN (B07):
  // "Kansas City MO", "South Jordan UT", "USA VA Arlington", "Shanghai
  // China", "Harrogate United Kingdom". Beside a country only a single word
  // is read as its town: "Four Seasons Seychelles" is a hotel.
  const townBeside = (s: string): { region: string | null; locality: string | null } | null => {
    const st = /^(.+?)\s+([A-Z]{2})$/.exec(s);
    if (st && sub(st[2]) && (town(st[1]) || countryNamedTown(st[1], country))) return { region: sub(st[2]), locality: st[1].trim() };
    const us = /^(?:USA?|U\.S\.A?\.?|United States)\s+([A-Z]{2})\s+(.+)$/.exec(s);
    if (us && sub(us[1]) && (town(us[2]) || countryNamedTown(us[2], country))) return { region: sub(us[1]), locality: us[2].trim() };
    if (CITY_STATES[country]) return null;
    const words = placeOfSegment(s).split(/\s+/).map(trimEdges).filter(Boolean);
    for (let k = Math.min(4, words.length - 1); k >= 1; k--) {
      if (!namesOwnCountry(words.slice(-k).join(" "), country)) continue;
      const rest = words.slice(0, -k);
      // A state before the country is the region ("Indiana US (Remote)").
      const state = sub(rest.join(" "));
      if (state) return { region: state, locality: null };
      // A US town is written beside its state, never beside the country
      // alone: "IRIS United States of America" is a site code.
      if (country === "US") return null;
      if (rest.length === 1 && !NOT_A_TOWN_WORD.test(rest[0]) && !TOWN_PREFIX.test(rest[0]) && town(rest[0])) return { region: null, locality: rest[0] };
      return null;
    }
    return null;
  };

  // DASH FORM first, and only when the string has no comma at all.
  //
  // THE VENDOR WRITES IT IN BOTH ORDERS, which is why the subdivision is
  // searched for rather than assumed to sit in the middle: "USA - CO - Denver"
  // is country, state, town and "US - Boston - MA" is country, town, state.
  // Both are live Workday strings in the same bake. The leading segment is
  // never read as the town, because it is the country in every observed form.
  if (!raw.includes(",")) {
    const parts = raw.split(/\s*[-–]\s*/).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      let at = -1;
      for (let i = 0; i < parts.length; i++) if (sub(parts[i])) at = i;
      const region = at >= 0 ? sub(parts[at]) : null;
      let locality: string | null = null;
      // With no subdivision to anchor on, only the two-part form is read, and
      // only when the leading token is a place word rather than a work mode:
      // "Germany - Munich" names a town in Germany, "Remote - Poland" names a
      // country to work remotely from and no town at all.
      const readable = region !== null || (parts.length === 2 && !NOT_A_TOWN.test(parts[0]));
      if (readable) {
        for (let i = parts.length - 1; i >= 1; i--) {
          if (i === at) continue;
          // Beside one of the row's own states, a town may share a country's
          // name ("USA - New York - Malta", "PA - Lebanon"): B07.
          if (town(parts[i]) || (region !== null && countryNamedTown(parts[i], country))) { locality = parts[i]; break; }
        }
      }
      if (!locality) locality = townFirst(parts, at);
      if (region || locality) return put(region, locality, null, null);
      // The label is read off the SPACED dashes only, so a hyphenated region
      // stays whole ("Germany - Rheinland-Pfalz Remote" is Rheinland-Pfalz).
      const spaced = raw.split(/\s+[-–]\s+/).map((p) => p.trim()).filter(Boolean);
      for (const list of [spaced, parts]) {
        for (let i = list.length - 1; i >= 0; i--) {
          const r = remoteLabel(list[i]);
          if (r) return put(r.region, r.locality, null, null);
        }
      }
      return address;
    }
    // A lone subdivision is the region, never the town: "Utah | Hybrid" is UT.
    const sole = sub(raw);
    if (sole) return put(sole, null, null, null);
    // "Kansas City MO" is Kansas City in Missouri, not a town of that name (B07, SD-03).
    const beside = townBeside(raw);
    if (beside) return put(beside.region, beside.locality, null, null);
    if (town(raw)) return put(null, raw, null, null);
    const r = remoteLabel(raw);
    return r ? put(r.region, r.locality, null, null) : address;
  }

  // COMMA FORM. Work from the end: postal code, then subdivision, then the
  // town immediately before it; whatever is left in front is the street, and
  // only when it reads like one.
  const segs = raw.split(",").map((s) => s.trim()).filter(Boolean);
  let postal: string | null = null;
  let region: string | null = null;
  // The country written last comes off first, so a state and postal code
  // before it are read ("Adventureland, ..., Altoona, IA 50009, United States
  // of America" is Altoona, IA, not Adventureland): B07.
  // A territory that is also a subdivision ("Puerto Rico" on a US row) stays: it is the region.
  while (segs.length > 1 && namesOwnCountry(segs[segs.length - 1], country) && !sub(segs[segs.length - 1])) segs.pop();

  // "OH 44241-5266" and "NY 11234-5208" arrive as one segment.
  const last = segs[segs.length - 1] ?? "";
  const pair = /^([A-Za-z]{2}|[A-Za-z][A-Za-z ]+?)\s+(\d{5}(?:-\d{4})?|[A-Za-z]\d[A-Za-z]\s?\d[A-Za-z]\d)$/.exec(last);
  if (pair && subdivisionOf(pair[1], country)) {
    region = subdivisionOf(pair[1], country);
    postal = pair[2];
    segs.pop();
  } else if (US_ZIP.test(last) || CA_POSTAL.test(last)) {
    postal = last;
    segs.pop();
  }

  // What follows the subdivision: the town when the state is written first
  // ("SD, Watertown", "US, CA, Santa Clara").
  let after: string[] = [];
  if (!region) {
    // The subdivision is the LAST segment that names one, so a trailing
    // country name ("Remote, Arizona, United States of America") is skipped
    // over rather than mistaken for a town.
    for (let i = segs.length - 1; i >= 0; i--) {
      const code = sub(segs[i]);
      if (code) { region = code; after = segs.slice(i + 1); segs.length = i; break; }
    }
  }

  let locality: string | null = null;
  if (region) {
    const candidate = segs[segs.length - 1] ?? "";
    if (town(candidate) || countryNamedTown(candidate, country)) { locality = candidate.trim(); segs.pop(); }
    else {
      // A STORE OR A SITE WRITTEN BEFORE ITS TOWN (B07): "Store 1357-Citadel
      // Mall-ANN-Charleston, SC", "Carolina Premium Outlets - Smithfield, NC".
      const dashed = candidate.split(/\s*[-–]\s*/).map((x) => x.trim()).filter(Boolean);
      // Never the second half of a hyphenated town ("St-Jean, QC" is not Jean).
      const tail = dashed.length >= 2 && !TOWN_PREFIX.test(dashed[dashed.length - 2]) ? dashed[dashed.length - 1] : "";
      // THE STATE WRITTEN FIRST (B07): only the country or a continent before
      // it, and the town right after it (an address line may follow).
      const before = segs.every((x) => namesOwnCountry(x, country) || /^(?:north america|americas|latin america|europe|emea|apac|asia)$/i.test(placeOfSegment(x)));
      const rest = after.filter((x) => !namesOwnCountry(x, country) && !US_ZIP.test(x) && !CA_POSTAL.test(x));
      if (tail && (town(tail) || countryNamedTown(tail, country))) locality = tail;
      else if (before && rest.length >= 1 && (rest.length === 1 || STREETISH.test(rest.slice(1).join(", "))) && (town(rest[0]) || countryNamedTown(rest[0], country))) locality = rest[0].trim();
      segs.length = 0; // a street or a facility name, not a town: say nothing more
    }
  } else {
    // No subdivision (every country but US and CA, and US strings that name
    // none). A "<postal code> <town>" segment names the town outright, the
    // way European addresses write it ("46244 Bottrop-Kirchhellen": the
    // first segment there, "Movie Park Germany", is the park). Otherwise the
    // first segment is the town when it reads like one.
    if (!postal) {
      for (const seg of segs) {
        const m = POSTAL_THEN_TOWN.exec(seg);
        if (m && town(m[2])) return put(null, m[2].trim(), null, m[1]);
      }
    }
    // THE COUNTRY FIRST (B07): "India, Hyderabad", "Spain, Lugo", and with a
    // state code between: "Brazil, MA, São Luis".
    if (segs.length >= 2 && !CITY_STATES[country] && namesOwnCountry(segs[0], country)) {
      const rest = segs.slice(1);
      const t = rest[rest.length - 1];
      if ((rest.length === 1 || (rest.length === 2 && /^[A-Z]{2,3}$/.test(rest[0]))) && town(t)) return put(null, t.trim(), null, postal);
    }
    // A district, a road or a store before the town (STRUCTURED-7).
    if (segs.length >= 2 && notTheTownBefore(segs[0], segs[1]) && town(segs[1])) return put(null, segs[1].trim(), null, postal);
    const candidate = segs[0] ?? "";
    // "<Town> <ST>" with more after it ("Pittsburgh PA, 15222, FAP, 5th
    // Avenue Place"): the town and its state, as when it stands alone.
    const stated = segs.length > 1 && /^(.+?)\s+([A-Z]{2})$/.test(candidate) ? townBeside(candidate) : null;
    if (stated?.region && stated.locality) return put(stated.region, stated.locality, null, postal);
    const beside = segs.length === 1 ? townBeside(candidate) : null;
    if (beside) return put(beside.region, beside.locality, null, postal);
    if (town(candidate)) locality = candidate.trim();
    else {
      const r = remoteLabel(candidate);
      if (r) return put(r.region, r.locality, null, postal);
    }
    return put(null, locality, null, postal);
  }

  // THE STREET LINE (STRUCTURED-7): a leading "<town>, " that repeats the
  // locality is not part of it ("Fort Madison, Ave L, Fort Madison, IA" is
  // Ave L), nor is a venue before the street number ("Adventureland, 3200
  // Adventureland drive"), and it names a street (STREET_WORD).
  const lines = [...segs];
  while (lines.length > 1 && locality && lines[0].trim().toLowerCase() === locality.toLowerCase()) lines.shift();
  const numbered = lines.findIndex((x) => /^\d/.test(x.trim()));
  if (numbered > 0 && lines.slice(0, numbered).every((x) => !/\d/.test(x))) lines.splice(0, numbered);
  const street = lines.join(", ").trim();
  return put(region, locality, street && STREETISH.test(street) && STREET_WORD.test(street) ? street : null, postal);
}

/**
 * A TITLE THAT NAMES AN INTERNSHIP (SEO audit 2026-11-18, STRUCTURED-9), in
 * the employer's own word for it: intern or internship, tirocinio, Praktikum
 * or Praktikant, stagiaire, and "stage" only in a description written in a
 * language whose word for an internship it is and never before a number
 * (Levi's Italian "Sales Stylist - Stage" is one; Blue Origin's "New Glenn
 * Stage 2" is a rocket's). "Internal" and "International" are not. Measured
 * on the 492 served titles: five name one, and no other title does.
 */
const INTERNSHIP_TITLE = /\b(?:interns?|internships?|tirocini[oa]|tirocinante|praktikum|praktikant(?:in)?|stagiaire)\b/i;
const STAGE_LANGS = new Set(["fr", "it", "nl", "pt", "es"]);
export function postingInternshipTitle(title: string | null | undefined, description = ""): boolean {
  const t = postingText(title);
  if (INTERNSHIP_TITLE.test(t)) return true;
  return /\bstage\b(?!\s*\d)/i.test(t) && STAGE_LANGS.has(postingLanguage(description) ?? "");
}

/** schema.org's own enumeration. Anything outside it is ignored by Google, so it is never guessed. */
const LD_EMPLOYMENT_TYPE: Record<string, string> = {
  full_time: "FULL_TIME",
  "full-time": "FULL_TIME",
  fulltime: "FULL_TIME",
  part_time: "PART_TIME",
  "part-time": "PART_TIME",
  parttime: "PART_TIME",
  contract: "CONTRACTOR",
  contractor: "CONTRACTOR",
  temporary: "TEMPORARY",
  temp: "TEMPORARY",
  internship: "INTERN",
  intern: "INTERN",
  volunteer: "VOLUNTEER",
  // Workday's timeType and several vendors' own words, with a space (SEO-016).
  "full time": "FULL_TIME",
  "part time": "PART_TIME",
  "per diem": "PER_DIEM",
  per_diem: "PER_DIEM",
};

/** The schema type for a stated employment type, read case- and spacing-blind, or undefined. */
export const ldEmploymentType = (stated: string | null | undefined): string | undefined =>
  stated ? LD_EMPLOYMENT_TYPE[String(stated).toLowerCase().replace(/\s+/g, " ").trim()] : undefined;

/**
 * A TITLE THAT SAYS THE JOB IS A CONTRACT, OR TEMPORARY (SEO audit
 * 2026-11-18, STRUCTURED-B11). AMD's "Talent Acquisition Operations
 * Specialist (Contract)" was marked PART_TIME only, so Google for Jobs'
 * Contractor filter never found it. The employer's own title is read for:
 *   CONTRACTOR  "(Contract)", "(Contractor)", "(6 month contract)", "12 Month
 *               Contract", and "Contract" standing alone as a part of the
 *               title ("Engineer - Contract", "| Contract");
 *   TEMPORARY   "Temporary", "Seasonal", and "Temp" as a word (never "temp to
 *               perm" or "temp to hire", which are not settled as temporary).
 * The job area is not the job's terms: "Contracts Manager", "Sales Contracts",
 * "Contract Operations Specialist" and "Supplier/Contractor Qualification
 * Specialist" name the work, so a bare "contract" word inside a title never
 * counts. Built against the 1,507 titles the bake has served or retired
 * (src/test/fixtures/served-posting-titles-2026-11-21.json, labelled by
 * hand): it marks every labelled contract and temporary title and no other.
 */
const CONTRACT_TITLE: RegExp[] = [
  /\(\s*(?:\d+[\s-]*(?:months?|mos?|weeks?|years?)\s+)?contract(?:or)?\s*\)/i,
  /\b\d+[\s-]*(?:months?|mos?|weeks?|years?)\s+contract\b/i,
  /(?:^|[-–—|,:]\s*)contract(?:or)?\s*(?:$|[-–—|,)])/i,
];
const TEMPORARY_TITLE: RegExp[] = [
  /\bseasonal\b/i,
  /\btemporary\b/i,
  /\btemp\b(?![-\s]+to[-\s]+(?:perm|permanent|hire)\b)(?!\s+(?:agency|staffing)\b)/i,
];
export function postingTitleEmploymentTypes(title: string | null | undefined): string[] {
  const t = postingText(title);
  if (!t) return [];
  const out: string[] = [];
  if (CONTRACT_TITLE.some((re) => re.test(t))) out.push("CONTRACTOR");
  if (TEMPORARY_TITLE.some((re) => re.test(t))) out.push("TEMPORARY");
  return out;
}

/**
 * THE JOB TYPES A POSTING'S MARKUP STATES, IN ORDER: the employer's stated
 * type first (ldEmploymentType), then what its own title says (a contract, a
 * temporary or seasonal job: STRUCTURED-B11; an internship: STRUCTURED-9).
 * Empty when neither states one: a type is never guessed.
 */
export function postingEmploymentTypes(job: Pick<PostingRow, "employmentType" | "title">, description = ""): string[] {
  const out: string[] = [];
  const stated = ldEmploymentType(job.employmentType);
  if (stated) out.push(stated);
  for (const t of postingTitleEmploymentTypes(job.title)) if (!out.includes(t)) out.push(t);
  if (postingInternshipTitle(job.title, description) && !out.includes("INTERN")) out.push("INTERN");
  return out;
}

/** The board's label for each schema job type (PostingFacts' "Job type" labels, and the three it does not offer). */
export const EMPLOYMENT_TYPE_LABEL: Record<string, string> = {
  FULL_TIME: EMPLOYMENT_TYPE_FALLBACK.full_time,
  PART_TIME: EMPLOYMENT_TYPE_FALLBACK.part_time,
  CONTRACTOR: EMPLOYMENT_TYPE_FALLBACK.contract,
  TEMPORARY: EMPLOYMENT_TYPE_FALLBACK.temporary,
  INTERN: EMPLOYMENT_TYPE_FALLBACK.internship,
  VOLUNTEER: "Volunteer",
  PER_DIEM: "Per diem",
};

/**
 * THE JOB TYPE THE MARKUP STATES, PRINTED ON THE PAGE (SEO audit 2026-11-18,
 * STRUCTURED-B18). Eight of eight marked-up pages sampled carried an
 * employmentType that the served page printed nowhere (React printed it only
 * after a call), and Google's content policy asks that what the markup says
 * be visible. Read from the markup itself (`ld`, as postingJsonLd wrote it),
 * so the line and the markup can never disagree: "Job type: Part-time,
 * Contract, as the employer's own posting states it." Empty when the markup
 * states no type or there is no markup.
 */
export function postingEmploymentTypeLine(ld: Record<string, unknown> | null | undefined): string {
  const v = ld?.employmentType;
  const types = (Array.isArray(v) ? v : typeof v === "string" ? [v] : []).filter((x): x is string => typeof x === "string");
  const labels = types.map((t) => EMPLOYMENT_TYPE_LABEL[t]).filter(Boolean);
  return labels.length ? `Job type: ${labels.join(", ")}, as the employer's own posting states it.` : "";
}

/**
 * THE ROW WITH WHAT ITS EMPLOYER STATED WHEN ITS PAGE WAS BAKED (B06). The
 * bake read the posting at its employer and put the employer's own end date,
 * time type, fully remote field, original date and address into the row it
 * printed and marked up; the board's row has none of them. The posting page
 * applies the statements the bake wrote into its head (bakedHead's
 * employerStated) with the bake's own function, so hydrating puts back nothing
 * the bake corrected. A time type ldEmploymentType cannot name is left out.
 */
export function postingWithEmployerStatements(row: PostingRow, stated: unknown): PostingRow {
  return applyEmployerStatements(row, stated, { employmentTypeOf: ldEmploymentType });
}

/** The shortest description, in display paragraphs, a posting page is written for. */
export const POSTING_MIN_DESCRIPTION = 100;

/** True when the employer's description is long enough to carry a page (the bake's rule). */
export function postingDescribedEnough(description: string | null | undefined): boolean {
  return typeof description === "string" && jdParagraphs(description).join("\n").length >= POSTING_MIN_DESCRIPTION;
}

/**
 * THE NAME A POSTING'S PAGE PRINTS, AND WHETHER IT MAY PRINT ONE (SEO-006).
 *
 * The bake's name gate (scripts/prerender-names.mjs) run on the employer as
 * the app names it (postingEmployer's name: the override, then the stored
 * name): a trailing career-site label comes off ("Chubb External" is Chubb),
 * and a name that cannot be anyone's (logo or file-name text, a careers
 * subdomain, a bare generic word, a tenant code) comes back with a reason.
 * The bake asks this for every posting, and so does postingJsonLd.
 */
export function postingNameVerdict(job: Pick<PostingRow, "id" | "token" | "company">): BakeEmployerName {
  const token = job.token ?? postingPathParts(job.id)?.token ?? null;
  return bakeEmployerName(token, job.company, { boardName: employerName, isCodeShapedName });
}

/**
 * WHETHER THE BAKE WOULD WRITE JOB MARKUP FOR THIS ROW, AND UNDER WHICH NAME.
 *
 * The React posting page wrote postingJsonLd after hydration with none of the
 * bake's gates in front of it, so a page whose static file withheld the
 * markup (a refused name, owner decision D7) carried a JobPosting naming
 * that name once a crawler that renders had run the app (the trusted-pages
 * round, 2026-10-25). The bake applied three rules the app did not: rule 1
 * (postingRowEligible: no staffing agency, no USAJOBS row, no tenant code, a
 * place, a hirer the board names, still live), the description length, and
 * the name gate. They are applied here, and postingJsonLd applies them first,
 * so no caller can write markup for a row the bake would refuse. (Whether the
 * bake gave the ADDRESS a page at all, rather than a stub for a duplicate or a
 * page past the ceiling, is not a property of the row: the posting page reads
 * that from the head it was loaded with.)
 *
 * Returns the row as the markup names it (the employer's name repaired), or
 * null when the bake would write none. `ignoreNameGate` lets the bake ask
 * whether the name is the ONLY thing in the way (a carried page then keeps
 * its page with no markup, D7); it skips the name rules (the gate and the
 * tenant-code clause of rule 1) and is never used to emit markup.
 *
 * A POSTING ONLY THE EMPLOYER'S OWN PEOPLE MAY APPLY FOR (SEO check
 * 2026-11-15, F02) gets none, on any board: rule 1 refuses a board that is
 * internal, referral-only, employees-only or by invitation, and here the
 * posting's own title and description are read for words that say so ("This
 * posting is exclusively for internal employees"). Nor does A PAID-SURVEY
 * PANEL AD (F03): rule 1 holds the feed the check found, and its words ("Earn
 * money at Home by Participating in Surveys") are read here on any board.
 * None of these questions has an ignore switch, so the bake's D7 asks (a
 * refused name, a country) answer null for such a row too, and its carried
 * page becomes a noindex stub.
 */
export function postingMarkupGate(
  job: PostingRow,
  description: string | null | undefined,
  opts: { now?: Date; ignoreNameGate?: boolean } = {},
): PostingRow | null {
  const now = opts.now ?? new Date();
  const rule = {
    postingPagePath,
    postingPathParts,
    postingEmployer,
    isCodeShapedName: opts.ignoreNameGate ? () => false : isCodeShapedName,
    isPostingLive: (j: PostingRow) => isPostingLive(j, now),
  };
  if (!postingRowEligible(job, rule)) return null;
  if (!postingDescribedEnough(description)) return null;
  const ownText = `${job.title ?? ""}\n${jdText(String(description))}`;
  if (internalOnlyTextReason(ownText) || paidSurveyAdReason(ownText)) return null;
  // A spontaneous or open application, or a talent pool, solicits resumes
  // for no open position (STRUCTURED-5): no markup, on any board.
  if (openApplicationTitle(job.title)) return null;
  const named = postingNameVerdict(job);
  if (named.reason && !opts.ignoreNameGate) return null;
  return named.repaired ? { ...job, company: named.name } : job;
}

/**
 * EVERY REQUIRED PROPERTY, OR NOTHING AT ALL.
 *
 * Google's reference lists the job title, the description, the posted date and
 * the hiring organisation as required; the location as required unless
 * applicant location requirements are given, and the location's own country as
 * mandatory within it; and the expiry date as required for a posting that has
 * one — every posting here has one, because the board's window closes on it.
 * A posting missing any of them produces no markup: invalid
 * structured data is worse than none, and inventing a place or a date to
 * satisfy the schema is off the table.
 *
 * It also refuses outright for a posting that is not live. Google's own
 * wording is that expired postings are not allowed and one of the sanctioned
 * ways to remove one is to take its structured data off the page; this is that.
 *
 * Nothing optional is guessed, and PAY IS NEVER IN THE MARKUP (owner decision,
 * growth decision 1, SEO-016): Google's reference says only the employer may
 * provide baseSalary, and the board's figure is our reading of the employer's
 * text, annualised. The employer's own words stay on the visible page.
 *
 * THE OWNER'S STOP SWITCH IS READ HERE, AND ONLY HERE (B01). While
 * JOB_POSTING_MARKUP is false this answers null for every row, so the bake,
 * the React posting page and the board's detail pane all stop writing job
 * markup at once. postingJsonLdShape answers what the markup WOULD be, for the
 * bake's own decision whether a row keeps a live page: the switch takes the
 * markup off a page, never the page.
 */
export function postingJsonLd(
  row: PostingRow,
  description: string | null | undefined,
  opts: { site: string; now?: Date; ignoreCountryMismatch?: boolean; ignoreNameGate?: boolean } = { site: "" },
): Record<string, unknown> | null {
  if (!JOB_POSTING_MARKUP) return null;
  return postingJsonLdShape(row, description, opts);
}

/** The job markup a row would carry with the stop switch on: never written by itself (postingJsonLd is). */
export function postingJsonLdShape(
  row: PostingRow,
  description: string | null | undefined,
  // `ignoreCountryMismatch` lets the bake ask whether the country is the ONLY
  // thing in the way (a carried page then keeps its page with no markup, D7);
  // `ignoreNameGate` asks the same of the name (postingMarkupGate). Neither is
  // ever used to emit markup.
  opts: { site: string; now?: Date; ignoreCountryMismatch?: boolean; ignoreNameGate?: boolean } = { site: "" },
): Record<string, unknown> | null {
  const now = opts.now ?? new Date();
  // THE BAKE'S PER-ROW RULES COME FIRST, FOR EVERY CALLER: the bake, the React
  // posting page and the board's detail pane all write what this returns, so a
  // row the bake would give no markup gets none anywhere, and a repaired name
  // is the one every caller's markup names.
  const job = postingMarkupGate(row, description, { now, ignoreNameGate: opts.ignoreNameGate });
  if (!job) return null;
  const path = postingPagePath(job.id);
  const desc = typeof description === "string" ? jdTextOnce(description).trim() : "";
  // TELECOMMUTE ONLY ON THE HIRING SYSTEM'S OWN REMOTE FIELD (SEO-003's rule).
  // A place-free remote label ("Remote - US", "China - Remote") is marked up
  // as its country: the round's bake shipped TELECOMMUTE on a medical
  // representative whose description asks for twelve hospital visits a day,
  // and a label cannot tell that job from a home-based one. The board carries
  // no vendor flag yet (the wave-4 hand-off), so until it does no page says
  // TELECOMMUTE.
  const remoteBasis = postingRemoteBasis(job);
  const telecommute = remoteBasis === "vendor";
  if (!path) return null;
  if (!isPostingLive(job, now)) return null;
  if (!job.title || !job.company || !job.postedAt) return null;
  if (desc.length < 100) return null;
  // A place needs a country or it is not a place Google accepts; a fully
  // remote posting may state its applicant country instead.
  if (!job.country) return null;
  if (!remoteBasis && !job.location) return null;
  // A row whose location ends in another country's name has a country we
  // cannot stand behind (SEO-035): no markup, and the bake gives the URL no
  // live page.
  if (!opts.ignoreCountryMismatch && postingCountryMismatch(job)) return null;
  const validThrough = postingValidThrough(job, now);
  if (!validThrough) return null;
  const employer = postingEmployer(job);
  // No hirer named, no hiringOrganization: never the publisher of a site in its place.
  if (!employer) return null;

  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    // A title its employer typed in capitals is marked up in title case, as
    // the page prints it (postingTitleText, F12).
    // The job and nothing else: no store code, street, pay, employer's name
    // or requisition key (postingMarkupTitle, STRUCTURED-5).
    title: postingMarkupTitle(job),
    // THE WHOLE DESCRIPTION, BECAUSE THAT IS WHAT THE PROPERTY IS FOR. This was
    // cut at 4,000 characters, which fired on 300 of the 399 pages the bake
    // wrote — their visible text ran to a median 7,273 characters and a maximum
    // of 14,106, so three quarters of the pages carried markup that disagreed
    // with the page under it, cut mid-word. Google's reference asks for "a
    // complete representation of the job, including job responsibilities,
    // qualifications, skills, working hours, education requirements, and
    // experience requirements" — the requirements sit at the END of a job
    // description, so the cut was removing precisely the part it names. There
    // is no documented limit at 4,000 and the text is already bounded upstream:
    // the board stores at most STORED_DESC_CAP characters per posting.
    description: desc,
    datePosted: postingDatePosted(job.postedAt, now),
    // END OF THE DAY, NOT THE START OF IT. A date-only validThrough is read by
    // parsers as midnight at the BEGINNING of that day, so a posting served
    // through its last day shipped markup saying it had already expired while
    // the same file said it was live. The window closes when that day ends.
    validThrough: `${validThrough}T23:59:59+00:00`,
    hiringOrganization: { "@type": "Organization", name: employer },
    url: `${opts.site}${path}`,
    // The application happens on the employer's own system, not here.
    directApply: false,
    // The third segment of a board id is the employer's ATS requisition key,
    // carried through unchanged — their identifier for the job, which is what
    // this property asks for.
    identifier: {
      "@type": "PropertyValue",
      name: employer,
      value: postingPathParts(job.id)!.key,
    },
  };

  const address = postingPostalAddress(job);
  if (telecommute) {
    // A FULLY REMOTE POSTING IS DESCRIBED BY THE TELECOMMUTE PAIR, NOT BY A
    // PLACE. The physical jobLocation used to be emitted alongside them with
    // the literal word "Remote" in the locality slot ("Remote, Arizona, United
    // States of America" shipped on two of the five remote pages in this bake),
    // which is neither a place nor a telecommute signal, and contradicts the
    // two properties beside it. A remote posting keeps a place only when the
    // string genuinely decomposes to a town.
    ld.jobLocationType = "TELECOMMUTE";
    ld.applicantLocationRequirements = { "@type": "Country", name: job.country };
    if (address?.addressLocality) ld.jobLocation = { "@type": "Place", address };
  } else {
    if (!address) return null;
    // A place-free remote row names no place below its country, so its
    // address is the country and nothing narrower.
    if (remoteBasis === "place-free") {
      delete address.addressLocality;
      delete address.streetAddress;
      delete address.postalCode;
    }
    ld.jobLocation = { "@type": "Place", address };
  }

  // THE STATED TYPE, THEN WHAT THE EMPLOYER'S OWN TITLE SAYS: an internship
  // says INTERN (STRUCTURED-9: "Emerging Technology & AI Internship" was
  // FULL_TIME only), a contract CONTRACTOR and a seasonal or temporary job
  // TEMPORARY (STRUCTURED-B11), as an array beside the stated type.
  const empTypes = postingEmploymentTypes(job, desc);
  if (empTypes.length) ld.employmentType = empTypes.length === 1 ? empTypes[0] : empTypes;

  return ld;
}

/** SERP title budget: long ATS titles overflow and truncate mid-claim. */
const TITLE_BUDGET = 68;
/** Below this the job title stops being recognisable, so a shorter tail is used instead. */
const TITLE_MIN_ROOM = 24;
const TITLE_SEP = " — ";

/** `s` with no bracket left open: cut back to before the last "(" or "[" it never closes. */
function closeBrackets(s: string): string {
  const open: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(" || s[i] === "[") open.push(i);
    else if ((s[i] === ")" || s[i] === "]") && open.length) open.pop();
  }
  return open.length ? s.slice(0, open[0]).replace(/[\s,;:&/–—-]+$/, "") : s;
}

/** `s`, cut at a word boundary to `n` characters with an ellipsis if it had to be cut. */
function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  // A word the cut lands right after is kept whole, and no dash or comma is
  // left hanging before the ellipsis ("Registered Nurse -…").
  const head = s.slice(0, n - 1);
  const cut = (/\s/.test(s[n - 1] ?? "") ? head : head.replace(/\s+\S*$/, "")).replace(/[\s,;:&/–—-]+$/, "");
  // NO BRACKET LEFT OPEN (SEO audit 2026-12-22, S22-01): "Certified HHA
  // (Home… — BAYADA" read as a broken title. The cut backs off to before the
  // bracket it would leave open, where that still leaves a title.
  const closed = closeBrackets(cut);
  const kept = closed.length >= 8 ? closed : cut;
  return `${kept.length >= 8 ? kept : s.slice(0, n - 1)}…`;
}

/**
 * Where a title's parts meet: a spaced dash, bar or slash, a comma, colon or
 * semicolon, the start of a bracketed part, or the end of one. The cut keeps
 * the text before the break.
 */
const PART_BREAK = /\s+[-–—|/]\s+|[,;:]\s+|\s+(?=[([])|(?<=[)\]])\s+/g;
/** A cut at a part break keeps at least this share of the room, so it never trades most of a title for a clean edge. */
const PART_MIN_SHARE = 0.5;

/**
 * `s` cut to `n` characters at the last break between its parts, with no
 * ellipsis, since what it drops is a whole part ("Physical Therapy
 * Assistant, Medical Center, 40 Hour Days" is "Physical Therapy Assistant");
 * null when no break leaves a title of at least PART_MIN_SHARE of `n` and
 * twelve characters, with its brackets closed.
 */
function partCut(s: string, n: number): string | null {
  if (s.length <= n) return s;
  let best: string | null = null;
  for (const m of s.matchAll(PART_BREAK)) {
    const at = m.index ?? 0;
    if (at > n) break;
    const head = s.slice(0, at).replace(/[\s,;:&/–—-]+$/, "");
    if (head.length >= Math.max(12, Math.ceil(n * PART_MIN_SHARE)) && closeBrackets(head) === head) best = head;
  }
  return best;
}

/**
 * A KEY NO TITLE ENDS IN (B07, TITLE-08): a UUID ("cfd7da23-3740-411c-b862-
 * faf1ccabb418") or a run of twelve digits or more (SmartRecruiters'
 * "744000157670719"). Eight live titles ended in one on 2026-11-08; it tells a
 * searcher nothing and reads as a broken page.
 */
const UNREADABLE_KEY = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d{12,}/i;

/** The requisition key a title may carry, or "" when it is unreadable. */
function readableKey(job: PostingRow): string {
  const key = postingPathParts(job.id)?.key ?? "";
  return key && !UNREADABLE_KEY.test(key) && key.length <= 24 ? key : "";
}

/** The last resort when even the place and the date repeat: a short reference cut from the key ("#cfd7da23", "#670719"). */
function shortReference(job: PostingRow): string {
  const key = postingPathParts(job.id)?.key ?? "";
  if (!key) return "";
  const uuid = /[0-9a-f]{8}(?=-[0-9a-f]{4}-)/i.exec(key);
  if (uuid) return `#${uuid[0].toLowerCase()}`;
  const digits = /\d{12,}/.exec(key);
  if (digits) return `#${digits[0].slice(-6)}`;
  return `#${key.slice(-10)}`;
}

/** The town and its region as the markup reads them ("Long Beach, CA"), or "" when no town is read. */
function shortPlace(job: PostingRow): string {
  const a = postingPostalAddress(job);
  const town = typeof a?.addressLocality === "string" ? a.addressLocality : "";
  if (!town) return "";
  return typeof a?.addressRegion === "string" && a.addressRegion ? `${town}, ${a.addressRegion}` : town;
}

/** The day the employer states it posted the job ("2026-10-31"), or "". */
function statedDay(job: PostingRow): string {
  const m = /^\d{4}-\d{2}-\d{2}/.exec(String(job.postedAt ?? ""));
  // The day the page prints (postingPostedSentence): clamped to today, and none
  // for a system that moves its date, whose day is no posting day (D2-01).
  if (!m || isRedatingSource(listingSource(job))) return "";
  return postingDatePosted(m[0]);
}

/** `title` cut to the room `tail` leaves, or null when that leaves the job title under TITLE_MIN_ROOM. */
function titleWith(title: string, tail: string): string | null {
  if (!tail) return null;
  if (title.length + TITLE_SEP.length + tail.length <= TITLE_BUDGET) return `${title}${TITLE_SEP}${tail}`;
  const room = TITLE_BUDGET - tail.length - TITLE_SEP.length;
  return room >= TITLE_MIN_ROOM ? `${clip(title, room)}${TITLE_SEP}${tail}` : null;
}

/**
 * THE PAGE <title>: THE JOB, ITS EMPLOYER, AND WHERE IT FITS THE PLACE.
 *
 * THE EMPLOYER STAYS (B07, TITLE-08). The title used to drop the employer
 * before the place whenever the two did not fit beside a whole job title, so
 * 130 of 463 live posting titles on 2026-11-08 named no employer, the one
 * thing a searcher scanning a results page reads first, and the thing the
 * page's own JobPosting names as hiringOrganization. Now:
 *
 * 1. WHILE THE WHOLE JOB TITLE FITS, the tail is the employer and the place,
 *    else the employer alone. The place alone is the tail only when there is
 *    no employer to print, or one too long to fit even beside a cut title.
 * 2. ONCE THE TITLE HAS TO BE CUT, the employer still rides, with the town
 *    beside it where that fits ("Target, Long Beach, CA"): the job title is
 *    cut, never below TITLE_MIN_ROOM characters, to keep it. With no employer
 *    to print, the town, and then a readable requisition key, take its place.
 *
 * DISTINCTNESS. Two pages of one employer whose titles differ only past the
 * cut and whose towns match (two Ferring operator roles at one Parsippany
 * address) render one title here. postingPageTitleAvoiding, which the bake
 * runs with every title it has written, separates them by the employer's
 * stated date and only then by a reference cut from the key; a title never
 * ends in a UUID or a twelve-digit key (UNREADABLE_KEY).
 */
export function postingPageTitle(job: PostingRow): string {
  // One line: "Quality  (QA) Technician" shipped its employer's double space
  // into two identical sitemap titles (OBS-1).
  const title = postingTitleText(job.title);
  const company = job.company ? postingEmployer(job) : "";
  const place = postingText(job.location);
  const companyFits = !!company && TITLE_MIN_ROOM + TITLE_SEP.length + company.length <= TITLE_BUDGET;
  for (const tail of [place && company ? `${company}, ${place}` : "", company, companyFits ? "" : place]) {
    if (!tail) continue;
    if (title.length + TITLE_SEP.length + tail.length <= TITLE_BUDGET) return `${title}${TITLE_SEP}${tail}`;
  }
  const town = shortPlace(job);
  const key = readableKey(job);
  const tails = companyFits
    ? [town ? `${company}, ${town}` : "", company]
    : [town, key, shortReference(job)];
  // A WHOLE PART BEFORE A CUT WORD (SEO audit 2026-12-22, S22-01; 2026-12-08,
  // S08-10). 11 of 60 live posting titles on 2026-12-22 were cut mid-phrase
  // ("Physical Therapy Assistant… — UMass Memorial Health, Worcester",
  // "Electronics/ Principal… — Northrop Grumman, San Diego, CA"), often to
  // keep a town. A tail beside which the title ends at the break between two
  // of its parts is taken first, the town's before the employer's alone; only
  // when no tail allows that is the title cut at a word, as before.
  for (const tail of tails) {
    if (!tail) continue;
    const room = TITLE_BUDGET - tail.length - TITLE_SEP.length;
    if (room < TITLE_MIN_ROOM) continue;
    const cut = partCut(title, room);
    if (cut) return `${cut}${TITLE_SEP}${tail}`;
  }
  for (const tail of tails) {
    const t = titleWith(title, tail);
    if (t) return t;
  }
  // Nothing fits beside a readable title: the job title alone, cut to the budget.
  return clip(title, TITLE_BUDGET);
}

/**
 * THE TITLE, DIFFERENT FROM EVERY TITLE THE BAKE HAS ALREADY GIVEN A POSTING.
 *
 * Two postings can render one title from postingPageTitle: the same job at
 * one employer in one town whose titles differ only past the cut, or a cut
 * title at an employer with no town to read. The bake passes the titles it
 * has already written, and a taken title is made unique by what the employer
 * states first: the town, then the day it says it posted the job, then a
 * readable requisition key, and only then a short reference cut from the key
 * ("#cfd7da23"), never the whole UUID or a twelve-digit id (B07, TITLE-08).
 * The employer stays in front of each wherever it fits.
 */
export function postingPageTitleAvoiding(job: PostingRow, taken: ReadonlySet<string>): string {
  const first = postingPageTitle(job);
  if (!taken.has(first)) return first;
  const title = postingTitleText(job.title);
  const company = job.company ? postingEmployer(job) : "";
  const town = shortPlace(job);
  const day = statedDay(job);
  const key = readableKey(job);
  const ref = shortReference(job);
  const marks = [town, day ? `posted ${day}` : "", town && day ? `${town}, posted ${day}` : "", key, ref, town && ref ? `${town} ${ref}` : "", day && ref ? `posted ${day} ${ref}` : ""].filter(Boolean);
  const tails = [...(company ? marks.map((m) => (m.startsWith("#") || m === key ? `${company} ${m}` : `${company}, ${m}`)) : []), ...marks];
  for (const tail of tails) {
    const t = titleWith(title, tail);
    if (t && !taken.has(t)) return t;
  }
  // Past every readable mark: over the budget by a few characters, unique.
  for (const mark of [ref, key, day].filter(Boolean)) {
    const t = `${first} (${mark})`;
    if (!taken.has(t)) return t;
  }
  return `${first} (${postingPathParts(job.id)?.key ?? ""})`;
}

/** A search result's snippet is cut at about this length. */
const DESCRIPTION_BUDGET = 160;
/** A location longer than this is an address, not a place, in a snippet. */
const PLACE_SNIPPET_MAX = 48;

/**
 * The length of the string AS SERVED. The bake puts this in an HTML attribute
 * through its own escaper, so an employer name carrying `&` or a `"` is longer
 * in the file than in memory — one page in the last bake shipped a 161-
 * character meta description while this function believed it had written 160.
 * The budget is measured on the bytes a crawler reads, not on the ones we hold.
 */
function servedLength(s: string): number {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").length;
}

/**
 * The meta description. It states only what the posting itself states — the
 * employer, the place, and the pay ONLY in the employer's own verbatim words.
 *
 * IT IS BUILT UP TO THE BUDGET, NOT WRITTEN AND THEN CUT. The bake clamps
 * anything over the budget at a word boundary and appends an ellipsis; written
 * as one long sentence, 189 of 397 posting pages shipped a snippet that trailed
 * off mid-clause, which is how a page's most-read line ends up saying half of
 * something. So the opening clause always fits and each later clause is added
 * only if the whole thing still does.
 */
export function postingPageDescription(job: PostingRow): string {
  const title = postingTitleText(job.title);
  const company = job.company ? postingEmployer(job) : "";
  // A WHOLE ADDRESS IS NOT A PLACE A SEARCHER READS (get-found round 4): round
  // 1's live sample carried "POL Katowice - Global Office Park, Building A2
  // Flrs 10 thru 13" into a snippet. Past PLACE_SNIPPET_MAX characters the
  // town and region the page's own address decomposes to stand in, or no
  // place at all when it decomposes to none; the page body still prints the
  // employer's whole location.
  const fullPlace = postingText(job.location);
  const place = fullPlace.length > PLACE_SNIPPET_MAX ? shortPlace(job) : fullPlace;
  // NO NAME, NO "at ,": a page whose employer name the bake will not print
  // (logo text kept under D7) says "the employer" instead.
  const at = company ? ` at ${company}` : "";
  let out = place ? `${title}${at}, ${place}.` : `${title}${at}.`;
  if (servedLength(out) > DESCRIPTION_BUDGET) out = `${title}${at}.`;
  if (servedLength(out) > DESCRIPTION_BUDGET) out = `${title}.`;
  // A TITLE LONGER THAN THE WHOLE BUDGET (12-31 bake: Target's seasonal
  // "Guest Advocate (Cashier), General Merchandise, Fulfillment, …" list) was
  // left for the bake's clamp, which ends it with "…". It ends at the last
  // whole item of its own list that fits, saying "and more", or else at the
  // last whole word, never mid-word and never with an ellipsis.
  if (servedLength(out) > DESCRIPTION_BUDGET) out = fitLongTitle(title);
  const add = (clause: string) => {
    if (servedLength(out + clause) <= DESCRIPTION_BUDGET) out += clause;
  };
  if (job.salary) add(` Pay as stated by the employer: ${String(job.salary).trim()}.`);
  // The day the page prints, in the page's own words ("Posted 2026-12-28, as
  // stated by the employer"): a searcher's first question is how fresh it is.
  const day = statedDay(job);
  if (day) add(` Posted ${day}, as stated by the employer.`);
  add(` Straight from ${company ? possessive(company) : "the employer's"} own job board.`);
  add(" Check your resume against it before you apply.");
  return out;
}

/** A title over the description budget, ended inside it at a list item or a word. */
function fitLongTitle(title: string): string {
  const more = ", and more.";
  const parts = title.split(", ");
  for (let n = parts.length - 1; n >= 1; n--) {
    const s = `${parts.slice(0, n).join(", ")}${more}`;
    if (servedLength(s) <= DESCRIPTION_BUDGET) return s;
  }
  const words = title.split(/\s+/);
  for (let n = words.length - 1; n >= 1; n--) {
    const s = `${words.slice(0, n).join(" ").replace(/[,:;(\s-]+$/, "")}.`;
    if (servedLength(s) <= DESCRIPTION_BUDGET) return s;
  }
  return `${title}.`;
}

/**
 * THE DESCRIPTION, DIFFERENT FROM EVERY ONE THE BAKE HAS ALREADY WRITTEN
 * (get-found round 4 review). Two postings of one job at one employer in one
 * town on one day (an Oracle sub-site pair, ~3%) render one description, and
 * two long addresses can shrink to one town. A taken description gets the
 * posting's short reference ("Ref #cfd7da23"), the mark its title takes,
 * built inside the budget; React, which writes one page, calls the plain form.
 */
export function postingPageDescriptionAvoiding(job: PostingRow, taken: ReadonlySet<string>): string {
  const first = postingPageDescription(job);
  if (!taken.has(first)) return first;
  const ref = shortReference(job) || readableKey(job);
  if (!ref) return first;
  const mark = ` Ref ${ref.startsWith("#") ? ref : `#${ref}`}.`;
  // Drop the closing clauses until the mark fits.
  let base = first;
  while (servedLength(base + mark) > DESCRIPTION_BUDGET) {
    const cut = base.replace(/ [^.]*\.$/, "");
    if (cut === base || cut.length < 20) break;
    base = cut;
  }
  return `${base}${mark}`;
}
