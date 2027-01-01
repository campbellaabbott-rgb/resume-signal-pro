/**
 * THE HEAD THE BAKE WROTE FOR THE ADDRESS THIS DOCUMENT WAS LOADED AT.
 *
 * Every prerendered file carries <meta name="x-prerendered">, its own title,
 * description, canonical and JSON-LD. React then rendered its own head over
 * it with different words (SEO-007: "Domino's jobs: 23,789 open roles from
 * their own hiring system" became "Domino's jobs: open roles from their own
 * hiring system"; the field pages and /jobs likewise) and a second JSON-LD
 * block of the same type beside the bake's (SEO-031), so a crawler that runs
 * scripts read a different head from one that does not.
 *
 * This reads that head ONCE, when the module is first evaluated — before any
 * route renders — and remembers which path it belongs to: the path of the
 * document load (the navigation entry), never a later SPA address, so the
 * first page's title is never kept on the next page (the SEO-007 review).
 *
 * The root index.html is also the SPA fallback for every address without a
 * file of its own. It carries the marker too, so it counts as a baked head
 * only on "/" itself: on any other path its script has already removed the
 * canonical, and an unowned canonical is what this requires.
 */
import { ownedByReact } from "@/lib/prerendered-head";
import { EMPLOYER_STATED_META, POSTING_CLOSED_META, employerStatedOf, postingClosedOf, type EmployerStated } from "../../../scripts/employer-statements.mjs";

export interface BakedHead {
  /** The decoded path the bake wrote this head for, without a trailing slash. */
  path: string;
  title: string | null;
  description: string | null;
  /** The @type of every JSON-LD block the bake put in the head. */
  ldTypes: string[];
  /**
   * Whether the bake wrote this head for an indexable page of its own: no
   * noindex, and a canonical naming this address. A stub ("no longer has a
   * page of its own") or a duplicate pointing at its twin is a baked head too,
   * but its title describes the stub, not the page React renders over it.
   */
  indexable: boolean;
  /**
   * The path of the canonical the bake wrote, spelled as the bake spelled it
   * (no decoding), or null when it wrote none: a duplicate's names its twin.
   */
  canonicalPath: string | null;
  /**
   * What the posting's employer stated, as the bake applied it to the row
   * (B06): its end date, time type, remote field, original date and address.
   * The posting page applies the same statements to the row the board returns
   * (scripts/employer-statements.mjs). Null on every other page.
   */
  employerStated: EmployerStated | null;
  /**
   * "employer" when the bake found the posting closed at the employer's own
   * system and wrote its "no longer listed" page (B01); null on every other
   * page. The board still serves its stored row, so the posting page shows
   * the posting gone when this says so.
   */
  postingClosed: "employer" | null;
}

const trim = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);
const decode = (p: string) => {
  try { return decodeURI(p); } catch { return p; }
};
/** A path or href as the comparison reads it: no query, no fragment, decoded, no trailing slash. */
export const normalisePath = (p: string) => trim(decode(p.split(/[?#]/)[0] || "/"));

function loadPath(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const nav = performance.getEntriesByType?.("navigation")?.[0] as PerformanceNavigationTiming | undefined;
    if (nav?.name) return new URL(nav.name).pathname;
  } catch { /* no navigation timing: fall back to the address now */ }
  return window.location.pathname;
}

/** The @type values of a JSON-LD script's text (an array of nodes or a @graph counts each). */
export function ldTypesOf(text: string | null): string[] {
  try {
    const parsed = JSON.parse(text || "");
    const nodes: unknown[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.["@graph"]) ? parsed["@graph"] : [parsed];
    return nodes.flatMap((n) => {
      const t = (n as { "@type"?: unknown } | null)?.["@type"];
      return typeof t === "string" ? [t] : Array.isArray(t) ? t.filter((x): x is string => typeof x === "string") : [];
    });
  } catch {
    return [];
  }
}

function readBakedHead(): BakedHead | null {
  if (typeof document === "undefined") return null;
  const marker = document.head.querySelector('meta[name="x-prerendered"]');
  if (!marker || ownedByReact(marker)) return null;
  const path = loadPath();
  if (!path) return null;
  const canonical = [...document.head.querySelectorAll('link[rel="canonical"]')].find((n) => !ownedByReact(n));
  if (normalisePath(path) !== "/" && !canonical) return null;
  const title = [...document.head.querySelectorAll("title")].find((n) => !ownedByReact(n));
  const description = [...document.head.querySelectorAll('meta[name="description"]')].find((n) => !ownedByReact(n));
  const ldTypes = [...document.head.querySelectorAll('script[type="application/ld+json"]')]
    .filter((n) => !ownedByReact(n))
    .flatMap((n) => ldTypesOf(n.textContent));
  const robots = [...document.head.querySelectorAll('meta[name="robots"]')].find((n) => !ownedByReact(n))?.getAttribute("content") ?? "";
  let employerStated: EmployerStated | null = null;
  try {
    employerStated = employerStatedOf(JSON.parse(document.head.querySelector(`meta[name="${EMPLOYER_STATED_META}"]`)?.getAttribute("content") ?? "null"));
  } catch { employerStated = null; }
  const postingClosed = postingClosedOf(document.head.querySelector(`meta[name="${POSTING_CLOSED_META}"]`)?.getAttribute("content") ?? null);
  let canonicalPath: string | null = null;
  let canonicalAsWritten: string | null = null;
  try {
    canonicalAsWritten = canonical ? new URL(canonical.getAttribute("href") ?? "", window.location.origin).pathname : null;
    canonicalPath = canonicalAsWritten ? normalisePath(canonicalAsWritten) : null;
  } catch { canonicalPath = null; canonicalAsWritten = null; }
  const own = normalisePath(path);
  return {
    path: own,
    title: title?.textContent ?? null,
    description: description?.getAttribute("content") ?? null,
    ldTypes,
    indexable: !/noindex/i.test(robots) && (own === "/" || canonicalPath === own),
    canonicalPath: canonicalAsWritten,
    employerStated,
    postingClosed,
  };
}

let captured: BakedHead | null | undefined;

/** The baked head of this document load, or null when the page was not prerendered. */
export function bakedHead(): BakedHead | null {
  if (captured === undefined) captured = readBakedHead();
  return captured;
}

/** The baked head, only when it was written for `path` (a route path or an href). */
export function bakedHeadFor(path: string): BakedHead | null {
  const b = bakedHead();
  return b && normalisePath(path) === b.path ? b : null;
}

/** Whether the bake wrote a page for this path in this document load. */
export const hasBakedPage = (path: string): boolean => bakedHeadFor(path) !== null;

/** Tests only: read the head again, now (after a test writes a baked head into jsdom at its address). */
export function resetBakedHeadForTests(): void {
  captured = undefined;
  bakedHead();
}

/**
 * THE BAKED TITLE AND SHARE TAGS GIVE WAY TO REACT'S, AS THE CANONICAL AND
 * THE DESCRIPTION DO (src/lib/prerendered-head.ts). React adopts an unowned
 * <title> in a production client render, but not in every build, and Helmet's
 * og:* and twitter:* tags are inserted beside the baked ones: a page could
 * carry two titles and two of each share tag. Once React owns one of a kind,
 * the unowned ones of that kind are removed; nothing of a kind React has not
 * written is touched.
 *
 * The robots directive is one of those kinds: an address with no baked file
 * is served the root index.html, whose template says "index, follow", and a
 * noindex page (an internal tool, an uncarried board) added its own beside
 * it, so the head carried two contradicting directives.
 */
export function supersedeBakedTitleAndShareTags(): void {
  if (typeof document === "undefined") return;
  const kinds: Array<[string, (n: Element) => string]> = [
    ["title", () => "title"],
    ['meta[name="robots"]', () => "robots"],
    ['meta[property^="og:"]', (n) => `og|${n.getAttribute("property")}`],
    ['meta[name^="twitter:"]', (n) => `tw|${n.getAttribute("name")}`],
  ];
  for (const [sel, keyOf] of kinds) {
    const nodes = [...document.head.querySelectorAll(sel)];
    const owned = new Set(nodes.filter(ownedByReact).map(keyOf));
    for (const n of nodes) if (!ownedByReact(n) && owned.has(keyOf(n))) n.remove();
  }
}

/**
 * THE BAKE'S LANGUAGE ALTERNATES GIVE WAY TOO (get-found round 35).
 *
 * A baked /industries/healthcare carries hreflang links to itself and to
 * /es/industrias/healthcare. Nothing removed them: once React printed its own
 * set, the head held each one twice, and after an in-app move to /jobs the
 * head still declared healthcare's Spanish twin as the board's alternate.
 *
 * The unowned (baked) ones are removed when React has written a set of its
 * own, or when the address is no longer the one the document was loaded at.
 * On the baked page itself, before React writes any, they stay whole.
 */
export function supersedeBakedAlternates(): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  const nodes = [...document.head.querySelectorAll('link[rel="alternate"][hreflang]')];
  if (!nodes.length) return;
  const reactWroteSome = nodes.some(ownedByReact);
  const baked = bakedHead();
  const moved = !baked || normalisePath(window.location.pathname) !== baked.path;
  if (!reactWroteSome && !moved) return;
  for (const n of nodes) if (!ownedByReact(n)) n.remove();
}

// Read at module evaluation, before a route renders and React adopts or
// supersedes the baked tags.
bakedHead();
