/**
 * THE LANGUAGE ALTERNATES ONE PAGE DECLARES (get-found round 35).
 *
 * A cluster is { language: path } for every page that says the same thing in
 * another language, the page itself included. Every member prints the SAME
 * set (reciprocity is what makes a search engine honour them), plus x-default
 * on the English page.
 *
 * A cluster of ONE language is not a cluster: the English /cv-standards pages
 * with no translated twin (38 in the 12-27 build; seen live 2026-12-31 on
 * /cv-standards/united-states) printed hreflang="en" and an x-default naming
 * themselves. That declares an
 * alternate set for a page that has none, so it prints nothing.
 *
 * Pure data, no React, relative imports: the bake can import it too.
 */
import { ES_INDUSTRIES } from "../../data/es-industries";
import { INDUSTRY_KEYWORDS } from "../../../supabase/functions/free-keyword-scan/industry-detection";

export const HREFLANG_SITE = "https://resumebooster.work";

export type HreflangCluster = Record<string, string>;

export interface HreflangLink {
  hreflang: string;
  href: string;
}

/**
 * The <link rel="alternate"> set a cluster member prints: none for a cluster
 * of fewer than two languages, else every language and x-default on English.
 */
export function hreflangLinks(cluster: HreflangCluster | null | undefined, site = HREFLANG_SITE): HreflangLink[] {
  if (!cluster) return [];
  const entries = Object.entries(cluster).filter(([lang, path]) => lang && lang !== "x-default" && typeof path === "string" && path.startsWith("/"));
  if (new Set(entries.map(([lang]) => lang)).size < 2) return [];
  const links = entries.map(([hreflang, path]) => ({ hreflang, href: `${site}${path}` }));
  // From the kept entries: an English path that was dropped never becomes x-default.
  const fallback = (entries.find(([lang]) => lang === "en") ?? entries[0])[1];
  links.push({ hreflang: "x-default", href: `${site}${fallback}` });
  return links;
}

/**
 * The cluster of an /industries page and its /es/industrias twin, or null when
 * the field has no Spanish page. The Spanish page exists only where the engine
 * has both the Spanish name and the field's keywords (the bake and React's
 * route skip the rest), so the English side links it only then.
 */
export function esIndustryCluster(slug: string | null | undefined): HreflangCluster | null {
  if (!slug || !ES_INDUSTRIES[slug] || !INDUSTRY_KEYWORDS[slug]) return null;
  return { en: `/industries/${slug}`, es: `/es/industrias/${slug}` };
}
