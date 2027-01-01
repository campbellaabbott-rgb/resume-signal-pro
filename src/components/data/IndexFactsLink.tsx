/**
 * THE INDEX PAGE LINKS ITS OWN FACTS FILE (SEO + GEO round 54).
 *
 * The build writes /data/<page>/facts.json beside each index page (Ghost Job
 * Index, Weekly Hiring Trends, Entry-Level Index): every figure section the
 * baked page prints, with its method, its measured time and its source,
 * copied from the page (scripts/machine-facts.mjs). The baked page links it
 * after its citation line and its Dataset names it as a free download, so a
 * person in the browser sees the same line here, in the same words (no
 * cloaking). It is drawn only once the file answers: a build that read no
 * figures writes none, and dev or a preview has none, so no dead link.
 */
import { useEffect, useState } from "react";

export const FACTS_PAGES = ["/ghost-job-index", "/hiring-trends", "/entry-level-index"] as const;
export type FactsPage = (typeof FACTS_PAGES)[number];

/** Where a page's facts file is served (scripts/machine-facts.mjs factsPathOf). */
export const factsPathOf = (page: FactsPage) => `/data${page}/facts.json`;

export function IndexFactsLink({ page, className = "" }: { page: FactsPage; className?: string }) {
  const href = factsPathOf(page);
  const [served, setServed] = useState(false);
  useEffect(() => {
    let live = true;
    try {
      fetch(href, { method: "HEAD" })
        .then((r) => { if (live && r.ok && /json/.test(r.headers.get("content-type") ?? "")) setServed(true); })
        .catch(() => {});
    } catch { /* no fetch here: no link */ }
    return () => { live = false; };
  }, [href]);
  if (!served) return null;
  return (
    <p className={`text-xs text-muted-foreground ${className}`.trim()} data-facts-link="">
      <strong>Machine-readable figures:</strong> <a href={href} className="underline">{href}</a> — each figure above with its method, the time it was measured and its source, as JSON.
    </p>
  );
}

export default IndexFactsLink;
