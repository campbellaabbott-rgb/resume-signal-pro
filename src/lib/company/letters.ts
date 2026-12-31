/**
 * THE COMPANIES INDEX, ONE PAGE PER LETTER (get-found round 14, 2026-12-31),
 * at /companies/<letter>. One module for both renderers: the bake
 * (scripts/prerender-seo.mjs, the /companies block) and the React page
 * (src/pages/CompaniesLetter.tsx) read the same letters, the same minimum and
 * the same sentences (the company shard's companyProfile.letterPage.* keys,
 * which the bake reads from the English shard), so a crawler and a person get
 * one page.
 *
 * WHY. /companies links every indexed company page, and a crawler is asked to
 * follow at most DIRECTORY_LINK_CEILING (1,200) links from it, so the bake
 * held the index to COMPANIES_DIRECTORY_MAX = 1,100 company pages. Owner
 * decision D7 allows up to 2,000. With a page per letter, each indexed
 * company page is one followed link from its letter page and the letter page
 * one from /companies: /companies lists every company inline only while that
 * fits (COMPANIES_INLINE_MAX), and past it lists each letter's page with its
 * largest employers.
 *
 * NO THIN LETTER PAGE. A letter with fewer than COMPANY_LETTER_PAGE_MIN
 * indexed company pages gets no page of its own: the bake writes none (the
 * address answers the not-indexed fallback, and React prints its rows marked
 * noindex), and /companies lists that letter's companies inline in every mode.
 */
import type { HeadT } from "@/lib/seo/board-heads";

/** The letters' addresses: a-z, and "0-9" for a name that starts with anything else. */
export const COMPANY_LETTER_SLUGS: readonly string[] = [..."abcdefghijklmnopqrstuvwxyz", "0-9"];
export const COMPANY_LETTER_OTHER = "0-9";
/** The fewest indexed company pages a letter needs for a page of its own. */
export const COMPANY_LETTER_PAGE_MIN = 10;
/** /companies lists every company inline while there are at most this many; past it, each letter's page and its largest. */
export const COMPANIES_INLINE_MAX = 1000;
/** Past COMPANIES_INLINE_MAX, the employers /companies still names under each letter that has a page: the most open roles. */
export const COMPANIES_LETTER_PREVIEW = 12;
/** The head script carrying a letter page's baked rows. */
export const COMPANIES_LETTER_DATA_ID = "rb-companies-letter";
/** Every letter's rows, for an SPA navigation (no baked file in hand) and the /companies letter list. */
export const COMPANIES_LETTERS_JSON = "/companies-letters.json";
/**
 * The letters alone (slug, count, has-a-page), no rows: what the /companies
 * letter nav needs, a few hundred bytes where the whole file is ~190 KB at
 * 2,000 company pages (round 14's L3; get-found round 15).
 */
export const COMPANIES_LETTERS_INDEX_JSON = "/companies-letters-index.json";

export const companyLetterPath = (slug: string) => `/companies/${slug}`;
export const isCompanyLetterSlug = (s: unknown): s is string => typeof s === "string" && COMPANY_LETTER_SLUGS.includes(s);

/**
 * The letter a name files under: its first character with accents folded
 * ("Électricité" under E, "Ørsted" under O), lower-cased; anything that is
 * not a Latin letter after folding files under "0-9".
 */
export function companyLetterOf(name: unknown): string {
  const first = String(name ?? "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^[Øø]/, "o").replace(/^[Ææ]/, "a").replace(/^ß/, "s").charAt(0).toLowerCase();
  return /^[a-z]$/.test(first) ? first : COMPANY_LETTER_OTHER;
}

/** "A", or "0–9 and others" for the catch-all. */
export const companyLetterLabel = (slug: string, t: HeadT) =>
  slug === COMPANY_LETTER_OTHER ? t("companyProfile.letterPage.otherLabel", "{{digits}} and others", { digits: "0–9" }) : slug.toUpperCase();

export type CompanyLetterKind = "agency" | "usajobs" | null;
export interface CompanyLetterRow {
  /** The company page (a /jobs/company/ path, written as the bake links it). */
  href: string;
  name: string;
  /** What the board is when it is not an employer's own; null for an employer. */
  kind?: CompanyLetterKind;
  /** The page's own servable figure, pooled when the page pools; null prints none. */
  open?: number | null;
}
export interface CompanyLetterEntry {
  slug: string;
  /** Indexed company pages filed under the letter. */
  n: number;
  /** Whether the letter has a page of its own (n >= COMPANY_LETTER_PAGE_MIN). */
  page: boolean;
}

/** The letters of `rows` (every indexed company page), A-Z then 0-9, each sorted by name. */
export function groupCompaniesByLetter<R extends { name: string }>(rows: readonly R[], min = COMPANY_LETTER_PAGE_MIN): { letters: CompanyLetterEntry[]; bySlug: Map<string, R[]> } {
  const bySlug = new Map<string, R[]>();
  for (const r of [...rows].sort((a, b) => a.name.localeCompare(b.name))) {
    const s = companyLetterOf(r.name);
    if (!bySlug.has(s)) bySlug.set(s, []);
    bySlug.get(s)!.push(r);
  }
  const letters = COMPANY_LETTER_SLUGS.filter((s) => bySlug.has(s)).map((s) => ({ slug: s, n: bySlug.get(s)!.length, page: bySlug.get(s)!.length >= min }));
  return { letters, bySlug: new Map(letters.map((l) => [l.slug, bySlug.get(l.slug)!])) };
}

/** Whether `count` takes the singular in `lang` (Intl's rule; English's when the language is unknown). */
function pluralOne(lang: string, count: number): boolean {
  try { return new Intl.PluralRules(lang).select(count) === "one"; } catch { return count === 1; }
}

/** What one letter page says: head, heading, intro and its labels. `n` and `day` arrive formatted. */
export function companyLetterCopy({ slug, n, day, t, lang = "en" }: { slug: string; n: string; day: string | null; t: HeadT; lang?: string }) {
  const letter = companyLetterLabel(slug, t);
  const v = { letter, n, day: day ?? "" };
  const other = slug === COMPANY_LETTER_OTHER;
  return {
    letter,
    title: t("companyProfile.letterPage.title", "Companies Starting With {{letter}}: {{n}} With Open Roles", v),
    description: other
      ? t("companyProfile.letterPage.descriptionOther", "The {{n}} companies whose name starts with a digit or another sign, each with a page of its own listing the open roles read from its own hiring system.", v)
      : t("companyProfile.letterPage.description", "The {{n}} companies whose name starts with {{letter}}, each with a page of its own listing the open roles read from its own hiring system.", v),
    h1: t("companyProfile.letterPage.h1", "Companies starting with {{letter}}", v),
    intro: day
      ? t("companyProfile.letterPage.intro", "{{n}} companies with a page of their own file under {{letter}}. Each page lists the roles its employer has open, read from the hiring system that published them; where a count is shown it was counted {{day}}.", v)
      : t("companyProfile.letterPage.introUndated", "{{n}} companies with a page of their own file under {{letter}}. Each page lists the roles its employer has open, read from the hiring system that published them.", v),
    crumbHome: t("companyProfile.letterPage.crumbHome", "Home"),
    crumbCompanies: t("companyProfile.letterPage.crumbCompanies", "Companies"),
    otherLetters: t("companyProfile.letterPage.otherLetters", "Other letters"),
    back: t("companyProfile.letterPage.back", "Every company with a page, on the companies index"),
    kindAgency: t("companyProfile.letterPage.kindAgency", "a staffing agency"),
    kindFederal: t("companyProfile.letterPage.kindFederal", "the federal listing site"),
    // One form per count (round 14's L4: "1 open roles"), chosen by the
    // language's own plural rule; an unknown count reads as the plural.
    // (es, fr, pt also carry a _many form, which i18next would pick for a
    // million; it reads as their plural, so the plural is printed for it.)
    openRoles: (figure: string, count?: number | null) =>
      typeof count === "number" && pluralOne(lang, count)
        ? t("companyProfile.letterPage.openRoles_one", "{{figure}} open role", { figure })
        : t("companyProfile.letterPage.openRoles_other", "{{figure}} open roles", { figure }),
    loading: t("companyProfile.letterPage.loading", "Reading the list…"),
    readFailed: t("companyProfile.letterPage.readFailed", "The list could not be read just now; every company with a page is on the companies index.", v),
    noPage: t("companyProfile.letterPage.noPage", "Too few companies file under {{letter}} for a page of their own; they are listed on the companies index.", v),
    seeAll: (figure: string) => t("companyProfile.letterPage.seeAll", "All {{figure}} companies under {{letter}}", { figure, letter }),
  };
}

/** The letter page's baked read: what the React page prints on a load of the baked file. */
export interface CompanyLetterBaked {
  slug: string;
  at: string | null;
  rows: CompanyLetterRow[];
  letters: CompanyLetterEntry[];
}

/** The head script; "<" escaped so no name can close it. */
export const companyLetterBakedScript = (b: CompanyLetterBaked) =>
  `<script type="application/json" id="${COMPANIES_LETTER_DATA_ID}">${JSON.stringify(b).replace(/</g, "\\u003c")}</script>`;

const cleanRows = (xs: unknown): CompanyLetterRow[] =>
  Array.isArray(xs)
    ? xs.flatMap((r) => {
      const o = r as Record<string, unknown>;
      if (!o || typeof o.href !== "string" || !o.href.startsWith("/jobs/company/") || typeof o.name !== "string" || !o.name) return [];
      const kind = o.kind === "agency" || o.kind === "usajobs" ? o.kind : null;
      return [{ href: o.href, name: o.name, kind, open: typeof o.open === "number" && Number.isFinite(o.open) ? o.open : null }];
    })
    : [];
const cleanLetters = (xs: unknown): CompanyLetterEntry[] =>
  Array.isArray(xs)
    ? xs.flatMap((l) => {
      const o = l as Record<string, unknown>;
      return o && isCompanyLetterSlug(o.slug) && typeof o.n === "number" ? [{ slug: o.slug, n: o.n, page: o.page === true }] : [];
    })
    : [];

/** The baked read in `text` when it was written for `slug`; else null. */
export function parseCompanyLetterBaked(text: string | null | undefined, slug: string): CompanyLetterBaked | null {
  if (!text) return null;
  let b: unknown;
  try { b = JSON.parse(text); } catch { return null; }
  const o = b as Record<string, unknown>;
  if (!o || typeof o !== "object" || o.slug !== slug) return null;
  return { slug, at: typeof o.at === "string" ? o.at : null, rows: cleanRows(o.rows), letters: cleanLetters(o.letters) };
}

/** The whole index as /companies-letters.json carries it. */
export interface CompanyLettersFile {
  at: string | null;
  letters: CompanyLetterEntry[];
  rows: Record<string, CompanyLetterRow[]>;
}
export function parseCompanyLettersFile(json: unknown): CompanyLettersFile | null {
  const o = json as Record<string, unknown>;
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const letters = cleanLetters(o.letters);
  if (!letters.length) return null;
  const rowsIn = (o.rows && typeof o.rows === "object" ? o.rows : {}) as Record<string, unknown>;
  const rows: Record<string, CompanyLetterRow[]> = {};
  for (const l of letters) rows[l.slug] = cleanRows(rowsIn[l.slug]);
  return { at: typeof o.at === "string" ? o.at : null, letters, rows };
}

/** The letter file, read once per page session; null when it is missing or does not parse. */
let lettersFile: Promise<CompanyLettersFile | null> | null = null;
export function loadCompanyLetters(fetcher: typeof fetch = fetch): Promise<CompanyLettersFile | null> {
  if (!lettersFile) {
    lettersFile = fetcher(COMPANIES_LETTERS_JSON)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => parseCompanyLettersFile(j))
      .catch(() => null)
      // A failed read is not kept: the next page that asks reads again (review M1).
      .then((f) => { if (!f) lettersFile = null; return f; });
  }
  return lettersFile;
}
/** The letters' index, its own small file; null when it is missing or does not parse. */
export interface CompanyLettersIndex { at: string | null; letters: CompanyLetterEntry[] }
export function parseCompanyLettersIndex(json: unknown): CompanyLettersIndex | null {
  const o = json as Record<string, unknown>;
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const letters = cleanLetters(o.letters);
  return letters.length ? { at: typeof o.at === "string" ? o.at : null, letters } : null;
}
let lettersIndex: Promise<CompanyLettersIndex | null> | null = null;
export function loadCompanyLettersIndex(fetcher: typeof fetch = fetch): Promise<CompanyLettersIndex | null> {
  if (!lettersIndex) {
    lettersIndex = fetcher(COMPANIES_LETTERS_INDEX_JSON)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => parseCompanyLettersIndex(j))
      .catch(() => null)
      .then((f) => { if (!f) lettersIndex = null; return f; });
  }
  return lettersIndex;
}
export const resetCompanyLettersForTests = () => { lettersFile = null; lettersIndex = null; };
