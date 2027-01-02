/**
 * CITABLE FIGURES (SEO + GEO round 55, 2027-01-01): every headline statistic
 * on the four index pages and their dated studies has a stable element id and
 * a visible link to itself, so an answer engine (or a person) can cite ONE
 * number -- https://resumebooster.work/ghost-job-index#median-age -- instead
 * of the whole page.
 *
 * The rules this module holds:
 *   - An id comes from the statistic's KEY (this file), never its printed
 *     label, so it is the same in all nine languages and survives a reworded
 *     caption. A live index figure's id never changes ("#median-age" is always
 *     the current median); a study figure's id is its edition's anchor plus
 *     the key ("study-2026-12-dated"), because an edition's number is fixed.
 *   - The link's text IS the id ("#median-age"), so the id is in the visible
 *     text, not only in markup; the words "Link to this figure" are its
 *     accessible name and title, in the reader's language.
 *   - The baked page and the React page print the same ids and the same link
 *     markup: the bake's builder mirrors figureLinkHtml (it imports nothing)
 *     and the round-55 test holds the mirror to this function; the studies'
 *     shared builders call it directly; React draws <FigureLink>.
 *
 * Pure: no imports, no DOM.
 */

/** A figure key or id: lower-case words joined by single hyphens. */
export const FIGURE_ID_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/** The live headline figures each index page prints, by the statistic's key (= its id). */
export const INDEX_FIGURES = {
  "/ghost-job-index": ["open-roles", "employers", "listing-cap", "median-age", "recheck-lag", "recheck-accuracy", "closure-events"],
  "/entry-level-index": ["entry-roles", "entry-boards", "entry-remote", "entry-share"],
  "/hiring-trends": ["week-postings", "week-change", "week-remote-share", "week-closures"],
  "/pay-transparency": ["states-pay", "states-work-mode"],
} as const satisfies Record<string, readonly string[]>;

export type IndexPath = keyof typeof INDEX_FIGURES;
export type IndexFigureKey = (typeof INDEX_FIGURES)[IndexPath][number];

/** The headline figures of each dated study, by key; the id is `${edition anchor}-${key}`. */
export const STUDY_FIGURES = {
  "listing-age": ["dated", "own-date"],
  "entry-share": ["share", "audit"],
  "pay-transparency": ["states-pay", "states-work-mode"],
  "pay-laws": ["in-force"],
  "pay-by-place": ["finding"],
} as const satisfies Record<string, readonly string[]>;

export type StudyFigureKind = keyof typeof STUDY_FIGURES;

/** A figure's id from its key; throws on anything that is not a key, so a label can never become an id. */
export function figureId(key: string): string {
  if (!FIGURE_ID_RE.test(key)) throw new Error(`citable-figures: "${key}" is not a figure key`);
  return key;
}

/** A study figure's id: the edition's own anchor ("study-2026-12", "laws-2026-12") plus the key. */
export function studyFigureId<K extends StudyFigureKind>(anchor: string, _kind: K, key: (typeof STUDY_FIGURES)[K][number]): string {
  return figureId(`${anchor}-${key}`);
}

/** "Link to this figure" in the nine languages the site ships (the label only; the id is never translated). */
export const FIGURE_LINK_LABEL: Readonly<Record<string, string>> = Object.freeze({
  en: "Link to this figure",
  "en-GB": "Link to this figure",
  de: "Link zu dieser Zahl",
  es: "Enlace a esta cifra",
  fr: "Lien vers ce chiffre",
  hi: "इस आँकड़े का लिंक",
  nl: "Link naar dit cijfer",
  pt: "Link para este número",
  tl: "Link sa numerong ito",
});

/** The label in a reader's language ("de", "pt-BR", "en-US" …), English when the language is not one of the nine. */
export function figureLinkLabel(lang?: string | null): string {
  const l = String(lang ?? "");
  if (FIGURE_LINK_LABEL[l]) return FIGURE_LINK_LABEL[l];
  const base = l.split(/[-_]/)[0].toLowerCase();
  return FIGURE_LINK_LABEL[base] ?? FIGURE_LINK_LABEL.en;
}

/** The link's classes: small, muted, monospace, wraps anywhere so a long id never widens a 375 px tile. */
export const FIGURE_LINK_CLASS = "figure-link inline-block mt-1 font-mono text-[10px] leading-tight py-1.5 font-normal text-muted-foreground break-all hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The visible link to one figure, as HTML (the studies' builders and the bake print exactly this). */
export function figureLinkHtml(id: string, lang?: string | null): string {
  const i = figureId(id);
  const label = esc(figureLinkLabel(lang));
  return `<a href="#${i}" data-figure-link="${i}" class="${FIGURE_LINK_CLASS}" aria-label="${label}: #${i}" title="${label}">#${i}</a>`;
}

/** Every figure id a page's HTML carries (the element's id, as data-figure marks it), in order. */
export function figureIdsIn(html: string): string[] {
  return Array.from(html.matchAll(/<[a-z][^>]*\sdata-figure=""[^>]*>/gi), (m) => /\sid="([^"]+)"/.exec(m[0])?.[1] ?? "").filter(Boolean);
}
