// Which route chunk each baked page preloads (SEO-023). Pure: the caller
// lists dist/assets and reads the chunk files; nothing here touches disk.
//
// MEASURED 2026-10-18: every posting page preloaded Footer and the 370 KB
// Jobs chunk, which a posting page never runs, and not JobPosting, which it
// does; / and /pricing preloaded no route chunk at all. The router finds the
// route's chunk only after the entry has downloaded and parsed, so the hint is
// the difference between one round trip and three. Vite's own manifest
// (build.manifest) is not switched on in this build, and the bake runs after
// the bundle is hashed, so the chunks' static imports are read from the chunk
// files themselves: `from"./X.js"` and `import"./X.js"`, never a dynamic
// import("./X.js"), which loads only when the page asks for it.

/** The route chunk's name prefix a baked page runs, or null for a page whose chunk the bake does not name. */
export function routeChunkPrefix(path) {
  const p = String(path ?? "");
  if (p.startsWith("/jobs/posting/")) return "JobPosting";
  // The board-first homepage and the new pricing page (homepage switch-over,
  // step 10): their lazy chunks are named after their files.
  if (p === "/") return "HomePage";
  if (p === "/pricing") return "PricingPage";
  // The scanner's landings (App.tsx renders Index at each): every old address
  // of the scanner lands on /resume-checker now, so its chunk is preloaded
  // there as the old "/" preloaded it (review round 2026-10-26).
  if (p === "/resume-checker" || p === "/ats-resume-test" || p === "/resume-score" || p === "/es/revisar-curriculum") return "Index";
  // A "<field> jobs in <city>" page (get-found round 5) is its own page, not the board.
  if (/^\/jobs\/field\/[^/]+\/[^/]+/.test(p)) return "FieldCityJobs";
  // A demand hub on a city's place (get-found round 20) is its own page, not the hub.
  if (/^\/jobs\/(?:remote|entry-level|part-time|second-chance)\/[^/]+/.test(p)) return "CityHubJobs";
  // A town page under its metro (get-found round 19) is its own page, not the city page.
  if (/^\/jobs\/in\/[^/]+\/[^/]+/.test(p)) return "TownJobs";
  // A city page (get-found round 16) is its own page too.
  if (/^\/jobs\/in\/[^/]+/.test(p)) return "CityJobs";
  // A demand hub (get-found round 6) is its own page too.
  if (/^\/jobs\/(?:remote|entry-level|part-time|second-chance|no-degree)\/?$/.test(p)) return "DemandHubJobs";
  // A companies letter page (get-found round 14) is its own page, not /companies.
  if (/^\/companies\/[^/]+/.test(p)) return "CompaniesLetter";
  if (p === "/jobs" || p.startsWith("/jobs/field/") || p.startsWith("/jobs/company/")) return "Jobs";
  return null;
}

/**
 * ONE ROUTE-CHUNK HINT IN THE HEAD, ASKING AT LOW PRIORITY.
 *
 * What is left in a head: the pages whose hints are not deferred (below) and
 * the SPA fallback's Footer. The attribute is honoured only by the preload
 * scanner and only without bandwidth throttling (SEO audit 2026-11-18,
 * PERFORMANCE-1: lab/prio2.mjs saw the live /jobs hints at Low unthrottled and
 * at High with the download throttled, and the parser's own link path ignores
 * it), so it is no guarantee that a head hint waits for the stylesheet. The
 * 11-07 gain once credited to it (stylesheet 1,290 to 1,150 ms) most likely
 * came from dropping the font preload in the same commit. The attribute comes
 * after href, so a reader that matches the tag up to its href still reads it.
 */
export const modulepreloadTag = (file) => `<link rel="modulepreload" href="/assets/${file}" fetchpriority="low">`;

/**
 * THE PAGES WHOSE ROUTE CHUNKS START AFTER THE FIRST PAINT (SEO audit
 * 2026-11-18, PERFORMANCE-1): /jobs and a field page, the two the audit's lab
 * measured. Each paints from its own HTML and one render-blocking stylesheet,
 * and its twelve head hints shared the line with that stylesheet: in 4
 * interleaved phone rounds (verify-performance-raw/ab.jsonl, 24 loads of
 * /jobs and /jobs/field/engineering only) /jobs LCP was 2,402 ms as served and
 * 1,876 with the hints written after first paint, the field page 2,040 and
 * 1,598, and React's board came no later. The homepage's hints are already
 * added by a script that waits for the stylesheet (fallbackPreloadHtml).
 *
 * An employer page and a posting page keep their low-priority head hints, as
 * /pricing and the scanner's pages do: the lab never loaded one, and verify
 * section 99zz (scripts/verify-deploy.d/99zz-trusted-pages.sh) finds the app
 * chunk that carries the employer names only through a posting page's and an
 * employer page's head (a script src or a modulepreload href). With those
 * hints moved into the loader it read the entry alone, which carries no name,
 * and printed every page claim as INFO (lane A review, 2026-11-18). Moving
 * them waits until that section reads the loader too.
 */
export function defersRouteHints(path) {
  const p = String(path ?? "");
  return p === "/jobs" || p.startsWith("/jobs/field/");
}

/**
 * THE ROUTE HINTS, WRITTEN AFTER THE FIRST PAINT: one inline script at the end
 * of <body>. requestAnimationFrame does not run while the stylesheet blocks
 * rendering, so the chunks start after the first paint and still before the
 * entry asks for them (a hint, not a dependency: a stale name costs one
 * ignored request). The shape is the one the audit's lab measured (ov-defer),
 * the file names read from the build and never anything a quote could break.
 *
 * Each file is written as its full address, /assets/<name>: a reader of the
 * served /jobs page that looks for the Jobs chunk by that address
 * (scripts/verify-deploy.sh, "the served frontend knows the board budget
 * refusal") still finds it, where a bare name left it nothing to read.
 */
export function deferredPreloadHtml(files) {
  const ok = (files ?? []).filter((f) => /^[\w.-]+\.js$/.test(f)).map((f) => `/assets/${f}`);
  if (!ok.length) return "";
  const add = 'function(f){var l=document.createElement("link");l.rel="modulepreload";l.href=f;document.head.appendChild(l);}';
  return `<script data-route-preload="1">requestAnimationFrame(function(){setTimeout(function(){${JSON.stringify(ok)}.forEach(${add});},0);});</script>`;
}

/** The file names a deferred loader adds, in its order, without their /assets/ (empty when the page has none). */
export function deferredPreloadFiles(html) {
  const body = (/<script data-route-preload="1">([\s\S]*?)<\/script>/.exec(String(html ?? "")) || [])[1] ?? "";
  const list = (/(\[[^\]]*\])\.forEach\(/.exec(body) || [])[1];
  if (!list) return [];
  try { const xs = JSON.parse(list); return Array.isArray(xs) ? xs.filter((x) => typeof x === "string").map((x) => x.replace(/^\/assets\//, "")) : []; } catch { return []; }
}

/**
 * THE PAGES THAT NEVER CALL SUPABASE KEEP ITS dns-prefetch AND LOSE ITS
 * preconnect (SEO audit 2026-11-18, PERFORMANCE-M2). index.html preconnects
 * every baked head to the project host; lab/supa-count.mjs counted 0 Supabase
 * requests in the 10 s after load on a guide, a translated CV page, a /roles
 * page, a CV-standards page and an industry page, so each phone visit paid a
 * DNS, TCP and TLS setup it never used. Every other page keeps it: home,
 * /jobs, a field, an employer, a posting and /pricing call the board, and a
 * page not measured keeps today's head.
 */
export function dropsSupabasePreconnect(path) {
  const p = String(path ?? "");
  if (p === "/guides" || p.startsWith("/guides/")) return true;
  if (p === "/industries" || p.startsWith("/industries/")) return true;
  if (p.startsWith("/roles/")) return true;
  if (p === "/cv-standards" || p.startsWith("/cv-standards/")) return true;
  // The translated pages: the Spanish industry pages and the localized CV
  // pages, two segments under a language. /es/revisar-curriculum (one
  // segment) is the Spanish scanner and keeps it.
  return /^\/(?:es|fr|de|pt|nl)\/[^/]+\/[^/]+$/.test(p);
}

/** The head with the Supabase host's preconnect taken out (its dns-prefetch stays). */
export function withoutSupabasePreconnect(html) {
  return String(html).replace(/[ \t]*<link rel="preconnect" href="https:\/\/[a-z0-9]+\.supabase\.co"[^>]*>[ \t]*\r?\n?/g, "");
}

/**
 * THE HEAD OF THE ROOT index.html, WHICH IS ALSO THE SPA FALLBACK.
 *
 * Lovable serves dist/index.html for every address the bake did not write:
 * /auth, /account, an unbaked posting, an unknown company token. Its static
 * head therefore names only what every page needs (Footer, `always`); the
 * homepage's own route chunks are added by a script that runs only on "/".
 * With the homepage's twelve chunks written into the static head (about
 * 103 KB gzip a page never runs), /auth measured LCP 3,192 ms on a phone
 * against 2,696 ms without them (the round's review, 2026-10-24).
 */
export function fallbackPreloadHtml(files, { always = [], scanner = null } = {}) {
  const head = always.map(modulepreloadTag).join("");
  const ok = (list) => (list ?? []).filter((f) => !always.includes(f) && /^[\w.-]+\.js$/.test(f));
  const rest = ok(files);
  // A scanner address of "/" (src/lib/scanner-address.ts scannerAddressScript)
  // is redirected to /resume-checker before the homepage loads: it preloads
  // the scanner's chunks, never the homepage's (review round 2026-10-26).
  const scannerFiles = scanner && scanner.predicate ? ok(scanner.files) : [];
  if (!rest.length && !scannerFiles.length) return head;
  const add = 'function(f){var l=document.createElement("link");l.rel="modulepreload";l.fetchPriority="low";l.href="/assets/"+f;document.head.appendChild(l);}';
  const pick = scanner && scanner.predicate ? `(${scanner.predicate}?${JSON.stringify(scannerFiles)}:${JSON.stringify(rest)})` : JSON.stringify(rest);
  return `${head}<script data-home-preload="1">if(location.pathname==="/"){${pick}.forEach(${add});}</script>`;
}

/**
 * THE APP'S OWN PAGES, WHICH THE BAKE NEVER WRITES (load-time round,
 * 2026-12-24). /account and /auth are served the root index.html, so their
 * route chunks were found only once the entry had downloaded and run: on
 * /account 143 files after the entry. This second script in the root file
 * names a page's whole static closure when the address is that page's, and
 * nothing anywhere else, so the homepage and every other fallback address
 * load what they loaded before. Low priority, as every other hint.
 * `routes` is [{ paths: ["/account"], files: [...] }]; empty writes nothing.
 */
export function spaRoutePreloadHtml(routes = []) {
  const table = {};
  for (const r of routes ?? []) {
    const files = (r?.files ?? []).filter((f) => /^[\w.-]+\.js$/.test(f));
    if (!files.length) continue;
    for (const p of r.paths ?? []) if (/^\/[\w/-]*$/.test(p)) table[p] = files;
  }
  if (!Object.keys(table).length) return "";
  const add = 'function(f){var l=document.createElement("link");l.rel="modulepreload";l.fetchPriority="low";l.href="/assets/"+f;document.head.appendChild(l);}';
  return `<script data-spa-preload="1">(${JSON.stringify(table)}[location.pathname.replace(/\\/+$/,"")]||[]).forEach(${add});</script>`;
}

/** The chunk files a chunk imports statically, by file name, in the order they appear. */
export function staticImportsOf(code) {
  const out = [];
  const seen = new Set();
  for (const m of String(code ?? "").matchAll(/(?:\bfrom\s*|\bimport\s*)"\.\/([\w.-]+\.js)"/g)) {
    if (!seen.has(m[1])) { seen.add(m[1]); out.push(m[1]); }
  }
  return out;
}

/**
 * HOW MANY FILES A ROUTE'S HINT LIST NAMES (first-visit round, 2026-12-19).
 *
 * Twelve, except on "/": the homepage renders nothing until every file its
 * chunk imports statically is in, so its whole static closure is its critical
 * path. Capped at twelve, the hints covered the homepage chunk and eleven of
 * its 45 files; the other 33 (the header and footer's own imports among them)
 * were found only after the entry had downloaded and run and the homepage
 * chunk had been parsed, one more round trip on a phone's first visit.
 *
 * EVERY BAKED ROUTE, NOT ONLY "/" (load-time round, 2026-12-24). The same is
 * true of every route chunk: React renders a lazy page only once every file
 * it imports statically has arrived, so the whole static closure is each
 * page's critical path. On /jobs the twelve named 13 of 101 files, and the
 * other 88 were asked for together only once the entry had run, measured live
 * at about 1.2 s into the visit and queued behind each other for 2.4 s. A
 * route chunk now names its whole closure, up to ROUTE_PRELOAD_CAP files
 * (with the icons in one chunk, /jobs's is under 70); a page without a route
 * chunk keeps twelve.
 */
export const ROUTE_PRELOAD_CAP = 96;
export function preloadCapFor(prefix) {
  return prefix ? ROUTE_PRELOAD_CAP : 12;
}

/** The entry chunk and every chunk it imports statically, transitively. */
export function entryClosureOf(entry, readChunk) {
  const seen = new Set();
  const queue = [entry];
  while (queue.length) {
    const f = queue.shift();
    if (seen.has(f)) continue;
    seen.add(f);
    let code = null;
    try { code = readChunk(f); } catch { code = null; }
    for (const dep of staticImportsOf(code)) if (!seen.has(dep)) queue.push(dep);
  }
  return seen;
}

/**
 * The files to preload for a route chunk: the chunk, then everything it
 * imports statically, transitively, leaving out the entry (the page's own
 * script tag already loads it) and anything in `skip`. Capped, because a hint
 * list longer than the page's own critical path costs more than it saves.
 */
export function preloadClosure(chunk, { readChunk, entry = null, skip = [], cap = 12 }) {
  if (!chunk) return [];
  const out = [];
  // The entry and what it imports statically: the page's script tag and the
  // build's own modulepreload links already ask for those.
  const seen = new Set([...(entry ? entryClosureOf(entry, readChunk) : []), ...skip]);
  const queue = [chunk];
  while (queue.length && out.length < cap) {
    const f = queue.shift();
    if (seen.has(f)) continue;
    seen.add(f);
    out.push(f);
    let code = null;
    try { code = readChunk(f); } catch { code = null; }
    for (const dep of staticImportsOf(code)) if (!seen.has(dep)) queue.push(dep);
  }
  return out;
}

/**
 * WHAT A HEAD'S FONTS ASK FOR, CHECKED AGAINST THE BUILD (B12, PERF-01).
 *
 * The build writes each face's hashed /assets/ address into index.html's
 * inline style, and every page the bake writes copies that head. A face that
 * names anything else (the old /fonts/ copies, which carry no cache header, or
 * a source path the build did not rewrite) or a file the build did not emit
 * would cost every page its font; a font preload competes with the one
 * render-blocking stylesheet. Pure: the caller hands it the head and the
 * names in dist/assets. Returns the problems, empty when there are none.
 */
export function fontHeadProblems(html, assetFiles = []) {
  const head = (/<head[^>]*>([\s\S]*?)<\/head>/i.exec(String(html ?? ""))?.[1] ?? "").replace(/<!--[\s\S]*?-->/g, "");
  const files = new Set(assetFiles);
  const problems = [];
  const css = [...head.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n");
  // A face whose every source is local() (the metric-matched Inter Fallback,
  // which the critical CSS carries into the head) fetches nothing: it can
  // neither block a paint nor compete with the stylesheet, so it names no file.
  const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)]
    .filter((m) => !/\bsrc\s*:\s*local\([^)]*\)(\s*,\s*local\([^)]*\))*\s*(;|$)/.test(m[1]))
    .map((m) => (/url\(\s*["']?([^"')]+)["']?\s*\)/.exec(m[1]) || [])[1] || "");
  if (!faces.length) problems.push("the head declares no @font-face");
  for (const src of faces) {
    const m = /^\/assets\/([\w.-]+\.woff2)$/.exec(src);
    if (!m) problems.push(`a face names ${src || "no file"}, not a hashed /assets/*.woff2`);
    else if (!files.has(m[1])) problems.push(`a face names /assets/${m[1]}, which the build did not emit`);
  }
  for (const tag of head.match(/<link\b[^>]*>/gi) || []) {
    if (/\brel=["']?preload\b/i.test(tag) && /\bas=["']?font\b/i.test(tag)) problems.push(`the head preloads a font (${(/href=["']?([^"'\s>]+)/.exec(tag) || [])[1] || "?"}), which competes with the stylesheet`);
  }
  return problems;
}
