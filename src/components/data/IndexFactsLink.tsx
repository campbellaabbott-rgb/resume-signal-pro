/**
 * THE INDEX PAGE LINKS ITS OWN FACTS FILE (SEO + GEO round 54).
 *
 * The build writes /data/<page>/facts.json beside each index page (Ghost Job
 * Index, Weekly Hiring Trends, Entry-Level Index): every figure section the
 * baked page prints, with its method, its measured time and its source,
 * copied from the page (scripts/machine-facts.mjs). The baked page links it
 * after its citation line and its Dataset names it as a free download, so a
 * person in the browser sees the same link here (no cloaking). The link is
 * the file's own address, which reads the same in every language.
 */
export const FACTS_PAGES = ["/ghost-job-index", "/hiring-trends", "/entry-level-index"] as const;
export type FactsPage = (typeof FACTS_PAGES)[number];

/** Where a page's facts file is served (scripts/machine-facts.mjs factsPathOf). */
export const factsPathOf = (page: FactsPage) => `/data${page}/facts.json`;

export function IndexFactsLink({ page, className = "" }: { page: FactsPage; className?: string }) {
  const href = factsPathOf(page);
  return (
    <p className={`text-xs text-muted-foreground ${className}`.trim()} data-facts-link="">
      JSON: <a href={href} className="underline">{href}</a>
    </p>
  );
}

export default IndexFactsLink;
