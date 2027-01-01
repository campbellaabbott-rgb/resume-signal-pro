/**
 * THE FOOTER'S "JOBS BY CITY" ROW, ONE LIST FOR THE APP AND THE BAKE
 * (get-found round 18).
 *
 * Which city pages clear their bar (src/data/city-pages.ts cityPageState) is
 * decided by the bake, from that bake's reads and the ledger it carries. The
 * app cannot know it, so the bake writes the list it linked into every page's
 * head (FOOTER_CITY_DATA_ID) and src/components/Footer.tsx renders exactly
 * that list: the footer a crawler reads without scripts and the one the app
 * renders over it name the same cities. A load with no baked list (a
 * development server, a bake whose cities are all uncounted) shows no row, so
 * the app never links a city page that is noindex.
 *
 * Only indexed cities, the most openings first, at most FOOTER_CITY_MAX: a
 * row on every page is a link from every page, and the other indexed cities
 * are one step further, on the demand hubs, the field pages and each city
 * page's own list. Pure: no imports, so the footer pulls no city data into
 * every page's bundle.
 */

/** The id of the head script that carries the row (outside #root, so it outlives the first render). */
export const FOOTER_CITY_DATA_ID = "rb-footer-cities";

/** The most cities the row links. */
export const FOOTER_CITY_MAX = 15;

export interface FooterCityLink {
  /** A city page path, /jobs/in/<slug>. */
  to: string;
  /** The place as the city page names it ("Chicago, IL"). */
  label: string;
}

const CITY_PATH = /^\/jobs\/in\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LABEL_MAX = 60;

const clean = (x: unknown): FooterCityLink | null => {
  if (!x || typeof x !== "object") return null;
  const { to, label } = x as Record<string, unknown>;
  if (typeof to !== "string" || !CITY_PATH.test(to)) return null;
  if (typeof label !== "string") return null;
  const l = label.trim();
  if (!l || l.length > LABEL_MAX || /[<>]/.test(l)) return null;
  return { to, label: l };
};

/**
 * The row, from the cities the bake found indexed: the most openings first
 * (a tie keeps the order given), each path once, at most FOOTER_CITY_MAX.
 */
export function footerCityLinks(indexed: ReadonlyArray<FooterCityLink & { total?: number }>): FooterCityLink[] {
  const seen = new Set<string>();
  return indexed
    .map((c, i) => ({ c, i, n: Number.isFinite(c.total) ? Number(c.total) : 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map(({ c }) => clean(c))
    .filter((c): c is FooterCityLink => {
      if (!c || seen.has(c.to)) return false;
      seen.add(c.to);
      return true;
    })
    .slice(0, FOOTER_CITY_MAX);
}

/** The head script the bake writes into every page ("" when the row is empty). */
export const footerCitiesScript = (links: readonly FooterCityLink[]) =>
  links.length
    ? `<script type="application/json" id="${FOOTER_CITY_DATA_ID}">${JSON.stringify(links.map(({ to, label }) => ({ to, label }))).replace(/</g, "\\u003c")}</script>`
    : "";

/** The row a page's head carries, or [] (no script, not JSON, nothing valid). */
export function parseFooterCities(text: string | null | undefined): FooterCityLink[] {
  if (!text) return [];
  let v: unknown;
  try { v = JSON.parse(text); } catch { return []; }
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: FooterCityLink[] = [];
  for (const x of v) {
    const c = clean(x);
    if (!c || seen.has(c.to)) continue;
    seen.add(c.to);
    out.push(c);
    if (out.length >= FOOTER_CITY_MAX) break;
  }
  return out;
}
