/**
 * AN ADDRESS WE HAVE NO PAGE FOR ANSWERS 404, AND NO ADDRESS BUT "/" IS AN
 * INDEXABLE COPY OF THE HOMEPAGE (get-found round 2, FALLBACK-1 / SOFT404-1 /
 * GF1-08). An OWNER STEP: this file does nothing until it is deployed as a
 * Cloudflare Worker on the route resumebooster.work/* (see README.md here).
 *
 * WHY A WORKER. The host (Lovable) serves dist/index.html for every path that
 * has no file of its own, and that file is ALSO the homepage, so nothing in
 * the build can tell the two apart: the root file must say `index, follow`
 * with a canonical to "/" for "/", and it is the same bytes at /remote-jobs.
 * The repo has no host config that can set a status (no _redirects, no
 * vercel/netlify file is read), and a 404.html is not safe to add blind: on a
 * Pages-style host it switches the SPA fallback off, and every real page with
 * no baked file (every unbaked posting, /auth, /account) would 404 to people.
 * The fallback's inline scripts already say noindex and drop the canonical,
 * but only to a reader that runs script; this says it in the served bytes.
 *
 * WHAT IT DOES, for a GET or HEAD whose answer is the fallback document (the
 * bake's fallback script is in it) at any path but "/" and "/index.html":
 *   - the head is what the fallback's scripts make it: robots `noindex,
 *     follow`, no canonical, no homepage-only JSON-LD, an empty #root;
 *   - the status is 404 when the router has no route for the path (React
 *     renders NotFound there), and 200 when it does (a real page the bake did
 *     not write: an unbaked posting or company, a signed-in page).
 * And for a GET or HEAD the origin answers 404 at a routed address whose
 * dotted last segment lacks its trailing slash (/jobs/company/careers.akima.com),
 * a 301 to the slash form, where the page is (dottedSlashTarget, round 51).
 * Everything else passes through untouched: "/" itself, every baked page,
 * assets, non-HTML, errors. A failure while reading or rewriting passes the
 * origin's answer through; a failure of the origin fetch itself propagates as
 * it would without the worker (Cloudflare then shows its error page).
 *
 * NO CLOAKING: the user agent is never read; a crawler and a person get the
 * same document and the same status. The rewrite is exactly what the
 * fallback's own first scripts do in a browser, so a person sees no change.
 *
 * ROUTES mirrors src/App.tsx; FIELD_SLUGS mirrors BOARD_CATEGORY_SLUGS. The
 * test src/test/unknown-addresses-are-never-a-homepage-copy.test.ts fails if
 * either drifts, so a new route cannot start answering 404.
 */

/** Every path pattern in src/App.tsx's router, "*" excluded. */
export const ROUTES = [
  "/", "/auth", "/account", "/agent", "/shortlist", "/success", "/product-success", "/payment-failed",
  "/terms", "/jobs", "/jobs/remote", "/jobs/entry-level", "/jobs/part-time", "/jobs/second-chance", "/jobs/no-degree",
  "/jobs/remote/:city", "/jobs/entry-level/:city", "/jobs/part-time/:city", "/jobs/second-chance/:city",
  "/jobs/field/:category", "/jobs/field/:category/:city", "/jobs/in/:city", "/jobs/in/:city/:town", "/jobs/company/:companyToken",
  "/jobs/posting/:source/:token/:key", "/jobs/posting/:id", "/explore", "/ghost-job-index",
  "/entry-level-index", "/hiring-trends", "/data-api", "/agents", "/agents/pass", "/oauth/consent",
  "/mcp", "/docs", "/docs/mcp", "/pay-transparency", "/privacy", "/pricing", "/methodology", "/about", "/v1",
  "/companies", "/companies/:letter", "/affiliates", "/market-pulse/confirm", "/fix-plan/confirm", "/email/unsubscribe",
  "/job-alerts", "/job-board-widget", "/embed/jobs", "/alerts/confirm", "/r/:code",
  "/dev/checkout-test", "/analytics", "/errors", "/admin/claims", "/admin/self-posts", "/admin/analytics",
  "/health-check", "/scan-metrics", "/trust", "/builder", "/changelog", "/freelance-boost",
  "/industries", "/industries/:slug", "/ats/:vendor", "/vs/:slug", "/es/industrias/:slug",
  "/roles/:slug", "/cv-standards", "/cv-standards/:country", "/es/normas-cv/:country",
  "/fr/normes-cv/:country", "/de/lebenslauf-standards/:country", "/pt/padroes-cv/:country",
  "/nl/cv-normen/:country", "/guides", "/guides/:slug", "/research/ats-score-benchmarks",
  "/resume-checker", "/ats-resume-test", "/resume-score", "/es/revisar-curriculum",
  "/post-a-job", "/employer", "/employer/post",
];

/** Routes with a splat child in App.tsx (`<Route path="/v1"><Route path="*" …/>`): every path below them renders a page. */
export const SPLAT_ROUTES = ["/v1"];

/**
 * The fields /jobs/field/:category draws as a field page. Any other value
 * renders the whole board under a made-up address, and every real field has
 * a baked page, so the fallback at /jobs/field/<anything else> is unknown.
 */
export const FIELD_SLUGS = [
  "engineering", "data_ai", "design", "product", "marketing", "sales", "customer", "finance",
  "legal", "people_hr", "operations", "healthcare", "science", "education", "hospitality_retail",
  "security", "admin",
];

/**
 * The "<field> jobs in <city>" pages /jobs/field/:category/:city draws
 * (get-found round 5): FIELD_CITY_FIELDS x FIELD_CITY_METROS slugs of
 * src/data/field-city-landers.ts, mirrored (the unknown-addresses test holds
 * them equal). FieldCityJobs draws the not-found page at any other pair.
 */
export const FIELD_CITY_FIELDS = ["healthcare", "engineering", "operations", "finance", "data_ai", "design"];
export const FIELD_CITY_METRO_SLUGS = [
  "new-york-ny", "los-angeles-ca", "chicago-il", "houston-tx", "phoenix-az", "dallas-tx",
  "atlanta-ga", "boston-ma", "seattle-wa", "austin-tx", "denver-co", "san-francisco-ca",
];

/**
 * The city pages /jobs/in/:city draws (get-found rounds 16-17, 58): CITY_PAGE_SLUGS of
 * src/data/city-pages.ts, mirrored (the unknown-addresses test holds them
 * equal). CityJobs draws the not-found page at any other city.
 */
export const CITY_PAGE_SLUGS = [
  "new-york-ny", "los-angeles-ca", "chicago-il", "houston-tx", "phoenix-az", "dallas-tx",
  "atlanta-ga", "boston-ma", "seattle-wa", "austin-tx", "denver-co", "san-francisco-ca",
  "nashville-tn", "charlotte-nc", "san-diego-ca", "miami-fl", "philadelphia-pa", "pittsburgh-pa",
  "san-jose-ca", "raleigh-nc", "minneapolis-mn", "detroit-mi",
  // get-found round 17
  "washington-dc", "las-vegas-nv", "san-antonio-tx", "columbus-oh", "indianapolis-in", "tampa-fl",
  "cincinnati-oh", "orlando-fl", "louisville-ky", "richmond-va", "fort-worth-tx", "jacksonville-fl",
  "portland-or", "tucson-az", "omaha-ne", "salt-lake-city-ut", "st-louis-mo", "memphis-tn",
  "oklahoma-city-ok", "santa-clara-ca", "kansas-city-mo", "albuquerque-nm", "milwaukee-wi", "plano-tx",
  "baltimore-md", "boise-id", "birmingham-al", "sacramento-ca", "irving-tx", "cleveland-oh",
  "irvine-ca", "sunnyvale-ca", "hartford-ct", "new-orleans-la", "durham-nc", "buffalo-ny",
];

/**
 * The town pages /jobs/in/:city/:town draws (get-found round 19, 12): TOWN_PAGE_SLUGS
 * of src/data/town-pages.ts ("<metro slug>/<town slug>"), mirrored (the round 19 test
 * holds them equal). TownJobs draws the not-found page at any other pair.
 */
export const TOWN_PAGE_SLUGS = [
  "washington-dc/arlington-va", "washington-dc/mclean-va", "phoenix-az/scottsdale-az", "boston-ma/cambridge-ma",
  "phoenix-az/tempe-az", "washington-dc/reston-va", "denver-co/aurora-co", "washington-dc/bethesda-md",
  "san-jose-ca/palo-alto-ca", "los-angeles-ca/long-beach-ca", "phoenix-az/chandler-az", "seattle-wa/bellevue-wa",
];

/**
 * The city x hub pages /jobs/<hub>/:city draws (get-found round 20, 26): CITY_HUB_PAGE_SLUGS
 * of src/data/city-hub-pages.ts ("<hub>/<city slug>"), mirrored (the round 20 test holds
 * them equal). CityHubJobs draws the not-found page at any other pair.
 */
export const CITY_HUB_PAGE_SLUGS = [
  "remote/chicago-il", "remote/new-york-ny", "remote/dallas-tx", "remote/atlanta-ga",
  "remote/austin-tx", "remote/san-francisco-ca", "remote/washington-dc", "remote/houston-tx",
  "remote/denver-co", "entry-level/chicago-il", "entry-level/new-york-ny", "entry-level/austin-tx",
  "entry-level/houston-tx", "entry-level/denver-co", "entry-level/dallas-tx", "entry-level/atlanta-ga",
  "entry-level/san-francisco-ca", "entry-level/washington-dc", "part-time/chicago-il", "part-time/austin-tx",
  "second-chance/new-york-ny", "second-chance/chicago-il", "second-chance/houston-tx", "second-chance/dallas-tx",
  "second-chance/austin-tx", "second-chance/atlanta-ga",
];

/**
 * The letters /companies/:letter draws (get-found round 14): COMPANY_LETTER_SLUGS
 * of src/lib/company/letters.ts, mirrored (the round 14 test holds them
 * equal). CompaniesLetter draws the not-found page at any other value; a real
 * letter too small for a page of its own has no baked file and answers 200
 * noindex, as an unbaked real route does.
 */
export const COMPANY_LETTER_SLUGS = [..."abcdefghijklmnopqrstuvwxyz", "0-9"];

/** Only the fallback document carries the bake's fallback script (composeHtml, isFallback). */
export const FALLBACK_MARKER = '<script>if(location.pathname!=="/"';

export const isFallbackDocument = (html) => typeof html === "string" && html.includes(FALLBACK_MARKER);

/** Split first, then decode each segment, as React Router does: a %2F stays inside its segment. */
const segmentsOf = (pathname) =>
  String(pathname || "/").split("/").filter(Boolean).map((s) => {
    try { return decodeURIComponent(s).toLowerCase(); } catch { return s.toLowerCase(); }
  });

/** Whether React Router (case-insensitive, trailing slash ignored, a param is one segment) has a route for the path. */
export const hasRoute = (pathname) => {
  const segs = segmentsOf(pathname);
  for (const route of ROUTES) {
    const parts = route.toLowerCase().split("/").filter(Boolean);
    if (parts.length !== segs.length) continue;
    if (parts.every((part, i) => part.startsWith(":") || part === segs[i])) {
      if (route === "/jobs/field/:category" && !FIELD_SLUGS.includes(segs[2])) continue;
      if (route === "/jobs/field/:category/:city" && !(FIELD_CITY_FIELDS.includes(segs[2]) && FIELD_CITY_METRO_SLUGS.includes(segs[3]))) continue;
      if (route === "/jobs/in/:city" && !CITY_PAGE_SLUGS.includes(segs[2])) continue;
      if (route === "/jobs/in/:city/:town" && !TOWN_PAGE_SLUGS.includes(`${segs[2]}/${segs[3]}`)) continue;
      if (/^\/jobs\/(?:remote|entry-level|part-time|second-chance)\/:city$/.test(route) && !CITY_HUB_PAGE_SLUGS.includes(`${segs[1]}/${segs[2]}`)) continue;
      if (route === "/companies/:letter" && !COMPANY_LETTER_SLUGS.includes(segs[1])) continue;
      return true;
    }
  }
  for (const base of SPLAT_ROUTES) {
    const parts = base.toLowerCase().split("/").filter(Boolean);
    if (segs.length > parts.length && parts.every((part, i) => part === segs[i])) return true;
  }
  return false;
};

/** The paths the fallback IS the right document for, as served. */
const isHomeAddress = (pathname) => pathname === "/" || pathname === "/index.html";

/**
 * What to answer for `pathname` given the origin's HTML: null = pass the
 * origin's answer through; otherwise the status and whether to rewrite.
 */
export const decide = (pathname, html) => {
  if (isHomeAddress(pathname) || !isFallbackDocument(html)) return null;
  return { status: hasRoute(pathname) ? 200 : 404, rewrite: true };
};

/**
 * The fallback as its own first scripts leave it at a path that is not "/":
 * one robots tag saying noindex, follow; no canonical; no homepage-only
 * JSON-LD; the homepage's baked body taken out of #root. Replacer functions
 * only, so nothing in the document is read as a replacement pattern.
 */
export const rewriteFallback = (html) => {
  let out = html;
  let robotsSeen = false;
  out = out.replace(/<meta name="robots"[^>]*>/g, () => {
    if (robotsSeen) return "";
    robotsSeen = true;
    return '<meta name="robots" content="noindex, follow" />';
  });
  if (!robotsSeen) out = out.replace("</head>", () => '<meta name="robots" content="noindex, follow" />\n</head>');
  out = out.replace(/<link rel="canonical"[^>]*>\n?/g, () => "");
  out = out.replace(/<script type="application\/ld\+json"[^>]*data-home-only="1"[^>]*>[\s\S]*?<\/script>\n?/g, () => "");
  const open = out.indexOf('<div id="root">');
  const close = out.indexOf(`</div>${FALLBACK_MARKER}`);
  if (open > -1 && close > open) out = `${out.slice(0, open)}<div id="root">${out.slice(close)}`;
  return out;
};

/**
 * A DOTTED ADDRESS MISSING ITS TRAILING SLASH (SEO + GEO round 51). A board
 * token that is a host name (/jobs/company/careers.akima.com) has its page at
 * the same address plus "/": the host reads the dotted last segment without
 * the slash as a file name and answers a 9-byte text/plain 404. The bake links
 * only the slash form (publicHref), but the slash-less forms were submitted
 * before that fix and Bingbot still asks for them (11-16 404s a day,
 * 2026-12-25..31). Returns the slash form for a path the router has a route
 * for, under /jobs/company/ or /jobs/posting/, whose last segment carries a
 * dot and that has no trailing slash, else null. The fetch handler answers
 * the origin's text/plain 404 there with a 301.
 */
export const dottedSlashTarget = (pathname) => {
  const p = String(pathname || "");
  if (p.endsWith("/")) return null;
  // Only the families whose tokens are host names: a dotted slug elsewhere
  // (/guides/x.md, /r/a.png, /v1/x.json) keeps its clean 404.
  if (!/^\/jobs\/(?:company|posting)\//i.test(p)) return null;
  const last = p.slice(p.lastIndexOf("/") + 1);
  if (!last.includes(".")) return null;
  return hasRoute(p) ? `${p}/` : null;
};

export default {
  async fetch(request) {
    // The origin's own failure is the origin's answer: this worker adds none.
    const origin = await fetch(request);
    try {
      if (request.method !== "GET" && request.method !== "HEAD") return origin;
      // Only the host's own bare 404 (text/plain, a few bytes): an HTML or
      // JSON 404 is some other answer and passes through.
      if (origin.status === 404 && /text\/plain/i.test(origin.headers.get("content-type") || "")) {
        const url = new URL(request.url);
        const target = dottedSlashTarget(url.pathname);
        if (!target) return origin;
        return new Response(null, { status: 301, headers: { location: `${url.origin}${target}${url.search}`, "x-rb-fallback": "dotted-slash" } });
      }
      if (origin.status !== 200) return origin;
      if (!/text\/html/i.test(origin.headers.get("content-type") || "")) return origin;
      const { pathname } = new URL(request.url);
      if (isHomeAddress(pathname)) return origin;
      // A HEAD has no body to read: ask the origin for the same path by GET.
      const html = request.method === "HEAD"
        ? await (await fetch(new Request(request.url, { method: "GET", headers: request.headers }))).text()
        : await origin.clone().text();
      const d = decide(pathname, html);
      if (!d) return origin;
      const headers = new Headers(origin.headers);
      headers.delete("content-length");
      headers.delete("content-encoding");
      headers.delete("etag");
      headers.set("x-rb-fallback", d.status === 404 ? "unknown-path" : "unbaked-route");
      return new Response(request.method === "HEAD" ? null : rewriteFallback(html), { status: d.status, headers });
    } catch {
      return origin;
    }
  },
};
