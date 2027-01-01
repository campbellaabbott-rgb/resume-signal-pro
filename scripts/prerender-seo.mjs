// Build-time prerender of the ~260 data-driven SEO routes into real HTML
// files under dist/. Runs automatically after `vite build` (see the
// prerender-seo plugin in vite.config.ts), always as `node <this file>` —
// no shebang, because the guard imports this module through vite's
// transform, which prepends an import and cannot parse a `#!` after it.
//
// Why: the SPA serves an empty <div id="root"> to every crawler. Google
// renders JS (slowly, via its render queue); Bing, DuckDuckGo, and most AI
// crawlers effectively don't. These files give every crawler full content
// plus correct per-route <head> tags (title/description/canonical/hreflang/
// JSON-LD) that react-helmet can only set client-side.
//
// How it stays safe:
// - Content is generated from the SAME data modules the React pages import,
//   so pages and prerender can't drift apart on facts.
// - Each file is the built index.html with head tags swapped and content
//   injected into #root — all script tags intact, so a real visitor still
//   gets the full SPA (React re-renders over the static content on load).
// - Any failure logs loudly but exits 0: a broken prerender must never block
//   a publish. Worst case is the pre-existing status quo (SPA-only).

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, realpathSync } from "node:fs";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  PRERENDER_LEDGER_PATH, POSTING_STUB_KEEP_DAYS, callBudget, companyLanderPage, contentFingerprint, landerFacts, LANDER_MIN_OPENINGS, landerHasOwnContent, landerRobots, landerThinBreaker,
  bakeLanders, D7_TRUSTED_COMPANY_TOKENS, employerBoardsOf, employerPageOf, pooledMembersOf, carrySitemaps, pageLastmod, postingCarryBase, postingCheckState, postingFreshBudget, freshPoolOrder, postingFreshNameReason, postingPoolWalksOn, postingRowEligible, postingStubEntry, postingStubPage, keptPostingStub, postingStubPageBasis, withRetiredMark,
  LANDER_OPENINGS_READS, LANDER_OPENINGS_SHOWN, LLMS_TXT_COMPANIES, landerFieldCounts, listedCountry, companiesLlmsLine, readCompanyIntel, readLanderGrowth, llmsTxtCompaniesCount, duplicateSkeletons, landerBreakers, landerOpenings, landerSkeleton, nextOpeningsCache, openingsFromList, openingsToRead, packOpeningsCache, unpackOpeningsCache,
  breadcrumbNavHtml,
  LANDER_GROWTH_MAX, LANDER_GROWTH_LIVE, LANDER_GROWTH_READS, COMPANIES_DIRECTORY_MAX, growthCandidatesOf, listingReadOrder, companyDirectoryOverflow,
} from "./prerender-pages.mjs";
// The once-published pages, the ceiling, the dates and the duplicate groups
// (SEO-002, SEO-025, SEO-036 and decision 5 of the design upgrade's README).
import {
  pageDates, withLastmodFloor, postingCeilingSplit, capPostingEntries, seedPostingLedger, tombstoneHtml,
  COUNT_BEARING, companyTokenOf, onceCompanyPaths, companyCarryState, companyLedgerEntry, companyStubPage, duplicateSkeletonGroups, resolveDuplicateGroups,
} from "./prerender-pages.mjs";
import { bakeEmployerName, repairEmployerName } from "./prerender-names.mjs";
import { RETIRED_PRODUCT_IDS, APPLY_YOURSELF_LINE, retiredClaimsIn, crawlerText } from "./prerender-retired.mjs";
import { readAgencyTokens } from "./prerender-agency.mjs";
// The SEO round of 2026-10-18: one source sentence, the conditional re-check,
// the banned phrases, the entity graph, the board snapshot, the legal text
// read from the pages the app renders, and the route-chunk preloads.
import { postingReserveSplit, postingRunwaySplit, postingHasRunway, boardVendorOf, POSTING_EXPIRY_NEAR_DAYS, POSTING_MIN_DAYS_LEFT } from "./prerender-pages.mjs";
import {
  SOURCE_SENTENCE, BOARD_SOURCE_SENTENCE, RECHECK_CLAUSE, postingSourceSentence, SEEKER_HOSTS_LABEL, OFF_PAGE_HOST_NAMES,
  bannedSourcePhrasesIn, orgNode, orgRef, websiteRef, withWebsiteGraph, boardSnapshot, asOfPhrase, ORG_ID, fitSentence,
} from "./prerender-copy.mjs";
import { legalBodyFromTsx, legalText } from "./prerender-legal.mjs";
import { routeChunkPrefix, preloadCapFor, preloadClosure, fallbackPreloadHtml, spaRoutePreloadHtml, fontHeadProblems, modulepreloadTag, defersRouteHints, deferredPreloadHtml, dropsSupabasePreconnect, withoutSupabasePreconnect } from "./prerender-preload.mjs";
// The employer's own answer for each posting, GET only (B01, B06).
import { EMPLOYER_READ_BUDGET_MS, applyEmployerStatements, distrustImplausibleClosures, employerReadAlarms, employerReadLine, readEmployers, summarizeEmployerReads, withoutObligedRemote } from "./employer-reads.mjs";
import { EMPLOYER_STATED_META, POSTING_CLOSED_META, OPEN_READ_FRESH_HOURS, carriedStatementsOf, checkReadOpenWithin, checkReadsFreshness, earlierCarried, employerStatedList, employerStatedOf, postingClosedOf, statedEndPassed, withCarriedStatements } from "./employer-statements.mjs";
import { shareCardFor } from "./share-cards.mjs";
import { splitSitemap } from "./sitemap-sections.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// A BAKE CAN BE POINTED AWAY FROM THE CHECKOUT. PRERENDER_OUT names a
// directory that takes every file the bake writes (dist/, the public/ copies,
// the data bundle), and PRERENDER_OFFLINE=1 makes no network read at all, so a
// test can run the real bake and read the pages it writes
// (src/test/pd-bake-the-crawler-copy-sells-nothing-retired.test.ts) without
// rewriting the committed public/ files or reaching production.
const OUT = process.env.PRERENDER_OUT ? resolve(process.env.PRERENDER_OUT) : null;
const OFFLINE = process.env.PRERENDER_OFFLINE === "1";
const dist = OUT ? join(OUT, "dist") : join(root, "dist");
const publicOut = OUT ? join(OUT, "public") : join(root, "public");
const SITE = "https://resumebooster.work";
/** The og:locale a page in each language carries (SEO-034). */
const OG_LOCALE = { en: "en_US", es: "es_ES", fr: "fr_FR", de: "de_DE", pt: "pt_BR", nl: "nl_NL", it: "it_IT", zh: "zh_CN", ja: "ja_JP", ko: "ko_KR" };
/**
 * The og:locale for a page in `lang` written for the country `country` (an
 * ISO 3166-1 alpha-2 code, or null): the language's own territory when the
 * page names no country (OG_LOCALE), else language_COUNTRY ("pt_PT",
 * "fr_BE", "de_CH"). Null for a language OG_LOCALE does not know.
 */
export const ogLocaleFor = (lang, country = null) => {
  const base = String(lang ?? "").split("-")[0].toLowerCase();
  if (!OG_LOCALE[base]) return null;
  return typeof country === "string" && /^[A-Za-z]{2}$/.test(country) ? `${base}_${country.toUpperCase()}` : OG_LOCALE[base];
};

// ---- Substitution that inserts its value as-is ----
//
// String.prototype.replace reads a REPLACEMENT STRING for its own grammar: a
// dollar sign followed by an ampersand, a backtick, a quote, another dollar
// sign or a digit means the whole match, the text before or after it, one
// dollar sign, or a numbered capture group. A price is a dollar sign followed
// by a digit. The /pricing description interpolated the catalogue's lowest
// price into a two-group pattern, and the served page (Googlebot UA,
// 2026-09-27) carried `purchases ("` where the figure belonged: the digit
// named group 2, group 2 was the closing quote, the attribute ended there and
// the rest of the sentence fell outside it. og:title and twitter:title lost
// the same figure the same way. Employer-authored posting text can carry any
// of those sequences, and the root injection took every page's content
// through the same grammar.
//
// A replacer FUNCTION has no grammar: what it returns is inserted verbatim.
// Every substitution composeHtml makes goes through these two, and the guard
// renders a template through composeHtml with a price in every slot.
export const putVerbatim = (html, pattern, value) => html.replace(pattern, () => value);
const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);
// Rewrites the head tag that opens with `prefix`, through its closing quote,
// as one whole string — nothing to number, nothing to keep by group.
export const setContent = (html, prefix, value) => putVerbatim(html, new RegExp(`${reEscape(prefix)}[^"]*"`), `${prefix}${value}"`);

// ---- Head surgery on the template ----
// Pure: template + page + the helpers it needs → the finished HTML. Exported
// so the guard can render a template through the SAME function the bake
// uses; renderFile below only writes what this returns.
//
// `isFallback` marks the root index.html, which doubles as the SPA fallback
// for every non-prerendered route. It used to get NO canonical, because a
// canonical of "/" on a route the bake had not written would call that route
// a duplicate of the homepage. Every address the site links or ever
// published now has a file of its own (the posting ledger below keeps a page
// for every posting URL it has published), so what still falls back IS a copy
// of the homepage to a crawler, and saying so is the honest canonical: an
// unknown address was an indexable copy of "/" (SEO report 2026-10-08, F2d).
// The inline script clears the static homepage content and removes that
// canonical when the browser path isn't "/" (crawlers that run no script
// read the file as served; the app writes its own head for its own routes).
// `canonical` names a DIFFERENT page as the indexable version of this one —
// for near-duplicates that must stay reachable but must not compete. `robots`
// sets the meta robots tag for pages that exist only to serve their own URL
// (an auth wall, say) and should never be indexed at all.
export const composeHtml = (
  { path, title, description, content, jsonLd = [], hreflang = null, lang = null, ogCountry = null, isFallback = false, canonical = null, robots = null, employerStated = null, postingClosed = null },
  { template, D, esc, shell, preloadFor, publicHref, onTruncated, routeTailFor = null, skipLinkFor = null },
) => {
  // SERP snippets truncate ~160 chars; clamp at a word boundary so no page
  // (current or future) ships an overlong description.
  //
  // The clamp STAYS (a 300-char description in the wild is worse than a cut
  // one) but it no longer does its work in silence. It cut the homepage's
  // description at "…Upload your CV and an AI…" and nothing said so, so the
  // headline change that made the agent the hallmark never reached the
  // snippet Google shows. A safety net that hides the fall is how you find
  // out months later.
  if (description && description.length > 160) {
    onTruncated({ path, len: description.length, text: description });
    description = description.slice(0, 157).replace(/\s+\S*$/, "") + "…";
  }
  let html = template;
  html = putVerbatim(html, /<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
  html = setContent(html, '<meta name="description" content="', esc(description));
  html = setContent(html, '<meta property="og:title" content="', esc(title));
  html = setContent(html, '<meta property="og:description" content="', esc(description));
  html = setContent(html, '<meta name="twitter:title" content="', esc(title));
  html = setContent(html, '<meta name="twitter:description" content="', esc(description));
  // Route-true share URLs: the template hardcodes the homepage, so every
  // page's og:url/twitter:url contradicted its own canonical and shares
  // canonicalized to "/" (audit 2026-07-25).
  // Through publicHref, as the canonical is: a dotted company path
  // (/jobs/company/careers.ulta.com) resolves only with its trailing slash,
  // and without it og:url pointed at a 9-byte 404 (SEO-030).
  const pageUrl = path === "/" ? `${SITE}/` : `${SITE}${typeof publicHref === "function" ? publicHref(path) : path}`;
  html = setContent(html, '<meta property="og:url" content="', pageUrl);
  html = setContent(html, '<meta name="twitter:url" content="', pageUrl);
  // THE PAGE FAMILY'S OWN SHARE CARD (get-found round 29). Every page carried
  // the template's /og-image.png with the homepage's alt text, so a shared
  // posting, field page or data study previewed as the homepage. The card is
  // chosen by the page's own path from scripts/share-cards.mjs, the lookup
  // React's head (src/components/seo/SEO.tsx) reads too; an address no
  // family claims keeps the template's card, and so does a page that is not a
  // live page: noindex (a stub, a retired posting or company) or a posting
  // its employer closed, whose card would otherwise say "you apply". Width,
  // height and type stay the template's: every card is a 1200x630 PNG (a
  // test holds the files).
  const shareCard = shareCardFor(path, { live: !/noindex/i.test(String(robots ?? "")) && !postingClosedOf(postingClosed) });
  html = setContent(html, '<meta property="og:image" content="', shareCard.image);
  html = setContent(html, '<meta name="twitter:image" content="', shareCard.image);
  html = setContent(html, '<meta property="og:image:alt" content="', esc(shareCard.alt));
  html = setContent(html, '<meta name="twitter:image:alt" content="', esc(shareCard.alt));
  // A PAGE IN ANOTHER LANGUAGE SAYS SO EVERYWHERE A READER LOOKS (SEO-034).
  // /fr/normes-cv/france and /es/industrias/* set <html lang> and kept
  // og:locale en_US with no content-language: a share card and a crawler that
  // reads headers saw an English page.
  // A PAGE ABOUT ONE COUNTRY NAMES THAT COUNTRY IN ITS og:locale (SEO audit
  // 2026-12-27, LOC-1): /pt/padroes-cv/portugal said pt_BR, /fr/normes-cv/
  // belgique fr_FR and /de/lebenslauf-standards/schweiz de_DE, because the
  // locale came from the language alone. `ogCountry` (an ISO 3166-1 code) is
  // the country the page is written for; og:locale is language_TERRITORY.
  if (lang) {
    html = putVerbatim(html, /<html lang="[^"]*"/, `<html lang="${lang}"`);
    const ogLocale = ogLocaleFor(lang, ogCountry);
    if (ogLocale) html = setContent(html, '<meta property="og:locale" content="', ogLocale);
  }
  // THE SITE'S ONE WebSite NODE, GIVEN ITS @id AND ITS PUBLISHER (SEO-011a).
  // The template owns the block and its SearchAction; this adds the two keys.
  html = withWebsiteGraph(html, SITE);

  // REPLACE the template's robots tag, never append a second one. The
  // template ships `index, follow`; appending `noindex` left both in the
  // head, and two contradictory robots directives is a page whose indexing
  // depends on which one a given crawler resolves. Caught before deploy by
  // reading the built file — the tag was correct AND the wrong one was still
  // above it.
  if (robots) {
    const tag = `<meta name="robots" content="${robots}" />`;
    html = /<meta name="robots"[^>]*>/.test(html)
      ? putVerbatim(html, /<meta name="robots"[^>]*>/, tag)
      : putVerbatim(html, "</head>", `${tag}\n</head>`);
  }
  let headExtra = `<link rel="canonical" href="${isFallback ? `${SITE}/` : `${SITE}${publicHref(canonical || path)}`}" />\n<meta name="x-prerendered" content="1" />\n`;
  if (lang) headExtra += `<meta http-equiv="content-language" content="${lang}" />\n`;
  // WHAT THE EMPLOYER STATED, FOR THE PAGE THAT HYDRATES OVER THIS ONE (B06).
  // The bake put the employer's own end date, time type, remote field,
  // original date and address into this posting's row; the React page re-reads
  // the row from the board, which has none of them, and applies these same
  // statements to it (scripts/employer-statements.mjs) before it writes its
  // lines and its markup.
  const stated = employerStatedOf(employerStated);
  if (stated) headExtra += `<meta name="${EMPLOYER_STATED_META}" content="${esc(JSON.stringify(stated))}" />\n`;
  // A POSTING ITS EMPLOYER CLOSED (B01): the board still serves the row, and
  // the page that hydrates over this stub reads the closure from here.
  if (postingClosedOf(postingClosed)) headExtra += `<meta name="${POSTING_CLOSED_META}" content="employer" />\n`;
  // THE ORGANIZATION, ON EVERY PAGE (SEO-011a): '#org' appeared nowhere in
  // the bake. Everything below that means us points at it by @id. No
  // legalName, address, contactPoint or sameAs until the owner supplies them.
  headExtra += `<script type="application/ld+json">${JSON.stringify(orgNode(SITE)).replace(/</g, "\\u003c")}</script>\n`;
  // A CLUSTER OF ONE LANGUAGE IS NOT A CLUSTER (get-found round 35): 38
  // English /cv-standards pages with no translated twin printed
  // hreflang="en" and an x-default naming themselves, an alternate set for a
  // page that has none. Two languages or more, or nothing: the rule React
  // prints by (src/lib/seo/hreflang.ts hreflangLinks).
  const hreflangLangs = hreflang ? Object.keys(hreflang).filter((hl) => hl && hl !== "x-default") : [];
  if (hreflang && new Set(hreflangLangs).size >= 2) {
    // hreflang is a { locale: path } map (any number of locales). Every
    // cluster member emits the SAME set of alternates (reciprocity is what
    // makes crawlers honor them) + x-default pointing at the English page.
    for (const [hl, href] of Object.entries(hreflang)) {
      if (hl === "x-default") continue;
      headExtra += `<link rel="alternate" hreflang="${hl}" href="${SITE}${href}" />\n`;
    }
    headExtra += `<link rel="alternate" hreflang="x-default" href="${SITE}${hreflang.en ?? hreflang[hreflangLangs[0]]}" />\n`;
  }
  // THE SERIALISED JSON IS ESCAPED BEFORE IT GOES INTO A SCRIPT ELEMENT.
  //
  // JSON.stringify does not escape `<` or `/`, and that was harmless for as
  // long as every LD block was built from our own copy. It is not any more:
  // a posting page's `description` is EMPLOYER-AUTHORED free text, and
  // decodeJdEntities in posting-page.ts deliberately turns `&lt;` back into
  // `<`. A job description containing the literal `&lt;/script&gt;` — an
  // ordinary thing in an engineering JD — would decode to a real `</script>`,
  // close this element early and spill the rest of the JSON into the head as
  // text, destroying that page's structured data. None of the 399 pages in
  // the last bake contained one; the exposure is new with employer text, and
  // the escape costs nothing on every other block.
  //
  // THE JOB BLOCK ALSO CARRIES THE ID THE PAGE TAKES OVER. The React route
  // replaces this element on hydration rather than adding a second entity
  // beside it, and removes it outright when the posting has gone stale since
  // the bake. It finds it by id, and until now there was none to find.
  // THE HOMEPAGE'S OWN BLOCKS ARE TAGGED, AND THE FALLBACK TAKES THEM OFF
  // (SEO-033). The root index.html is also the file the host serves for every
  // address with no page of its own, so the homepage's WebApplication block
  // was served as the structured data of any unknown URL. Each block of the
  // fallback page carries data-home-only, and the fallback's script removes
  // them on any path but "/": that helps a crawler that runs scripts; one that
  // does not reads the canonical to "/", which says the same thing.
  for (const ld of jsonLd) {
    const tagId = ld && ld["@type"] === "JobPosting" ? ` id="${D.POSTING_LD_TAG_ID}"` : "";
    const homeOnly = isFallback ? ' data-home-only="1"' : "";
    headExtra += `<script type="application/ld+json"${tagId}${homeOnly}>${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>\n`;
  }
  // Preload hints last in the head, so they cannot displace the meta tags
  // above them if the template shape ever shifts.
  headExtra += preloadFor(path, { fallback: isFallback });
  html = putVerbatim(html, "</head>", `${headExtra}</head>`);
  // A PAGE THAT NEVER CALLS SUPABASE OPENS NO CONNECTION TO IT (PERFORMANCE-M2):
  // the template's preconnect goes, its dns-prefetch stays.
  if (!isFallback && dropsSupabasePreconnect(path)) html = withoutSupabasePreconnect(html);
  // /JOBS' AND A FIELD PAGE'S ROUTE CHUNKS START AFTER THE FIRST PAINT
  // (PERFORMANCE-1): the loader goes at the end of <body>, and preloadFor
  // wrote no head hint for it.
  const routeTail = !isFallback && typeof routeTailFor === "function" ? routeTailFor(path) : "";
  if (routeTail) html = putVerbatim(html, "</body>", `${routeTail}</body>`);
  // A scanner address of "/" ("/#upload", "/?ref=<code>", the mails'
  // outcome and rescan links) is not the homepage either: React sends it to
  // /resume-checker, so the baked board must not stay on screen under the
  // scanner's address, and its home-only blocks must not stay in the
  // scanner's head (review round 2026-10-26). The rule is the route's own
  // (src/lib/scanner-address.ts scannerAddressScript).
  // SEO-F10 (the owner's option: an address with no baked file is not
  // indexable): any path other than "/" is told noindex, follow before the
  // app writes its own head, so an unknown address, a case variant or an
  // unbaked posting is never an indexable copy of the homepage.
  const clearScript = isFallback
    ? `<script>if(location.pathname!=="/"||${D.scannerAddressScript()}){var r=document.getElementById("root");if(r)r.innerHTML="";var c=document.querySelector('link[rel="canonical"]');if(c)c.remove();document.querySelectorAll('script[data-home-only]').forEach(function(s){s.remove();});}if(location.pathname!=="/"){var m=document.querySelector('meta[name="robots"]');if(m)m.setAttribute("content","noindex, follow");}</script>`
    : "";
  html = putVerbatim(html, '<div id="root"></div>', `<div id="root">${shell(content, lang)}</div>${clearScript}`);
  // CONTENT-N4: the template's skip link in the page's own language, marked
  // with it, as SkipLinkFallback marks the words it puts there.
  const skip = lang && typeof skipLinkFor === "function" ? skipLinkFor(lang) : null;
  if (skip) html = html.replace(/(<a href="#main-content"[^>]*)>\s*Skip to main content\s*<\/a>/, (all, open) => `${open} lang="${esc(lang)}">${esc(skip)}</a>`);
  return html;
};

/**
 * AN /ats/:vendor DESCRIPTION (B09, DESC-10; SEO-F16). Whole sentences: a
 * slice at 155 ended all four mid-word. An answer whose whole sentences that
 * fit say too little (Greenhouse's first is 40 characters) gives way to the
 * page's own one-line summary. The answer's opening word is the reply to the
 * page's question, which a search result does not show, so a description
 * that opened "Yes." or "Unreliably." read as a non sequitur: it is dropped,
 * and the sentence after it opens the description.
 */
export function atsGuideDescription(data) {
  const answer = String(data?.behaviors?.[0]?.a ?? "");
  const rest = answer.replace(/^[A-Z][a-z]+(?:\s+not)?(?:\.\s+|\s+[—–-]\s+)/, "");
  const body = rest === answer ? answer : rest.charAt(0).toUpperCase() + rest.slice(1);
  const first = fitSentence(body);
  return first.length >= 70 && first.length <= 160
    ? first
    : `How ${data.name} reads a resume: the ${data.behaviors.length} parsing behaviors our free scan checks every file against, each answered plainly.`;
}

/**
 * ONE LINE OF /jobs' LIST OF POSTING PAGES (SEO-F11): the title, the employer
 * as the posting's own page prints it, and the place. The list printed the
 * raw row's name, so seven lines carried names the name gate refused ("Group
 * withMVSB wtag", an email-signature file name) while the pages they linked
 * said "The employer" (2026-11-15). A refused name is "the employer" here too.
 * `page` is bakePostingPage's answer for the row, `esc` the bake's escaper.
 */
export function postingIndexLine(page, job, { D, esc }) {
  const employer = page && page.nameRefused ? "the employer" : D.postingEmployer(job);
  return `<li><a href="${D.postingPagePath(job.id)}">${esc(D.postingText(job.title))}</a> — ${esc(employer)}${job.location ? `, ${esc(D.postingText(job.location))}` : ""}</li>`;
}

/**
 * THE COUNTRY THE EMPLOYER'S OWN PAGE STATES (SEO-F08), as a two-letter code,
 * or null when it states none the bake can read. `stated` is the row's
 * employer statements (employerStatedOf): its address's addressCountry, a code
 * or a name (D.countryCodeOfName reads a name).
 */
export function employerStatedCountry(stated, D) {
  const v = stated && typeof stated === "object" && stated.address && typeof stated.address === "object" ? stated.address.addressCountry : null;
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return null;
  if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase();
  return (D && typeof D.countryCodeOfName === "function" ? D.countryCodeOfName(s) : null) ?? null;
}

/**
 * ONE POSTING ROW AS THE BAKE WRITES IT: whether it keeps a live page, the row
 * its page prints, and the job markup the page carries. `row` is the board's
 * detail row, `D` the bake's bundle of the app's own modules and `carried`
 * whether the live site published the page already (owner decision D7).
 *
 * Every step is one of the app's own functions: rule 1 (postingRowEligible),
 * the description length, the name gate (D.postingNameVerdict) and
 * D.postingJsonLd, which applies the same rules again before it writes
 * anything. The React posting page asks D.postingJsonLd of the same row, so it
 * never writes markup for a row this refuses, and it writes none on an address
 * this bake retired (a duplicate, the ceiling, the window's end)
 * (src/test/a-job-page-writes-its-job-markup-only-when-the-bake-would.test.tsx).
 */
/**
 * RULE 4'S CLAIMS: ONE PAGE PER JOB (OBS-1, CONTENT-9). The exact keys
 * (D.postingIdentity: company, title and place; D.postingRequisitionIdentity:
 * the requisition key under one employer) are claimed for every row; a row
 * claimed with its description is also compared, by D.postingSameJob, with
 * every row that comes after it with one. `takenBy` answers the path that
 * claimed a row's job first, or null.
 */
export function postingIdentityClaims(D) {
  const takenIdentity = new Map();
  const claimedJobs = [];
  const identityKeys = (job) => [D.postingIdentity(job), D.postingRequisitionIdentity(job)].filter(Boolean);
  const sameJobAs = (job, description) => {
    if (typeof description !== "string") return null;
    for (const c of claimedJobs) if (D.postingSameJob({ job, description }, c)) return c.path;
    return null;
  };
  const takenBy = (job, description = null) => {
    for (const k of identityKeys(job)) if (takenIdentity.has(k)) return takenIdentity.get(k);
    return sameJobAs(job, description);
  };
  const claimIdentity = (job, path, description = null) => {
    for (const k of identityKeys(job)) takenIdentity.set(k, path);
    if (typeof description === "string") claimedJobs.push({ job, description, path });
  };
  return { takenBy, claimIdentity, sameJobAs, claimedJobs };
}

export function bakePostingPage(row, description, { D, SITE, carried }) {
  const named = D.postingNameVerdict(row);
  // SEO-006: the repaired employer name is the one every part of a posting
  // page prints, its markup's hiringOrganization included.
  const rawJob = named.repaired ? { ...row, company: named.name } : row;
  // A refused name is not printed: the page's own head and sentences say
  // "the employer", and its markup is withheld below.
  const nameRefused = !!named.reason;
  const path = D.postingPagePath(rawJob.id);
  const job = nameRefused ? { ...rawJob, company: "" } : rawJob;
  // Rule 1 and the description length: the bake reads only rows that pass
  // both (eligibleRow, describedEnough), and a row that does not gets no page.
  if (!postingRowEligible(row, D) || !D.postingDescribedEnough(description)) {
    return { path, named, nameRefused, rawJob, job, ld: null, live: false, nameOnly: false, mismatchOnly: false, nm: null };
  }
  // WHETHER A ROW KEEPS ITS PAGE IS DECIDED ON THE MARKUP IT WOULD CARRY
  // (postingJsonLdShape), never on the owner's STOP switch (B01): with
  // JOB_POSTING_MARKUP off, D.postingJsonLd answers null for every row, and
  // reading that as "no page" would retire every posting page at once. The
  // switch takes the markup off a page and leaves the page, its title and its
  // index where they were.
  const nameOnly = !!nameRefused && !!path && !!D.postingJsonLdShape(rawJob, description, { site: SITE, ignoreNameGate: true });
  const shape = nameRefused ? null : D.postingJsonLdShape(job, description, { site: SITE });
  const ld = shape ? D.postingJsonLd(job, description, { site: SITE }) : null;
  const switchedOff = !!shape && !ld;
  // A page whose markup we cannot stand behind is not written as a live
  // page. Its URL keeps a noindex page instead and never reaches the
  // sitemap, which is the whole contract. A location that ends in
  // another country's name is one of those (SEO-035).
  // A CARRIED page whose country is the only thing in the way keeps its
  // page, indexable, with NO job markup (owner decision D7: no page
  // indexable today loses its index without sign-off), and goes on the
  // dry-run list as one that would be marked noindex. A new one gets no
  // page. The markup is withheld either way: a Nigerian job is never
  // marked up as a Louisiana one.
  const mismatchOnly = !shape && !!path && D.postingCountryMismatch(job) && !!D.postingJsonLdShape(job, description, { site: SITE, ignoreCountryMismatch: true });
  if (!path || (!shape && !((mismatchOnly || nameOnly) && carried))) {
    return { path, named, nameRefused, rawJob, job, ld: null, live: false, nameOnly, mismatchOnly, switchedOff: false, nm: null };
  }
  const nm = nameRefused ? "the employer" : D.postingEmployer(job);
  // `shape` is the markup the row would carry with the switch on, kept for the
  // Google for Jobs readiness pass (postingMarkupReadiness); it is never
  // written to a page by itself.
  return { path, named, nameRefused, rawJob, job, ld, shape, live: true, nameOnly, mismatchOnly, switchedOff, nm };
}

/**
 * THE EMPLOYER'S OWN COUNTRY OUTRANKS A GUESS FROM THE LOCATION (SEO-F08).
 * "AR - BUENOS AIRES (ARBUO)" read as Arkansas, so a Buenos Aires posting was
 * marked up as US while its employer's own page said Argentina. `page` is
 * bakePostingPage's answer for the row and `stated` the row's employer
 * statements. When the employer's page states a country and the row says
 * another, the markup is withheld as a location naming another country's is
 * (SEO-035): a carried page keeps its page with no markup (D7) and goes on the
 * dry run, a new one gets no page. Any other page is returned as it came.
 */
export function withEmployerCountry(page, stated, { D, carried }) {
  const statedCountry = employerStatedCountry(stated, D);
  const rowCountry = String(page?.rawJob?.country ?? "").trim().toUpperCase();
  if (!page || !page.path || !page.live || !statedCountry || !rowCountry || statedCountry === rowCountry) return page;
  return { ...page, ld: null, shape: null, switchedOff: false, mismatchOnly: true, statedCountry, live: !!carried };
}

/**
 * THE EMPLOYER'S OWN ANSWER FOR EACH ROW ABOUT TO KEEP A LIVE PAGE (B01, B06).
 * `list` holds the bake's { job, description, ... } items; each job is read
 * at its employer (scripts/employer-reads.mjs, GET only, under the shared
 * `deadline`), an implausible run of closures is not trusted, and every answer
 * is recorded in `results`. Returns the items to keep, each job carrying what
 * its employer states (applyEmployerStatements) and each item the statements
 * themselves (`stated`, which the page's head hands to the React page), the
 * items whose employer closed the posting, and the items past the end date
 * their employer stated (`ended`). `readOpts` reaches readEmployers (a test's
 * fetchImpl).
 *
 * WHAT AN EARLIER READ STATED OUTLIVES A FAILED ONE (SEO audit 2026-11-18,
 * STRUCTURED-M1): `carriedOf(job)` is the live ledger entry's statements
 * (carriedStatementsOf), put under today's answer by withCarriedStatements,
 * so an unknown read keeps the employer's end date, time type and remote
 * flag, and validThrough never moves past a stated end without a fresh read
 * stating a later one. A row whose stated end is before `today` is `ended`:
 * its page retires with basis "employer-stated end".
 *
 * THE DAILY CHECK'S CLOSED PAGES (CRAWL-M2): a row whose page is on
 * `closedAtEmployer` (closedAtEmployerList, from scripts/seo-seed/
 * closed-at-employer.txt) is closed without a read.
 *
 * THE DAILY CHECK'S OTHER ANSWERS (SEO audit 2026-11-18, STRUCTURED-B2):
 * `checkReads` (employerStatedList, from scripts/seo-seed/employer-stated.txt)
 * maps a page to what the check last read at its employer. Its statements
 * join the ledger's under a failed read (earlierCarried: the end date is the
 * earlier of the two, so validThrough never moves later), and a stated end
 * already past retires the page as any other.
 *
 * A WORKDAY PAGE NOBODY READ AS OPEN CARRIES NO JOB MARKUP (owner decision
 * 2026-11-19, after B2): when neither this bake's read nor a check read from
 * the last OPEN_READ_FRESH_HOURS (at `nowMs`) said open, the item is marked
 * `unread`; the page stays live and indexed, and its JobPosting is withheld
 * (markupWithheld "unread"). Workday closes most of the board's pages and is
 * the vendor the bake's own network reads worst. The rule stands only once
 * the check's answers have reached the bake (the owner's condition): with no
 * line in employer-stated.txt, `checkReads` is empty and nothing is withheld.
 * AND ONLY WHILE THEY ARE FRESH (review of 2026-11-21): the file keeps a line
 * for two weeks but an "open" counts for 36 hours, so a file merged days
 * before the publish would clear no page and withhold the markup of about
 * half of all posting pages, not the handful the owner said yes to. When the
 * file's newest line was read more than OPEN_READ_FRESH_HOURS before
 * `nowMs` (checkReadsFreshness), no page is marked: every page keeps the
 * markup it had before the rule, and the bake says so at the WARN tier
 * (unreadRuleOffNotice).
 *
 * Each kept item records this bake's answer as `read` ("open", "unknown"),
 * which the posting page's own sentence reports (GEO-10).
 */
export async function askEmployersAbout(list, { D, deadline, results = new Map(), readOpts = {}, carriedOf = () => null, closedAtEmployer = null, today = null, checkReads = null, nowMs = Date.now() }) {
  const unreadRuleOn = checkReadsFreshness(checkReads, nowMs, OPEN_READ_FRESH_HOURS).fresh;
  const listed = [];
  const asking = [];
  for (const d of list) (closedAtEmployer && closedAtEmployer.has(D.postingPagePath(d.job.id)) ? listed : asking).push(d);
  const raw = await readEmployers(asking.map((d) => d.job), { deadline, ...readOpts });
  const answers = distrustImplausibleClosures(raw);
  for (const [k, v] of answers) results.set(k, v);
  const keep = [];
  const closed = [];
  const ended = [];
  for (const d of asking) {
    const r = answers.get(d.job.id);
    if (r?.state === "closed") { closed.push(d); continue; }
    const check = checkReads ? checkReads.get(D.postingPagePath(d.job.id)) ?? null : null;
    // A remote flag the posting's own text contradicts is not stated
    // (STRUCTURED-6): "onsite expectation of 3-4 days per month" is not
    // worked from anywhere, whatever the vendor's field says.
    const carried = earlierCarried(check?.stated ?? null, carriedOf(d.job));
    const stated = employerStatedOf(withoutObligedRemote(withCarriedStatements(r?.stated, carried, r?.state ?? "unknown"), d.description));
    d.read = r?.state === "open" ? "open" : "unknown";
    if (unreadRuleOn && String(d.job.id ?? "").startsWith("workday:") && d.read !== "open" && !checkReadOpenWithin(check, nowMs, OPEN_READ_FRESH_HOURS)) d.unread = true;
    if (stated) {
      d.job = applyEmployerStatements(d.job, stated, { employmentTypeOf: D.ldEmploymentType });
      d.stated = stated;
    }
    if (statedEndPassed(stated, today)) { ended.push(d); continue; }
    keep.push(d);
  }
  for (const d of listed) { d.closedBy = "list"; closed.push(d); }
  return { keep, closed, ended };
}

/**
 * THE PAGES THE DAILY CHECK FOUND CLOSED (SEO audit 2026-11-18, CRAWL-M2), as
 * a person committed them to scripts/seo-seed/closed-at-employer.txt from the
 * check's standing issue: one "<path> <YYYY-MM-DD> <basis>" a line, "#" for a
 * comment. CI writes nothing to the site, so this list is how a closure the
 * check saw reaches the next bake. An entry older than `maxAgeDays` (or dated
 * after `today`) is ignored: by then the bake's own read has had two weeks to
 * see it, and a stale line must not retire a page a reposted job reuses.
 * Returns a Map of path to { date, basis }.
 */
export const CLOSED_LIST_MAX_AGE_DAYS = 14;
export function closedAtEmployerList(text, today, { maxAgeDays = CLOSED_LIST_MAX_AGE_DAYS } = {}) {
  const out = new Map();
  const t = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(t)) return out;
  for (const raw of String(text ?? "").split("\n")) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const [path, date, basis = "employer"] = line.split(/\s+/);
    if (!path || !path.startsWith("/jobs/posting/") || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) continue;
    const age = (t - Date.parse(`${date}T00:00:00Z`)) / 86_400_000;
    if (!(age >= 0 && age <= maxAgeDays)) continue;
    out.set(path, { date, basis });
  }
  return out;
}

/**
 * A LIVE POSTING'S LEDGER ENTRY WITH WHAT ITS EMPLOYER STATED (STRUCTURED-M1):
 * the end date, time type and remote flag (carriedStatementsOf) the next bake
 * applies when its own read fails. Returns a new entry; with nothing stated,
 * the entry as it came.
 */
export function withStatedEntry(entry, stated) {
  const keep = carriedStatementsOf(stated);
  return keep ? { ...entry, stated: keep } : entry;
}

/**
 * THE LIVE POSTING PAGES THE SITEMAP NAMES, as /posting-pages.json (SEO audit
 * 2026-11-18, CRAWL-M1): { at, live }, the bake's date and the posting paths
 * of the sitemap's final entries, in its order. Other lanes read this rather
 * than the sitemap, and a stub (noindex) never enters it because it never
 * enters the sitemap.
 */
/**
 * /changelog's description, built to fit (SEO audit 2026-11-18, CONTENT-6):
 * the newest entry's title is clipped first, at a word boundary, so the
 * 160-character clamp in composeHtml never cuts the sentence mid-clause, and
 * the "Latest" clause is dropped when fewer than 30 characters of the title
 * would be left. `latest` is { date, title } or null.
 */
export const CHANGELOG_DESC_LEAD = "What changed and when, newest first — including honest postmortems.";
export function changelogDescription(latest, max = 160) {
  if (!latest || !latest.title) return "What changed and when, newest first — features, fixes, and honest postmortems.";
  const lead = `${CHANGELOG_DESC_LEAD} Latest (${latest.date}): `;
  const title = String(latest.title).replace(/\s+/g, " ").trim().replace(/[.!?…\s]+$/, "");
  if (lead.length + title.length + 1 <= max) return `${lead}${title}.`;
  // Room for the clipped title and its ellipsis; cut where a word ends.
  const room = max - lead.length - 1;
  let cut = title.slice(0, room + 1);
  cut = /\s/.test(cut[cut.length - 1] ?? "") ? cut : cut.replace(/\s+\S*$/, "");
  cut = cut.replace(/[\s,;:—–-]+$/, "");
  return cut.length >= 30 && cut.length <= room ? `${lead}${cut}…` : CHANGELOG_DESC_LEAD;
}

export function postingPagesManifest(entries, { today, isPosting, href = (p) => p, about = () => null }) {
  const live = (Array.isArray(entries) ? entries : []).filter((e) => isPosting(e));
  // CRAWL18B-4 (SEO audit 2026-11-18): each live page also as a row with the
  // title and company it prints, its employer board's token and its board
  // field, so a rendered hub (the homepage, /jobs, a field or company page)
  // can link the baked pages by name, and a company page its own (the reader,
  // src/lib/seo/posting-manifest.ts, picks a company page's rows by `token`).
  // A row has exactly the sitemap's paths; a field the bake did not sort is
  // null, and a title, company or token it does not know is left out.
  const rows = live.map((e) => {
    const a = about(e.path) ?? {};
    return {
      path: href(e.path),
      ...(typeof a.title === "string" && a.title ? { title: a.title } : {}),
      ...(typeof a.company === "string" && a.company ? { company: a.company } : {}),
      ...(typeof a.token === "string" && a.token ? { token: a.token } : {}),
      field: typeof a.field === "string" && a.field ? a.field : null,
    };
  });
  return { at: today, live: live.map((e) => href(e.path)), rows };
}

/**
 * WHAT THE MANIFEST SAYS OF EACH PAGE (CRAWL18B-4; review of 2026-11-21: the
 * rows carried no token, so a company page drew none of its own). A page this
 * bake wrote is described from `postingsByToken` (its board token, then the
 * pages under it), its field only when `isLanderField` says the field has a
 * lander; a page only the ledger knows, from its ledger entry, with no field.
 * Returns postingPagesManifest's `about`.
 */
export function postingManifestAbout(postingsByToken, ledger = {}, isLanderField = () => false) {
  const about = new Map();
  for (const [token, list] of postingsByToken ?? []) {
    for (const p of list ?? []) about.set(p.path, { title: p.title, company: p.company, token, field: p.category && isLanderField(p.category) ? p.category : null });
  }
  return (path) => {
    if (about.has(path)) return about.get(path);
    const e = ledger?.[path];
    return e ? { title: e.title, company: e.company, token: e.token ?? null, field: null } : null;
  };
}

/** The "no longer listed" page a posting its employer closed gets: state "gone", basis "employer" (B01). */
export function employerClosedStub(job, D) {
  return { id: job.id, path: D.postingPagePath(job.id), state: "gone", basis: "employer", job, title: job.title, company: job.company };
}

/** The page a posting past its employer's own stated end date gets (STRUCTURED-M1): state "gone", basis "employer-stated end". */
export function employerEndedStub(job, D) {
  return { id: job.id, path: D.postingPagePath(job.id), state: "gone", basis: "employer-stated end", job, title: job.title, company: job.company };
}

/**
 * WHY A LIVE POSTING PAGE CARRIES NO JOB MARKUP, as its ledger entry records
 * it (`markupWithheld`), or null when it carries its markup. "name" and
 * "country" are owner decision D7's carried pages; "switch" is every page
 * while the owner's STOP switch is off (B01).
 */
export function postingMarkupWithheld(page) {
  if (page.ld) return null;
  if (page.switchedOff) return "switch";
  if (page.unread) return "unread";
  return page.nameRefused ? "name" : "country";
}

/**
 * A LIVE PAGE WHOSE WORKDAY POSTING NOBODY READ AS OPEN (owner decision
 * 2026-11-19; askEmployersAbout's `unread`): the page stays, indexable, and
 * its JobPosting is withheld, with reason "unread" in its ledger entry. Any
 * other page comes back as it was.
 */
export function withUnreadWithheld(page, unread) {
  if (!unread || !page || !page.live || !page.ld) return page;
  return { ...page, ld: null, unread: true };
}

/**
 * GOOGLE FOR JOBS READINESS (get-found round 3, 2026-12-30): WHAT EVERY LIVE
 * POSTING PAGE WOULD CARRY THE DAY THE OWNER TURNS THE SWITCH BACK ON, read
 * back against src/components/jobs/posting-markup-guard.ts. Nothing here is
 * written to a page: while the switch is off the markup stays off, and the
 * pass reads only postingJsonLdShape's answer (`page.shape`).
 *
 * A page is counted as one the switch would mark up when its shape exists and
 * no other rule withholds it: a page this bake marks up (the switch on), or a
 * switched-off page that the unread-Workday rule would not withhold (`unread`,
 * askEmployersAbout). `entries` are the bake's {page, description, unread}.
 * Returns {live, marked, wouldMark, withheld, coverage, problems}, coverage
 * counted over the pages the switch would mark up.
 */
export function postingMarkupReadiness(entries, { D, SITE, now = new Date() }) {
  const out = { live: 0, marked: 0, wouldMark: 0, withheld: { name: 0, country: 0, unread: 0 }, coverage: {}, problems: [] };
  for (const { page, description, unread } of entries ?? []) {
    if (!page?.live) continue;
    out.live++;
    if (page.ld) out.marked++;
    // The unread-Workday rule holds on either side of the switch.
    const would = unread ? null : page.ld ?? (page.switchedOff && page.shape ? page.shape : null);
    if (!would) {
      if (unread && (page.ld || (page.switchedOff && page.shape))) out.withheld.unread++;
      else if (page.unread) out.withheld.unread++;
      else if (page.nameRefused) out.withheld.name++;
      else out.withheld.country++;
      continue;
    }
    out.wouldMark++;
    for (const [k, v] of Object.entries(D.jobPostingCoverage(would))) out.coverage[k] = (out.coverage[k] ?? 0) + (v ? 1 : 0);
    const wrong = D.jobPostingProblems(would, page.job, description, { site: SITE, now });
    if (wrong.length) out.problems.push({ path: page.path, wrong });
  }
  return out;
}

/** The readiness pass in one log line. */
export function postingMarkupReadinessLine(r, switchOn) {
  const cov = Object.entries(r.coverage).map(([k, n]) => `${k} ${n}`).join(", ");
  return `Google for Jobs readiness: ${r.live} live posting pages, ${switchOn ? `${r.marked} marked up` : "switch OFF, none marked up"}; ${r.wouldMark} would carry JobPosting with the switch on (withheld: ${r.withheld.unread} unread Workday, ${r.withheld.name} name, ${r.withheld.country} country); fields over those ${r.wouldMark}: ${cov || "none"}; ${r.problems.length} with a value the row did not state`;
}

/**
 * WHAT THE BAKE SAYS WHEN THE CHECK'S FILE IS TOO OLD TO WITHHOLD BY (review
 * of 2026-11-21): the sentence for its WARN line, or null when the file is
 * fresh or holds no line (no rule to switch off). `reads` is
 * employerStatedList's Map, read at `nowMs`.
 */
export function unreadRuleOffNotice(reads, nowMs, hours = OPEN_READ_FRESH_HOURS) {
  const { newest, fresh } = checkReadsFreshness(reads, nowMs, hours);
  if (fresh || newest === null) return null;
  const age = Math.round((nowMs - newest) / 3_600_000);
  return `the unread-Workday rule is OFF for this bake: the newest line in scripts/seo-seed/employer-stated.txt was read ${new Date(newest).toISOString().slice(0, 16)}Z, ${age} h before the bake and past the ${hours} h an open read counts for, so every Workday page keeps the job markup it had before the rule. Merge the daily closure check's newest proposal (branch posting-closure/next-publish) just before a publish to switch it back on.`;
}

/**
 * THE POSTING PAGE'S OWN SENTENCE ABOUT HOW IT WAS CHECKED (GEO-10). Every
 * page said only that it "was checked against the board when it was built";
 * where this bake's read of the employer's own hiring system answered open, it
 * says so, dated. `possessiveName` is possessive(nm), `read` the bake's answer.
 */
/**
 * TWO BOARD TOTALS READ TOGETHER AGREE (SEO audit 2026-11-18, GEO-5). One
 * publish printed 1,024,613 open roles on the Ghost Job Index (the stats
 * cache) beside 1,005,326 elsewhere (the facets snapshot): each stamped, each
 * literally true, and two board sizes for one moment to an answer engine.
 * Returns the warning, or null when the two agree within 1%, when either is
 * missing, or when they were not read within 30 minutes of each other (then
 * they measure two moments, and a difference is the board moving).
 */
export function boardTotalsWarning({ ghostTotal, ghostAt, boardTotal, boardAt, maxShare = 0.01, windowMs = 30 * 60_000 }) {
  const a = typeof ghostTotal === "number" && ghostTotal > 0 ? ghostTotal : null;
  const b = typeof boardTotal === "number" && boardTotal > 0 ? boardTotal : null;
  const ta = ghostAt == null ? NaN : typeof ghostAt === "number" ? ghostAt : Date.parse(String(ghostAt));
  const tb = boardAt == null ? NaN : typeof boardAt === "number" ? boardAt : Date.parse(String(boardAt));
  if (a === null || b === null || !Number.isFinite(ta) || !Number.isFinite(tb)) return null;
  if (Math.abs(ta - tb) > windowMs) return null;
  const share = Math.abs(a - b) / Math.max(a, b);
  if (share <= maxShare) return null;
  return `two board totals read ${Math.round(Math.abs(ta - tb) / 60_000)} min apart differ by ${(share * 100).toFixed(1)}%: the Ghost Job Index's ${a.toLocaleString("en-US")} open roles (stats cache, ${new Date(ta).toISOString()}) against ${b.toLocaleString("en-US")} (board facets, ${new Date(tb).toISOString()})`;
}

/**
 * WHAT THE LLMS FILES SAY THE GHOST JOB INDEX SHOWS, SECTION BY SECTION
 * (SEO audit 2026-11-18, GEO-4). They promised "how long postings stay up"
 * and "which employers are actively hiring", which the served page does not
 * print (the leaderboard is drawn after the page loads). Each clause is now
 * tied to the H2 the baked page prints for it.
 */
export const GHOST_LLMS_SECTIONS = Object.freeze([
  { clause: "how many roles are open and how old they are by the employer's own date", h2: "What the board holds right now" },
  // The React page's own heading since indexes round 5: the bake prints the browser's closure section.
  { clause: "the closure events its log recorded over 90 days", h2: "Do these companies take their roles down?" },
  { clause: "how far behind the re-check of each company's feed runs", h2: "How far behind the re-check rotation is" },
]);
export const GHOST_LLMS_CLAUSE = `${GHOST_LLMS_SECTIONS.slice(0, -1).map((x) => x.clause).join(", ")}, and ${GHOST_LLMS_SECTIONS[GHOST_LLMS_SECTIONS.length - 1].clause}`;
/** The sections GHOST_LLMS_SECTIONS names whose H2 the baked page's figures do not carry. */
export function ghostSectionsMissing(html) {
  const text = String(html ?? "");
  return GHOST_LLMS_SECTIONS.filter((x) => !text.includes(`>${x.h2}</h2>`)).map((x) => x.h2);
}

/** The benchmarks page's description with no figures to state. */
export const BENCHMARK_DESCRIPTION_FALLBACK = "Real ATS score benchmarks from our scan log: the overall median and quartiles, per-industry distributions and experience-level medians, not folklore thresholds.";
/**
 * THE BENCHMARKS DESCRIPTION LEADS WITH ITS MEDIAN (SEO audit 2026-11-18,
 * GEO-8): "Median ATS score 55 (middle half 45-58) across 190 scans, as of
 * <date>", the figures the page's short answer prints, under 160 characters;
 * the static description when the figures are missing.
 */
export function benchmarkDescription(o, asOf) {
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const [median, p25, p75, n] = [num(o?.median), num(o?.p25), num(o?.p75), num(o?.n)];
  if (median === null || p25 === null || p75 === null || !n) return BENCHMARK_DESCRIPTION_FALLBACK;
  const day = typeof asOf === "string" && /^\d{4}-\d{2}-\d{2}/.test(asOf) ? asOf.slice(0, 10) : null;
  const lead = `Median ATS score ${median} (middle half ${p25}-${p75}) across ${n.toLocaleString("en-US")} real resume scans${day ? `, as of ${day}` : ""}.`;
  const tail = " Per-industry and experience-level benchmarks, not folklore thresholds.";
  return (lead + tail).length <= 160 ? lead + tail : lead;
}

/**
 * THE ONE-STEP ADD TO CLAUDE LINK, IN THE BYTES A CRAWLER READS (SEO audit
 * 2026-11-18, GEO-12; owner yes). Claude's documented install link opens its
 * custom-connector dialog with the name and the address filled in; the person
 * still confirms. Printed only while MCP_ADD_TO_CLAUDE_LIVE is on, and only
 * with an address; the manual steps stay below it.
 */
export function addToClaudeLinkHtml({ live, href, name, esc }) {
  if (!live || !href) return "";
  return `<p class="text-sm mb-2"><a href="${esc(href)}" class="text-primary underline font-semibold">Add to Claude</a>: opens Claude's custom-connector dialog with ${esc(name)} and its address filled in; you confirm it there. The steps below do the same by hand.</p>`;
}
export function addToClaudeLlms(href) {
  return href ? ` Add to Claude in one step: ${href} opens Claude's custom-connector dialog with the name and the address filled in; you confirm it there.` : "";
}
/** llms.txt with the Add to Claude sentence once, after the server address's sentence; none when `add` is empty. */
export function withAddToClaudeLine(lt, add) {
  const out = String(lt).replace(/ Add to Claude in one step: \S+ opens Claude's custom-connector dialog with the name and the address filled in; you confirm it there\./g, "");
  return add ? out.replace(/(MCP server address \(Streamable HTTP\): \S+ — registry name [^.\s]+(?:\.[^.\s]+)*\.)/, (m) => `${m}${add}`) : out;
}

/**
 * THE LICENCE THE PUBLISHED FIGURES CARRY, SAID WHERE A PERSON CITES THEM
 * (SEO audit 2026-11-18, GEO-6). CC BY 4.0 rode only in the Dataset markup;
 * the visible "How to cite" lines and the llms-full citation policy now say
 * it too. Nothing is said until the owner sets a licence.
 */
export function citeLicenceHtml(licence) {
  return licence ? ` Figures on this page: <a href="${licence}" rel="license">CC BY 4.0</a>.` : "";
}
export function citeLicenceText(licence) {
  return licence ? ` The figures on the data pages (the Ghost Job Index, pay transparency, entry-level and hiring-trends pages and the ATS score benchmarks) are published under CC BY 4.0 (${licence}); bulk data through the API is licensed separately.` : "";
}

/**
 * THE ROLES A FIELD LANDER NAMES (SEO audit 2026-11-18, OPP-2): the field's
 * FIELD_ROLES names in their own order, each with the first baked posting
 * page (newest first) whose title names the role as whole words; a name with
 * no such page is left out. At most 8, with no counts.
 */
export function landerRoleLinks(roles, postings, most = 8) {
  const words = (t) => ` ${String(t ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
  const newestFirst = [...postings].filter((p) => p && p.path && p.title)
    .sort((a, b) => String(b.postedAt ?? "").localeCompare(String(a.postedAt ?? "")));
  const out = [];
  const used = new Set();
  for (const role of roles) {
    const want = words(role);
    if (want.trim() === "") continue;
    const p = newestFirst.find((x) => !used.has(x.path) && words(x.title).includes(want));
    if (!p) continue;
    used.add(p.path);
    out.push({ role, path: p.path });
    if (out.length >= most) break;
  }
  return out;
}

/**
 * THE OTHER BAKED POSTINGS A POSTING PAGE LINKS (SEO audit 2026-11-18,
 * CONTENT-N2): up to three other live pages, the same employer's first and
 * then the same field's, newest first within each (ties by path); never the
 * page itself, never one twice. A posting with neither an employer token nor
 * a field links none.
 */
export function relatedPostingLinks(self, live, most = 3) {
  const others = (Array.isArray(live) ? live : []).filter((p) => p && p.path && p.title && p.path !== self?.path);
  const newest = (a, b) => String(b.postedAt ?? "").localeCompare(String(a.postedAt ?? "")) || String(a.path).localeCompare(String(b.path));
  const sameEmployer = self?.token ? others.filter((p) => p.token === self.token).sort(newest) : [];
  const sameField = self?.category ? others.filter((p) => p.category === self.category && !(self.token && p.token === self.token)).sort(newest) : [];
  return [...sameEmployer, ...sameField].slice(0, most);
}

export function postingCheckedClause(possessiveName, read, today) {
  return read === "open"
    ? `this page was built ${today}, when the posting was open on ${possessiveName} own hiring system`
    : `this page was checked against the board when it was built, ${today}`;
}

/**
 * THE 25-SCAN FLOOR COVERS EVERY BAND (S14X-193), as ScoreStudy applies it.
 * From 20261112195000 get_public_scan_insights holds back every score band
 * under the floor, counts the scans it held back (histogram_hidden_n) and
 * answers pct_80_plus null under 25 such scans; an answer from before it
 * published every band, so the bake holds those back itself.
 */
export const SCAN_FLOOR = 25;
export function scoreBandsOverFloor(ins) {
  const floor = ins?.band_floor ?? SCAN_FLOOR;
  const histogram = Array.isArray(ins?.histogram) ? ins.histogram : [];
  const shown = histogram.filter((h) => h.n >= floor);
  const hidden = (ins?.histogram_hidden_n ?? 0) + histogram.filter((h) => h.n < floor).reduce((s, h) => s + h.n, 0);
  const o = ins?.overall;
  const pct80 =
    o?.pct_80_plus == null ? null
    : ins.band_floor != null ? o.pct_80_plus
    : Math.round((o.pct_80_plus * o.n) / 100) >= floor ? o.pct_80_plus
    : null;
  return { floor, shown, hidden, pct80 };
}

// Importable for its pure functions (the guard renders a template through
// composeHtml) and RUN only as a script — the rule load-oflc-lca.mjs uses.
// The vite plugin invokes `node scripts/prerender-seo.mjs`, which is main.
// Both sides are resolved to their REAL path: an absolute argv through a
// symlinked checkout would otherwise compare unequal to import.meta.url,
// the bake would silently not run, and the build would exit green with an
// SPA-only dist (reviewed 2026-09-27).
export const isMainModule = (argv1, moduleUrl) => {
  try { return realpathSync(resolve(argv1)) === realpathSync(fileURLToPath(moduleUrl)); } catch { return false; }
};
const isMain = Boolean(process.argv[1]) && isMainModule(process.argv[1], import.meta.url);

if (isMain) try {
  // ---- Bundle the pure-data modules for Node import ----
  // Under PRERENDER_OUT the entry and its bundle live in that directory, with
  // every import made absolute, so a test bake writes nothing into scripts/.
  if (OUT) { mkdirSync(OUT, { recursive: true }); mkdirSync(publicOut, { recursive: true }); }
  const entry = OUT ? join(OUT, ".prerender-data-entry.ts") : join(root, "scripts", ".prerender-data-entry.ts");
  const entryImports = (text) => (OUT ? text.replace(/from "\.\.\//g, `from "${root.replace(/\\/g, "/")}/`) : text);
  writeFileSync(entry, entryImports(`
export { INDUSTRY_KEYWORDS, SUB_INDUSTRY_TAXONOMY } from "../supabase/functions/free-keyword-scan/industry-detection";
export { ONET_EXPECTATIONS } from "../supabase/functions/free-keyword-scan/onet-expectations";
export { onetForRole } from "../src/lib/onet-match";
export { roleListCopy } from "../src/lib/role-page-copy";
export { ROLE_PAGES, rolesForIndustry, indexableRolesForIndustry, siblingRolePages } from "../src/data/roles";
export { displayKeyword, industryLabel, inSentence, withArticle } from "../src/lib/seo/display-case";
export { descriptionKeywords, esIndustryKeywordsHead, industryKeywordsHead, roleKeywordsHead } from "../src/lib/seo/keyword-pages";
export { TOOL_LANDINGS } from "../src/data/tool-landings";
export { SCAN_RESULTS_WITHIN_SECONDS } from "../src/config/scan-timing";
export { COMPETITORS, competitorWords } from "../src/data/competitors";
export { FIELD_ROLES } from "../src/data/field-roles";
export { FIELD_SEARCHED_FIRST, fieldHeadRoles } from "../src/data/field-search-roles";
export { cityBoardHead, demandHubBoardHead, fieldBoardHead, fieldCityBoardHead, jobsBoardHead, jobsBoardPhrase } from "../src/lib/seo/board-heads";
export { CITY_PAGES, CITY_PAGE_EN, CITY_PAGE_READS, CITY_PAGE_READS_PER_CITY, CITY_PAGE_MIN_OPENINGS, CITY_PAGE_MIN_ROWS, cityAnswerUnfiltered, cityCountText, cityFieldPairs, cityFieldSearchHref, cityPageBakedScript, cityPageFacetBody, cityPageForMetro, cityPageKey, cityPageListBody, cityPageRouteArmed, cityPageSearchHref, cityPageSiblings, cityPageState, cityReadFrom, cityReadOrder, nextCityCache } from "../src/data/city-pages";
export { CITY_PAGE_MAX_AGE_DAYS, cityZipOnlyPlace } from "../src/data/city-pages";
export { TOWN_PAGES, TOWN_PAGE_EN, TOWN_PAGE_READS, TOWN_PAGE_READS_PER_TOWN, TOWN_PAGE_MAX_SHARED, townPageBakedScript, townPageKey, townPageRouteArmed, townPageSiblings, townPageState, townPagePrintable, townPagesOf, townSharedWithMetro } from "../src/data/town-pages";
export { CITY_HUB_PAGES, CITY_HUB_HUBS, CITY_HUB_EN, CITY_HUB_COMMON_EN, CITY_HUB_READS, CITY_HUB_READS_PER_PAGE, CITY_HUB_MIN_OPENINGS, CITY_HUB_MIN_ROWS, CITY_HUB_MIN_EMPLOYERS, CITY_HUB_MAX_SHARED, cityHubAnswerUnfiltered, cityHubCommonKey, cityHubKey, cityHubListBody, cityHubPageBakedScript, cityHubPagePrintable, cityHubPagesOfCity, cityHubPagesOfHub, cityHubReadFrom, cityHubRouteArmed, cityHubSameCity, cityHubSameHub, cityHubStates } from "../src/data/city-hub-pages";
export { parseZipTable } from "../src/lib/zip-place/index";
export { PLACES as ZIP_PLACE_NAMES, ZIPS as ZIP_PLACE_ZIPS } from "../src/lib/zip-place/us-zip-places";
export { FIELD_CITY_PAIRS, FIELD_CITY_READS, FIELD_CITY_MIN_OPENINGS, FIELD_CITY_MIN_ROWS, fieldCityBoardBody, fieldCityPairForPosting, fieldCityPlace, postingFieldCityScript, fieldCityReadFrom, fieldCityBakedScript, fieldCityReadOrder, fieldCityRouteArmed, fieldCitySearchHref, fieldCitySiblings, fieldCityState, nextFieldCityCache } from "../src/data/field-city-landers";
export { DEMAND_HUBS, DEMAND_HUB_READS, DEMAND_HUB_MIN_OPENINGS, DEMAND_HUB_MIN_ROWS, DEMAND_HUB_EN, DEMAND_HUB_COMMON_EN, SECOND_CHANCE_EMPLOYER_NAMES, SECOND_CHANCE_LIST, demandHubAnswerUnfiltered, demandHubBakedScript, demandHubBoardBody, demandHubCommonKey, demandHubCountText, demandHubKey, demandHubReadFrom, demandHubRouteArmed, demandHubSiblings, demandHubState, nextDemandHubCache } from "../src/data/demand-hubs";
export { DEMAND_EMPLOYER_TOKENS, DEMAND_EMPLOYER_MIN_OPEN, DEMAND_EMPLOYER_CAP } from "../src/data/demand-employers";
export { BOARD_CATEGORY_SLUGS, INDUSTRY_TO_CATEGORY } from "../src/lib/job-board-categories";
export { BOARD_CATEGORY_LABELS } from "../src/lib/board-category-labels";
export { relatedIndustries } from "../src/lib/seo/related-industries";
export { VENDORS, atsGuideCountSentence } from "../src/data/ats-vendors";
export { ES_INDUSTRIES, isSpanish, esIndustryTerms, capitalizeFirst } from "../src/data/es-industries";
export { SCREENER_NOTES } from "../src/data/screener-notes";
export { GUIDES, GUIDES_INDEX_DESCRIPTION, GUIDES_INDEX_TITLE, GUIDES_INTRO, GUIDE_ARTICLE_IMAGE_PATH, guideGrounding } from "../src/data/guides";
export { buildIndustryFaqs } from "../src/data/industry-faqs";
export { COUNTRY_STANDARDS } from "../supabase/functions/free-keyword-scan/country-standards";
export { COUNTRY_SLUGS, CV_LOCALES, EN_TEMPLATE, fill, hreflangCluster } from "../src/data/cv-standards-content";
export { getAllProducts, PASS, SUBSCRIPTIONS, PRODUCTS } from "../src/config/products";
export { PRO_SUMMARY, PRO_PERK_ITEMS } from "../src/config/pro-perks";
export { pricingJsonLd } from "../src/lib/pricing-offer";
export { llmsSaleLines, llmsPriceLines, withLlmsPriceBlock } from "../src/components/pricing/llms-lines";
export { AFFILIATE_PRO_FIRST_MONTH_CENTS, formatUsd } from "../src/config/affiliate-commission";
export { ALL_BOARD_SOURCES } from "../src/config/ats-vendors";
export { publicApiBase, mcpServerUrl } from "../src/config/public-endpoints";
export { cvFill, cvStandardsFaqs } from "../src/lib/cv-country-phrase";
export { collidedBoards } from "../src/lib/board-collisions";
export { countryCodeOfName } from "../src/components/jobs/posting-page";
export { localityProblem, postingRemoteBasis, postingRequisitionIdentity, postingText, postingLanguage, postingCountryMismatch, postingValidThrough, remoteLocationNamesAPlace } from "../src/components/jobs/posting-page";
export { changelog } from "../src/data/changelog";
export { SCAN_ATS_SYSTEMS, SCORE_AI_BAND, SCORE_AUDIT_PARTS, VENDOR_CHECK_SYSTEMS } from "../src/config/score-method";
export { SCAN_CHECK_COUNT } from "../src/config/scan-checks";
export { PRIVACY_LAST_UPDATED, SELLER, SELLER_CONTACT_EMAIL, TERMS_LAST_UPDATED, sellerIdentity, sellerParty } from "../src/config/seller";
export { default as EN_LOCALE } from "../src/i18n/locales/en.json";
export { VERIFY_ON_VIEW_AFTER_HOURS } from "../src/lib/seo/source-copy";
export { default as EN_CHANGELOG } from "../src/i18n/changelog/en.json";
export { TEMP_RESUME_HOURS, REPORT_CACHE_DAYS, AI_CACHE_MAX_HOURS, SHARED_ANALYSIS_DAYS, PRIVACY_EMAIL } from "../src/lib/resume-retention";
export { MCP_PRIVACY_ROWS } from "../src/config/mcp-privacy";
export { termsFacts } from "../src/lib/terms-facts";
export { BOARD_SOURCE_LIST, SERVING_SOURCE_LIST, SERVING_SOURCES, DORMANT_SOURCES, servingSourceSummary } from "../src/config/ats-vendors";
export { MCP_TOOLS, MCP_HOSTS, MCP_READ_TOOLS, MCP_PAID_TOOLS, MCP_TIER_BADGE, MCP_FIT_ALLOWANCE, MCP_APPLY_TOOLS, MCP_ANON_TOOLS, MCP_ANON_TOOL_NAMES, MCP_ANON_CAPS, MCP_FREE_KEY_DAILY_QUOTA, MCP_PROMPTS, MCP_RESOURCES } from "../src/config/mcp-tools";
export { MCP_MORE_HOSTS, MCP_TROUBLESHOOTING, troubleFix, MCP_SIGN_IN_NEUTRAL, MCP_SERVER_ADDRESS_NOTE, MCP_ADDRESS_GLOSS, MCP_NEEDS_ACCOUNT_LINE, MCP_WITHHELD_NOTE, MCP_INSTALL_REPO_URL, MCP_REGISTRY_ENTRY_URL, MCP_TEST_QUERY, MCP_SIGN_IN_META_KEY, stepSegments, curlInitialize, andList } from "../src/config/mcp-tools";
export { MCP_PAGE_HOSTS, MCP_OFF_PAGE_HOSTS, MCP_OTHER_AGENTS_LINE, MCP_COPY_THE_PROMPT } from "../src/config/mcp-tools";
export { MCP_FORMS_ALLOWANCE, MCP_CONNECTOR_NAME, MCP_ADD_TO_CLAUDE_LIVE, claudeInstallLink } from "../src/config/mcp-tools";
export { formVendorPhrase, MCP_FORM_VENDORS_ON_CHATGPT } from "../src/config/mcp-tools";
export { applyYourselfBakeHtml } from "../src/components/agents/apply-yourself-copy";
export { FREE_KEY_RATE_PER_MIN } from "../src/config/free-key-limits";
export { BOARD_FRESH_WINDOW_DAYS, POSTING_LD_TAG_ID, POSTING_PATH_PREFIX, isPostingLive, jdParagraphs, postingEmployer, postingIdFromPath, postingIdentity, postingJsonLd, postingPageDescription, postingPageDescriptionAvoiding, postingPagePath, postingPageTitle, postingPageTitleAvoiding, postingPathParts, postingPostedSentence } from "../src/components/jobs/posting-page";
export { ldEmploymentType, postingJsonLdShape, postingEmploymentTypeLine } from "../src/components/jobs/posting-page";
export { jdTextOnce, openApplicationTitle, postingMarkupTitle, postingSameJob, postingTitleText } from "../src/components/jobs/posting-page";
export { JOB_POSTING_MARKUP } from "../src/config/seo-switches";
export { jobPostingCoverage, jobPostingProblems } from "../src/components/jobs/posting-markup-guard";
export { boardName, employerName, isCodeShapedName, isUnreviewedTenantName, possessive } from "../src/lib/company-display";
export { systemLabel } from "../src/lib/listing/apply-url";
export { publicSourceLabel } from "../src/lib/public-source-label";
export { FRESH_FENCE_DAYS } from "../src/lib/hiring-trends-trust";
export { POSTING_MIN_DESCRIPTION, postingDescribedEnough, postingMarkupGate, postingNameVerdict } from "../src/components/jobs/posting-page";
export { isCollidedToken } from "../src/lib/board-collisions";
export { FEDERAL_LISTING_RESULT_CAP, isFederalListingBoard } from "../src/lib/company/lander-model";
export { hiringLine, growthRowsByToken, HIRING_LINE_GROWTH_MIN_RATE_PCT } from "../src/lib/company/hiring-line";
export { default as EN_COMPANY_SHARD } from "../src/i18n/shards/company/en.json";
export { COMPANY_LETTER_SLUGS, COMPANY_LETTER_PAGE_MIN, COMPANIES_INLINE_MAX, COMPANIES_LETTER_PREVIEW, companyLetterPath, companyLetterOf, companyLetterLabel, companyLetterCopy, companyLetterBakedScript, groupCompaniesByLetter } from "../src/lib/company/letters";
export { default as EN_HOME_SHARD } from "../src/i18n/shards/home/en.json";
export { default as EN_PRICING_SHARD } from "../src/i18n/shards/pricing/en.json";
export { pricingJsonLd as hpPricingJsonLd } from "../src/components/pricing/pricing-jsonld";
export { pricingMetaKeys } from "../src/components/pricing/pricing-meta";
export { resolveSaleGates, GATE_TEXT_KEY } from "../src/components/pricing/sale-gates";
export { limitGroups } from "../src/components/pricing/limit-groups";
export { visibleProPerks } from "../src/components/pricing/pro-perks-mirror";
export { FREE_SCANS_PER_DAY as PLAN_FREE_SCANS_PER_DAY, SIGNED_IN_SCANS_PER_DAY as PLAN_SIGNED_IN_SCANS_PER_DAY, WRITING as PLAN_WRITING, FULL_ANALYSIS_PRICE_USD, PRO_PRICE_USD, BUILDER_PRICE_USD, BUILDER_PROPOSED_PER_DAY, FREE_KEY_DAILY_QUOTA as PLAN_FREE_KEY_DAILY_QUOTA, MCP_FIT_FREE_PER_DAY as PLAN_FIT_FREE_PER_DAY, MCP_FIT_FULL_PER_DAY as PLAN_FIT_FULL_PER_DAY, WITHHELD_SOURCES as PLAN_WITHHELD_SOURCES, WITHHELD_SOURCE_NAMES as PLAN_WITHHELD_SOURCE_NAMES, FREE_REPORT_DAYS, FULL_ANALYSIS_LINK_DAYS, LIMITS_AS_OF } from "../src/components/pricing/plan-facts";
export { saleGates, homePlanRows } from "../src/lib/home/sale-gates";
export { HOME_FIELD_SLUGS, fieldPath, ALL_FIELDS_PATH } from "../src/lib/home/fields";
export { scannerAddressScript } from "../src/lib/scanner-address";
export { APP_FOOTER_LINKS, BAKED_FOOTER_LINKS, BAKED_HEADER_LINKS, DATA_PAGE_LINKS, siteLinkLabel } from "../src/lib/site-links";
export { FOOTER_CITY_DATA_ID, FOOTER_CITY_MAX, footerCityLinks, footerCitiesScript } from "../src/lib/footer-cities";
export { sourcesTable, namedSystems, aiReach } from "../src/lib/home/board-figures";
export { HOME_FREE_SCANS_PER_DAY, HOME_SIGNED_IN_SCANS_PER_DAY, HOME_SCAN_SECONDS, HOME_RESUME_TEXT_HOURS, HOME_FREE_REPORT_DAYS, HOME_PAID_REPORT_DAYS, HOME_FULL_ANALYSIS_USD, HOME_PRO_USD_PER_MONTH, HOME_PRO_WRITING_PER_DAY, HOME_PRO_WRITING_PER_MONTH } from "../src/lib/home/facts";
export { HOME_ROWS_WINDOW_DAYS, homeStripRows } from "../src/lib/home/rows";
export { TRY_CHIP_REL, TRY_CHIPS } from "../src/lib/home/search";
export { HOME_H1_CLASS, HOME_SUB_CLASS } from "../src/lib/home/hero-classes";
export { parseVendorCounts } from "../src/lib/home/vendor-counts";
export { utcStamp, andList as homeAndList } from "../src/lib/home/stamps";
export { count as fmtCount, money as fmtMoney, date as fmtDate } from "../src/lib/format";
export { studyBasisLine, studyFaqs } from "../src/lib/score-study";
export { FREE_SCANS_PER_DAY as SCAN_FREE_PER_DAY, SIGNED_IN_SCANS_PER_DAY as SCAN_SIGNED_IN_PER_DAY } from "../src/config/scan-allowance";
export { fieldWeeks } from "../src/lib/field-weeks";
export { docsHubBakePage, docsMcpBakePage } from "../src/data/mcp-docs/bake";
export { PAY_STUDY_LATEST, PAY_STUDY_EDITIONS, payStudyHtml, payStudyDatasetLd } from "../src/lib/studies/pay-transparency-study";
export { default as DATA_STUDY_EN } from "../src/i18n/shards/data-study/en.json";
export { PAY_LAWS_LATEST, PAY_LAWS_EDITIONS, PAY_PLACE_READINGS, payLawsHtml, payLawsDatasetLd } from "../src/lib/studies/pay-laws-study";
export { LISTING_AGE_LATEST, LISTING_AGE_EDITIONS, LISTING_AGE_BAND_READINGS, listingAgeHtml, listingAgeDatasetLd } from "../src/lib/studies/listing-age-study";
export { ENTRY_SHARE_LATEST, ENTRY_SHARE_EDITIONS, ENTRY_BAND_READINGS, entryShareHtml, entryShareDatasetLd } from "../src/lib/studies/entry-share-study";
// Round 25: one llms.txt dataset line per study, naming its newest edition.
export { withStudyLlmsLines } from "../src/lib/studies/study-llms";
`));
  const bundle = OUT ? join(OUT, ".prerender-data.mjs") : join(root, "scripts", ".prerender-data.mjs");
  execSync(`npx esbuild "${entry}" --bundle --format=esm --outfile="${bundle}" --log-level=error`, { cwd: root, stdio: "inherit" });
  const D = await import(bundle + `?t=${Date.now()}`);
  // The main locale's t(key, default, vars), for the heads the bake and React
  // build with one builder (src/lib/seo/board-heads.ts): the English value of
  // `key` in en.json, else the default, with {{var}} filled verbatim.
  const enT = (key, defaultValue, vars = {}) => {
    const found = String(key).split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), D.EN_LOCALE);
    const template = typeof found === "string" ? found : defaultValue;
    return String(template).replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k) => (vars && vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : all));
  };
  // EVERY BOARD READ THIS BAKE MAKES IS COUNTED HERE: the facets rung, the
  // posting pool, every carried re-check and every new posting (rule 6 of
  // the posting rule below) share boardBudget; the employer pages' listings
  // have LANDER_OPENINGS_READS of their own, so neither can starve the
  // other. The build server has one day row at the board's build cap
  // (job-board/anon-budget.ts BUILD_DAILY_CAP), sized at twice the busiest
  // day of bakes times this total.
  //
  // THE "<FIELD> JOBS IN <CITY>" PAGES' SHARE (get-found round 5): 721 plus
  // FIELD_CITY_READS (29, src/data/field-city-landers.ts), so the posting
  // block and the company listings keep exactly the reads they had. 750 is
  // the most the build cap allows at its busiest day of bakes (twice 10 x 750
  // = 15,000, held by every-caller-that-reads-the-board-names-its-budget).
  //
  // THE DEMAND HUBS' SHARE (get-found round 6): DEMAND_HUB_READS (5, one per
  // hub, src/data/demand-hubs.ts), taken from the field x city share (29 ->
  // 24), so the ceiling stays 750 and 24 x 3 = 72 still re-reads every pair
  // within three bakes.
  //
  // THE CITY PAGES' SHARE (get-found round 16): CITY_PAGE_READS (16: 8 cities
  // a bake, each one list read and one field-count read, src/data/
  // city-pages.ts), taken from the posting block's share (621 -> 605), so the
  // ceiling stays 750. Round 17 widened the cities to 58 and the share to 40
  // (20 cities a bake, every city within three bakes): 605 -> 581.
  //
  // THE TOWN PAGES' SHARE (get-found round 19): TOWN_PAGE_READS (12: 6 towns
  // a bake, each one list read and one field-count read, src/data/
  // town-pages.ts; all 12 towns within two bakes), taken from the posting
  // block's share (581 -> 569), so the ceiling stays 750.
  //
  // THE CITY x HUB PAGES' SHARE (get-found round 20): CITY_HUB_READS (13: half
  // the 26 pairs a bake, each one list read, src/data/city-hub-pages.ts; every
  // pair within two bakes), taken from the posting block's share (569 -> 556),
  // so the ceiling stays 750.
  const BAKE_BOARD_CALL_BUDGET = 750;
  const boardBudget = callBudget(BAKE_BOARD_CALL_BUDGET - LANDER_OPENINGS_READS - D.FIELD_CITY_READS - D.DEMAND_HUB_READS - D.CITY_PAGE_READS - D.TOWN_PAGE_READS - D.CITY_HUB_READS);
  const fieldCityBudget = callBudget(D.FIELD_CITY_READS);
  const demandHubBudget = callBudget(D.DEMAND_HUB_READS);
  const cityPageBudget = callBudget(D.CITY_PAGE_READS);
  const townPageBudget = callBudget(D.TOWN_PAGE_READS);
  const cityHubBudget = callBudget(D.CITY_HUB_READS);
  const openingsBudget = callBudget(LANDER_OPENINGS_READS);
  // The employer pages' one batched growth read (readLanderGrowth) is taken
  // from boardBudget HERE, before the posting block can spend it, so it is
  // inside the same ceiling and never starved by it; a bake whose budget is
  // already gone holds none, and every page then prints no growth sentence.
  const growthBudget = callBudget(boardBudget.take() ? 1 : 0);
  const TODAY = new Date().toISOString().slice(0, 10);
  // A 429 FROM THE BOARD IN ANY BLOCK IS HEARD BY THE BLOCKS AFTER IT (get-found
  // round 17): the board said no to this build address, and no later block
  // asks again in the same bake (no client is switched). Each block that reads
  // the board before the city pages marks it; the city block asks nothing once
  // it is marked.
  const boardRefusal = { by: null };
  const noteBoardStatus = (status, by) => { if (status === 429 && !boardRefusal.by) boardRefusal.by = by; };

  // ---- What the LIVE site published last time ----
  //
  // The previous publish's sitemap and the ledger it served beside it: the
  // posting pages it wrote and what became of them, and each page's content
  // fingerprint with the date that content last changed. A hosted build never
  // commits what it writes, so the committed copies are only the fallback for
  // a build that cannot reach the site (SEO report 2026-10-08, F2a and S3).
  const fetchText = async (url) => {
    if (OFFLINE) return null;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": "resumebooster-prerender" } });
      return r.ok ? await r.text() : null;
    } catch { return null; }
  };
  const liveSitemap = await fetchText(`${SITE}/sitemap.xml`);
  const liveLedgerText = await fetchText(`${SITE}${PRERENDER_LEDGER_PATH}`);
  let ledgerIn = null;
  try { ledgerIn = liveLedgerText ? JSON.parse(liveLedgerText) : null; } catch { ledgerIn = null; }
  if (!ledgerIn || typeof ledgerIn !== "object") {
    // AN OFFLINE BAKE MAY READ A SEEDED COPY (get-found round 7): the crawl
    // graph test hands it the committed ledger plus stored board reads, so the
    // pages that depend on a read are written as the live reads left them,
    // and the committed file is never rewritten to get there. Offline only: a
    // real bake never reads it.
    const seeded = OFFLINE && process.env.PRERENDER_LEDGER_IN ? resolve(process.env.PRERENDER_LEDGER_IN) : null;
    try { ledgerIn = JSON.parse(readFileSync(seeded ?? join(root, "public", PRERENDER_LEDGER_PATH.slice(1)), "utf8")); } catch { ledgerIn = null; }
  }
  // The listing cache is packed in the ledger (round 15): expand it once here,
  // so every reader below sees the rows the bake read.
  // It is written under its own key, `openingsPacked`, so a bake on older
  // code (a revert, a branch cut before round 15) finds no `openings` and
  // re-reads, rather than misreading packed rows (review M1). No bake
  // writes both; a seeded `openings` (the tests' fixtures) wins.
  if (ledgerIn && typeof ledgerIn === "object") {
    const packed = ledgerIn.openingsPacked && typeof ledgerIn.openingsPacked === "object" ? ledgerIn.openingsPacked : null;
    const plain = ledgerIn.openings && typeof ledgerIn.openings === "object" ? ledgerIn.openings : null;
    if (packed || plain) ledgerIn = { ...ledgerIn, openings: unpackOpeningsCache(plain ?? packed) };
  }
  const ledgerSource = liveLedgerText && ledgerIn ? "live" : ledgerIn ? "committed" : "none";
  const priorPages = ledgerIn && ledgerIn.pages && typeof ledgerIn.pages === "object" ? ledgerIn.pages : {};
  // THE FREE KEY'S TWO NUMBERS, SPELLED ONCE. The rate and the quota were
  // typed here three times and on the page twice — a fifth spelling of two
  // migration constants, and false for a pass holder. Every sentence
  // below that states the free key's limits reads this, and the pass clause
  // rides with it because the row is what api_key_check enforces.
  // The pass clause that rode here is gone with the pass (the apply pivot,
  // 2026-10-11): the crawler copy sells nothing retired.
  // The server's name in the official MCP registry (listed since 2026-09-18).
  // No served page named it (SEO report 2026-10-08), so an agent or a person
  // searching the registry could not tie the listing to this site.
  const MCP_REGISTRY_NAME = "work.resumebooster/jobs";
  // THE TWO ADDRESSES A MACHINE NEEDS (SEO-014, SEO-015), DECLARED HERE, above
  // every read of them (the temporal-dead-zone rule: a const read before its
  // line throws, and the never-throw policy then ships every later page as the
  // homepage shell). Neither llms file named the MCP server's address, and no
  // crawler page named the data API's host; /agents, /data-api, the /v1 pages
  // and both llms files print these and only these.
  const PROJECT_URL = (() => {
    let t = "";
    try { t = readFileSync(join(root, ".env"), "utf8"); } catch { /* hosted builders inject process.env */ }
    return process.env.VITE_SUPABASE_URL || (t.match(/^VITE_SUPABASE_URL=(.*)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, "") || null;
  })();
  const MCP_URL = D.mcpServerUrl(PROJECT_URL);
  const API_BASE = D.publicApiBase(PROJECT_URL);
  // THE LICENSE THE PUBLISHED NUMBERS ARE OFFERED UNDER: Creative Commons
  // Attribution 4.0, the owner's option for SEO-F24 (SEO-044 recommended it).
  // It covers the aggregate figures the five data pages publish, not the
  // postings the API serves, whose terms /data-api states. Declared up here
  // because the research page's Dataset reads it before the four data pages do.
  const DATA_LICENSE = "https://creativecommons.org/licenses/by/4.0/";
  /** The day /research/ats-score-benchmarks first shipped (e39dc448), its Article's datePublished. */
  const RESEARCH_PUBLISHED = "2026-07-06";
  const FREE_KEY_RATE_SENTENCE = `${D.FREE_KEY_RATE_PER_MIN} requests a minute and ${D.MCP_FREE_KEY_DAILY_QUOTA.toLocaleString("en-US")} calls a day per key`;

  // ---- Live benchmark numbers for llms-full.txt (GEO: AI engines cite
  // numbers with provenance). Graceful skip offline/CI — the build never
  // blocks on the network. ----
  let insights = null;
  let boardFacets = null;
  // WHERE THE CORPUS FIGURES CAME FROM, because one consumer must refuse the
  // fallback. Everything the bake renders is regenerated every run, so a
  // snapshot-sourced count is merely stale for a day. public/llms.txt is not
  // like that: it is CHECKED IN and SERVED, and the rewrite below overwrites it
  // in place. Rewriting a committed, served claim from the last successful
  // bake's numbers lets the figure ratchet DOWN with nothing to pull it back —
  // the claim stays literally true ("N+"), so no guard fires, and the file the
  // whole point of which was to stop being stale silently goes stale in the
  // other direction. Live read or no rewrite.
  let facetsSource = null;
  /** When the facets answered (GEO-5), or the instant their payload states. */
  let FACETS_READ_AT = null;
  // THE DAY THE COUNTS THIS BAKE PRINTS WERE TAKEN. A live read is today's; a
  // snapshot-fed build is the day that snapshot was written, and the /explore
  // document says which — a count printed to a crawler with no date basis is
  // the same defect as one printed to a reader with none.
  let facetsSavedAt = null;
  try {
    // Local builds read .env; CI/hosted builders inject process.env instead.
    let envText = "";
    try { envText = readFileSync(join(root, ".env"), "utf8"); } catch { /* no .env on hosted builders */ }
    const grab = (k) => OFFLINE ? undefined : process.env[k] || (envText.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1]?.trim().replace(/^["']|["']$/g, "");
    const supaUrl = grab("VITE_SUPABASE_URL");
    const supaKey = grab("VITE_SUPABASE_PUBLISHABLE_KEY");
    if (supaUrl && supaKey) {
      const r = await fetch(`${supaUrl}/rest/v1/rpc/get_public_scan_insights`, {
        method: "POST",
        headers: { apikey: supaKey, Authorization: `Bearer ${supaKey}`, "Content-Type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(8000),
      });
      if (r.ok) insights = await r.json();
      // Retry + shape-validate: the facets RPC is heavy over 160k+ rows and
      // occasionally returns a transient error body or times out cold. Company
      // landing pages depend on companiesFacet, so accept only a real payload and
      // give it a few tries before falling back to countless landers.
      // 5 spaced tries: since the cold-rotation throughput bump the DB has
      // busier windows, and this RPC flaked twice in one day at 3 tries (the
      // sitemap ratchet caught both — this makes the flake rare again).
      for (let attempt = 0; attempt < 5 && !boardFacets; attempt++) {
        try {
          if (attempt) await new Promise((r) => setTimeout(r, 3500));
          const fr = await fetch(`${supaUrl}/rest/v1/rpc/get_job_board_facets`, {
            method: "POST",
            headers: { apikey: supaKey, Authorization: `Bearer ${supaKey}`, "Content-Type": "application/json" },
            body: "{}",
            signal: AbortSignal.timeout(20000),
          });
          if (fr.ok) {
            const j = await fr.json();
            if (j && typeof j.total === "number" && Array.isArray(j.companiesFacet)) { boardFacets = j; facetsSource = "rpc"; FACETS_READ_AT = Date.now(); }
          }
        } catch { /* retry; offline/slow build ships landers with fallback counts */ }
      }
    }
  } catch { /* offline build — llms-full ships without the live-numbers section */ }

  // ---- Facets resilience ladder (2026-07-25 incident) ----
  // The get_job_board_facets RPC is a heavy live query; during a busy
  // maintenance window it failed all 5 tries ON THE HOSTED BUILDER and the
  // publish shipped ZERO company pages — 500 sitemap URLs served the home
  // shell. Two fallbacks, tried in order:
  //   1. The board FUNCTION's list response — the same facets, served from
  //      the meta cache production traffic reads all day. Cheap and warm.
  //   2. The committed snapshot of the last successful bake — counts are
  //      that bake's measurements (the lander copy already says counts are
  //      as-of-last-build).
  // Every successful live fetch refreshes the snapshot, trimmed to what the
  // pages actually consume.
  try {
    const envText2 = (() => { try { return readFileSync(join(root, ".env"), "utf8"); } catch { return ""; } })();
    const grab2 = (k) => OFFLINE ? undefined : process.env[k] || (envText2.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1]?.trim().replace(/^["']|["']$/g, "");
    const supaUrl2 = grab2("VITE_SUPABASE_URL");
    const supaKey2 = grab2("VITE_SUPABASE_PUBLISHABLE_KEY");
    if (!boardFacets && supaUrl2 && supaKey2 && boardBudget.take()) {
      const fr = await fetch(`${supaUrl2}/functions/v1/job-board`, {
        method: "POST",
        // The bake is one build-server address making ~721 board calls: it
        // declares itself so the board judges that address's one day row
        // against the build cap, not a browser's (job-board/anon-budget.ts).
        headers: { apikey: supaKey2, Authorization: `Bearer ${supaKey2}`, "Content-Type": "application/json", "x-rb-budget": "build" },
        body: JSON.stringify({ action: "list", limit: 1, includeFacets: true }),
        signal: AbortSignal.timeout(15000),
      });
      noteBoardStatus(fr.status, "the board facets read");
      if (fr.ok) {
        const j = await fr.json();
        // A HEAD THAT CARRIES NO NUMBER AT ALL IS NOT A USABLE RUNG.
        //
        // facetHead stopped emitting `count` when `open` shipped (see
        // job-board/index.ts), so during the deploy window — migration not yet
        // applied, a carried-facets pass, or simply before the next rotation
        // finishes — these rows carry NEITHER field. Taken as boardFacets that
        // produces the two worst outcomes this ladder exists to prevent: the
        // lander gate below has no number to select on and admits NOBODY (zero
        // company pages, the 2026-07-25 incident), and the snapshot refresh
        // then overwrites 600 good entries with an empty list, so the NEXT
        // build fails its `length > 100` check too and the sitemap ratchet
        // aborts the publish.
        //
        // So this rung is taken only when the pass actually measured open
        // roles. Otherwise fall through to the committed snapshot, which
        // carries the last good bake's numbers and produces count-free landers
        // — stale selection beats no pages.
        const rung2Numbered = Array.isArray(j?.companies)
          && j.companies.some((c) => typeof c?.open === "number");
        if (j && typeof j.totalAllCompanies === "number" && Array.isArray(j.companies) && j.companies.length > 100 && rung2Numbered) {
          boardFacets = {
            // L4-03: the list's totalAllCompanies is the SERVABLE count (the
            // board's coverage.open) and trackedTotal the corpus. Each goes
            // under its own key, so the reader below never takes one for the
            // other.
            openTotal: j.totalAllCompanies,
            total: typeof j.trackedTotal === "number" ? j.trackedTotal : null,
            // The board function's facet head carries `open` per entry (the
            // servable count) and no `count` at all since the 20260909214000
            // deploy — see facetHead in job-board/index.ts. Carried through
            // unchanged so openOf() below finds it on the entry.
            companiesFacet: j.companies,
            companiesCount: typeof j.companiesCount === "number" ? j.companiesCount : j.companies.length,
            companiesOpenCount: typeof j.companiesOpenCount === "number" ? j.companiesOpenCount : undefined,
            categoriesFacet: j.categories ?? {},
          };
          facetsSource = "board-function";
          FACETS_READ_AT = Date.now();
          console.log("[prerender-seo] facets RPC unavailable — using the board function's cached facets");
        } else if (j && Array.isArray(j.companies) && j.companies.length > 100 && !rung2Numbered) {
          console.log("[prerender-seo] board function answered but its facet pass carried no servable per-employer count — falling through to the committed snapshot rather than building count-free selection from nothing");
        }
      }
    }
  } catch { /* fall through to the snapshot */ }
  const FACETS_SNAPSHOT = join(root, "scripts", "board-facets-snapshot.json");
  if (!boardFacets) {
    try {
      const snap = JSON.parse(readFileSync(FACETS_SNAPSHOT, "utf8"));
      if (snap && (typeof snap.openTotal === "number" || typeof snap.total === "number") && Array.isArray(snap.companiesFacet) && snap.companiesFacet.length > 100) {
        boardFacets = snap;
        facetsSource = "snapshot";
        facetsSavedAt = typeof snap.savedAt === "string" ? snap.savedAt : null;
        console.log(`[prerender-seo] live facets unreachable — committed snapshot from ${snap.savedAt} (counts are that bake's measurements)`);
      }
    } catch { /* no snapshot yet — pages fall back to countless copy, sitemap ratchet guards */ }
  } else {
    try {
      // THE SNAPSHOT HAS TO CARRY THE SERVABLE NUMBER, or a build that falls
      // back to it publishes 500 landers whose counts it cannot reproduce.
      // `open` rides each trimmed entry; the ranking that decides WHICH boards are
      // kept is the same one the landers use, so the snapshot holds the top
      // employers by open roles rather than by raw catalog size.
      const snapOpen = boardFacets.companiesOpen && typeof boardFacets.companiesOpen === "object"
        ? boardFacets.companiesOpen
        : null;
      const snapOpenOf = (c) =>
        typeof c?.open === "number" ? c.open : (snapOpen ? (snapOpen[c?.token] ?? 0) : null);
      const trimmed = [...(boardFacets.companiesFacet ?? [])]
        .filter((c) => c && (typeof c.count === "number" || typeof snapOpenOf(c) === "number"))
        .sort((a, b) => (snapOpenOf(b) ?? b.count ?? 0) - (snapOpenOf(a) ?? a.count ?? 0))
        // The growth tier's whole rank (get-found round 13) with room: a
        // snapshot-fed bake can choose no board the snapshot left out.
        .slice(0, LANDER_GROWTH_MAX + 400)
        .map((c) => {
          const o = snapOpenOf(c);
          // `count` RIDES ALONG AND IS NEVER PRINTED. It is the SELECTION
          // fallback the gate below names (c.count >= 8) for a build that can
          // reach neither the servable map nor a per-entry `open`; the lander
          // body, title and A-Z row all key on `open` and stay silent without
          // it. Dropping it here would have made a snapshot-fed build select
          // nobody, which is zero landers rather than count-free ones.
          return {
            token: c.token,
            name: c.name,
            ...(typeof c.count === "number" ? { count: c.count } : {}),
            ...(typeof o === "number" ? { open: o } : {}),
          };
        });
      // A SNAPSHOT WRITE IS A DESTRUCTIVE PATH — it replaces the committed
      // fallback for every future build that cannot reach the board, and the
      // next one loads it only if it holds more than 100 entries. Writing a
      // short (or empty) list therefore does not degrade one bake, it disarms
      // the ladder: boardFacets goes null, the company pages vanish and the
      // sitemap ratchet aborts the publish. So the write happens only when the
      // new list is at least as usable as the one it overwrites.
      if (trimmed.length <= 100) {
        console.log(`[prerender-seo] facet read produced only ${trimmed.length} usable company entries — keeping the committed snapshot rather than overwriting it`);
      } else if (!OUT) writeFileSync(FACETS_SNAPSHOT, JSON.stringify({
        // L4-03: BOTH numbers, each by its own name. The snapshot used to keep
        // only `total` (the TRACKED corpus since the RPC changed shape), and
        // the reader, finding no openTotal, took it for the servable count: a
        // snapshot-fed bake would have printed 800,000+ over ~713k served.
        total: boardFacets.total,
        ...(typeof boardFacets.openTotal === "number" ? { openTotal: boardFacets.openTotal } : {}),
        companiesCount: typeof boardFacets.companiesCount === "number"
          ? boardFacets.companiesCount
          : (Array.isArray(boardFacets.companiesFacet) ? boardFacets.companiesFacet.length : null),
        // Written only when measured. A snapshot that invented a 0 here would
        // put "0 company job boards" into next build's copy.
        ...(typeof boardFacets.companiesOpenCount === "number"
          ? { companiesOpenCount: boardFacets.companiesOpenCount }
          : {}),
        categoriesFacet: boardFacets.categoriesFacet ?? {},
        companiesFacet: trimmed,
        savedAt: new Date().toISOString().slice(0, 10),
      }));
    } catch { /* snapshot refresh is best-effort */ }
  }

  // ---- The four data pages' own figures (/ghost-job-index, /entry-level-index,
  // /hiring-trends, /pay-transparency) ----
  //
  // MEASURED 2026-09-22 and reproduced 2026-09-23 with a Googlebot UA: those
  // four documents served 1,035-1,334 characters of body text and ZERO
  // statistics. Every number on them hydrates client-side, so a crawler, an
  // AI engine, a reader with JS off and a preview card all got the explainer
  // and none of the measurements the pages exist to publish -- on four URLs
  // that are in sitemap.xml and are linked from llms.txt as the live slice of
  // the dataset. /explore already reads its facets at build time and prints
  // them; these four just never used the machinery.
  //
  // Read exactly the way /explore's facets are read: the SAME cached RPCs the
  // React pages call (get_stats_cache at :27, get_transparency_cache at :37,
  // get_freshness_stats off the 15-minute rollup), anon key, short timeouts,
  // every failure swallowed. A build that cannot reach the board prints the
  // pages' prose with no figures and SAYS it could not read them -- the same
  // rule /explore applies to its field counts. No snapshot fallback here on
  // purpose: these are stated as measurements of a moment, each carrying the
  // payload's own computed_at, and a count re-served from an old bake under a
  // fresh basis line would be the stale-claim defect this build is fixing.
  let statsCache = null;
  let transparencyCache = null;
  let freshnessRow = null;
  let auditRow = null;
  let cronRows = null;
  try {
    const envText4 = (() => { try { return readFileSync(join(root, ".env"), "utf8"); } catch { return ""; } })();
    const grab4 = (k) => OFFLINE ? undefined : process.env[k] || (envText4.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1]?.trim().replace(/^["']|["']$/g, "");
    const supaUrl4 = grab4("VITE_SUPABASE_URL");
    const supaKey4 = grab4("VITE_SUPABASE_PUBLISHABLE_KEY");
    if (supaUrl4 && supaKey4) {
      const rpc4 = async (fn, ms) => {
        try {
          const r = await fetch(`${supaUrl4}/rest/v1/rpc/${fn}`, {
            method: "POST",
            headers: { apikey: supaKey4, Authorization: `Bearer ${supaKey4}`, "Content-Type": "application/json" },
            body: "{}",
            signal: AbortSignal.timeout(ms),
          });
          return r.ok ? await r.json() : null;
        } catch { return null; }
      };
      // SHAPE-VALIDATED, never truthiness: every one of these rows is NULL
      // before its first cron refresh, and `typeof null === "object"` would
      // put null into the builder and print "null" at a reader.
      const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
      const sc = await rpc4("get_stats_cache", 15000);
      if (isObj(sc)) statsCache = sc;
      const tc = await rpc4("get_transparency_cache", 15000);
      if (isObj(tc)) transparencyCache = tc;
      const fr4 = await rpc4("get_freshness_stats", 20000);
      if (Array.isArray(fr4) && isObj(fr4[0])) freshnessRow = fr4[0];
      // The daily self-audit the Ghost Job Index reports (S2): the same
      // cached blob the React page reads.
      const au4 = await rpc4("get_audit_result", 10000);
      if (isObj(au4)) auditRow = au4;
      // THE SCHEDULES THE CADENCE WORDS DESCRIBE, read from pg_cron itself
      // (NB-32): the migrations that re-time a job can sit unapplied while the
      // code that describes them ships, so the words follow the schedule the
      // database runs, and DATA_PAGE_CADENCE only when this read fails.
      const cr4 = await rpc4("get_cron_health", 10000);
      if (Array.isArray(cr4)) cronRows = cr4;
    }
  } catch { /* offline build -- the four data pages ship their count-free copy */ }
  console.log(`[prerender-seo] data-page figures: stats_cache ${statsCache ? "read" : "UNREAD"}, transparency_cache ${transparencyCache ? "read" : "UNREAD"}, freshness ${freshnessRow ? "read" : "UNREAD"}, audit ${auditRow ? "read" : "UNREAD"}`);

  // >>> DATA-PAGE FIGURE BUILDER START
  //
  // EVERYTHING BETWEEN THESE TWO MARKERS IS SELF-CONTAINED ON PURPOSE. It
  // declares its own helpers, reads nothing from the closure around it, and
  // touches no network or filesystem, so the guard
  // src/test/a-data-page-that-serves-no-number-is-an-empty-page.test.ts can
  // slice this exact source out of this exact file and RUN it against
  // fixtures. A guard that only read the file as text would pass over a
  // builder that had stopped emitting numbers -- which is the state these four
  // pages were in for months, under a sitemap that listed them and an llms.txt
  // that pointed AI engines at them as the public slice of the dataset.
  //
  // Keep it pure. The moment something in here reaches for `boardFacets`, `D`
  // or `esc`, the slice stops evaluating and the guard fails loudly, which is
  // the intended failure -- not a reason to loosen the guard.

  // HOW OFTEN EACH FIGURE IS RECOMPUTED, in the words the pages publish.
  // Keyed by the pg_cron job name that does it, because the phrase is a claim
  // about a schedule that lives in a migration, and a claim that lives in a
  // different runtime from the thing it describes goes false silently. The
  // guard reads the LAST migration scheduling each job name, parses the cron
  // expression and checks the phrase against it, so re-timing a job fails the
  // build rather than quietly making four public sentences wrong.
  // How far above the closure record's own average week a single week may
  // read before this build refuses to publish it. Two, because a genuine week
  // really can run hot against a 90-day average; anything past that is not a
  // week of employer takedowns. This comment used to say the record's average
  // DAY, and so did the sentence a held week prints -- a rule seven times
  // stricter than the arithmetic below, which every printed week broke.
  const CLOSURE_WEEK_PLAUSIBILITY = 2;
  // The window closed_90d counts over. observed_days is the age of the whole
  // closure ledger, which is no longer pruned, so past 90 days it outgrows the
  // count it divides; uncapped, the ceiling sinks a little every day after
  // the ledger's 90th (one average week, not two, at 180 days deep).
  const CLOSURE_RECORD_WINDOW_DAYS = 90;

  // WHETHER A WEEK'S TAKEDOWN COUNT MAY BE PRINTED, mirrored rule for rule
  // from src/lib/hiring-trends-trust.ts, which the React page imports. This
  // builder cannot import it -- the guard slices this region out and runs it
  // alone -- so a-week-of-takedowns-cannot-outnumber-its-own-quarter.test.ts
  // runs both over one grid of inputs and fails on any disagreement. In order,
  // the first that fires decides: a count that is not a finite non-negative
  // number is unreadable; a count above CLOSURE_WEEK_PLAUSIBILITY times the
  // 90-day record's average week (closed_90d over observed_days capped at
  // CLOSURE_RECORD_WINDOW_DAYS, times seven) exceeds the record; a row whose
  // flagged count (the batches our collector doubted, which the SQL now
  // excludes) outnumbers what it admitted is a week about our crawler, not
  // employers.
  // An old row with no flagged count is judged by the ceiling alone.
  function closureWeekVerdict(week, ghost) {
    const count = (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
    const closed = count(week && week.closed);
    const flagged = count(week && week.closed_flagged);
    const total = count(ghost && ghost.closed_90d);
    const days = count(ghost && ghost.observed_days);
    const ceiling = total !== null && days !== null && days > 0 ? (total / Math.min(days, CLOSURE_RECORD_WINDOW_DAYS)) * 7 * CLOSURE_WEEK_PLAUSIBILITY : null;
    if (closed === null) return { state: "held", reason: "unreadable", closed, flagged, ceiling };
    if (ceiling !== null && closed > ceiling) return { state: "held", reason: "exceeds_record", closed, flagged, ceiling };
    if (flagged !== null && flagged > closed) return { state: "held", reason: "flagged_majority", closed, flagged, ceiling };
    return { state: "published", closed, flagged, ceiling };
  }

  // Each sentence is the schedule the newest migration gives its job, read
  // by a test from cron.schedule and cron.alter_job alike: the cost wave
  // (20261109121000, 20261109122000) moved the rollup to every 30 minutes and
  // the ghost stats to once an hour, at :15, before the hourly cache copies them.
  const DATA_PAGE_CADENCE = {
    "refresh-ghost-stats": "recomputed once an hour",
    "refresh-stats-cache": "recomputed once an hour",
    "transparency-cache-hourly": "recomputed once an hour",
    "job-board-stats-rollup": "recomputed every 30 minutes",
  };

  /**
   * The figures the four data pages publish, as HTML fragments.
   *
   * Every group is all-or-nothing against its own payload: a group whose
   * source did not answer emits the UNREAD sentence instead of numbers, so a
   * partially reachable build publishes what it measured and says what it did
   * not. Nothing here rounds, estimates or carries a figure over from another
   * read -- the pages' whole argument is that a job number you cannot source
   * is not a number.
   */
  function dataPageFigures(P) {
    // THE WORDS FOLLOW THE SCHEDULE THE DATABASE RUNS (NB-32): a job's live
    // pg_cron expression, when the build read one and it is an hourly-or-
    // faster pattern these words can say; otherwise the constant above.
    const cadencePhrase = (expr) => {
      const f = String(expr ?? "").trim().split(/\s+/);
      if (f.length !== 5 || f.slice(1).some((x) => x !== "*")) return null;
      const step = /^\*\/(\d+)$/.exec(f[0]);
      if (step) return `recomputed every ${step[1]} minutes`;
      if (!/^\d+(,\d+)*$/.test(f[0])) return null;
      const n = f[0].split(",").length;
      return n === 1 ? "recomputed once an hour" : n === 2 ? "recomputed twice an hour" : `recomputed ${n} times an hour`;
    };
    const C = { ...DATA_PAGE_CADENCE };
    for (const r of Array.isArray(P.cron) ? P.cron : []) {
      const job = r && typeof r.ch_jobname === "string" ? r.ch_jobname : null;
      const live = job && job in C && r.ch_active !== false ? cadencePhrase(r.ch_schedule) : null;
      if (live) C[job] = live;
    }
    const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
    const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const fmt = (v) => (num(v) === null ? null : Number(v).toLocaleString("en-US"));
    const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    // THE DAY THE FIGURE WAS TAKEN, from the payload's own stamp and from
    // nowhere else. A build date would be a different fact wearing this one's
    // clothes: the cron can stall (it stalled 4.3 days on 2026-08-07 while a
    // tile still said "right now") and the bake would go on printing today.
    const asOf = (v) => {
      if (typeof v !== "string") return null;
      const d = new Date(v);
      return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 16).replace("T", " ") + " UTC" : null;
    };
    // The payload's own stamp as an ISO instant, for the Dataset markup's dateModified.
    const isoOf = (v) => {
      if (typeof v !== "string") return null;
      const d = new Date(v);
      return Number.isFinite(d.getTime()) ? d.toISOString() : null;
    };
    const UNREAD = "This build could not read the board's own measurements, so this page states no figure rather than one it cannot source. The live page reads them when it opens in a browser.";
    const unread = () => ({ html: `<p class="text-sm text-muted-foreground mb-8">${UNREAD}</p>`, desc: null, read: false });
    /** A figure list plus the one sentence that says what it counts, when it was taken and how often it moves. */
    const group = (heading, rows, basis) => {
      const usable = rows.filter((r) => r && r.value !== null && r.value !== undefined);
      if (usable.length === 0) return "";
      return `<section class="mb-8"><h2 class="text-xl font-bold mb-3">${heading}</h2>`
        + `<ul class="space-y-1.5 text-sm">${usable.map((r) => `<li><b class="text-foreground">${r.value}</b> — ${r.label}</li>`).join("")}</ul>`
        + `<p class="text-xs text-muted-foreground mt-3">${basis}</p></section>`;
    };
    const table = (heading, head, rows, basis, attrs = "") => {
      if (rows.length === 0) return "";
      return `<section class="mb-8"${attrs}><h2 class="text-xl font-bold mb-3">${heading}</h2>`
        + `<table class="w-full text-sm"><thead><tr>${head.map((h) => `<th class="text-left py-1 pr-3 font-medium">${h}</th>`).join("")}</tr></thead>`
        + `<tbody>${rows.map((cells) => `<tr>${cells.map((c) => `<td class="py-1 pr-3">${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`
        + `<p class="text-xs text-muted-foreground mt-3">${basis}</p></section>`;
    };
    const pct = (n, d) => (num(n) !== null && num(d) !== null && d > 0 ? Math.round((100 * n) / d) : null);
    // NAMES AND LINKS COME IN WITH THE PAYLOAD (SEO report 2026-10-08, F1, F2b
    // and the raw field codes): the employer's own name, a link only to a page
    // that exists, and the field's printed label, "other" included. A caller
    // that passes none gets the stored spellings and the live board's address.
    const companyName = typeof P.companyName === "function" ? P.companyName : (_t, stored) => String(stored ?? "");
    // The vendor's own name for a hiring system ("UKG", not "ukg"), as the
    // homepage's sources table prints it (B02).
    const systemName = typeof P.systemName === "function" ? P.systemName : (source) => String(source ?? "");
    const companyHref = typeof P.companyHref === "function"
      ? P.companyHref
      : (token, query) => `/jobs?company=${encodeURIComponent(String(token ?? ""))}${query ? `&${query}` : ""}`;
    const fieldLabel = typeof P.fieldLabel === "function" ? P.fieldLabel : (slug) => String(slug).replace(/_/g, " ");
    // CONTENT-N2 (SEO audit 2026-11-18): a field a table names links its
    // lander when the board has one (P.fieldHref), in the bytes a crawler reads.
    const fieldHref = typeof P.fieldHref === "function" ? P.fieldHref : () => null;
    // THE TWO WEEKS THE FIELD ROWS COUNT (DS-1.29), by the rule /hiring-trends
    // labels them with in the browser (src/lib/field-weeks.ts), handed in by
    // the caller. A caller that hands in none gets no weeks, and so no change.
    const fieldWeeks = typeof P.fieldWeeks === "function" ? P.fieldWeeks : () => null;
    const fieldCell = (slug) => {
      const href = fieldHref(slug);
      return href ? `<a href="${esc(href)}">${esc(fieldLabel(slug))}</a>` : esc(fieldLabel(slug));
    };
    // RANKED UNDER A SYSTEM CODE (SEO audit 2026-11-18, GEO-11): leaderboard
    // rows printed "Shusa", "Bne" and "Lapoflove", the boards' own codes. A
    // row whose printed name is still its board's code (the rule a new
    // posting page is refused by, with its allowlist of real one-word names)
    // is left out of the ranking until the names stream names it, and the
    // bake says which at the WARN tier.
    const codeNamed = typeof P.codeNamed === "function" ? P.codeNamed : () => false;
    const codeNamedRows = Array.isArray(P.codeNamedSeen) ? P.codeNamedSeen : [];
    const codeNamedRow = (c, page) => {
      const printed = companyName(c.company_token, c.company);
      if (!codeNamed(c.company_token, printed)) return false;
      codeNamedRows.push(`${page}: ${printed} (${c.company_token})`);
      return true;
    };
    // ---- /ghost-job-index and /entry-level-index: the browser's words ----
    //
    // THE CRAWLER'S PAGES SAY WHAT THE BROWSER'S SAY, IN THE BROWSER'S WORDS
    // (indexes round 5, 2027-01-01; owner 01-01, "Yes translate now"), as
    // round 4 did for /hiring-trends. Until this round both builders printed
    // their own English figure lists beside React pages with other sentences.
    // Every sentence here is now a ghostIndex.* / entryLevelIndex.* key handed
    // in by the caller (P.indexCopy, one locale's bundle) in the order the
    // React page prints it, and every number is written in P.indexLocale. The
    // served pages are built from en.json; the test
    // indexes-r05-0101/the-baked-indexes-say-what-the-browser-says builds all
    // nine locales and holds each to the React page in that language. The
    // measured-at lines (with the live cron's cadence), the two section
    // headings the llms files name, and the re-check's interval are the
    // bake's own, marked data-bake-only.
    const IL = typeof P.indexLocale === "string" && P.indexLocale ? P.indexLocale : "en-US";
    const ICOPY = isObj(P.indexCopy) ? P.indexCopy : {};
    // i18next's {{name}} interpolation over one namespaced key; the result is
    // escaped as a whole, then the key's own tags (<b>, <g>, <em>, <browse>)
    // are turned back into markup, as the React page's Trans reads them.
    const IT = (key, vars) => {
      const [ns, k] = key.split(".");
      const raw = isObj(ICOPY[ns]) && typeof ICOPY[ns][k] === "string" ? ICOPY[ns][k] : key;
      return esc(String(raw).replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, n) => (vars && vars[n] !== undefined && vars[n] !== null ? String(vars[n]) : "")))
        .replace(/&lt;(\/?)(b|em)&gt;/g, (_m, close, tag) => `<${close}${tag}>`)
        .replace(/&lt;g&gt;/g, '<b class="text-success">').replace(/&lt;\/g&gt;/g, "</b>")
        .replace(/&lt;browse&gt;/g, '<a href="/jobs?experience=entry">').replace(/&lt;\/browse&gt;/g, "</a>");
    };
    // The plain text of a key (for a value handed into another key).
    const IP = (key, vars) => IT(key, vars).replace(/<[^>]+>/g, "");
    // src/lib/trends-copy.ts, mirrored (this builder imports nothing).
    const IN = (v) => (num(v) === null ? "—" : Number(v).toLocaleString(IL));
    const IPCT = (n) => new Intl.NumberFormat(IL, { style: "percent", maximumFractionDigits: 0 }).format(n / 100).replace(/-/g, "\u2212");
    const IDATE = (at) => new Date(at).toLocaleDateString(IL, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    // The cadence phrase in the served language (the hiringTrends.cadence* keys round 4 added).
    const cadenceWords = (c) => {
      const T2 = isObj(ICOPY.hiringTrends) ? ICOPY.hiringTrends : {};
      const sub = (s, n) => String(s).replace(/\{\{\s*n\s*\}\}/g, n);
      const every = /^recomputed every (\d+) minutes$/.exec(c);
      const times = /^recomputed (\d+) times an hour$/.exec(c);
      if (c === "recomputed once an hour" && T2.cadenceOnceAnHour) return T2.cadenceOnceAnHour;
      if (c === "recomputed twice an hour" && T2.cadenceTwiceAnHour) return T2.cadenceTwiceAnHour;
      if (every && T2.cadenceEveryMinutes) return sub(T2.cadenceEveryMinutes, IN(Number(every[1])));
      if (times && T2.cadenceTimesAnHour) return sub(T2.cadenceTimesAnHour, IN(Number(times[1])));
      return c;
    };
    const sources = typeof P.sourceList === "string" ? P.sourceList : "";
    const tail = isObj(ICOPY.boardSource) && typeof ICOPY.boardSource.tailNoOld === "string" ? ICOPY.boardSource.tailNoOld : "";
    const indexFieldLabel = (slug) => {
      const cats = isObj(ICOPY.jobsPage) && isObj(ICOPY.jobsPage.categories) ? ICOPY.jobsPage.categories : null;
      if (slug === "other" && isObj(ICOPY.hiringTrends) && ICOPY.hiringTrends.fieldOther) return ICOPY.hiringTrends.fieldOther;
      return cats && typeof cats[slug] === "string" ? cats[slug] : fieldLabel(slug);
    };
    const recheckHours = num(P.recheckHours) ?? 6;
    const unreadIndex = (ns) => ({ html: `<p class="text-sm text-muted-foreground mb-8">${IT(`${ns}.bakeUnread`)}</p>`, desc: null, read: false });

    // ---- /ghost-job-index ----
    const ghost = (() => {
      const g = isObj(P.stats?.ghost_stats) ? P.stats.ghost_stats : null;
      const f = isObj(P.freshness) ? P.freshness : null;
      const intro = `<p data-ghost-intro="">${IT("ghostIndex.intro")}</p><p data-ghost-counted="" class="text-xs text-muted-foreground mb-8">${IT("ghostIndex.counted", { sources, tail })}</p>`;
      // The method box, How we measure and the links are the page's own words and hold no figure.
      const a = isObj(P.audit) ? P.audit : null;
      const aAt = a && typeof a.at === "string" && Number.isFinite(new Date(a.at).getTime()) ? a.at : null;
      // THE RUN'S AGE WHEN IT IS NO LONGER DAILY (SEO-F07): P.now is the build's clock; with none, no age.
      const aAgeH = aAt && num(P.now) !== null ? (P.now - new Date(aAt).getTime()) / 3_600_000 : null;
      const aStale = aAgeH !== null && aAgeH > 36;
      const howLead = !aAt || aAgeH === null ? IP("ghostIndex.howAccuracyLeadUnknown")
        : aStale ? IP("ghostIndex.howAccuracyLeadStale", { latest: IDATE(aAt) }) : IP("ghostIndex.howAccuracyLeadDaily");
      const how = `<section data-ghost-how="" class="mb-8"><h2 class="text-xl font-bold mb-3">${IT("ghostIndex.howSummary")}</h2><dl>`
        + [["howOpenTerm", "howOpenMethod", { systems: typeof P.sourceSummary === "string" ? P.sourceSummary : sources, notCopied: isObj(ICOPY.boardSource) ? ICOPY.boardSource.notCopied : "" }],
          ["howCapTerm", "howCapMethod", {}], ["howMedianTerm", "howMedianMethod", {}], ["fillTerm", "fillMethod", {}],
          ["howAccuracyTerm", "howAccuracyMethod", { lead: howLead }], ["howFreshTerm", "howFreshMethod", {}]]
          .map(([x, y, v]) => `<dt class="font-semibold">${IT(`ghostIndex.${x}`)}</dt><dd class="text-sm text-muted-foreground">${IT(`ghostIndex.${y}`, v)}</dd>`).join("")
        + `</dl></section>`;
      const sentence = isObj(ICOPY.boardSource) && typeof ICOPY.boardSource.sentence === "string" ? esc(ICOPY.boardSource.sentence) : "";
      const method = `<section class="mb-8"><h2 data-ghost-method-title="" class="text-xl font-bold mb-3">${IT("ghostIndex.methodLink")}</h2>`
        + `<ul data-ghost-method="">${[sentence, IT("ghostIndex.methodCap"), IT("ghostIndex.methodRemoval"), IT("ghostIndex.methodRecheck", { hours: recheckHours })].map((x) => `<li>· ${x}</li>`).join("")}</ul>`
        + `<p data-ghost-links=""><a href="/jobs">${IT("ghostIndex.linkBoard")}</a> · <a href="/entry-level-index">${IT("ghostIndex.linkEntry")}</a> · <a href="/hiring-trends">${IT("ghostIndex.linkTrends")}</a></p></section>`;
      // The page's own prose rides beside the figures as lead (the intro)
      // and tail (How we measure, the method, the links): it holds no figure,
      // and an unread build prints it around the UNREAD sentence alone.
      if (!g && !f) return { ...unreadIndex("ghostIndex"), lead: intro, tail: how + method };
      const gAt = g ? asOf(g.computed_at) : null;
      // THE GHOST FIGURES ARE DATED BY THEIR OWN PART, AND SAY WHEN THEY WERE
      // CARRIED (S14X-160): the cache names 'ghost_stats' when it copied the
      // part from an earlier run, and the part itself (from 20261112194000)
      // names the pieces its writer could not recompute -- the React page's
      // ghostStatsStamp, mirrored.
      const gParts = g && Array.isArray(g.stale_parts) ? g.stale_parts.map((x) => String(x)) : [];
      const gCarried = Boolean(g) && ((Array.isArray(P.stats?.stale_parts) && P.stats.stale_parts.includes("ghost_stats")) || gParts.length > 0);
      const PART_KEYS = { counts: "ghostIndex.partCounts", median_days_open: "ghostIndex.partMedian", closures: "ghostIndex.partClosures" };
      // The React page's fallback, mirrored: the pre-rename column when the current one is absent.
      const span = g ? (num(g.observed_days) ?? num(g.tracking_days)) : null;
      const coverage = g ? num(g.posted_coverage_pct) : null;
      const gAgeH = g && typeof g.computed_at === "string" && num(P.now) !== null ? (P.now - new Date(g.computed_at).getTime()) / 3_600_000 : null;
      // THE FOUR TILES, as the React page draws them: "right now" only off a
      // figure under three hours old and not carried; the window value as it
      // stands ("30 days", re-pointed by window-90 W3); the coverage share with
      // one decimal, floored, so 99.5 never prints as an absolute.
      const tile = (v, l) => `<div><div data-v="" class="text-2xl font-bold">${v}</div><div data-l="" class="text-xs text-muted-foreground">${l}</div></div>`;
      const pct1 = (n) => new Intl.NumberFormat(IL, { style: "percent", maximumFractionDigits: 1 }).format(Math.floor(n * 10) / 1000);
      const stock = g
        ? `<section data-bake-stock="" class="mb-8"><h2 data-bake-only="" class="text-xl font-bold mb-3">${IT("ghostIndex.bakeStockTitle")}</h2>`
          + `<div data-ghost-tiles="" class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">`
          + tile(IN(g.total_open), (gAgeH !== null && gAgeH >= 3) || (gCarried && gAt) ? IT("ghostIndex.tileOpenAsOf", { when: gAt }) : IT("ghostIndex.tileOpenNow"))
          + tile(IN(g.total_company_names), IT("ghostIndex.tileEmployers"))
          // capTileHard only: the browser's capTileWithReading points at the
          // field table's day-30 lines, which the bake does not print.
          + tile(IT("ghostIndex.tileCapValue"), IT("ghostIndex.capTileHard"))
          + tile(num(g.median_days_open) !== null ? IT("ghostIndex.tileMedianValue", { n: IN(g.median_days_open) }) : "—",
              coverage !== null ? IT("ghostIndex.tileMedianCoverage", { pct: pct1(coverage) }) : IT("ghostIndex.tileMedianNoCoverage"))
          + `</div>`
          + (gCarried ? `<p data-ghost-stats-carried="" class="text-xs text-muted-foreground">${IT(`ghostIndex.${gParts.length ? "carriedParts" : "carriedAll"}${gAt ? "When" : ""}`, {
              parts: gParts.map((x) => (PART_KEYS[x] ? IP(PART_KEYS[x]) : x)).join(", "), when: gAt,
            })}</p>` : "")
          + `<p data-bake-only="" class="text-xs text-muted-foreground">${IT("ghostIndex.bakeBasis", { when: gAt ?? "—", cadence: cadenceWords(C["refresh-ghost-stats"]) })}</p></section>`
        : "";
      // HOW FAR BEHIND THE RE-CHECK ROTATION IS: the React page's sentence,
      // under the heading the llms files name. WHAT THE DENOMINATOR COUNTS
      // (S14X-194): boards holding a live posting, at the rollup's own stamp.
      const fAt = f ? asOf(f.computed_at) : null;
      const fresh = f && num(f.p50_min) !== null
        ? `<section class="mb-8"><h2 data-bake-only="" class="text-xl font-bold mb-3">${IT("ghostIndex.bakeFreshTitle")}</h2>`
          + `<p data-ghost-freshness="">${IT(`ghostIndex.freshness${fAt ? "" : "AtLoad"}${num(f.p95_min) !== null ? "P95" : ""}`, {
              when: fAt, boards: IN(f.boards), p50: IN(Math.round(f.p50_min)),
              p95: num(f.p95_min) !== null ? (f.p95_min / 60).toLocaleString(IL, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "",
            })}</p>`
          + `<p data-bake-only="" class="text-xs text-muted-foreground">${IT("ghostIndex.bakeBasis", { when: fAt ?? "—", cadence: cadenceWords(C["job-board-stats-rollup"]) })}</p></section>`
        : "";
      // THE DAILY RE-CHECK, DATED, from the audit blob and nowhere else (S2),
      // in the React page's sentences (GhostJobIndex.tsx auditLeadParts,
      // mirrored). The percentage is over the probes that decided. THE SAMPLE
      // SIZE, ITS 95% INTERVAL AND THE WEIGHTING RULE (SEO-009) are the bake's
      // own line: the Wilson score interval is computed here (this region runs
      // alone in its guard, so it imports nothing).
      const aDecided = a ? (num(a.decided) ?? (num(a.live) !== null && num(a.gone) !== null ? a.live + a.gone : null)) : null;
      const wilson = (k, n) => {
        if (!(n > 0 && k >= 0 && k <= n)) return null;
        const z = 1.96;
        const p = k / n;
        const den = 1 + (z * z) / n;
        const mid = (p + (z * z) / (2 * n)) / den;
        const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
        return [Math.floor(Math.max(0, mid - half) * 1000) / 10, Math.ceil(Math.min(1, mid + half) * 1000) / 10];
      };
      const aLive = a ? (num(a.live) ?? (num(a.accuracyPct) !== null && aDecided !== null ? Math.round((a.accuracyPct * aDecided) / 100) : null)) : null;
      const aCi = aLive !== null && aDecided !== null ? wilson(aLive, aDecided) : null;
      const P1 = (n) => new Intl.NumberFormat(IL, { style: "percent", maximumFractionDigits: 1 }).format(n / 100);
      // The interval's low end carries no sign of its own ("95.1–99.9%"), and
      // the run's day is the ISO date verify section 76's S2 line reads.
      const P1N = (n) => new Intl.NumberFormat(IL, { maximumFractionDigits: 1 }).format(n);
      const aDay = aAt ? new Date(aAt).toISOString().slice(0, 10) : null;
      const weighting = IP("ghostIndex.bakeAuditWeighting");
      const auditOk = a && aAt && num(a.accuracyPct) !== null && num(a.sampled) !== null && aDecided !== null;
      const audit = auditOk ? (() => {
        const undecided = [];
        const unknown = num(a.unknown) ?? 0;
        if (unknown > 0) {
          const w = num(a.pageCapped) ?? 0;
          const u = num(a.unreachable) ?? (unknown - w);
          if (u > 0) undecided.push(IP("ghostIndex.auditUnreachable", { n: IN(u) }));
          if (w > 0) undecided.push(IP("ghostIndex.auditPageCapped", { n: IN(w) }));
          if (undecided.length === 0) undecided.push(IP("ghostIndex.auditUndecidedN", { n: IN(unknown) }));
        }
        const counts = IP(undecided.length ? "ghostIndex.auditCountsUndecided" : "ghostIndex.auditCounts", { live: IN(a.live), gone: IN(a.gone), undecided: undecided.join(", ") });
        const lead = [
          IT("ghostIndex.auditLead", { date: IDATE(aAt), sampled: IN(a.sampled), pct: IPCT(a.accuracyPct), counts }),
          num(a.decided) !== null
            ? (num(a.decidedPct) !== null
                ? IT("ghostIndex.auditDecidedPct", { decided: IN(a.decided), sampled: IN(a.sampled), decidedPct: IPCT(a.decidedPct) })
                : IT("ghostIndex.auditDecidedCount", { decided: IN(a.decided), sampled: IN(a.sampled) }))
            : IT("ghostIndex.auditDecidedNone"),
          IT("ghostIndex.auditPruned"),
          aStale
            // Dated against the build, not a reader's clock (SEO-F07): the
            // browser's auditStale is relative to the moment it is read.
            ? IT("ghostIndex.bakeAuditStale", { age: IP(aAgeH >= 48 ? "ghostIndex.ageDays" : "ghostIndex.ageHours", { n: IN(aAgeH >= 48 ? Math.floor(aAgeH / 24) : Math.round(aAgeH)) }) })
            : IT("ghostIndex.auditDaily"),
        ].join(" ");
        const cov = isObj(a.coverage) ? a.coverage : null;
        const missing = cov && Array.isArray(cov.missingSources) ? cov.missingSources.filter(isObj) : [];
        const narrow = cov && missing.length > 0
          ? `<p data-ghost-audit-narrow="" class="text-sm">${IT("ghostIndex.auditNarrow", {
              share: num(cov.coveredSharePct) !== null ? IPCT(cov.coveredSharePct) : "—", sampled: IN(cov.sourcesSampled), total: IN(cov.sourcesWithRows),
              missing: missing.map((m) => IP(num(m.sharePct) !== null ? "ghostIndex.auditMissingItem" : "ghostIndex.auditMissingItemUnknown", { name: systemName(m.source), share: num(m.sharePct) !== null ? IPCT(m.sharePct) : "" })).join(", "),
            })}</p>`
          : cov ? `<p data-ghost-audit-covered="" class="text-xs text-muted-foreground">${IT("ghostIndex.auditAllCovered", { sampled: IN(cov.sourcesSampled), total: IN(cov.sourcesWithRows) })}</p>` : "";
        const vendors = isObj(a.byVendor) && Object.keys(a.byVendor).length > 1
          ? `<p data-ghost-audit-vendors="" class="text-xs text-muted-foreground">${IT("ghostIndex.auditByVendor")} ${Object.entries(a.byVendor)
              .filter(([, b]) => isObj(b) && num(b.sampled) >= 4 && num(b.accuracyPct) !== null)
              .map(([v, b]) => [systemName(v), b])
              .sort(([x], [y]) => x.localeCompare(y))
              .map(([v, b]) => IT("ghostIndex.auditVendorItem", { name: v, pct: IPCT(b.accuracyPct) })).join(" · ")}</p>`
          : "";
        const deep = Array.isArray(a.deepened) ? a.deepened.filter(isObj) : [];
        const deepened = deep.length
          ? `<p data-ghost-audit-deepened="" class="text-xs text-muted-foreground">${IT("ghostIndex.auditDeepenedList", {
              list: deep.map((d) => IP("ghostIndex.auditDeepened", { name: systemName(d.source), pct: IPCT(d.firstPassPct), n: IN(d.added) })).join("; "),
            })}</p>`
          : "";
        const ci = aCi
          ? `<p data-bake-only="" class="text-xs text-muted-foreground">${IT(aStale ? "ghostIndex.bakeAuditIntervalStale" : "ghostIndex.bakeAuditInterval", { pct: P1(a.accuracyPct), decided: IN(aDecided), lo: P1N(aCi[0]), hi: P1(aCi[1]), date: aDay, weighting })}</p>`
          : "";
        return `<section data-ghost-audit="" class="mb-8"><h2 class="text-xl font-bold mb-3">${IT("ghostIndex.auditTitle")}</h2><p data-ghost-audit-lead="">${lead}</p>${narrow}${vendors}${deepened}${ci}</section>`;
      })() : "";
      // THE CLOSURE RECORD, in the React page's sentence: the span printed is
      // the one the count covers (closureCountSpanDays, mirrored), and the
      // record's depth beside it once it outruns the window. The count is
      // closure EVENTS, and the sentence beside it says so.
      const closed = g ? num(g.closed_90d) : null;
      const cSpan = span !== null && span > 0 ? Math.min(span, CLOSURE_RECORD_WINDOW_DAYS) : null;
      const closureText = closed !== null && closed > 0
        ? `${IT(cSpan === null ? "ghostIndex.closureLoggedWindow" : span > cSpan ? "ghostIndex.closureLoggedDeep" : "ghostIndex.closureLoggedKept", {
            days: cSpan === null ? CLOSURE_RECORD_WINDOW_DAYS : cSpan, depth: IN(span), n: IN(closed),
          })} ${IT("ghostIndex.closureCountIs")}`
        : IT("ghostIndex.closureRecordYoung");
      const lifecycle = g
        ? `<section data-ghost-closure="" class="mb-8"><h2 class="text-xl font-bold mb-3">${IT("ghostIndex.closureTitle")}</h2><p data-ghost-closure-text="">${closureText}</p>`
          + `<p data-bake-only="" class="text-xs text-muted-foreground">${IT("ghostIndex.bakeBasis", { when: gAt ?? "—", cadence: cadenceWords(C["refresh-ghost-stats"]) })}</p></section>`
        : "";
      const figures = stock + fresh + audit + lifecycle;
      if (!figures) return { ...unreadIndex("ghostIndex"), lead: intro, tail: how + method };
      const html = figures;
      // THE TITLE'S QUESTION, ANSWERED IN THE PAGE'S FIRST SENTENCE
      // (GEO-1107-05): the React page's sentence (src/lib/ghost-answer.ts,
      // mirrored: no stamp, no sentence; a carried median leaves it and
      // carried counts withhold it; the window is the caller's fenceDays),
      // then the re-check's share beside its sample size and interval.
      const median = g && !gParts.includes("median_days_open") ? num(g.median_days_open) : null;
      const fenceDays = num(P.fenceDays);
      const AN = (v) => Number(v).toLocaleString(IL, { maximumFractionDigits: 20 });
      const answerStock = g && gAt && num(g.total_open) > 0 && !gParts.includes("counts") && fenceDays !== null
        ? IP(median === null ? "ghostIndex.answerNoMedian" : coverage === null ? "ghostIndex.answerMedian" : "ghostIndex.answerMedianCoverage", {
            when: gAt, open: AN(g.total_open), fence: fenceDays, median: median === null ? "" : AN(median), coverage: coverage === null ? "" : AN(coverage),
          })
        : "";
      const answerAudit = auditOk
        ? ` ${IP(aStale ? "ghostIndex.bakeAnswerAuditStale" : "ghostIndex.bakeAnswerAudit", {
            date: aDay, pct: P1(a.accuracyPct), decided: IN(aDecided),
            interval: aCi ? IP("ghostIndex.bakeAnswerInterval", { lo: P1N(aCi[0]), hi: P1(aCi[1]), weighting }) : weighting,
          })}`
        : "";
      const answer = answerStock ? `${answerStock}${answerAudit}` : null;
      const openN = g ? fmt(g.total_open) : null;
      return {
        html,
        lead: intro,
        tail: how + method,
        answer,
        modified: isoOf(g?.computed_at) ?? isoOf(f?.computed_at),
        // The meta description and Dataset stay English: the site's, not a locale's.
        desc: openN && g ? `${openN} open roles from employers' own job boards, ${g.median_days_open != null ? `median age ${g.median_days_open} days by the employer's stated date` : "each dated by the employer"}, and ${fmt(g.closed_90d)} closure events logged in 90 days.` : null,
        read: true,
      };
    })();

    // ---- /entry-level-index ----
    const entry = (() => {
      const e = isObj(P.stats?.entry_stats) ? P.stats.entry_stats : null;
      const leaders = Array.isArray(P.stats?.entry_companies) ? P.stats.entry_companies : [];
      const intro = `<p data-entry-intro="">${IT("entryLevelIndex.intro")}</p><p data-entry-counted="" class="text-xs text-muted-foreground mb-8">${IT("entryLevelIndex.counted", { sources, tail })}</p>`;
      const method = `<section class="mb-8"><h2 data-entry-method-title="" class="text-xl font-bold mb-3">${IT("entryLevelIndex.methodTitle")}</h2>`
        + `<ul data-entry-method="">${[IT("entryLevelIndex.method1"), IT("entryLevelIndex.method2", { days: num(P.fenceDays) ?? 30 }), IT("ghostIndex.methodRecheck", { hours: recheckHours }), IT("entryLevelIndex.method4")].map((x) => `<li>· ${x}</li>`).join("")}</ul>`
        + `<p data-entry-links=""><a href="/jobs?experience=entry">${IT("entryLevelIndex.linkBoard")}</a> · <a href="/hiring-trends">${IT("entryLevelIndex.linkTrends")}</a> · <a href="/ghost-job-index">${IT("entryLevelIndex.linkGhost")}</a></p></section>`
        + `<section data-entry-how="" class="mb-8"><h2 class="text-xl font-bold mb-3">${IT("entryLevelIndex.howSummary")}</h2><dl>`
        + [["howClassTerm", "howClassMethod"], ["howAuditTerm", "howAuditMethod"], ["howCountsTerm", "howCountsMethod"]]
            .map(([x, y]) => `<dt class="font-semibold">${IT(`entryLevelIndex.${x}`)}</dt><dd class="text-sm text-muted-foreground">${IT(`entryLevelIndex.${y}`)}</dd>`).join("")
        + `</dl></section>`;
      if (!e && leaders.length === 0) return { ...unreadIndex("entryLevelIndex"), lead: intro, tail: method };
      const at = asOf(P.stats?.computed_at);
      // THE HOUR IT COUNTED, AND ANY PART THE LAST REFRESH COULD NOT RECOMPUTE
      // (register L2-11), in the React page's sentence.
      const ENTRY_PART_KEYS = { entry_stats: "entryLevelIndex.partStats", entry_companies: "entryLevelIndex.partCompanies" };
      const stale = (Array.isArray(P.stats?.stale_parts) ? P.stats.stale_parts : []).filter((x) => typeof x === "string" && x in ENTRY_PART_KEYS).map((x) => IP(ENTRY_PART_KEYS[x]));
      const basis = at
        ? `<p data-entry-basis="" class="text-xs text-muted-foreground mb-8">${stale.length === 0
            ? IT("entryLevelIndex.countedAt", { when: at })
            : IT(stale.length > 1 ? "entryLevelIndex.countedAtStaleMany" : "entryLevelIndex.countedAtStaleOne", {
                when: at, parts: stale.length > 1 ? IP("entryLevelIndex.partsOr", { a: stale[0], b: stale[1] }) : stale[0],
              })}</p>`
        : "";
      const share = e ? pct(e.total_entry, e.total_open) : null;
      // FEEDS, NOT EMPLOYERS: companies_with_entry is count(DISTINCT
      // company_token), and its caption says so. "EARLY-CAREER" IS OUR
      // CLASSIFICATION of the posting's own words; the method list below says
      // so, and a posting with neither signal is never counted early-career.
      const tile = (v, l) => `<div><div data-v="" class="text-2xl font-bold">${v}</div><div data-l="" class="text-xs text-muted-foreground">${l}</div></div>`;
      const tiles = e
        ? `<section class="mb-8"><div data-entry-tiles="" class="grid grid-cols-2 md:grid-cols-4 gap-3">`
          + tile(IN(e.total_entry), IT("entryLevelIndex.totalCaption"))
          + tile(IN(e.companies_with_entry), IT("entryLevelIndex.tileBoards"))
          + tile(IN(e.remote_entry), IT("entryLevelIndex.tileRemote"))
          + tile(share !== null ? IPCT(share) : "—", IT("entryLevelIndex.tileShare"))
          + `</div></section>`
        : "";
      // THE COLUMN IT IS RANKED ON IS PRINTED ON EVERY ROW: the RPC orders by
      // the SHARE of a board's served roles we classify early-career, with the
      // raw count as the tie-break (20260908134000). GEO-11: no row is ranked
      // under its board's system code.
      const rows = leaders
        .filter((c) => c && typeof c.company === "string" && num(c.entry_roles) !== null && num(c.open_roles) > 0)
        .filter((c) => !codeNamedRow(c, "/entry-level-index"))
        .slice(0, 15);
      const board = rows.length
        ? `<section data-entry-leaders="" class="mb-8"><h2 class="text-xl font-bold mb-3">${IT("entryLevelIndex.leadersHeading")}</h2><ol>`
          + rows.map((c) => `<li data-entry-row=""><span data-c=""><a href="${esc(companyHref(c.company_token, "experience=entry"))}">${esc(companyName(c.company_token, c.company))}</a></span> · <span data-c="">${IT("entryLevelIndex.rowShare", { pct: IPCT(Math.round((100 * c.entry_roles) / c.open_roles)) })}</span> · <span data-c="">${IT("entryLevelIndex.rowCount", { entry: IN(c.entry_roles), open: IN(c.open_roles) })}</span></li>`).join("")
          + `</ol><p data-entry-leaders-caption="" class="text-xs text-muted-foreground">${IT("entryLevelIndex.leadersCaption", { minEntry: 10, minOpen: 50 })}</p></section>`
        : "";
      const byCat = isObj(e?.by_category)
        ? Object.entries(e.by_category).filter(([, n]) => num(n) !== null).sort((x, y) => y[1] - x[1]).slice(0, 8)
        : [];
      // CONTENT-N2: the field's name links its lander; the count keeps the
      // board's entry-level facet for that field.
      const fields = byCat.length
        ? `<section data-entry-fields="" class="mb-8"><h2 class="text-xl font-bold mb-3">${IT("entryLevelIndex.fieldsTitle")}</h2><table class="w-full text-sm"><tbody>`
          + byCat.map(([slug, n]) => {
              const href = fieldHref(slug);
              const label = esc(indexFieldLabel(slug));
              return `<tr><td class="py-1 pr-3">${href ? `<a href="${esc(href)}">${label}</a>` : label}</td><td class="py-1 pr-3"><a href="/jobs?category=${encodeURIComponent(slug)}&amp;experience=entry">${IN(n)}</a></td></tr>`;
            }).join("")
          + `</tbody></table></section>`
        : "";
      const measured = `<p data-bake-only="" class="text-xs text-muted-foreground mb-8">${IT("entryLevelIndex.bakeBasis", { when: at ?? "—", cadence: cadenceWords(C["refresh-stats-cache"]) })}</p>`;
      const html = basis + tiles + board + fields + measured;
      const entryN = e ? fmt(e.total_entry) : null;
      return {
        html,
        lead: intro,
        tail: method,
        modified: isoOf(P.stats?.computed_at),
        // get-found round 4: the day the figure was measured, and what the page
        // ranks, inside the snippet budget (the dated form only when it fits).
        // The meta description stays English: the site's, not a locale's.
        desc: entryN && share !== null
          ? [
              `${entryN} early-career openings (${share}% of the board${isoOf(P.stats?.computed_at) ? `, measured ${String(isoOf(P.stats?.computed_at)).slice(0, 10)}` : ""}), counted only where the posting's own title or requirements say so, boards ranked by share.`,
              `${entryN} early-career openings — ${share}% of the board — counted only where the posting's own title or requirements say so.`,
            ].find((d) => d.length <= 160) ?? `${entryN} early-career openings — ${share}% of the board.`
          : null,
        read: true,
      };
    })();

    // ---- /hiring-trends ----
    //
    // THE CRAWLER'S PAGE SAYS WHAT THE BROWSER'S SAYS, IN THE BROWSER'S WORDS
    // (indexes round 4, 2027-01-01; owner 01-01, "Yes translate now"). Until
    // this round the bake printed its own English explainer -- a figure list
    // with long labels -- beside a React page with different sentences, and
    // nothing held the two to one text. Now every sentence here is a
    // hiringTrends.* key handed in by the caller (P.trendsCopy, one locale's
    // strings) in the order src/pages/HiringTrends.tsx prints them, and every
    // number and day is written in P.trendsLocale. The served /hiring-trends is
    // built from en.json; the test the-baked-page-says-what-the-browser-says
    // builds all nine locales and holds each to the React page in that
    // language. Only the measured-at line (with the live cron's cadence) is
    // the bake's own, marked data-bake-only.
    const trends = (() => {
      const weeks = Array.isArray(P.stats?.hiring_trends) ? P.stats.hiring_trends.filter(isObj) : [];
      const cats = Array.isArray(P.stats?.trending_categories) ? P.stats.trending_categories.filter(isObj) : [];
      const L = typeof P.trendsLocale === "string" && P.trendsLocale ? P.trendsLocale : "en-US";
      const COPY = isObj(P.trendsCopy) ? P.trendsCopy : {};
      // i18next's {{name}} interpolation; the result is escaped as a whole.
      const T = (k, vars) => esc(String(typeof COPY[k] === "string" ? COPY[k] : `hiringTrends.${k}`)
        .replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, n) => (vars && vars[n] !== undefined && vars[n] !== null ? String(vars[n]) : "")));
      // src/lib/trends-copy.ts, mirrored (this builder imports nothing).
      const N = (v) => (num(v) === null ? "—" : Number(v).toLocaleString(L));
      const PCT = (n, signed) => new Intl.NumberFormat(L, { style: "percent", maximumFractionDigits: 0, ...(signed ? { signDisplay: "exceptZero" } : {}) }).format(n / 100).replace(/-/g, "\u2212");
      const DAY_MS = 86400000;
      const mondayMs = (iso) => (typeof iso === "string" ? Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) : NaN);
      const dayOf = (ms, withYear) => new Date(ms).toLocaleDateString(L, { month: "short", day: "numeric", timeZone: "UTC", ...(withYear ? { year: "numeric" } : {}) });
      // src/lib/trends-weeks.ts weekSpanLabel: Monday to Sunday, UTC, the year on both ends across New Year.
      const spanOf = (iso) => {
        const a = mondayMs(iso);
        if (!Number.isFinite(a)) return String(iso);
        const b = a + 6 * DAY_MS;
        const crosses = new Date(a).getUTCFullYear() !== new Date(b).getUTCFullYear();
        return `${dayOf(a, crosses)} – ${dayOf(b, crosses)}`;
      };
      const intro = `<p data-trends-intro="">${T("intro")}</p><p data-trends-counted="" class="text-xs text-muted-foreground mb-8">${T("countedNote")}</p>`;
      // The key marks the Ghost Job Index link as <ghost>…</ghost>, as the React page's Trans reads it.
      const recheck = T("methodRecheck").replace(/&lt;ghost&gt;([\s\S]*?)&lt;\/ghost&gt;/, (_m, inner) => `<a href="/ghost-job-index" class="text-primary underline">${inner}</a>`);
      if (weeks.length === 0 && cats.length === 0) {
        // No figure, and no digit (the unread guard): the intro, the reason, and
        // when a takedown is recorded, which a crawler always got.
        return { html: `${intro}<p class="text-sm text-muted-foreground mb-8">${T("bakeUnread")}</p><p data-trends-recheck="">${recheck}</p>`, desc: null, read: false };
      }
      const at = asOf(P.stats?.computed_at);
      // ONE CLOSURE FILTER, TWO PAGES (20261002113617): each week's takedowns
      // are a part of the Ghost Job Index's 90-day total, and closureWeekVerdict
      // holds a week whose flagged records outnumber what it admitted, or that
      // reads above CLOSURE_WEEK_PLAUSIBILITY times the record's own average
      // week. No count beats a suspect count.
      const gs = isObj(P.stats?.ghost_stats) ? P.stats.ghost_stats : null;
      // A WEEK IS COMPLETE ONLY ONCE IT HAS STOPPED ADMITTING POSTINGS, the
      // rule src/lib/hiring-trends-trust.ts weekSettled applies in the browser
      // (indexes round 1): get_hiring_trends counts a posting in its week only
      // when we first saw it within three days of its date, so the week that
      // ended on Sunday is still filling in until Thursday 00:00 UTC. Judged
      // at the cache's stamp; a carried series never settles its newest week.
      const WEEK_ADMIT_DAYS = 3;
      const FRESH_FENCE_DAYS = typeof P.fenceDays === "number" && P.fenceDays > 0 ? P.fenceDays : 30;
      const stampMs = typeof P.stats?.computed_at === "string" ? Date.parse(P.stats.computed_at) : NaN;
      const carried = Array.isArray(P.stats?.stale_parts) && P.stats.stale_parts.includes("hiring_trends");
      const current = weeks.length > 0 ? weeks[weeks.length - 1] : null;
      const newestEnded = weeks.length > 1 ? weeks[weeks.length - 2] : null;
      // Named weekIsSettled, not "settled": the field rule below is "settledWeeks"
      // (a duplicate declaration once stopped the whole bake, indexes round 3).
      const weekIsSettled = (w) => {
        if (w === current || !Number.isFinite(stampMs)) return false;
        const start = mondayMs(w.week_start);
        return Number.isFinite(start) && start + (7 + WEEK_ADMIT_DAYS) * DAY_MS <= stampMs && !(carried && w === newestEnded);
      };
      // EVERY WEEK'S STATE AND CHANGE, by src/lib/trends-weeks.ts readWeeks,
      // mirrored: the newest row is the current week, counted so far; an ended
      // week settles WEEK_ADMIT_DAYS after its Sunday; a change prints only
      // between two settled weeks, the earlier one fully observed (its own
      // week before held postings, or the closure record predates every drawn
      // week). A ratio against a partly observed week once read +19,000%.
      const states = weeks.map((w) => {
        if (!Number.isFinite(mondayMs(w.week_start))) return "unknown";
        if (w === current) return "so_far";
        return weekIsSettled(w) ? "settled" : "filling_in";
      });
      const recordDays = gs ? num(gs.observed_days) : null;
      const recordMature = recordDays !== null && recordDays > FRESH_FENCE_DAYS + 7;
      const changeAt = (i) => {
        if (i < 1 || states[i] !== "settled" || states[i - 1] !== "settled") return null;
        const prev = num(weeks[i - 1].new_postings);
        const before = i > 1 ? num(weeks[i - 2].new_postings) : null;
        const cur = num(weeks[i].new_postings);
        if (!(prev > 0) || cur === null || !((before !== null && before > 0) || recordMature)) return null;
        return Math.round((100 * (cur - prev)) / prev);
      };
      const settledIdx = states.map((s, i) => (s === "settled" ? i : -1)).filter((i) => i >= 0);
      const lastIdx = settledIdx.length ? settledIdx[settledIdx.length - 1] : -1;
      const lastFull = lastIdx >= 0 ? weeks[lastIdx] : null;
      const prevFull = settledIdx.length > 1 ? weeks[settledIdx[settledIdx.length - 2]] : null;
      const wow = lastIdx >= 0 ? changeAt(lastIdx) : null;
      const fillingIn = weeks.filter((_w, i) => states[i] === "filling_in");
      const wk = lastFull && typeof lastFull.week_start === "string" ? lastFull.week_start : null;
      const closure = lastFull ? closureWeekVerdict(lastFull, gs) : null;
      const closurePublished = !!closure && closure.state === "published";

      // 1. The first-screen answer: the dated week, its count, its direction.
      const answer = lastFull
        ? `<p data-trends-answer="" class="text-lg font-semibold">${T(wow !== null && prevFull ? (wow === 0 ? "answerSame" : wow > 0 ? "answerMore" : "answerFewer") : "answerPlain", {
            span: spanOf(lastFull.week_start), roles: N(lastFull.new_postings),
            pct: wow !== null ? PCT(Math.abs(wow)) : "", prior: prevFull ? spanOf(prevFull.week_start) : "",
          })}</p>`
        : "";
      // 2. When the figures were taken, and which parts were carried.
      const PARTS = ["hiring_trends", "trending_categories", "ghost_stats"];
      const carriedParts = Array.isArray(P.stats?.stale_parts) ? PARTS.filter((k) => P.stats.stale_parts.includes(k)) : [];
      const stamp = at
        ? `<p data-trends-as-of="" class="text-xs text-muted-foreground">${carriedParts.length
            ? T("asOfCarried", { when: at, parts: carriedParts.map((k) => COPY[`part_${k}`] ?? k).join(", ") })
            : T("asOf", { when: at })}</p>`
          // The bake's own line: the cadence of the cron that writes the cache, read live (NB-32).
          + `<p data-bake-only="" class="text-xs text-muted-foreground mb-8">${T("bakeBasis", { when: at, cadence: (() => {
              const c = String(C["refresh-stats-cache"] ?? "");
              let m;
              if (c === "recomputed once an hour") return COPY.cadenceOnceAnHour ?? c;
              if (c === "recomputed twice an hour") return COPY.cadenceTwiceAnHour ?? c;
              if ((m = /^recomputed every (\d+) minutes$/.exec(c))) return String(COPY.cadenceEveryMinutes ?? c).replace(/\{\{\s*n\s*\}\}/g, m[1]);
              if ((m = /^recomputed (\d+) times an hour$/.exec(c))) return String(COPY.cadenceTimesAnHour ?? c).replace(/\{\{\s*n\s*\}\}/g, m[1]);
              return c;
            })() })}</p>`
        : "";
      // 3. A newer week still filling in.
      const lastAdmitDay = (iso) => dayOf(mondayMs(iso) + (7 + WEEK_ADMIT_DAYS) * DAY_MS - DAY_MS);
      const filling = fillingIn.length && lastFull
        ? (() => {
            const w = fillingIn[fillingIn.length - 1].week_start;
            const settleMs = mondayMs(w) + (7 + WEEK_ADMIT_DAYS) * DAY_MS;
            // Judged at the stamp, as the browser judges at its own clock for a fresh row.
            const counted = carried || (Number.isFinite(stampMs) && settleMs <= stampMs);
            return `<p data-trends-filling-in="" class="text-xs text-muted-foreground mb-8">${counted
              ? T("fillingInCounted", { date: dayOf(mondayMs(w)), days: WEEK_ADMIT_DAYS })
              : T("fillingInNow", { date: dayOf(mondayMs(w)), days: WEEK_ADMIT_DAYS, through: lastAdmitDay(w) })}</p>`;
          })()
        : "";
      // 4. The four tiles, as the browser prints them: value, then label.
      const settledLabel = fillingIn.length > 0;
      const remoteShare = lastFull && num(lastFull.live_new) > 0 && num(lastFull.remote_new) !== null
        ? Math.round((100 * lastFull.remote_new) / lastFull.live_new) : null;
      const tile = (value, label, sub = "") => `<li><b data-v="" class="text-foreground">${value}</b> — <span data-l="">${label}</span>${sub ? ` <span data-s="" class="text-xs text-muted-foreground">${sub}</span>` : ""}</li>`;
      const tiles = lastFull
        ? `<ul data-trends-tiles="" class="space-y-1.5 text-sm mb-8">`
          + tile(N(lastFull.new_postings), T(settledLabel ? "tileNewSettled" : "tileNewLast", { span: spanOf(lastFull.week_start) }))
          + tile(wow === null ? "—" : `${T(wow > 0 ? "srUp" : wow < 0 ? "srDown" : "srSame")} ${PCT(Math.abs(wow))}`, T("tileChange"))
          + tile(remoteShare === null ? "—" : PCT(remoteShare), T(settledLabel ? "tileRemoteSettled" : "tileRemoteLast"))
          + tile(closurePublished ? N(closure.closed) : "—", T(settledLabel ? "tileClosedSettled" : "tileClosedLast"),
              closurePublished && closure.flagged > 0 ? T("tileFlagged", { n: N(closure.flagged) })
                : closure && closure.state === "held" ? T(`heldTile_${closure.reason}`, { flagged: N(closure.flagged ?? 0), closed: N(closure.closed ?? 0) }) : "")
          + `</ul>`
        : "";
      // 5. The weekly series: the chart's heading and note, then every week as a row.
      const verdicts = weeks.map((w) => closureWeekVerdict(w, gs));
      const stateWord = (i) => {
        const s = states[i];
        if (s === "settled") return T("stateSettled");
        if (s === "so_far") return at && !carried ? T("stateSoFarAt", { when: at }) : T("stateSoFar");
        if (s === "filling_in") {
          const settles = mondayMs(weeks[i].week_start) + (7 + WEEK_ADMIT_DAYS) * DAY_MS;
          return carried || (Number.isFinite(stampMs) && settles <= stampMs)
            ? T("stateFillingInWhenCounted")
            : T("stateFillingInThrough", { date: lastAdmitDay(weeks[i].week_start) });
        }
        return "";
      };
      const order = weeks.map((_w, i) => i).reverse();
      const held = order.filter((i) => verdicts[i].state === "held");
      const chartNote = [
        states.includes("so_far") ? T("chartNotePartial") : "",
        fillingIn.length ? T("chartNoteFilling", { days: WEEK_ADMIT_DAYS }) : "",
        T("chartNoteRule"),
      ].filter(Boolean).join(" ");
      const weekly = weeks.length
        ? `<section class="mb-8"><h2 data-trends-chart-title="" class="text-xl font-bold mb-3">${T("chartTitle")}</h2>`
          + `<p data-trends-chart-note="" class="text-xs text-muted-foreground mb-3">${chartNote}</p>`
          + `<div data-trends-weeks=""><h3 class="font-semibold">${T("tableTitle")}</h3>`
          + `<table class="w-full text-sm"><caption class="text-left text-xs text-muted-foreground">${T("tableCaption", { days: WEEK_ADMIT_DAYS })}</caption>`
          + `<thead><tr>${["colWeek", "colNew", "colChange", "colClosed"].map((k) => `<th scope="col" class="text-left py-1 pr-3 font-medium">${T(k)}</th>`).join("")}</tr></thead><tbody>`
          + order.map((i) => {
              const w = weeks[i];
              const d = changeAt(i);
              const v = verdicts[i];
              return `<tr data-week="${esc(String(w.week_start).slice(0, 10))}" data-week-state="${states[i]}">`
                + `<th scope="row" class="text-left py-1 pr-3 font-medium"><span>${esc(spanOf(w.week_start))}</span> <span class="text-xs text-muted-foreground">${stateWord(i)}</span></th>`
                + `<td class="py-1 pr-3">${N(w.new_postings)}</td><td class="py-1 pr-3">${d === null ? "—" : PCT(d, true)}</td>`
                + `<td class="py-1 pr-3">${v.state === "published" ? N(v.closed) : T("withheld")}</td></tr>`;
            }).join("")
          + `</tbody></table>`
          + (held.length ? `<ul data-trends-withheld="" class="text-xs text-muted-foreground">${held.map((i) => `<li>${T("heldWeek", { span: spanOf(weeks[i].week_start), reason: COPY[`held_${verdicts[i].reason}`] ?? verdicts[i].reason })}</li>`).join("")}</ul>` : "")
          + `</div></section>`
        : "";
      // 6. THE FIELD TABLE NAMES THE TWO WEEKS ITS ROWS COUNT (DS-1.29, owner
      // decision 8), by the browser's rule (src/lib/field-weeks.ts, handed in
      // as P.fieldWeeks and called with this page's locale). Rows that name no
      // single edge are the old comparison of a week still filling in with a
      // finished one, and print no change: no comparison it cannot date.
      const settledWeeks = fieldWeeks(cats, L);
      const deltasMature = !!settledWeeks && !!prevFull && num(prevFull.new_postings) > 0;
      const catRows = cats.filter((c) => typeof c.category === "string" && num(c.last7) !== null);
      const fields = catRows.length
        ? `<section class="mb-8" data-trends-fields="" data-field-weeks="${settledWeeks ? esc(settledWeeks.edge) : ""}"><h2 class="text-xl font-bold mb-3">${T("fieldsTitle")}</h2>`
          + `<table class="w-full text-sm"><tbody>${catRows.map((c, i) => {
              const d = deltasMature && num(c.prior7) >= 20 ? Math.round((100 * (c.last7 - c.prior7)) / c.prior7) : null;
              return `<tr><td class="py-1 pr-3">${i + 1}</td><td class="py-1 pr-3">${fieldCell(String(c.category))}</td><td class="py-1 pr-3">${T("fieldCell", { n: N(c.last7) })}</td><td class="py-1 pr-3">${d === null ? "—" : PCT(d, true)}</td></tr>`;
            }).join("")}</tbody></table>`
          + `<p data-field-caption="" class="text-xs text-muted-foreground mt-3">${settledWeeks
              ? T("fieldCaptionSettled", { last: settledWeeks.last, prior: settledWeeks.prior, min: 20 })
              // "The last 7 days" only for rows from before window_end; a set that
              // names edges it disagrees on is given no window at all.
              : T(cats.every((c) => typeof c.window_end !== "string") ? "fieldCaptionRolling" : "fieldCaptionUndated")}</p></section>`
        : "";
      // 7. How we count it, and How we measure.
      const method = `<section class="mb-8"><h2 data-trends-method-title="" class="text-xl font-bold mb-3">${T("methodTitle")}</h2>`
        + `<ul data-trends-method="">${["method1", "method2", "method3", "method4"].map((k) => `<li>· ${T(k)}</li>`).join("")}`
        + `<li>· ${recheck}</li></ul>`
        + `<p data-trends-links=""><a href="/jobs">${T("linkBoard")}</a> · <a href="/entry-level-index">${T("linkEntry")}</a> · <a href="/ghost-job-index">${T("linkGhost")}</a></p></section>`
        + `<section data-trends-how="" class="mb-8"><h2 class="text-xl font-bold mb-3">${T("howSummary")}</h2><dl>`
        + [["howNewTerm", "howNewMethod"], ["howClosedTerm", "howClosedMethod"], ["howCurrentTerm", "howCurrentMethod"]]
            .map(([a, b]) => `<dt class="font-semibold">${T(a)}</dt><dd class="text-sm text-muted-foreground">${T(b, { days: WEEK_ADMIT_DAYS })}</dd>`).join("")
        + `</dl></section>`;
      const html = answer + intro + stamp + filling + tiles + weekly + fields + method;
      // The Dataset markup is the site's, in English, whatever language the page is built in.
      const datasetWeeks = fieldWeeks(cats);
      return {
        html,
        modified: isoOf(P.stats?.computed_at),
        // The Dataset's name for the field rows (English: the Dataset markup is the site's, not a locale's).
        fieldVariable: datasetWeeks
          ? `new postings by field dated ${datasetWeeks.last} against ${datasetWeeks.prior} (UTC)`
          : catRows.length && cats.every((c) => typeof c.window_end !== "string") ? "new postings by field, last 7 days" : "new postings by field",
        desc: lastFull
          ? [
              // get-found round 4: what else the page shows, when it fits the snippet.
              `${fmt(lastFull.new_postings)} roles employers dated in the last complete week${wk ? ` (from ${wk})` : ""}${closurePublished ? `, and ${fmt(closure.closed)} closure events logged` : ""}. By field, week on week, from the boards we read.`,
              `${fmt(lastFull.new_postings)} roles employers dated in the last complete week${wk ? ` (from ${wk})` : ""}${closurePublished ? `, and ${fmt(closure.closed)} closure events logged` : ""}.`,
            ].find((d) => d.length <= 160) ?? `${fmt(lastFull.new_postings)} roles employers dated in the last complete week.`
          : null,
        read: true,
      };
    })();

    // ---- /pay-transparency ----
    const pay = (() => {
      const t = isObj(P.transparency) ? P.transparency : null;
      const p = isObj(t?.pay) ? t.pay : null;
      const cov = isObj(t?.coverage) ? t.coverage : null;
      if (!p && !cov) return unread();
      const at = asOf(t?.computed_at);
      // THE DENOMINATOR IS NOT THE SERVED BOARD, and this sentence is the only
      // place a reader can learn that. Both aggregates behind this page count
      // the whole postings table -- no serving predicate, no 30-day window.
      // THE TABLE HOLDS NO HISTORY, THOUGH (S13-088): closures and the
      // freshness sweep delete rows, so "including roles since taken down"
      // was false; the table is the postings the board carries plus the few
      // awaiting removal (1,032,382 rows against about 1,022,5xx open on
      // 2026-10-17). The share awaiting removal is printed when this build
      // read both numbers.
      const tableTotal = isObj(p?.overall) ? num(p.overall.total) : null;
      const openNow = num(P.openTotal);
      const awaitingPct = tableTotal && openNow && tableTotal >= openNow ? Math.round((1000 * (tableTotal - openNow)) / tableTotal) / 10 : null;
      const population = `Counted across the postings the board currently carries, plus ${awaitingPct !== null ? `about ${awaitingPct < 1 ? "1" : Math.round(awaitingPct)}%` : "the few"} awaiting removal${awaitingPct !== null ? ` (${fmt(tableTotal)} rows in the table against ${fmt(openNow)} open)` : ""}; the table keeps no postings that have come down.`;
      const basis = `A posting states pay when its own description text or its system's structured compensation field carries a figure or a range, in the employer's words; nothing is estimated, modelled or converted. ${population} ${at ? `Measured ${at}` : "Measured when this page was last built"}, ${C["transparency-cache-hourly"]}.${Array.isArray(t?.stale_parts) && t.stale_parts.length ? ` This refresh could not recompute every part; these carry the previous run's value: ${t.stale_parts.map((x) => esc(String(x))).join(", ")}.` : ""}`;
      const o = isObj(p?.overall) ? p.overall : null;
      const co = isObj(cov?.overall) ? cov.overall : null;
      const head = group("How much of the corpus states pay", [
        { value: o && num(o.pay_pct) !== null ? `${o.pay_pct}%` : null, label: `of the ${o ? fmt(o.total) : ""} postings we have catalogued state pay` },
        { value: co && num(co.mode_pct) !== null ? `${co.mode_pct}%` : null, label: "state a definitive work mode — remote, hybrid or on-site — and a posting that states nothing carries no tag rather than a guess" },
      ], basis);
      const catRows = Array.isArray(p?.categories)
        ? p.categories.filter((c) => isObj(c) && num(c.pay_pct) !== null).slice(0, 10)
            .map((c) => [fieldCell(String(c.category)), `${c.pay_pct}%`, fmt(c.total) ?? "—"])
        : [];
      const fields = catRows.length
        ? table("By field", ["Field", "State pay", "Postings"], catRows, `${basis} Fields with fewer than 200 postings are left out rather than shown on a sample too small to read.`)
        : "";
      // THE VENDOR TABLE IS THE VENDOR LIST, and it is the board's own rather
      // than a sentence someone typed: one row per hiring system that has rows.
      const srcRows = Array.isArray(cov?.by_source)
        ? cov.by_source.filter((r) => isObj(r) && typeof r.source === "string" && num(r.total) !== null)
            .map((r) => [esc(systemName(r.source)), fmt(r.total), num(r.pay_pct) !== null ? `${r.pay_pct}%` : "—", num(r.mode_pct) !== null ? `${r.mode_pct}%` : "—"])
        : [];
      const systems = srcRows.length
        ? table("By hiring system", ["System", "Postings", "State pay", "State work mode"], srcRows,
            `${basis} One row per hiring system the board actually has postings from, taken from the board's own per-source count — a system we can read but hold no rows from has no row here.`)
        : "";
      const companyRows = Array.isArray(p?.top_companies)
        ? p.top_companies.filter((c) => isObj(c) && typeof c.company === "string" && num(c.pay_pct) !== null).filter((c) => !codeNamedRow(c, "/pay-transparency")).slice(0, 15)
            .map((c) => [`<a href="${esc(companyHref(c.company_token))}">${esc(companyName(c.company_token, c.company))}</a>`, `${c.pay_pct}%`, fmt(c.total) ?? "—"])
        : [];
      // ONE ROW PER JOB BOARD, AND THE TABLE SAYS SO (S13-049): it ranks per
      // feed token and labelled the rows employers, so the top "PwC" was one of
      // PwC's five boards. Per-employer aggregation is a migration (hand-off).
      const employers = companyRows.length
        ? table("Most transparent large job boards", ["Board", "State pay", "Postings"], companyRows,
            `${basis} One row per job board; an employer running several counts once per board. Boards with fewer than 50 postings are not ranked. Placement cannot be bought: the only way onto this table is to state pay in your own postings.`)
        : "";
      const html = head + fields + systems + employers;
      if (!html) return unread();
      return {
        html,
        modified: isoOf(t?.computed_at),
        desc: o && num(o.pay_pct) !== null ? `${o.pay_pct}% of the ${fmt(o.total)} postings we have catalogued state pay, in the employer's own words — counted, never modelled.` : null,
        read: true,
      };
    })();

    return { ghost, entry, trends, pay };
  }
  // <<< DATA-PAGE FIGURE BUILDER END


  // ---- Shared live-count constants: ONE derivation for every surface that
  // states a headline number (home title, llms.txt, jobs page uses its own
  // local copy). plusClaim rounds DOWN to a "+" claim that stays literally
  // true through churn between bakes — the audit found the home title 120k
  // behind the /jobs prerender from the same deploy.
  // `total` CHANGED MEANING UNDERNEATH THIS LINE, and nothing said so.
  //
  // get_job_board_facets used to return the SERVABLE count as `total` — the
  // committed snapshot still holds that shape (total 567,936, no openTotal).
  // It now returns the TRACKED corpus there and publishes the servable count as
  // `openTotal`. Measured 2026-08-27: total 683,478, openTotal 561,980, against
  // a board serving 561,965.
  //
  // So this line kept working and quietly started publishing the wrong number:
  // plusClaim(683,478) is "600,000+", and the prerendered <title> every SERP
  // shows said "600,000+ Verified Openings" over a board serving 561,965. Same
  // defect as the SPA head and index.html, from a source I did not check
  // because the number still looked plausible.
  //
  // Resolved by SHAPE, not by key name: openTotal present means the new shape,
  // where total is the tracked corpus. Absent means the old shape (or the
  // snapshot), where total was the servable count and there is no tracked
  // figure to publish. Never guess one from the other.
  const FACETS_NEW_SHAPE = typeof boardFacets?.openTotal === "number";
  // L4-03: a SNAPSHOT without openTotal states no board total at all. The
  // committed one (2026-09-24) holds only `total`, written after the RPC had
  // already moved the tracked corpus into that key, so reading it as servable
  // printed 800,000+ over ~713k served. Snapshots now carry openTotal by name.
  const BOARD_TOTAL = FACETS_NEW_SHAPE
    ? boardFacets.openTotal
    : (facetsSource !== "snapshot" && typeof boardFacets?.total === "number" ? boardFacets.total : null);
  // THE TRACKED CORPUS, from the SAME payload. It was a separate fetch reading
  // job_board_meta -> coverage.tracked, which is not currently being written —
  // so it returned null every bake while the number sat unread in the facets
  // response all along. One call, both numbers, each under its own name.
  const BOARD_TRACKED = FACETS_NEW_SHAPE && typeof boardFacets?.total === "number"
    ? boardFacets.total
    : null;

  // THE COMPANY DENOMINATOR, AND IT IS NOT companiesCount ANY MORE.
  //
  // companiesCount is the length of the board's UNFILTERED company_token
  // grouping. The board leaves that grouping unfiltered on purpose — an orphan
  // prune DELETES by it (migration 20260825190000) — so it counts boards whose
  // every posting has been withdrawn or has aged past the 30-day window, and
  // every sentence below pairs it with a SERVING-FILTERED opening count.
  // companiesOpenCount is boards with at least one open posting, taken in the
  // same pass under the same two predicates (migration 20260909214000).
  //
  // NULL, NOT companiesCount, when the pass did not compute it: every consumer
  // below already drops its clause on null, and that is the correct behaviour
  // for one bake rather than reinstating the number this fixes.
  //
  // STILL A COUNT OF BOARDS, NOT OF EMPLOYERS — one employer can run several
  // (PwC ships five Workday sub-sites) — which is why the copy that prints it
  // says "company job boards".
  const BOARD_OPEN_BOARDS = typeof boardFacets?.companiesOpenCount === "number"
    ? boardFacets.companiesOpenCount
    : null;
  const BOARD_COMPANIES = BOARD_OPEN_BOARDS;
  // ONE READING OF THE BOARD'S SIZE, AND ITS DAY (SEO-026). llms.txt, the
  // board page and /agents printed "950,000+" with no date beside it while the
  // homepage and the field pages printed theirs counted on a day; every
  // surface that prints a board total now reads this object and says "as of".
  const BOARD_SNAPSHOT = boardSnapshot({
    openTotal: BOARD_TOTAL,
    trackedTotal: BOARD_TRACKED,
    boards: BOARD_OPEN_BOARDS,
    measuredAt: facetsSource === "snapshot" ? facetsSavedAt : (boardFacets ? TODAY : null),
  });
  const BOARD_AS_OF = asOfPhrase(BOARD_SNAPSHOT);
  // THE SERVABLE PER-EMPLOYER COUNT, from whichever rung of the ladder
  // answered. The RPC returns a whole map (companiesOpen); the board-function
  // fallback and the snapshot fold it onto each entry as `open`. Null means
  // this build cannot state that employer's open roles — and then the lander
  // states none, rather than the unfiltered catalog count it used to print
  // into a SERP <title>.
  const BOARD_OPEN_MAP = boardFacets?.companiesOpen && typeof boardFacets.companiesOpen === "object"
    ? boardFacets.companiesOpen
    : null;
  const openRolesOf = (c) => {
    if (typeof c?.open === "number") return c.open;
    if (BOARD_OPEN_MAP && typeof c?.token === "string") return BOARD_OPEN_MAP[c.token] ?? 0;
    return null;
  };
  // CHURN MARGIN, measured, not guessed. The comment above promised the claim
  // "stays literally true through churn between bakes" — the 2026-08-17 DB
  // incident falsified it: the corpus fell 608,082 -> 583,921 (-4.0%) and
  // companies 25,065 -> 23,999 (-4.3%) between bakes, blowing through the 50k
  // floor's ~8k of slack, and the homepage title said "600,000+" over a board
  // of 583,921 — a false claim in the one tag every SERP shows. 7% covers the
  // worst observed drop with room; the floor step then rounds the honest
  // number down further. A "+" claim must be a promise, not a hope.
  const CHURN_MARGIN = 0.93;
  const plusClaim = (n, step) => `${(Math.floor((n * CHURN_MARGIN) / step) * step).toLocaleString("en-US")}+`;

  // ---- Route-chunk preload hints ----
  //
  // A prerendered page named exactly ONE script: the 808KB entry chunk. So a
  // phone had to download it, parse it, and only then let the router discover
  // Jobs-*.js (176KB) — and after parsing THAT, Footer-*.js (92KB). Three
  // sequential round trips before the board can paint, measured on the built
  // output 2026-08-24.
  //
  // modulepreload collapses that: the browser starts all three at once. It is
  // a HINT, not a behaviour change — a wrong or stale filename costs one
  // ignored request, never a broken page. Filenames are read from the build
  // output rather than hardcoded, because they carry content hashes that
  // change on every deploy.
  const assetDir = join(dist, "assets");
  const assetFiles = existsSync(assetDir) ? readdirSync(assetDir) : [];
  const chunkFor = (prefix) => assetFiles.find((f) => f.startsWith(`${prefix}-`) && f.endsWith(".js")) ?? null;
  const JOBS_CHUNK = chunkFor("Jobs");
  const FOOTER_CHUNK = chunkFor("Footer");
  // THE CHUNK EACH PAGE RUNS, AND WHAT IT IMPORTS (SEO-023). Every posting
  // page preloaded Jobs (370 KB, never run there) and not JobPosting; / and
  // /pricing preloaded no route chunk. Each page now preloads its own route
  // chunk and that chunk's static imports, read from the chunk files (the
  // build has no manifest), leaving out the entry its script tag loads.
  const ENTRY_CHUNK = (() => {
    try { return (/<script type="module"[^>]*src="\/assets\/([^"]+\.js)"/.exec(readFileSync(join(dist, "index.html"), "utf8")) || [])[1] ?? null; } catch { return null; }
  })();
  const readChunk = (f) => readFileSync(join(assetDir, f), "utf8");
  const preloadCache = new Map();
  // The files a page's route needs: its route chunk and that chunk's static
  // imports, and Footer, which renders on every prerendered page, so it is
  // always on the critical path (a route chunk that imports it lists it anyway).
  const routeFilesFor = (path) => {
    const prefix = routeChunkPrefix(path);
    const route = prefix ? chunkFor(prefix) : null;
    const files = route ? preloadClosure(route, { readChunk, entry: ENTRY_CHUNK, cap: preloadCapFor(prefix) }) : [];
    if (FOOTER_CHUNK && !files.includes(FOOTER_CHUNK)) files.unshift(FOOTER_CHUNK);
    return files;
  };
  // PERFORMANCE-1 (SEO audit 2026-11-18): on /jobs and a field page
  // (defersRouteHints, the two the lab measured) the same files are written
  // by a loader at the end of <body> that runs after the first paint
  // (routeTailFor), and the head carries none of them. Employer and posting
  // pages keep their head hints (see defersRouteHints for why).
  const routeTailFor = (path) => {
    if (!defersRouteHints(path)) return "";
    const key = `${routeChunkPrefix(path)}|tail`;
    if (!preloadCache.has(key)) preloadCache.set(key, deferredPreloadHtml(routeFilesFor(path)));
    return preloadCache.get(key);
  };
  const preloadFor = (path, { fallback = false } = {}) => {
    if (!fallback && defersRouteHints(path)) return "";
    const prefix = routeChunkPrefix(path);
    const key = `${prefix}|${fallback ? "fallback" : "page"}`;
    if (!preloadCache.has(key)) {
      const files = routeFilesFor(path);
      // The root index.html is every unbaked address's page too: its static
      // head names Footer only, and the homepage's chunks are added on "/"
      // alone (fallbackPreloadHtml).
      // A scanner address of "/" preloads the scanner's chunks instead.
      const scannerRoute = fallback ? chunkFor("Index") : null;
      const scanner = scannerRoute ? { files: preloadClosure(scannerRoute, { readChunk, entry: ENTRY_CHUNK, skip: FOOTER_CHUNK ? [FOOTER_CHUNK] : [] }), predicate: D.scannerAddressScript() } : null;
      // The account and sign-in pages are never baked: the root file is
      // theirs too, and names their closures for their own addresses only
      // (spaRoutePreloadHtml, load-time round 2026-12-24).
      const spaRoutes = fallback
        ? [["Account", ["/account"]], ["Auth", ["/auth"]]].map(([prefix, paths]) => ({
          paths,
          files: chunkFor(prefix) ? preloadClosure(chunkFor(prefix), { readChunk, entry: ENTRY_CHUNK, skip: FOOTER_CHUNK ? [FOOTER_CHUNK] : [], cap: preloadCapFor(prefix) }) : [],
        }))
        : [];
      preloadCache.set(key, fallback
        ? fallbackPreloadHtml(files, { always: FOOTER_CHUNK ? [FOOTER_CHUNK] : [], scanner }) + spaRoutePreloadHtml(spaRoutes)
        : files.map(modulepreloadTag).join(""));
    }
    return preloadCache.get(key);
  };
  {
    const missing = ["Jobs", "JobPosting", "HomePage", "PricingPage", "Index", "Footer"].filter((p) => !chunkFor(p));
    if (missing.length) console.warn(`[prerender-seo] preload hint skipped for the route chunk(s) the build does not have: ${missing.join(", ")} (entry ${ENTRY_CHUNK ?? "MISSING"})`);
  }

  const template = readFileSync(join(dist, "index.html"), "utf8");
  if (!template.includes('<div id="root"></div>')) {
    throw new Error('dist/index.html does not contain <div id="root"></div> — template shape changed');
  }
  // Every page copies this head, so its fonts are checked once, here (B12,
  // PERF-01): each face must name a hashed file the build emitted, and no
  // font may be preloaded. Said loudly, never blocking.
  {
    const fontProblems = fontHeadProblems(template, assetFiles);
    if (fontProblems.length) console.warn(`[prerender-seo] FONT HEAD: ${fontProblems.length} problem(s) in the head every page copies: ${fontProblems.slice(0, 3).join("; ")}`);
    else console.log("[prerender-seo] font head: every face names a hashed /assets/ file this build emitted, and no font is preloaded");
  }

  // ---- Helpers ----
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // Locale copy with its placeholders filled from a mirror — the prerender
  // renders the SAME string the app renders, and a placeholder the mirror
  // does not name is a build error rather than a blank.
  const fillCopy = (s, vals, who) => String(s || "").replace(/\{\{(\w+)\}\}/g, (_, k) => { if (!(k in vals)) throw new Error(`[prerender-seo] ${who} copy names a placeholder with no mirror: ${k}`); return String(vals[k]); });
  // SEO-019 / S13-089: one letter-case rule for both renderers
  // (src/lib/seo/display-case.ts): acronyms as acronyms ("HR", "RN"), plain
  // words as words, never every word of four letters upper-cased.
  const label = (slug) => D.industryLabel(slug);
  const inSentence = (name) => D.inSentence(name);
  // "Domino's", never "Domino's's" (F1): every possessive of an employer name.
  const possessive = D.possessive;
  const displayKeyword = (k, industry) => D.displayKeyword(k, industry);
  const uniq = (a) => [...new Set(a)];
  // DESCRIPTIONS BUILT UP TO THE SNIPPET BUDGET, NOT CUT (OBS-2). The bake
  // logged 278 descriptions over 160 characters and clamped every one
  // mid-list ("quota, closed won, …"). fitDesc takes the first option that
  // fits; listDesc puts as many of a page's own items in front of its
  // sentence as fit, and drops them all before it would cut the sentence.
  const fitDesc = (...options) => options.find((o) => typeof o === "string" && o.length <= 160) ?? options[options.length - 1];
  // A description another module owns is kept whole to its last sentence
  // that fits (fitSentence, prerender-copy.mjs: never at an abbreviation,
  // never with a bracket left open); one whose first sentence alone is too
  // long is left to the clamp, which logs it for its owner.
  // The ONLY industry count: every surface computes from the engine's actual
  // table (the audit found 58 and 59 hardcoded on the same page).
  const NIND = Object.keys(D.INDUSTRY_KEYWORDS).length;
  // The interface languages, counted from the locale files that ship (en and
  // en-GB are one language). Copy said "10 languages" over eight.
  const UI_LANGUAGES = new Set(readdirSync(join(root, "src/i18n/locales")).filter((f) => f.endsWith(".json")).map((f) => f.split(/[-.]/)[0])).size;
  // Hoisted from the jobs-lander block: the /explore prerender links the same
  // field pages.
  // The board's own English names for its fields (BOARD_CATEGORY_LABELS,
  // held equal to the English locale's jobsPage.categories), in the board's
  // order, so the landers and every page that links them name a field one way.
  const CATEGORY_LANDERS = D.BOARD_CATEGORY_SLUGS.map((s) => [s, D.BOARD_CATEGORY_LABELS[s]]);

  const chip = (text, cls = "px-2.5 py-1 rounded-lg bg-card border border-border text-sm text-foreground capitalize") =>
    `<span class="${cls}">${esc(text)}</span>`;
  const chips = (arr, cls) => `<div class="flex flex-wrap gap-1.5">${arr.map((k) => chip(k, cls)).join("")}</div>`;
  const kwChips = (arr, industry) =>
    `<div class="flex flex-wrap gap-1.5">${arr
      .map((k) => chip(displayKeyword(k, industry), "px-2.5 py-1 rounded-lg bg-card border border-border text-sm text-foreground capitalize"))
      .join("")}</div>`;
  const pill = (href, text) =>
    `<a href="${href}" class="px-3 py-1.5 rounded-full border border-border text-muted-foreground hover:text-foreground transition-colors">${esc(text)}</a>`;
  // `href` is the scan page in the page's own language (SEO-034): a Spanish
  // page's "Escanear mi currículum gratis" linked the English home. Since the
  // homepage switch-over the scanner lives at /resume-checker, not "/".
  const cta = (heading, body, buttonText, href = "/resume-checker") => `
    <section class="rounded-2xl border-2 border-primary bg-card p-6 text-center">
      <h2 class="text-xl font-bold mb-2">${esc(heading)}</h2>
      <p class="text-sm text-muted-foreground mb-4 max-w-md mx-auto">${esc(body)}</p>
      <a href="${href}" class="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-primary text-primary-foreground font-semibold">${esc(buttonText)}</a>
    </section>`;
  const onetBlock = (onet, heading = "Core skills per the U.S. Department of Labor") =>
    onet
      ? `<section class="rounded-2xl border border-primary/25 bg-primary/5 p-5 mb-6">
          <h2 class="font-semibold text-foreground mb-1">${esc(heading)}</h2>
          <p class="text-xs text-muted-foreground mb-3">Source: O*NET ${esc(onet.code)} — ${esc(onet.occupation)} (onetonline.org, public domain)</p>
          ${chips(onet.skills, "px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium capitalize")}
          <div class="mt-2">${chips(onet.technologies, "px-2.5 py-1 rounded-full border border-border text-xs text-foreground")}</div>
        </section>`
      : "";
  const breadcrumbNav = (parts) => breadcrumbNavHtml(parts, esc);
  const breadcrumbLd = (items) => ({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${SITE}${it.path}` })),
  });
  // STRUCTURED-B12 (SEO audit 2026-11-18): the four data pages and
  // /companies carry Home > page, as a visible trail and as its markup, as
  // the guides do, so the BreadcrumbList describes a breadcrumb a person sees.
  const dataPageCrumbs = (name) => breadcrumbNav([{ name: "Home", href: "/" }, { name }]);
  const dataPageCrumbsLd = (name, path) => breadcrumbLd([{ name: "Home", path: "/" }, { name, path }]);
  const faqLd = (faqs) => ({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  });

  // WHO IS SELLING, in the crawlable footer too, from the one constant the
  // app's footer reads (src/config/seller.ts). Nothing until the name is
  // set; with no postal address (owner 2026-12-27) the name alone, and the
  // legal pages give the support address: an address is never invented.
  const SELLER_PARTY = D.sellerParty();
  /** Each city page's last board read, carried in the ledger (get-found round 16). */
  let cityPageCache = ledgerIn && ledgerIn.cityPages && typeof ledgerIn.cityPages === "object" ? ledgerIn.cityPages : {};
  // "JOBS IN <CITY>" (get-found round 16): THE READS AND THE STATES COME
  // FIRST, as the field x city pairs' do: the field x city pages and the
  // demand hubs link a city page only when it clears its bar in this bake, and
  // both are written before the city pages. At most CITY_PAGE_READS a bake
  // from cityPageBudget (each city one list read, then one field-count read),
  // the longest since read first, the rest carried in the ledger. A city whose
  // answer did not confirm the place (an ignored filter, or searched places
  // that do not name it) is "unfiltered": its page lists nothing and is
  // noindex. Nothing is read or written until src/App.tsx routes CityJobs.
  //
  // ABOVE THE SHELL (get-found round 18): every page's footer carries a "Jobs
  // by city" row of the indexed city pages, so which ones clear the bar is
  // decided here, before the shell is built and before any page is written.
  // The reads, the budget and the ledger cache are the same; only the block
  // moved, and it is now the first board read after the facets read.
  /** Every city page path that clears the bar this bake: the only city pages any page links. */
  const cityIndexedPaths = new Set();
  // A ROW THAT STATES ONLY A ZIP CODE (get-found round 19) is placed by the
  // Census 2020 ZCTA-to-place table (src/lib/zip-place/us-zip-places.ts, public
  // domain), the one the board's location box already reads; parsed once here.
  const zipTable = D.parseZipTable(D.ZIP_PLACE_NAMES, D.ZIP_PLACE_ZIPS);
  const zipPlaceOf = (zip) => { const i = zipTable.zips.get(zip); return i === undefined ? null : zipTable.places[i] ?? null; };
  const cityPageRun = await (async () => {
    let appSource = "";
    try { appSource = readFileSync(join(root, "src/App.tsx"), "utf8"); } catch { /* none */ }
    const armed = D.cityPageRouteArmed(appSource);
    const envText9 = (() => { try { return readFileSync(join(root, ".env"), "utf8"); } catch { return ""; } })();
    const grab9 = (k) => OFFLINE ? undefined : process.env[k] || (envText9.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1]?.trim().replace(/^["']|["']$/g, "");
    const supaUrl9 = grab9("VITE_SUPABASE_URL");
    const supaKey9 = grab9("VITE_SUPABASE_PUBLISHABLE_KEY");
    const reads = new Map();
    const tried = new Set();
    const unfiltered = new Set();
    let unread = 0;
    let calls = 0;
    // A 429 earlier in this bake (the facets read) stops this block before
    // its first ask (round 17).
    const refusedBefore = boardRefusal.by;
    let refused = refusedBefore !== null;
    // One board call, counted: null when the budget refuses it or the board
    // refuses (a 429 stops every later ask: the board said no, and no client is switched).
    const askBoard = async (body) => {
      if (refused || boardRefusal.by || !cityPageBudget.take()) return null;
      calls++;
      const r = await fetch(`${supaUrl9}/functions/v1/job-board`, {
        method: "POST",
        headers: { apikey: supaKey9, Authorization: `Bearer ${supaKey9}`, "Content-Type": "application/json", "x-rb-budget": "build" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      if (r.status === 429) refused = true;
      noteBoardStatus(r.status, "the city page reads");
      let j = null;
      try { j = await r.json(); } catch { j = null; }
      return { status: r.status, body: j };
    };
    const order = armed && supaUrl9 && supaKey9 ? D.cityReadOrder(cityPageCache) : [];
    // One city at a time, its two reads in turn: 20 cities, and a refusal (here or earlier in the bake) stops the rest.
    for (const city of order) {
      if (refused) { unread++; continue; }
      try {
        const list = await askBoard(D.cityPageListBody(city));
        if (!list) { unread++; continue; }
        if (D.cityAnswerUnfiltered(city, list.status, list.body)) { unfiltered.add(city.path); continue; }
        if (list.status !== 200 || !Array.isArray(list.body?.jobs)) { unread++; tried.add(city.path); continue; }
        let facet = null;
        try { facet = await askBoard(D.cityPageFacetBody(city)); } catch { facet = null; }
        const read = D.cityReadFrom(city, list.status, list.body, facet ? { ...facet, on: TODAY } : null, D.postingPagePath, zipPlaceOf);
        if (read) reads.set(city.path, read);
        else { unread++; tried.add(city.path); }
      } catch { unread++; tried.add(city.path); }
    }
    if (armed) cityPageCache = D.nextCityCache(cityPageCache, reads, TODAY, tried, unfiltered);
    const states = { indexed: 0, thin: 0, stale: 0, uncounted: 0, unfiltered: 0 };
    for (const city of armed ? D.CITY_PAGES : []) {
      const state = D.cityPageState(cityPageCache[city.path] ?? null, TODAY);
      states[state]++;
      if (state === "indexed") cityIndexedPaths.add(city.path);
    }
    return { armed, reads, order, unread, calls, refused, refusedBefore, states, unfiltered };
  })();
  /** Each town page's last board read, carried in the ledger (get-found round 19). */
  let townPageCache = ledgerIn && ledgerIn.townPages && typeof ledgerIn.townPages === "object" ? ledgerIn.townPages : {};
  // "JOBS IN <TOWN>" UNDER ITS METRO (get-found round 19): THE READS AND THE
  // STATES, right after the city reads and above the shell, because each
  // metro's city page lists its indexed towns and a town is indexed only
  // while its metro's page is (the way in) and while at most
  // TOWN_PAGE_MAX_SHARED of its rows are also on that page. Each town is read
  // with the city pages' own two requests and judged by their own code
  // (cityReadFrom, the same bar): at most TOWN_PAGE_READS a bake from
  // townPageBudget, the longest since read first, the rest carried in the
  // ledger. A 429 anywhere earlier in this bake (the facets read, the city
  // reads) asks nothing here, and a 429 here stops every later block.
  // Nothing is read or written until src/App.tsx routes TownJobs.
  /** Every town page path that clears its bar this bake: the only town pages any page links. */
  const townIndexedPaths = new Set();
  const townPageRun = await (async () => {
    let appSource = "";
    try { appSource = readFileSync(join(root, "src/App.tsx"), "utf8"); } catch { /* none */ }
    const armed = D.townPageRouteArmed(appSource) && cityPageRun.armed;
    const envText19 = (() => { try { return readFileSync(join(root, ".env"), "utf8"); } catch { return ""; } })();
    const grab19 = (k) => OFFLINE ? undefined : process.env[k] || (envText19.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1]?.trim().replace(/^["']|["']$/g, "");
    const supaUrl19 = grab19("VITE_SUPABASE_URL");
    const supaKey19 = grab19("VITE_SUPABASE_PUBLISHABLE_KEY");
    const reads = new Map();
    const tried = new Set();
    const unfiltered = new Set();
    let unread = 0;
    let calls = 0;
    const refusedBefore = boardRefusal.by;
    let refused = refusedBefore !== null;
    // One board call, counted: null when the budget refuses it or the board
    // refuses (a 429 stops every later ask: the board said no, and no client is switched).
    const askTown = async (body) => {
      if (refused || boardRefusal.by || !townPageBudget.take()) return null;
      calls++;
      const r = await fetch(`${supaUrl19}/functions/v1/job-board`, {
        method: "POST",
        headers: { apikey: supaKey19, Authorization: `Bearer ${supaKey19}`, "Content-Type": "application/json", "x-rb-budget": "build" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      if (r.status === 429) refused = true;
      noteBoardStatus(r.status, "the town page reads");
      let j = null;
      try { j = await r.json(); } catch { j = null; }
      return { status: r.status, body: j };
    };
    const order = armed && supaUrl19 && supaKey19 ? D.cityReadOrder(townPageCache, Math.floor(D.TOWN_PAGE_READS / D.TOWN_PAGE_READS_PER_TOWN), D.TOWN_PAGES) : [];
    for (const town of order) {
      if (refused || boardRefusal.by) { unread++; continue; }
      try {
        const list = await askTown(D.cityPageListBody(town));
        if (!list) { unread++; continue; }
        if (D.cityAnswerUnfiltered(town, list.status, list.body)) { unfiltered.add(town.path); continue; }
        if (list.status !== 200 || !Array.isArray(list.body?.jobs)) { unread++; tried.add(town.path); continue; }
        let facet = null;
        try { facet = await askTown(D.cityPageFacetBody(town)); } catch { facet = null; }
        const read = D.cityReadFrom(town, list.status, list.body, facet ? { ...facet, on: TODAY } : null, D.postingPagePath, zipPlaceOf, { ownTownOnly: true, neighbours: town.neighbours });
        if (read) reads.set(town.path, read);
        else { unread++; tried.add(town.path); }
      } catch { unread++; tried.add(town.path); }
    }
    if (armed) townPageCache = D.nextCityCache(townPageCache, reads, TODAY, tried, unfiltered, D.TOWN_PAGES);
    const states = { indexed: 0, thin: 0, stale: 0, uncounted: 0, unfiltered: 0, duplicate: 0, unlinked: 0 };
    const stateOf = new Map();
    for (const town of armed ? D.TOWN_PAGES : []) {
      const metroEntry = cityPageCache[town.parent.path];
      // Its siblings indexed before it, so of two towns with the same rows one stays.
      const siblings = D.townPageSiblings(town).filter((t) => townIndexedPaths.has(t.path)).map((t) => townPageCache[t.path]?.rows ?? []);
      const state = D.townPageState(townPageCache[town.path] ?? null, TODAY, { indexed: cityIndexedPaths.has(town.parent.path), rows: Array.isArray(metroEntry?.rows) ? metroEntry.rows : [], siblings });
      states[state]++;
      stateOf.set(town.path, state);
      if (state === "indexed") townIndexedPaths.add(town.path);
    }
    return { armed, reads, order, unread, calls, refused, refusedBefore, states, unfiltered, stateOf };
  })();
  // THE FOOTER'S "JOBS BY CITY" ROW (get-found round 18): the indexed city
  // pages only, the most openings first, at most FOOTER_CITY_MAX
  // (src/lib/footer-cities.ts). The same list rides in every page's head
  // (FOOTER_CITY_DATA_ID), where src/components/Footer.tsx reads it, so the
  // app's footer links exactly the cities the crawler's footer links, and a
  // page with no baked list (no bake, a city not yet counted) links none.
  const FOOTER_CITIES = D.footerCityLinks(D.CITY_PAGES.filter((c) => cityIndexedPaths.has(c.path)).map((c) => ({
    to: c.path,
    label: D.fieldCityPlace(c.metro),
    total: Number(cityPageCache[c.path]?.total) || 0,
  })));
  const FOOTER_CITY_SCRIPT = D.footerCitiesScript(FOOTER_CITIES);
  const SELLER_LINE = SELLER_PARTY ? `<p class="mt-4 text-center text-xs text-muted-foreground">Sold by ${esc(SELLER_PARTY.legalName)}${SELLER_PARTY.postalAddress ? `, ${esc(SELLER_PARTY.postalAddress)}` : ""}.</p>` : "";
  // The party and controller lines, worded as src/components/SellerIdentity.tsx words them.
  const partyTail = (p) => (p.postalAddress ? `${esc(p.legalName)}, ${esc(p.postalAddress)}.` : `${esc(p.legalName)}, whom you can reach at ${esc(D.SELLER_CONTACT_EMAIL)}.`);
  const FOOTER_AGENTS_LABEL = D.EN_LOCALE?.footer?.links?.agents || "Connect your agent";
  // THE HEADER AND THE FOOTER ARE THE APP'S OWN LISTS (B04, LINK-03): one
  // module, src/lib/site-links.ts, which src/components/Footer.tsx renders
  // too, each label in the app's English (the main locale). The two typed
  // lists had drifted until the crawler's footer linked none of /guides, the
  // ATS guides, /builder, /data-api or the legal pages.
  //
  // A TRANSLATED PAGE'S SHELL IS IN ITS OWN LANGUAGE (SEO audit 2026-11-18,
  // CONTENT-N4): /fr/normes-cv/france printed "Companies hiring" and
  // "Pricing" around French text, 19 to 31% of a translated page's words in
  // English. A page with a `lang` takes that locale's labels (a key it lacks
  // keeps the English one), as React's Header and Footer now do on the same
  // addresses (src/lib/locale-from-path.ts).
  const siteLinkHtml = (link, cls, locale = D.EN_LOCALE) => `<a href="${link.to}" class="${cls}">${esc(D.siteLinkLabel(link, locale))}</a>`;
  const localeFiles = new Map();
  const readLocaleJson = (dir, lang) => {
    const key = `${dir}/${lang}`;
    if (!localeFiles.has(key)) {
      let v = null;
      for (const name of [lang, String(lang).split("-")[0]]) {
        const f = join(root, dir, `${name}.json`);
        if (v === null && existsSync(f)) { try { v = JSON.parse(readFileSync(f, "utf8")); } catch { v = null; } }
      }
      localeFiles.set(key, v);
    }
    return localeFiles.get(key);
  };
  const shellLocale = (lang) => (!lang || lang === "en" ? D.EN_LOCALE : readLocaleJson("src/i18n/locales", lang) ?? D.EN_LOCALE);
  const SHELL_HEADER_NAV = D.BAKED_HEADER_LINKS.map((l) => siteLinkHtml(l, "hover:text-foreground")).join("\n          ");
  const SHELL_FOOTER_NAV = D.BAKED_FOOTER_LINKS.map((l) => siteLinkHtml(l, "hover:text-foreground")).join("\n          ");
  const shellNavs = new Map([["en", { SHELL_HEADER_NAV, SHELL_FOOTER_NAV }]]);
  /** The header and footer link rows in a page's language (English for a page with none). */
  const shellNavFor = (lang) => {
    const k = lang || "en";
    if (!shellNavs.has(k)) {
      const loc = shellLocale(lang);
      shellNavs.set(k, {
        SHELL_HEADER_NAV: D.BAKED_HEADER_LINKS.map((l) => siteLinkHtml(l, "hover:text-foreground", loc)).join("\n          "),
        SHELL_FOOTER_NAV: D.BAKED_FOOTER_LINKS.map((l) => siteLinkHtml(l, "hover:text-foreground", loc)).join("\n          "),
      });
    }
    return shellNavs.get(k);
  };
  /** The skip link's words in a translated page's language (the site-shell shard), or null to keep the template's English. */
  const skipLinkFor = (lang) => {
    if (!lang || lang === "en") return null;
    const v = readLocaleJson("src/i18n/shards/site-shell", lang)?.siteShell?.skipToMain;
    return typeof v === "string" && v.trim() ? v : null;
  };
  // Static shell around page content: simple header/footer so crawlers see
  // site-wide internal links. The SPA replaces all of it on hydration. The
  // header's links wrap: in one row they made every baked page 10-13 px
  // wider than a 320 px phone (review round 2026-10-26).
  /** The footer's "Jobs by city" row in a page's language (its eyebrow; the places are names), or "" with no indexed city. */
  const footerCityNav = (lang) => {
    if (!FOOTER_CITIES.length) return "";
    const label = D.siteLinkLabel({ to: "", key: "footer.jobsByCity", fallback: "Jobs by city" }, shellLocale(lang));
    return `
        <nav aria-label="${esc(label)}" class="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <span>${esc(label)}</span>
          ${FOOTER_CITIES.map((c) => `<a href="${c.to}" class="hover:text-foreground">${esc(c.label)}</a>`).join("\n          ")}
        </nav>`;
  };
  const shell = (contentHtml, lang) => {
    const { SHELL_HEADER_NAV, SHELL_FOOTER_NAV } = shellNavFor(lang);
    return `
    <div class="min-h-screen bg-background" ${lang ? `lang="${lang}"` : ""}>
      <header class="py-4 border-b border-border"><div class="container flex items-center justify-between gap-4">
        <a href="/" class="font-bold text-foreground">Resume Booster</a>
        <nav class="flex flex-wrap justify-end gap-x-4 gap-y-1 text-sm text-muted-foreground">
          ${SHELL_HEADER_NAV}
        </nav>
      </div></header>
      <main id="main-content" tabindex="-1" class="pt-10 pb-20"><div class="container max-w-3xl">${contentHtml}</div></main>
      <footer class="py-10 border-t border-border"><div class="container">
        <nav class="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          ${SHELL_FOOTER_NAV}
        </nav>${footerCityNav(lang)}
        ${SELLER_LINE}
      </div></footer>
    </div>`;
  };

  // ---- Write one page ----
  // composeHtml (top of file) does the head and body surgery; this hands it
  // the bake's template and helpers and writes what comes back.
  const renderFile = (page) => {
    const composed = composeHtml(page, { template, D, esc, shell, preloadFor, publicHref, routeTailFor, skipLinkFor, onTruncated: (t) => truncatedDescriptions.push(t) });
    // A page's own data for the React page that renders over it (get-found
    // round 5: the field x city read), in the head, where it outlives the
    // first render that replaces #root.
    // Every page's head also carries the footer's city row (get-found round
    // 18), the fallback shell included, so the app's footer renders the row
    // the crawler's footer printed on any address the app serves.
    const headData = `${typeof page.headData === "string" ? page.headData : ""}${FOOTER_CITY_SCRIPT ? `\n${FOOTER_CITY_SCRIPT}` : ""}`;
    const html = headData ? composed.replace("</head>", () => `${headData}\n</head>`) : composed;

    if (page.isFallback) {
      writeFileSync(join(dist, "index.html"), html);
      return;
    }
    const { path } = page;
    // Write BOTH layouts: <path>/index.html (served for "/path/") and
    // <path>.html (what sirv-style servers — vite preview included — resolve
    // for the extensionless "/path" our links and sitemap actually use).
    // Together they cover every static-host convention.
    const outDir = join(dist, ...path.split("/").filter(Boolean));
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "index.html"), html);
    writeFileSync(join(dist, ...path.split("/").filter(Boolean)) + ".html", html);
  };

  let count = 0;
  const writtenPaths = [];
  const truncatedDescriptions = [];

  // A PATH WHOSE LAST SEGMENT CONTAINS A DOT 404s WITHOUT A TRAILING SLASH.
  //
  // Measured live 2026-08-15: /jobs/company/careers.amd.com returns HTTP 404
  // with a 9-byte "Not found", while /jobs/company/careers.amd.com/ and
  // .../careers.amd.com.html both return 200 with the correct page. The host
  // reads the dot as a file extension, looks for a static asset by that exact
  // name, and 404s instead of falling through to the SPA. 25 of the 485
  // company URLs in the sitemap had dotted slugs — Phenom-style tokens that
  // ARE hostnames — and all 25 were dead. Not a sample: 25/25 dotted failed,
  // 460/460 plain succeeded, so this is deterministic routing, not flakiness.
  //
  // It broke humans too, not only crawlers: the same URL 404s under a normal
  // Chrome user-agent. Internal SPA navigation was fine, which is why nobody
  // saw it — only a cold load of the published URL fails, which is exactly
  // what a crawler and a pasted link both do.
  //
  // The files are already written both ways (see renderFile). This picks the
  // form that actually resolves for the sitemap and the canonical.
  const publicHref = (p) => (/\.[^/]*$/.test(p) ? `${p}/` : p);
  // A page that names another as canonical, or is marked noindex, still gets a
  // file — it has to, or the host serves it the homepage — but it stays OUT of
  // the sitemap. Submitting a URL for indexing while telling the crawler not to
  // index it is a contradiction Search Console reports as an error.
  /** path -> { fp, stated } for every page this bake wrote. */
  const pageFingerprints = new Map();
  /** Retired claims found in what this bake wrote, outside the employers' own posting text: logged at the end, loudly. */
  const retiredFound = [];
  const checkRetired = (path, text, sales = false) => {
    const found = retiredClaimsIn(text, { sales });
    if (found.length) retiredFound.push({ path, found });
  };
  /** Banned source phrases found in what this bake wrote (R5a, R6a): logged at the end, loudly. */
  const bannedFound = [];
  const checkBanned = (path, text) => {
    const found = bannedSourcePhrasesIn(text);
    if (found.length) bannedFound.push({ path, found });
  };
  /** JobPosting markup this bake would not stand behind (SEO-003, SEO-016): logged at the end, loudly. */
  const markupFound = [];
  /** Google for Jobs readiness (postingMarkupReadiness): logged at the end, and written to PRERENDER_G4J_REPORT when that names a file. */
  let g4jReadiness = null;
  const write = (page) => {
    // THE PAGE'S DATES BEFORE ITS MARKUP (B09, DATE-09): the sitemap's
    // lastmod and the dateModified a page's markup states come from one
    // pageDates result. A page whose JSON-LD carries that date hands a
    // function, called with the lastmod the sitemap will print.
    const said = `${page.title}\n${page.description}\n${page.content}`;
    const fpEntry = {
      fp: contentFingerprint(said, { blindCounts: COUNT_BEARING(page.path) }),
      legacyFp: contentFingerprint(said),
      stated: typeof page.lastmod === "string" ? page.lastmod : null,
      exact: page.lastmodExact === true,
      // CRAWL-9: a posting page's lastmod is never before the date its
      // employer states (the fingerprint is blind to dates, so a re-dated
      // posting kept the lastmod of its first text).
      floor: typeof page.lastmodFloor === "string" ? page.lastmodFloor : null,
      // SEO-012: the title, count-blind on a page whose numbers are measured
      // at the build, so IndexNow is told of a page whose title changed and
      // never of a count that moved.
      th: contentFingerprint(String(page.title ?? ""), { blindCounts: COUNT_BEARING(page.path) }),
    };
    const dates = pageDates({ fp: fpEntry.fp, legacyFp: fpEntry.legacyFp, prior: priorPages[page.path], today: TODAY, stated: fpEntry.stated, exact: fpEntry.exact, floor: fpEntry.floor });
    const built = typeof page.jsonLd === "function" ? { ...page, jsonLd: page.jsonLd(dates.lastmod) } : page;
    renderFile(built);
    // Not the posting pages (the employer's own text) and not /changelog (a
    // dated record of what was announced, not a live offer).
    if (!String(page.path).startsWith("/jobs/posting/") && page.path !== "/changelog") {
      const crawlerSaid = crawlerText(`${page.title} ${page.description} ${page.content} ${JSON.stringify(built.jsonLd ?? [])}`);
      checkRetired(page.path, crawlerSaid, page.path === "/" || page.path === "/pricing");
      checkBanned(page.path, crawlerSaid);
    } else if (typeof page.ownText === "string") {
      // A posting page's own sentences, never the employer's description.
      checkBanned(page.path, crawlerText(page.ownText));
    }
    if (!page.canonical && !page.robots) writtenPaths.push(page.path);
    // S3: what the page says, blind to its date stamps, so the sitemap date
    // moves only when the page does; SEO-025: blind to its counts too on a
    // page whose numbers are measured at the build (prerender-pages.mjs
    // pageDates). The old fingerprint rides along so the switch itself
    // re-dates nothing.
    pageFingerprints.set(page.path, fpEntry);
    count++;
  };

  // ---- /industries index ----
  {
    const slugs = Object.keys(D.INDUSTRY_KEYWORDS).sort();
    write({
      path: "/industries",
      title: `Resume Keywords by Industry — ${NIND} Fields Covered`,
      description: `ATS keywords, recognized job titles, and expected certifications for ${NIND} industries — straight from the detection engine of a real resume scanner.`,
      // SEO audit 2026-12-27 (CRUMB-1): Home > this page, shown and marked
      // up alike, as STRUCTURED-B12 gave the data pages; it carried neither.
      jsonLd: [dataPageCrumbsLd("Industries", "/industries")],
      content: `
        ${dataPageCrumbs("Industries")}
        <h1 class="text-3xl font-bold mb-3">Resume keywords, by industry</h1>
        <p class="text-muted-foreground mb-8">Every page below is generated from the live data our scanner uses — the keywords it weights, the titles it recognizes, the certifications it anchors on, and (where available) skills sourced from the U.S. Department of Labor's O*NET database. ${slugs.length} industries, updated whenever the engine improves.</p>
        <div class="grid sm:grid-cols-2 gap-2.5">${slugs.map((s) => `<a href="/industries/${s}" class="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground"><span class="capitalize">${esc(label(s))}</span></a>`).join("")}</div>
        <div class="mt-8">${cta("See how your resume scores — free", "Full diagnostic report in seconds. No signup; your resume is deleted within 7 days.", "Scan my resume free")}</div>`,
    });
  }

  // ---- /industries/:slug (58) ----
  for (const [slug, data] of Object.entries(D.INDUSTRY_KEYWORDS)) {
    const name = label(slug);
    const keywords = uniq(data.primary).slice(0, 24);
    const titles = uniq(data.titles).slice(0, 18);
    const certs = uniq(data.certifications).slice(0, 12);
    const onet = D.ONET_EXPECTATIONS[slug];
    const subs = D.SUB_INDUSTRY_TAXONOMY[slug] || [];
    // Only the field's role pages that stand as their own page (F06,
    // CONTENT-2): a short spelling names its full-name page as canonical, so
    // the field links the full-name page, as React's /industries page does.
    const roles = D.indexableRolesForIndustry(slug);
    const note = D.SCREENER_NOTES[slug];
    // CONTENT-N1: the shared helper, so every industry page is linked by its siblings.
    const related = D.relatedIndustries(slug, D.INDUSTRY_KEYWORDS, D.INDUSTRY_TO_CATEGORY);
    // CONTENT-N8: the field lander React links, in the bytes a crawler reads.
    const fieldSlug = D.INDUSTRY_TO_CATEGORY[slug] ?? null;
    const industryFaqs = D.buildIndustryFaqs({ name, keywords, certifications: certs, screenerNote: note });
    const head = D.industryKeywordsHead(slug, keywords);
    const lower = inSentence(name);
    write({
      path: `/industries/${slug}`,
      // hreflang must be declared on BOTH sides of a language pair or
      // crawlers ignore it — the ES pages already point here.
      hreflang: D.ES_INDUSTRIES[slug] ? { en: `/industries/${slug}`, es: `/es/industrias/${slug}` } : null,
      // The head React's /industries page prints (src/lib/seo/keyword-pages.ts):
      // the field's name first, so no two pages share a description.
      title: head.title,
      description: head.description,
      jsonLd: [
        breadcrumbLd([{ name: "Home", path: "/" }, { name: "Industries", path: "/industries" }, { name, path: `/industries/${slug}` }]),
        ...(industryFaqs.length ? [faqLd(industryFaqs)] : []),
      ],
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "Industries", href: "/industries" }, { name }])}
        <h1 class="text-3xl font-bold mb-3">${esc(name)} Resume Keywords &amp; ATS Expectations</h1>
        <p class="text-muted-foreground mb-8">This isn't an article — it's the live data our resume scanner uses to analyze ${esc(lower)} resumes. When the engine improves, this page updates with it.</p>
        ${fieldSlug ? `<p class="mb-8 -mt-4"><a href="/jobs/field/${fieldSlug}" class="text-primary font-medium">See live ${esc(lower)} openings on the job board →</a> <span class="text-xs text-muted-foreground">pulled from companies' official job boards, re-read through the day</span></p>` : ""}
        ${onetBlock(onet)}
        <section class="mb-8"><h2 class="text-xl font-bold mb-2">Keywords ATS systems expect on ${esc(lower)} resumes</h2>${kwChips(keywords, slug)}</section>
        <section class="mb-8"><h2 class="text-xl font-bold mb-2">Job titles recruiters recognize in this field</h2>${chips(titles.map((t) => displayKeyword(t, slug)), "px-2.5 py-1 rounded-lg bg-card border border-border text-sm text-muted-foreground capitalize")}</section>
        ${certs.length ? `<section class="mb-8"><h2 class="text-xl font-bold mb-2">Certifications that anchor ${esc(D.withArticle(lower))} resume</h2>${chips(certs, "px-2.5 py-1 rounded-lg bg-success/5 border border-success/25 text-sm text-foreground uppercase")}</section>` : ""}
        ${subs.length ? `<section class="mb-8"><h2 class="text-xl font-bold mb-2">Specializations our scanner distinguishes within ${esc(lower)}</h2><div class="space-y-2">${subs.map((sub) => `<div class="rounded-xl border border-border bg-card p-3"><p class="text-sm font-medium text-foreground">${esc(sub.label)}</p><p class="text-xs text-muted-foreground capitalize">Signals: ${esc(sub.signals.slice(0, 6).join(", "))}</p></div>`).join("")}</div></section>` : ""}
        ${note ? `<section class="rounded-2xl border border-warning/30 bg-warning/5 p-5 mb-8"><h2 class="font-semibold text-foreground mb-1">What screeners check first in ${esc(lower)}</h2><p class="text-sm text-muted-foreground">${esc(note)}</p></section>` : ""}
        ${industryFaqs.length ? `<section class="mb-8"><h2 class="text-xl font-bold mb-3">Common questions</h2><div class="space-y-3">${industryFaqs.map((f) => `<div class="rounded-2xl border border-border bg-card p-4"><h3 class="font-semibold text-foreground text-sm mb-1.5">${esc(f.q)}</h3><p class="text-xs text-muted-foreground leading-relaxed">${esc(f.a)}</p></div>`).join("")}</div></section>` : ""}
        ${cta(`See how your resume scores against this data — free`, "A full diagnostic report in seconds: missing keywords, ATS parsing, weakest bullets rewritten, and a fix plan. No signup; your resume is deleted within 7 days.", "Scan my resume free")}
        ${D.ES_INDUSTRIES[slug] ? `<p class="text-xs text-muted-foreground mb-4"><a href="/es/industrias/${slug}" class="text-primary">Versión en español →</a></p>` : ""}
        ${roles.length ? `<section class="mt-8"><h2 class="text-xl font-bold mb-2">Role-specific keyword guides</h2><div class="flex flex-wrap gap-1.5">${roles.map((r) => `<a href="/roles/${r.slug}" class="px-3 py-1.5 rounded-full border border-primary/40 text-primary text-sm">${esc(r.title)} resume keywords →</a>`).join("")}</div></section>` : ""}
        <nav class="mt-8 flex flex-wrap gap-2 text-xs">${related.map((s) => pill(`/industries/${s}`, `${label(s)} keywords →`)).join("")}${pill("/industries", "All industries")}</nav>
        <p class="text-xs text-muted-foreground mt-8">Methodology: keyword and title lists come directly from the detection tables our scanner runs on every ${esc(lower)} resume, validated by a pinned regression suite. O*NET data is public domain from the U.S. Department of Labor. See <a href="/methodology" class="underline">our methodology</a>.</p>`,
    });
  }

  // ---- /roles/:slug (~174) ----
  for (const role of Object.values(D.ROLE_PAGES)) {
    const data = D.INDUSTRY_KEYWORDS[role.industry];
    if (!data) continue;
    const indName = label(role.industry);
    const keywords = uniq(data.primary).slice(0, 20);
    const certs = uniq(data.certifications).slice(0, 10);
    // L1-05: /roles/pilot cited Aircraft Mechanics as the Department of
    // Labor's word on pilots. The industry's occupation is cited only when it
    // names this role (src/lib/onet-match.ts).
    const onet = D.onetForRole(role, D.ONET_EXPECTATIONS[role.industry]);
    const copy = D.roleListCopy(role.title, indName);
    const relatedTitles = uniq(data.titles).filter((t) => t.toLowerCase() !== role.title.toLowerCase()).slice(0, 10);
    // The field's indexable role pages, less this one and the page it defers
    // to: two spellings of one page link the same set (F06, CONTENT-2).
    const siblings = D.siblingRolePages(role);
    const head = D.roleKeywordsHead(role.title, role.industry, keywords);
    write({
      path: `/roles/${role.slug}`,
      // A SHORT SPELLING OF A FULL-NAME PAGE IS THAT PAGE (SEO audit
      // 2026-11-18, CONTENT-2; F06): /roles/rn printed /roles/registered-nurse's
      // text word for word, both indexable and self-canonical. It keeps its
      // address and names the full-name page; write() then keeps it out of the
      // sitemap. RoleKeywords.tsx names the same canonical.
      canonical: role.canonicalSlug ? `/roles/${role.canonicalSlug}` : null,
      title: head.title,
      description: head.description,
      jsonLd: [breadcrumbLd([{ name: "Home", path: "/" }, { name: "Industries", path: "/industries" }, { name: indName, path: `/industries/${role.industry}` }, { name: role.title, path: `/roles/${role.slug}` }])],
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "Industries", href: "/industries" }, { name: indName, href: `/industries/${role.industry}` }, { name: role.title }])}
        <h1 class="text-3xl font-bold mb-3">${esc(role.title)} Resume Keywords &amp; ATS Expectations</h1>
        <p class="text-muted-foreground mb-8">${esc(copy.intro)}</p>
        ${D.INDUSTRY_TO_CATEGORY[role.industry] ? `<p class="mb-8 -mt-4"><a href="/jobs/field/${D.INDUSTRY_TO_CATEGORY[role.industry]}" class="text-primary font-medium">Live ${esc(D.BOARD_CATEGORY_LABELS[D.INDUSTRY_TO_CATEGORY[role.industry]])} jobs on the board →</a></p>` : ""}
        ${onetBlock(onet)}
        <section class="mb-8"><h2 class="text-xl font-bold mb-2">${esc(copy.keywordsHeading)}</h2>${kwChips(keywords, role.industry)}</section>
        ${certs.length ? `<section class="mb-8"><h2 class="text-xl font-bold mb-2">${esc(copy.certsHeading)}</h2>${chips(certs, "px-2.5 py-1 rounded-lg bg-success/5 border border-success/25 text-sm text-foreground uppercase")}</section>` : ""}
        ${relatedTitles.length ? `<section class="mb-8"><h2 class="text-xl font-bold mb-2">${esc(copy.relatedHeading)}</h2>${chips(relatedTitles.map((t) => displayKeyword(t, role.industry)), "px-2.5 py-1 rounded-lg bg-card border border-border text-sm text-muted-foreground capitalize")}</section>` : ""}
        ${cta(`Scan your ${inSentence(role.title)} resume against this data — free`, "A full diagnostic report in seconds: missing keywords, ATS parsing, weakest bullets rewritten, and a fix plan. No signup; your resume is deleted within 7 days.", "Scan my resume free")}
        <nav class="mt-8 flex flex-wrap gap-2 text-xs">${siblings.map((r) => pill(`/roles/${r.slug}`, `${r.title} keywords →`)).join("")}${pill(`/industries/${role.industry}`, `All ${indName} keywords →`)}</nav>
        <p class="text-xs text-muted-foreground mt-8">Methodology: these lists come directly from the detection tables our scanner runs on every ${esc(inSentence(indName))} resume, validated by a pinned regression suite. See <a href="/methodology" class="underline">our methodology</a>.</p>`,
    });
  }

  // ---- /vs/:slug (5) ----
  for (const c of Object.values(D.COMPETITORS)) {
    // "ChatGPT & Claude" are two products (CONTENT-6): the verbs come from the data.
    const w = D.competitorWords(c);
    const wins = c.rows.filter((r) => r.usWins);
    const losses = c.rows.filter((r) => !r.usWins);
    const faqs = [
      { q: `Is Resume Booster a good free alternative to ${c.name}?`, a: `For resume analysis, yes: the free scan is a full diagnostic report with no sign-up. ${c.name} ${w.is} stronger in other areas, so the honest answer depends on what you need most.` },
      { q: `Where does Resume Booster beat ${c.name}?`, a: wins.map((r) => `${r.dim}: ${r.us}`).join(" ") },
      { q: `Where ${w.is} ${c.name} better than Resume Booster?`, a: losses.length ? losses.map((r) => `${r.dim}: ${r.them}`).join(" ") : `${c.name}'s ${w.productChanges} over time; run both free tiers and compare.` },
    ];
    write({
      path: `/vs/${c.slug}`,
      title: `Resume Booster vs ${c.name} — An Honest Comparison`,
      description: fitDesc(
        `How Resume Booster's free diagnostic scan compares to ${c.name}: free-tier depth, score transparency, verified output — and where ${c.name} ${w.is} genuinely stronger.`,
        `How Resume Booster's free resume scan compares to ${c.name}: free-tier depth and score transparency, and where ${c.name} ${w.is} genuinely stronger.`,
        `How Resume Booster's free resume scan compares to ${c.name}, and where ${c.name} ${w.is} genuinely stronger.`,
      ),
      // SEO audit 2026-12-27 (CRUMB-1): Home > this page, shown and marked
      // up alike, as STRUCTURED-B12 gave the data pages; it carried neither.
      jsonLd: [faqLd(faqs), dataPageCrumbsLd(`Resume Booster vs ${c.name}`, `/vs/${c.slug}`)],
      content: `
        ${dataPageCrumbs(`Resume Booster vs ${c.name}`)}
        <h1 class="text-3xl font-bold mb-3">Resume Booster vs ${esc(c.name)}</h1>
        <p class="text-muted-foreground mb-2">${esc(c.intro)} An honest comparison — including the rows where ${esc(c.name)} ${w.is} stronger. Every claim in our column is verifiable by running one free scan; claims about ${esc(c.name)} reflect their ${w.product} as of mid-2026 and may change.</p>
        <p class="text-xs text-muted-foreground mb-8">${esc(c.name)} ${w.trademark}; we're not affiliated.</p>
        <div class="space-y-3 mb-10">${c.rows.map((r) => `
          <div class="rounded-2xl border border-border bg-card p-4">
            <p class="text-xs font-semibold uppercase text-muted-foreground mb-2">${esc(r.dim)}</p>
            <div class="grid sm:grid-cols-2 gap-3">
              <div class="rounded-xl p-3 border ${r.usWins ? "border-success/25 bg-success/5" : "border-border"}"><p class="text-xs font-semibold text-foreground mb-1">Resume Booster</p><p class="text-xs text-muted-foreground">${esc(r.us)}</p></div>
              <div class="rounded-xl p-3 border ${!r.usWins ? "border-primary/25 bg-primary/5" : "border-border"}"><p class="text-xs font-semibold text-foreground mb-1">${esc(c.name)}</p><p class="text-xs text-muted-foreground">${esc(r.them)}</p></div>
            </div>
          </div>`).join("")}</div>
        <section class="mb-10"><h2 class="text-2xl font-bold mb-4">Common questions</h2><div class="space-y-3">${faqs.map((f) => `<div class="rounded-2xl border border-border bg-card p-4"><h3 class="font-semibold text-foreground text-sm mb-1.5">${esc(f.q)}</h3><p class="text-xs text-muted-foreground">${esc(f.a)}</p></div>`).join("")}</div></section>
        ${cta("The comparison that matters: run both, free", "Our free scan gives you the full diagnostic — no signup, no gating, and your resume is deleted within 7 days. Compare the reports yourself; that's the honest test.", "Run the free scan")}
        <nav class="mt-6 flex flex-wrap gap-2 text-xs">${Object.values(D.COMPETITORS).filter((o) => o.slug !== c.slug).map((o) => pill(`/vs/${o.slug}`, `vs ${o.name} →`)).join("")}</nav>`,
    });
  }

  // ---- /ats/:vendor (4) ----
  // EACH GUIDE'S DATED COUNT (SEO audit 2026-11-28, upgrade 12): the system's
  // row in the transparency cache this bake already read for /pay-transparency
  // (coverage.by_source), dated by the cache's own computed_at, in the words
  // the React page prints (D.atsGuideCountSentence). Unread or no row: no line.
  const atsBySource = transparencyCache && typeof transparencyCache === "object" ? transparencyCache.coverage?.by_source : null;
  const atsCountAt = transparencyCache && typeof transparencyCache === "object" ? transparencyCache.computed_at : null;
  for (const [vendor, data] of Object.entries(D.VENDORS)) {
    const countLine = D.atsGuideCountSentence(data, atsBySource, atsCountAt);
    if (!countLine) console.warn(`[prerender-seo] /ats/${vendor}: no per-source count for "${data.source}" — the page prints no count line`);
    write({
      path: `/ats/${vendor}`,
      title: `${data.headline} | Resume Booster`,
      // Whole sentences (B09, DESC-10): a slice at 155 ended all four of
      // these descriptions mid-word ("... A", "... reduce ho"). An answer
      // whose whole sentences that fit say too little (Greenhouse's first is
      // 40 characters) gives way to the page's own one-line summary.
      description: atsGuideDescription(data),
      // BREADCRUMBS IN THE MARKUP TOO (SEO-F18): the visible trail's middle
      // step has no page, so the markup names the two that do.
      jsonLd: [faqLd(data.behaviors), breadcrumbLd([{ name: "Home", path: "/" }, { name: data.name, path: `/ats/${vendor}` }])],
      // The trail a person sees is the markup's (get-found round 7): the
      // unlinked "ATS guides" step named a page that does not exist.
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: data.name }])}
        <h1 class="text-3xl font-bold mb-3">${esc(data.headline)}</h1>
        <p class="text-muted-foreground mb-8">These are documented parsing behaviors of ${esc(data.name)}, so you know what to check. Our free scan checks your own file for the layout problems a parser trips on: multiple columns and tables (on a PDF upload), tab-aligned text, symbol bullets, very long lines and non-standard section headings.</p>
        ${countLine ? `<p class="text-sm text-muted-foreground mb-8" data-ats-count="${esc(data.source)}">${esc(countLine)}</p>` : ""}
        <div class="space-y-5 mb-10">${data.behaviors.map((b) => `<section class="rounded-2xl border border-border bg-card p-5"><h2 class="font-semibold text-foreground mb-2">${esc(b.q)}</h2><p class="text-sm text-muted-foreground">${esc(b.a)}</p></section>`).join("")}</div>
        ${data.form ? `<section class="mb-10" data-ats-form="${esc(data.source)}"><h2 class="text-xl font-bold mb-3">What the application form asks</h2><p class="text-sm text-muted-foreground mb-3">${esc(data.form.intro)}</p><ul class="list-disc pl-5 space-y-1.5 text-sm text-muted-foreground mb-3">${data.form.asks.map((a) => `<li>${esc(a)}</li>`).join("")}</ul><p class="text-sm text-muted-foreground">${esc(data.form.note)}</p></section>` : ""}
        ${cta(`Test your resume against ${data.name} — free`, `Our free scan checks your actual file as part of its ${D.SCAN_CHECK_COUNT}-point scan, including formatting checks for ${D.homeAndList(D.VENDOR_CHECK_SYSTEMS, "en")}. No signup; your resume is deleted within ${D.REPORT_CACHE_DAYS} days.`, "Run the free check")}
        <nav class="mt-6 flex flex-wrap gap-2 text-xs">${Object.keys(D.VENDORS).filter((v) => v !== vendor).map((v) => pill(`/ats/${v}`, `${D.VENDORS[v].name} guide →`)).join("")}</nav>`,
    });
  }

  // ---- /es/industrias/:slug (15) ----
  for (const [slug, name] of Object.entries(D.ES_INDUSTRIES)) {
    const data = D.INDUSTRY_KEYWORDS[slug];
    if (!data) continue;
    // The page's own model (S14X-214): every Spanish term and title the
    // engine knows, the English list with every Spanish term left out.
    const { esKeywords, esTitles, enKeywords } = D.esIndustryTerms(slug, data);
    write({
      path: `/es/industrias/${slug}`,
      lang: "es",
      hreflang: { en: `/industries/${slug}`, es: `/es/industrias/${slug}` },
      // One head with the React page (upgrade 14, esIndustryKeywordsHead); a snippet opens with a capital (SEO-F16).
      title: D.esIndustryKeywordsHead(slug, name, esKeywords).title,
      description: D.esIndustryKeywordsHead(slug, name, esKeywords).description,
      // The Spanish pages carried no breadcrumb markup while the English
      // twins did (SEO-034).
      jsonLd: [breadcrumbLd([{ name: "Inicio", path: "/" }, { name: "Industrias", path: "/industries" }, { name, path: `/es/industrias/${slug}` }])],
      content: `
        ${breadcrumbNav([{ name: "Inicio", href: "/" }, { name: "Industrias", href: "/industries" }, { name }])}
        <h1 class="text-3xl font-bold mb-3">Palabras clave para currículum de ${esc(name)}</h1>
        <p class="text-muted-foreground mb-8">Esto no es un artículo — son los datos reales que nuestro escáner usa para analizar currículums de ${esc(name.toLowerCase())}, incluida la detección nativa en español.</p>
        <section class="mb-8"><h2 class="text-xl font-bold mb-2">Términos en español que nuestro motor reconoce</h2>${chips(esKeywords)}</section>
        ${esTitles.length ? `<section class="mb-8"><h2 class="text-xl font-bold mb-2">Títulos profesionales reconocidos</h2>${chips(esTitles, "px-2.5 py-1 rounded-lg bg-card border border-border text-sm text-muted-foreground capitalize")}</section>` : ""}
        <section class="mb-8"><h2 class="text-xl font-bold mb-2">Términos en inglés que los ATS también esperan</h2>${chips(enKeywords)}</section>
        ${D.INDUSTRY_TO_CATEGORY[slug] ? `<p class="mb-8"><a href="/jobs/field/${D.INDUSTRY_TO_CATEGORY[slug]}" class="text-primary font-medium">Ver empleos activos de este campo en el tablón →</a> <span class="text-xs text-muted-foreground">extraídos de las bolsas oficiales de las empresas, reverificados todo el día</span></p>` : ""}
        ${cta("Escanea tu currículum gratis — también en español", "Informe diagnóstico completo en segundos: palabras clave faltantes, cómo leen tu archivo los sistemas ATS, tus viñetas más débiles reescritas y un plan de mejoras. Sin registro; tu currículum se borra en un máximo de 7 días.", "Escanear mi currículum gratis", "/es/revisar-curriculum")}
        <nav class="mt-8 flex flex-wrap gap-2 text-xs">${Object.entries(D.ES_INDUSTRIES).filter(([s]) => s !== slug).map(([s, n]) => pill(`/es/industrias/${s}`, `${n} →`)).join("")}${pill("/es/revisar-curriculum", "Revisar mi currículum gratis →")}${pill(`/industries/${slug}`, "English version →")}</nav>`,
    });
  }

  // ---- Tool landing pages (4, incl. Spanish) ----
  for (const cfg of Object.values(D.TOOL_LANDINGS)) {
    write({
      path: cfg.path,
      lang: cfg.lang || null,
      hreflang: cfg.alternates || null,
      title: cfg.title,
      description: fitSentence(cfg.description),
      jsonLd: [faqLd(cfg.faqs)],
      content: `
        <h1 class="text-3xl font-bold mb-3">${esc(cfg.heading)}</h1>
        <p class="text-muted-foreground mb-6">${esc(cfg.intro)}</p>
        <ul class="space-y-1.5 mb-8">${cfg.bullets.map((b) => `<li class="text-sm text-muted-foreground">✓ ${esc(b)}</li>`).join("")}</ul>
        ${cta(cfg.lang === "es" ? "Escanea tu currículum gratis" : "Run the free scan now", cfg.lang === "es" ? `Informe completo en ${D.SCAN_RESULTS_WITHIN_SECONDS} segundos como máximo. Sin registro; tu currículum se borra en un máximo de 7 días.` : `Full diagnostic report within ${D.SCAN_RESULTS_WITHIN_SECONDS} seconds. No sign-up; your resume is deleted within 7 days.`, cfg.lang === "es" ? "Escanear mi currículum gratis" : "Scan my resume free", cfg.lang === "es" ? "/es/revisar-curriculum" : "/resume-checker")}
        <section class="mt-10"><h2 class="text-2xl font-bold mb-4">${cfg.lang === "es" ? "Preguntas frecuentes" : "Common questions"}</h2><div class="space-y-4">${cfg.faqs.map((f) => `<div class="rounded-2xl border border-border bg-card p-5"><h3 class="font-semibold text-foreground mb-1.5">${esc(f.q)}</h3><p class="text-sm text-muted-foreground">${esc(f.a)}</p></div>`).join("")}</div></section>`,
    });
  }

  // ---- /guides index + articles ----
  {
    const guides = Object.values(D.GUIDES);
    write({
      path: "/guides",
      title: D.GUIDES_INDEX_TITLE,
      description: fitSentence(D.GUIDES_INDEX_DESCRIPTION),
      // SEO audit 2026-12-27 (CRUMB-1): Home > this page, shown and marked
      // up alike, as STRUCTURED-B12 gave the data pages; it carried neither.
      jsonLd: [dataPageCrumbsLd("Guides", "/guides")],
      content: `
        ${dataPageCrumbs("Guides")}
        <h1 class="text-3xl font-bold mb-3">Resume &amp; ATS guides</h1>
        <p class="text-muted-foreground mb-8">${esc(D.GUIDES_INTRO)}</p>
        <div class="space-y-3">
          <a href="/research/ats-score-benchmarks" class="block rounded-2xl border border-primary/40 bg-primary/5 p-5">
            <h2 class="font-semibold text-foreground mb-1">What's a good ATS score? Live benchmarks from real scans</h2>
            <p class="text-sm text-muted-foreground">Original data, computed live from our scan corpus: overall median and quartiles, per-industry benchmarks, and experience-level medians — not folklore thresholds.</p>
            <p class="text-xs text-muted-foreground mt-2">Live data study · Updates as scans complete</p>
          </a>${guides.map((g) => `
          <a href="/guides/${g.slug}" class="block rounded-2xl border border-border bg-card p-5">
            <h2 class="font-semibold text-foreground mb-1">${esc(g.h1)}</h2>
            <p class="text-sm text-muted-foreground">${esc(g.description)}</p>
            <p class="text-xs text-muted-foreground mt-2">${g.minutes} min read · Updated ${g.updated}</p>
          </a>`).join("")}</div>`,
    });

    for (const g of guides) {
      // dateModified is the guide's own `updated`, the day the page prints
      // beside "Updated" (STRUCTURED-B10: it had been the sitemap's lastmod,
      // which moves when the page's shell changes, so the markup and the
      // printed day disagreed on all nine). The sitemap keeps the page-change
      // day; a guide whose own text changes moves `updated` (the RECORDED
      // hashes in the guide test).
      const jsonLd = () => [{
        "@context": "https://schema.org",
        "@type": "Article",
        headline: g.h1,
        description: g.description,
        // First published, last changed as the page prints it, and the
        // share card the page already carries (SD-09).
        datePublished: g.published,
        dateModified: g.updated,
        image: `${SITE}${D.GUIDE_ARTICLE_IMAGE_PATH}`,
        // The site's one Organization, by @id (SEO-011a).
        author: orgRef(SITE),
        publisher: orgRef(SITE),
        mainEntityOfPage: `${SITE}/guides/${g.slug}`,
      },
      breadcrumbLd([{ name: "Home", path: "/" }, { name: "Guides", path: "/guides" }, { name: g.h1, path: `/guides/${g.slug}` }]),
      ...(g.faqs?.length ? [faqLd(g.faqs)] : [])];
      write({
        path: `/guides/${g.slug}`,
        // S3: a guide's sitemap date is the date its own markup states.
        lastmod: g.updated,
        title: g.title,
        description: fitSentence(g.description),
        jsonLd,
        content: `
          ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "Guides", href: "/guides" }, { name: g.h1 }])}
          <article>
          <h1 class="text-3xl font-bold mb-3">${esc(g.h1)}</h1>
          <p class="text-xs text-muted-foreground mb-6">${g.minutes} min read · Updated ${g.updated} · ${esc(D.guideGrounding(g))}</p>
          <section class="rounded-2xl border border-primary/25 bg-primary/5 p-5 mb-8"><h2 class="text-sm font-semibold text-foreground mb-1.5">The short answer</h2><p class="text-sm text-muted-foreground leading-relaxed">${esc(g.tldr)}</p></section>
          ${g.sections.map((s) => `
            <section class="mb-8">
              <h2 class="text-xl font-bold mb-3">${esc(s.h2)}</h2>
              ${s.paras.map((p) => `<p class="text-sm text-muted-foreground leading-relaxed mb-3">${esc(p)}</p>`).join("")}
              ${s.bullets ? `<ul class="space-y-1.5 mt-1">${s.bullets.map((b) => `<li class="text-sm text-muted-foreground">✓ ${esc(b)}</li>`).join("")}</ul>` : ""}
            </section>`).join("")}
          ${g.faqs?.length ? `<section class="mb-10"><h2 class="text-xl font-bold mb-4">Common questions</h2><div class="space-y-3">${g.faqs.map((f) => `<div class="rounded-2xl border border-border bg-card p-4"><h3 class="font-semibold text-foreground text-sm mb-1.5">${esc(f.q)}</h3><p class="text-xs text-muted-foreground">${esc(f.a)}</p></div>`).join("")}</div></section>` : ""}
          ${cta("See where your resume actually stands — free", "The full diagnostic within 90 seconds: parsing, keywords, structure, and red flags — with every finding quoted from your actual document. No signup; your resume is deleted within 7 days.", "Run the free scan")}
          <nav class="mt-6 flex flex-wrap gap-2 text-xs">${g.related.map((r) => pill(r.href, `${r.label} →`)).join("")}</nav>
          </article>`,
      });
    }
  }

  // Bake real numbers at build time via the same public aggregate RPC the
  // browser pages call. Used by /research/ats-score-benchmarks AND the
  // homepage stats section below. If the RPC isn't reachable (migration not
  // yet published, offline build), prerender the qualitative copy only —
  // the browser fetch fills the numbers in. Never invent figures here.
  let scanInsights = null;
  let scanTotals = null;
  try {
    const env = OFFLINE ? "" : readFileSync(join(root, ".env"), "utf8");
    const supaUrl = env.match(/^VITE_SUPABASE_URL\s*=\s*"?([^"\s]+)/m)?.[1];
    const anonKey = env.match(/^VITE_SUPABASE_PUBLISHABLE_KEY\s*=\s*"?([^"\s]+)/m)?.[1];
    if (supaUrl && anonKey) {
      const rpc = async (fn) => {
        const res = await fetch(`${supaUrl}/rest/v1/rpc/${fn}`, {
          method: "POST",
          headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, "Content-Type": "application/json" },
          body: "{}",
          signal: AbortSignal.timeout(8000),
        });
        return res.ok ? res.json() : null;
      };
      scanInsights = await rpc("get_public_scan_insights");
      if (!scanInsights?.overall?.n) scanInsights = null;
      scanTotals = await rpc("get_scan_totals").catch(() => null);
      if (!scanTotals?.total_scans) scanTotals = null;
    }
  } catch (e) {
    console.warn(`[prerender-seo] score insights unavailable at build time (${e.message}) — prerendering without numbers`);
  }

  // ---- /research/ats-score-benchmarks (live data study) ----
  {
    const ins = scanInsights;
    const o = ins?.overall;
    // The page's own questions and basis line, from one module (S13-050):
    // the source answer names the primary scanner only once the response
    // says that is what it counts.
    const studyFaqs = D.studyFaqs(ins);
    const studyBasis = D.studyBasisLine(ins);
    const bands = scoreBandsOverFloor(ins);
    write({
      path: "/research/ats-score-benchmarks",
      // B09 (DATE-09): dated in the sitemap by the day its figures were taken, as its markup is.
      ...(ins?.as_of ? { lastmod: String(ins.as_of).slice(0, 10), lastmodExact: true } : {}),
      title: "What's a Good ATS Score? Live Benchmarks From Real Scans",
      // Under 160 at the source (OBS-2): it was 175 and the clamp cut it.
      // GEO-8 (SEO audit 2026-11-18): it leads with the median the page
      // prints, so a snippet quotes the number that answers the question.
      description: benchmarkDescription(o, ins?.as_of),
      jsonLd: [
        {
          "@context": "https://schema.org",
          "@type": "Article",
          headline: "ATS resume score benchmarks from real scans",
          description: "Live score distributions from real resume scans: overall median and quartiles, per-industry benchmarks, and experience-level medians over a rolling 180-day window.",
          // DATED BY ITS OWN PAYLOAD (SEO-028): the page llms.txt asks engines
          // to cite carried no machine date. First published 2026-07-06.
          datePublished: RESEARCH_PUBLISHED,
          ...(ins?.as_of ? { dateModified: String(ins.as_of).slice(0, 10) } : {}),
          image: `${SITE}/og-image.png`,
          author: orgRef(SITE),
          publisher: orgRef(SITE),
          mainEntityOfPage: `${SITE}/research/ats-score-benchmarks`,
        },
        // SEO-F18: the page's place in the site, as every other guide states it.
        // The visible trail's middle step, Guides, is a page: the markup names it too (get-found round 7).
        breadcrumbLd([{ name: "Home", path: "/" }, { name: "Guides", path: "/guides" }, { name: "ATS score benchmarks", path: "/research/ats-score-benchmarks" }]),
        {
          "@context": "https://schema.org",
          "@type": "Dataset",
          "@id": `${SITE}/research/ats-score-benchmarks#dataset`,
          name: "Resume Booster ATS score benchmarks",
          description: "Aggregated ATS score distributions (median, quartiles, decile histogram) from real resume scans, by industry and experience level. Rolling 180-day window; every score band, industry and experience level published only at n ≥ 25.",
          creator: { "@id": ORG_ID(SITE) },
          url: `${SITE}/research/ats-score-benchmarks`,
          isAccessibleForFree: true,
          variableMeasured: ["ATS score median", "ATS score 25th and 75th percentiles", "share of scans per 10-point score band", "median score by industry", "median score by experience level"],
          ...(ins?.as_of ? {
            dateModified: String(ins.as_of).slice(0, 10),
            temporalCoverage: (() => {
              const end = String(ins.as_of).slice(0, 10);
              const days = Number(ins.window_days) || 180;
              const start = new Date(Date.parse(`${end}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
              return `${start}/${end}`;
            })(),
          } : {}),
          ...(DATA_LICENSE ? { license: DATA_LICENSE } : {}),
        },
        faqLd(studyFaqs),
      ],
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "Guides", href: "/guides" }, { name: "ATS score benchmarks" }])}
        <article>
        <h1 class="text-3xl font-bold mb-3">What's a good ATS score? Live benchmarks from real scans</h1>
        <p class="text-xs text-muted-foreground mb-6">Computed live from our scan corpus (rolling 180-day window${ins ? `, as of ${esc(ins.as_of)}` : ""}) · Aggregates only, minimum ${SCAN_FLOOR} scans per score band, industry and experience level${studyBasis ? `<span class="block mt-1">${esc(studyBasis)}</span>` : ""}</p>
        <section class="rounded-2xl border border-primary/25 bg-primary/5 p-5 mb-8"><h2 class="text-sm font-semibold text-foreground mb-1.5">The short answer</h2><p class="text-sm text-muted-foreground leading-relaxed">${
          o
            ? esc(`Across the last ${o.n.toLocaleString("en-US")} scans logged, the median resume scored ${o.median}, with the middle half of resumes landing between ${o.p25} and ${o.p75}.${bands.pct80 != null ? ` Only ${bands.pct80}% scored 80 or higher — so a score in the 80s is genuinely strong, not table stakes.` : ` Fewer than ${SCAN_FLOOR} of them scored 80 or higher, too few to state as a share.`} There is no universal pass mark: use the distribution below to see where you actually stand.`)
            : "There is no universal “good” ATS score — the honest benchmark is where you fall in the distribution of real resumes being scanned right now. This page computes that distribution live from our scan corpus: overall median and quartiles, per-industry benchmarks, and experience-level medians."
        }</p></section>
        ${
          ins
            ? `
        <section class="mb-10"><h2 class="text-xl font-bold mb-3">How real resumes score</h2>
          <p class="text-sm text-muted-foreground leading-relaxed mb-4">Each row is a 10-point score band with at least ${bands.floor} scans${bands.hidden > 0 ? `; ${bands.hidden.toLocaleString("en-US")} ${bands.hidden === 1 ? "scan" : "scans"} in bands under that floor ${bands.hidden === 1 ? "is" : "are"} held back and counted only in the overall figures.` : ", and together they cover every scan logged in the current window."}</p>
          <table class="w-full text-sm"><thead><tr class="text-left text-xs text-muted-foreground"><th class="p-2">Score band</th><th class="p-2">Scans</th><th class="p-2">Share</th></tr></thead><tbody>
          ${bands.shown.map((h) => `<tr class="border-b border-border"><td class="p-2 text-foreground">${h.bucket}–${h.bucket + 9}</td><td class="p-2 text-muted-foreground">${h.n.toLocaleString("en-US")}</td><td class="p-2 text-muted-foreground">${o ? Math.round((1000 * h.n) / o.n) / 10 : 0}%</td></tr>`).join("")}
          </tbody></table></section>
        ${ins.industries.length ? `<section class="mb-10"><h2 class="text-xl font-bold mb-3">Benchmarks by industry</h2>
          <p class="text-sm text-muted-foreground leading-relaxed mb-4">Median and middle-half range (25th–75th percentile) per detected industry, minimum 25 scans each.</p>
          <table class="w-full text-sm"><thead><tr class="text-left text-xs text-muted-foreground"><th class="p-2">Industry</th><th class="p-2">Median</th><th class="p-2">Middle half</th><th class="p-2">Scans</th></tr></thead><tbody>
          ${ins.industries.map((r) => `<tr class="border-b border-border"><td class="p-2 text-foreground">${esc(label(r.industry))}</td><td class="p-2 font-semibold text-foreground">${r.median}</td><td class="p-2 text-muted-foreground">${r.p25}–${r.p75}</td><td class="p-2 text-muted-foreground">${r.n.toLocaleString("en-US")}</td></tr>`).join("")}
          </tbody></table></section>` : ""}
        ${ins.experience.length ? `<section class="mb-10"><h2 class="text-xl font-bold mb-3">By experience level</h2>
          <ul class="space-y-1.5">${ins.experience.map((r) => `<li class="text-sm text-muted-foreground">${esc(label(r.level))}: median <strong class="text-foreground">${r.median}</strong> across ${r.n.toLocaleString("en-US")} scans</li>`).join("")}</ul></section>` : ""}`
            : `<section class="mb-10"><p class="text-sm text-muted-foreground leading-relaxed">The live tables — overall distribution by 10-point band, per-industry medians with middle-half ranges, and experience-level medians — load directly from the scan corpus when this page is opened in a browser.</p></section>`
        }
        <section class="mb-10"><h2 class="text-xl font-bold mb-3">How to read these numbers honestly</h2>
          <p class="text-sm text-muted-foreground leading-relaxed mb-3">Two caveats we insist on. First, this sample self-selects: people scan resumes when they suspect a problem, so the distribution likely sits below the true population of working professionals. Second, any resume score — ours included — is a model with error bars, not a measurement; <a href="/guides/what-resume-score-means" class="text-primary">what a resume score actually means</a> explains how to read one without being fooled by false precision.</p>
          <p class="text-sm text-muted-foreground leading-relaxed">What the data is good for: ranking yourself against real peers instead of a made-up "75 is passing" threshold, and seeing that industry context matters — the same resume quality scores differently against different keyword expectations. Our <a href="/methodology" class="text-primary">methodology</a> covers how the score itself is computed.</p></section>
        <section class="mb-10"><h2 class="text-xl font-bold mb-4">Common questions</h2><div class="space-y-3">${studyFaqs.map((f) => `<div class="rounded-2xl border border-border bg-card p-4"><h3 class="font-semibold text-foreground text-sm mb-1.5">${esc(f.q)}</h3><p class="text-xs text-muted-foreground">${esc(f.a)}</p></div>`).join("")}</div></section>
        <p class="text-xs text-muted-foreground mb-8"><strong>How to cite:</strong> Resume Booster, “ATS score benchmarks from real scans”, ${SITE}/research/ats-score-benchmarks${ins?.as_of ? `, figures as of ${esc(String(ins.as_of).slice(0, 10))}` : ""}.${citeLicenceHtml(DATA_LICENSE)}</p>
        ${cta("See where your resume lands in this distribution — free", "The full diagnostic within 90 seconds: your score with an audit trail, missing keywords, and per-vendor parsing checks. No signup; your resume is deleted within 7 days.", "Run the free scan")}
        <nav class="mt-6 flex flex-wrap gap-2 text-xs">${pill("/guides/what-resume-score-means", "What a resume score actually means →")}${pill("/guides/why-resumes-get-rejected", "Why resumes get rejected →")}${pill("/industries", "Keywords by industry →")}</nav>
        </article>`,
    });
  }

  // ---- The homepage and /pricing: their strings, their figure, their gates ----
  // THE BOARD-FIRST HOMEPAGE AND THE NEW PRICING PAGE (docs/homepage-pricing/
  // README.md, switch-over step 10). Their English strings are the string
  // shards React renders (src/i18n/shards/home, src/i18n/shards/pricing, read
  // here directly as EN_COMPANY_SHARD is: the README's step 3 alternative), so
  // a crawler reads the page's own sentences, never a second spelling.
  const HS = (D.EN_HOME_SHARD && D.EN_HOME_SHARD.home) || null;
  const PS = (D.EN_PRICING_SHARD && D.EN_PRICING_SHARD.pricingPlans) || null;
  if (!HS || !HS.hero || !HS.seo || !PS || !PS.meta || !PS.head) throw new Error("[prerender-seo] the homepage's or the pricing page's English strings (src/i18n/shards/home|pricing/en.json) are missing");
  /** A shard sentence, its placeholders filled; a placeholder with no value is a build error, never a blank. */
  const hp = (s, vals = {}, who = "hp") => {
    if (typeof s !== "string") throw new Error(`[prerender-seo] ${who}: a homepage or pricing string is missing`);
    return fillCopy(s, vals, who);
  };
  /** An escaped sentence whose <tag>…</tag> spans become the links named in `links`. */
  const hpLinks = (s, links) => esc(s).replace(/&lt;(\w+)&gt;(.*?)&lt;\/\1&gt;/g, (_m, tag, inner) => (links[tag] ? `<a href="${links[tag]}" class="text-primary underline">${inner}</a>` : inner));
  const enMoney = (usd) => D.fmtMoney(usd, "USD", { lng: "en" });
  const enCount = (n) => D.fmtCount(n, { lng: "en" });

  // THE ONE OPEN-POSTINGS FIGURE BOTH PAGES PRINT (owner decision D1):
  // openTotal from get_board_vendor_counts, the cached facets row React reads
  // through useBoardVendorCounts, with that row's own as_of in UTC ("counted
  // 26 Oct 2026, 14:15 UTC"). Parsed by the hook's own parser
  // (src/lib/home/vendor-counts.ts). A read that fails prints no figure at
  // all: never BOARD_TOTAL's floored "950,000+", never this build's day.
  const BOARD_VENDOR = await (async () => {
    if (OFFLINE) return null;
    try {
      const envT = (() => { try { return readFileSync(join(root, ".env"), "utf8"); } catch { return ""; } })();
      const g = (k) => process.env[k] || (envT.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1]?.trim().replace(/^["']|["']$/g, "");
      const url = g("VITE_SUPABASE_URL");
      const key = g("VITE_SUPABASE_PUBLISHABLE_KEY");
      if (!url || !key) return null;
      const r = await fetch(`${url}/rest/v1/rpc/get_board_vendor_counts`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(15000),
      });
      return r.ok ? D.parseVendorCounts(await r.json()) : null;
    } catch { return null; }
  })();
  const VENDOR_TOTAL = BOARD_VENDOR && BOARD_VENDOR.openTotal !== null && BOARD_VENDOR.asOf ? BOARD_VENDOR.openTotal : null;
  const VENDOR_STAMP = VENDOR_TOTAL !== null ? D.utcStamp(BOARD_VENDOR.asOf, "en") : null;
  console.log(`[prerender-seo] "/" and "/pricing" open postings: ${VENDOR_STAMP ? `${VENDOR_TOTAL} counted ${VENDOR_STAMP.iso}` : "UNREAD (no figure printed)"}`);

  // THE SALE GATES, AS BOTH PAGES RESOLVE THEM: the owner's switches
  // (src/config/sales-gate.ts; both on, as on main). No offer waits for the
  // seller's name and address (sales stay on, the owner, 2026-10-27): they
  // print once the owner fills src/config/seller.ts, never invented, and the
  // next publish offers exactly what the pages sell.
  const HOME_GATES = D.saleGates();
  const HOME_ROWS = D.homePlanRows(HOME_GATES);
  const PRICING_GATES = D.resolveSaleGates();
  const PRICING_LD = D.hpPricingJsonLd(PRICING_GATES);
  const pricingOffer = (name) => (Array.isArray(PRICING_LD.offers) ? PRICING_LD.offers.find((o) => o.name === name) : null) || null;

  // ---- Homepage (also the SPA fallback — see renderFile notes) ----
  // THE CONNECT LINE (homeAgent's keys, filled from the MCP_ANON_CAPS mirror)
  // is no longer on "/": the homepage's AI section says it (home.ai.*). The
  // llms-full MCP line below still reads it.
  const AGENT_OFFER = (() => {
    const A = (D.EN_LOCALE && D.EN_LOCALE.homeAgent) || {};
    const vals = { freeCallsPerDay: D.MCP_ANON_CAPS.perAddressPerDay };
    const fillIn = (s) => fillCopy(s, vals, "homeAgent");
    return { lead: fillIn(A.lead), connect: fillIn(A.connectLine2), cta: fillIn(A.connectCta) };
  })();
  // THE DAY THE HEADLINE COUNTS WERE TAKEN, printed beside them: a live read
  // is this build's day; a snapshot-fed build is the day its snapshot was
  // written, or no day at all when the snapshot carries none.
  // The short form, for a description: "counted 2026-10-18".
  const COUNTS_DAY = facetsSource === "snapshot"
    ? (facetsSavedAt ? `counted ${facetsSavedAt}` : "counted by the last build that could reach the board")
    : `counted ${TODAY}`;
  const COUNTS_BASIS = facetsSource === "snapshot"
    ? (facetsSavedAt ? `counted ${facetsSavedAt}, by the last build that could reach the board` : "counted by the last build that could reach the board")
    : `counted ${TODAY}, when this page was built`;
  // THE HOMEPAGE IS WRITTEN AFTER THE POSTING PAGES (B04, F07): its "On the
  // board now" strip lists posting pages this bake wrote, so the write waits
  // for them (writeHomePage is called below the posting block). The template
  // was read once above, so writing the fallback file later changes nothing
  // another page reads.
  const writeHomePage = (strip) => {
    const H = HS;
    const CATS = (H.rail && H.rail.fields) || {};
    const table = BOARD_VENDOR ? D.sourcesTable(BOARD_VENDOR.counts) : null;
    const reach = BOARD_VENDOR ? D.aiReach(BOARD_VENDOR.counts, VENDOR_TOTAL) : null;
    const named = BOARD_VENDOR ? D.namedSystems(BOARD_VENDOR.counts) : null;
    const stampHtml = (s, key) => (s ? `<time datetime="${s.iso}">${esc(hp(key, { date: s.date, time: s.time }, "home"))}</time>` : "");
    // The count line under the search, exactly as React prints it (HomeSearchHero).
    const countLine = VENDOR_STAMP
      ? `<strong class="font-medium text-foreground">${esc(hp(VENDOR_TOTAL === 1 ? H.hero.count_one : H.hero.count_other, { formatted: enCount(VENDOR_TOTAL) }, "home.hero.count"))}</strong> · ${stampHtml(VENDOR_STAMP, H.hero.counted)}`
      : "";
    const fa = HOME_ROWS.fullAnalysis;
    const faText = fa.state === "onSale" ? H.plans.faBody : H.plans.faGatedDelivery;
    const lede = HOME_ROWS.onSale === 2 ? H.plans.ledeTwo : HOME_ROWS.onSale === 1 ? H.plans.ledeOne : H.plans.ledeNone;
    const sourcesRows = table
      ? [...table.top.map((r) => `<tr><td class="py-1.5">${esc(r.name)}</td><td class="py-1.5 text-right">${enCount(r.total)}</td></tr>`),
        ...(table.federal ? [`<tr><td class="py-1.5">${esc(table.federal.name)} <span class="text-muted-foreground">(${esc(H.sources.federalNote)})</span></td><td class="py-1.5 text-right">${enCount(table.federal.total)}</td></tr>`] : []),
        ...(table.more.length ? [`<tr><td class="py-1.5" colspan="2">${esc(hp(table.more.length === 1 ? H.sources.more_one : H.sources.more_other, { formatted: enCount(table.more.length), sum: enCount(table.moreSum) }, "home.sources.more"))}</td></tr>`] : [])].join("")
      : "";
    const sourcesCaption = table && VENDOR_STAMP
      ? hp(VENDOR_TOTAL !== null && table.sum === VENDOR_TOTAL ? H.sources.caption : H.sources.captionSum, { date: VENDOR_STAMP.date, time: VENDOR_STAMP.time, total: enCount(VENDOR_TOTAL !== null && table.sum === VENDOR_TOTAL ? VENDOR_TOTAL : table.sum) }, "home.sources.caption")
      : "";
    const faqs = [
      { q: H.faq.sourcesQ, a: named ? hp(H.faq.sourcesA, { names: named.names.join(", "), more: named.more, freshDays: D.BOARD_FRESH_WINDOW_DAYS }, "home.faq.sourcesA") : hp(H.faq.sourcesAPlain, { freshDays: D.BOARD_FRESH_WINDOW_DAYS }, "home.faq.sourcesAPlain") },
      { q: H.faq.applyQ, a: H.faq.applyA },
      { q: H.faq.currentQ, a: H.faq.currentA },
      { q: H.faq.fitQ, a: H.faq.fitA },
      { q: H.faq.resumeQ, a: hp(H.faq.resumeA, { hours: D.HOME_RESUME_TEXT_HOURS, days: D.HOME_FREE_REPORT_DAYS, paidDays: D.HOME_PAID_REPORT_DAYS }, "home.faq.resumeA"), links: { trust: "/trust" } },
    ];
    // JSON-LD: the pricing page's own offers (pricingJsonLd, never built by
    // hand), each only while the homepage's plan strip shows it on sale; the
    // free offer always. With both switches on, as on main, that is all three.
    const homeOffers = [
      pricingOffer("Free"),
      fa.state === "onSale" ? pricingOffer("Full Analysis") : null,
      HOME_ROWS.pro ? pricingOffer("Pro") : null,
    ].filter(Boolean);
    write({
      isFallback: true,
      path: "/",
      title: H.seo.title,
      description: H.seo.description,
      jsonLd: [{ ...PRICING_LD, description: H.seo.description, offers: homeOffers }],
      // The headline and the line under it carry React's classes
      // (src/lib/home/hero-classes.ts): the baked paint is as large as
      // React's, so it stays the page's Largest Contentful Paint.
      content: `
      <section aria-labelledby="home-h1" class="pt-5 lg:pt-10">
        <h1 id="home-h1" class="${D.HOME_H1_CLASS}">${esc(H.hero.title)}</h1>
        <p class="${D.HOME_SUB_CLASS}">${esc(H.hero.sub)}</p>
        <form action="/jobs" method="get" role="search" aria-label="${esc(H.hero.formLabel)}" class="mt-3.5 grid gap-2">
          <label for="home-q" class="text-sm text-muted-foreground">${esc(H.hero.qLabel)}</label>
          <input id="home-q" name="q" type="search" placeholder="${esc(H.hero.qPlaceholder)}" class="h-11 rounded-md border border-input bg-background px-3" />
          <label for="home-location" class="text-sm text-muted-foreground">${esc(H.hero.locationLabel)}</label>
          <input id="home-location" name="location" type="text" placeholder="${esc(H.hero.locationPlaceholder)}" class="h-11 rounded-md border border-input bg-background px-3" />
          <button type="submit" class="h-11 rounded-md bg-primary px-4 font-semibold text-primary-foreground">${esc(H.hero.submit)}</button>
        </form>
        <p class="mt-2.5 text-sm text-muted-foreground">${esc(H.hero.tryLabel)} ${D.TRY_CHIPS.map((c) => `<a href="${esc(c.to)}" rel="${D.TRY_CHIP_REL}" class="text-primary underline">${esc(H.hero.try[c.key])}</a>`).join(" · ")}</p>
        <p class="mt-3 text-sm text-muted-foreground" data-home-count="">${countLine}</p>
        <p class="mt-1.5 text-sm text-muted-foreground">${esc(H.hero.scanLead)} <a href="/resume-checker#upload" class="text-primary underline">${esc(H.hero.scanLink)}</a></p>
      </section>
      <section class="mt-8">
        ${strip.length ? `<h2 class="text-xl font-bold mb-2">${esc(H.board.title)}</h2>
        <p class="text-sm text-muted-foreground">${esc(hp(H.board.bakedNote, { days: D.HOME_ROWS_WINDOW_DAYS, date: TODAY }, "home.board.bakedNote"))}</p>
        <ul class="mt-2 space-y-1.5 text-sm" data-home-strip="">${strip.map((r) => `<li><a href="${esc(r.path)}" class="text-primary underline">${esc(r.title)}</a> — ${esc(r.company)}${r.place ? `, ${esc(r.place)}` : ""} · <span class="text-muted-foreground">${esc(hp(H.board.bakedPosted, { date: r.day }, "home.board.bakedPosted"))}</span></li>`).join("")}</ul>` : ""}
        <p class="text-sm mt-2"><a href="/jobs" class="text-primary underline">${esc(H.board.seeAll)}</a> · ${esc(H.board.applyNote)}</p>
        <h3 class="text-base font-semibold mt-5 mb-2">${esc(H.rail.fieldsTitle)}</h3>
        <ul class="flex flex-wrap gap-2 text-sm">${D.HOME_FIELD_SLUGS.map((s) => `<li><a href="${D.fieldPath(s)}" class="text-primary underline">${esc(CATS[s] || s)}</a></li>`).join("")}<li><a href="${D.ALL_FIELDS_PATH}" class="text-primary underline">${esc(H.rail.allFields)}</a></li></ul>
        <p class="text-sm mt-4">${esc(H.board.dataLead)} ${D.DATA_PAGE_LINKS.map((l) => `<a href="${l.to}" class="text-primary underline">${esc(D.siteLinkLabel(l, D.EN_LOCALE))}</a>`).join(" · ")}</p>
      </section>
      <section class="mt-10">
        <h2 class="text-xl font-bold mb-2">${esc(H.scan.title)}</h2>
        <p class="text-muted-foreground">${esc(hp(H.scan.lede, { seconds: D.HOME_SCAN_SECONDS }, "home.scan.lede"))}</p>
        <ul class="mt-3 space-y-1.5 text-sm text-muted-foreground">${["checkAts", "checkTerms", "checkBullets"].map((k) => `<li>${esc(H.scan[k])}</li>`).join("")}</ul>
        <p class="mt-3 text-sm text-muted-foreground">${esc(H.scan.noAccount)} · ${esc(hp(H.scan.allowance, { free: D.HOME_FREE_SCANS_PER_DAY, signedIn: D.HOME_SIGNED_IN_SCANS_PER_DAY }, "home.scan.allowance"))}</p>
        <p class="mt-3"><a href="/resume-checker#upload" class="text-primary underline font-semibold">${esc(H.scan.cta)}</a></p>
        <p class="mt-3 text-xs text-muted-foreground">${hpLinks(hp(H.scan.retention, { hours: D.HOME_RESUME_TEXT_HOURS, days: D.HOME_FREE_REPORT_DAYS, paidDays: D.HOME_PAID_REPORT_DAYS }, "home.scan.retention"), { trust: "/trust" })}</p>
      </section>
      <section class="mt-10">
        <h2 class="text-xl font-bold mb-2">${esc(H.ai.title)}</h2>
        <p class="text-muted-foreground">${esc(H.ai.lede)}</p>
        <h3 class="text-sm font-semibold mt-4">${esc(H.ai.neverTitle)}</h3>
        <ul class="mt-2 space-y-1.5 text-sm text-muted-foreground">${[2, 3].map((n) => `<li><b class="text-foreground">${esc(H.ai[`never${n}Lead`])}</b> ${esc(H.ai[`never${n}`])}</li>`).join("")}</ul>
        <p class="mt-4 flex flex-wrap gap-3 text-sm"><a href="/agents#claude" class="text-primary underline">${esc(H.ai.claude)}</a> <a href="/agents#chatgpt" class="text-primary underline">${esc(H.ai.chatgpt)}</a> <a href="/agents#claude-code" class="text-primary underline">${esc(H.ai.claudeCode)}</a></p>
        <p class="mt-3 text-sm text-muted-foreground">${hpLinks(hp(H.ai.chatgptFree, {}, "home.ai.chatgptFree"), { claude: "/agents#claude" })}</p>
        ${reach && VENDOR_STAMP ? `<p class="mt-3 text-xs text-muted-foreground">${esc(hp(H.ai.reach, { searchable: enCount(reach.searchable), total: enCount(VENDOR_TOTAL), names: D.homeAndList(reach.names, "en"), withheld: enCount(reach.withheld), date: VENDOR_STAMP.date, time: VENDOR_STAMP.time }, "home.ai.reach"))}</p>` : ""}
      </section>
      <section class="mt-10">
        <h2 class="text-xl font-bold mb-2">${esc(H.sources.title)}</h2>
        <p class="text-muted-foreground">${esc(hp(H.sources.lede, { freshDays: D.BOARD_FRESH_WINDOW_DAYS }, "home.sources.lede"))}</p>
        <p class="mt-2 text-sm"><a href="/methodology" class="text-primary underline">${esc(H.sources.method)}</a></p>
        ${table ? `<details open class="mt-3"><summary class="font-medium">${esc(H.sources.summary)}</summary>
          <table class="mt-2 w-full text-sm"><caption class="text-left text-xs text-muted-foreground">${esc(sourcesCaption)}</caption><thead><tr><th class="text-left">${esc(H.sources.colSystem)}</th><th class="text-right">${esc(H.sources.colCount)}</th></tr></thead><tbody>${sourcesRows}</tbody></table>
        </details>` : ""}
      </section>
      <section class="mt-10">
        <h2 class="text-xl font-bold mb-2">${esc(H.plans.title)}</h2>
        <p class="text-muted-foreground">${esc(lede)}</p>
        <ul class="mt-3 space-y-3 text-sm" data-home-plans="">
          <li data-plan="free"><strong>${esc(H.plans.free)}</strong>: ${esc(H.plans.freeTitle)}. ${esc(HOME_GATES.alertsStatable ? H.plans.freeBody : H.plans.freeBodyNoAlerts)}</li>
          <li data-plan="full-analysis" data-plan-state="${fa.state}"><strong>${esc(enMoney(D.HOME_FULL_ANALYSIS_USD))} ${esc(H.plans.once)}</strong>, ${esc(H.plans.faTitle)}: ${esc(faText)}</li>
          ${HOME_ROWS.pro ? `<li data-plan="pro"><strong>${esc(enMoney(D.HOME_PRO_USD_PER_MONTH))} ${esc(H.plans.perMonth)}</strong>, ${esc(H.plans.proTitle)}: ${esc(hp(H.plans.proBody, { perDay: D.HOME_PRO_WRITING_PER_DAY, perMonth: D.HOME_PRO_WRITING_PER_MONTH }, "home.plans.proBody"))}${HOME_ROWS.pro.includesFullAnalysis ? ` ${esc(H.plans.proIncludesFa)}` : ""}</li>` : ""}
        </ul>
        <ul class="mt-3 space-y-1.5 text-xs text-muted-foreground">
          <li>${esc(H.plans.termFinal)}</li>
          <li>${esc(HOME_ROWS.pro ? H.plans.termCurrency : H.plans.termCurrencyFa)}</li>
        </ul>
        <p class="mt-3 text-sm"><a href="/pricing" class="text-primary underline">${esc(H.plans.more)}</a></p>
      </section>
      <section class="mt-10">
        <h2 class="text-xl font-bold mb-3">${esc(H.faq.title)}</h2>
        ${faqs.map((f) => `<details open class="border-b border-border py-2"><summary class="font-medium">${esc(f.q)}</summary><p class="mt-1 text-sm text-muted-foreground">${f.links ? hpLinks(f.a, f.links) : esc(f.a)}</p></details>`).join("\n        ")}
      </section>`,
    });
  };

  // ---- /cv-standards: per-country CV norms (EN for all countries, localized per CV_LOCALES) ----
  //
  // A COUNTRY WHOSE RULES ARE ANOTHER'S (SEO audit 2026-11-18, CONTENT-3):
  // the scanner's data gives Kuwait, Qatar, Bahrain and Oman the Saudi entry
  // field for field (only the name differs), so their four pages printed the
  // Saudi page's text with another name in it. Each such page now names the
  // first country with the same rules as its canonical and leaves the
  // sitemap; the first one's title names the group. Read from the data, never
  // listed by hand (src/pages/CvStandards.tsx reads it the same way).
  const cvRulesKey = (std) => { const { iso: _iso, name: _name, ...rules } = std; return JSON.stringify(rules); };
  const CV_FOLLOWS = {};
  {
    const first = new Map();
    for (const iso of Object.keys(D.COUNTRY_STANDARDS)) {
      const k = cvRulesKey(D.COUNTRY_STANDARDS[iso]);
      if (first.has(k)) CV_FOLLOWS[iso] = first.get(k);
      else first.set(k, iso);
    }
  }
  const CV_ISOS = Object.keys(D.COUNTRY_SLUGS).filter((iso) => D.COUNTRY_STANDARDS[iso]);
  const CV_FOLLOWERS = CV_ISOS.filter((iso) => CV_FOLLOWS[iso]);
  const CV_COUNT_PHRASE = (() => {
    const own = CV_ISOS.length - CV_FOLLOWERS.length;
    if (!CV_FOLLOWERS.length) return `${own} countries`;
    const word = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"][CV_FOLLOWERS.length] ?? String(CV_FOLLOWERS.length);
    return CV_FOLLOWERS.every((iso) => CV_FOLLOWS[iso] === "SA")
      ? `${own} countries plus ${word} GCC states that follow the Saudi rules`
      : `${own} countries plus ${word} that follow another country's rules`;
  })();
  {
    const isoList = CV_ISOS;
    const sorted = [...isoList].sort((a, b) => D.COUNTRY_STANDARDS[a].name.localeCompare(D.COUNTRY_STANDARDS[b].name));
    write({
      path: "/cv-standards",
      title: "CV & Resume Standards by Country: Photo, Length, Format",
      description: `Resume and CV rules in ${isoList.length} countries: photo norms, expected length, personal-data rules and formatting, from the per-market data our scanner applies.`,
      jsonLd: [breadcrumbLd([{ name: "Home", path: "/" }, { name: "CV Standards", path: "/cv-standards" }])],
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "CV Standards" }])}
        <h1 class="text-3xl font-bold mb-3">CV &amp; resume standards by country</h1>
        <p class="text-muted-foreground mb-8">Resume rules change at every border — a photo is expected in Germany and gets you discarded in the US. These pages are the live per-country data our scanner applies when your resume targets a market: ${isoList.length} countries, updated whenever the engine improves.</p>
        <div class="grid sm:grid-cols-2 gap-2.5">${sorted.map((iso) => `<a href="/cv-standards/${D.COUNTRY_SLUGS[iso]}" class="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground"><span>${esc(D.COUNTRY_STANDARDS[iso].name)}</span></a>`).join("")}</div>`,
    });

    // The CTA goes to the scan page in the page's own language where there is
    // one (SEO-034), and every {name} is filled in the form its phrase needs
    // ("in the United States", "no Brasil", "in der Schweiz": D.cvFill).
    const sectionHtml = (t, std, notes, name, locale = "en", faqs = []) => `
      <div class="grid sm:grid-cols-2 gap-3 mb-8">
        <div class="rounded-xl border border-border bg-card p-4"><h2 class="text-sm font-semibold mb-1">${esc(t.docTermLabel)}</h2><p class="font-medium">${esc(std.docTerm)}</p><p class="text-xs text-muted-foreground mt-1">${esc(t.paperLabel)}: ${esc(std.paper)}</p></div>
        <div class="rounded-xl border border-border bg-card p-4"><h2 class="text-sm font-semibold mb-1">${esc(t.lengthLabel)}</h2><p class="font-medium">${esc(notes.lengthNote)}</p></div>
      </div>
      <section class="rounded-2xl border border-primary/25 bg-primary/5 p-5 mb-8"><h2 class="text-lg font-bold mb-1">${esc(t.photoLabel)} <span class="ml-2 px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">${esc(t.photoNorms[std.photo])}</span></h2><p class="text-sm text-muted-foreground">${esc(notes.photoNote)}</p></section>
      <section class="mb-8"><h2 class="text-lg font-bold mb-1">${esc(t.personalLabel)}</h2><p class="text-sm text-muted-foreground">${esc(notes.personalDataNote)}</p></section>
      ${notes.conventions.length ? `<section class="mb-8"><h2 class="text-lg font-bold mb-2">${esc(t.conventionsLabel)}</h2><ul class="space-y-2 text-sm text-muted-foreground">${notes.conventions.map((c) => `<li>• ${esc(c)}</li>`).join("")}</ul></section>` : ""}
      ${faqs.length ? `<section class="mb-10"><h2 class="text-lg font-bold mb-3">${esc(t.faqHeading)}</h2>${faqs.map((f) => `<div class="rounded-2xl border border-border bg-card p-4 mb-3"><h3 class="font-semibold text-sm mb-1.5">${esc(f.q)}</h3><p class="text-sm text-muted-foreground">${esc(f.a)}</p></div>`).join("")}</section>` : ""}
      <section class="rounded-2xl border-2 border-primary bg-card p-6 text-center"><h2 class="text-xl font-bold mb-2">${esc(t.ctaTitle)}</h2><p class="text-sm text-muted-foreground mb-4">${esc(D.cvFill(t.ctaText, { name }, locale))}</p><a href="${locale === "es" ? "/es/revisar-curriculum" : "/resume-checker"}" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-sm">${esc(t.ctaButton)}</a></section>
      <p class="text-[11px] text-muted-foreground mt-6">${esc(t.sourceNote)}</p>`;

    // EN page per country
    for (const iso of isoList) {
      const std = D.COUNTRY_STANDARDS[iso];
      const t = D.EN_TEMPLATE;
      const name = std.name;
      const vars = { name, docTerm: std.docTerm };
      const notes = { lengthNote: std.lengthNote, photoNote: std.photoNote, personalDataNote: std.personalDataNote, conventions: std.conventions };
      // SEO-032: the two questions the FAQ markup asks are on the page too,
      // from the one array React's page prints (src/lib/cv-country-phrase.ts).
      const faqs = D.cvStandardsFaqs("en", t, { name, docTerm: std.docTerm, photo: std.photo, photoNote: notes.photoNote, lengthNote: notes.lengthNote });
      const follows = CV_FOLLOWS[iso];
      const followed = CV_FOLLOWERS.some((f) => CV_FOLLOWS[f] === iso);
      const titleName = followed && /\s*\(GCC\)$/.test(name) ? name.replace(/\s*\(GCC\)$/, " & the GCC") : name;
      write({
        path: `/cv-standards/${D.COUNTRY_SLUGS[iso]}`,
        hreflang: follows ? null : D.hreflangCluster(iso),
        canonical: follows ? `/cv-standards/${D.COUNTRY_SLUGS[follows]}` : null,
        title: D.cvFill(t.title, { ...vars, name: titleName }, "en"),
        description: fitDesc(D.cvFill(t.metaDescription, vars, "en"), D.cvFill("Photo norms, expected length, and personal-data rules for a {docTerm} in {name}.", vars, "en")),
        jsonLd: [
          breadcrumbLd([{ name: "Home", path: "/" }, { name: "CV Standards", path: "/cv-standards" }, { name, path: `/cv-standards/${D.COUNTRY_SLUGS[iso]}` }]),
          faqLd(faqs),
        ],
        content: `
          ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "CV Standards", href: "/cv-standards" }, { name }])}
          <h1 class="text-3xl font-bold mb-3">${esc(D.cvFill(t.h1, vars, "en"))}</h1>
          <p class="text-muted-foreground mb-8">${esc(D.cvFill(t.intro, vars, "en"))}</p>
          ${(() => { const cl = D.hreflangCluster(iso); const names = { es: "Español", fr: "Français", de: "Deutsch", pt: "Português", nl: "Nederlands" }; const alts = Object.entries(cl).filter(([l]) => l !== "en"); return alts.length ? `<p class="text-xs text-muted-foreground mb-6">${alts.map(([l, href]) => `<a href="${href}" class="text-primary mr-3">${names[l] ?? l} →</a>`).join("")}</p>` : ""; })()}
          ${sectionHtml(t, std, notes, name, "en", faqs)}`,
      });
    }

    // Localized pages per CV_LOCALES
    for (const [locale, cfg] of Object.entries(D.CV_LOCALES)) {
      for (const [iso, slug] of Object.entries(cfg.slugs)) {
        const std = D.COUNTRY_STANDARDS[iso];
        const notes = cfg.content[iso];
        if (!std || !notes) continue;
        const t = cfg.t;
        const name = notes.countryName;
        const vars = { name, docTerm: std.docTerm };
        const faqs = D.cvStandardsFaqs(locale, t, { name, docTerm: std.docTerm, photo: std.photo, photoNote: notes.photoNote, lengthNote: notes.lengthNote });
        // SEO-F18: one trail, in the page's language, shown and marked up
        // alike; the React page prints the same labels (src/pages/CvStandards.tsx).
        const trail = [{ name: t.breadcrumbHome, href: "/", path: "/" }, { name: t.breadcrumbIndex, href: "/cv-standards", path: "/cv-standards" }, { name, path: `/${cfg.pathBase}/${slug}` }];
        write({
          path: `/${cfg.pathBase}/${slug}`,
          lang: cfg.htmlLang,
          ogCountry: iso,
          hreflang: D.hreflangCluster(iso),
          title: D.cvFill(t.title, vars, locale),
          description: D.cvFill(t.metaDescription, vars, locale),
          // SEO-F18: the translated pages carried no BreadcrumbList while the
          // English ones did; it describes the trail the page shows.
          jsonLd: [faqLd(faqs), breadcrumbLd(trail)],
          content: `
            ${breadcrumbNav(trail)}
            <h1 class="text-3xl font-bold mb-3">${esc(D.cvFill(t.h1, vars, locale))}</h1>
            <p class="text-muted-foreground mb-8">${esc(D.cvFill(t.intro, vars, locale))}</p>
            <p class="text-xs text-muted-foreground mb-6"><a href="/cv-standards/${D.COUNTRY_SLUGS[iso]}" class="text-primary">English version →</a></p>
            ${sectionHtml(t, std, notes, name, locale, faqs)}`,
        });
      }
    }
  }

  // ---- The employer pages this bake writes, chosen BEFORE anything links one ----
  //
  // L1-04 / SEO report F2b: every posting page linked "All open roles at X" and
  // named X in its breadcrumb, but only the top employers get a page, and that
  // set was chosen AFTER the posting loop. About 180 such links, on 265 pages,
  // led to the homepage copy. The set is now decided here, from the same
  // facets, and a link or a breadcrumb names an employer page only when this
  // bake writes it; otherwise it links the live board filtered to the board.
  //
  // F1: every name on these pages is the employer's own (D.boardName, the
  // company_name_overrides mirror), and a board whose name is still its vendor
  // tenant code ("Uoflhealth") gets a page but never an indexable one, until
  // the job-board group's override table names it.
  //
  // SEO-006, REPAIR FIRST: the name is then repaired (a career-site label
  // off its end: "Chubb External" prints as "Chubb") and judged
  // (scripts/prerender-names.mjs). A name that cannot be anyone's (logo text,
  // a careers subdomain, a bare generic word) refuses a page NEW to the index;
  // a page indexable on the live site today keeps its index this round (owner
  // decision D7) and goes on the dry-run list instead.
  // WHAT IS INDEXABLE ON THE LIVE SITE TODAY: the company pages the live
  // sitemap lists (the committed one when the live one could not be read),
  // and any the previous ledger recorded as live. D7 protects exactly these.
  const sitemapCompanyPaths = (xml) => new Set([...String(xml || "").matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((m) => m[1].trim().replace(/^https?:\/\/[^/]+/, "").replace(/\/+$/, "")).filter((p) => companyTokenOf(p)));
  const priorCompanies = ledgerIn && ledgerIn.companies && typeof ledgerIn.companies === "object" ? ledgerIn.companies : {};
  const INDEXABLE_TODAY = (() => {
    const live = liveSitemap ? sitemapCompanyPaths(liveSitemap) : new Set();
    if (live.size) return live;
    let committed = "";
    try { committed = readFileSync(join(root, "public/sitemap.xml"), "utf8"); } catch { /* none */ }
    return sitemapCompanyPaths(committed);
  })();
  for (const [p, e] of Object.entries(priorCompanies)) if (e && e.state === "live") INDEXABLE_TODAY.add(p.replace(/\/+$/, ""));
  // D7 at the ceiling: the boards indexable today, which keep their place
  // near the cut (selectLanders `keep`).
  const INDEXABLE_TODAY_TOKENS = new Set([...INDEXABLE_TODAY].map((p) => companyTokenOf(p)).filter(Boolean));
  const NAME_PARTS = { boardName: D.boardName, isCodeShapedName: D.isCodeShapedName };
  // THE D7 COMPANY PAGES (owner, 2026-10-25: they stay indexed, trusted) are
  // pinned: the ceiling never rotates them out, whatever their share of the
  // cut and whether or not the live sitemap still lists them (Martin Brower
  // went noindex on 2026-10-31 at 107 roles against a cut of 299). The name
  // gate, the duplicate rule and the thin rule still judge them below.
  const DEMAND_BOARDS = new Set(D.DEMAND_EMPLOYER_TOKENS ?? []);
  // THE GROWTH TIER (get-found round 13, owner decision D7: up to 2,000
  // indexed under a tightened gate). Past the 500-board ceiling a board ranked
  // inside the first LANDER_GROWTH_MAX joins only on evidence of its own: a
  // listing this site read within LANDER_OPENINGS_MAX_AGE_DAYS that holds
  // LANDER_MIN_OPENINGS openings or more, under a name the gate prints. Its
  // count alone never makes a page. The verdict below then judges it as any
  // other (thin, duplicate, name), and a page new to the index waits while a
  // breaker is on or the directory is full.
  const OPENINGS_IN = ledgerIn && ledgerIn.openings && typeof ledgerIn.openings === "object" ? ledgerIn.openings : {};
  const printable = (c) => {
    const g = bakeEmployerName(c.token, c.name, NAME_PARTS);
    return !g.reason && !D.isCodeShapedName(c.token, g.name) && !D.isCodeShapedName(c.token, D.boardName(c.token, c.name));
  };
  const growthAdmit = (c) => {
    if (!printable(c) || D.isCollidedToken(c.token)) return false;
    const l = landerOpenings({ cached: OPENINGS_IN[c.token], today: TODAY });
    return l.answered && landerHasOwnContent({ openings: l.openings });
  };
  // THE SWITCH (prerender-pages.mjs LANDER_GROWTH_LIVE, false = dry run).
  // An offline test bake may turn it on with PRERENDER_GROWTH_LIVE=1; a
  // production bake reads only the constant.
  const GROWTH_LIVE = LANDER_GROWTH_LIVE === true || (OFFLINE && process.env.PRERENDER_GROWTH_LIVE === "1");
  const landersWith = (growth) => bakeLanders(Array.isArray(boardFacets?.companiesFacet) ? boardFacets.companiesFacet : [], {
    D, openOf: openRolesOf, nameOf: (c) => bakeEmployerName(c.token, c.name, NAME_PARTS).name,
    keep: INDEXABLE_TODAY_TOKENS, pin: new Set(D7_TRUSTED_COMPANY_TOKENS), demand: DEMAND_BOARDS,
    ...(growth ? { growthMax: LANDER_GROWTH_MAX, admit: growthAdmit } : {}),
  });
  const LANDERS = landersWith(GROWTH_LIVE);
  if (!GROWTH_LIVE) {
    // THE DRY RUN: the boards the tier would add (the verdict would still
    // judge each: listing, intel, thin, duplicate, name), written nowhere a
    // crawler reads: the log and a report file outside dist.
    const chosenNow = new Set(LANDERS.map((c) => c.token));
    const liveSet = landersWith(true);
    const liveTokens = new Set(liveSet.map((c) => c.token));
    const would = liveSet.filter((c) => c.growth && !chosenNow.has(c.token));
    // What the switch would take away: a board chosen now that the live tier would not choose (none expected; said out loud for the sign-off).
    const wouldDrop = LANDERS.filter((c) => !liveTokens.has(c.token));
    console.log(`[prerender-seo] company growth DRY RUN (LANDER_GROWTH_LIVE is false in scripts/prerender-pages.mjs): ${would.length} board(s) past the 500-board ceiling would be chosen (each still judged on its own listing, intel, thin, duplicate, name and directory room)${would.length ? `: ${would.slice(0, 40).map((c) => `/jobs/company/${c.token} (${c.name}, ${c.open ?? "?"} open)`).join(", ")}${would.length > 40 ? ", …" : ""}` : ""}; none is written, indexed, in the sitemap or on /companies this bake; ${wouldDrop.length} board(s) chosen now the live tier would not choose${wouldDrop.length ? `: ${wouldDrop.slice(0, 20).map((c) => `/jobs/company/${c.token}`).join(", ")}` : ""}`);
    try {
      const reportAt = resolve(process.env.PRERENDER_GROWTH_REPORT || join(tmpdir(), "rb-company-growth-dry-run.json"));
      writeFileSync(reportAt, JSON.stringify({ builtAt: TODAY, facetsSource, growthMax: LANDER_GROWTH_MAX, wouldChoose: would.map((c) => ({ path: `/jobs/company/${c.token}`, name: c.name, open: c.open, indexableToday: INDEXABLE_TODAY_TOKENS.has(c.token) })), wouldDrop: wouldDrop.map((c) => ({ path: `/jobs/company/${c.token}`, name: c.name, open: c.open, indexableToday: INDEXABLE_TODAY_TOKENS.has(c.token) })) }, null, 1));
      console.log(`[prerender-seo] company growth DRY RUN report: ${reportAt}`);
    } catch (e) { console.warn(`[prerender-seo] company growth DRY RUN report not written: ${e?.message || e}`); }
  }
  /** The boards ranked inside the growth tier with no page yet: the growth reads' candidates, largest first. */
  const GROWTH_CANDIDATES = growthCandidatesOf(Array.isArray(boardFacets?.companiesFacet) ? boardFacets.companiesFacet : [], new Set(LANDERS.map((c) => c.token)), {
    openOf: openRolesOf, growthMax: LANDER_GROWTH_MAX, skip: (c) => !printable(c) || D.isCollidedToken(c.token),
  });
  console.log(`[prerender-seo] company growth${GROWTH_LIVE ? "" : " (dry run: pages as before the tier)"} (D7 cap ${LANDER_GROWTH_MAX.toLocaleString("en-US")}): ${LANDERS.length} board(s) chosen, ${LANDERS.filter((c) => c.growth).length} of them past the 500-board ceiling (${LANDERS.filter((c) => c.growth && !INDEXABLE_TODAY_TOKENS.has(c.token) && !D7_TRUSTED_COMPANY_TOKENS.includes(c.token)).length} new: a listing read within the cache's age holds ${LANDER_MIN_OPENINGS}+ openings of its own; the D7 holds and demand boards are counted on their own lines); ${GROWTH_CANDIDATES.length} more ranked inside ${LANDER_GROWTH_MAX.toLocaleString("en-US")} wait for a listing read (at most ${LANDER_GROWTH_READS} a bake)`);
  {
    const plain = new Set(bakeLanders(Array.isArray(boardFacets?.companiesFacet) ? boardFacets.companiesFacet : [], { D, openOf: openRolesOf, nameOf: (c) => bakeEmployerName(c.token, c.name, NAME_PARTS).name, demand: DEMAND_BOARDS }).map((c) => c.token));
    // OPP-1: the demand boards chosen above the ceiling, and the ones named that did not make their floor.
    const demandChosen = LANDERS.filter((c) => c.demand).map((c) => c.token);
    const demandShort = [...DEMAND_BOARDS].filter((t) => !LANDERS.some((c) => c.token === t));
    console.log(`[prerender-seo] demand employers (src/data/demand-employers.ts): ${demandChosen.length} of ${DEMAND_BOARDS.size} chosen above the ceiling${demandChosen.length ? ` (${demandChosen.join(", ")})` : ""}; ${demandShort.length} under ${D.DEMAND_EMPLOYER_MIN_OPEN} open roles or not in the facets${demandShort.length ? ` (${demandShort.join(", ")})` : ""}`);
    const pinnedHeld = LANDERS.filter((c) => !plain.has(c.token) && D7_TRUSTED_COMPANY_TOKENS.includes(c.token)).map((c) => c.token);
    // The growth tier's boards are counted on the growth line below, not here.
    const held = LANDERS.filter((c) => !plain.has(c.token) && !c.growth && !D7_TRUSTED_COMPANY_TOKENS.includes(c.token)).map((c) => c.token);
    const displaced = [...plain].filter((t) => !LANDERS.some((c) => c.token === t));
    const pinnedMissing = D7_TRUSTED_COMPANY_TOKENS.filter((t) => !LANDERS.some((c) => c.token === t));
    console.log(`[prerender-seo] D7 at the ceiling: ${held.length} board(s) indexable today kept near the cut${held.length ? ` (${held.slice(0, 30).join(", ")})` : ""}; ${pinnedHeld.length} D7 page(s) pinned past the cut${pinnedHeld.length ? ` (${pinnedHeld.join(", ")})` : ""}; ${displaced.length} new board(s) made way${displaced.length ? ` (${displaced.slice(0, 30).join(", ")})` : ""}`);
    // A pinned page the bake cannot choose (the board carries fewer than the
    // minimum open roles, or none) goes the carry path's way, noindex: said
    // out loud, because section 99zz FAILs it live.
    if (pinnedMissing.length) console.warn(`[prerender-seo] D7: ${pinnedMissing.length} pinned company page(s) not chosen (under the minimum open roles or not carried): ${pinnedMissing.join(", ")}`);
  }
  // THE BOARDS AN EMPLOYER RUNS BELOW THE CUT (RC-S12-021, pooledMembersOf):
  // no page of their own, so nothing below writes, counts or indexes them as
  // pages; their openings are summed on their employer's page (pooledOpen)
  // and /landers.json maps them there.
  const POOLED_MEMBERS = pooledMembersOf(Array.isArray(boardFacets?.companiesFacet) ? boardFacets.companiesFacet : [], LANDERS, {
    openOf: openRolesOf, displayName: (c) => bakeEmployerName(c.token, c.name, NAME_PARTS).name,
  });
  const memberByToken = new Map(POOLED_MEMBERS.map((c) => [c.token, c]));
  console.log(`[prerender-seo] pooled members: ${POOLED_MEMBERS.length} board(s) below the cut pooled into their employer's page${POOLED_MEMBERS.length ? ` (${POOLED_MEMBERS.slice(0, 30).map((c) => `${c.token} -> ${c.employerPrimary}`).join(", ")})` : ""}`);
  const NAME_GATE = new Map(LANDERS.map((c) => [c.token, bakeEmployerName(c.token, c.stored, NAME_PARTS)]));
  // WHAT EACH BOARD IS, as the live page says it (prerender-pages.mjs
  // companyLanderPage `kind`): the USAJOBS listing site, a staffing agency's
  // board (the catalogue's flag, scripts/prerender-agency.mjs), or an
  // employer. The hub's and the banner's words are the SPA's own English.
  const AGENCY_TOKENS = readAgencyTokens(root);
  const landerKindOf = (token) => (D.isFederalListingBoard(token, null) ? "usajobs" : AGENCY_TOKENS.has(token) ? "agency" : "employer");
  const KIND_COPY = (() => {
    const cp = (D.EN_COMPANY_SHARD && D.EN_COMPANY_SHARD.companyProfile) || {};
    return {
      ...(cp.usajobs?.h1 ? { usajobsH1: cp.usajobs.h1 } : {}),
      ...(cp.usajobs?.subtitle ? { usajobsSubtitle: cp.usajobs.subtitle } : {}),
      ...(cp.usajobs?.cap ? { usajobsCap: cp.usajobs.cap } : {}),
      usajobsCapValue: D.FEDERAL_LISTING_RESULT_CAP,
      ...(typeof cp.breadcrumbJobs === "string" ? { crumbJobs: cp.breadcrumbJobs } : {}),
      ...(typeof cp.breadcrumbCompanies === "string" ? { crumbCompanies: cp.breadcrumbCompanies } : {}),
      ...(cp.agency?.banner ? { agencyBanner: cp.agency.banner } : {}),
      // GEO-3: the Pay card's own English, so the bake's pay line is React's.
      ...(cp.pay?.title ? { payTitle: cp.pay.title } : {}),
      ...(cp.pay?.floor_one ? { payFloorOne: cp.pay.floor_one } : {}),
      ...(cp.pay?.floor_other ? { payFloorOther: cp.pay.floor_other } : {}),
      ...(cp.pay?.floorPooled_one ? { payFloorPooledOne: cp.pay.floorPooled_one } : {}),
      ...(cp.pay?.floorPooled_other ? { payFloorPooledOther: cp.pay.floorPooled_other } : {}),
      ...(cp.pay?.read ? { payRead: cp.pay.read } : {}),
      ...(cp.pay?.basis ? { payBasis: cp.pay.basis } : {}),
    };
  })();
  const wasIndexable = (token) => INDEXABLE_TODAY.has(`/jobs/company/${token}`);
  /** The dry run the owner signs under D7: every page indexable today that a stricter rule would drop. */
  const nameGateDryRun = [];
  const landerByToken = new Map(LANDERS.map((c) => [c.token, c]));
  /** The indexable employer page for a board token, when this bake writes one and indexes it. */
  const landerFor = (token) => {
    // A pooled member (RC-S12-021) links the page its employer's own board
    // links; employerPrimary is always a chosen board, never a member.
    const member = typeof token === "string" ? memberByToken.get(token) : null;
    if (member) return landerFor(member.employerPrimary);
    const c = typeof token === "string" ? landerByToken.get(token) : null;
    if (!c) return null;
    // A board whose page canonicalises to ANOTHER employer that shares its
    // name has no employer page of its own to link: its postings link the
    // live board filtered to it, never the other employer's page.
    const pageToken = employerPageOf(LANDERS, token);
    if (!pageToken) return null;
    let p = landerByToken.get(pageToken) ?? c;
    // A page that canonicalises to the one member of its duplicate group that
    // keeps the index (same name) links that member.
    const to = COMPANY_VERDICT.verdicts.get(p.token)?.canonicalTo;
    if (to && COMPANY_VERDICT.indexable.has(to)) p = landerByToken.get(to) ?? p;
    // ONLY A PAGE THIS BAKE INDEXES (get-found round 11): never a page the
    // verdict above marked noindex or pointed at another.
    if (!COMPANY_VERDICT.indexable.has(p.token)) return null;
    return { name: p.name, href: publicHref(`/jobs/company/${p.token}`) };
  };
  /** The href a data-page table or a posting uses for an employer board. */
  const companyHrefFor = (token) => landerFor(token)?.href ?? `/jobs?company=${encodeURIComponent(String(token ?? ""))}`;
  const companyLinkHtml = (token, name) => {
    const l = landerFor(token);
    return l
      ? `<a href="${l.href}">All open roles at ${esc(l.name)}</a>`
      : `<a href="${companyHrefFor(token)}">${esc(possessive(name))} open roles on the live board</a>`;
  };

  // ---- A POSTING GETS A PAGE — AND THE SET IS BOUNDED, BY A STATED RULE ----
  //
  // THE DEFECT. Until this block existed a posting had no addressable page at
  // all. The board renders one in a dialog over the list, so the only handle on
  // a posting was a query parameter on the list URL — and a query parameter is
  // not a page. Measured 2026-09-23 under a Googlebot user-agent:
  // /jobs?job=<id> returned the SAME 12,377 bytes as /jobs, MD5 identical, and
  // identical again for an id that does not exist, carrying the board's title,
  // the board's meta description, a canonical naming /jobs, and no job markup
  // anywhere in the served bytes. A posting could not be linked, indexed, cited
  // or read by an answer engine as itself.
  //
  // WHY ONLY SOME. The board serves on the order of three quarters of a million
  // postings. Prerendering them is not a matter of patience: the description a
  // posting page must carry comes one posting at a time from the board's detail
  // action (the list action does not return it), and that round trip was
  // measured on 2026-09-23 at 993ms mean sequentially, 247.8ms per posting at
  // eight in flight, and 142.0ms at twelve — zero non-200s at any of them. At
  // the eight-in-flight figure the whole corpus is about 53 hours of wall clock
  // for one build, before the tens of gigabytes of files. So the set is capped,
  // and the cap is the honest part of the feature rather than an apology for it.
  //
  // THE RULE, WHICH IS ALSO PRINTED ON /jobs FOR ANYONE WHO WONDERS WHY THEIR
  // POSTING HAS NO PAGE:
  //   1. A posting is ELIGIBLE only if it can satisfy the structured-data
  //      requirements in full — employer, job title, an employer-stated posting
  //      date, a place with its country, and a real description — and only if
  //      the employer's own feed still served it at the last re-read and it is
  //      inside the board's serving window. Nothing is invented to qualify.
  //   2. Every posting the LIVE site has published comes first and is
  //      re-checked, with no cap: the previous publish's sitemap and the ledger
  //      it served beside it (postingCarryBase, at the top of this file). One
  //      still live and eligible keeps its page. One the board answers is gone
  //      keeps a noindex page that says so, for POSTING_STUB_KEEP_DAYS. One
  //      still on the board but no longer eligible, or one the board did not
  //      answer for, keeps a noindex page that says that. A URL this site has
  //      published never falls back to the homepage copy.
  //   3. The rest of the budget goes first to employers with a company page
  //      this bake writes, up to three each, one employer a round
  //      (freshPoolOrder, B04), then to the newest eligible postings by the
  //      employer's own stated date — the ones whose page will stay valid
  //      longest, since the window closes a fixed number of days after that
  //      date. The budget is POSTING_PAGE_CAP less the carried live pages and
  //      never below POSTING_FRESH_RESERVE, so the set keeps moving; and no new
  //      page is added past POSTING_PAGE_CEILING live ones. The board's
  //      30-day window retires every page within a month of its date anyway.
  //   4. One page per posting IDENTITY. One requisition appears as several rows
  //      across a tenant's career sites on this board; the copies get no page of
  //      their own rather than compete with each other (a carried copy keeps a
  //      noindex page pointing at the one that carries it), which is also what
  //      keeps the served titles distinct.
  //   5. ONLY what this block actually wrote reaches sitemap.xml. write() is the
  //      single path into writtenPaths, the sitemap is built from writtenPaths,
  //      a noindex page never enters it, and an assertion below refuses the
  //      bake if a posting URL ever appears in the sitemap without its file.
  //   6. Every board read this block makes is counted against
  //      boardBudget (BAKE_BOARD_CALL_BUDGET less the employer pages'
  //      LANDER_OPENINGS_READS), spent in this order: the carried re-checks,
  //      the pool pages, the new postings. A carried posting the budget
  //      cannot reach is "unchecked", never dropped. The ceiling is sized to
  //      fit: the facets head, 500 re-checks, 20 pool pages and 100 new
  //      postings is the 621 (it was 600 when the listings had no reads).
  //   7. THE CEILING BINDS THE CARRIED PAGES TOO. Carried pages past
  //      POSTING_PAGE_CEILING give up their page, the oldest employer date
  //      first, to the honest "retired" page (postingCeilingSplit), and the
  //      sitemap never names more posting pages than the ceiling
  //      (capPostingEntries), so the live set's bound is the ceiling itself.
  const POSTING_PAGE_CAP = 400;
  const POSTING_FRESH_RESERVE = 100;
  const POSTING_PAGE_CEILING = 500;
  const POSTING_FETCH_CONCURRENCY = 8;
  // Twenty pages of 60: the board gives no caller without a secret more than
  // a page's 60 rows a call (job-board .88, anon-budget.ts pageCeiling), and
  // the pool below stops at three times the page cap, 1,200 rows.
  const POSTING_LIST_PAGES = 20;
  const POSTING_LIST_PAGE_ROWS = 60;
  // B02: past the twenty, ten more at most, and only while the rows a new page
  // may come from cannot fill the budget (postingPoolWalksOn). Measured
  // 2026-11-08 over the 600 newest rows: 590 pass rule 1, and of those 576
  // may still get a new page, 13 have a name no one wrote and 1 a logo
  // caption (529, 60 and 1 before that day's overrides and readings).
  const POSTING_LIST_PAGES_MAX = 30;
  /** Rendered into /jobs so the selection is visible from the board itself. */
  let postingIndexSection = "";
  /** Paths this block wrote as live pages, for the sitemap assertion. */
  const postingPaths = [];
  /** The live posting pages by board token, for the company pages' own openings (S1). */
  const postingsByToken = new Map();
  /** Every live posting page this bake wrote with a printable employer name, for the homepage strip (B04). */
  const homeStripCandidates = [];
  /** How many company pages this bake made indexable, for /companies and llms.txt. */
  let COMPANY_PAGE_COUNT = null;
  let COMPANY_PAGE_OTHERS = null;
  /** Each employer page's board listing, carried in the ledger (S1); the previous one until the lander block replaces it. */
  let landerOpeningsCache = ledgerIn && ledgerIn.openings && typeof ledgerIn.openings === "object" ? ledgerIn.openings : {};
  /** Each "<field> jobs in <city>" pair's last board read, carried in the ledger (get-found round 5); this bake's reads replace the oldest. */
  let fieldCityCache = ledgerIn && ledgerIn.fieldCities && typeof ledgerIn.fieldCities === "object" ? ledgerIn.fieldCities : {};
  /** Each demand hub's last board read, carried in the ledger (get-found round 6). */
  let demandHubCache = ledgerIn && ledgerIn.demandHubs && typeof ledgerIn.demandHubs === "object" ? ledgerIn.demandHubs : {};
  /** Each city x hub page's last board read, carried in the ledger (get-found round 20). */
  let cityHubCache = ledgerIn && ledgerIn.cityHubPages && typeof ledgerIn.cityHubPages === "object" ? ledgerIn.cityHubPages : {};
  /** Every city x hub page path that clears its bar this bake: the only pairs any page links. */
  const cityHubIndexedPaths = new Set();
  /** The city x hub reads and states, made in the demand hubs block (it reads them after the national hubs). */
  let cityHubRun = { armedPairs: [], reads: new Map(), order: [], unread: 0, calls: 0, refused: false, refusedBefore: null, states: { indexed: 0, thin: 0, stale: 0, uncounted: 0, unfiltered: 0, duplicate: 0, unlinked: 0 }, unfiltered: new Set(), stateOf: new Map() };
  // (cityPageCache, each city page's last board read, is declared with the city reads above the shell: get-found round 18.)
  /** Every posting path this bake accounted for and its state, published as the ledger. */
  const postingLedger = {};
  /** Every company path this site has published, and what it is now (SEO-002), published as the ledger's companies map. */
  const companyLedger = {};
  /** Each posting's employer answer this bake (B01): open, closed or unknown, by row id; counted into the ledger. */
  const employerResults = new Map();
  /** Tombstones written (under a kilobyte each, never in the sitemap), counted for the log. */
  let tombstonesWritten = 0;
  const writeTombstone = (path, token = null) => {
    const html = tombstoneHtml({ token, esc });
    const outDir = join(dist, ...path.split("/").filter(Boolean));
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "index.html"), html);
    writeFileSync(join(dist, ...path.split("/").filter(Boolean)) + ".html", html);
    tombstonesWritten++;
  };
  // THE URLS PUBLISHED BEFORE THE LEDGER EXISTED (SEO-002): every company and
  // posting path the committed sitemaps of the last months and the live
  // captures held (scripts/seo-seed/, generated by
  // scripts/prerender-seed-history.mjs). Each served the homepage copy; each
  // now gets a noindex page of its own. Read, never fetched.
  const seedList = (name) => {
    try { return readFileSync(join(root, "scripts", "seo-seed", name), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")); } catch { return []; }
  };
  // B09: and the addresses a search index listed that served the homepage
  // copy (seen-in-search-indexes.txt, hand-kept), read the same way.
  const SEEN_IN_SEARCH = seedList("seen-in-search-indexes.txt");
  const SEED_COMPANY_PATHS = [...new Set([...seedList("published-company-paths.txt"), ...SEEN_IN_SEARCH.filter((p) => p.startsWith("/jobs/company/"))])];
  const SEED_POSTING_PATHS = [...new Set([...seedList("published-posting-paths.txt"), ...SEEN_IN_SEARCH.filter((p) => p.startsWith("/jobs/posting/"))])];
  // CRAWL-M2: the pages the daily check found closed at their employer, as
  // committed from its standing issue; entries over two weeks old are ignored.
  const CLOSED_AT_EMPLOYER = closedAtEmployerList(seedList("closed-at-employer.txt").join("\n"), TODAY);
  // STRUCTURED-B2: what the daily check read at each page's employer, as
  // committed from its pull request; lines over two weeks old are ignored.
  // The unread-Workday rule judges by the same instant, and stands only while
  // the file's newest line is within OPEN_READ_FRESH_HOURS of it.
  const CHECK_READS_AT = Date.now();
  const CHECK_READS = employerStatedList(seedList("employer-stated.txt").join("\n"), CHECK_READS_AT);
  const CHECK_READS_FRESH = checkReadsFreshness(CHECK_READS, CHECK_READS_AT).fresh;
  {
    const off = unreadRuleOffNotice(CHECK_READS, CHECK_READS_AT);
    if (off) console.warn(`[prerender-seo] WARN ${off}`);
  }
  // "<FIELD> JOBS IN <CITY>": THE READS AND THE STATES COME FIRST (get-found
  // round 7). A posting page links its field x city page when that pair is
  // indexed, and the posting pages are written long before the pairs' own
  // pages, so which pairs clear the bar is decided here, before any page is
  // written: the same reads, the same budget (fieldCityBudget), the same
  // ledger cache. The pages themselves are still written with the field
  // landers below. Nothing links a pair this set does not hold.
  /** Field slug -> its "<field> jobs in <city>" pages that clear the bar this bake (get-found round 5), for the field page's list. */
  const fieldCityIndexed = new Map();
  /** Every "<field> jobs in <city>" path that clears the bar this bake: the only pairs any page links. */
  const fieldCityIndexedPaths = new Set();
  const fieldCityRun = await (async () => {
    let appSource = "";
    try { appSource = readFileSync(join(root, "src/App.tsx"), "utf8"); } catch { /* none */ }
    const armed = D.fieldCityRouteArmed(appSource);
    const envText7 = (() => { try { return readFileSync(join(root, ".env"), "utf8"); } catch { return ""; } })();
    const grab7 = (k) => OFFLINE ? undefined : process.env[k] || (envText7.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1]?.trim().replace(/^["']|["']$/g, "");
    const supaUrl7 = grab7("VITE_SUPABASE_URL");
    const supaKey7 = grab7("VITE_SUPABASE_PUBLISHABLE_KEY");
    const reads = new Map();
    // Asked and not answered with a count (a refusal, a timeout, a capped or
    // withheld count): stamped, so the pair waits its turn behind the rest
    // instead of taking a read first in every bake.
    const tried = new Set();
    let unread = 0;
    // A 429 earlier in this bake (the facets read, the city reads) stops this
    // block before its first ask (get-found round 18).
    const refusedBefore = boardRefusal.by;
    let refused = refusedBefore !== null;
    const order = armed && supaUrl7 && supaKey7 ? D.fieldCityReadOrder(fieldCityCache) : [];
    if (refused) unread += order.length;
    for (let i = 0; i < order.length && !refused; i += 4) {
      await Promise.all(order.slice(i, i + 4).map(async (pair) => {
        if (refused || boardRefusal.by || !fieldCityBudget.take()) { unread++; return; }
        try {
          const r = await fetch(`${supaUrl7}/functions/v1/job-board`, {
            method: "POST",
            headers: { apikey: supaKey7, Authorization: `Bearer ${supaKey7}`, "Content-Type": "application/json", "x-rb-budget": "build" },
            body: JSON.stringify(D.fieldCityBoardBody(pair)),
            signal: AbortSignal.timeout(20000),
          });
          // A refusal stops the rest: the board said no, and no client is switched.
          if (r.status === 429) refused = true;
          noteBoardStatus(r.status, "the field x city reads");
          let j = null;
          try { j = await r.json(); } catch { j = null; }
          const read = D.fieldCityReadFrom(r.status, j, pair.metro.city);
          if (read) reads.set(pair.path, read);
          else { unread++; tried.add(pair.path); }
        } catch { unread++; tried.add(pair.path); }
      }));
    }
    if (armed) fieldCityCache = D.nextFieldCityCache(fieldCityCache, reads, TODAY, tried);
    const states = { indexed: 0, thin: 0, stale: 0, uncounted: 0 };
    for (const pair of armed ? D.FIELD_CITY_PAIRS : []) {
      const entry = fieldCityCache[pair.path] ?? null;
      const state = D.fieldCityState(entry, entry?.at, TODAY);
      states[state]++;
      if (state === "indexed") fieldCityIndexed.set(pair.field, [...(fieldCityIndexed.get(pair.field) ?? []), pair]);
      if (state === "indexed") fieldCityIndexedPaths.add(pair.path);
    }
    return { armed, reads, order, unread, refused, refusedBefore, states };
  })();
  // ---- WHICH COMPANY PAGES ARE INDEXED, DECIDED BEFORE ANY POSTING IS WRITTEN (get-found round 11) ----
  //
  // Round 7's open MEDIUM: a posting page linked "All open roles at X", and
  // /landers.json named X's page for the app, whenever this bake CHOSE X, but
  // whether X's page is indexed was decided after the posting loop. A page
  // with too few openings of its own, one whose text is another page's, a new
  // page whose name fails the gate, and a tenant-code name all went noindex
  // after the links to them were written (the seeded offline bake of round 11:
  // /landers.json named 4 noindex company pages). Every read the verdict needs
  // (get_company_intel, get_company_growth, each employer's listing) and the
  // verdict itself now run here, once, before the first posting page; the
  // company block below writes the pages under this verdict and never changes
  // it. A posting, a stub, a data table, /landers.json and the fresh pool's
  // order name an employer page only when it is in `indexable` (landerFor);
  // any other board links the live board filtered to it.
  const COMPANY_VERDICT = await (async () => {
    // The company pages' figures, as the block that writes them prints them.
    const fmt = (n) => n.toLocaleString("en-US");
    const envText6 = (() => { try { return readFileSync(join(root, ".env"), "utf8"); } catch { return ""; } })();
    const grab6 = (k) => OFFLINE ? undefined : process.env[k] || (envText6.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1]?.trim().replace(/^["']|["']$/g, "");
    const supaUrl6 = grab6("VITE_SUPABASE_URL");
    const supaKey6 = grab6("VITE_SUPABASE_PUBLISHABLE_KEY");
    const intelOf = new Map();
    const primaries0 = LANDERS.filter((c) => c.primary === c.token);
    // A token two hiring systems carry (src/lib/board-collisions.ts) states
    // no places or fields: its intel pools both boards, which may be two
    // employers. Its page still lists its openings.
    const intelAsked = primaries0.filter((c) => !D.isCollidedToken(c.token));
    if (supaUrl6 && supaKey6) {
      // A DEADLINE ON THE WHOLE PHASE (2026-10-18): when get_company_intel
      // is slow, 500 employers x an 8s timeout ran past the publish build's
      // time limit and the publish failed. Past the deadline, or after a
      // run of consecutive failures, the remaining pages state no places or
      // fields — the same graceful outcome as a single failed read.
      // The loop is readCompanyIntel (prerender-pages.mjs), with the same
      // 90-second deadline, 18-failure stop, batches of 6 and 8-second
      // timeout, so a test can run the deadline path. A page whose intel is
      // missing is still written below, stating no places or fields.
      const { intelOf: intelRead, skipped: intelSkipped } = await readCompanyIntel({
        tokens: intelAsked.map((c) => c.token),
        deadlineMs: 90_000,
        maxFailRun: 18,
        batch: 6,
        fetchIntel: async (token) => {
          const r = await fetch(`${supaUrl6}/rest/v1/rpc/get_company_intel`, {
            method: "POST",
            headers: { apikey: supaKey6, Authorization: `Bearer ${supaKey6}`, "Content-Type": "application/json" },
            body: JSON.stringify({ p_token: token }),
            signal: AbortSignal.timeout(8000),
          });
          return r.ok ? await r.json() : null;
        },
      });
      for (const [t, j] of intelRead) intelOf.set(t, j);
      if (intelSkipped) console.warn(`[prerender-seo] company intel: stopped early (deadline or repeated failures) — ${intelSkipped} of ${intelAsked.length} employer pages state no places or fields this bake`);
    }
    // A SEEDED INTEL READ FOR AN OFFLINE BAKE (get-found round 12), honoured
    // only under PRERENDER_OFFLINE=1, as PRERENDER_LEDGER_IN is: a test bake
    // can hold the head gates on real files, with and without the board's own
    // keys. A production bake never reads it.
    if (OFFLINE && process.env.PRERENDER_INTEL_IN) {
      try {
        const seededIntel = JSON.parse(readFileSync(resolve(process.env.PRERENDER_INTEL_IN), "utf8"));
        let seededN = 0;
        for (const c of intelAsked) {
          const j = seededIntel?.[c.token];
          if (j && typeof j === "object" && !Array.isArray(j)) { intelOf.set(c.token, j); seededN++; }
        }
        console.log(`[prerender-seo] company intel: seeded offline for ${seededN} of ${intelAsked.length} employer pages`);
      } catch (e) { console.warn(`[prerender-seo] company intel: the offline seed did not read (${e?.message || e})`); }
    }
    // "IS {X} HIRING?" (SEO audit 2026-11-28, upgrade 7): get_company_growth
    // for every lander token in ONE call, from growthBudget (boardBudget's
    // reserved read). Rows are keyed by their own company_token and a page
    // reads only its own token's row. A skipped or failed read leaves the
    // map empty: every page prints its count sentence and no growth one.
    const growthOf = new Map();
    {
      const growthAsked = LANDERS.filter((c) => !D.isCollidedToken(c.token) && landerKindOf(c.token) === "employer").map((c) => c.token);
      const growthRead = supaUrl6 && supaKey6
        ? await readLanderGrowth({
          tokens: growthAsked,
          budget: growthBudget,
          fetchGrowth: async (tokens) => {
            const r = await fetch(`${supaUrl6}/rest/v1/rpc/get_company_growth`, {
              method: "POST",
              headers: { apikey: supaKey6, Authorization: `Bearer ${supaKey6}`, "Content-Type": "application/json" },
              body: JSON.stringify({ p_tokens: tokens }),
              signal: AbortSignal.timeout(30000),
            });
            return r.ok ? await r.json() : null;
          },
        })
        : { rows: null, state: "skipped", asked: growthAsked.length };
      for (const [t, row] of D.growthRowsByToken(growthRead.rows)) growthOf.set(t, row);
      if (growthRead.state !== "read" && growthRead.asked) console.warn(`[prerender-seo] company growth: ${growthRead.state === "failed" ? "the batched read failed" : "not read (offline or no board-call budget left)"} — none of ${growthRead.asked} employer pages prints a growth sentence this bake`);
      else if (growthRead.state === "read") console.log(`[prerender-seo] company growth: one read, ${growthOf.size} of ${growthRead.asked} tokens answered`);
    }
    // Each employer's listing: the never-read and oldest first, one board
    // read each from openingsBudget; every answer joins the ledger's cache.
    const listedTokens = primaries0.filter((c) => !c.unreadable).map((c) => c.token);
    // Get-found round 13: the chosen pages' missing or old listings first,
    // then growth candidates (at most LANDER_GROWTH_READS), then the rest of
    // the chosen pages oldest first: the same LANDER_OPENINGS_READS reads.
    // In the dry run the candidates get a third of that share (20 reads),
    // so today's pages keep most of their refreshes while the cache warms
    // for the day the switch flips (review 3).
    const toRead = supaUrl6 && supaKey6 ? listingReadOrder({ chosen: listedTokens, candidates: GROWTH_CANDIDATES, cache: landerOpeningsCache, today: TODAY, candidateMax: GROWTH_LIVE ? LANDER_GROWTH_READS : Math.floor(LANDER_GROWTH_READS / 3) }) : [];
    const openingsReads = new Map();
    let openingsUnread = 0;
    // A 429 anywhere earlier in this bake, or on one of these reads, stops
    // every later ask (get-found round 18): the board said no to this build
    // address, and no client is switched.
    const openingsRefusedBefore = boardRefusal.by;
    let openingsNotAsked = 0;
    let openingsRefused = false;
    for (let i = 0; i < toRead.length; i += 6) {
      await Promise.all(toRead.slice(i, i + 6).map(async (t) => {
        if (boardRefusal.by) { openingsUnread++; openingsNotAsked++; return; }
        if (!openingsBudget.take()) { openingsUnread++; return; }
        try {
          const r = await fetch(`${supaUrl6}/functions/v1/job-board`, {
            method: "POST",
            headers: { apikey: supaKey6, Authorization: `Bearer ${supaKey6}`, "Content-Type": "application/json", "x-rb-budget": "build" },
            body: JSON.stringify({ action: "list", companies: [t], sort: "newest", limit: LANDER_OPENINGS_SHOWN, includeFacets: false }),
            signal: AbortSignal.timeout(20000),
          });
          noteBoardStatus(r.status, "the employer listing reads");
          if (r.status === 429) openingsRefused = true;
          let j = null;
          try { j = await r.json(); } catch { j = null; }
          const rows = openingsFromList(r.status, j);
          if (rows) openingsReads.set(t, rows.map((x) => ({ id: x.id, title: x.title.slice(0, 140), place: x.place.slice(0, 80), ...(x.country ? { country: x.country } : {}) })));
          else openingsUnread++;
        } catch { openingsUnread++; }
      }));
    }
    if (openingsNotAsked || openingsRefused) console.warn(`[prerender-seo] employer listings: the board refused ${openingsRefusedBefore ?? boardRefusal.by} with 429${openingsRefusedBefore ? " earlier in this bake" : ""}, so ${openingsNotAsked} of ${toRead.length} listing read(s) were not asked; each page keeps its cached listing`);
    // SEO-002: every company path this site has published (the previous
    // ledger, the live and committed sitemaps, the seed). One this bake did
    // not choose keeps its own noindex page below; its listing, if the
    // cache holds a young one, rides along in the cache with no new read.
    let committedSitemapC = "";
    try { committedSitemapC = readFileSync(join(root, "public/sitemap.xml"), "utf8"); } catch { /* first build */ }
    const onceCompany = onceCompanyPaths({ ledger: ledgerIn, sitemaps: [liveSitemap ?? "", committedSitemapC], seedPaths: SEED_COMPANY_PATHS });
    const seedCompanySet = new Set(SEED_COMPANY_PATHS.map((p) => String(p).trim().replace(/\/+$/, "")));
    const carriedCompanyPaths = [...onceCompany].filter((p) => !landerByToken.has(companyTokenOf(p)));
    const priorOpenings = landerOpeningsCache;
    // A growth candidate's listing is kept too: it is what admits the board next bake.
    if (listedTokens.length) landerOpeningsCache = nextOpeningsCache({ prior: landerOpeningsCache, reads: openingsReads, tokens: [...listedTokens, ...carriedCompanyPaths.map(companyTokenOf), ...GROWTH_CANDIDATES, ...LANDERS.filter((c) => c.growth).map((c) => c.token)], today: TODAY });
    const regionNames = (() => { try { return new Intl.DisplayNames(["en"], { type: "region" }); } catch { return null; } })();
    const countryName = (code) => { try { return regionNames?.of(String(code).toUpperCase()) ?? null; } catch { return null; } };
    const fieldLabelOf = (slug) => CATEGORY_LANDERS.find(([s]) => s === slug)?.[1] ?? null;
    const landerPath = (token) => publicHref(`/jobs/company/${token}`);
    // Boards whose page canonicalises to a DIFFERENT employer sharing its
    // name (bakeEmployerKey differs): counted apart from one employer's
    // own consolidated boards, because they are not that.
    // The day the counts on these pages were taken, printed beside them.
    const COUNTED_ON = facetsSource === "snapshot" ? facetsSavedAt : (boardFacets ? TODAY : null);
    const SOURCE_LABEL = new Map((D.ALL_BOARD_SOURCES ?? []).map((v) => [v.key, v.label]));
    // THE COUNT AN EMPLOYER'S INDEXABLE PAGE STATES IS THE EMPLOYER'S
    // (S12-021): the sum over the boards of its own that canonicalise to
    // this one, and the page says how many. A board that is not its
    // employer's primary keeps its own count; a sum with any board's count
    // unread is no sum, and the page states its own.
    // Its boards include the ones below the cut (RC-S12-021: POOLED_MEMBERS).
    const pooledOpen = (c) => {
      if (c.primary !== c.token || c.sameEmployer === false) return null;
      const boards = employerBoardsOf([...LANDERS, ...POOLED_MEMBERS], c.token);
      if (boards.length < 2) return null;
      const counts = boards.map((t) => openRolesOf(landerByToken.get(t) ?? memberByToken.get(t)));
      if (counts.some((n) => typeof n !== "number")) return null;
      return { open: counts.reduce((a, b) => a + b, 0), boards: boards.length };
    };
    // THE BOARD'S OWN HIRING SYSTEM (SEO-005), from the ids of what it
    // lists, never the nineteen-system list.
    const vendorOfToken = (token) => boardVendorOf(token, {
      ids: [...(postingsByToken.get(token) ?? []).map((p) => p.id), ...((landerOpeningsCache[token]?.rows) ?? []).map((r) => r.id)],
      labelOf: (key) => SOURCE_LABEL.get(key) ?? null,
    });
    // A TOKEN TWO HIRING SYSTEMS CARRY (S13-117): the SPA collision page's
    // own words, from the company string shard.
    const collisionOf = (token) => {
      if (!D.isCollidedToken(token)) return null;
      const cp = (D.EN_COMPANY_SHARD && D.EN_COMPANY_SHARD.companyProfile && D.EN_COMPANY_SHARD.companyProfile.collision) || {};
      const n = (D.collidedBoards(token) ?? []).length || 2;
      const fillN = (s) => String(s ?? "").replace(/\{\{\s*token\s*\}\}/g, token).replace(/\{\{\s*n\s*\}\}/g, String(n));
      return { h1: fillN(cp.h1 || "Open roles on boards named “{{token}}”"), lead: fillN(n === 1 ? cp.lead_one : cp.lead_other) };
    };
    const pageOf = (c, info, robots, canonicalTo = null) => {
      const openN = openRolesOf(c);
      const pooled = pooledOpen(c);
      const nameShared = c.primary !== c.token && c.sameEmployer === false;
      const growthRow = growthOf.get(c.token) ?? null;
      // The same sentence React's card prints (src/lib/company/hiring-line.ts),
      // from this page's own count, its counted day and its OWN token's row.
      const hiringLine = D.hiringLine({
        name: c.name, openN: pooled ? pooled.open : openN, countedOn: COUNTED_ON, boards: pooled ? pooled.boards : 1,
        growth: growthRow ? { verdict: growthRow.verdict, row: growthRow } : null, minRatePct: D.HIRING_LINE_GROWTH_MIN_RATE_PCT, lang: "en",
      });
      return companyLanderPage({
        token: c.token, name: c.name, primaryToken: info.primary.token, robots, canonicalTo, openN: pooled ? pooled.open : openN, boards: pooled ? pooled.boards : 1, hiringLine,
        countedOn: COUNTED_ON, intelOn: TODAY, facts: info.facts, openings: info.openings, openingsAt: info.at, vendor: vendorOfToken(c.token), nameShared, collision: collisionOf(c.token), boardCompanies: BOARD_OPEN_BOARDS,
        site: SITE, esc, possessive, fmt: (n) => fmt(n), href: landerPath, kind: landerKindOf(c.token), copy: KIND_COPY,
      });
    };
    // The facts and openings of each EMPLOYER (every board of it this bake
    // chose under one name), read first, so the noindex rules can see them
    // all at once. `primary` is the page a board canonicalises to; the facts
    // and openings are always its OWN employer's (`employerPrimary`), so a
    // board that shares a name with a larger, different employer never
    // prints that employer's openings as its own.
    const infoOf = (c, { postingsOf, pageFor }) => {
      const primary = landerByToken.get(c.primary) ?? c;
      const own = landerByToken.get(c.employerPrimary ?? c.primary) ?? c;
      const tokens = employerBoardsOf(LANDERS, c.token);
      const facts = landerFacts(intelOf.get(own.token), { countryName, fieldLabel: fieldLabelOf });
      const listed = landerOpenings({ postings: tokens.flatMap((t) => postingsOf(t)), cached: landerOpeningsCache[own.token], today: TODAY, pageFor, text: D.postingText });
      return { primary, facts, openings: listed.openings, at: listed.at, ownContent: landerHasOwnContent({ openings: listed.openings }), answered: listed.answered };
    };
    // The text the verdict judges: each employer's listing, no posting rows
    // (none is written yet; the company block adds them and logs any page its
    // final text would judge otherwise).
    const landerInfo = new Map(LANDERS.map((c) => [c.token, infoOf(c, { postingsOf: () => [], pageFor: () => null })]));
    // A page whose text matches another page's once names and numbers are
    // out says nothing of its own (the report's measure: 485 of 487 did).
    // A GROWTH PAGE WAITS (get-found round 13, review M1/M5) while its own
    // listing is not young enough to print or its intel read did not answer:
    // past the old ceiling a page is indexed only on rows and facts of its
    // own, every bake, never on what an earlier bake read. A pinned page is
    // not a growth page's guest: it is judged as before. Waiting pages are
    // left out of the duplicate measure, so they cannot trip its breaker.
    const D7_PINNED = new Set(D7_TRUSTED_COMPANY_TOKENS);
    // A page indexable on the live site today never waits on this (owner
    // decision D7: none drops out without sign-off): it goes on the dry run.
    const growthLacks = (c) => !!c.growth && !D7_PINNED.has(c.token) && c.primary === c.token
      && (!landerInfo.get(c.token)?.answered || !intelOf.has(c.employerPrimary ?? c.primary ?? c.token));
    const growthWaits = (c) => growthLacks(c) && !wasIndexable(c.token);
    for (const c of LANDERS) {
      if (growthLacks(c) && wasIndexable(c.token)) nameGateDryRun.push({ path: `/jobs/company/${c.token}`, kind: "company", token: c.token, name: c.name, shown: null, reason: "past the 500-board ceiling with no young listing or intel read of its own this bake", would: "be marked noindex" });
    }
    const candidates = LANDERS.filter((c) => c.primary === c.token && !c.unreadable && !growthWaits(c));
    const skeletonOf = new Map(candidates.map((c) => [c.token, landerSkeleton(pageOf(c, landerInfo.get(c.token), null).content, [c.name, possessive(c.name), esc(c.name), esc(possessive(c.name))])]));
    // SEO-036: one member of each duplicate group keeps its index (the one
    // indexable today, every one of them if several are, else the one with
    // the most open roles); the rest canonicalise to it under the same name,
    // or go noindex with no canonical under another (prerender-pages.mjs
    // resolveDuplicateGroups).
    const dupeGroups = duplicateSkeletonGroups(candidates.map((c) => ({ key: c.token, skeleton: skeletonOf.get(c.token) })));
    const dupes = new Set(dupeGroups.flat());
    const nameKeyOfToken = (t) => String(landerByToken.get(t)?.name ?? "").toLowerCase().replace(/\s+/g, " ").trim();
    const dupeRole = resolveDuplicateGroups({
      groups: dupeGroups,
      wasIndexable,
      openOf: (t) => openRolesOf(landerByToken.get(t)) ?? 0,
      nameKeyOf: nameKeyOfToken,
      failsGate: (t) => !!NAME_GATE.get(t)?.reason,
    });
    // A CIRCUIT BREAKER ON "NOTHING OF ITS OWN". Every employer here has 8+
    // open roles, so a listing with fewer than three is rare; when more
    // than a quarter of the answered primaries say so (or match another
    // page), the read is broken (an empty answer, a schema change), not the
    // employers, and noindexing them would also trip the sitemap ratchet
    // and lose the whole sitemap.
    const answeredPrimaries = LANDERS.filter((c) => c.primary === c.token && landerInfo.get(c.token).answered);
    const thinPrimaries = answeredPrimaries.filter((c) => !landerInfo.get(c.token).ownContent);
    const { thinBreaker, dupeBreaker } = landerBreakers({
      answered: answeredPrimaries.map((c) => c.token), thin: thinPrimaries.map((c) => c.token), candidates: candidates.map((c) => c.token), dupes: [...dupes],
    });
    if (thinBreaker) console.warn(`[prerender-seo] company pages: ${thinPrimaries.length} of ${answeredPrimaries.length} answered listings had too few openings — treated as a broken read, none noindexed for it this bake`);
    if (dupeBreaker) console.warn(`[prerender-seo] company pages: ${dupes.size} of ${candidates.length} match another page's text — treated as a cold listing cache, none noindexed for it this bake`);
    // The stricter rule (one keeper per group) would demote a second member
    // indexable today; under D7 it keeps its index and is listed instead.
    for (const g of dupeBreaker ? [] : dupeGroups) {
      const today = g.filter((t) => wasIndexable(t));
      if (today.length < 2) continue;
      const best = today.reduce((a, b) => ((openRolesOf(landerByToken.get(b)) ?? 0) > (openRolesOf(landerByToken.get(a)) ?? 0) ? b : a), today[0]);
      for (const t of today.filter((x) => x !== best)) {
        nameGateDryRun.push({ path: `/jobs/company/${t}`, kind: "company", token: t, name: landerByToken.get(t)?.name ?? null, shown: null, reason: `same text as /jobs/company/${best} once names and numbers are out`, would: nameKeyOfToken(t) === nameKeyOfToken(best) ? `canonicalise to /jobs/company/${best}` : "be marked noindex (a different employer name: no canonical)" });
      }
    }
    let dupesKept = 0;
    for (const g of dupeGroups) if (!dupeBreaker && g.some((t) => dupeRole.get(t)?.role === "keep")) dupesKept++;
    const counts = { consolidated: 0, nameShared: 0, thin: 0, codeNamed: 0, duplicated: 0, nameRefused: 0, nameRepaired: 0, growthWaiting: 0, directoryFull: 0 };
    /** The employer pages this bake indexes: the only company pages any page links. */
    const indexable = new Set();
    /** Each chosen board's robots and canonical, decided once, here. */
    const verdicts = new Map();
    for (const c of LANDERS) {
      const isPrimary = c.primary === c.token;
      if (!isPrimary && c.sameEmployer !== false) counts.consolidated++;
      if (!isPrimary && c.sameEmployer === false) counts.nameShared++;
      const info = landerInfo.get(c.token);
      const answered = info.answered && !thinBreaker;
      const role = !dupeBreaker && dupes.has(c.token) ? dupeRole.get(c.token) : null;
      const duplicate = role?.role === "noindex";
      const canonicalTo = isPrimary && role?.role === "canonical" ? role.to : null;
      // THIN, JUDGED BEFORE THE POSTINGS (round 11): the listing alone, which
      // this bake's posting rows could only lengthen. A page indexable on the
      // live site today keeps its index on that (owner decision D7: none drops
      // out without sign-off) and goes on the dry run; a new page waits.
      const thinNow = isPrimary && !c.unreadable && answered && !info.ownContent && !duplicate;
      const keptThin = thinNow && wasIndexable(c.token);
      if (keptThin) nameGateDryRun.push({ path: `/jobs/company/${c.token}`, kind: "company", token: c.token, name: c.name, shown: null, reason: `fewer than ${LANDER_MIN_OPENINGS} openings of its own in its listing (judged before this bake's posting pages)`, would: "be marked noindex" });
      let robots = landerRobots({ isPrimary, unreadable: c.unreadable, answered: answered && !keptThin, ownContent: info.ownContent, duplicate });
      // The name gate: a NEW page with a name that cannot be anyone's is
      // refused its index; a page indexable today keeps it (D7) and is listed.
      const gate = NAME_GATE.get(c.token);
      if (gate?.repaired) counts.nameRepaired++;
      if (isPrimary && !c.unreadable && gate?.reason) {
        if (wasIndexable(c.token)) {
          nameGateDryRun.push({ path: `/jobs/company/${c.token}`, kind: "company", token: c.token, name: gate.name, shown: gate.shown, reason: gate.reason, would: "be marked noindex" });
        } else if (!robots && !canonicalTo) {
          robots = "noindex, follow";
          counts.nameRefused++;
        }
      }
      // A GROWTH PAGE NEW TO THE INDEX WAITS WHILE A BREAKER IS ON (get-found
      // round 13): the breakers keep a broken read from noindexing pages, so
      // under one the thin and duplicate rules said nothing about this page,
      // and the growth tier admits on evidence only.
      if (isPrimary && c.growth && !robots && !canonicalTo && (growthWaits(c) || (!wasIndexable(c.token) && (thinBreaker || dupeBreaker)))) {
        robots = "noindex, follow";
        counts.growthWaiting++;
      }
      if (isPrimary && c.unreadable) counts.codeNamed++;
      else if (thinNow && !keptThin) counts.thin++;
      else if (isPrimary && duplicate) counts.duplicated++;
      // What companyLanderPage writes: a board that shares a name with a
      // different employer is noindex whatever the rules above say.
      const nameSharedBoard = !isPrimary && c.sameEmployer === false;
      if (isPrimary && !robots && !canonicalTo) indexable.add(c.token);
      verdicts.set(c.token, { isPrimary, robots, canonicalTo, state: nameSharedBoard ? "noindex" : !isPrimary || canonicalTo ? "canonical" : robots ? "noindex" : "live" });
    }
    // THE DIRECTORY'S ROOM (get-found round 13; round 14 gave each letter a
    // page): /companies and its letter pages link every indexable company
    // page, each under its link ceiling. Past COMPANIES_DIRECTORY_MAX
    // a page new to the index waits (noindex this bake, the fewest open roles
    // first); a page indexable today is never the one that waits (D7).
    for (const t of companyDirectoryOverflow({ indexable, cap: COMPANIES_DIRECTORY_MAX, wasIndexable, openOf: (x) => openRolesOf(landerByToken.get(x)) ?? 0 })) {
      indexable.delete(t);
      verdicts.set(t, { ...verdicts.get(t), robots: "noindex, follow", state: "noindex" });
      counts.directoryFull++;
    }
    if (counts.growthWaiting || counts.directoryFull) console.log(`[prerender-seo] company growth: ${counts.growthWaiting} page(s) past the old ceiling wait (no young listing or intel read of their own this bake, or new while a breaker is on); ${counts.directoryFull} wait for room in the companies index (${COMPANIES_DIRECTORY_MAX} pages at most: /companies and its letter pages)`);
    return {
      intelOf, growthOf, primaries0, listedTokens, toRead, openingsReads, openingsUnread, carriedCompanyPaths, seedCompanySet, priorOpenings,
      countryName, fieldLabelOf, landerPath, COUNTED_ON, pooledOpen, vendorOfToken, collisionOf, pageOf, infoOf, landerInfo, candidates, skeletonOf, dupes, dupeGroups,
      thinBreaker, dupeBreaker, dupesKept, counts, indexable, verdicts,
    };
  })();
  // THE SAME ANSWER, FOR THE APP (SEO-010). React cannot know which boards
  // have a page: the bake runs after the bundle is hashed. It reads this file
  // (src/lib/seo/lander-manifest.ts) and links /jobs?company=<token> for any
  // board the file does not name, so a crawler that runs scripts is never
  // sent to an address that serves the homepage's copy.
  const landersManifest = Object.fromEntries([...LANDERS, ...POOLED_MEMBERS].map((c) => [c.token, landerFor(c.token)?.href ?? null]));
  writeFileSync(join(dist, "landers.json"), JSON.stringify(landersManifest));
  console.log(`[prerender-seo] /landers.json written: ${Object.values(landersManifest).filter(Boolean).length} of ${LANDERS.length} chosen boards and ${POOLED_MEMBERS.length} pooled member(s) name an indexed page (the verdict above)`);
  {
    const envText5 = (() => { try { return readFileSync(join(root, ".env"), "utf8"); } catch { return ""; } })();
    const grab5 = (k) => OFFLINE ? undefined : process.env[k] || (envText5.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1]?.trim().replace(/^["']|["']$/g, "");
    const supaUrl5 = grab5("VITE_SUPABASE_URL");
    const supaKey5 = grab5("VITE_SUPABASE_PUBLISHABLE_KEY");
    // The HTTP status rides back with the body: a refusal, an error and "no
    // such posting" are different answers (postingCheckState), and only the
    // last may retire a published page.
    // A 429 ANYWHERE IN THIS BAKE STOPS THE POSTING READS (get-found round
    // 18): an earlier block's or one of these. Round 17's mocked bake saw
    // ~680 posting reads after a 429; the board said no to this build
    // address, and no client is switched. A read not asked is an unanswered
    // read (postingCheckState "unchecked"), as one the call budget refuses:
    // it retires no page.
    const postingRefusedBefore = boardRefusal.by;
    let postingNotAsked = 0;
    let postingRefusalSaid = false;
    const boardCall = async (body) => {
      if (boardRefusal.by) { postingNotAsked++; return { status: 0, body: null, refused: "board" }; }
      if (!boardBudget.take()) return { status: 0, body: null, refused: "budget" };
      try {
        const r = await fetch(`${supaUrl5}/functions/v1/job-board`, {
          method: "POST",
          // This build server's day row, judged against the build cap (see above).
          headers: { apikey: supaKey5, Authorization: `Bearer ${supaKey5}`, "Content-Type": "application/json", "x-rb-budget": "build" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(20000),
        });
        noteBoardStatus(r.status, "the posting reads");
        // A refused read drops a posting page and its sitemap URL with no
        // error of its own, so the refusal is said out loud in the bake log,
        // once (the reads already in flight beside it answer the same).
        if (r.status === 429 && !postingRefusalSaid) {
          postingRefusalSaid = true;
          console.warn(`[prerender-seo] job-board refused a ${body.action ?? "list"} read with 429 (board budget) — posting pages from this bake will be short, and no later read in this bake is asked`);
        }
        let j = null;
        try { j = await r.json(); } catch { j = null; }
        return { status: r.status, body: j };
      } catch { return { status: 0, body: null }; }
    };
    const boardRead = async (body) => {
      const r = await boardCall(body);
      return r.status >= 200 && r.status < 300 ? r.body : null;
    };
    // RULE 2 — THE CARRY SET IS WHAT THE LIVE SITE PUBLISHED, RESOLVED BY ID.
    //
    // It was the COMMITTED sitemap, which a hosted publish never updates, cut
    // at 300 of 400 (measured 2026-10-08: 364 of 371 published posting URLs
    // served the homepage copy). Before that it was an intersection with the
    // newest window, which kept 2 of 397. Every carried id is asked about
    // directly, and what the board answers decides the page. The URLs
    // published before the ledger existed join it once, as "retired" pages
    // never re-read (seedPostingLedger, SEO-002). Decided BEFORE any board
    // read: the kept pages and the tombstones need none, so a bake that cannot
    // reach the board still writes them and still carries the ledger forward.
    let committedSitemap = "";
    try { committedSitemap = readFileSync(join(root, "public/sitemap.xml"), "utf8"); } catch { /* first build */ }
    const carrySitemapsNow = carrySitemaps({ ledgerSource, liveSitemap, committedSitemap });
    const seededPostings = seedPostingLedger({ ledger: ledgerIn, seedPaths: SEED_POSTING_PATHS, sitemaps: carrySitemapsNow, idFromPath: D.postingIdFromPath, today: TODAY });
    const carryBase = postingCarryBase({
      ledger: seededPostings.ledger,
      sitemaps: carrySitemapsNow,
      idFromPath: D.postingIdFromPath,
      today: TODAY,
      // A page just retired at the ceiling or as expiring stays retired for
      // its hold, unread (postingRetiredHeld, CRAWL18B-2).
      ceiling: POSTING_PAGE_CEILING,
      reserve: POSTING_FRESH_RESERVE,
    });
    const priorPostingOf = (path) => (seededPostings.ledger.postings && seededPostings.ledger.postings[path]) || {};
    const writeStub = (s0) => {
      if (!s0.path) return;
      // A duplicate canonicalises to its twin only while the twin is a live
      // page this bake wrote (SEO-039): a twin the ceiling, the reserve or
      // its own markup retired is not a page to point at, and the duplicate
      // is then an ordinary retired page.
      const s = s0.duplicateOf && !postingPaths.includes(s0.duplicateOf) ? { ...s0, duplicateOf: null } : s0;
      const e = postingStubEntry({
        stub: s, prior: priorPostingOf(s.path), today: TODAY, first: carryBase.recheck.get(s.path),
        employerName: D.employerName, tokenOf: (id) => D.postingPathParts(id)?.token ?? null,
      });
      write(postingStubPage({
        path: s.path, id: s.id, state: s.state, since: s.state === "gone" ? e.since : null,
        // As the posting's own page printed them (postingText, B07/F08).
        title: typeof e.title === "string" ? D.postingText(e.title) : e.title, company: typeof e.company === "string" ? D.postingText(e.company) : e.company, windowDays: D.BOARD_FRESH_WINDOW_DAYS, duplicateOf: s.duplicateOf ?? null,
        basis: postingStubPageBasis(s, e), ceiling: POSTING_PAGE_CEILING, esc,
        companyLink: e.token ? companyLinkHtml(e.token, e.company || "this employer") : "",
      }));
      postingLedger[s.path] = e;
    };
    /** The pages the ledger keeps without a board read: gone and seeded ones in their window, then tombstones. */
    let keptPostingPagesWritten = false;
    const writeKeptPostingPages = () => {
      if (keptPostingPagesWritten) return;
      keptPostingPagesWritten = true;
      for (const [path, e] of carryBase.stubs) {
        // The entry's basis rides with it (keptPostingStub): an employer-closed
        // page keeps saying the employer closed it.
        writeStub(keptPostingStub(path, e, D.postingIdFromPath));
      }
      for (const [path, e] of carryBase.tombstones) {
        writeTombstone(path, null);
        postingLedger[path] = { ...e, state: "tombstone", since: e.state === "tombstone" && typeof e.since === "string" ? e.since : TODAY };
      }
    };
    try {
      if (!supaUrl5 || !supaKey5) throw new Error("no board credentials — posting pages skipped");

      // Rule 1 — eligibility on the fields the list and the detail both carry
      // (postingRowEligible: F1, no staffing agency, a place, still live). The
      // description gate needs the detail action and is applied after the
      // fetch, because the list does not return one. The agency flag is latent
      // today: 0 of the 200 newest rows probed carried it.
      const eligibleRow = (j) => postingRowEligible(j, D);
      const describedEnough = (text) => D.postingDescribedEnough(text);

      // One detail read per item, at a concurrency measured against this board
      // rather than guessed. Each answer keeps its state: "found" with the row
      // and the description, "gone", or "unchecked". The detail action's own
      // row wins where it returns one, because it is the fresher read.
      const readDetails = async (ids) => {
        const out = [];
        for (let i = 0; i < ids.length; i += POSTING_FETCH_CONCURRENCY) {
          const slice = ids.slice(i, i + POSTING_FETCH_CONCURRENCY);
          out.push(...await Promise.all(slice.map(async (id) => {
            const r = await boardCall({ action: "detail", id });
            const state = postingCheckState(r.status, r.body);
            const b = r.body && typeof r.body === "object" ? r.body : {};
            const job = state === "found" ? b.job : null;
            const gone = b.agedOut || b.closed || null;
            return {
              id,
              state,
              job,
              description: typeof b.description === "string" ? b.description : "",
              title: job?.title ?? gone?.title ?? null,
              company: job?.company ?? gone?.company ?? null,
            };
          })));
        }
        return out;
      };

      // Rule 2's carry set (carryBase, above), re-checked by id.
      const carriedPaths = [...carryBase.recheck.keys()];
      const carriedChecks = await readDetails(carriedPaths.map((p) => D.postingIdFromPath(p)));
      const firstSeen = (path) => carryBase.recheck.get(path) ?? TODAY;

      // Rule 4 — one page per identity. The carried pages claim their
      // identities first, so a duplicate appearing in today's newest window
      // cannot evict a URL that is already published.
      //
      // TWO KEYS, ONE POSTING (OBS-1). The identity compares the printed
      // company, title and place; one UKG requisition under two of a client's
      // career sites carried two company names and went out as two indexable
      // pages with one title. The requisition key under one employer is the
      // second key: the same key under the same employer is one posting,
      // across the carried pages and the new ones alike.
      //
      // AND ONE JOB THE EXACT KEYS MISS (CONTENT-9): think-cell's one Berlin
      // opening under two Greenhouse boards, ABB's one Hangzhou opening under
      // two requisitions with a typo fixed in the title. A row read with its
      // description is also compared with every page claimed with one
      // (D.postingSameJob: same employer, same place, a title a typo apart,
      // descriptions 0.95 the same), and the page claimed first keeps it.
      const { takenBy, claimIdentity, sameJobAs, claimedJobs } = postingIdentityClaims(D);
      const detailed = [];
      const stubs = [];
      for (const c of carriedChecks) {
        const path = D.postingPagePath(c.id);
        if (c.state === "found" && eligibleRow(c.job) && describedEnough(c.description)) {
          const twin = takenBy(c.job, c.description);
          if (twin) {
            stubs.push({ ...c, path, state: "retired", duplicateOf: twin });
            continue;
          }
          claimIdentity(c.job, path, c.description);
          detailed.push({ job: c.job, description: c.description, first: firstSeen(path), carried: true });
        } else {
          stubs.push({ ...c, path, state: c.state === "found" ? "retired" : c.state });
        }
      }
      // RULE 8 — THE EMPLOYER'S OWN ANSWER (B01, B06). The board's detail
      // action reads our stored row, so a posting its employer took down kept
      // a live page and its JobPosting until our crawler noticed: on
      // 2026-11-08 this bake baked Sanford R-0278723, Fresenius R0270716 and
      // JCI WD30282057 live while each employer's Workday answered 403 S22.
      // Every row about to keep a live page is asked of its employer's own
      // system (scripts/employer-reads.mjs, GET only, bounded by one deadline
      // shared with the new postings below). A row the employer closed gets
      // the "no longer listed" page with basis "employer" (noindex, no
      // JobPosting, out of the sitemap); an unknown answer keeps the page as
      // it was. The same answer carries what the employer states (its end
      // date, time type, a fully remote posting, its original date and its
      // address), put into the row's own fields before the page is decided.
      const employerDeadline = Date.now() + EMPLOYER_READ_BUDGET_MS;
      // An unknown read keeps what the live ledger entry carried (STRUCTURED-M1),
      // and a page the daily check found closed retires unread (CRAWL-M2).
      const askEmployers = (list) => askEmployersAbout(list, {
        D, deadline: employerDeadline, results: employerResults, today: TODAY, closedAtEmployer: CLOSED_AT_EMPLOYER,
        carriedOf: (job) => priorPostingOf(D.postingPagePath(job.id)).stated ?? null,
        // STRUCTURED-B2: what the daily check read, as a person merged it.
        checkReads: CHECK_READS,
        nowMs: CHECK_READS_AT,
      });
      {
        const { keep, closed, ended } = await askEmployers(detailed);
        for (const d of closed) stubs.push(employerClosedStub(d.job, D));
        for (const d of ended) stubs.push(employerEndedStub(d.job, D));
        const fromList = closed.filter((d) => d.closedBy === "list").length;
        if (fromList || ended.length) console.log(`[prerender-seo] employer closures: ${fromList} live page(s) retired from scripts/seo-seed/closed-at-employer.txt (the daily check), ${ended.length} past the end date their employer stated`);
        detailed.length = 0;
        detailed.push(...keep);
      }
      // Rule 7 — the ceiling. Carried live pages past it give up their page,
      // the oldest employer date first, to the "retired" page that says why.
      {
        const split = postingCeilingSplit(detailed, { ceiling: POSTING_PAGE_CEILING, dateOf: (d) => d.job?.postedAt });
        const keep = [...split.keep];
        for (const d of split.retire) stubs.push({ id: d.job.id, path: D.postingPagePath(d.job.id), state: "retired", basis: "ceiling", job: d.job, title: d.job.title, company: d.job.company });
        detailed.length = 0;
        detailed.push(...keep);
      }
      // THE FRESH RESERVE, MADE REAL (SEO-017): carried pages whose markup
      // expires within POSTING_EXPIRY_NEAR_DAYS give way, the soonest first,
      // until the carried set leaves room for POSTING_FRESH_RESERVE new pages.
      // The ceiling is never broken.
      let retiredExpiring = 0;
      {
        const split = postingReserveSplit(detailed, {
          ceiling: POSTING_PAGE_CEILING, reserve: POSTING_FRESH_RESERVE, today: TODAY,
          validThroughOf: (d) => D.postingValidThrough(d.job),
        });
        for (const d of split.retire) stubs.push({ id: d.job.id, path: D.postingPagePath(d.job.id), state: "retired", basis: "expiring", job: d.job, title: d.job.title, company: d.job.company });
        retiredExpiring = split.retire.length;
        detailed.length = 0;
        detailed.push(...split.keep);
      }
      // THE PUBLISH RUNWAY (upgrade 3, postingRunwaySplit): a carried page
      // whose window closes before the next publish could replace it retires
      // now, to the honest page, rather than outlive its own 30-day sentence.
      let retiredRunway = 0;
      {
        const split = postingRunwaySplit(detailed, { today: TODAY, validThroughOf: (d) => D.postingValidThrough(d.job) });
        for (const d of split.retire) stubs.push({ id: d.job.id, path: D.postingPagePath(d.job.id), state: "retired", basis: "expiring", job: d.job, title: d.job.title, company: d.job.company });
        retiredRunway = split.retire.length;
        detailed.length = 0;
        detailed.push(...split.keep);
      }
      const carriedLive = detailed.length;

      // Rule 3 — the rest of the budget goes to the newest eligible postings.
      //
      // TWO CLAIMS THAT USED TO SIT HERE WERE FALSE, and the first of them is
      // why the carry set above had to be rebuilt.
      //   - "the board's newest sort orders on the stated column, never on our
      //     discovery stamp". It does order on posted_at, but Workday — which
      //     dominates the head of that sort — has no stated date in its list
      //     payload, so normalize.ts computes posted_at as fetchedAt minus the
      //     bucket's days. A "Posted Today" row's stamp IS the fetch instant:
      //     533 of the first 535 rows of this sort carry a sub-second, non-
      //     midnight postedAt within seconds of their own lastSeen. The head of
      //     this sort is therefore partly ordered by which boards were refreshed
      //     most recently, which is our ingestion, and is why the window turns
      //     over completely between bakes. That is accepted openly here rather
      //     than papered over: the carry set, not the sort, is what gives a
      //     published URL its stability.
      //   - "paged with the keyset cursor the board hands back". The board
      //     returns nextCursor: null for this sort by construction (the keyset
      //     path is gated on NOT being the newest sort), so the loop pages by
      //     offset. The id-dedupe below is what actually prevents a duplicate
      //     from an offset page shifting under us, and it is asserted rather
      //     than described.
      const freshBudget = postingFreshBudget({ carriedLive, cap: POSTING_PAGE_CAP, reserve: POSTING_FRESH_RESERVE, ceiling: POSTING_PAGE_CEILING });
      const pool = [];
      const seenIds = new Set();
      let offset = 0;
      let poolDuplicates = 0;
      // SEO-006 and B02: a NEW posting page is refused when its employer's
      // name cannot be anyone's (logo text, a careers subdomain, a web
      // address, a colour caption, a bare generic word) or when nobody ever
      // wrote it (the board's own code: "Atd", "Starfish", "Creatoriq"); a
      // carried one keeps its page this round (owner decision D7).
      const freshNameReason = (job) => postingFreshNameReason(job, D);
      // The rows the new pages can come from, counted as the walk reads them:
      // past its usual twenty pages the walk reads on only while they are too
      // few to fill the budget, and never into the reads their details need.
      let poolSelectable = 0;
      let poolPagesRead = 0;
      for (let p = 0; postingPoolWalksOn({ page: p, rows: pool.length, selectable: poolSelectable, freshBudget, budgetLeft: boardBudget.left, pages: POSTING_LIST_PAGES, maxPages: POSTING_LIST_PAGES_MAX, rowCap: POSTING_PAGE_CAP * 3 }); p++) {
        const j = await boardRead({ action: "list", sort: "newest", limit: POSTING_LIST_PAGE_ROWS, includeFacets: false, offset });
        if (!j || !Array.isArray(j.jobs) || j.jobs.length === 0) break;
        poolPagesRead++;
        for (const row of j.jobs) {
          if (!row || typeof row.id !== "string") continue;
          if (seenIds.has(row.id)) { poolDuplicates++; continue; }
          seenIds.add(row.id);
          pool.push(row);
          if (eligibleRow(row) && !freshNameReason(row)) poolSelectable++;
        }
        if (!j.hasMore || typeof j.nextOffset !== "number") break;
        offset = j.nextOffset;
      }
      if (poolDuplicates) console.warn(`[prerender-seo] posting pool: ${poolDuplicates} duplicate row(s) across offset pages — the board shifted under the walk; deduped by id`);

      let freshNameRefused = 0;
      let freshShortRunway = 0;
      const hasRunway = (j) => postingHasRunway(D.postingValidThrough(j), TODAY);
      let freshNameUnreviewed = 0;
      // B04 (LINK-07, F09): the budget goes first to employers with a company
      // page this bake writes, one per employer a round and up to three each
      // (their pool rows, then their page's cached openings), an employer with
      // no carried posting page first; then the rest of the pool, newest
      // first (freshPoolOrder, prerender-pages.mjs). So a company page can
      // link its own openings' pages, inside the same budget and ceiling.
      const carriedTokens = new Set(detailed.map((d) => d.job && d.job.token).filter(Boolean));
      const freshOrder = freshPoolOrder({
        pool,
        pageTokens: LANDERS.map((c) => c.token),
        hasPage: (t) => !!landerFor(t),
        carriedTokens,
        // This bake's listing reads (the verdict above made them), else the
        // previous ledger's rows, which this pool read before round 11 moved them.
        cached: (t) => { const e = landerOpeningsCache[t] ?? COMPANY_VERDICT.priorOpenings[t]; return e && Array.isArray(e.rows) ? e.rows : []; },
        perEmployer: 3,
      });
      const takenPath = (id) => carryBase.recheck.has(D.postingPagePath(id)) || carryBase.stubs.has(D.postingPagePath(id));
      // A pool row is judged before its detail read; a cached opening (an id
      // only) after it, by the same rules, on the row the board returns.
      const preJudge = (j) => {
        if (!eligibleRow(j)) return false;
        if (!hasRunway(j)) { freshShortRunway++; return false; }
        const nameWhy = freshNameReason(j);
        if (nameWhy === "unreviewed tenant name") { freshNameUnreviewed++; return false; }
        if (nameWhy) { freshNameRefused++; return false; }
        if (takenPath(j.id) || takenBy(j)) return false;
        claimIdentity(j, D.postingPagePath(j.id));
        return true;
      };
      let freshAt = 0;
      let freshFromCache = 0;
      let freshSameJob = 0;
      const freshFound = [];
      // Two passes at most: the second tops up from pool rows when the first
      // came back short (a cached opening the board no longer serves, or one
      // its rules refuse), within the same board-call budget.
      for (let pass = 0; pass < 2 && freshFound.length < freshBudget; pass++) {
        const want = freshBudget - freshFound.length;
        const picked = [];
        while (freshAt < freshOrder.length && picked.length < want) {
          const j = freshOrder[freshAt++];
          if (j.cached) {
            if (pass > 0 || takenPath(j.id)) continue;
            picked.push(j);
          } else if (preJudge(j)) picked.push(j);
        }
        if (!picked.length) break;
        const cachedIds = new Set(picked.filter((j) => j.cached).map((j) => j.id));
        for (const c of await readDetails(picked.map((j) => j.id))) {
          if (c.state !== "found" || !eligibleRow(c.job) || !describedEnough(c.description)) continue;
          if (!hasRunway(c.job)) { freshShortRunway++; continue; }
          if (cachedIds.has(c.id)) {
            const nameWhy = freshNameReason(c.job);
            if (nameWhy === "unreviewed tenant name") { freshNameUnreviewed++; continue; }
            if (nameWhy) { freshNameRefused++; continue; }
            if (takenBy(c.job)) continue;
            claimIdentity(c.job, D.postingPagePath(c.job.id));
            freshFromCache++;
          }
          // CONTENT-9: the same job as a page already claimed with its text.
          if (sameJobAs(c.job, c.description)) { freshSameJob++; continue; }
          claimedJobs.push({ job: c.job, description: c.description, path: D.postingPagePath(c.job.id) });
          freshFound.push({ job: c.job, description: c.description, first: TODAY, carried: false });
        }
      }
      let freshWritten = 0;
      // Rule 8 for the new postings: one the employer already closed was
      // never published, so it simply gets no page.
      let freshEmployerClosed = 0;
      {
        const { keep, closed, ended } = await askEmployers(freshFound);
        freshEmployerClosed = closed.length + ended.length;
        detailed.push(...keep);
        freshWritten = keep.length;
      }
      const eligible = pool.filter(eligibleRow);

      // SEO-006: the repaired employer name is the one every part of a
      // posting page prints, its markup's hiringOrganization included; a
      // carried page whose name the gate would refuse keeps its page this
      // round (D7) and goes on the dry-run list.
      // A CARRIED PAGE WHOSE NAME THE GATE REFUSES keeps its page and its
      // index (D7), but not the name: its JobPosting is withheld (as a
      // country mismatch's is) and the page says "the employer" in its head
      // and its own sentences ("Axia Logo Horizontal" was a hiringOrganization
      // and a meta description, the round's review, 2026-10-24).
      // Each row is decided once, by bakePostingPage, from the row the board
      // returned: the name, the page and the markup.
      for (const d of detailed) {
        d.page = bakePostingPage(d.job, d.description, { D, SITE, carried: d.carried });
        d.page = withEmployerCountry(d.page, d.stated, { D, carried: d.carried });
        d.page = withUnreadWithheld(d.page, d.unread);
        const { named } = d.page;
        if (named.reason) {
          nameGateDryRun.push({ path: D.postingPagePath(d.job.id), kind: "posting", token: d.job.token ?? null, name: named.name, shown: named.shown, reason: named.reason, would: "be marked noindex (its job markup is already withheld and its head names no employer)" });
        }
        d.job = d.page.rawJob;
      }

      // GOOGLE FOR JOBS READINESS (get-found round 3): every live page's
      // would-be markup read back against the guard. Writes nothing to a page.
      g4jReadiness = postingMarkupReadiness(detailed, { D, SITE });
      if (D.JOB_POSTING_MARKUP !== false) for (const p of g4jReadiness.problems) markupFound.push(p);

      // The visible pay line stays (the employer's own words); the markup
      // carries none (SEO-016), so the log counts the visible line.
      let withPay = 0;
      let countryMismatch = 0;
      // NO TWO POSTING PAGES SHARE A TITLE (the CI parity test found two live
      // postings under one title after the 2026-10-18 publish): each written
      // title is remembered, and a later page that would repeat one carries
      // its requisition key instead (postingPageTitleAvoiding).
      const postingTitlesTaken = new Set();
      // get-found round 4: no two posting pages share a description either.
      const postingDescriptionsTaken = new Set();
      let titlesDisambiguated = 0;
      let nameWithheld = 0;
      let unreadWithheld = 0;
      // CONTENT-N2: every page this loop writes as live, so a posting page can
      // link the others of its employer and its field.
      const liveBaked = detailed.filter((d) => d.page.live).map((d) => ({
        path: d.page.path,
        title: D.postingTitleText(d.page.job.title),
        company: d.page.nameRefused ? null : d.page.nm,
        token: d.page.job.token ?? null,
        category: typeof d.page.job.category === "string" ? d.page.job.category : null,
        postedAt: typeof d.page.job.postedAt === "string" ? d.page.job.postedAt : null,
      }));
      for (const { description, first, carried, page, stated, read } of detailed) {
        // What bakePostingPage decided for this row (above): the page's path,
        // the row its page prints (a refused name blanked), its markup, and
        // whether it keeps a live page.
        const { path, rawJob, job, ld, nameRefused, nameOnly, mismatchOnly, live, nm } = page;
        if (nameOnly) nameWithheld++;
        if (mismatchOnly) countryMismatch++;
        if (!live) {
          stubs.push({ id: job.id, path, state: "retired", title: job.title, company: job.company });
          continue;
        }
        if (mismatchOnly) nameGateDryRun.push({ path, kind: "posting", token: job.token ?? null, name: D.postingEmployer(rawJob), shown: job.location ?? null, reason: page.statedCountry ? `the employer's own page states ${page.statedCountry}, the row ${job.country}` : `the location ends in another country's name than the row's (${job.country})`, would: "be marked noindex (its job markup is already withheld)" });
        if (job.salary) withPay++;
        const paras = D.jdParagraphs(description);
        // The heading prints the title as the markup's casing does (F12,
        // STRUCTURED-5): a title typed in capitals in title case.
        const title = D.postingTitleText(job.title);
        const place = job.location ? D.postingText(job.location) : "";
        const lander = landerFor(job.token);
        // THE LOOP, POSTING -> COMPANY -> FIELD -> CITY (get-found round 7): the
        // employer's page, the field's page and, when the posting's stated place
        // is one of the pairs' metros AND that pair cleared the bar this bake,
        // its "<field> jobs in <city>" page. No pair below the bar is linked.
        const cityPair = typeof job.category === "string" ? D.fieldCityPairForPosting(job.category, job.location) : null;
        const cityLinked = cityPair && fieldCityIndexedPaths.has(cityPair.path) ? cityPair : null;
        const fieldLabel = typeof job.category === "string" ? CATEGORY_LANDERS.find(([s]) => s === job.category)?.[1] ?? null : null;
        // ONE TRAIL, ON THE PAGE AND IN ITS MARKUP (get-found round 7): Job
        // board / the field's page (every field page is indexed) / the
        // posting, the trail the React page prints over this one and the one
        // the field and field x city pages print. Not the employer: whether its
        // page stays indexable is decided after the postings are written, and
        // whether its name may be printed differs between the two runtimes.
        // The employer is linked from the body (companyLinkHtml).
        const trail = [
          { name: enT("jobsPage.cityLanderCrumbBoard", "Job board", {}), href: "/jobs", path: "/jobs" },
          ...(fieldLabel ? [{ name: enT("jobsPage.cityLanderCrumbField", "{{category}} jobs", { category: fieldLabel }), href: `/jobs/field/${job.category}`, path: `/jobs/field/${job.category}` }] : []),
          { name: title, path },
        ];
        // The page says Remote where the row is remote and names no place
        // below its country (SEO-003): a remote label that names a place is
        // that place. The markup says TELECOMMUTE only on the hiring system's
        // own remote field; a label alone is marked up as its country.
        const remoteShown = D.postingRemoteBasis(job) !== null;
        // THE LANGUAGE THE EMPLOYER WROTE IN (SEO-034): every posting page was
        // lang="en". Read from the description; null keeps the site's own.
        const lang = D.postingLanguage(description);
        // THE MARKUP GUARD (SEO-003, SEO-016): what postingJsonLd returned is
        // read back against the rules it is meant to keep.
        if (ld) {
          const locality = ld.jobLocation?.address?.addressLocality;
          const wrong = [];
          // TELECOMMUTE stands only on the hiring system's own remote field,
          // and a locality is refused by the producer's own rules read back
          // (a dash at an end, a country's name inside it, a site code...).
          if (ld.jobLocationType === "TELECOMMUTE" && job.workModeSource !== "vendor") wrong.push("TELECOMMUTE with no vendor flag");
          const why = typeof locality === "string" ? D.localityProblem(locality, ld.jobLocation?.address) : null;
          if (why) wrong.push(`a junk addressLocality "${locality}" (${why})`);
          if ("baseSalary" in ld) wrong.push("baseSalary");
          if (wrong.length) markupFound.push({ path, wrong });
        }
        // THE JOB TYPE THE MARKUP STATES IS PRINTED (STRUCTURED-B18), read
        // from the markup itself so the two never disagree.
        const typeLine = D.postingEmploymentTypeLine(ld);
        // OUR OWN SENTENCES SAY THEY ARE ENGLISH ON A PAGE IN THE EMPLOYER'S
        // LANGUAGE (full debug D2, WCAG 3.1.2): the page is lang="es" for a
        // Spanish description, and the board's English lines inside it were
        // read out by a screen reader in Spanish. The employer's own text (the
        // title, the place, the description) keeps the page's language.
        const enAttr = lang && lang !== "en" ? ' lang="en"' : "";
        // THE DAY IS THE CLAMPED ONE, AND A DATE THE SYSTEM MOVES IS HEDGED
        // (full debug D2): postingPostedSentence, the pane's words.
        const postedSentence = D.postingPostedSentence(job, new Date(`${TODAY}T12:00:00Z`));
        if (page.unread) unreadWithheld++;
        const ownSentence = `${postingSourceSentence(possessive(nm))} A dated posting is served for at most ${D.BOARD_FRESH_WINDOW_DAYS} days from the date the employer states, and ${postingCheckedClause(possessive(nm), read, TODAY)}; the board itself ${RECHECK_CLAUSE}.`;
        write({
          path,
          ...(lang && lang !== "en" ? { lang } : {}),
          ...(stated ? { employerStated: stated } : {}),
          lastmodFloor: String(job.postedAt).slice(0, 10),
          // The page's own sentences, for the banned-phrase check; never the employer's text.
          ownText: `${D.postingPageDescription(job)} ${ownSentence} the application happens on ${possessive(nm)} own hiring system; this board only links to it.`,
          title: (() => {
            const t = D.postingPageTitleAvoiding(job, postingTitlesTaken);
            if (t !== D.postingPageTitle(job)) titlesDisambiguated++;
            postingTitlesTaken.add(t);
            return t;
          })(),
          description: (() => {
            const d = D.postingPageDescriptionAvoiding(job, postingDescriptionsTaken);
            postingDescriptionsTaken.add(d);
            return d;
          })(),
          ...(cityLinked && fieldLabel ? { headData: D.postingFieldCityScript(path, cityLinked.path) } : {}),
          content: `
            ${enAttr ? `<div${enAttr}>${breadcrumbNav(trail)}</div>` : breadcrumbNav(trail)}
            <h1>${esc(title)}</h1>
            <p>${esc(nameRefused ? "The employer" : nm)}${place ? ` — ${esc(place)}` : ""}${remoteShown ? " — Remote" : ""}</p>
            ${typeLine ? `<p${enAttr}>${esc(typeLine)}</p>` : ""}
            <p${enAttr}>${postedSentence ? `${esc(postedSentence)} ` : ""}${job.salary
              ? `Pay, in the employer's own words and neither converted nor estimated: ${enAttr ? `<span lang="${lang}">${esc(String(job.salary))}</span>` : esc(String(job.salary))}.`
              : "We found no pay figure on this posting. That is our reading, not a statement by the employer — the description may still name one."}</p>
            ${job.applyUrl ? `<p${enAttr}><a href="${esc(String(job.applyUrl))}" rel="noopener noreferrer nofollow">Apply on ${esc(possessive(nm))} own site</a> — the application happens on ${esc(possessive(nm))} own hiring system; this board only links to it.</p>` : ""}
            <h2${enAttr}>The employer's own description</h2>
            ${paras.map((p) => `<p>${esc(p)}</p>`).join("\n            ")}
            <p${enAttr}>${companyLinkHtml(job.token, nm)} · ${(() => {
              // CONTENT-N2: the posting's field lander, where the board has one.
              const f = typeof job.category === "string" ? CATEGORY_LANDERS.find(([s]) => s === job.category) : null;
              return f ? `<a href="/jobs/field/${f[0]}">More ${esc(f[1])} jobs</a> · ` : "";
            })()}${cityLinked && fieldLabel ? `<a href="${cityLinked.path}">${esc(enT("jobsPage.cityLanderH1", "{{category}} jobs in {{place}}", { category: fieldLabel, place: D.fieldCityPlace(cityLinked.metro) }))}</a> · ` : ""}<a href="/jobs">Search the live board</a> · <a href="/resume-checker">Check your resume against this posting free</a></p>
            ${(() => {
              const more = relatedPostingLinks({ path, token: job.token ?? null, category: typeof job.category === "string" ? job.category : null }, liveBaked);
              return more.length ? `<h2${enAttr}>Other openings with a page of their own</h2>
            <ul>${more.map((p) => `<li><a href="${p.path}">${esc(p.title)}</a>${p.company ? ` — ${esc(p.company)}` : ""}</li>`).join("")}</ul>` : "";
            })()}
            <p${enAttr}>${esc(ownSentence)}</p>
          `,
          jsonLd: [...(ld ? [ld] : []), breadcrumbLd(trail)],
        });
        postingPaths.push(path);
        // The homepage strip's candidates (B04, F07): a live page this bake
        // wrote whose employer's name the page prints.
        if (!nameRefused) homeStripCandidates.push({ id: job.id, path, title, place, company: nm, token: job.token ?? null, source: job.source ?? null, postedAt: typeof job.postedAt === "string" ? job.postedAt : null, agency: job.agency === true, missingSince: job.missingSince ?? null });
        if (job.token) {
          if (!postingsByToken.has(job.token)) postingsByToken.set(job.token, []);
          // The field and the date ride along for the field pages (SEO-018).
          postingsByToken.get(job.token).push({ id: job.id, path, title, place, category: typeof job.category === "string" ? job.category : null, postedAt: typeof job.postedAt === "string" ? job.postedAt : null, company: nm, country: listedCountry(job.country) });
        }
        // `carried` says which side of rule 3 the page came from: re-checked
        // from what the live site published, or new under postingFreshBudget.
        // The built-output guard judges the ceiling from it (the bound on the
        // live set is max(ceiling, carried), never POSTING_PAGE_CAP).
        // `markupWithheld` names why a page carries no JobPosting: "name"
        // (the name gate refuses the employer's name) or "country" (the
        // location ends in another country's name), for a page D7 keeps
        // indexable, and "switch" for every page while the owner's STOP switch
        // is off (B01). The built-output guard accepts a page with no job
        // markup only when its entry says so, and, for D7's two, the page was
        // carried.
        // `applyUrl` rides along for the daily closure check, which reads each
        // live posting at its employer from the ledger alone (B01).
        const withheld = postingMarkupWithheld(page);
        postingLedger[path] = { state: "live", since: TODAY, first, carried, title, company: nm, token: job.token ?? null, ...(job.applyUrl ? { applyUrl: String(job.applyUrl) } : {}), ...(withheld ? { markupWithheld: withheld } : {}) };
        // A page retired at the ceiling keeps its mark for a week (B08).
        postingLedger[path] = withRetiredMark(postingLedger[path], priorPostingOf(path));
        // What the employer stated rides to the next bake (STRUCTURED-M1).
        postingLedger[path] = withStatedEntry(postingLedger[path], stated);
      }

      // The URLs this site published that get no live page: each keeps a
      // noindex page saying why (postingStubPage), and the ledger remembers
      // it, so the next bake neither re-checks a gone posting nor forgets it
      // (writeStub and writeKeptPostingPages, above the board reads).
      for (const s of stubs) writeStub(s);
      writeKeptPostingPages();
      const stubCount = (st) => Object.values(postingLedger).filter((e) => e.state === st).length;

      // SITEMAP-ONLY ORPHANS ARE A KNOWN DEFECT HERE — 387 company pages sat in
      // the sitemap linked from nothing. Every posting page this bake wrote is
      // linked from /jobs, with the rule and the number beside the links so the
      // next person can see why their posting is not among them.
      if (postingPaths.length) {
        const links = detailed
          .filter((d) => postingPaths.includes(D.postingPagePath(d.job.id)))
          // Each line as the posting's own page prints it (postingText): a feed's
          // "&amp;" is one ampersand, never escaped twice (B07, F08).
          .map((d) => postingIndexLine(d.page, d.job, { D, esc }))
          .join("\n              ");
        postingIndexSection = `
          <section>
            <h2>Openings with a page of their own</h2>
            <p>${postingPaths.length} of them, and the board serves far more than that — this is a deliberate bound, not the whole board. A posting gets its own page when the employer stated everything such a page must carry (the job, the employer, the date, a place with its country, and a real description), when their own feed still served it at the last re-read, and when it is inside the ${D.BOARD_FRESH_WINDOW_DAYS}-day window. Pages already published keep their URL while the posting lives, and once it is no longer listed the URL keeps a short page saying so, marked not to be indexed, rather than disappearing; the remaining budget goes first to openings from employers with a page of their own here, a few each and one employer at a time, so those pages can link them, and then to the most recently posted, whose pages stay valid longest. Duplicates of one requisition across an employer's several career sites get one page between them. Every other opening is browsable here on the board and nowhere in the sitemap, because a URL we cannot serve as its own page is a URL we do not advertise.</p>
            <ul>
              ${links}
            </ul>
          </section>`;
      }
      console.log(`[prerender-seo] posting pages: carried ${carriedPaths.length} / live ${postingPaths.length} of a ceiling of ${POSTING_PAGE_CEILING} (${carriedLive} carried, ${freshWritten} new (${freshFromCache} read from company pages' cached openings) from a pool of ${pool.length} over ${poolPagesRead} list page${poolPagesRead === 1 ? "" : "s"}, ${eligible.length} eligible, ${freshNameRefused} new refused for an employer name that cannot be printed, ${freshNameUnreviewed} new refused for a name no one wrote (the board's own code)) / gone ${stubCount("gone")} / retired ${stubCount("retired")} / seeded ${stubCount("seeded")} (published before the ledger, never re-read; ${seededPostings.added} added this bake) / unchecked ${stubCount("unchecked")} / tombstones ${stubCount("tombstone")}; ${withPay} show employer-stated pay on the page (none in the markup); ${titlesDisambiguated} title${titlesDisambiguated === 1 ? "" : "s"} took its town, its stated date or a short reference to stay unique; fresh budget ${freshBudget} (carried live ${carriedLive}, ceiling ${POSTING_PAGE_CEILING}; ${retiredExpiring} expiring within ${POSTING_EXPIRY_NEAR_DAYS} days gave way to the reserve; ${retiredRunway} carried and ${freshShortRunway} new with under ${POSTING_MIN_DAYS_LEFT} days of window left not written live); ${countryMismatch} with a location ending in another country (job markup withheld; a carried one keeps its page under D7 and is on the dry run); ${nameWithheld} carried with an employer name the gate refuses (job markup withheld, "the employer" printed, on the dry run); ${unreadWithheld} Workday page${unreadWithheld === 1 ? "" : "s"} neither this bake nor a daily check from the last ${OPEN_READ_FRESH_HOURS} h read as open (${CHECK_READS.size} check read${CHECK_READS.size === 1 ? "" : "s"} in scripts/seo-seed/employer-stated.txt; job markup withheld, the page kept; the rule ${CHECK_READS_FRESH ? "on" : `OFF, the file's newest line ${CHECK_READS.size ? `older than ${OPEN_READ_FRESH_HOURS} h` : "missing"}`}); carry base: live sitemap ${liveSitemap ? "read" : "UNREAD"}, ledger ${ledgerSource}; job markup ${D.JOB_POSTING_MARKUP === false ? "OFF by the owner's STOP switch (src/config/seo-switches.ts): every live page kept, none marked up" : "on"}`);
      // CONTENT-9: new postings left out as the same job as a page claimed before them.
      console.log(`[prerender-seo] posting pages: ${freshSameJob} new posting${freshSameJob === 1 ? "" : "s"} left out as the same job as a page already claimed (same employer and place, a title a typo apart, descriptions 0.95 the same); a carried duplicate is a retired stub naming its twin`);
      // A carried page the board did not answer for is the symptom to look at
      // first: it is an "unchecked" noindex page until a later bake reaches it.
      // THE EMPLOYER READS, IN ONE LINE (B01): a large unknown share means the
      // build network could not reach the vendors, and the daily check is the
      // backstop; it is recorded in the ledger as well.
      {
        const summary = summarizeEmployerReads(employerResults);
        console.log(`[prerender-seo] ${employerReadLine(summary)}; ${freshEmployerClosed} of them new postings the employer had already closed (no page)`);
        if (summary.checked && summary.unknown / summary.checked > 0.2) console.warn(`[prerender-seo] employer reads: ${summary.unknown} of ${summary.checked} answers unknown (over 20%) — pages kept as they were; the daily closure check is the backstop`);
        // THE FAIL TIER, PER VENDOR (STRUCTURED-1): a vendor with 20 or more
        // pages, over half of them unknown, is named with why (budget,
        // challenge, timeout...). The publish goes on; the line is for the
        // person reading the build log and for section 98-r2 G1b.
        for (const line of employerReadAlarms(summary)) console.error(`[prerender-seo] ${line}`);
      }
      if (postingNotAsked || postingRefusedBefore) console.warn(`[prerender-seo] posting pages: the board refused ${postingRefusedBefore ?? boardRefusal.by} with 429${postingRefusedBefore ? " earlier in this bake" : ""}, so ${postingNotAsked} posting read(s) were not asked`);
      if (stubCount("unchecked")) {
        console.warn(`[prerender-seo] posting pages: ${stubCount("unchecked")} published posting URL(s) could not be re-checked (board refusal, error or the call budget) — each carries a noindex "could not re-check" page until a bake reaches it`);
      }
    } catch (e) {
      // A bake that cannot reach the board writes NO posting pages and puts no
      // posting URL in the sitemap. Losing pages for a build is recoverable;
      // advertising URLs that serve the homepage is the defect this exists to
      // end, so there is no fallback rung here on purpose.
      //
      // BUT NOTHING THE LEDGER KNOWS IS FORGOTTEN. The pages it keeps without a
      // board read (gone and seeded ones in their window, and the tombstones)
      // are written all the same, and every posting it was carrying is carried
      // forward unchanged, so the next bake that reaches the board re-checks
      // them instead of finding an empty ledger.
      console.warn(`[prerender-seo] posting pages SKIPPED (${e?.message || e}) — no posting URL enters the sitemap on this bake`);
      try {
        writeKeptPostingPages();
        for (const path of carryBase.recheck.keys()) if (!postingLedger[path]) postingLedger[path] = { ...priorPostingOf(path) };
        console.log(`[prerender-seo] posting ledger carried forward: ${carryBase.recheck.size} to re-check next bake, ${carryBase.stubs.size} kept pages (${carryBase.held} retired at the ceiling or as expiring and held, unread, the previous publish's live set ${carryBase.liveCount}), ${carryBase.tombstones.size} tombstones (${seededPostings.added} seeded this bake)`);
      } catch (e2) { console.warn(`[prerender-seo] posting ledger carry-forward failed: ${e2?.message || e2}`); }
    }
  }

  // THE HOMEPAGE, NOW THAT THE POSTING PAGES EXIST (B04, F07): its strip is
  // the homepage's own rule (selectHomeRows: employer-dated, not a source
  // that re-dates, not gone, not an agency, one per employer, inside the
  // window) over the pages this bake wrote, newest first. No row, no heading.
  {
    const nowForStrip = new Date();
    const newestFirst = [...homeStripCandidates].sort((a, b) => String(b.postedAt ?? "").localeCompare(String(a.postedAt ?? "")));
    const strip = D.homeStripRows(newestFirst, { max: 8, now: nowForStrip });
    console.log(`[prerender-seo] "/" strip: ${strip.length} posting page(s) of ${homeStripCandidates.length} written${strip.length ? "" : " — no row qualifies, so the crawler copy prints no heading"}`);
    writeHomePage(strip);
  }

  // ONE CALL, read by the four write() blocks below. Built here rather than
  // inline so a page cannot silently render a different payload from the one
  // the guard exercises; after the employer-page set, so its tables link an
  // employer page only where this bake writes one.
  // GEO-5 (SEO audit 2026-11-18): the Ghost Job Index's open total (the stats
  // cache) and the board total the other pages print (the facets) are two
  // readings of one board; read within 30 minutes of each other, more than 1%
  // apart is said at the WARN tier, with both stamps.
  {
    const g = statsCache && typeof statsCache === "object" ? statsCache.ghost_stats : null;
    const facetsAt = boardFacets && typeof boardFacets === "object" ? (boardFacets.computedAt ?? boardFacets.computed_at ?? boardFacets.asOf ?? FACETS_READ_AT) : null;
    const warn = boardTotalsWarning({ ghostTotal: g?.total_open, ghostAt: g?.computed_at, boardTotal: BOARD_TOTAL, boardAt: facetsAt });
    if (warn) console.warn(`[prerender-seo] WARN ${warn}`);
  }
  const CODE_NAMED_ROWS = [];
  const DATA_FIGURES = dataPageFigures({
    stats: statsCache, transparency: transparencyCache, freshness: freshnessRow, audit: auditRow,
    // The live cron schedules the cadence words follow (NB-32), and the
    // build's clock the re-check's age is measured against (SEO-F07).
    cron: cronRows, now: Date.now(),
    // The board's posting window, from the constant the React pages read (indexes round 2).
    fenceDays: D.FRESH_FENCE_DAYS,
    // The board's open count, for the pay page's population sentence (S13-088).
    openTotal: BOARD_TOTAL,
    companyHref: (token, query) => {
      const href = companyHrefFor(token);
      return query ? `${href}${href.includes("?") ? "&" : "?"}${query}` : href;
    },
    companyName: (token, stored) => D.employerName(token, stored),
    codeNamed: (token, printed) => D.isUnreviewedTenantName(token, printed),
    codeNamedSeen: CODE_NAMED_ROWS,
    // Public copy never names the federal jobs site (indexes round 2): the
    // vendor's own spelling, the federal feed by description, as the browser's
    // /pay-transparency table prints it.
    systemName: (source) => D.publicSourceLabel(source) ?? String(source ?? ""),
    fieldLabel: (slug) => (slug === "other" ? "Roles we could not sort into a field" : CATEGORY_LANDERS.find(([s]) => s === slug)?.[1] ?? String(slug).replace(/_/g, " ")),
    fieldHref: (slug) => (CATEGORY_LANDERS.some(([s]) => s === slug) ? `/jobs/field/${slug}` : null),
    // The field table's two weeks, by the browser page's own rule (DS-1.29).
    fieldWeeks: (cats, locale) => D.fieldWeeks(cats, locale),
    // /hiring-trends in the served language's words and numbers (indexes
    // round 4): the same hiringTrends.* keys the React page prints.
    trendsCopy: D.EN_LOCALE.hiringTrends,
    trendsLocale: "en-US",
    // /ghost-job-index and /entry-level-index in the served language's words
    // and numbers (indexes round 5): the keys the React pages print, with the
    // sources line, the systems summary and the re-check hours they read.
    indexCopy: D.EN_LOCALE,
    indexLocale: "en-US",
    sourceList: D.SERVING_SOURCE_LIST,
    sourceSummary: D.servingSourceSummary(),
    recheckHours: D.VERIFY_ON_VIEW_AFTER_HOURS,
  });
  for (const [k, v] of Object.entries(DATA_FIGURES)) {
    if (!v.read) console.warn(`[prerender-seo] /${k} data page: figures UNREAD — it ships its prose and says so`);
  }
  if (CODE_NAMED_ROWS.length) console.warn(`[prerender-seo] WARN ${CODE_NAMED_ROWS.length} leaderboard row(s) left out of their ranking, named by their board's system code until the names stream names them: ${CODE_NAMED_ROWS.join("; ")}`);
  // THE RE-CHECK'S CADENCE, IN THE SENTENCES OUTSIDE THE BUILDER (SEO audit
  // 2026-11-18, CONTENT-7): the builder's 36-hour rule (SEO-F07) said "daily"
  // only for a run younger than 36 hours, while the Ghost Job Index's intro and
  // Dataset markup and /data-api's two sentences said it of every build. Each
  // now says "daily" only beside a run younger than 36 hours; past that it
  // says the re-check is scheduled daily and names the latest run's date, and
  // with no audit read it says only that it is scheduled.
  const RECHECK_AT = auditRow && typeof auditRow.at === "string" && Number.isFinite(new Date(auditRow.at).getTime()) ? new Date(auditRow.at) : null;
  const RECHECK_FRESH = !!RECHECK_AT && (Date.now() - RECHECK_AT.getTime()) / 3_600_000 <= 36;
  const RECHECK_SCHEDULE = RECHECK_AT ? `scheduled daily (the latest run on record is from ${RECHECK_AT.toISOString().slice(0, 10)})` : "scheduled daily";
  /**
   * S2: each data page is a Dataset (it was a generic WebPage with no date),
   * dated by its own payload's stamp: no stamp, no dateModified.
   *
   * SEO-028: and citable. The four Datasets had a date and nothing else: no
   * @id, no coverage, no variables, a creator object that pointed at nothing.
   * temporalCoverage is the window the figures are drawn over, ending at the
   * payload's own stamp; variableMeasured names what is counted. No
   * distribution: the only machine-readable copy is /v1/stats, which answers
   * 401 without a key, and a Dataset that says it is free must not point at a
   * paywall. The license rides only once the owner sets DATA_LICENSE.
   */
  const datasetLd = ({ name, description, path, modified, windowDays = null, variables = [] }) => ({
    "@context": "https://schema.org",
    "@type": "Dataset",
    "@id": `${SITE}${path}#dataset`,
    name,
    description,
    url: `${SITE}${path}`,
    isAccessibleForFree: true,
    creator: { "@id": ORG_ID(SITE) },
    ...(DATA_LICENSE ? { license: DATA_LICENSE } : {}),
    ...(modified ? { dateModified: modified } : {}),
    ...(modified && windowDays ? {
      temporalCoverage: `${new Date(Date.parse(modified) - windowDays * 86_400_000).toISOString().slice(0, 10)}/${String(modified).slice(0, 10)}`,
    } : {}),
    ...(variables.length ? { variableMeasured: variables } : {}),
    isPartOf: websiteRef(SITE),
  });
  /**
   * The visible citation line every data page carries (SEO-028), with the day
   * its figures were measured and, once the owner set DATA_LICENSE, the
   * licence its figures carry (GEO-6: it was in the Dataset markup only).
   */
  const howToCite = (name, path, modified) =>
    `<p class="text-xs text-muted-foreground"><strong>How to cite:</strong> Resume Booster, “${esc(name)}”, ${SITE}${path}${modified ? `, figures measured ${esc(String(modified).slice(0, 10))}` : ""}.${citeLicenceHtml(DATA_LICENSE)}</p>`;

  // ---- Job-board category landers: the queries people actually type are
  // "healthcare jobs", not "job board". 17 crawlable pages, counts baked
  // from the live corpus at build time (omitted gracefully offline), copy
  // limited to what the board verifiably does.
  {
    const catCounts = boardFacets?.categoriesFacet ?? {};
    // The SERVABLE count — see the BOARD_TOTAL note above; `total` is tracked.
    const boardTotal = BOARD_TOTAL;
    // One derivation, shared with the homepage and llms.txt — see
    // BOARD_OPEN_BOARDS. Never companiesCount: that is the unfiltered token
    // grouping, and every sentence here puts this number beside a
    // serving-filtered opening count.
    const boardCompanies = BOARD_OPEN_BOARDS;
    const fmt = (n) => n.toLocaleString("en-US");
    // THE 17 FIELD PAGES, DEEPENED (SEO-018, growth plan E-3). Each was one
    // template paragraph linking 7 of the 17 fields (6 siblings and itself)
    // and naming no employer, no posting and no figure of its own. They are
    // written AFTER the employer pages now, because what makes one field's
    // page its own comes from them: the employers with a page of their own
    // who carry the most of the field's roles (get_company_intel's field
    // counts), and the newest posting pages in the field. Each also prints the
    // field's early-career share (the stats cache, over the postings the board
    // serves) and its pay-stated share (the transparency cache, over the
    // postings the board carries), each with its own date basis, and links all
    // 16 other fields. No remote share and no top places: no cached reading
    // gives either per field, and a figure nobody measured is not printed.
    // Noindex and canonical calls stay with the growth plan.
    /** Field slug -> the employers with an indexable page that carry the field's roles: { token, name, n, href }. */
    const fieldEmployers = new Map();
    /** How many of those a field page lists (get-found round 13; was 10). */
    const FIELD_PAGE_EMPLOYERS = 25;
    const writeFieldPages = () => {
      const entryByCat = statsCache?.entry_stats?.by_category && typeof statsCache.entry_stats.by_category === "object" ? statsCache.entry_stats.by_category : {};
      const entryAt = typeof statsCache?.computed_at === "string" ? String(statsCache.computed_at).slice(0, 10) : null;
      const payCats = Array.isArray(transparencyCache?.pay?.categories) ? transparencyCache.pay.categories : [];
      const payAt = typeof transparencyCache?.computed_at === "string" ? String(transparencyCache.computed_at).slice(0, 10) : null;
      const fieldPostings = new Map();
      for (const list of postingsByToken.values()) {
        for (const p of list) {
          if (!p.category) continue;
          if (!fieldPostings.has(p.category)) fieldPostings.set(p.category, []);
          fieldPostings.get(p.category).push(p);
        }
      }
      // Every field page's "Jobs by city" list (get-found round 18): the
      // indexed city pages only (cityIndexedPaths, decided above the shell),
      // so every one is two steps from the homepage by way of the footer's
      // field row. At most the 58 metros: under the page's link ceiling.
      const fieldPageCities = D.CITY_PAGES.filter((c) => cityIndexedPaths.has(c.path));
      for (const [slug, label] of CATEGORY_LANDERS) {
        const n = typeof catCounts[slug] === "number" ? catCounts[slug] : null;
        const countPhrase = n ? `${fmt(n)} live ${label} openings` : `live ${label} openings`;
        // All sixteen other fields, not the first six.
        const siblings = CATEGORY_LANDERS.filter(([s]) => s !== slug)
          .map(([s, l]) => `<a href="/jobs/field/${s}" class="underline">${l} jobs</a>`).join(" · ");
        const entryN = typeof entryByCat[slug] === "number" ? entryByCat[slug] : null;
        const entryPct = entryN !== null && n ? Math.round((1000 * entryN) / n) / 10 : null;
        const pay = payCats.find((c) => c && c.category === slug && typeof c.pay_pct === "number");
        const shares = [
          entryPct !== null ? `${entryPct}% of them (${fmt(entryN)}) are early-career by our own classification of each posting's title and stated requirements, measured ${entryAt ? esc(entryAt) : "when this page was built"} over the postings the board serves` : "",
          pay ? `${pay.pay_pct}% of the ${typeof pay.total === "number" ? fmt(pay.total) : ""} ${label} postings the board carries state pay in the employer's own words, measured ${payAt ? esc(payAt) : "when this page was built"}` : "",
        ].filter(Boolean);
        // Get-found round 13: the FIELD_PAGE_EMPLOYERS employers with an
        // indexable page carrying the most of the field's roles (was 10), each
        // of which links this page back from its own "Which fields" answer.
        const allEmployers = fieldEmployers.get(slug) ?? [];
        const employers = allEmployers.slice(0, FIELD_PAGE_EMPLOYERS);
        const newest = [...(fieldPostings.get(slug) ?? [])]
          .sort((a, b) => String(b.postedAt ?? "").localeCompare(String(a.postedAt ?? "")))
          .slice(0, 8);
        // CONTENT-N8: the resume-keyword pages of the industries this field
        // holds (INDUSTRY_TO_CATEGORY, the map the industry pages link up by).
        const fieldIndustries = Object.keys(D.INDUSTRY_TO_CATEGORY).filter((ind) => D.INDUSTRY_TO_CATEGORY[ind] === slug && D.INDUSTRY_KEYWORDS[ind]).sort();
        // OPP-2: the roles we name in this field (FIELD_ROLES), each linked to
        // a baked posting page whose title names it; a name with no page here
        // is left out, so no name stands unlinked and no count is claimed.
        const roleLinks = landerRoleLinks(D.FIELD_ROLES[slug] ?? [], fieldPostings.get(slug) ?? []);
        // ONE BUILDER FOR THE HEAD (get-found round 4): board-heads.ts
        // fieldBoardHead, the one React prints on a navigation, over the main
        // locale's own keys. The title names the most-searched roles THIS page
        // links an opening for (roleLinks below), so it never promises a role
        // the page does not show; the description states the body's own count,
        // its day and its board count.
        const head = D.fieldBoardHead({
          label,
          t: enT,
          // L13-37: the "+" is a promise, so it takes the churn margin like every
          // other headline count (plusClaim), not the exact baked figure.
          // A field too small for its step claims "0+": no count in the title then.
          n: n && !plusClaim(n, n >= 10000 ? 1000 : 100).startsWith("0+") ? plusClaim(n, n >= 10000 ? 1000 : 100) : null,
          exact: n ? fmt(n) : null,
          boards: boardCompanies ? fmt(boardCompanies) : null,
          countsDay: n ? COUNTS_DAY : null,
          roles: D.fieldHeadRoles(slug, roleLinks.map((r) => r.role)),
        });
        write({
          path: `/jobs/field/${slug}`,
          title: head.title,
          // THE NOUN AND THE FALLBACK, both wrong in the same clause. The number
          // is companiesOpenCount — a count of company_token BOARDS, and one
          // employer can run several — so "N companies" overstates employers,
          // which is the wording every other surface here was changed away from.
          // EVERY NUMBER NAMES ITS DATE BASIS, and no "re-checked continuously"
          // (Track 1 A3 point 5, GD6): the count is the day this page was built.
          // The tail React's fieldBoardHead prints (board-heads.ts): the counts
          // include USAJOBS and staffing agencies' boards, so "the employer's
          // own hiring system" was not true of every opening counted.
          description: head.description,
          content: `
          ${breadcrumbNav([{ name: "Job board", href: "/jobs" }, { name: `${label} jobs` }])}
          <h1>${esc(enT("jobsPage.landerH1", "Live {{category}} jobs", { category: label }))}</h1>
          <p>${countPhrase[0].toUpperCase()}${countPhrase.slice(1)}${boardTotal && boardCompanies ? ` — part of ${fmt(boardTotal)} live postings across ${fmt(boardCompanies)} company job boards with open roles` : boardTotal ? ` — part of ${fmt(boardTotal)} live postings` : ""}, ${esc(COUNTS_BASIS)}. Every opening is ${BOARD_SOURCE_SENTENCE}. The hiring systems read are ${D.SERVING_SOURCE_LIST}, and applying happens on the employer's own site.</p>
          ${shares.length ? `<p>${shares.join(". ")}.</p>` : ""}
          ${employers.length ? `<h2>Employers with the most ${label} roles</h2>
          <p>Among the employers with a page of their own on this site whose three largest fields include ${label}, the ones whose boards carry the most ${label} roles (counted when this page was built; fields are our own sorting of each posting's title):</p>
          <ul>${employers.map((e) => `<li><a href="${e.href}">${esc(e.name)}</a> — ${fmt(e.n)} ${label} roles</li>`).join("")}</ul>
          <p>${allEmployers.length > employers.length ? `The ${fmt(employers.length)} of ${fmt(allEmployers.length)} such employers with the most. All of them, with every other employer` : "These, with every other employer"} with a page of its own, are on <a href="/companies">the companies index</a> and its letter pages.</p>` : ""}
          ${newest.length ? `<h2>Newest ${label} openings with a page of their own</h2>
          <ul>${newest.map((p) => `<li><a href="${p.path}">${esc(p.title)}</a> — ${esc(p.company ?? "")}${p.place ? `, ${esc(p.place)}` : ""}</li>`).join("")}</ul>` : ""}
          <p>The largest boards are re-read most often, and how far behind the rotation is right now is published on the <a href="/ghost-job-index">Ghost Job Index</a> as a measurement, not a promise. A posting a company takes down leaves the board when the rotation next re-reads that company's feed, and the live board ${RECHECK_CLAUSE}. The counts on this page were ${esc(COUNTS_BASIS)}; the board's own count refreshes through the day.</p>
          ${roleLinks.length ? `<h2>Roles in this field</h2>
          <p>Roles we name in ${label}, each linked to one opening with a page of its own: ${roleLinks.map((r) => `<a href="${r.path}">${esc(r.role)}</a>`).join(" · ")}.</p>` : ""}
          ${(fieldCityIndexed.get(slug) ?? []).length ? `<h2>${esc(enT("jobsPage.cityLanderByCity", "{{category}} jobs near you, by city", { category: label }))}</h2>
          <p>${(fieldCityIndexed.get(slug) ?? []).map((p) => `<a href="${p.path}">${esc(enT("jobsPage.cityLanderH1", "{{category}} jobs in {{place}}", { category: label, place: D.fieldCityPlace(p.metro) }))}</a>`).join(" · ")}</p>` : ""}
          ${fieldPageCities.length ? `<h2>${esc(enT(D.cityPageKey("byCity"), D.CITY_PAGE_EN.byCity, {}))}</h2>
          <p>${fieldPageCities.map((c) => `<a href="${c.path}">${esc(enT(D.cityPageKey("h1"), D.CITY_PAGE_EN.h1, { place: D.fieldCityPlace(c.metro) }))}</a>`).join(" · ")}</p>` : ""}
          ${fieldIndustries.length ? `<p>Resume keywords for this field: ${fieldIndustries.map((ind) => `<a href="/industries/${ind}">${esc(D.industryLabel(ind))} resume keywords</a>`).join(" · ")}.</p>` : ""}
          <p><a href="/jobs/field/${slug}">Browse ${label} openings on the live board</a> — filter by keyword, location, remote, and company; save searches with a free account; and check any posting against your resume with the <a href="/resume-checker">free resume scan</a> before you spend an application on it.</p>
          <p>Other fields: ${siblings} — or see <a href="/jobs">the full job board</a>.</p>
        `,
          jsonLd: [{
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: `Live ${label} jobs`,
            description: `Live ${label} openings, each read from the hiring system that published it.`,
            url: `${SITE}/jobs/field/${slug}`,
            isPartOf: websiteRef(SITE),
          }, breadcrumbLd([{ name: "Job board", path: "/jobs" }, { name: `${label} jobs`, path: `/jobs/field/${slug}` }])],
        });
      }
    };

    // Company landing pages: the employers LANDERS chose (selectLanders, top
    // 500 by OPEN roles, 8 or more; see the block above the posting loop),
    // each named by its own name. One employer running several boards gets
    // one indexable page, the board with the most open roles; the rest keep
    // their file (or the host serves them the homepage) and canonicalise to it.
    //
    // THE NUMBER IN THE <title> IS THE NUMBER THE DESTINATION SERVES, OR THERE
    // IS NO NUMBER: `open` is counted under both serving predicates in the same
    // pass (migration 20260909214000), the exact query /jobs/company/{token}
    // runs. PwC once read 3,254 here against 2,119 served.
    //
    // S1 (SEO report 2026-10-08): 485 of 487 of these pages were one template
    // paragraph with the name and count swapped, linking only to themselves.
    // Each now lists the employer's own openings (its posting pages, then its
    // listing on the board, read LANDER_OPENINGS_READS employers a bake and
    // carried in the ledger) and where its roles are and in which fields
    // (get_company_intel). One with too few openings on an answered listing,
    // one whose text is another page's, or one whose name is still a tenant
    // code goes out as noindex, off the sitemap (landerRobots).
    {
      const {
        intelOf, primaries0, toRead, openingsReads, openingsUnread, listedTokens, carriedCompanyPaths, seedCompanySet, priorOpenings,
        landerPath, COUNTED_ON, pooledOpen, vendorOfToken, collisionOf, pageOf, infoOf, candidates, skeletonOf, dupeGroups, dupeBreaker, thinBreaker, dupesKept, indexable, verdicts,
      } = COMPANY_VERDICT;
      const { consolidated, nameShared, thin, codeNamed, duplicated, nameRefused, nameRepaired } = COMPANY_VERDICT.counts;
      // A listed opening links only to a posting page this bake wrote (SEO-005).
      const bakedPostingSet = new Set(postingPaths);
      const bakedPostingPage = (id) => { const p = D.postingPagePath(id); return p && bakedPostingSet.has(p) ? p : null; };
      // Each page's final text: the verdict's listing with this bake's own
      // posting pages first. The verdict (above the posting loop) stands; a
      // page this text would have judged otherwise is counted and named.
      const landerInfo = new Map(LANDERS.map((c) => [c.token, infoOf(c, { postingsOf: (t) => postingsByToken.get(t) ?? [], pageFor: bakedPostingPage })]));
      {
        const namesOf = (c) => [c.name, possessive(c.name), esc(c.name), esc(possessive(c.name))];
        const finalDupes = new Set(duplicateSkeletonGroups(candidates.map((c) => ({ key: c.token, skeleton: landerSkeleton(pageOf(c, landerInfo.get(c.token), null).content, namesOf(c)) }))).flat());
        const isThin = (i) => i.answered && !i.ownContent;
        const drift = candidates.filter((c) => (!thinBreaker && isThin(COMPANY_VERDICT.landerInfo.get(c.token)) !== isThin(landerInfo.get(c.token)))
          || (!dupeBreaker && COMPANY_VERDICT.dupes.has(c.token) !== finalDupes.has(c.token)));
        const fieldTitled = LANDERS.filter((c) => indexable.has(c.token) && / open roles in /.test(pageOf(c, landerInfo.get(c.token), null).title)).length;
        console.log(`[prerender-seo] company verdict: decided before the posting loop; ${indexable.size} indexable, the only company pages any posting, table or /landers.json links; ${fieldTitled} of them name their top field in the title (the board's own fields where the intel read carries them, else an own-system board's; the fields' total no more than the page's count); ${LANDERS.filter((c) => indexable.has(c.token) && landerInfo.get(c.token)?.facts?.board).length} indexable pages' reads carry the board's own fields; ${drift.length} page(s) whose final text (with this bake's posting rows) the thin or duplicate rule would have judged otherwise, kept under the earlier verdict${drift.length ? `: ${drift.slice(0, 20).map((c) => c.token).join(", ")}` : ""}`);
        // The verdict judges without the posting rows, so it can only be
        // stricter: a page indexable on the live site today that it demoted,
        // whose final text would have kept its index, is said out loud.
        const demotedToday = drift.filter((c) => wasIndexable(c.token) && !indexable.has(c.token));
        if (demotedToday.length) console.warn(`[prerender-seo] WARN company verdict: ${demotedToday.length} page(s) indexable today were marked noindex on the text without this bake's posting rows, which their final text would have passed: ${demotedToday.slice(0, 20).map((c) => `/jobs/company/${c.token}`).join(", ")}`);
      }
      for (const c of LANDERS) {
        const v = verdicts.get(c.token);
        const page = pageOf(c, landerInfo.get(c.token), v.robots, v.canonicalTo);
        write(page);
        const path = `/jobs/company/${c.token}`;
        companyLedger[path] = companyLedgerEntry({ prior: priorCompanies[path], today: TODAY, token: c.token, name: c.name, title: page.title, state: v.state });
      }
      // The field pages' employer lists (SEO-018): every employer with an
      // indexable page, under each field its board carries roles in.
      // Employers only: not the federal listing site, not an agency, not a
      // name two hiring systems carry.
      for (const c of LANDERS) {
        if (!indexable.has(c.token) || landerKindOf(c.token) !== "employer" || D.isCollidedToken(c.token)) continue;
        // The board's own fields when the read carries them (get-found round
        // 12): a Workday site is listed under its own fields with its own
        // counts, not its whole tenant's.
        // Get-found round 13: only under a field this page links back
        // (the field links its own text prints), so the two link each other.
        const linksBack = new Set([...pageOf(c, landerInfo.get(c.token), null).content.matchAll(/<a href="\/jobs\/field\/([^"\/]+)">/g)].map((m) => decodeURIComponent(m[1])));
        for (const r of landerFieldCounts(intelOf.get(c.token))) {
          if (!linksBack.has(r.category)) continue;
          if (!fieldEmployers.has(r.category)) fieldEmployers.set(r.category, []);
          fieldEmployers.get(r.category).push({ token: c.token, name: c.name, n: r.n, href: landerPath(c.token) });
        }
      }
      for (const list of fieldEmployers.values()) list.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
      const distinct = new Set([...indexable].map((t) => skeletonOf.get(t))).size;
      console.log(`[prerender-seo] company pages: ${LANDERS.length} (${consolidated} canonicalized to a larger board of the same employer; ${nameShared} sharing a name with a larger board we cannot tie to them (self-canonical, noindex, SEO-037); ${indexable.size} indexable, ${distinct} distinct once names and numbers are out; noindex: ${thin} with too few openings of their own, ${duplicated} matching another page, ${codeNamed} still named by a tenant code${codeNamed ? `: ${LANDERS.filter((c) => c.primary === c.token && c.unreadable).slice(0, 40).map((c) => c.token).join(", ")}` : ""}, ${nameRefused} new pages refused for a name that cannot be printed; ${nameRepaired} names repaired); duplicates: kept ${dupesKept} of ${dupeGroups.length} groups${dupeBreaker ? " (breaker on: none demoted)" : ""}; labelled: ${LANDERS.filter((c) => landerKindOf(c.token) === "usajobs").length} federal listing site, ${LANDERS.filter((c) => landerKindOf(c.token) === "agency").length} staffing agency (${AGENCY_TOKENS.size} agency boards in the catalogue); intel read for ${intelOf.size} of ${primaries0.length}; listings read ${openingsReads.size} of ${toRead.length} (${openingsUnread} unread), ${Object.keys(landerOpeningsCache).length} of ${listedTokens.length} carried`);

      // ---- Once-published company pages this bake did not choose (SEO-002) ----
      //
      // Each keeps a page of its own, marked noindex, follow, and none enters
      // the sitemap: its old page from a young cached listing while the board
      // still carries the token (no new board read), else a stub that says it
      // no longer has a page of its own, kept COMPANY_STUB_KEEP_DAYS, then a
      // tombstone of under a kilobyte. A path that re-enters the chosen set
      // went straight back to live in the loop above, with no stub between.
      {
        const facetByToken = new Map((Array.isArray(boardFacets?.companiesFacet) ? boardFacets.companiesFacet : []).filter((c) => c && typeof c.token === "string").map((c) => [c.token, c]));
        const tally = { noindex: 0, stub: 0, tombstone: 0 };
        // A BAKE THAT CHOSE (ALMOST) NOTHING IS A BROKEN READ, NOT 500
        // EMPLOYERS LEAVING. With fewer than 100 employer pages chosen, a page
        // indexable today is left unwritten (it keeps last bake's sitemap
        // entry, which the ratchet below holds) rather than stubbed noindex
        // on the strength of a failed facet read.
        const choseEnough = LANDERS.length >= 100;
        let heldForBrokenRead = 0;
        for (const path of carriedCompanyPaths) {
          const token = companyTokenOf(path);
          if (!token) continue;
          if (!choseEnough && INDEXABLE_TODAY.has(path)) { heldForBrokenRead++; if (priorCompanies[path]) companyLedger[path] = priorCompanies[path]; continue; }
          const prior = priorCompanies[path];
          const f = facetByToken.get(token);
          const openN = f ? openRolesOf(f) : null;
          const onBoard = !!f && ((typeof openN === "number" ? openN : (f.count ?? 0)) > 0);
          const listed = landerOpenings({ postings: postingsByToken.get(token) ?? [], cached: priorOpenings[token], today: TODAY, pageFor: bakedPostingPage, text: D.postingText });
          const state = companyCarryState({ prior, today: TODAY, onBoard, cachedYoung: listed.answered });
          const name = f ? bakeEmployerName(token, f.name, NAME_PARTS).name : (prior && typeof prior.name === "string" ? prior.name : null);
          const seed = !prior && seedCompanySet.has(path);
          tally[state]++;
          if (state === "tombstone") {
            writeTombstone(path, token);
            companyLedger[path] = companyLedgerEntry({ prior, state, today: TODAY, token, name, seed });
            continue;
          }
          const page = state === "noindex" && name
            ? companyLanderPage({
              token, name, primaryToken: token, robots: "noindex, follow", openN: typeof openN === "number" ? openN : null, countedOn: COUNTED_ON, facts: null,
              openings: listed.openings, openingsAt: listed.at, vendor: vendorOfToken(token), collision: collisionOf(token), boardCompanies,
              site: SITE, esc, possessive, fmt: (n) => fmt(n), href: landerPath, kind: landerKindOf(token), copy: KIND_COPY,
            })
            : companyStubPage({ path, token, name, esc });
          write(page);
          companyLedger[path] = companyLedgerEntry({ prior, state: state === "noindex" && name ? "noindex" : "stub", today: TODAY, token, name, title: page.title, seed });
        }
        console.log(`[prerender-seo] company pages: carried ${carriedCompanyPaths.length} once-published paths this bake did not choose / noindex ${tally.noindex} / stubbed ${tally.stub} / tombstoned ${tally.tombstone}${heldForBrokenRead ? ` / ${heldForBrokenRead} indexable today held unwritten (only ${LANDERS.length} chosen: a broken facet read)` : ""}; ${seedCompanySet.size} seed paths, ${INDEXABLE_TODAY.size} indexable on the live site today`);
      }
      // THE NAME GATE'S DRY RUN (owner decision D7): every page indexable on
      // the live site today that a stricter rule would drop, with the reason.
      // Logged, and written as JSON where PRERENDER_NAME_GATE_REPORT points
      // (scripts/prerender-name-gate-report.mjs turns it into the owner's
      // list, docs/company-profiles/name-gate-dry-run.md). Nothing on it is
      // dropped in this round.
      console.log(`[prerender-seo] name gate dry run: ${nameGateDryRun.length} page(s) indexable today that a stricter rule would drop, kept this round (D7)${nameGateDryRun.length ? `: ${nameGateDryRun.slice(0, 12).map((x) => `${x.path} (${x.reason})`).join(", ")}` : ""}`);
      if (process.env.PRERENDER_NAME_GATE_REPORT) {
        try {
          writeFileSync(resolve(process.env.PRERENDER_NAME_GATE_REPORT), JSON.stringify({
            builtAt: TODAY, facetsSource, indexableToday: INDEXABLE_TODAY.size, entries: nameGateDryRun,
            // A repair that leaves one word ("Austin External" -> "Austin",
            // "Mayo Career Site US" -> "Mayo") can read as a place or another
            // employer: flagged for the owner, who adds a company_name_overrides
            // row where it does.
            repaired: LANDERS.filter((c) => NAME_GATE.get(c.token)?.repaired).map((c) => ({ path: `/jobs/company/${c.token}`, shown: NAME_GATE.get(c.token).shown, printed: c.name, indexableToday: wasIndexable(c.token), singleWord: !/\s/.test(String(c.name).trim()) })),
            refusedNew: LANDERS.filter((c) => c.primary === c.token && !c.unreadable && NAME_GATE.get(c.token)?.reason && !wasIndexable(c.token)).map((c) => ({ path: `/jobs/company/${c.token}`, name: c.name, reason: NAME_GATE.get(c.token).reason })),
          }, null, 1));
        } catch (e) { console.warn(`[prerender-seo] name gate report not written: ${e?.message || e}`); }
      }
      // The SEO report's bar for this family: at least 400 pages that say
      // something of their own. Below it the listings have not filled in yet
      // (the first bakes) or the reads are being refused.
      if (distinct < 400) console.warn(`[prerender-seo] company pages: only ${distinct} distinct indexable pages (the bar is 400) — the listing cache fills ${LANDER_OPENINGS_READS} employers a bake`);

      // ---- /companies: the directory that links every indexable company page ----
      //
      // 387 of the sitemap's URLs were company pages LINKED FROM NO PAGE
      // (audit 2026-08-28). This hub links every indexable company page,
      // grouped alphabetically; a consolidated duplicate or a noindex page
      // stays off it, since linking a page that is not to be indexed would
      // send the same mixed signal the canonical exists to prevent.
      {
        const primaries = LANDERS.filter((c) => indexable.has(c.token));
        // NOT EVERY ROW IS AN EMPLOYER (the round's review): the list holds
        // USAJOBS, the federal listing site, and staffing agencies' boards,
        // and the page said each was "read from its own hiring system". The
        // count names employers only, the others are counted and labelled as
        // what they are, and the source sentence is the board's own.
        const employersListed = primaries.filter((c) => landerKindOf(c.token) === "employer").length;
        const agenciesListed = primaries.filter((c) => landerKindOf(c.token) === "agency").length;
        const federalListed = primaries.some((c) => landerKindOf(c.token) === "usajobs");
        const othersListed = [
          ...(federalListed ? ["the federal listing site"] : []),
          ...(agenciesListed ? [`${fmt(agenciesListed)} staffing ${agenciesListed === 1 ? "agency" : "agencies"}`] : []),
        ].join(" and ");
        const kindsRead = ["an employer's own", ...(agenciesListed ? ["a staffing agency's (labelled)"] : []), ...(federalListed ? ["the federal listing site (labelled)"] : [])];
        const kindsSentence = kindsRead.length === 1 ? kindsRead[0] : `${kindsRead.slice(0, -1).join(", ")} or ${kindsRead[kindsRead.length - 1]}`;
        // ONE PAGE PER LETTER (get-found round 14): src/lib/company/letters.ts
        // files each indexed company page under its letter (accents folded,
        // anything else under 0-9), for this page and for /companies/<letter>
        // alike, in the company shard's English (letterPage.*), the words the
        // React page prints.
        const tCompany = (key, defaultValue, vars = {}) => {
          const found = String(key).split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), D.EN_COMPANY_SHARD);
          const template = typeof found === "string" ? found : defaultValue;
          return String(template).replace(/\{\{\s*(\w+)\s*\}\}/g, (all, k) => (vars && vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : all));
        };
        const letterWords = D.companyLetterCopy({ slug: "a", n: "0", day: null, t: tCompany });
        // The shard's letterPage.kindFederal / kindAgency say the same in English (held by the round 14 test).
        const KIND_LABEL = { usajobs: "the federal listing site", agency: "a staffing agency" };
        // Same rule as the landers this index links to: the servable count or
        // no count. An A-Z row that disagreed with the page one click away is
        // the same defect at directory scale, and it did (SEO-F17,
        // 2026-11-15: PwC 891 here, 2,008 on its page): the row states the
        // page's own figure, pooled over the employer's boards when the page
        // pools them.
        const letterRowOf = (c) => {
          const o = openRolesOf(c);
          const pooledRow = pooledOpen(c);
          const kind = landerKindOf(c.token);
          return { href: landerPath(c.token), name: c.name, kind: kind === "employer" ? null : kind, open: typeof o === "number" ? (pooledRow ? pooledRow.open : o) : null };
        };
        const rowLi = (r) => `<li><a href="${r.href}" class="text-primary hover:underline">${esc(r.name)}</a>${r.kind ? ` <span class="text-muted-foreground">(${esc(KIND_LABEL[r.kind])})</span>` : ""}${typeof r.open === "number" ? ` <span class="text-muted-foreground">— ${esc(letterWords.openRoles(fmt(r.open), r.open))}</span>` : ""}</li>`;
        const { letters: letterList, bySlug } = D.groupCompaniesByLetter(primaries.map((c) => ({ ...letterRowOf(c), name: c.name })));
        const byLetter = new Map(letterList.map((l) => [l.slug, bySlug.get(l.slug)]));
        const letterPaged = new Set(letterList.filter((l) => l.page).map((l) => l.slug));
        // /companies lists every company while they fit under its link
        // ceiling; past COMPANIES_INLINE_MAX, a letter with a page of its own
        // shows its COMPANIES_LETTER_PREVIEW largest and links the page, and a
        // letter with none (too few for a page) still lists every company.
        // An offline test bake may lower the bar to exercise that mode.
        const inlineMax = OFFLINE && Number(process.env.PRERENDER_COMPANIES_INLINE_MAX) > 0 ? Number(process.env.PRERENDER_COMPANIES_INLINE_MAX) : D.COMPANIES_INLINE_MAX;
        const inline = primaries.length <= inlineMax;
        const letterLabelOf = (slug) => D.companyLetterLabel(slug, tCompany);
        const letterId = (slug) => `companies-${slug === "0-9" ? "other" : slug}`;
        const letterNav = byLetter.size > 1
          ? `<p class="text-sm mb-6" data-companies-letters="">Jump to a letter: ${[...byLetter.entries()].map(([slug, cs]) => `<a href="#${letterId(slug)}" class="text-primary hover:underline">${esc(letterLabelOf(slug))}</a> <span class="text-muted-foreground">(${fmt(cs.length)})</span>`).join(" · ")}</p>`
          : "";
        const fieldRows = CATEGORY_LANDERS.map(([slug, label]) => ({ slug, label, list: fieldEmployers.get(slug) ?? [] }));
        const fieldsListed = fieldRows.filter((r) => r.list.length);
        const fieldSection = fieldsListed.length
          ? `
          <h2 class="text-lg font-semibold mt-8 mb-3" id="companies-by-field">Companies by field</h2>
          <p class="text-sm text-muted-foreground mb-3">Each field's page lists the employers on this index whose three largest fields include it, the ${FIELD_PAGE_EMPLOYERS} with the most of its roles, with the count (staffing agencies and the federal listing site are left out); fields are our own sorting of each posting's title, never a label the employer applied, and an employer can sit under more than one. The fields were read ${esc(TODAY)}.</p>
          <ul class="grid gap-y-1 text-sm" data-companies-fields="">
            ${fieldRows.map((r) => `<li id="field-${r.slug}"><a href="/jobs/field/${r.slug}" class="text-primary hover:underline">${esc(r.label)} jobs</a>${r.list.length ? ` <span class="text-muted-foreground">— ${fmt(r.list.length)} of the employers here ${r.list.length === 1 ? "lists" : "list"} it among their three largest fields; the most roles at</span> ${r.list.slice(0, 3).map((e) => `<a href="${e.href}" class="text-primary hover:underline">${esc(e.name)}</a>`).join(", ")}` : ""}</li>`).join("\n            ")}
          </ul>`
          : "";
        const byOpen = (a, b) => (b.open ?? -1) - (a.open ?? -1) || a.name.localeCompare(b.name);
        const sections = [...byLetter.entries()].map(([slug, cs]) => {
          const paged = letterPaged.has(slug);
          const shown = inline || !paged ? cs : [...cs].sort(byOpen).slice(0, D.COMPANIES_LETTER_PREVIEW).sort((a, b) => a.name.localeCompare(b.name));
          return `
          <h2 class="text-lg font-semibold mt-8 mb-3" id="${letterId(slug)}">${esc(letterLabelOf(slug))}</h2>${paged ? `
          <p class="text-sm mb-2" data-companies-letter-link=""><a href="${D.companyLetterPath(slug)}" class="text-primary hover:underline">${esc(D.companyLetterCopy({ slug, n: fmt(cs.length), day: null, t: tCompany }).seeAll(fmt(cs.length)))}</a></p>` : ""}
          <ul class="grid gap-x-6 gap-y-1 sm:grid-cols-2 text-sm">
            ${shown.map(rowLi).join("\n            ")}
          </ul>`;
        }).join("\n");
        // GEO-9 (SEO audit 2026-11-18): the llms files count the employers
        // /companies counts, with the federal site and the agencies apart.
        COMPANY_PAGE_COUNT = employersListed;
        COMPANY_PAGE_OTHERS = { agencies: agenciesListed, federal: federalListed };
        write({
          path: "/companies",
          title: `${fmt(employersListed)} Companies Hiring Now, From Their Own Hiring Systems`,
          description: fitDesc(
            `The ${fmt(employersListed)} employers with a page of their own, each read from its own hiring system${othersListed ? `, plus ${othersListed}, labelled` : ""}${COUNTED_ON ? `; open roles counted ${COUNTED_ON}` : ""}.`,
            `${fmt(employersListed)} employers read from their own hiring systems${othersListed ? `, plus ${othersListed}, labelled` : ""}${COUNTED_ON ? `; counted ${COUNTED_ON}` : ""}.`,
            `${fmt(employersListed)} employers read from their own hiring systems${othersListed ? `, plus ${othersListed}, labelled` : ""}.`,
          ),
          content: `
            ${dataPageCrumbs("Companies")}
            <h1 class="text-2xl font-bold mb-3">Companies hiring on the board</h1>
            <p class="text-muted-foreground mb-6">The ${fmt(employersListed)} employers with a page of their own${othersListed ? `, and ${othersListed}` : ""}, listed A–Z${inline ? "" : ` (a letter with ${fmt(D.COMPANY_LETTER_PAGE_MIN)} or more on a page of its own, with its ${fmt(D.COMPANIES_LETTER_PREVIEW)} largest here)`}${fieldSection ? " and by field" : ""}; the board itself carries far more (${boardCompanies ? `${fmt(boardCompanies)} company job boards with roles open now` : "every one is searchable"} on <a href="/jobs" class="text-primary underline">the live board</a>). Every posting is read from the hiring system that published it: ${kindsSentence}, never copied from another job board. Where a count is shown it means postings the employer has not taken down whose date falls inside the last 30 days (the employer's own date, or for a posting with no date, the day we last saw it): the same rule the linked page serves, measured when this index was last built${COUNTED_ON ? `, ${esc(COUNTED_ON)}` : ""}.</p>
            ${letterNav}
            ${fieldSection}
            ${sections}`,
          jsonLd: [dataPageCrumbsLd("Companies", "/companies")],
        });
        // ---- /companies/<letter>: every indexed company page under one letter ----
        // Only a letter with COMPANY_LETTER_PAGE_MIN companies or more gets a
        // page (no thin page); the rest stay listed on /companies whatever its
        // mode. Each page carries its rows for the React page
        // (companyLetterBakedScript), and /companies-letters.json carries
        // every letter's for an SPA navigation and the app's letter list.
        const letterEntries = letterList.map((l) => ({ slug: l.slug, n: l.n, page: l.page }));
        const pagedLetters = letterList.filter((l) => l.page);
        for (const l of pagedLetters) {
          const rows = bySlug.get(l.slug);
          const words = D.companyLetterCopy({ slug: l.slug, n: fmt(rows.length), day: COUNTED_ON || null, t: tCompany });
          const path = D.companyLetterPath(l.slug);
          const others = pagedLetters.filter((o) => o.slug !== l.slug);
          write({
            path,
            title: words.title,
            description: words.description,
            content: `
            ${breadcrumbNav([{ name: words.crumbHome, href: "/" }, { name: words.crumbCompanies, href: "/companies" }, { name: words.letter }])}
            <h1 class="text-2xl font-bold mb-3">${esc(words.h1)}</h1>
            <p class="text-muted-foreground mb-6">${esc(words.intro)}</p>
            <ul class="grid gap-x-6 gap-y-1 sm:grid-cols-2 text-sm" data-companies-letter-rows="">
              ${rows.map(rowLi).join("\n              ")}
            </ul>${others.length ? `
            <h2 class="text-lg font-semibold mt-8 mb-3">${esc(words.otherLetters)}</h2>
            <p class="text-sm" data-companies-letter-nav="">${others.map((o) => `<a href="${D.companyLetterPath(o.slug)}" class="text-primary hover:underline">${esc(letterLabelOf(o.slug))}</a>`).join(" · ")}</p>` : ""}
            <p class="text-sm mt-6"><a href="/companies" class="text-primary hover:underline">${esc(words.back)}</a></p>`,
            jsonLd: [breadcrumbLd([{ name: words.crumbHome, path: "/" }, { name: words.crumbCompanies, path: "/companies" }, { name: words.letter, path }])],
            headData: D.companyLetterBakedScript({ slug: l.slug, at: COUNTED_ON || null, rows, letters: letterEntries }),
          });
        }
        writeFileSync(join(dist, "companies-letters.json"), JSON.stringify({ at: COUNTED_ON || null, letters: letterEntries, rows: Object.fromEntries(letterList.map((l) => [l.slug, bySlug.get(l.slug)])) }));
        // The letters alone, for the /companies letter nav (round 15): it
        // needs no rows, and the file above is ~190 KB at 2,000 pages.
        writeFileSync(join(dist, "companies-letters-index.json"), JSON.stringify({ at: COUNTED_ON || null, letters: letterEntries }));
        console.log(`[prerender-seo] /companies: ${fmt(primaries.length)} indexed company page(s), ${inline ? "every one listed inline" : `past ${fmt(inlineMax)}: ${D.COMPANIES_LETTER_PREVIEW} per letter page, every one on its letter's page`}; ${pagedLetters.length} letter page(s) (${D.COMPANY_LETTER_PAGE_MIN}+ companies each)${letterList.length > pagedLetters.length ? `, ${letterList.length - pagedLetters.length} letter(s) too small for a page, listed on /companies: ${letterList.filter((l) => !l.page).map((l) => `${letterLabelOf(l.slug)} (${l.n})`).join(", ")}` : ""}`);
      }
    }

    // "<FIELD> JOBS IN <CITY>" (get-found round 5, 2026-12-30): the pairs of
    // src/data/field-city-landers.ts, each from its own board read (US
    // postings in the field at the place, newest first), at most
    // FIELD_CITY_READS a bake from fieldCityBudget, the oldest count first,
    // the rest carried in the ledger. A pair is indexed only when its count
    // clears the bar (fieldCityState); below it, or uncounted, its page is
    // noindex and off the sitemap and the field page. NONE IS WRITTEN until
    // src/App.tsx routes FieldCityJobs at the address: a baked file the
    // router does not know would show a person the not-found page over the
    // listings a crawler read. The words are the main locale's
    // jobsPage.cityLander* keys, the ones the React page prints.
    {
      const { armed, reads, order, unread, refused, refusedBefore, states } = fieldCityRun;
      const fmtN = (n) => Number(n).toLocaleString("en-US");
      const labelOf = (slug) => CATEGORY_LANDERS.find(([s]) => s === slug)?.[1] ?? slug;
      // ---- field x city pages: the writes ----
      for (const pair of armed ? D.FIELD_CITY_PAIRS : []) {
        const entry = fieldCityCache[pair.path] ?? null;
        const state = D.fieldCityState(entry, entry?.at, TODAY);
        const label = labelOf(pair.field);
        const place = D.fieldCityPlace(pair.metro);
        const v = { category: label, place, city: pair.metro.city };
        const crumbBoard = enT("jobsPage.cityLanderCrumbBoard", "Job board", {});
        const crumbField = enT("jobsPage.cityLanderCrumbField", "{{category}} jobs", v);
        const printable = state === "indexed" || state === "thin";
        const rows = printable ? entry.rows : [];
        const exact = printable ? fmtN(entry.total) : null;
        const day = printable ? entry.at : null;
        // The roles the head may name: FIELD_ROLES names a printed row's title carries.
        const named = (D.FIELD_ROLES[pair.field] ?? []).filter((role) => rows.some((r) => String(r.title).toLowerCase().includes(role)));
        const head = D.fieldCityBoardHead({
          label,
          place,
          t: enT,
          n: state === "indexed" && !plusClaim(entry.total, entry.total >= 1000 ? 100 : 10).startsWith("0+") ? plusClaim(entry.total, entry.total >= 1000 ? 100 : 10) : null,
          exact: state === "indexed" ? exact : null,
          countsDay: state === "indexed" ? enT("jobsPage.cityLanderCounted", "counted {{day}}", { day }) : null,
          roles: state === "indexed" ? D.fieldHeadRoles(pair.field, named) : null,
        });
        const rowLi = (r) => {
          const nm = D.postingEmployer({ id: r.id, token: r.token ?? null, company: r.company });
          const tok = r.token ?? D.postingPathParts(r.id)?.token ?? null;
          const employer = nm && !D.isUnreviewedTenantName(tok, nm) ? nm : "";
          const placeText = r.place ? D.postingText(r.place) : "";
          const tail = [employer, placeText].filter(Boolean).join(", ");
          const posted = r.postedOn ? ` · ${esc(enT("jobsPage.cityLanderPosted", "posted {{day}}", { day: r.postedOn }))}` : "";
          return `<li><a href="${D.postingPagePath(r.id)}" rel="nofollow">${esc(D.postingText(r.title))}</a>${tail ? ` — ${esc(tail)}` : ""}${posted}</li>`;
        };
        // ONLY THE SIBLINGS THAT CLEAR THE BAR (get-found round 7): a pair
        // below it is noindex, and an indexed page never links one. The React
        // page reads the same list from the baked read (`linked`).
        const sibAll = D.fieldCitySiblings(pair);
        const sib = { sameCity: sibAll.sameCity.filter((p) => fieldCityIndexedPaths.has(p.path)), sameField: sibAll.sameField.filter((p) => fieldCityIndexedPaths.has(p.path)) };
        const searchHref = D.fieldCitySearchHref(pair);
        // Its city's page (get-found round 16), only when that page cleared its bar in this bake.
        const cityPage = D.cityPageForMetro(pair.metro.slug);
        const cityLinked = cityPage && cityIndexedPaths.has(cityPage.path) ? cityPage : null;
        const lead = state === "indexed"
          ? `<p>${esc(enT("jobsPage.cityLanderCountLine", "{{exact}} live {{category}} openings in {{place}}, counted {{day}}. Each one is read from the hiring system that published it, and you apply on the employer's own site.", { ...v, exact, day }))}</p>`
          : state === "thin"
            ? `<p>${esc(enT("jobsPage.cityLanderThin", "{{category}} openings matching {{place}} when this page was counted ({{day}}): {{exact}}. The field page and the live board have every opening.", { ...v, exact, day }))}</p>`
            : `<p>${esc(enT("jobsPage.cityLanderUncounted", "The openings here have not been counted recently. Search the live board for {{category}} jobs in {{place}}.", v))}</p>`;
        const towns = printable && Array.isArray(entry.towns) && entry.towns.length
          ? `<p>${esc(enT("jobsPage.cityLanderTowns", "Matched on each posting's stated place: {{city}} and the nearby towns the board counts with it ({{towns}}).", { ...v, towns: entry.towns.join(", ") }))}</p>`
          : "";
        const list = rows.length
          ? `<h2>${esc(state === "indexed" ? enT("jobsPage.cityLanderNewest", "The newest {{shown}}", { shown: fmtN(rows.length) }) : enT("jobsPage.cityLanderMatched", "Openings that matched", {}))}</h2>
          <ul>${rows.map(rowLi).join("")}</ul>`
          : "";
        const pairLink = (p) => `<a href="${p.path}">${esc(enT("jobsPage.cityLanderH1", "{{category}} jobs in {{place}}", { category: labelOf(p.field), place: D.fieldCityPlace(p.metro) }))}</a>`;
        write({
          path: pair.path,
          title: head.title,
          description: head.description,
          ...(state === "indexed" ? {} : { robots: "noindex, follow" }),
          // The read this page prints, for the React page: on a load of this
          // file it prints the same read, state and day, not a newer one.
          headData: D.fieldCityBakedScript({ path: pair.path, state, at: printable ? entry.at : null, read: printable ? { total: entry.total, rows: entry.rows, towns: Array.isArray(entry.towns) ? entry.towns : [] } : null, linked: [...sib.sameCity, ...sib.sameField].map((p) => p.path), ...(cityLinked ? { city: cityLinked.path } : {}) }),
          content: `
          ${breadcrumbNav([{ name: crumbBoard, href: "/jobs" }, { name: crumbField, href: `/jobs/field/${pair.field}` }, { name: place }])}
          <h1>${esc(enT("jobsPage.cityLanderH1", "{{category}} jobs in {{place}}", v))}</h1>
          ${lead}
          ${towns}
          ${list}
          <p><a href="${esc(searchHref)}">${esc(state === "indexed" ? enT("jobsPage.cityLanderSeeAll", "See all {{exact}} on the live board, with every filter", { exact }) : enT("jobsPage.cityLanderSearch", "Search the live board for {{category}} jobs in {{place}}", v))}</a> · <a href="/jobs/field/${pair.field}">${esc(enT("jobsPage.cityLanderFieldLink", "All {{category}} jobs, every place", v))}</a>${cityLinked ? ` · <a href="${cityLinked.path}">${esc(enT(D.cityPageKey("allInCity"), D.CITY_PAGE_EN.allInCity, { place }))}</a>` : ""}</p>
          ${sib.sameCity.length ? `<h2>${esc(enT("jobsPage.cityLanderOtherFields", "Other fields in {{place}}", v))}</h2>
          <p>${sib.sameCity.map(pairLink).join(" · ")}</p>` : ""}
          ${sib.sameField.length ? `<h2>${esc(enT("jobsPage.cityLanderOtherCities", "{{category}} jobs in other cities", v))}</h2>
          <p>${sib.sameField.map(pairLink).join(" · ")}</p>` : ""}
        `,
          jsonLd: [
            ...(state === "indexed" ? [{
              "@context": "https://schema.org",
              "@type": "CollectionPage",
              name: enT("jobsPage.cityLanderH1", "{{category}} jobs in {{place}}", v),
              description: head.description,
              url: `${SITE}${pair.path}`,
              isPartOf: websiteRef(SITE),
            }] : []),
            breadcrumbLd([{ name: crumbBoard, path: "/jobs" }, { name: crumbField, path: `/jobs/field/${pair.field}` }, { name: place, path: pair.path }]),
          ],
        });
      }
      // A pair the board answers only with a capped, withheld or timed-out
      // count stays uncounted (noindex) however often it is asked: said out
      // loud, so a high-demand pair that never counts is seen, not assumed.
      const neverCounted = armed ? D.FIELD_CITY_PAIRS.filter((p) => fieldCityCache[p.path]?.triedAt && typeof fieldCityCache[p.path]?.total !== "number").map((p) => p.path) : [];
      if (neverCounted.length) console.warn(`[prerender-seo] WARN field x city: ${neverCounted.length} pair(s) asked and given no exact count (capped, withheld, refused or timed out), so noindex: ${neverCounted.join(", ")}`);
      console.log(`[prerender-seo] field x city pages: ${armed ? `${D.FIELD_CITY_PAIRS.length} written, ${states.indexed} indexed (at least ${D.FIELD_CITY_MIN_OPENINGS} openings and ${D.FIELD_CITY_MIN_ROWS} rows), ${states.thin} below the bar, ${states.stale} stale, ${states.uncounted} never counted (noindex, off the sitemap); read ${reads.size} of ${order.length} asked (${unread} unread${refusedBefore ? `, the board refused ${refusedBefore} with 429 earlier in this bake, so none was asked` : refused ? ", the board refused with 429 and the rest were not asked" : ""})` : "NOT WRITTEN: src/App.tsx does not route FieldCityJobs at /jobs/field/:category/:city yet, so no read was made and the ledger's counts are carried unchanged"}`);
    }

    // DEMAND HUBS (get-found round 6, 2026-12-30): /jobs/remote,
    // /jobs/entry-level, /jobs/part-time, /jobs/second-chance and
    // /jobs/no-degree (src/data/demand-hubs.ts), each from one board read per
    // bake (US postings with the hub's filter, newest first) from
    // demandHubBudget, carried in the ledger for 7 days. A read is printed
    // only when the board applied the filter (no `ignoredFilters` entry for
    // it, the hub's echo when it has one) and only its rows that carry the
    // filter's own value. A hub is indexed only when it clears the bar; a
    // capped count is printed as the floor it is. A hub is written only once
    // src/App.tsx routes DemandHubJobs at its address, and a hub that waits on
    // a filter not yet live (no degree: src/lib/no-degree-filter.ts) is
    // neither read nor written until that file is in the tree.
    {
      let appSourceH = "";
      try { appSourceH = readFileSync(join(root, "src/App.tsx"), "utf8"); } catch { /* none */ }
      const armedHubs = D.DEMAND_HUBS.filter((h) => D.demandHubRouteArmed(appSourceH, h) && (!h.waitsOn || existsSync(join(root, h.waitsOn))));
      const envTextH = (() => { try { return readFileSync(join(root, ".env"), "utf8"); } catch { return ""; } })();
      const grabH = (k) => OFFLINE ? undefined : process.env[k] || (envTextH.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1]?.trim().replace(/^["']|["']$/g, "");
      const supaUrl8 = grabH("VITE_SUPABASE_URL");
      const supaKey8 = grabH("VITE_SUPABASE_PUBLISHABLE_KEY");
      const reads = new Map();
      const unfiltered = new Set();
      let unread = 0;
      // A 429 earlier in this bake (any block before this one: the posting
      // reads most often) stops this block before its first ask (get-found
      // round 18), as it stops the city block.
      const refusedBefore = boardRefusal.by;
      let refused = refusedBefore !== null;
      // One at a time: five reads, and a refusal stops the rest.
      for (const hub of supaUrl8 && supaKey8 ? armedHubs : []) {
        if (refused || boardRefusal.by || !demandHubBudget.take()) { unread++; continue; }
        try {
          const r = await fetch(`${supaUrl8}/functions/v1/job-board`, {
            method: "POST",
            headers: { apikey: supaKey8, Authorization: `Bearer ${supaKey8}`, "Content-Type": "application/json", "x-rb-budget": "build" },
            body: JSON.stringify(D.demandHubBoardBody(hub)),
            signal: AbortSignal.timeout(20000),
          });
          if (r.status === 429) refused = true;
          noteBoardStatus(r.status, "the demand hub reads");
          let j = null;
          try { j = await r.json(); } catch { j = null; }
          if (D.demandHubAnswerUnfiltered(hub, r.status, j)) { unfiltered.add(hub.path); continue; }
          const read = D.demandHubReadFrom(hub, r.status, j);
          if (read) reads.set(hub.path, read);
          else unread++;
        } catch { unread++; }
      }
      if (armedHubs.length) demandHubCache = D.nextDemandHubCache(demandHubCache, reads, unfiltered, TODAY);
      // "<HUB> JOBS IN <CITY>" (get-found round 20): THE READS AND THE STATES,
      // here, after the national hubs' reads and before any hub page or city
      // page is written, because each national hub lists its indexed city
      // pairs, each metro page lists its own, and a pair is indexed only while
      // both of those pages are indexed in this bake and at most
      // CITY_HUB_MAX_SHARED of its rows are on either (cityHubStates). Each pair
      // is one board read: the city page's own list request with the hub's
      // filter (cityHubListBody), at most CITY_HUB_READS a bake from
      // cityHubBudget, the longest since read first, the rest carried in the
      // ledger. A 429 anywhere earlier in this bake asks nothing here, and a
      // 429 here stops every later block. A hub's pairs are read and written
      // only once src/App.tsx routes CityHubJobs at "/jobs/<hub>/:city", the
      // national hub is written and the city pages are armed.
      cityHubRun = await (async () => {
        const armedPairs = cityPageRun.armed ? D.CITY_HUB_PAGES.filter((p) => armedHubs.includes(p.hub) && D.cityHubRouteArmed(appSourceH, p.hub)) : [];
        const readsP = new Map();
        const triedP = new Set();
        const unfilteredP = new Set();
        let unreadP = 0;
        let callsP = 0;
        const refusedBeforeP = boardRefusal.by;
        let refusedP = refusedBeforeP !== null;
        // One board call, counted: null when the budget refuses it or the board
        // refuses (a 429 stops every later ask: the board said no, and no client is switched).
        const askPair = async (body) => {
          if (refusedP || boardRefusal.by || !cityHubBudget.take()) return null;
          callsP++;
          const r = await fetch(`${supaUrl8}/functions/v1/job-board`, {
            method: "POST",
            headers: { apikey: supaKey8, Authorization: `Bearer ${supaKey8}`, "Content-Type": "application/json", "x-rb-budget": "build" },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(20000),
          });
          if (r.status === 429) refusedP = true;
          noteBoardStatus(r.status, "the city x hub page reads");
          let j = null;
          try { j = await r.json(); } catch { j = null; }
          return { status: r.status, body: j };
        };
        const orderP = armedPairs.length && supaUrl8 && supaKey8 ? D.cityReadOrder(cityHubCache, Math.floor(D.CITY_HUB_READS / D.CITY_HUB_READS_PER_PAGE), armedPairs) : [];
        for (const pair of orderP) {
          if (refusedP || boardRefusal.by) { unreadP++; continue; }
          try {
            const list = await askPair(D.cityHubListBody(pair));
            if (!list) { unreadP++; continue; }
            if (D.cityHubAnswerUnfiltered(pair, list.status, list.body)) { unfilteredP.add(pair.path); continue; }
            if (list.status !== 200 || !Array.isArray(list.body?.jobs)) { unreadP++; triedP.add(pair.path); continue; }
            const read = D.cityHubReadFrom(pair, list.status, list.body, D.postingPagePath, zipPlaceOf);
            if (read) readsP.set(pair.path, read);
            else { unreadP++; triedP.add(pair.path); }
          } catch { unreadP++; triedP.add(pair.path); }
        }
        if (armedPairs.length) cityHubCache = D.nextCityCache(cityHubCache, readsP, TODAY, triedP, unfilteredP, D.CITY_HUB_PAGES);
        const hubIndexed = (h) => armedHubs.includes(h) && D.demandHubState(demandHubCache[h.path] ?? null, TODAY) === "indexed";
        const rowsOf = (e) => (Array.isArray(e?.rows) ? e.rows : []);
        const stateOfP = armedPairs.length
          ? D.cityHubStates(cityHubCache, TODAY, (p) => ({ cityIndexed: cityIndexedPaths.has(p.city.path), hubIndexed: hubIndexed(p.hub), cityRows: rowsOf(cityPageCache[p.city.path]), hubRows: rowsOf(demandHubCache[p.hub.path]) }), armedPairs)
          : new Map();
        const statesP = { indexed: 0, thin: 0, stale: 0, uncounted: 0, unfiltered: 0, duplicate: 0, unlinked: 0 };
        for (const [path, st] of stateOfP) { statesP[st]++; if (st === "indexed") cityHubIndexedPaths.add(path); }
        return { armedPairs, reads: readsP, order: orderP, unread: unreadP, calls: callsP, refused: refusedP, refusedBefore: refusedBeforeP, states: statesP, unfiltered: unfilteredP, stateOf: stateOfP };
      })();
      const fmtH = (n) => Number(n).toLocaleString("en-US");
      const statesH = { indexed: 0, thin: 0, stale: 0, uncounted: 0, unfiltered: 0 };
      const crumbBoard = enT("jobsPage.cityLanderCrumbBoard", "Job board", {});
      const cT = (leaf, vars = {}) => enT(D.demandHubCommonKey(leaf), D.DEMAND_HUB_COMMON_EN[leaf], vars);
      for (const hub of armedHubs) {
        const en = D.DEMAND_HUB_EN[hub.key];
        const wT = (leaf, vars = {}) => enT(D.demandHubKey(hub, leaf), en[leaf], vars);
        const entry = demandHubCache[hub.path] ?? null;
        const state = D.demandHubState(entry, TODAY);
        statesH[state]++;
        const printable = state === "indexed" || state === "thin";
        const rows = printable ? entry.rows : [];
        const exact = printable ? D.demandHubCountText(entry, fmtH) : null;
        const day = printable ? entry.at : null;
        // The title's claim: the floor itself, or the margined exact count (round 5's rule).
        const margined = state === "indexed" && !entry.atLeast ? plusClaim(entry.total, entry.total >= 1000 ? 100 : 10) : null;
        const head = D.demandHubBoardHead({
          key: hub.key,
          t: enT,
          defaults: en,
          n: state === "indexed" ? (entry.atLeast ? exact : margined && !margined.startsWith("0+") ? margined : null) : null,
          exact: state === "indexed" ? exact : null,
          countsDay: state === "indexed" ? enT("jobsPage.cityLanderCounted", "counted {{day}}", { day }) : null,
        });
        const rowLi = (r) => {
          const nm = D.postingEmployer({ id: r.id, token: r.token ?? null, company: r.company });
          const tok = r.token ?? D.postingPathParts(r.id)?.token ?? null;
          const employer = nm && !D.isUnreviewedTenantName(tok, nm) ? nm : "";
          const placeText = r.place ? D.postingText(r.place) : "";
          const tail = [employer, placeText].filter(Boolean).join(", ");
          const posted = r.postedOn ? ` · ${esc(enT("jobsPage.cityLanderPosted", "posted {{day}}", { day: r.postedOn }))}` : "";
          return `<li><a href="${D.postingPagePath(r.id)}" rel="nofollow">${esc(D.postingText(r.title))}</a>${tail ? ` — ${esc(tail)}` : ""}${posted}</li>`;
        };
        const lead = state === "unfiltered"
          ? cT("unfiltered")
          : state === "indexed"
            ? wT("countLine", { exact, day })
            : state === "thin"
              ? cT("thin", { exact, day })
              : cT("uncounted");
        const floorP = printable && entry.atLeast ? `<p>${esc(cT("floor", { cap: fmtH(entry.total), exact }))}</p>` : "";
        const share = printable && typeof entry.coverage === "number" && entry.coverageOn
          ? new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 }).format(entry.coverage)
          : null;
        const coverageP = share ? `<p>${esc(cT("coverage", { share, day: entry.coverageOn }))}</p>` : "";
        const employersP = hub.slug === "second-chance" ? `<p>${esc(cT("employers", { names: D.SECOND_CHANCE_EMPLOYER_NAMES.join(", ") }))}</p>` : "";
        const list = rows.length
          ? `<h2>${esc(state === "indexed" ? cT("newest", { shown: fmtH(rows.length) }) : enT("jobsPage.cityLanderMatched", "Openings that matched", {}))}</h2>
          <ul>${rows.map(rowLi).join("")}</ul>`
          : "";
        const searchP = hub.searchHref && state !== "unfiltered"
          ? `<p><a href="${esc(hub.searchHref)}">${esc(state === "indexed" ? enT("jobsPage.cityLanderSeeAll", "See all {{exact}} on the live board, with every filter", { exact }) : cT("search"))}</a></p>`
          : "";
        const extraP = hub.slug === "entry-level"
          ? `<p><a href="/entry-level-index">${esc(cT("entryIndex"))}</a></p>`
          // rel=nofollow: /job-board-widget has no baked page yet, so the host
          // answers it with the noindex fallback (get-found round 7's guard).
          : hub.slug === "second-chance" ? `<p><a href="/job-board-widget" rel="nofollow">${esc(cT("widget"))}</a></p>` : "";
        const sib = D.demandHubSiblings(hub).map((h) => `<a href="${h.path}">${esc(enT(D.demandHubKey(h, "h1"), D.DEMAND_HUB_EN[h.key].h1, {}))}</a>`).join(" · ");
        // The city pages that cleared their bar in this bake (get-found round 16).
        const hubCities = D.CITY_PAGES.filter((c) => cityIndexedPaths.has(c.path));
        const hubCitiesHtml = hubCities.length
          ? `<h2>${esc(enT(D.cityPageKey("byCity"), D.CITY_PAGE_EN.byCity, {}))}</h2>
          <p>${hubCities.map((c) => `<a href="${c.path}">${esc(enT(D.cityPageKey("h1"), D.CITY_PAGE_EN.h1, { place: `${c.metro.city}, ${c.metro.state}` }))}</a>`).join(" · ")}</p>`
          : "";
        // Round 20: this hub's city pairs that cleared their bar in this bake.
        const hubPairs = D.cityHubPagesOfHub(hub).filter((p) => cityHubIndexedPaths.has(p.path));
        const hubPairsHtml = hubPairs.length
          ? `<h2>${esc(enT(D.cityHubKey(hub, "byCity"), D.CITY_HUB_EN[hub.key].byCity, {}))}</h2>
          <p>${hubPairs.map((p) => `<a href="${p.path}">${esc(enT(D.cityHubKey(hub, "h1"), D.CITY_HUB_EN[hub.key].h1, { place: `${p.metro.city}, ${p.metro.state}` }))}</a>`).join(" · ")}</p>`
          : "";
        const h1 = wT("h1");
        write({
          path: hub.path,
          title: head.title,
          description: head.description,
          ...(state === "indexed" ? {} : { robots: "noindex, follow" }),
          headData: D.demandHubBakedScript({ path: hub.path, state, at: printable ? entry.at : null, read: printable ? { total: entry.total, atLeast: entry.atLeast === true, rows: entry.rows, coverage: typeof entry.coverage === "number" ? entry.coverage : null, coverageOn: typeof entry.coverageOn === "string" ? entry.coverageOn : null } : null, cities: hubCities.map((c) => c.path), cityHubs: hubPairs.map((p) => p.path) }),
          content: `
          ${breadcrumbNav([{ name: crumbBoard, href: "/jobs" }, { name: h1 }])}
          <h1>${esc(h1)}</h1>
          <p>${esc(lead)}</p>
          ${floorP}
          <p>${esc(wT("means", { checked: D.SECOND_CHANCE_LIST.checked }))}</p>
          ${coverageP}
          ${employersP}
          ${list}
          ${searchP}
          ${extraP}
          <h2>${esc(cT("other"))}</h2>
          <p>${sib}</p>
          ${hubPairsHtml}
          ${hubCitiesHtml}
        `,
          jsonLd: [
            ...(state === "indexed" ? [{
              "@context": "https://schema.org",
              "@type": "CollectionPage",
              name: h1,
              description: head.description,
              url: `${SITE}${hub.path}`,
              isPartOf: websiteRef(SITE),
            }] : []),
            breadcrumbLd([{ name: crumbBoard, path: "/jobs" }, { name: h1, path: hub.path }]),
          ],
        });
      }
      const waiting = D.DEMAND_HUBS.filter((h) => !armedHubs.includes(h)).map((h) => `${h.path} (${!D.demandHubRouteArmed(appSourceH, h) ? "not routed in src/App.tsx" : `waits on ${h.waitsOn}`})`);
      if (unfiltered.size) console.warn(`[prerender-seo] WARN demand hubs: the board answered without applying the filter for ${[...unfiltered].join(", ")}, so those pages list nothing and are noindex`);
      console.log(`[prerender-seo] demand hubs: ${armedHubs.length} written, ${statesH.indexed} indexed (at least ${D.DEMAND_HUB_MIN_OPENINGS} openings and ${D.DEMAND_HUB_MIN_ROWS} rows), ${statesH.thin} below the bar, ${statesH.stale} stale, ${statesH.uncounted} never counted, ${statesH.unfiltered} filter not applied (noindex, off the sitemap); read ${reads.size} of ${armedHubs.length} (${unread} unread${refusedBefore ? `, the board refused ${refusedBefore} with 429 earlier in this bake, so none was asked` : refused ? ", the board refused with 429 and the rest were not asked" : ""})${waiting.length ? `; NOT WRITTEN: ${waiting.join(", ")}` : ""}`);
    }

    // "JOBS IN <CITY>" (get-found round 16, 2026-12-31): /jobs/in/<city-st>
    // for each city of src/data/city-pages.ts, from the reads made above
    // (cityPageRun) and carried in the ledger for 7 days. A page is indexed
    // only when its count clears the bar (cityPageState); below it, stale,
    // uncounted, or "unfiltered" (the board did not confirm the place), its
    // file is noindex, off the sitemap and linked from no page. Each page links
    // the "<field> jobs in <city>" pages of its city and the other city pages
    // that cleared their bars in this bake, and an employer's own page only
    // when this bake indexes it (landerFor); any other employer link is the
    // live board's, rel=nofollow. The words are the main locale's
    // jobsPage.cityPage.* keys, the ones the React page prints.
    {
      const { armed, reads, order, unread, calls, refused, refusedBefore, states, unfiltered } = cityPageRun;
      const fmtC = (n) => Number(n).toLocaleString("en-US");
      const labelOf = (slug) => CATEGORY_LANDERS.find(([s]) => s === slug)?.[1] ?? slug;
      const cW = (leaf, vars = {}) => enT(D.cityPageKey(leaf), D.CITY_PAGE_EN[leaf], vars);
      const crumbBoard = enT("jobsPage.cityLanderCrumbBoard", "Job board", {});
      for (const city of armed ? D.CITY_PAGES : []) {
        const entry = cityPageCache[city.path] ?? null;
        const state = D.cityPageState(entry, TODAY);
        const place = `${city.metro.city}, ${city.metro.state}`;
        const v = { place, city: city.metro.city };
        const printable = state === "indexed" || state === "thin";
        const rows = printable ? entry.rows : [];
        const exact = printable ? D.cityCountText({ total: entry.total, atLeast: entry.atLeast === true }, fmtC) : null;
        const day = printable ? entry.at : null;
        const fields = printable && Array.isArray(entry.fields) ? entry.fields.filter((f) => f && typeof f.slug === "string" && typeof f.n === "number") : [];
        const fieldsOn = fields.length && typeof entry.fieldsOn === "string" ? entry.fieldsOn : null;
        // Only the pages that cleared their own bar in this bake.
        const pairs = D.cityFieldPairs(city).filter((p) => fieldCityIndexedPaths.has(p.path));
        const cities = D.cityPageSiblings(city).filter((c) => cityIndexedPaths.has(c.path));
        // The employers: a reviewed name, its own indexed page when it has one,
        // else the live board filtered to it (nofollow); a row without a board
        // token names no employer link.
        const employers = printable && Array.isArray(entry.employers)
          ? entry.employers.flatMap((e) => {
            if (!e || typeof e.token !== "string" || !e.token || typeof e.n !== "number") return [];
            const l = landerFor(e.token);
            const name = l?.name ?? (typeof e.name === "string" ? e.name : "");
            if (!name || D.isUnreviewedTenantName(e.token, name)) return [];
            return [{ name, n: e.n, href: l ? l.href : `/jobs?company=${encodeURIComponent(e.token)}`, follow: !!l }];
          })
          : [];
        // The title's claim: the floor itself, or the margined exact count (round 5's rule).
        const margined = state === "indexed" && !entry.atLeast ? plusClaim(entry.total, entry.total >= 1000 ? 100 : 10) : null;
        const head = D.cityBoardHead({
          place,
          t: enT,
          defaults: D.CITY_PAGE_EN,
          n: state === "indexed" ? (entry.atLeast ? exact : margined && !margined.startsWith("0+") ? margined : null) : null,
          exact: state === "indexed" ? exact : null,
          countsDay: state === "indexed" ? cW("counted", { day }) : null,
          fields: state === "indexed" ? fields.slice(0, 2).map((f) => labelOf(f.slug)) : null,
        });
        const rowLi = (r) => {
          const nm = D.postingEmployer({ id: r.id, token: r.token ?? null, company: r.company });
          const tok = r.token ?? D.postingPathParts(r.id)?.token ?? null;
          const employer = nm && !D.isUnreviewedTenantName(tok, nm) ? nm : "";
          const placeText = r.place ? D.postingText(r.place) : "";
          const tail = [employer, placeText].filter(Boolean).join(", ");
          const posted = r.postedOn ? ` · ${esc(cW("posted", { day: r.postedOn }))}` : "";
          return `<li><a href="${D.postingPagePath(r.id)}" rel="nofollow">${esc(D.postingText(r.title))}</a>${tail ? ` — ${esc(tail)}` : ""}${posted}</li>`;
        };
        const lead = state === "unfiltered"
          ? cW("unfiltered", v)
          : state === "indexed"
            ? cW("countLine", { ...v, exact, day })
            : state === "thin"
              ? cW("thin", { ...v, exact, day })
              : cW("uncounted", v);
        const floorP = printable && entry.atLeast ? `<p>${esc(cW("floor", { exact }))}</p>` : "";
        const towns = printable && Array.isArray(entry.towns) && entry.towns.length
          ? `<p>${esc(cW("towns", { ...v, towns: entry.towns.join(", ") }))}</p>`
          : "";
        // Round 17, the first suburb step: how the read's rows split between the
        // city and the towns the board searched with it (cityPlacesFrom).
        const places = printable && Array.isArray(entry.places) ? entry.places.filter((x) => x && typeof x.name === "string" && typeof x.n === "number") : [];
        const placesHtml = places.length >= 2
          ? `<h2>${esc(cW("places", { sampled: fmtC(typeof entry.sampled === "number" ? entry.sampled : rows.length) }))}</h2>
          <ul>${places.map((x) => `<li>${esc(cW("placeItem", { town: x.name, n: fmtC(x.n) }))}</li>`).join("")}</ul>`
          : "";
        const pairOf = (slug) => pairs.find((p) => p.field === slug) ?? null;
        const fieldsHtml = fields.length
          ? `<h2>${esc(cW("fields", v))}</h2>
          <ul>${fields.map((f) => {
            const pair = pairOf(f.slug);
            return `<li><a href="${esc(pair ? pair.path : D.cityFieldSearchHref(city, f.slug))}">${esc(cW("fieldItem", { category: labelOf(f.slug), exact: fmtC(f.n) }))}</a></li>`;
          }).join("")}</ul>
          ${fieldsOn ? `<p>${esc(cW("fieldsNote", { ...v, day: fieldsOn }))}</p>` : ""}`
          : printable && pairs.length
            ? `<h2>${esc(cW("fields", v))}</h2>
          <ul>${pairs.map((p) => `<li><a href="${p.path}">${esc(cW("fieldPage", { ...v, category: labelOf(p.field) }))}</a></li>`).join("")}</ul>`
            : "";
        const employersHtml = employers.length
          ? `<h2>${esc(cW("employers", { sampled: fmtC(typeof entry.sampled === "number" ? entry.sampled : rows.length) }))}</h2>
          <ul>${employers.map((e) => `<li><a href="${esc(e.href)}"${e.follow ? "" : ' rel="nofollow"'}>${esc(cW("employerItem", { name: e.name, n: fmtC(e.n) }))}</a></li>`).join("")}</ul>`
          : "";
        const list = rows.length
          ? `<h2>${esc(state === "indexed" ? cW("newest", { shown: fmtC(rows.length) }) : cW("matched"))}</h2>
          <ul>${rows.map(rowLi).join("")}</ul>`
          : "";
        const searchP = state !== "unfiltered"
          ? `<p><a href="${esc(D.cityPageSearchHref(city))}">${esc(state === "indexed" ? cW("seeAll", { exact }) : cW("search", v))}</a></p>`
          : "";
        // Round 19: this metro's town pages that cleared their own bar in this bake.
        const townsHere = D.townPagesOf(city).filter((t) => townIndexedPaths.has(t.path));
        const townsHtml = townsHere.length
          ? `<h2>${esc(enT(D.townPageKey("nearbyTowns"), D.TOWN_PAGE_EN.nearbyTowns, v))}</h2>
          <p>${townsHere.map((t) => `<a href="${t.path}">${esc(cW("h1", { place: `${t.metro.city}, ${t.metro.state}` }))}</a>`).join(" · ")}</p>`
          : "";
        // Round 20: this city's "<hub> jobs in <city>" pages that cleared their bar in this bake.
        const hubPairsHere = D.cityHubPagesOfCity(city).filter((p) => cityHubIndexedPaths.has(p.path));
        const hubPairsHtml = hubPairsHere.length
          ? `<h2>${esc(enT(D.cityHubCommonKey("waysIn"), D.CITY_HUB_COMMON_EN.waysIn, v))}</h2>
          <p>${hubPairsHere.map((p) => `<a href="${p.path}">${esc(enT(D.cityHubKey(p.hub, "h1"), D.CITY_HUB_EN[p.hub.key].h1, v))}</a>`).join(" · ")}</p>`
          : "";
        const citiesHtml = cities.length
          ? `<h2>${esc(cW("otherCities"))}</h2>
          <p>${cities.map((c) => `<a href="${c.path}">${esc(cW("h1", { place: `${c.metro.city}, ${c.metro.state}` }))}</a>`).join(" · ")}</p>`
          : "";
        const h1 = cW("h1", v);
        const crumb = cW("crumb", v);
        write({
          path: city.path,
          title: head.title,
          description: head.description,
          ...(state === "indexed" ? {} : { robots: "noindex, follow" }),
          // The read and the links this page prints, for the React page: on a
          // load of this file it prints the same read, state, day and links.
          headData: D.cityPageBakedScript({
            path: city.path,
            state,
            at: printable ? entry.at : null,
            read: printable ? { total: entry.total, atLeast: entry.atLeast === true, rows: entry.rows, towns: Array.isArray(entry.towns) ? entry.towns : [], places: places.length >= 2 ? places : [], employers: [], sampled: typeof entry.sampled === "number" ? entry.sampled : rows.length, fields: fields.length ? fields : null, fieldsOn } : null,
            pairs: pairs.map((p) => p.path),
            cities: cities.map((c) => c.path),
            employers,
            townPages: townsHere.map((t) => t.path),
            hubPages: hubPairsHere.map((p) => p.path),
          }),
          content: `
          ${breadcrumbNav([{ name: crumbBoard, href: "/jobs" }, { name: crumb }])}
          <h1>${esc(h1)}</h1>
          <p>${esc(lead)}</p>
          ${floorP}
          ${towns}
          ${placesHtml}
          ${fieldsHtml}
          ${employersHtml}
          ${list}
          ${searchP}
          ${hubPairsHtml}
          ${townsHtml}
          ${citiesHtml}
        `,
          jsonLd: [
            ...(state === "indexed" ? [{
              "@context": "https://schema.org",
              "@type": "CollectionPage",
              name: h1,
              description: head.description,
              url: `${SITE}${city.path}`,
              isPartOf: websiteRef(SITE),
            }] : []),
            breadcrumbLd([{ name: crumbBoard, path: "/jobs" }, { name: crumb, path: city.path }]),
          ],
        });
      }
      const neverCounted = armed ? D.CITY_PAGES.filter((c) => cityPageCache[c.path]?.triedAt && typeof cityPageCache[c.path]?.total !== "number").map((c) => c.path) : [];
      if (neverCounted.length) console.warn(`[prerender-seo] WARN city pages: ${neverCounted.length} asked and given no count (withheld, refused or timed out), so noindex: ${neverCounted.join(", ")}`);
      if (unfiltered.size) console.warn(`[prerender-seo] WARN city pages: the board did not confirm the place for ${[...unfiltered].join(", ")}, so those pages list nothing and are noindex`);
      console.log(`[prerender-seo] city pages: ${armed ? `${D.CITY_PAGES.length} written, ${states.indexed} indexed (at least ${D.CITY_PAGE_MIN_OPENINGS} openings and ${D.CITY_PAGE_MIN_ROWS} rows), ${states.thin} below the bar, ${states.stale} stale, ${states.uncounted} never counted, ${states.unfiltered} place not confirmed (noindex, off the sitemap); read ${reads.size} of ${order.length} asked in ${calls} board call(s) of ${D.CITY_PAGE_READS} (${unread} unread${refusedBefore ? `, the board refused ${refusedBefore} with 429 earlier in this bake, so none was asked` : refused ? ", the board refused with 429 and the rest were not asked" : ""})` : "NOT WRITTEN: src/App.tsx does not route CityJobs at /jobs/in/:city yet, so no read was made and the ledger's counts are carried unchanged"}`);
    }

    // "JOBS IN <TOWN>" (get-found round 19, 2026-12-31): /jobs/in/<metro>/<town>
    // for each town of src/data/town-pages.ts, from the reads made above
    // (townPageRun) and carried in the ledger for 7 days. Indexed only when
    // its own read clears the city bar, its metro's page is indexed in this
    // bake and at most TOWN_PAGE_MAX_SHARED of its rows are on that page
    // (townPageState); otherwise noindex, off the sitemap and linked from no
    // page. It links up to its metro's page and to the metro's other indexed
    // towns. The words are the city pages' jobsPage.cityPage.* keys and the
    // town's own jobsPage.townPage.* keys, the ones the React page prints.
    {
      const { armed, reads, order, unread, calls, refused, refusedBefore, states, unfiltered, stateOf } = townPageRun;
      const fmtT = (n) => Number(n).toLocaleString("en-US");
      const labelOf = (slug) => CATEGORY_LANDERS.find(([s]) => s === slug)?.[1] ?? slug;
      const cW = (leaf, vars = {}) => enT(D.cityPageKey(leaf), D.CITY_PAGE_EN[leaf], vars);
      const tW = (leaf, vars = {}) => enT(D.townPageKey(leaf), D.TOWN_PAGE_EN[leaf], vars);
      const crumbBoard = enT("jobsPage.cityLanderCrumbBoard", "Job board", {});
      for (const town of armed ? D.TOWN_PAGES : []) {
        const entry = townPageCache[town.path] ?? null;
        const state = stateOf.get(town.path) ?? "uncounted";
        const place = `${town.metro.city}, ${town.metro.state}`;
        const metroPlace = `${town.parent.metro.city}, ${town.parent.metro.state}`;
        const v = { place, city: town.parent.metro.city, metro: metroPlace };
        const printable = D.townPagePrintable(state);
        const rows = printable ? entry.rows : [];
        const exact = printable ? D.cityCountText({ total: entry.total, atLeast: entry.atLeast === true }, fmtT) : null;
        const day = printable ? entry.at : null;
        const fields = printable && Array.isArray(entry.fields) ? entry.fields.filter((f) => f && typeof f.slug === "string" && typeof f.n === "number") : [];
        const fieldsOn = fields.length && typeof entry.fieldsOn === "string" ? entry.fieldsOn : null;
        const zipNamed = printable && typeof entry.zipNamed === "number" && entry.zipNamed > 0 ? entry.zipNamed : 0;
        // Up to its metro (only when that page is indexed in this bake), and the metro's other indexed towns.
        const metroLinked = cityIndexedPaths.has(town.parent.path) ? town.parent : null;
        const siblings = D.townPageSiblings(town).filter((t) => townIndexedPaths.has(t.path));
        const employers = printable && Array.isArray(entry.employers)
          ? entry.employers.flatMap((e) => {
            if (!e || typeof e.token !== "string" || !e.token || typeof e.n !== "number") return [];
            const l = landerFor(e.token);
            const name = l?.name ?? (typeof e.name === "string" ? e.name : "");
            if (!name || D.isUnreviewedTenantName(e.token, name)) return [];
            return [{ name, n: e.n, href: l ? l.href : `/jobs?company=${encodeURIComponent(e.token)}`, follow: !!l }];
          })
          : [];
        const margined = state === "indexed" && !entry.atLeast ? plusClaim(entry.total, entry.total >= 1000 ? 100 : 10) : null;
        const head = D.cityBoardHead({
          place,
          t: enT,
          keys: "jobsPage.townPage",
          vars: { metro: metroPlace },
          defaults: D.TOWN_PAGE_EN,
          n: state === "indexed" ? (entry.atLeast ? exact : margined && !margined.startsWith("0+") ? margined : null) : null,
          exact: state === "indexed" ? exact : null,
          countsDay: state === "indexed" ? cW("counted", { day }) : null,
          fields: state === "indexed" ? fields.slice(0, 2).map((f) => labelOf(f.slug)) : null,
        });
        const rowLi = (r) => {
          const nm = D.postingEmployer({ id: r.id, token: r.token ?? null, company: r.company });
          const tok = r.token ?? D.postingPathParts(r.id)?.token ?? null;
          const employer = nm && !D.isUnreviewedTenantName(tok, nm) ? nm : "";
          const placeText = r.place ? D.postingText(r.place) : "";
          const tail = [employer, placeText].filter(Boolean).join(", ");
          const posted = r.postedOn ? ` · ${esc(cW("posted", { day: r.postedOn }))}` : "";
          return `<li><a href="${D.postingPagePath(r.id)}" rel="nofollow">${esc(D.postingText(r.title))}</a>${tail ? ` — ${esc(tail)}` : ""}${posted}</li>`;
        };
        const lead = state === "unfiltered"
          ? cW("unfiltered", v)
          : state === "indexed"
            ? cW("countLine", { ...v, exact, day })
            : printable
              ? cW("thin", { ...v, exact, day })
              : cW("uncounted", v);
        const floorP = printable && entry.atLeast ? `<p>${esc(cW("floor", { exact }))}</p>` : "";
        const zipP = zipNamed ? `<p>${esc(tW("zipNote", { ...v, n: fmtT(zipNamed) }))}</p>` : "";
        const sampled = printable ? (typeof entry.sampled === "number" ? entry.sampled : rows.length) : 0;
        const fieldsHtml = fields.length
          ? `<h2>${esc(cW("fields", v))}</h2>
          <ul>${fields.map((f) => `<li><a href="${esc(D.cityFieldSearchHref(town, f.slug))}" rel="nofollow">${esc(cW("fieldItem", { category: labelOf(f.slug), exact: fmtT(f.n) }))}</a></li>`).join("")}</ul>
          ${fieldsOn ? `<p>${esc(cW("fieldsNote", { ...v, day: fieldsOn }))}</p>` : ""}`
          : "";
        const employersHtml = employers.length
          ? `<h2>${esc(cW("employers", { sampled: fmtT(sampled) }))}</h2>
          <ul>${employers.map((e) => `<li><a href="${esc(e.href)}"${e.follow ? "" : ' rel="nofollow"'}>${esc(cW("employerItem", { name: e.name, n: fmtT(e.n) }))}</a></li>`).join("")}</ul>`
          : "";
        const list = rows.length
          ? `<h2>${esc(state === "indexed" ? cW("newest", { shown: fmtT(rows.length) }) : cW("matched"))}</h2>
          <ul>${rows.map(rowLi).join("")}</ul>`
          : "";
        const searchP = state !== "unfiltered"
          ? `<p><a href="${esc(D.cityPageSearchHref(town))}">${esc(state === "indexed" ? cW("seeAll", { exact }) : cW("search", v))}</a>${metroLinked ? ` · <a href="${metroLinked.path}">${esc(cW("allInCity", { place: metroPlace }))}</a>` : ""}</p>`
          : metroLinked ? `<p><a href="${metroLinked.path}">${esc(cW("allInCity", { place: metroPlace }))}</a></p>` : "";
        const siblingsHtml = siblings.length
          ? `<h2>${esc(tW("otherTowns", v))}</h2>
          <p>${siblings.map((t) => `<a href="${t.path}">${esc(cW("h1", { place: `${t.metro.city}, ${t.metro.state}` }))}</a>`).join(" · ")}</p>`
          : "";
        const h1 = cW("h1", v);
        const crumb = cW("crumb", v);
        const metroCrumb = cW("crumb", { place: metroPlace });
        const trail = [{ name: crumbBoard, href: "/jobs" }, ...(metroLinked ? [{ name: metroCrumb, href: metroLinked.path }] : []), { name: crumb }];
        write({
          path: town.path,
          title: head.title,
          description: head.description,
          ...(state === "indexed" ? {} : { robots: "noindex, follow" }),
          headData: D.townPageBakedScript({
            path: town.path,
            state,
            at: printable ? entry.at : null,
            read: printable ? { total: entry.total, atLeast: entry.atLeast === true, rows: entry.rows, towns: [], places: [], employers: [], sampled, fields: fields.length ? fields : null, fieldsOn, ...(zipNamed ? { zipNamed } : {}) } : null,
            metro: metroLinked ? metroLinked.path : null,
            towns: siblings.map((t) => t.path),
            employers,
          }),
          content: `
          ${breadcrumbNav(trail)}
          <h1>${esc(h1)}</h1>
          <p>${esc(lead)}</p>
          ${floorP}
          ${zipP}
          ${fieldsHtml}
          ${employersHtml}
          ${list}
          ${searchP}
          ${siblingsHtml}
        `,
          jsonLd: [
            ...(state === "indexed" ? [{
              "@context": "https://schema.org",
              "@type": "CollectionPage",
              name: h1,
              description: head.description,
              url: `${SITE}${town.path}`,
              isPartOf: websiteRef(SITE),
            }] : []),
            breadcrumbLd([{ name: crumbBoard, path: "/jobs" }, ...(metroLinked ? [{ name: metroCrumb, path: metroLinked.path }] : []), { name: crumb, path: town.path }]),
          ],
        });
      }
      if (unfiltered.size) console.warn(`[prerender-seo] WARN town pages: the board did not confirm the place for ${[...unfiltered].join(", ")}, so those pages list nothing and are noindex`);
      console.log(`[prerender-seo] town pages: ${armed ? `${D.TOWN_PAGES.length} written, ${states.indexed} indexed (the city bar on the town's own read, its metro's page indexed, at most ${Math.round(D.TOWN_PAGE_MAX_SHARED * 100)}% of its rows on that page), ${states.thin} below the bar, ${states.duplicate} too like their metro, ${states.unlinked} with their metro not indexed, ${states.stale} stale, ${states.uncounted} never counted, ${states.unfiltered} place not confirmed (noindex, off the sitemap); read ${reads.size} of ${order.length} asked in ${calls} board call(s) of ${D.TOWN_PAGE_READS} (${unread} unread${refusedBefore ? `, the board refused ${refusedBefore} with 429 earlier in this bake, so none was asked` : refused ? ", the board refused with 429 and the rest were not asked" : ""})` : "NOT WRITTEN: src/App.tsx does not route TownJobs at /jobs/in/:city/:town (or CityJobs at /jobs/in/:city) yet, so no read was made and the ledger's counts are carried unchanged"}`);
    }

    // "<HUB> JOBS IN <CITY>" (get-found round 20, 2026-12-31): /jobs/<hub>/<city>
    // for each pair of src/data/city-hub-pages.ts, from the reads made in the
    // demand hubs block (cityHubRun) and carried in the ledger for 7 days.
    // Indexed only when its own read clears its bar, its metro's city page and
    // its national hub are indexed in this bake and at most
    // CITY_HUB_MAX_SHARED of its rows are on either, or on a bigger pair of the
    // same city (cityHubStates); otherwise noindex, off the sitemap and linked
    // from no page. It links up to both, to the same city's other pairs and to
    // the same hub's other cities. The words are the city pages'
    // jobsPage.cityPage.* keys, the hub's jobsPage.hubs.<key>.means and its
    // own jobsPage.cityHubPage.<key>.* keys, the ones the React page prints.
    {
      const { armedPairs, reads, order, unread, calls, refused, refusedBefore, states, unfiltered, stateOf } = cityHubRun;
      const fmtP = (n) => Number(n).toLocaleString("en-US");
      const cW = (leaf, vars = {}) => enT(D.cityPageKey(leaf), D.CITY_PAGE_EN[leaf], vars);
      const crumbBoard = enT("jobsPage.cityLanderCrumbBoard", "Job board", {});
      for (const pair of armedPairs) {
        const hub = pair.hub;
        const en = D.CITY_HUB_EN[hub.key];
        const pW = (leaf, vars = {}) => enT(D.cityHubKey(hub, leaf), en[leaf], vars);
        const hW = (leaf, vars = {}) => enT(D.demandHubKey(hub, leaf), D.DEMAND_HUB_EN[hub.key][leaf], vars);
        const entry = cityHubCache[pair.path] ?? null;
        const state = stateOf.get(pair.path) ?? "uncounted";
        const place = `${pair.metro.city}, ${pair.metro.state}`;
        const v = { place, city: pair.metro.city };
        const printable = D.cityHubPagePrintable(state);
        const rows = printable ? entry.rows : [];
        const exact = printable ? D.cityCountText({ total: entry.total, atLeast: entry.atLeast === true }, fmtP) : null;
        const day = printable ? entry.at : null;
        // Up to its metro and its national hub (each only when indexed in this bake), across to the indexed pairs.
        const cityLinked = cityIndexedPaths.has(pair.city.path) ? pair.city : null;
        const hubLinked = D.demandHubState(demandHubCache[hub.path] ?? null, TODAY) === "indexed" ? hub : null;
        const sameCity = D.cityHubSameCity(pair).filter((x) => cityHubIndexedPaths.has(x.path));
        const sameHub = D.cityHubSameHub(pair).filter((x) => cityHubIndexedPaths.has(x.path));
        const employers = printable && Array.isArray(entry.employers)
          ? entry.employers.flatMap((e) => {
            if (!e || typeof e.token !== "string" || !e.token || typeof e.n !== "number") return [];
            const l = landerFor(e.token);
            const name = l?.name ?? (typeof e.name === "string" ? e.name : "");
            if (!name || D.isUnreviewedTenantName(e.token, name)) return [];
            return [{ name, n: e.n, href: l ? l.href : `/jobs?company=${encodeURIComponent(e.token)}`, follow: !!l }];
          })
          : [];
        const margined = state === "indexed" && !entry.atLeast ? plusClaim(entry.total, entry.total >= 1000 ? 100 : 10) : null;
        const head = D.cityBoardHead({
          place,
          t: enT,
          keys: `jobsPage.cityHubPage.${hub.key}`,
          defaults: { ...en, seoTitleFields: en.seoTitleCount },
          n: state === "indexed" ? (entry.atLeast ? exact : margined && !margined.startsWith("0+") ? margined : null) : null,
          exact: state === "indexed" ? exact : null,
          countsDay: state === "indexed" ? cW("counted", { day }) : null,
          fields: null,
        });
        const rowLi = (r) => {
          const nm = D.postingEmployer({ id: r.id, token: r.token ?? null, company: r.company });
          const tok = r.token ?? D.postingPathParts(r.id)?.token ?? null;
          const employer = nm && !D.isUnreviewedTenantName(tok, nm) ? nm : "";
          const placeText = r.place ? D.postingText(r.place) : "";
          const tail = [employer, placeText].filter(Boolean).join(", ");
          const posted = r.postedOn ? ` · ${esc(cW("posted", { day: r.postedOn }))}` : "";
          return `<li><a href="${D.postingPagePath(r.id)}" rel="nofollow">${esc(D.postingText(r.title))}</a>${tail ? ` — ${esc(tail)}` : ""}${posted}</li>`;
        };
        const lead = state === "unfiltered"
          ? enT(D.demandHubCommonKey("unfiltered"), D.DEMAND_HUB_COMMON_EN.unfiltered, {})
          : state === "indexed"
            ? pW("countLine", { ...v, exact, day })
            : printable
              ? enT(D.cityHubCommonKey("thin"), D.CITY_HUB_COMMON_EN.thin, { ...v, exact, day })
              : cW("uncounted", v);
        const floorP = printable && entry.atLeast ? `<p>${esc(cW("floor", { exact }))}</p>` : "";
        const towns = printable && Array.isArray(entry.towns) && entry.towns.length
          ? `<p>${esc(cW("towns", { ...v, towns: entry.towns.join(", ") }))}</p>`
          : "";
        // The hub's own sentence of what its filter means (second chance: the company's commitment, never a promise about one job).
        const meansP = `<p>${esc(hW("means", { checked: D.SECOND_CHANCE_LIST.checked }))}</p>`;
        const membersP = hub.slug === "second-chance" ? `<p>${esc(enT(D.demandHubCommonKey("employers"), D.DEMAND_HUB_COMMON_EN.employers, { names: D.SECOND_CHANCE_EMPLOYER_NAMES.join(", ") }))}</p>` : "";
        const sampled = printable ? (typeof entry.sampled === "number" ? entry.sampled : rows.length) : 0;
        const employersHtml = employers.length
          ? `<h2>${esc(cW("employers", { sampled: fmtP(sampled) }))}</h2>
          <ul>${employers.map((e) => `<li><a href="${esc(e.href)}"${e.follow ? "" : ' rel="nofollow"'}>${esc(cW("employerItem", { name: e.name, n: fmtP(e.n) }))}</a></li>`).join("")}</ul>`
          : "";
        const list = rows.length
          ? `<h2>${esc(state === "indexed" ? cW("newest", { shown: fmtP(rows.length) }) : cW("matched"))}</h2>
          <ul>${rows.map(rowLi).join("")}</ul>`
          : "";
        const ups = [
          ...(cityLinked ? [`<a href="${cityLinked.path}">${esc(cW("allInCity", { place }))}</a>`] : []),
          ...(hubLinked ? [`<a href="${hubLinked.path}">${esc(enT(D.cityHubCommonKey("allHub"), D.CITY_HUB_COMMON_EN.allHub, { hub: hW("h1") }))}</a>`] : []),
        ];
        const upsP = ups.length ? `<p>${ups.join(" · ")}</p>` : "";
        const sameCityHtml = sameCity.length
          ? `<h2>${esc(enT(D.cityHubCommonKey("waysIn"), D.CITY_HUB_COMMON_EN.waysIn, v))}</h2>
          <p>${sameCity.map((x) => `<a href="${x.path}">${esc(enT(D.cityHubKey(x.hub, "h1"), D.CITY_HUB_EN[x.hub.key].h1, v))}</a>`).join(" · ")}</p>`
          : "";
        const sameHubHtml = sameHub.length
          ? `<h2>${esc(pW("byCity"))}</h2>
          <p>${sameHub.map((x) => `<a href="${x.path}">${esc(pW("h1", { place: `${x.metro.city}, ${x.metro.state}` }))}</a>`).join(" · ")}</p>`
          : "";
        const h1 = pW("h1", v);
        const cityCrumb = cW("crumb", v);
        const trail = [{ name: crumbBoard, href: "/jobs" }, ...(cityLinked ? [{ name: cityCrumb, href: cityLinked.path }] : []), { name: h1 }];
        write({
          path: pair.path,
          title: head.title,
          description: head.description,
          ...(state === "indexed" ? {} : { robots: "noindex, follow" }),
          headData: D.cityHubPageBakedScript({
            path: pair.path,
            state,
            at: printable ? entry.at : null,
            read: printable ? { total: entry.total, atLeast: entry.atLeast === true, rows: entry.rows, towns: Array.isArray(entry.towns) ? entry.towns : [], places: [], employers: [], sampled, fields: null, fieldsOn: null } : null,
            city: cityLinked ? cityLinked.path : null,
            hub: hubLinked ? hubLinked.path : null,
            sameCity: sameCity.map((x) => x.path),
            sameHub: sameHub.map((x) => x.path),
            employers,
          }),
          content: `
          ${breadcrumbNav(trail)}
          <h1>${esc(h1)}</h1>
          <p>${esc(lead)}</p>
          ${floorP}
          ${meansP}
          ${membersP}
          ${towns}
          ${employersHtml}
          ${list}
          ${upsP}
          ${sameCityHtml}
          ${sameHubHtml}
        `,
          jsonLd: [
            ...(state === "indexed" ? [{
              "@context": "https://schema.org",
              "@type": "CollectionPage",
              name: h1,
              description: head.description,
              url: `${SITE}${pair.path}`,
              isPartOf: websiteRef(SITE),
            }] : []),
            breadcrumbLd([{ name: crumbBoard, path: "/jobs" }, ...(cityLinked ? [{ name: cityCrumb, path: cityLinked.path }] : []), { name: h1, path: pair.path }]),
          ],
        });
      }
      const waitingP = D.CITY_HUB_HUBS.filter((h) => !armedPairs.some((p) => p.hub === h)).map((h) => h.path);
      if (unfiltered.size) console.warn(`[prerender-seo] WARN city x hub pages: the board did not confirm the place or apply the filter for ${[...unfiltered].join(", ")}, so those pages list nothing and are noindex`);
      console.log(`[prerender-seo] city x hub pages: ${armedPairs.length} written, ${states.indexed} indexed (at least ${D.CITY_HUB_MIN_OPENINGS} openings here, ${D.CITY_HUB_MIN_ROWS} rows from ${D.CITY_HUB_MIN_EMPLOYERS} employers, the city page and the national hub indexed, at most ${Math.round(D.CITY_HUB_MAX_SHARED * 100)}% of rows on either or on a bigger pair of the city), ${states.thin} below the bar, ${states.duplicate} too like a page they sit under, ${states.unlinked} with their city or hub not indexed, ${states.stale} stale, ${states.uncounted} never counted, ${states.unfiltered} place or filter not confirmed (noindex, off the sitemap); read ${reads.size} of ${order.length} asked in ${calls} board call(s) of ${D.CITY_HUB_READS} (${unread} unread${refusedBefore ? `, the board refused ${refusedBefore} with 429 earlier in this bake, so none was asked` : refused ? ", the board refused with 429 and the rest were not asked" : ""})${waitingP.length ? `; NOT WRITTEN: ${waitingP.join(", ")} (no CityHubJobs route in src/App.tsx, the national hub or the city pages not written)` : ""}`);
    }

    // The field pages, now that the employer pages and the posting pages are known.
    writeFieldPages();

    // Main board page — the parent of the field landers. Without its own write()
    // it fell back to the homepage (scanner) meta, wasting the single most
    // important jobs URL. Board-specific title/description, live counts when the
    // build can reach the board — and NO figure otherwise. The old '3,000+'
    // fallback was an unsourced constant standing in for a measurement on
    // exactly the builds that could not take one; every count-bearing clause on
    // this page now drops out instead.
    {
      // PLUS-CLAIMS, not exact figures. This lander baked "608,082 openings /
      // 25,065 companies" into its title and description, and the board then
      // moved (it always moves) — by the 2026-08-17 incident's end both were
      // ~4% overstated in crawler-facing copy. An exact number that is only
      // true on build day is indistinguishable from a made-up one by the time
      // anyone reads it; the body text already says counts are measured at
      // build. Same margined plusClaim as the homepage, one honesty rule.
      // boardCompanies is null whenever the pass could not compute the
      // servable board count — plusClaim(null) is NaN, so the clause has to
      // come off rather than ride along as "NaN+ companies".
      // ONE BUILDER FOR THE HEAD (get-found round 4): board-heads.ts
      // jobsBoardHead. The TITLE keeps the margined claims; the DESCRIPTION and
      // the body's first sentence state the exact figures with their day, in
      // the same words (jobsBoardPhrase), as the field pages do: a dated figure
      // is not stale, it is dated (SEO-026). Round 1 found the description's
      // "26,000+" boards beside 28,623 on every field page from the same bake.
      const headArgs = {
        t: enT,
        n: boardTotal && !plusClaim(boardTotal, 50000).startsWith("0+") ? plusClaim(boardTotal, 50000) : null,
        boards: boardTotal && boardCompanies && !plusClaim(boardCompanies, 1000).startsWith("0+") ? plusClaim(boardCompanies, 1000) : null,
        exact: boardTotal ? fmt(boardTotal) : null,
        exactBoards: boardTotal && boardCompanies ? fmt(boardCompanies) : null,
        asOf: boardTotal ? BOARD_AS_OF : null,
      };
      const jobsHead = D.jobsBoardHead(headArgs);
      // The body's sentence carries the day in its own words below.
      const jobsPhrase = D.jobsBoardPhrase({ ...headArgs, asOf: null });
      write({
        path: "/jobs",
        title: jobsHead.title,
        description: jobsHead.description,
        content: `
          <h1>Live job board</h1>
          <p>${jobsPhrase[0].toUpperCase()}${jobsPhrase.slice(1)} (${esc(BOARD_AS_OF)}), ${BOARD_SOURCE_SENTENCE}. They come from ${D.SERVING_SOURCE_LIST}; applying happens on the employer's own site, and no dated posting older than 30 days stays on the board. Where a company states no date at all we can't judge the posting old, so we keep it and show no age rather than guess one. The counts were ${esc(COUNTS_BASIS)}; the board's own count refreshes periodically through the day.</p>
          <p>Browse by field: ${CATEGORY_LANDERS.map(([s, l]) => `<a href="/jobs/field/${s}">${l} jobs</a>`).join(" · ")}.</p>
          <p>Check any posting against your resume with the <a href="/resume-checker">free resume scan</a> before you spend an application on it, and save searches with a free account.</p>
          <p>Bring your own AI agent: every posting and every search on this board has a control that copies a prompt naming the posting's id, or the search's arguments, and our MCP server's URL — <a href="/agents">connect your agent</a>, then <a href="/agent">apply yourself with its help</a> on the employer's own site. A <code>/jobs?job=&lt;id&gt;</code> link's id is the argument the server's detail tools take.</p>
          ${postingIndexSection}
        `,
        jsonLd: [{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Live job board",
          description: `Live openings ${SOURCE_SENTENCE}; no dated posting older than 30 days.`,
          url: `${SITE}/jobs`,
          isPartOf: websiteRef(SITE),
        }],
      });
    }

    // The Ghost Job Index — the board's public transparency page.
    //
    // IT PUBLISHED NO NUMBER TO ANYONE WHO DOES NOT RUN JAVASCRIPT. Every
    // figure hydrated client-side, so this document — in the sitemap, and
    // named in llms.txt as the live slice of the dataset — was 1,334
    // characters of explainer and two digits, both of them in the phrase for
    // the freshness cap. The figures below come from the same cached RPCs the
    // React page reads, each with the sentence project_stat_provenance
    // requires: what it counts, when it was measured, how often it moves.
    {
      write({
        path: "/ghost-job-index",
        // B09 (DATE-09): the sitemap dates this page by the day its figures were measured, the Dataset's dateModified.
        ...(DATA_FIGURES.ghost.modified ? { lastmod: DATA_FIGURES.ghost.modified, lastmodExact: true } : {}),
        // GEO-1107-05: the brand in the title and the H1 ("Ghost Job Index"
        // is another site's name too), and the title's question answered in
        // the first sentence under the H1, from the page's own figures.
        title: "Resume Booster Ghost Job Index: how long postings stay up",
        description: DATA_FIGURES.ghost.desc ?? (RECHECK_FRESH
          ? "How many roles are open, how long postings stay up, how often they come down, and a daily re-check against employers' own systems."
          : `How many roles are open, how long postings stay up, how often they come down, and a re-check against employers' own systems, ${RECHECK_SCHEDULE}.`),
        content: `
          ${dataPageCrumbs("Ghost Job Index")}
          <h1>${esc(D.EN_LOCALE.ghostIndex.h1)}</h1>
          ${DATA_FIGURES.ghost.answer ? `<p class="text-lg mb-3" data-answer="" data-ghost-answer="">${DATA_FIGURES.ghost.answer}</p>` : ""}
          ${DATA_FIGURES.ghost.lead ?? ""}
          ${DATA_FIGURES.ghost.html}
          ${DATA_FIGURES.ghost.tail ?? ""}
          ${howToCite("Ghost Job Index", "/ghost-job-index", DATA_FIGURES.ghost.modified)}
          <p><a href="/jobs">Browse the live board</a> — or check any posting against your resume with the <a href="/resume-checker">free resume scan</a> first.</p>
          ${D.listingAgeHtml(D.LISTING_AGE_LATEST, D.DATA_STUDY_EN.dataStudy, { site: SITE })}
        `,
        jsonLd: [datasetLd({
          // Brand-qualified (SEO-028): "The Ghost Job Index" is another site's name too.
          name: "Resume Booster Ghost Job Index",
          windowDays: 90,
          variables: ["open roles", "employers with an open role", "median posting age (days, by the employer's stated date)", "closure events logged in 90 days", "median and 95th-percentile feed re-check age", `${RECHECK_FRESH ? "daily " : ""}re-check share still live, with sample size`],
          description: `A live measure of job-posting freshness computed from official company job boards: open roles, posting age by the employer's stated date, takedowns logged over 90 days (a takedown is never called a hire), and ${RECHECK_FRESH ? "a daily re-check of sampled postings against the employers' own systems" : `a re-check of sampled postings against the employers' own systems, ${RECHECK_SCHEDULE}`}.`,
          path: "/ghost-job-index",
          modified: DATA_FIGURES.ghost.modified,
        }),
        // The dated listing-age study (get found round 23): its own Dataset,
        // fixed to its stored reading, with the CSV as a free DataDownload.
        // Every edition keeps its Dataset (round 25): an earlier edition stays citable at its own anchor.
        ...D.LISTING_AGE_EDITIONS.map((e) => D.listingAgeDatasetLd(e, SITE, ORG_ID(SITE))),
        dataPageCrumbsLd("Ghost Job Index", "/ghost-job-index")],
      });
    }

    // GEO-4: every section the llms files name for this page has its own
    // baked H2; a section the bake stopped printing is said at the WARN tier.
    {
      const missing = ghostSectionsMissing(DATA_FIGURES.ghost.html);
      if (missing.length) console.warn(`[prerender-seo] WARN the llms files name Ghost Job Index sections the baked page does not print: ${missing.join("; ")} (GHOST_LLMS_SECTIONS)`);
    }

    // The Entry-Level Index — live ranking of who's hiring early-career.
    // Static shell like the Ghost Job Index; stats hydrate client-side.
    {
      write({
        path: "/entry-level-index",
        // B09 (DATE-09): the sitemap dates this page by the day its figures were measured, the Dataset's dateModified.
        ...(DATA_FIGURES.entry.modified ? { lastmod: DATA_FIGURES.entry.modified, lastmodExact: true } : {}),
        title: D.EN_LOCALE.entryLevelIndex.seoTitle,
        description: DATA_FIGURES.entry.desc ?? "Job boards ranked by the share of their open roles that are early-career, counted from the postings' own titles and stated requirements.",
        content: `
          ${dataPageCrumbs("Entry-Level Index")}
          <h1>${esc(D.EN_LOCALE.entryLevelIndex.h1)}</h1>
          ${DATA_FIGURES.entry.lead ?? ""}
          ${DATA_FIGURES.entry.html}
          ${DATA_FIGURES.entry.tail ?? ""}
          ${howToCite("Entry-Level Index", "/entry-level-index", DATA_FIGURES.entry.modified)}
          <p><a href="/jobs?experience=entry">Browse all entry-level openings</a>, check the <a href="/hiring-trends">weekly hiring trends</a>, or scan your resume against any posting with the <a href="/resume-checker">free resume scan</a>.</p>
          ${D.entryShareHtml(D.ENTRY_SHARE_LATEST, D.DATA_STUDY_EN.dataStudy, { site: SITE })}
        `,
        jsonLd: [datasetLd({
          name: "Resume Booster Entry-Level Index",
          windowDays: 30,
          variables: ["early-career openings", "early-career share of open postings", "job boards with an early-career opening", "early-career openings stating a remote work mode", "early-career openings by field"],
          description: "Early-career openings counted from official company job boards, by our classification of each posting's own title and stated requirements, with the job boards ranked by the share of their open roles that are early-career.",
          path: "/entry-level-index",
          modified: DATA_FIGURES.entry.modified,
        }),
        // The dated entry-level-share-by-field study (get found round 24): its
        // own Dataset, fixed to its stored reading, with the CSV as a free DataDownload.
        ...D.ENTRY_SHARE_EDITIONS.map((e) => D.entryShareDatasetLd(e, SITE, ORG_ID(SITE))),
        dataPageCrumbsLd("Entry-Level Index", "/entry-level-index")],
      });
    }

    // Weekly Hiring Trends — counted postings per week, trending fields.
    {
      const TRENDS_COPY = D.EN_LOCALE.hiringTrends;
      write({
        path: "/hiring-trends",
        // B09 (DATE-09): the sitemap dates this page by the day its figures were measured, the Dataset's dateModified.
        ...(DATA_FIGURES.trends.modified ? { lastmod: DATA_FIGURES.trends.modified, lastmodExact: true } : {}),
        title: TRENDS_COPY.seoTitle,
        description: DATA_FIGURES.trends.desc ?? "Roles employers dated each week, the fields they are in, and the closure events logged each week, counted from employers' own job boards.",
        // THE BROWSER'S PAGE, IN ITS WORDS (indexes round 4): the heading and
        // every sentence under it are the hiringTrends.* keys the React page
        // prints; the intro, the method and the links come with the figures.
        content: `
          ${dataPageCrumbs("Weekly Hiring Trends")}
          <h1>${esc(TRENDS_COPY.h1)}</h1>
          ${DATA_FIGURES.trends.html}
          ${howToCite("Weekly Hiring Trends", "/hiring-trends", DATA_FIGURES.trends.modified)}
        `,
        jsonLd: [datasetLd({
          name: "Resume Booster Weekly Hiring Trends",
          windowDays: 35,
          variables: ["roles employers dated each week", "closure events logged each week", "the remote share of each week's roles still listed", DATA_FIGURES.trends.fieldVariable ?? "new postings by field"],
          description: "Weekly hiring data computed from official company job boards: roles employers dated each week, the fields they are in, and the closure events logged each week, where a posting coming down is never called a hire.",
          path: "/hiring-trends",
          modified: DATA_FIGURES.trends.modified,
        }), dataPageCrumbsLd("Weekly Hiring Trends", "/hiring-trends")],
      });
    }

    // Pay Transparency Index — live ranking of fields/systems/employers by
    // stated-pay share. Static shell; stats hydrate client-side.
    {
      write({
        path: "/pay-transparency",
        // B09 (DATE-09): the sitemap dates this page by the day its figures were measured, the Dataset's dateModified.
        ...(DATA_FIGURES.pay.modified ? { lastmod: DATA_FIGURES.pay.modified, lastmodExact: true } : {}),
        title: "Pay Transparency Index — who actually states salaries?",
        description: DATA_FIGURES.pay.desc ?? "The share of postings that state pay, by field, hiring system and large job board, counted from the employers' own words; nothing modelled.",
        content: `
          ${dataPageCrumbs("Pay Transparency Index")}
          <h1>The Pay Transparency Index</h1>
          <p>Which employers actually state salaries? This page counts it: the share of postings whose own text or ATS compensation field states pay, ranked by field, by hiring system, and across large job boards, one row per board. Every figure is the company's verbatim words — never an estimate, never a modeled range.</p>
          <p>The same rules apply to work modes: a posting is tagged remote, hybrid, or on-site only when the employer's own ATS field or explicit posting text says so. Postings that don't say carry no tag — we show nothing rather than a guess.</p>
          ${DATA_FIGURES.pay.html}
          ${howToCite("Pay Transparency Index", "/pay-transparency", DATA_FIGURES.pay.modified)}
          <p>Placement on this page cannot be bought. Browse <a href="/jobs?mode=remote">remote roles</a>, check the <a href="/ghost-job-index">Ghost Job Index</a>, or license bulk data through the API at <a href="/data-api">Hiring Data &amp; API</a>.</p>
          ${D.payStudyHtml(D.PAY_STUDY_LATEST, D.DATA_STUDY_EN.dataStudy, { site: SITE })}
          ${D.payLawsHtml(D.PAY_LAWS_LATEST, D.DATA_STUDY_EN.dataStudy, { site: SITE })}
        `,
        jsonLd: [datasetLd({
          name: "Resume Booster Pay Transparency Index",
          windowDays: 30,
          variables: ["share of postings that state pay", "share of postings that state a work mode", "pay-stated share by field", "pay-stated share by hiring system", "pay-stated share by job board"],
          description: "The share of job postings that state pay, by field, by hiring system and across large job boards (one row per board), counted from the employers' own posting text and applicant-tracking fields; nothing estimated or modelled.",
          path: "/pay-transparency",
          modified: DATA_FIGURES.pay.modified,
        }),
        // The dated study edition (get found round 21): its own Dataset, fixed
        // to its stored reading, with the CSV as a free DataDownload.
        ...D.PAY_STUDY_EDITIONS.map((e) => D.payStudyDatasetLd(e, SITE, ORG_ID(SITE))),
        // The laws table (get found round 22): its own Dataset, fixed to its as-of day.
        ...D.PAY_LAWS_EDITIONS.map((e) => D.payLawsDatasetLd(e, SITE, ORG_ID(SITE))),
        dataPageCrumbsLd("Pay Transparency Index", "/pay-transparency")],
      });
    }

    // Hiring Data & API — the self-serve /v1 API first, the licensing tiers
    // after, in the order the page itself puts them. The copy below mirrors
    // the page's sections (hero, what is in it, "Query it yourself", access
    // tiers, cross-links); until 2026-09-15 the crawler read only the old
    // licensing pitch and never learned that a free key, /v1, or the MCP
    // server existed. The live stats hydrate client-side.
    {
      write({
        path: "/data-api",
        title: "Hiring Data & API — lifecycle-tracked job posting data",
        description: "A read-only JSON API over the live board: lifecycle-tracked postings from official company career sites, genuine takedowns vs re-listing, stated pay. Free keys.",
        content: `
          <h1>Hiring Data &amp; API</h1>
          <p>Most job data stops at "posted." Ours follows every posting to the end: when it closed, whether it was genuinely taken down or quietly re-listed under a new ID, and what the company itself said it paid. Everything is ${SOURCE_SENTENCE}, and ${RECHECK_FRESH ? "a daily sample is re-checked against them" : `a sample is re-checked against them, ${RECHECK_SCHEDULE}`}.</p>
          <p>The dataset contains zero jobseeker data: no job seeker's résumé or profile is in it, at any tier, and that data is not for sale. And no license, at any price, changes what the data says about any company — including the licensee.</p>
          <h2>Query it yourself</h2>
          <p>A read-only JSON API over the live board: free tier, self-serve, no card. Request a key on this page with an email address: we email that address a single-use link, and the key is shown once, on the page the link opens. Only its hash is stored. A free key meters at ${FREE_KEY_RATE_SENTENCE}. Send it as <code>Authorization: Bearer rb_live_…</code>.</p>
          <p>The API lives at <code>${esc(API_BASE)}</code>: every path below is relative to it, so a search is <code>GET ${esc(API_BASE)}/v1/jobs</code>. The addresses under resumebooster.work/v1 are pages that point here, not the API.</p>
          <ul>
            <li><code>GET /v1/jobs</code> — live postings, newest first; every result is still open in the employer's own feed and dated within the last 30 days. Filters for country, category, company, work mode, source system, experience band, department, pay basis and floor, posting date; paginate with <code>cursor=</code>, never a deep offset. <code>explain=1</code> names every filter that bound; <code>engine=ranked</code> (paid) swaps the title match for the site's full relevance engine.</li>
            <li><code>GET /v1/jobs/{id}</code> — one posting with its description; a 404 once the employer withdraws it, never a stale 200.</li>
            <li><code>GET /v1/jobs/{id}/application</code> — the employer's own application form for a live posting, where we read that hiring system's form: each question with who should answer it (the person, by default), cached for 24 hours. It never fills or submits anything; the person answers and presses submit on the employer's own site. Metered as one call.</li>
            <li><code>GET /v1/changes</code> — what opened and what closed since a timestamp, and for each close whether the role genuinely came down or was re-listed under a new id. Opened reaches back 30 days on any key; closed reaches back 72 hours on a free key and 180 days on a paid one, and leaves out batches our own collector flagged as a possible failed read unless you ask for them with <code>include_suspect=true</code>. Closures written before the collector began assessing its batches were never assessed: they carry <code>suspectBatch: null</code> and no walk filters them. Both lists are ordered oldest first and page on their own: follow <code>page.opened.nextCursor</code> as <code>opened_cursor</code> and <code>page.closed.nextCursor</code> as <code>closed_cursor</code> until <code>hasMore</code> is false. When a list carries <code>settledThrough</code> (<code>page.opened.settledThrough</code>, <code>page.closed.settledThrough</code>), it reads only up to that settled horizon, because a closure's row can be written minutes after the time it is stamped with; such a list also carries <code>resumeCursor</code>, and a reader resumes by sending it back as <code>opened_cursor</code> or <code>closed_cursor</code>, never by moving <code>since</code>. A response without them runs each list up to the moment it was read.</li>
            <li><code>GET /v1/companies</code> — employers ranked by open postings, from the same cached facet the board renders, with the as-of stamp and its basis.</li>
            <li><code>GET /v1/stats</code> — headline counts, the closure log, feed freshness (p50/p95/max minutes since each feed was last re-read) and per-system coverage, each figure with its own as-of and basis.</li>
            <li><code>GET /v1/usage</code> — your own consumption for the last 30 days and what is left of today's limits.</li>
            <li><code>POST /v1/fit</code> — ${esc(D.MCP_FIT_ALLOWANCE)}, counted together with <code>fit_resume</code> on the MCP server: a résumé in, the board's best matches out, scored with matched and missing terms; stores nothing.</li>
          </ul>
          <p>${esc(D.MCP_WITHHELD_NOTE)}</p>
          <p>Pointing an AI agent at this data instead of writing code? The same free keys work on the <a href="/agents">MCP server</a>, which serves the same board to Claude Code and any MCP client that can send a header, at <code>${esc(MCP_URL)}</code>.</p>
          <h2>Access beyond the free tier</h2>
          <p>Free for journalists with attribution, at cost for academic and nonprofit research, and custom-priced for commercial feeds — volume, history and bulk export. Every request gets a human reply.</p>
          <p>A live slice is already public: see the <a href="/ghost-job-index">Ghost Job Index</a>, <a href="/hiring-trends">Weekly Hiring Trends</a>, the <a href="/entry-level-index">Entry-Level Index</a> and the <a href="/pay-transparency">Pay Transparency Index</a>.</p>
        `,
        jsonLd: [{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: "Hiring Data & API",
          description: `A read-only JSON API at ${API_BASE}/v1 over the live board and the lifecycle-tracked dataset behind it: takedowns vs re-listing, stated pay, ${RECHECK_FRESH ? "daily audits" : `audits ${RECHECK_SCHEDULE}`}. Free self-serve keys; free for journalists with attribution.`,
          url: `${SITE}/data-api`,
          isPartOf: websiteRef(SITE),
        }],
      });
    }
  }

  // ---- /methodology, /trust, /freelance-boost, /affiliates ----
  // THE SAME BUG AS /pricing, FOUND AGAIN A YEAR LATER — and this time we were
  // the ones telling Google to index it.
  //
  // Audit 2026-08-15. All four are declared in sitemap.xml, so we actively
  // submit them for indexing. All four fell through to the homepage fallback,
  // which means a crawler fetching /trust received the HOMEPAGE's <title>,
  // <meta description>, og:title, og:description AND the homepage's rendered
  // body — byte-for-byte identical across all four URLs. Verified live against
  // a Googlebot user-agent before this fix: four sitemap URLs, one page.
  //
  // Three of them (/methodology, /trust, /freelance-boost) do carry a correct
  // <SEO> component, which is exactly what made this survive so long: open any
  // of them in a browser and the tab title is right, because React swapped it
  // after hydration. The served HTML — what a non-rendering crawler indexes,
  // and what every AI answer engine reads — was the homepage. A page whose SEO
  // is correct only after JavaScript runs is a page that is correct only for
  // the crawlers that needed no help.
  //
  // /affiliates had no <SEO> at all, so it was wrong in both renders.
  //
  // Titles and descriptions below are the pages' OWN strings, read from
  // en.json (methodologyPage.*, trustPage.*) and from the components' existing
  // <SEO> props — never freshly invented here. That is the whole failure mode
  // this file keeps hitting: a second copy of the truth that drifts from the
  // first. Where a page's copy is a literal in the component, it is quoted
  // verbatim rather than paraphrased.
  {
    const M = (D.EN_LOCALE && D.EN_LOCALE.methodologyPage) || {};
    const T = (D.EN_LOCALE && D.EN_LOCALE.trustPage) || {};
    // S4 / L4-05: every claim about the scorer is filled from the mirror of
    // its own constants (src/config/score-method.ts): the AI band, the four
    // audit parts and the systems the scan names. No "50+" anything.
    const methodVals = { band: D.SCORE_AI_BAND, count: D.SCAN_ATS_SYSTEMS.length };
    const fillM = (s) => fillCopy(s, methodVals, "methodologyPage");
    const steps = Object.fromEntries(Object.entries(M.steps || {}).map(([k, s]) => [k, { title: s.title, description: fillM(s.description) }]));
    const sec = T.security || {};
    // The /trust strings name their clocks as {{tempHours}}-style values, the
    // same ones the SPA interpolates from src/lib/resume-retention.ts, so a
    // crawler reads the numbers and never a placeholder.
    const clocks = {
      tempHours: D.TEMP_RESUME_HOURS,
      reportDays: D.REPORT_CACHE_DAYS,
      aiCacheHours: D.AI_CACHE_MAX_HOURS,
      analysisDays: D.SHARED_ANALYSIS_DAYS,
      email: D.PRIVACY_EMAIL,
      deleteLabel: D.EN_LOCALE?.success?.actions?.deleteData || "Delete My Data",
    };
    const fillClocks = (s) => String(s ?? "").replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (clocks[k] ?? m));
    const retention = T.retention || {};
    const retentionRows = Object.values(retention.rows || {});

    write({
      path: "/methodology",
      title: M.metaTitle || "Methodology — How Resume Booster Scores Resumes",
      description: M.metaDescription,
      // SEO-031: the breadcrumb only. The page's steps were also marked up as
      // a how-to entity, which Google no longer shows and which React's own
      // copy duplicated after hydration with different text.
      jsonLd: [
        breadcrumbLd([{ name: "Home", path: "/" }, { name: "Methodology", path: "/methodology" }]),
      ],
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "Methodology" }])}
        <h1 class="text-3xl font-bold mb-3">${esc(`${M.titlePrefix || "Our ATS Analysis"} ${M.titleHighlight || "Methodology"}`)}</h1>
        <p class="text-muted-foreground mb-8">${esc(fillM(M.heroSubtitle || ""))}</p>
        <section class="mb-8"><h2 class="text-xl font-bold mb-3">${esc(M.howAnalysisWorks || "How the analysis works")}</h2>
          <ol class="space-y-3">${Object.values(steps).map((s, i) => `<li class="rounded-xl border border-border bg-card p-4"><p class="text-sm font-semibold text-foreground mb-1">${i + 1}. ${esc(s.title)}</p><p class="text-xs text-muted-foreground">${esc(s.description)}</p></li>`).join("")}</ol>
        </section>
        <section class="mb-8"><h2 class="text-xl font-bold mb-2">${esc(M.scoreCalculatedTitle || "How your ATS score is calculated")}</h2>
          <p class="text-sm text-muted-foreground mb-3">${esc(fillM(M.scoreCalculatedSubtitle || ""))}</p>
          <ul class="space-y-2">${D.SCORE_AUDIT_PARTS.map((p) => `<li class="rounded-xl border border-border bg-card p-4"><p class="text-sm font-semibold text-foreground mb-1">${esc(M.audit?.[p.key]?.label ?? p.key)} — ${esc(fillCopy(M.pointsOf, { points: p.possible }, "methodologyPage"))}</p><p class="text-xs text-muted-foreground">${esc(M.audit?.[p.key]?.description ?? "")}</p></li>`).join("")}</ul>
        </section>
        <section class="mb-8"><h2 class="text-xl font-bold mb-2">${esc(M.atsPlatformsTitle || "ATS platforms we analyze against")}</h2>
          <p class="text-sm text-muted-foreground mb-3">${esc(fillM(M.atsPlatformsSubtitle || ""))}</p>
          <ul class="flex flex-wrap gap-2 text-sm">${D.SCAN_ATS_SYSTEMS.map((n) => `<li class="px-3 py-1 rounded-full border border-border">${esc(n)}</li>`).join("")}</ul>
        </section>
        ${cta("See it run on your own resume", "The full diagnostic — score with audit trail, parse checks, missing keywords — is free and needs no signup.", "Scan my resume free")}`,
    });

    write({
      path: "/trust",
      title: T.metaTitle || "Trust & Security — Resume Booster",
      description: T.metaDescription,
      jsonLd: [breadcrumbLd([{ name: "Home", path: "/" }, { name: "Trust & Security", path: "/trust" }])],
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "Trust & Security" }])}
        <h1 class="text-3xl font-bold mb-3">${esc(`${T.titlePrefix || "Your Resume Is"} ${T.titleHighlight || "Safe With Us"}`)}</h1>
        <p class="text-muted-foreground mb-8">${esc(T.heroSubtitle || "")}</p>
        <section class="mb-8"><h2 class="text-xl font-bold mb-3">${esc(T.protectDataTitle || "How we protect your data")}</h2>
          <div class="space-y-2">${Object.values(sec).map((s) => `<div class="rounded-xl border border-border bg-card p-4"><p class="text-sm font-semibold text-foreground mb-1">${esc(fillClocks(s.title))}</p><p class="text-xs text-muted-foreground">${esc(fillClocks(s.description))}</p></div>`).join("")}</div>
        </section>
        <section id="retention" class="mb-8"><h2 class="text-xl font-bold mb-2">${esc(retention.title || "What we keep, where, and for how long")}</h2>
          <p class="text-sm text-muted-foreground mb-3">${esc(retention.subtitle || "")}</p>
          <table class="w-full text-xs border border-border">
            <thead><tr><th class="text-left p-2">${esc(retention.colWhat || "What")}</th><th class="text-left p-2">${esc(retention.colWhere || "Where")}</th><th class="text-left p-2">${esc(retention.colHowLong || "How long")}</th></tr></thead>
            <tbody>${retentionRows.map((r) => `<tr class="border-t border-border"><th scope="row" class="text-left p-2 font-medium">${esc(fillClocks(r.what))}</th><td class="p-2 text-muted-foreground">${esc(fillClocks(r.where))}</td><td class="p-2 text-muted-foreground">${esc(fillClocks(r.howLong))}</td></tr>`).join("")}</tbody>
          </table>
          <p class="text-xs text-muted-foreground mt-2">${esc(fillClocks(retention.footnote || ""))}</p>
        </section>
        <section class="mb-8"><h2 class="text-xl font-bold mb-2">${esc(T.transparentScoringTitle || "Transparent scoring")}</h2>
          <p class="text-sm text-muted-foreground mb-3">${esc(T.transparentScoringSubtitle || "")}</p>
          <a href="/methodology" class="text-sm font-medium text-primary underline">${esc(T.viewMethodology || "View the methodology")}</a>
        </section>
        ${cta("Scan without an account", `No signup and no card — ${D.SCAN_FREE_PER_DAY} free scans a day (${D.SCAN_SIGNED_IN_PER_DAY} with a free account). The text is deleted after ${clocks.tempHours} hours, the report after ${clocks.reportDays} days.`, "Scan my resume free")}`,
    });

    // ---- /agent ----
    // THE ADDRESS STAYS; IT SAYS HOW TO APPLY NOW. /agent was the Apply
    // Agent's sales page (its price, its trial, the hiring systems it
    // submitted on). Owner decision 2026-10-11 (the apply pivot): applying
    // happens through the person's own AI. The page keeps its URL, its index
    // and its sitemap entry, names no price and no product, and offers one
    // path: applying yourself.
    //
    // NO "RETIRED" AND NO "WE STOPPED SELLING" YET (2026-10-18 review). This
    // publish (deployOrder 2) goes out before wave 4 (deployOrder 3), whose
    // frontend removes the plan's and the pass's sale paths (Pricing's agent
    // card, the pass page, AgentConnect's pass card) and whose checkouts
    // refuse them. Until then those pages still sell both, so a crawler page
    // saying they are retired and no longer sold would be false beside them.
    // Wave 4 restores the retirement sentences when its deploy lands
    // (docs/design-upgrade/README.md, deploy procedure step 3).
    write({
      path: "/agent",
      title: "Apply with your own AI: Claude, ChatGPT or Claude Code",
      description: "Search the board from your own AI and apply yourself on the employer's own site: you check every answer and you press submit.",
      jsonLd: [breadcrumbLd([{ name: "Home", path: "/" }, { name: "Apply with your own AI", path: "/agent" }])],
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "Apply with your own AI" }])}
        <h1 class="text-3xl font-bold mb-3">Apply with your own AI</h1>
        <p class="text-muted-foreground mb-8">${esc(APPLY_YOURSELF_LINE)}</p>
        <section class="mb-8"><h2 class="text-xl font-bold mb-3">How to connect it</h2>
          <p class="text-sm text-muted-foreground">Connecting your AI to the board is free and needs no account. The steps for Claude, ChatGPT and Claude Code are on <a href="/agents" class="text-primary">${esc(FOOTER_AGENTS_LABEL)}</a>; the board itself is at <a href="/jobs" class="text-primary">/jobs</a>.</p>
        </section>
        ${(() => {
          // APPLY-1107-12: the crawler copy carries the steps, the allowance
          // and the browser guidance the page shows, and names the tool that
          // reads the employer's form, off the mirror.
          const formTool = D.MCP_ANON_TOOLS.find((t) => t.tier === "read" && /application form/i.test(t.body));
          return `<section class="mb-8"><h2 class="text-xl font-bold mb-3">${esc(D.EN_LOCALE.agentConnect.applyTitle)}</h2>
            ${formTool ? `<p class="text-sm text-muted-foreground mb-3">In Claude or ChatGPT, ask your AI to use the <code>${esc(formTool.name)}</code> tool on a posting: ${esc(formTool.body)}</p>` : ""}
            ${D.applyYourselfBakeHtml(D.EN_LOCALE.agentConnect)}
          </section>`;
        })()}
        ${cta("Check your resume first", "See how your resume reads to an applicant-tracking system before you apply anywhere: free, no signup.", "Scan my resume free")}`,
    });

    // ---- /agents: the MCP server's human page ----
    // Measured 2026-09-15 with a Googlebot user-agent: /agents served the
    // homepage shell — not prerendered, not in the sitemap, absent from
    // llms.txt — while the SPA version listed six tools against a server
    // registering eleven. Everything countable below is rendered from the
    // same mirrors the page itself reads: D.MCP_TOOLS (pinned to the
    // server's registration by the-page-says-six-and-the-server-says-eleven
    // guard), D.MCP_PAGE_HOSTS and their `steps` builders (the switchboard:
    // the page shows one tile's steps after a pick; a crawler sees every
    // tile's panel open, so an agent reading this page finds every step the
    // page has — the tiles are the owner's three, and the GitHub line under
    // them, D.MCP_OTHER_AGENTS_LINE, sends every other host to the install
    // repo's README exactly as the page does), the "Which hosts can reach
    // which tools" disclosure over the FULL D.MCP_HOSTS (the server's reach,
    // not a seeker's choice), the
    // troubleshooting rows (pinned to the server's own strings), the
    // sendable-vendor mirror (pinned to the Deno list), and the board's own
    // total through plusClaim. Nothing is typed. The sign-in sentence baked
    // here is the STATE-NEUTRAL one — true whether the server's sign-in
    // service is on or off — because a bake cannot know today's state; the
    // page reads it at runtime off the server's initialize result.
    //
    // EVERY CONST IS DECLARED BEFORE THE FIRST SYNCHRONOUS READ OF IT. On
    // 2026-09-16 two of these sat below the sentence that read them; the
    // read hit the temporal dead zone, the never-throw policy shipped every
    // later page as the homepage shell, and the publish was green.
    // src/test/a-const-read-before-its-line-is-a-page-that-never-renders
    // parses this file; src/test/which-agent-do-you-use.test.tsx EXECUTES
    // this block and reads the page it writes.
    {
      const envText3 = (() => { try { return readFileSync(join(root, ".env"), "utf8"); } catch { return ""; } })();
      const supaUrl3 = process.env.VITE_SUPABASE_URL
        || (envText3.match(/^VITE_SUPABASE_URL=(.*)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, "");
      // THE ADDRESS BOTH llms FILES PRINT (SEO-014): MCP_URL, declared at the
      // top of the bake, so /agents and the llms files cannot disagree.
      const mcpUrl = typeof MCP_URL === "string" && MCP_URL ? MCP_URL : supaUrl3 ? `${supaUrl3}/functions/v1/agent-mcp` : null;
      const h = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const badge = D.MCP_TIER_BADGE;
      const codes = (arr) => arr.map((t) => `<code>${t.name}</code>`).join(", ");
      // THE COUNT IS WHAT THE AI CAN REACH (CJ-11, GEO-1107-03): the
      // homepage's figure, from the same read (get_board_vendor_counts) and
      // the same subtraction (aiReach), exact and dated, never the whole
      // board floored up. An unread board prints no figure at all.
      const reach3 = BOARD_VENDOR && VENDOR_TOTAL !== null && VENDOR_STAMP ? D.aiReach(BOARD_VENDOR.counts, VENDOR_TOTAL) : null;
      const reachCount = reach3 ? D.fmtCount(reach3.searchable, { lng: "en" }) : null;
      const countClause = reach3 ? `${reachCount} live postings (counted ${VENDOR_STAMP.date})` : "the live postings";
      const AC = (D.EN_LOCALE && D.EN_LOCALE.agentConnect) || {};
      const fillAC = (key, vals) => {
        const s = AC[key];
        if (typeof s !== "string" || !s) throw new Error(`[prerender-seo] /agents: agentConnect.${key} is missing`);
        return s.replace(/\{\{(\w+)\}\}/g, (_m, k) => {
          if (!(k in vals)) throw new Error(`[prerender-seo] /agents: agentConnect.${key} has no value for {{${k}}}`);
          return String(vals[k]);
        });
      };
      const reachLine = reach3
        ? fillAC("reachLine", { searchable: reachCount, total: D.fmtCount(VENDOR_TOTAL, { lng: "en" }), names: D.homeAndList(reach3.names, "en"), withheld: D.fmtCount(reach3.withheld, { lng: "en" }), date: VENDOR_STAMP.date, time: VENDOR_STAMP.time })
        : "";
      // NOTHING RETIRED IS BAKED (the apply pivot, 2026-10-11). The server-side
      // agent, its plan and its pass are retired; applying is the person's own,
      // on the employer's site, with their AI's help. The mirror below
      // (src/config/mcp-tools.ts) describes what the server registers, so the
      // crawler copy takes the retired clauses out of each mirror string and
      // leaves out a tool, prompt or troubleshooting row whose purpose was the
      // retired agent. DECLARED HERE, inside the block: the guard executes this
      // block alone (which-agent-do-you-use.test.tsx).
      const RETIRED_CLAUSES = [
        /\s*[;,]?\s*an Agent Pass raises the limit for its hours/gi,
        /\s*[—–-]\s*and a live pass\b/gi,
        /,?\s*or a live (?:Agent )?pass\b/gi,
        /,?\s*or \/agents\/pass\b/gi,
        /,?\s*and the pass if the account holds one/gi,
      ];
      const RETIRED_MENTION = /\bapply agent\b|\bagent plan\b|\bagent pass\b|\blive pass\b|\bthe pass\b|\/agents\/pass|\bmandate\b|\brequests? (?:one |an )?applications?\b|\bsubmit/i;
      const scrubRetired = (text) => {
        let s = String(text ?? "");
        for (const re of RETIRED_CLAUSES) s = s.replace(re, "");
        return s.split(/(?<=[.!?])\s+/).filter((x) => x && !RETIRED_MENTION.test(x)).join(" ").trim();
      };
      const firstSentence = (text) => String(text ?? "").split(/(?<=[.!?])\s+/)[0];
      const toolKept = (t) => t.tier !== "apply" && !RETIRED_MENTION.test(firstSentence(t.body));
      const keptTools = D.MCP_TOOLS.filter(toolKept);
      const keptPrompts = D.MCP_PROMPTS.filter((p) => !RETIRED_MENTION.test(p.title ?? "") && scrubRetired(p.body));
      // THIS PAGE NAMES ONLY CLAUDE, CHATGPT AND CLAUDE CODE (owner,
      // 2026-09-18; R7a). It named Cursor, VS Code and Cline in its GitHub
      // line, a troubleshooting row and the reach list; the IDE hosts live in
      // the install repository's README. DECLARED HERE, inside the block (the
      // guard executes this block alone).
      const IDE_HOST = /\b(?:Cursor|VS Code|Visual Studio Code|Cline|Windsurf|Zed|Gemini CLI|Codex CLI)\b|More…/;
      const seekerHosts = D.MCP_HOSTS.filter((x) => x.page);
      const keptTrouble = D.MCP_TROUBLESHOOTING
        // Every reader's fix (troubleFix "all"): the crawler copy is no one app's.
        .map((r) => ({ ...r, see: scrubRetired(r.see), why: scrubRetired(r.why), fix: scrubRetired(D.troubleFix(r, "all")) }))
        .filter((r) => r.see && r.why && r.fix && !IDE_HOST.test(`${r.see} ${r.why} ${r.fix}`));
      // The joiner the mirror exports: commas and one final "and", and
      // semicolons when an item carries its own "and" — never "and … and".
      const andList = D.andList;
      const withHeader = andList(seekerHosts.filter((x) => x.header).map((x) => x.name));
      const withSignIn = andList(seekerHosts.filter((x) => !x.header && x.oauth).map((x) => x.name));
      const withoutHeader = andList(seekerHosts.filter((x) => !x.header && !x.oauth).map((x) => x.name));
      // The unkeyed tier: names and caps from the same mirror the server's
      // constants are pinned to (a-first-call-with-no-key guard), never typed.
      // DECLARED BEFORE THE TWO SENTENCES THAT READ THEM (the 2026-09-16 bake).
      const unkeyedNames = codes(D.MCP_ANON_TOOLS.filter(toolKept));
      const unkeyedCaps = `${D.MCP_ANON_CAPS.perAddressPerDay} calls a day for each internet connection an app calls from (from ChatGPT, ${D.MCP_ANON_CAPS.chatgptPerPerson} for each person ChatGPT's call names; from Claude, a shared pool of ${D.MCP_ANON_CAPS.hostPoolPerDay.toLocaleString("en-US")} first), search capped at ${D.MCP_ANON_CAPS.searchRows} rows`;
      const signInSentence = withSignIn
        ? ` From ${h(withSignIn)}: a sign-in instead of a key, while the server's sign-in service is on — the call then runs on your own account key (the same row and quota a pasted key would use); before sign-in, or while it is off, the unkeyed tools — ${unkeyedNames} — still answer, ${unkeyedCaps}.`
        : "";
      const unkeyedOnlySentence = withoutHeader
        ? ` From ${h(withoutHeader)}: the unkeyed tools only, under the same caps — there is no field for the key and no sign-in.`
        : "";
      const hostBadge = (x) => (x.header ? "reaches every tool" : x.oauth ? "sign in when needed" : "unkeyed tools only");
      const paidSentence = D.MCP_PAID_TOOLS.length
        ? ` ${codes(D.MCP_PAID_TOOLS)} ${D.MCP_PAID_TOOLS.length === 1 ? "gives" : "give"} ${h(D.MCP_FIT_ALLOWANCE)}, counted together with <code>POST /v1/fit</code> on the data API.`
        : "";
      // The steps, rendered through the same inline parser the page uses:
      // **label** → <strong>, `code` → <code>, everything else escaped.
      const inline = (text) => D.stepSegments(String(text)).map((s) =>
        s.kind === "strong" ? `<strong class="text-foreground">${h(s.value)}</strong>` : s.kind === "code" ? `<code>${h(s.value)}</code>` : h(s.value)).join("");
      const stepsHtml = (steps) => `<ol class="list-decimal pl-5 space-y-2">${steps.map((s) =>
        `<li class="text-sm text-muted-foreground">${inline(s.text)}${s.copy !== undefined ? `<pre class="text-xs overflow-x-auto p-2 rounded bg-muted whitespace-pre-wrap"><code>${h(s.copy)}</code></pre>` : ""}${s.note ? `<p class="text-xs">${inline(s.note)}</p>` : ""}</li>`).join("")}</ol>`;
      // Keyless, always: the bake never holds a key, so every keyed block
      // renders its empty export line and the "paste your key" sentence.
      const ctx = { url: mcpUrl || "https://<the server address on /agents>" };
      const deeplinksHtml = (host) => (host.deeplinks ? `<p class="my-2">${host.deeplinks(ctx).map((l) => `<a href="${h(l.href)}" class="inline-block px-3 py-1.5 mr-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold">${h(l.label)}</a>`).join("")}</p>` : "");
      const keyedHtml = (owner) => (owner.keyed ? `<h4 class="text-sm font-semibold mt-3 mb-1">${h(owner.keyed.title)}</h4>${stepsHtml(owner.keyed.steps(ctx))}` : "");
      // The one long-tail block the page keeps: the prose fallback for any agent.
      const moreBlock = (m) => `<div class="mt-4"><h4 class="font-semibold mb-1">${h(m.name)}${m.caveat ? ` <span class="text-xs font-normal text-muted-foreground">(${h(m.caveat)})</span>` : ""}</h4>${stepsHtml(m.steps(ctx))}${keyedHtml(m)}</div>`;
      const copyThePromptHtml = D.MCP_COPY_THE_PROMPT ? moreBlock(D.MCP_COPY_THE_PROMPT) : "";
      // What a panel says before its steps (CJ-01, CJ-03, PLT-1107-11), in
      // the page's own English strings: the vendor's plan rule quoted with its
      // link and date and the way in for a reader it shuts out, where a phone
      // user adds it, and that Claude Code already has a Claude connector.
      const readOn = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
      const tagLinks = (text, links) => h(text).replace(/&lt;(\w+)&gt;(.*?)&lt;\/\1&gt;/g, (_m, tag, inner) => (links[tag] ? `<a href="${links[tag]}" class="text-primary underline">${inner}</a>` : inner));
      const hostNotes = (host) => [
        host.planRule ? `<p class="text-sm text-muted-foreground mb-2">${tagLinks(fillAC("chatgptPlanRule", { date: readOn(host.planRule.read), quote: host.planRule.quote }), { rule: h(host.planRule.url), claude: "#claude" })}</p>` : "",
        host.phone ? `<p class="text-sm text-muted-foreground mb-2">${h(fillAC("phoneNote", { site: host.phone.site, app: host.phone.app }))}</p>` : "",
        host.fromClaude ? `<p class="text-sm text-muted-foreground mb-2">${h(fillAC("claudeConnectorCarriesOver", { name: D.MCP_CONNECTOR_NAME }))}</p>` : "",
      ].filter(Boolean).join("\n            ");
      // THE ONE-STEP LINK, PLAIN, ABOVE THE MANUAL STEPS (SEO audit
      // 2026-11-18, GEO-12; owner yes): a crawler and an answer engine read
      // only these bytes, and they gave the manual steps alone. The steps stay.
      const addToClaudeHtml = (host) => (host.id === "claude" ? addToClaudeLinkHtml({ live: D.MCP_ADD_TO_CLAUDE_LIVE, href: mcpUrl ? D.claudeInstallLink(mcpUrl) : null, name: D.MCP_CONNECTOR_NAME, esc: h }) : "");
      const hostPanel = (host) => `
          <section id="${host.id}" class="mb-8 p-4 rounded-2xl border border-border">
            <h3 class="text-lg font-semibold mb-2">${h(host.name)}${host.small ? ` <span class="text-sm font-normal text-muted-foreground">— ${h(host.small)}</span>` : ""}</h3>
            ${addToClaudeHtml(host)}
            ${deeplinksHtml(host)}
            ${hostNotes(host)}
            ${stepsHtml(host.steps(ctx))}
            <p class="text-sm text-muted-foreground mt-3">${inline(D.MCP_SIGN_IN_NEUTRAL)}</p>
            <p class="text-sm mt-2"><strong class="text-foreground">How you know it worked:</strong> ${inline(host.verify)}</p>
            <p class="text-xs text-muted-foreground mt-2">${inline(D.MCP_NEEDS_ACCOUNT_LINE)}</p>
            <p class="text-xs text-muted-foreground mt-2">${h(host.allowance ?? D.MCP_ADDRESS_GLOSS)}</p>
            ${keyedHtml(host)}
          </section>`;
      // THE TILES: the page hosts only, in the mirror's order; then the one
      // line for everyone else, its names and its link off the mirror.
      const hostButtons = D.MCP_PAGE_HOSTS.map((x) => `<a href="#${x.id}" class="block p-3 rounded-2xl border border-border"><span class="block font-semibold text-foreground">${h(x.name)}</span>${x.small ? `<span class="block text-xs text-muted-foreground">${h(x.small)}</span>` : ""}</a>`).join("");
      // The one line for every other app, naming none of them (R7a); the link
      // is the mirror's, the install repository.
      const otherAgentsLine = `<p class="text-sm text-muted-foreground text-center mb-6">Using a different app? Setup for other apps is in <a href="${h(D.MCP_OTHER_AGENTS_LINE.href)}">the install repository on GitHub →</a></p>`;
      const whenLabel = (r) => (r.when === "on" ? " (while sign-in is on)" : r.when === "off" ? " (while sign-in is off)" : "");
      const troubleRows = keptTrouble.map((r) => `<tr class="border-b border-border align-top"><td class="py-2 pr-3 text-foreground">${inline(r.see)}${whenLabel(r)}</td><td class="py-2 pr-3 text-muted-foreground">${inline(r.why)}</td><td class="py-2 text-muted-foreground">${inline(r.fix)}</td></tr>`).join("");
      write({
        path: "/agents",
        title: "Connect Your Agent — MCP Server for the Live Job Board",
        // Inside the snippet budget with its date (OBS-2, SEO-026); spelled
        // inline, because the guard runs this block alone.
        description: [
          // FREE ON OUR SIDE, as the homepage says it: ChatGPT Free cannot
          // add the server (the ChatGPT tile quotes OpenAI), so no bare "free".
          `Connect Claude, ChatGPT or Claude Code to ${countClause} from employers' own hiring systems, free on our side; apply yourself on the employer's site.`,
          `Connect Claude, ChatGPT or Claude Code to ${countClause} from employers' own hiring systems, free on our side.`,
        ].find((d) => d.length <= 160) ?? `Connect Claude, ChatGPT or Claude Code to the live job board, free on our side.`,
        jsonLd: [
          breadcrumbLd([{ name: "Home", path: "/" }, { name: "Connect your agent", path: "/agents" }]),
          // THE MCP SERVER AS SOFTWARE (SEO-011a): /agents carried only a
          // WebSite and a BreadcrumbList. The install repository and the
          // registry entry describe the software, so they are its sameAs, not
          // the Organization's.
          {
            "@context": "https://schema.org",
            "@type": "SoftwareApplication",
            "@id": `${SITE}/agents#mcp-server`,
            name: "Resume Booster job board MCP server",
            alternateName: "work.resumebooster/jobs",
            applicationCategory: "DeveloperApplication",
            operatingSystem: "Any MCP client (remote server, Streamable HTTP)",
            url: `${SITE}/agents`,
            ...(mcpUrl ? { installUrl: mcpUrl } : {}),
            description: `A remote MCP server over the live job board: search and read tools for ${countClause}, free to start with no key.`,
            // Google's software-app result asks for an offer; the server is
            // free to start (the keyless allowance). No rating is claimed: none
            // exists that could be stated honestly.
            offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
            publisher: { "@id": `${SITE}/#org` },
            // GEO-1107-07: the registry ENTRY (its canonical server page),
            // not a search over the registry, beside the install repository.
            sameAs: [D.MCP_INSTALL_REPO_URL, D.MCP_REGISTRY_ENTRY_URL],
          },
        ],
        content: `
          ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "Connect your agent" }])}
          <h1 class="text-3xl font-bold mb-3">Your AI agent can use this job board directly</h1>
          <p class="text-muted-foreground mb-8">Search ${countClause} from employers' own hiring systems, read full postings and check a shortlist is still open, from the AI you already use. ${h(APPLY_YOURSELF_LINE)} <a href="/agent" class="text-primary underline">How applying with your own AI works</a>. The server is listed in the official MCP registry as <code>work.resumebooster/jobs</code>.</p>
          ${reachLine ? `<p class="text-sm text-muted-foreground -mt-6 mb-8"><time datetime="${VENDOR_STAMP.iso}">${h(reachLine)}</time></p>` : ""}
          <section class="mb-8"><h2 class="text-xl font-bold mb-2">Which agent do you use?</h2>
            <p class="text-sm text-muted-foreground mb-3">Pick one. You will see only the steps for that app.</p>
            <div class="grid grid-cols-2 md:grid-cols-3 gap-3 mb-3">${hostButtons}</div>
            ${otherAgentsLine}
            ${D.MCP_PAGE_HOSTS.map(hostPanel).join("")}
          </section>
          <section class="mb-8"><h2 class="text-xl font-bold mb-2">Test the server</h2>
            <p class="text-sm text-muted-foreground">On the live page, a button asks the server what it is, lists its tools and prompts, and runs one search for "${h(D.MCP_TEST_QUERY)}" with no key — one of your ${D.MCP_ANON_CAPS.perAddressPerDay} free calls for today — and prints the answer in words, including whether sign-in for the chat apps is switched on. The first of those four calls, as a curl line:</p>
            <pre class="text-xs overflow-x-auto p-2 rounded bg-muted whitespace-pre-wrap"><code>${h(D.curlInitialize(ctx.url))}</code></pre>
          </section>
          ${copyThePromptHtml ? `<section class="mb-8">${copyThePromptHtml}</section>` : ""}
          <section class="mb-8"><h2 class="text-xl font-bold mb-3">If it does not work</h2>
            <p class="text-sm text-muted-foreground mb-2">Each row quotes what the server or your app actually says.</p>
            <div class="overflow-x-auto"><table class="w-full text-sm text-left"><thead><tr class="text-xs text-muted-foreground border-b border-border"><th class="py-2 pr-3">What you see</th><th class="py-2 pr-3">Why</th><th class="py-2">What to do</th></tr></thead><tbody>${troubleRows}</tbody></table></div>
          </section>
          <h2 class="text-xl font-bold mb-3">For developers</h2>
          <section class="mb-8"><h2 class="text-xl font-bold mb-3">The server address</h2>
            ${mcpUrl ? `<p class="text-sm mb-2"><code>${h(mcpUrl)}</code></p>` : ""}
            <p class="text-sm text-muted-foreground">${h(D.MCP_SERVER_ADDRESS_NOTE)} Streamable HTTP transport, stateless, POST only. Tool discovery (initialize, tools/list) works with no key, so an agent can see what is here before anyone mints anything. ${unkeyedNames} answer with no key at all — ${unkeyedCaps}, each answer saying how many are left. Every other tool call needs a credential — the key as <code>Authorization: Bearer rb_live_…</code>, or the sign-in a chat host performs for you while the server's sign-in service is on; the live page's Test the server button prints today's state, and the initialize result carries it under <code>_meta["${h(D.MCP_SIGN_IN_META_KEY)}"].state</code>.</p>
            <p class="text-sm text-muted-foreground mt-2">${h(D.MCP_WITHHELD_NOTE)}</p>
          </section>
          <section class="mb-8"><h2 class="text-xl font-bold mb-3">Two kinds of key</h2>
            <p class="text-sm text-muted-foreground mb-2">Read tools — ${codes(D.MCP_READ_TOOLS.filter(toolKept))} — work with any free API key from <a href="/data-api">Hiring Data &amp; API</a>: no account, no card.${paidSentence}</p>
            <p class="text-sm text-muted-foreground">Read-only keys stay read-only by design. A free key meters at ${FREE_KEY_RATE_SENTENCE}.</p>
          </section>
          <section class="mb-8"><h2 class="text-xl font-bold mb-3">Which hosts can reach which tools</h2>
            <p class="text-sm text-muted-foreground mb-2">Every keyed tool call carries a credential, and hosts hold it two ways. From ${h(withHeader)}: the key in an Authorization header — every tool your key's tier allows.${signInSentence}${unkeyedOnlySentence} Each host's own note below says which.</p>
            <ul class="space-y-1.5">${seekerHosts.map((x) => `<li class="text-sm text-muted-foreground"><strong class="text-foreground">${h(x.name)}</strong> — ${hostBadge(x)}: ${h(x.how)}.</li>`).join("")}</ul>
            <p class="text-sm text-muted-foreground mt-2">Any other app reaches every tool your key allows when it can send an Authorization header; how to set each one up is in <a href="${h(D.MCP_INSTALL_REPO_URL)}">the install repository</a>.</p>
          </section>
          <section class="mb-8"><h2 class="text-xl font-bold mb-3">The search and read tools</h2>
            <ul class="space-y-1.5">${keptTools.map((t) => `<li class="text-sm text-muted-foreground"><code>${t.name}</code> (${badge[t.tier] ?? "key"}${D.MCP_ANON_TOOL_NAMES.includes(t.name) ? (/application form/i.test(t.body) ? "; answers with no key, on the form-reading allowance below" : `; answers with no key, within the free daily allowance below`) : ""}) — ${h(scrubRetired(t.body))}</li>`).join("")}</ul>
            <p class="text-sm text-muted-foreground mt-2">${h(D.MCP_FORMS_ALLOWANCE)}</p>
          </section>
          <section class="mb-8"><h2 class="text-xl font-bold mb-3">Prompts and resources your host can list</h2>
            <p class="text-sm text-muted-foreground mb-2">Beside the tools, the server registers ready-made prompts and a few readable documents. Hosts that list them show them under the server's name; listing costs no call and needs no key.</p>
            <h3 class="text-sm font-semibold mt-3 mb-1">Prompts</h3>
            <ul class="space-y-1.5">${keptPrompts.map((p) => `<li class="text-sm text-muted-foreground"><code>${p.name}</code> — ${h(p.title)}: ${h(scrubRetired(p.body))}</li>`).join("")}</ul>
            <h3 class="text-sm font-semibold mt-3 mb-1">Resources</h3>
            <ul class="space-y-1.5">${D.MCP_RESOURCES.filter((r) => scrubRetired(r.body)).map((r) => `<li class="text-sm text-muted-foreground"><code>${h(r.uri)}</code> (${r.keyed ? "needs a key or sign-in" : "reads with no key"}) — ${h(scrubRetired(r.body))}</li>`).join("")}</ul>
            <p class="text-sm text-muted-foreground mt-3">On the <a href="/jobs">board</a>, every posting and every search has a control that copies a prompt for your agent — it names the posting's id or the search's arguments and this server's URL.</p>
          </section>
          <section id="apply-yourself" class="mb-8"><h2 class="text-xl font-bold mb-3">Applying stays yours</h2>
            <p class="text-sm text-muted-foreground mb-3">${h(APPLY_YOURSELF_LINE)} Your AI can read a posting in full and help you draft; you check every answer before it goes anywhere.</p>
            ${D.applyYourselfBakeHtml(AC)}
          </section>
          <p class="text-sm text-muted-foreground">Rather integrate with code? The plain JSON API at <a href="/data-api">Hiring Data &amp; API</a> (/v1) covers the same data with cursors and ETags. The install blocks for every host — the apps above and the rest — are published as a repository with a README that says the same things in the same order: <a href="${h(D.MCP_INSTALL_REPO_URL)}">${h(D.MCP_INSTALL_REPO_URL)}</a>. The board itself is at <a href="/jobs">/jobs</a>.</p>`,
      });

      // /mcp is NOT the server address. Measured 2026-09-16: the branded URL
      // answered 200 with the SPA shell, so a person who "fixed" the odd
      // Supabase address by typing this one landed on the homepage. No
      // redirect (it would drop the Authorization header on some hosts) and
      // no proxy (a second resource identity for the OAuth server): one
      // page that says so, shows the real address with its sentence, and
      // links the how-to. noindex, so the sitemap never lists it.
      write({
        path: "/mcp",
        robots: "noindex, follow",
        title: "This is not the server address",
        description: "The MCP server for AI agents lives at a Supabase address, not here. The real address and the how-to are one click away.",
        content: `
          <h1 class="text-2xl font-bold mb-3">This is not the server address</h1>
          <p class="text-muted-foreground mb-4">The server your agent talks to is not at this URL. This is the address it needs:</p>
          ${mcpUrl ? `<p class="text-sm mb-2"><code>${h(mcpUrl)}</code></p>` : ""}
          <p class="text-sm text-muted-foreground">${h(D.MCP_SERVER_ADDRESS_NOTE)}</p>
          <p class="text-sm mt-6"><a href="/agents" class="text-primary underline">How to connect your agent, app by app →</a></p>
          <p class="text-sm mt-2"><a href="/docs/mcp" class="text-primary underline">Read the MCP server docs →</a></p>`,
      });

      // THE MCP DOCS (feat/1227-mcp-docs): the same pages /docs and /docs/mcp
      // render, from src/data/mcp-docs (the server's own answers) and the en shard.
      const ha = (s) => h(s).replace(/"/g, "&quot;");
      write({ path: "/docs", ...D.docsHubBakePage(ha) });
      if (mcpUrl) write({ path: "/docs/mcp", ...D.docsMcpBakePage(ha, mcpUrl) });
    }

    // FREELANCE BOOST IS NO LONGER SOLD (wave 4: _shared/product-cuts.ts,
    // whose checkout answers 410). The page says so and is noindex, so the
    // served HTML says the same, from the page's own en.json strings, and the
    // sitemap list below no longer names it. Past buyers' links keep working
    // in the app; this file is what a crawler reads.
    const FB = (D.EN_LOCALE && D.EN_LOCALE.freelanceBoost) || {};
    write({
      path: "/freelance-boost",
      robots: "noindex, follow",
      title: FB.noLongerSoldTitle || "Freelance Boost is no longer sold",
      description: FB.noLongerSoldMeta || "Freelance Boost and Transition Pro are no longer sold. If you bought one, the link in your purchase email keeps working.",
      jsonLd: [breadcrumbLd([{ name: "Home", path: "/" }, { name: "Freelance Boost", path: "/freelance-boost" }])],
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "Freelance Boost" }])}
        <h1 class="text-3xl font-bold mb-3">${esc(FB.noLongerSoldTitle || "Freelance Boost is no longer sold")}</h1>
        <p class="text-muted-foreground mb-6">${esc(FB.noLongerSoldBody || "Freelance Boost and Transition Pro are no longer sold, and they are not part of Pro. If you bought one, open the link in your purchase email: it keeps working. A free account now writes a tailored résumé, cover letter and interview prep for a job each day.")}</p>
        <p class="text-sm mb-8"><a href="/pricing" class="text-primary underline">${esc(FB.seePricing || "See what is on sale")}</a></p>
        <p class="text-sm text-muted-foreground mb-8">Related reading: <a href="/guides/freelance-work-on-resume" class="text-primary underline">how to put freelance work on your resume</a> and <a href="/guides/fractional-roles-on-resume" class="text-primary underline">how to put fractional roles on your resume</a>.</p>
        ${cta("Start with the free scan", "See how your resume reads today before changing anything — free, no signup.", "Scan my resume free")}`,
    });

    write({
      path: "/builder",
      // Verbatim from ResumeBuilder.tsx's own <SEO> props.
      title: "Free Resume Builder — Resume Booster",
      description: "Build an ATS-friendly resume in minutes with our free guided builder. Export to PDF, no signup required.",
      jsonLd: [
        breadcrumbLd([{ name: "Home", path: "/" }, { name: "Resume Builder", path: "/builder" }]),
        {
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: "Free Resume Builder",
          url: `${SITE}/builder`,
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        },
      ],
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "Resume Builder" }])}
        <h1 class="text-3xl font-bold mb-3">Free resume builder</h1>
        <p class="text-muted-foreground mb-8">A guided builder that produces a resume an ATS can actually parse: standard section headings, a single-column layout, real text rather than tables or graphics, and dates in a format parsers read. Export to PDF when you are done. Free, and no signup.</p>
        <section class="mb-8"><h2 class="text-xl font-bold mb-3">Why layout decides whether you are read</h2>
          <p class="text-sm text-muted-foreground mb-3">Most resumes that never get a reply were never rejected by a person. They were parsed into the wrong fields — a two-column layout read across instead of down, experience buried in a text box, a header the parser dropped — and the recruiter saw a record with gaps that were never in the resume. The builder avoids those constructs rather than fixing them afterwards.</p>
          <p class="text-sm text-muted-foreground">If you already have a resume, run the <a href="/resume-checker" class="text-primary underline">free scan</a> first — it shows what an ATS extracts from your current file, which usually tells you whether you need a rebuild or an edit. The scoring rubric behind it is documented on the <a href="/methodology" class="text-primary underline">methodology page</a>.</p>
        </section>
        ${cta("Check your current resume first", "See exactly what a parser pulls out of the file you have today — free, no signup.", "Scan my resume free")}`,
    });

    // /shortlist is an AUTH WALL, not a page: it redirects to /auth when there
    // is no session, so it has never had public content. It was in the sitemap
    // anyway, where it served the homepage fallback — we were submitting a
    // duplicate of "/" for indexing and getting nothing for it. It keeps a file
    // (the footer links to it, and without one the host serves the homepage
    // there) and is marked noindex, which is the accurate instruction: this URL
    // exists, and there is nothing here to index.
    write({
      path: "/shortlist",
      robots: "noindex, follow",
      title: "Shortlist for Employers — Resume Booster",
      description: "Sign in to manage your shortlist.",
      content: `
        <h1 class="text-2xl font-bold mb-3">Shortlist</h1>
        <p class="text-muted-foreground mb-6">This page needs an account. <a href="/auth" class="text-primary underline">Sign in</a> to continue, or <a href="/resume-checker" class="text-primary underline">run the free resume scan</a> — that needs no account at all.</p>`,
    });

    // WHAT AN AFFILIATE IS PAID, FROM THE MIRROR THE SERVER'S PAYOUTS ARE
    // PINNED TO (S12-133). The title, the description and the body said
    // "20% on every sale" while stripe-webhook and verify-product-purchase
    // credit a flat amount (src/config/affiliate-commission.ts, held equal to
    // the server's rule by w4b-an-affiliate-earns-a-flat-amount-on-a-first-
    // paid-pro-month). Since wave 4's re-base of the product line the one
    // commission is a flat amount on a referred first paid month of Pro
    // (AFFILIATE_PRO_FIRST_MONTH_CENTS); React renders it from the same
    // constant and the main locale's affiliates.proCommission strings, and so
    // does this: nothing here types a figure, and there is no English
    // fallback, so a missing key fails the bake's own check instead of
    // printing a commission the server does not pay. "Paid monthly" is gone
    // too: a payout is requested from the dashboard and arranged by email
    // (affiliates.payout.received).
    const AFF = (D.EN_LOCALE && D.EN_LOCALE.affiliates && D.EN_LOCALE.affiliates.proCommission) || {};
    const affRate = { amount: D.formatUsd(D.AFFILIATE_PRO_FIRST_MONTH_CENTS) };
    const affFill = (s, key) => {
      if (!s) throw new Error(`[prerender-seo] affiliates.proCommission.${key} is missing from the main locale`);
      return fillCopy(s, affRate, "affiliates.proCommission");
    };
    const affHeadline = affFill(AFF.headline, "headline");
    const affHow = affFill(AFF.howItWorks, "howItWorks");
    const affTagline = affFill(AFF.tagline, "tagline");
    // THE DASHBOARD'S PERIODS, NOT "ANY DATE RANGE" (S14X-212): its selector
    // offers four fixed periods, and from the affiliate lane's round the
    // tiles answer each of them (stats_by_range). The guard reads the
    // selector's values from Affiliates.tsx and holds this list to them.
    const AFFILIATE_DASHBOARD_RANGES = "7, 30, 90 or 365 days";
    write({
      path: "/affiliates",
      title: `Affiliate Program — ${affRate.amount} per Referred First Month of Pro`,
      description: fitDesc(
        `Earn ${affHeadline} from the people you refer to Resume Booster, with a 30-day attribution window. Join the affiliate program or sign in to your dashboard.`,
        `Earn ${affHeadline} from the people you refer to Resume Booster, with a 30-day attribution window.`,
      ),
      jsonLd: [breadcrumbLd([{ name: "Home", path: "/" }, { name: "Affiliate Program", path: "/affiliates" }])],
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "Affiliate Program" }])}
        <h1 class="text-3xl font-bold mb-3">Join the Resume Booster affiliate program</h1>
        <p class="text-muted-foreground mb-8">${esc(affTagline)} ${esc(affHeadline)}, a 30-day attribution window, and a dashboard that shows referrals and earnings over the last ${AFFILIATE_DASHBOARD_RANGES}.</p>
        <section class="mb-8"><h2 class="text-xl font-bold mb-3">The terms</h2>
          <ul class="space-y-2 text-sm text-muted-foreground">
            <li class="rounded-xl border border-border bg-card p-4"><span class="font-semibold text-foreground">${esc(affHeadline)}</span>: ${esc(affHow)}</li>
            <li class="rounded-xl border border-border bg-card p-4"><span class="font-semibold text-foreground">30-day attribution window</span> — you are credited if they buy within 30 days of clicking your link.</li>
            <li class="rounded-xl border border-border bg-card p-4"><span class="font-semibold text-foreground">Payouts on request</span> — you request one from your dashboard and we email you to arrange payment.</li>
          </ul>
        </section>
        <p class="text-sm text-muted-foreground mb-8">What you would be referring people to: a resume scanner whose full diagnostic is free with no signup, and a job board of live openings read from employers' own hiring systems. Sign-up and login are on this page in the app.</p>
        ${cta("See the product first", "Run the free scan yourself before you recommend it — that is the honest order.", "Scan my resume free")}`,
    });
  }

  // ---- /terms and /privacy (L1-09) ----
  //
  // Both fell back to the homepage file for every crawler and agent while
  // llms.txt said every page was prerendered, and both printed "Last
  // updated: <today>". Each now has its own page: its title, its literal
  // last-updated day (src/config/seller.ts), the seller when one is set, its
  // section headings from the same locale keys the app renders, and the
  // contact address. The full text renders in the browser at the same URL.
  {
    // THE FULL TEXT, NOT ITS HEADINGS (SEO-029, S13-133): read from the page
    // files the app renders (scripts/prerender-legal.mjs), the interpolations
    // filled from the same constants those pages import. A file the converter
    // cannot read falls back to the headings and says so in the log.
    const fullAnalysis = (D.PRODUCTS && D.PRODUCTS.fullAnalysis) || D.getAllProducts().find((p) => p.id === "fullAnalysis" || p.id === "full_analysis");
    const LEGAL_VARS = {
      AI_CACHE_MAX_HOURS: D.AI_CACHE_MAX_HOURS,
      SHARED_ANALYSIS_DAYS: D.SHARED_ANALYSIS_DAYS,
      TEMP_RESUME_HOURS: D.TEMP_RESUME_HOURS,
      REPORT_CACHE_DAYS: D.REPORT_CACHE_DAYS,
      PRIVACY_EMAIL: D.PRIVACY_EMAIL,
      // The privacy page's table of what reaches us from an AI, row by row.
      MCP_PRIVACY_ROWS: D.MCP_PRIVACY_ROWS,
      ...(fullAnalysis && typeof fullAnalysis.priceUsd === "number" ? { fullAnalysisPrice: `$${fullAnalysis.priceUsd.toFixed(2)} USD` } : {}),
      // Every figure the Terms state (prices, free limits, Pro, the withdrawal
      // period, the support address), from the module Terms.tsx reads.
      ...D.termsFacts(),
    };
    const legalFailed = [];
    const legal = (path, key, updated, partyLine, file) => {
      const L = (D.EN_LOCALE && D.EN_LOCALE[key]) || {};
      const heads = Object.values(L.sections || {}).filter((h) => typeof h === "string");
      let body = null;
      try {
        body = legalBodyFromTsx(readFileSync(join(root, file), "utf8"), { locale: D.EN_LOCALE, vars: LEGAL_VARS, esc });
        if (legalText(body).length < 3000) throw new Error(`only ${legalText(body).length} characters converted`);
      } catch (e) {
        legalFailed.push(`${path}: ${e?.message || e}`);
        body = null;
      }
      // Built up to the snippet budget (OBS-2): as many section names as fit.
      const names = heads.filter((h) => /^\d+\.\s/.test(h)).map((h) => h.replace(/^[\d.]+\s*/, ""));
      let description = `${L.title} for resumebooster.work, last updated ${updated}.`;
      for (let n = Math.min(names.length, 6); n >= 1; n--) {
        const d = `${L.title} for resumebooster.work, last updated ${updated}: ${names.slice(0, n).join(", ")} and more.`;
        if (d.length <= 160) { description = d; break; }
      }
      write({
        path,
        title: `${L.title} — Resume Booster`,
        description,
        content: `
          <h1 class="text-3xl font-bold mb-3">${esc(L.title)}</h1>
          <p class="text-sm text-muted-foreground mb-4">Last updated: ${esc(updated)}</p>
          ${partyLine ? `<p class="text-sm text-muted-foreground mb-4">${partyLine}</p>` : ""}
          ${L.legalNotice ? `<p class="text-sm text-muted-foreground mb-6"><em>${esc(L.legalNotice)}</em></p>` : ""}
          ${body
            ? `<div class="legal-text">${body}</div>`
            : `<p class="text-sm text-muted-foreground mb-6">The full text renders at this address in your browser. Its sections:</p>
          <ol class="text-sm space-y-1">${heads.map((h) => `<li>${esc(h)}</li>`).join("")}</ol>`}
          <p class="text-sm text-muted-foreground mt-6">Questions: <a href="mailto:${D.PRIVACY_EMAIL}">${D.PRIVACY_EMAIL}</a>.</p>`,
        // NO BreadcrumbList (get-found round 7): the page React renders over
        // this one shows no trail (a "Back to home" link), and markup must
        // describe a trail the page shows.
        jsonLd: [],
      });
    };
    legal("/terms", "terms", D.TERMS_LAST_UPDATED, SELLER_PARTY ? `These Terms are an agreement between you and ${partyTail(SELLER_PARTY)}` : "", "src/pages/Terms.tsx");
    legal("/privacy", "privacy", D.PRIVACY_LAST_UPDATED, SELLER_PARTY ? `The controller of your personal data is ${partyTail(SELLER_PARTY)}` : "", "src/pages/Privacy.tsx");
    if (legalFailed.length) console.error(`[prerender-seo] legal text NOT baked (headings only): ${legalFailed.join(" | ")}`);
    else console.log("[prerender-seo] /terms and /privacy: full text baked from the pages the app renders");
  }

  // ---- /pricing, /changelog, /explore ----
  // All three previously served the HOMEPAGE fallback prerender byte-for-byte
  // (audit 2026-07-25): the money page had no pricing title/description/
  // canonical in served HTML, and /explore wasn't in the sitemap at all.
  {
  {
    // THE NEW PRICING PAGE, AS REACT RENDERS IT (src/pages/pricing/PricingPage
    // .tsx; switch-over step 10). Every sentence is the pricing shard's
    // English, filled from the same facts (src/components/pricing/plan-facts
    // .ts); the gates are the page's own (resolveSaleGates: the owner's
    // switches, both on, as on main; no offer waits for the seller's name,
    // sales stay on, the owner, 2026-10-27), so a switched-off card says why
    // it is not on sale and the next publish after a switch prints exactly
    // what the page sells. No place is named as unsold: a buyer in the EU, the
    // EEA, the UK or India checks out as on main. The title and the
    // description follow the gates (pricingMetaKeys); the comparison and the
    // FAQ sit in open <details>. No buy control: the page's own controls are
    // React's.
    const P = PS;
    const G = PRICING_GATES;
    // The plan cards below carry data-plan and no id: React's cards own
    // #free, #full-analysis and #pro (the JSON-LD Offer.url names them), and
    // a baked id let Chrome anchor a fresh /pricing#pro to the baked card,
    // which React's page then pushed down before the baked nodes were
    // removed, leaving the reader at the footer (src/lib/scroll-to-fragment.ts).
    const prices = { faPrice: enMoney(D.FULL_ANALYSIS_PRICE_USD), proPrice: enMoney(D.PRO_PRICE_USD) };
    const meta = D.pricingMetaKeys(G);
    const metaText = (key) => hp(P.meta[String(key).replace(/^pricingPlans\.meta\./, "")], prices, key);
    const W = D.PLAN_WRITING;
    const li = (text, note = "") => `<li>${text}${note ? ` <span class="text-xs text-muted-foreground">${note}</span>` : ""}</li>`;
    const gateNote = (closedBy) => `<p class="mt-3 text-sm text-muted-foreground" data-gate="${closedBy}">${esc(hp(P.buy[String(D.GATE_TEXT_KEY[closedBy]).replace(/^pricingPlans\.buy\./, "")], {}, "pricingPlans.buy"))}</p>`;
    const PT = (D.EN_LOCALE && D.EN_LOCALE.purchaseTerms) || {};
    const saleLines = `<p class="mt-2 text-xs text-muted-foreground">${esc(PT.finalSale || P.buy.finalSale)}</p>`;
    const freeCount = VENDOR_STAMP
      ? li(esc(hp(P.free.search, { n: enCount(VENDOR_TOTAL) }, "pricingPlans.free.search")), `<time datetime="${VENDOR_STAMP.iso}">${esc(hp(P.free.counted, { date: VENDOR_STAMP.date, time: VENDOR_STAMP.time }, "pricingPlans.free.counted"))}</time>`)
      : li(esc(P.free.searchNoCount));
    const proPerks = D.visibleProPerks({ fullAnalysisOnSale: G.fullAnalysis.onSale });
    const proPerkText = (p) => {
      const parts = String(p.key).split(".");
      const fromLocale = parts.reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), D.EN_LOCALE);
      return typeof fromLocale === "string" ? fromLocale : p.text;
    };
    const limits = D.limitGroups((k, v) => hp(P.limits[k], v || {}, `pricingPlans.limits.${k}`), G, { money: enMoney, count: enCount });
    const limitsNote = hp(P.limits.note, { date: D.fmtDate(D.LIMITS_AS_OF, { lng: "en" }) }, "pricingPlans.limits.note");
    const faqVars = { perDay: W.proPackagesPerDay, perMonth: W.proPackagesPerMonth, freePerDay: W.freePerToolPerDay, support: D.PRIVACY_EMAIL };
    const faqIds = ["refund", "fit", "package", "cancel", "apply", "interviews"];
    const DA = (D.EN_LOCALE && D.EN_LOCALE.dataApiPage) || {};
    const withheldNames = D.homeAndList(D.PLAN_WITHHELD_SOURCES.map((s) => D.PLAN_WITHHELD_SOURCE_NAMES[s] || s).sort((a, b) => a.localeCompare(b)), "en");
    write({
      path: "/pricing",
      title: metaText(meta.title),
      description: metaText(meta.description),
      jsonLd: [
        breadcrumbLd([{ name: "Home", path: "/" }, { name: "Pricing", path: "/pricing" }]),
        PRICING_LD,
      ],
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "Pricing" }])}
        <h1 id="pricing-h1" class="text-3xl font-semibold tracking-tight [overflow-wrap:anywhere] md:text-4xl">${esc(P.head.h1)}</h1>
        <p class="mt-3 text-muted-foreground">${esc(G.alertsStatable ? P.head.sub : P.head.subNoAlerts)}</p>
        <section class="mt-6" data-notice="before">
          <h2 class="text-xl font-bold mb-2">${esc(P.before.h2)}</h2>
          <ul class="space-y-3 text-sm">
            <li><strong>${esc(P.buy.finalSale)}</strong> ${esc(hp(P.before.finalBody, { support: D.PRIVACY_EMAIL }, "pricingPlans.before.finalBody"))}</li>
            <li><strong>${esc(P.before.renewalTitle)}</strong> ${esc(hp(P.before.renewalBody, prices, "pricingPlans.before.renewalBody"))}</li>
          </ul>
        </section>
        <section class="mt-8" data-plan="free">
          <h2 class="text-xl font-bold">${esc(P.free.name)}, ${esc(enMoney(0))}</h2>
          <p class="text-muted-foreground">${esc(P.free.what)}</p>
          <h3 class="text-sm font-semibold mt-3">${esc(P.free.groupNoAccount)}</h3>
          <ul class="mt-1 space-y-1.5 text-sm">
            ${freeCount}
            ${li(esc(hp(P.free.scans, { n: D.PLAN_FREE_SCANS_PER_DAY }, "pricingPlans.free.scans")))}
            ${li(esc(P.free.fit), esc(P.free.fitNote))}
            ${li(esc(P.free.ai))}
          </ul>
          <h3 class="text-sm font-semibold mt-3">${esc(P.free.groupAccount)}</h3>
          <ul class="mt-1 space-y-1.5 text-sm">
            ${li(esc(G.alertsStatable ? P.free.saved : P.free.savedNoAlerts))}
            ${li(esc(P.free.savedResume))}
            ${li(esc(hp(P.free.writing, { perDay: W.freePerToolPerDay }, "pricingPlans.free.writing")))}
            ${li(esc(hp(P.free.scansAccount, { n: D.PLAN_SIGNED_IN_SCANS_PER_DAY }, "pricingPlans.free.scansAccount")))}
          </ul>
          <p class="mt-3"><a href="/auth?next=%2Fjobs" rel="nofollow" class="text-primary underline font-semibold">${esc(P.free.cta)}</a></p>
          <p class="mt-1 text-xs text-muted-foreground">${hpLinks(P.free.fine, { link: "/jobs" })}</p>
        </section>
        <section class="mt-8" data-plan="full-analysis">
          <h2 class="text-xl font-bold">${esc(P.fa.name)}, ${esc(enMoney(D.FULL_ANALYSIS_PRICE_USD))} ${esc(P.fa.unit)}</h2>
          <p class="text-muted-foreground">${esc(P.fa.what)}</p>
          <ul class="mt-2 space-y-1.5 text-sm">${["b1", "b2", "b3", "b4"].map((k) => li(esc(P.fa[k]))).join("")}${li(esc(hp(P.fa.b5, { days: D.FULL_ANALYSIS_LINK_DAYS }, "pricingPlans.fa.b5")))}</ul>
          <p class="mt-2 text-sm text-muted-foreground">${esc(P.fa.how)}</p>
          ${G.fullAnalysis.onSale
            ? `<p class="mt-3 text-sm"><a href="/resume-checker#upload" class="text-primary underline">${esc(hp(P.fa.cta, { price: prices.faPrice }, "pricingPlans.fa.cta"))}</a></p>${saleLines}<p class="mt-1 text-xs text-muted-foreground">${esc(P.fa.fine)}</p><p class="mt-1 text-xs text-muted-foreground">${esc(P.fa.currency)}</p>`
            : gateNote(G.fullAnalysis.closedBy || "delivery")}
        </section>
        <section class="mt-8" data-plan="pro">
          <h2 class="text-xl font-bold">${esc(P.pro.name)}, ${esc(enMoney(D.PRO_PRICE_USD))} ${esc(P.pro.unit)}</h2>
          <p class="text-muted-foreground">${esc(P.pro.what)}</p>
          <p class="mt-2 text-sm">${esc(P.pro.stepLabel)}: ${esc(hp(P.pro.stepFreeAmount, { n: W.freePerToolPerDay }, "pricingPlans.pro.stepFreeAmount"))} ${esc(P.pro.stepFreeUnit)} → ${esc(hp(P.pro.stepProAmount, { n: W.proPackagesPerDay }, "pricingPlans.pro.stepProAmount"))} ${esc(hp(P.pro.stepProUnit, { perMonth: W.proPackagesPerMonth }, "pricingPlans.pro.stepProUnit"))}</p>
          <ul class="mt-2 space-y-1.5 text-sm">${proPerks.map((p) => li(esc(proPerkText(p)))).join("")}</ul>
          <p class="mt-2 text-sm text-muted-foreground">${esc(P.pro.review)}</p>
          <p class="mt-2 text-sm"><strong>${esc(P.pro.statusTitle)}</strong> ${esc(P.pro.statusBody)}</p>
          ${G.pro.onSale
            ? `${saleLines}<p class="mt-1 text-xs text-muted-foreground">${esc(fillCopy(PT.renewal || "", { price: prices.proPrice }, "purchaseTerms.renewal"))}</p><p class="mt-2 text-sm">${esc(hp(P.pro.cta, { price: prices.proPrice }, "pricingPlans.pro.cta"))}</p><p class="mt-1 text-xs text-muted-foreground">${esc(P.pro.fine)}</p>`
            : gateNote(G.pro.closedBy || "watched")}
        </section>
        <section class="mt-10">
          <h2 class="text-xl font-bold mb-2">${esc(hp(P.adds.h2, { price: prices.faPrice }, "pricingPlans.adds.h2"))}</h2>
          <p class="text-muted-foreground">${esc(P.adds.lede)}</p>
          <details open class="mt-3"><summary class="font-medium">${esc(P.adds.summary)}</summary>
            <h3 class="text-sm font-semibold mt-2">${esc(P.adds.freeTitle)} (${esc(P.adds.freeUnit)})</h3>
            <ul class="mt-1 space-y-1 text-sm">${["free1", "free2", "free3", "free4"].map((k) => li(esc(P.adds[k]))).join("")}</ul>
            <p class="mt-1 text-xs text-muted-foreground">${esc(P.adds.freeBrackets)} ${esc(hp(P.adds.freeKept, { days: D.FREE_REPORT_DAYS }, "pricingPlans.adds.freeKept"))}</p>
            <h3 class="text-sm font-semibold mt-3">${esc(P.adds.faTitle)} (${esc(hp(P.adds.faUnit, { price: prices.faPrice }, "pricingPlans.adds.faUnit"))})</h3>
            <ul class="mt-1 space-y-1 text-sm">${["fa1", "fa2", "fa3", "fa4"].map((k) => li(esc(P.adds[k]))).join("")}</ul>
            <p class="mt-1 text-xs text-muted-foreground">${esc(hp(P.adds.faKept, { days: D.FULL_ANALYSIS_LINK_DAYS }, "pricingPlans.adds.faKept"))}</p>
          </details>
        </section>
        <section class="mt-10">
          <h2 class="text-xl font-bold mb-2">${esc(P.b2b.h2)}</h2>
          <h3 class="text-base font-semibold">${esc(DA.builderName || "")}, ${esc(hp(P.b2b.builderPrice, { price: enMoney(D.BUILDER_PRICE_USD) }, "pricingPlans.b2b.builderPrice"))}</h3>
          <p class="text-xs text-muted-foreground">${esc(P.b2b.builderChip)}</p>
          <p class="mt-1 text-sm text-muted-foreground">${esc(DA.builderBody || "")}</p>
          <p class="mt-1 text-sm text-muted-foreground">${esc(hp(P.b2b.builderQuota, { perDay: enCount(D.BUILDER_PROPOSED_PER_DAY) }, "pricingPlans.b2b.builderQuota"))} ${esc(hp(P.b2b.builderFreeKey, { perDay: enCount(D.PLAN_FREE_KEY_DAILY_QUOTA) }, "pricingPlans.b2b.builderFreeKey"))}</p>
          <p class="mt-1 text-sm text-muted-foreground">${esc(DA.builderNotYet || "")} <a href="/data-api#builder" class="text-primary underline">${esc(DA.builderCta || "")}</a></p>
          <h3 class="text-base font-semibold mt-4">${esc(P.b2b.licenceName)}, ${esc(P.b2b.licencePrice)}</h3>
          <p class="mt-1 text-sm text-muted-foreground">${esc(P.b2b.licenceBody)} <a href="/data-api" class="text-primary underline">${esc(P.b2b.licenceCta)}</a></p>
          <p class="mt-3 text-xs text-muted-foreground">${esc(hp(P.b2b.withheld, { names: withheldNames }, "pricingPlans.b2b.withheld"))}</p>
        </section>
        <section class="mt-10">
          <h2 class="text-xl font-bold mb-2">${esc(P.limits.h2)}</h2>
          <table class="w-full text-left text-sm" data-testid="limits-table">
            <thead><tr><th scope="col">${esc(P.limits.feature)}</th>${limits.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead>
            ${limits.groups.map((g) => `<tbody data-group="${g.id}"><tr><th colspan="4" scope="rowgroup" class="pt-4 text-xs">${esc(g.caption)}</th></tr>${g.rows.map((r) => `<tr data-row="${r.id}"><th scope="row" class="font-normal">${esc(r.label)}</th>${r.cells.map((c) => `<td>${esc(c.text)}</td>`).join("")}</tr>`).join("")}</tbody>`).join("")}
          </table>
          <p class="mt-2 text-xs text-muted-foreground">${esc(limitsNote)} ${esc(P.limits.chatgptNote)}</p>
        </section>
        <section class="mt-10">
          <h2 class="text-xl font-bold mb-3">${esc(P.faq.h2)}</h2>
          ${faqIds.map((id) => `<details open class="border-b border-border py-2" data-faq="${id}"><summary class="font-medium">${esc(P.faq[`${id}Q`])}</summary><p class="mt-1 text-sm text-muted-foreground">${esc(hp(P.faq[`${id}A`], faqVars, `pricingPlans.faq.${id}A`))}</p></details>`).join("\n          ")}
        </section>`,
    });
  }

    // THE CHANGELOG'S TEXT IS NOT IN THE MAIN LOCALE FILE. It moved to
    // src/i18n/changelog/en.json on 2026-07-26 (its own lazy bundle), and this
    // line went on reading src/i18n/locales/en.json, which has no
    // changelogEntries at all: every entry filtered out, and from that day to
    // 2026-10-06 crawlers got a /changelog with a heading and nothing under it
    // (9,669 bytes; the description fell back to its no-entries sentence).
    const tEn = (D.EN_CHANGELOG && D.EN_CHANGELOG.changelogEntries) || {};
    const clItems = D.changelog
      .slice(0, 30)
      .map((e) => ({ ...e, title: tEn[e.id]?.title, desc: tEn[e.id]?.description }))
      .filter((e) => e.title);
    // Not a throw: one page without entries is better than every page SPA-only.
    if (D.changelog.length > 0 && clItems.length === 0) {
      console.error("[prerender-seo] /changelog: NONE of the newest entries has English text in EN_CHANGELOG -- the page ships empty to crawlers");
    }
    const TAG_LABEL = { new: "New", improved: "Improved", fixed: "Fixed" };
    write({
      path: "/changelog",
      title: "Changelog — Every Ship, Dated and Honest",
      description: changelogDescription(clItems[0] ? { date: clItems[0].date, title: clItems[0].title } : null),
      jsonLd: [breadcrumbLd([{ name: "Home", path: "/" }, { name: "Changelog", path: "/changelog" }])],
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "Changelog" }])}
        <h1 class="text-3xl font-bold mb-3">Changelog</h1>
        <p class="text-muted-foreground mb-8">Every user-facing change, newest first. When something breaks, the postmortem ships here too.</p>
        <div class="space-y-4">${clItems.map((e) => `<article class="rounded-xl border border-border bg-card p-4"><p class="text-xs text-muted-foreground mb-1">${esc(e.date)} · ${e.tags.map((t) => TAG_LABEL[t] || t).join(" · ")}</p><h2 class="text-sm font-semibold text-foreground mb-1">${esc(e.title)}</h2>${e.desc ? `<p class="text-xs text-muted-foreground">${esc(e.desc)}</p>` : ""}</article>`).join("")}</div>`,
    });

    write({
      path: "/explore",
      // THE PAGE'S TITLE AND BODY LIVE IN TWO PLACES AND ONLY ONE GETS FIXED.
      //
      // Explore.tsx has its own <SEO title=…> for the client render; this
      // object is what CRAWLERS and JS-disabled readers receive. It has now
      // gone stale THREE times, and the third is the worst of them. When
      // trending and newest were deleted, the React copy was corrected and this
      // was not. When the page was rebuilt into six answers, this still
      // advertised "Companies that actually fill roles" and "Serial
      // re-posters". And when the page was rebuilt AGAIN into a field grid --
      // deleting all five employer leaderboards outright, because twelve
      // employer cards reached 0.19% of the board -- this file was untouched
      // and went on serving every crawler seven cards describing rankings that
      // no longer exist, over a page that renders eighteen field tiles.
      //
      // The guard for this is explore-claims.test.ts, and its GONE regex has
      // twice named only the PREVIOUS removal, so it stayed green over the next
      // one. It now names all three rounds of removals, including the five
      // headings deleted here.
      //
      // ROUND FOUR, and it is the round the guard was widened for. The
      // field-grain lifecycle line came off every tile and off the page face
      // (R(14) spanned 0.128-0.243 across eighteen fields and rendered as four
      // strings; the estimator was also about to start pooling lap_backfill
      // closures whose closed_at is inadmissible). This document went on
      // serving crawlers a card headed "How long roles last in that field" and
      // a title ending "and How Long Roles Last" over a page that computes no
      // duration at any field grain. It also said field counts were "measured
      // in an hourly scan" after they moved off the hourly explore cache onto
      // refresh_job_board_facets (:07/:22/:37/:52).
      //
      // Whatever this says must remain true of what /explore actually renders:
      // mirror seoTitle5 / seoDescription5 in Explore.tsx. Audit it by curling
      // this path with a Googlebot UA, never in a browser -- a browser runs the
      // React render and cannot see this document at all.
      // 56 characters (SEO audit 2026-12-27, TITLE-1): at 84 the result
      // title was cut after "An Exact Live", so the page's subject never
      // showed. Same meaning, so the same key (explore.seoTitle5).
      title: "Explore Every Field on the Board — Live Counts and Roles",
      // Under 160 at the source (OBS-2): it ran to 316 and the clamp cut it.
      // The React head (Explore.tsx seoDescription5) is the react group's.
      description: "Every field on the board with a live count, the roles inside each, and remote, pay, experience and country filters that say how much of the field they can see.",
      jsonLd: [
        breadcrumbLd([{ name: "Home", path: "/" }, { name: "Explore", path: "/explore" }]),
        {
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Explore every field on the board",
          description: "Every field on the board, ordered by how many roles are open in it right now and each printed with its count, plus the bucket of roles our own field rules could not sort. Open a field for the roles inside it priced by live counts, the narrowings that say how much of that field each one can even see, and what our own closure record does and does not say about the employers hiring in that slice.",
          url: `${SITE}/explore`,
          isPartOf: websiteRef(SITE),
        },
      ],
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "Explore" }])}
        <h1 class="text-3xl font-bold mb-3">Start with your field. Land on a list you can actually read.</h1>
        <p class="text-muted-foreground mb-8">Every field on the board, ordered by how many roles are open in it right now and drawn to scale against the largest bucket on the board, so the spread between the deepest field and the shallowest is visible rather than asserted. Open one to see the roles inside it priced by real counts, then narrow by remote, pay, experience or country — and one sentence under those narrowings says how much of that field states a work mode, a pay figure, an experience level or an employment type at all, from the board's hourly per-field scan, because a filter over a column employers often leave blank hides roles rather than proving they are not there. A field's count is the board's own facet sweep, which runs four times an hour and stamps the page with the time it was taken; everything you open is counted live when you open it and counted again once a reading is a few minutes old. A posting coming down never means someone was hired: a hire, a withdrawal, a cancelled requisition and a retitle look identical to us. The live counts load when the page opens in a browser.</p>
        <section class="mb-8"><h2 class="text-xl font-bold mb-3">Every field on the board</h2>
          ${(() => {
            // THE DOCUMENT SAID THE FIELDS WERE "ordered by how many roles are
            // open in it right now" AND THEN RENDERED THEM IN HAND-DECLARATION
            // ORDER, with no counts at all: design third at ~4,236 and
            // operations eleventh at ~143,092, a 34x inversion under a sentence
            // claiming the opposite. It was invisible because the ordering
            // claim and the ordering lived in two places and only one of them
            // was data. boardFacets.categoriesFacet is already fetched at build
            // time and already consumed by the field landers below, so the
            // ordering claim now comes off the same numbers it describes — and
            // each pill PRINTS its integer, which is what makes the claim
            // checkable by the reader rather than only by us.
            const cat = boardFacets?.categoriesFacet ?? {};
            const nOf = (slug) => (typeof cat[slug] === "number" && cat[slug] > 0 ? cat[slug] : null);
            const ordered = [...CATEGORY_LANDERS].sort((a, b) => (nOf(b[0]) ?? 0) - (nOf(a[0]) ?? 0));
            const fmtN = (n) => n.toLocaleString("en-US");
            const fieldPills = ordered
              .map(([slug, l]) => pill(`/jobs/field/${slug}`, nOf(slug) ? `${l} — ${fmtN(nOf(slug))} →` : `${l} jobs →`))
              .join("");
            // 'other' IS PINNED LAST AND IS NOT SORTED WITH THE FIELDS. It is
            // the largest bucket on the board, so sorting it by size would put
            // our own vocabulary's coverage gap at the head of a list of
            // fields and present it as the biggest one.
            const otherN = nOf("other");
            const otherPill = pill("/jobs?category=other", otherN
              ? `Roles we could not sort into a field — ${fmtN(otherN)} →`
              : "Roles we could not sort into a field →");
            // AND THE ORDERING CLAIM IS GATED ON THE DATA THAT CREATES IT. A
            // build that could reach no facet renders the same pills in
            // declaration order, and must not go on calling that an ordering.
            const anyCount = ordered.some(([slug]) => nOf(slug) !== null);
            const asOf = facetsSource === "snapshot"
              ? (facetsSavedAt ? ` Counts as at ${facetsSavedAt}, from the last build that could reach the board.` : " Counts are from the last build that could reach the board; we hold no date for them.")
              : ` Counts as at ${new Date().toISOString().slice(0, 10)}, read from the board's own field scan when this page was built.`;
            const basis = anyCount
              ? `Ordered by how many roles are open in each one, largest first.${asOf} The live page re-reads these when it opens in a browser.`
              : "We could not read the board's field counts when this page was built, so these are in no particular order and carry no numbers.";
            return `<div class="flex flex-wrap gap-2 text-xs">${fieldPills}${otherPill}</div>
          <p class="text-xs text-muted-foreground mt-3">${basis} Seventeen fields plus the roles we could not sort into a field: a posting lands in that last bucket when no rule of ours matched its department or its title, which is a gap in our own vocabulary rather than something missing from what the employer published. Every posting we serve carries exactly one of these, so between them they reach the whole board — and the last one is not a residue, it is a large part of the inventory that no field page can see.</p>`;
          })()}
        </section>
        ${(() => {
          // THE ROLES THE PAGE PROMISES, SERVED (SEO audit 2026-11-18,
          // CONTENT-1): the head says "the roles inside each" and the document
          // named none. The names are the React page's own list
          // (src/data/field-roles.ts), under each field's label, with no
          // counts: the counts are live probes the page makes in a browser,
          // and this bake reads nothing from the board to print a name.
          const fields = CATEGORY_LANDERS.filter(([slug]) => (D.FIELD_ROLES[slug] ?? []).length);
          if (!fields.length) return "";
          return `<section class="mb-8" data-field-roles=""><h2 class="text-xl font-bold mb-3">The roles we name in each field</h2>
          <p class="text-xs text-muted-foreground mb-3">Role names are ours, not the board's. In a browser each one is priced with a live count of exactly the search it opens, and a name that matches nothing is left out.</p>
          <div class="grid sm:grid-cols-2 gap-3">${fields.map(([slug, l]) => `<div class="rounded-xl border border-border bg-card p-4"><h3 class="text-sm font-semibold text-foreground mb-1"><a href="/jobs/field/${slug}">${esc(l)}</a></h3><ul class="text-xs text-muted-foreground">${D.FIELD_ROLES[slug].map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>`).join("")}</div>
        </section>`;
        })()}
        <div class="space-y-3 mb-8">
          <div class="rounded-xl border border-border bg-card p-4"><h2 class="text-sm font-semibold text-foreground mb-1">The roles inside a field, priced</h2><p class="text-xs text-muted-foreground">Role names are ours, not the board's. The number beside one is a live count of exactly the search that row opens, so a role we named that matches nothing is left out rather than shown as zero.</p></div>
          <div class="rounded-xl border border-border bg-card p-4"><h2 class="text-sm font-semibold text-foreground mb-1">Narrowings that state what they hide</h2><p class="text-xs text-muted-foreground">Remote, on-site, states the pay, a pay floor, open to beginners, full-time, posted this week, one-click apply — each with its live count, and one sentence beneath them saying how much of that field states a work mode, a pay figure, an experience level or an employment type at all. A filter can only search what employers published.</p></div>
          <div class="rounded-xl border border-border bg-card p-4"><h2 class="text-sm font-semibold text-foreground mb-1">What our closure record says about the employers in a slice</h2><p class="text-xs text-muted-foreground">Not a ranking. For the slice you assembled, how many employers we found, how many of those we hold any closure record for, and how many of those have taken roles down and not put them back up — with the gap in our record stated as plainly as the finding.</p></div>
          <div class="rounded-xl border border-border bg-card p-4"><h2 class="text-sm font-semibold text-foreground mb-1">Check an employer</h2><p class="text-xs text-muted-foreground">Any board we carry: how many of its roles we hold, and — where its own feed states a total — how much of its hiring is not on this page, with the day we read it.</p></div>
        </div>
        <p class="text-sm text-muted-foreground">See also the <a href="/jobs" class="text-primary">live board</a> and the <a href="/ghost-job-index" class="text-primary">Ghost Job Index</a>.</p>`,
    });
  }

  // ---- /about (SEO-011a) ----
  // /about answered with the homepage copy (canonical "/", 22,727 bytes) on
  // the live site and in the bake. It now says who runs the site, what the
  // board is, how its counts are made and on what date basis, from the same
  // snapshot and sentences every other page uses, and it is linked from the
  // footer, llms.txt and the sitemap. No legal name, address or contact
  // point: the owner has not supplied them (SEO-045), so the page names none.
  // The app's own /about (src/pages/About.tsx) prints these sentences from
  // the main locale's aboutPage keys. Neither promises that nothing is ever
  // sent to an employer for anyone: the server-side apply agent is still live.
  {
    const snap = BOARD_SNAPSHOT;
    const fmtN = (n) => Number(n).toLocaleString("en-US");
    write({
      path: "/about",
      title: "About Resume Booster — a Live Job Board and a Free Resume Scan",
      description: fitDesc(
        // Until the owner supplies the seller's identity (SEO-045) the page
        // names no operator, so the description does not promise one.
        `What resumebooster.work is, what its job board is and how its counts are made: open roles ${SOURCE_SENTENCE}, each figure dated.`,
        "What resumebooster.work is, what its job board is and how its counts are made, each figure dated.",
      ),
      jsonLd: [
        breadcrumbLd([{ name: "Home", path: "/" }, { name: "About", path: "/about" }]),
        {
          "@context": "https://schema.org",
          "@type": "AboutPage",
          name: "About Resume Booster",
          url: `${SITE}/about`,
          about: { "@id": ORG_ID(SITE) },
          isPartOf: websiteRef(SITE),
        },
      ],
      content: `
        ${breadcrumbNav([{ name: "Home", href: "/" }, { name: "About" }])}
        <h1 class="text-3xl font-bold mb-3">About Resume Booster</h1>
        <p class="text-muted-foreground mb-6">Resume Booster, at resumebooster.work, is two things: a live job board of openings ${SOURCE_SENTENCE}, and a free resume scanner that shows how an applicant-tracking system reads your file. It is an independent site, not affiliated with any employer or hiring system it reads, and not the same product as resumebooster.io or ResumeBoostAI.</p>
        <section class="mb-8"><h2 class="text-xl font-bold mb-2">What the board is</h2>
          <p class="text-sm text-muted-foreground">${snap.openTotal ? `${fmtN(snap.openTotal)} open postings` : "Open postings"}${snap.boards ? ` from ${fmtN(snap.boards)} company job boards with roles open` : ""} (${esc(asOfPhrase(snap))}), each ${BOARD_SOURCE_SENTENCE}. The boards come from ${D.SERVING_SOURCE_LIST}. A company job board is one employer's board on one hiring system, and one employer can run several, so the board count is not a count of employers. Applying always happens on the employer's own site.</p>
        </section>
        <section class="mb-8"><h2 class="text-xl font-bold mb-2">How the counts are made</h2>
          <p class="text-sm text-muted-foreground">An open role is a posting the employer's own feed still serves whose date falls inside the last 30 days: the employer's own date, or for a posting with no date, the day we last saw it in the feed. Every count on this site says the day it was taken; a count printed on a page built from a saved reading says so. The feeds are re-read in a rotation, the largest boards most often, and how far behind the rotation runs is published on the <a href="/ghost-job-index">Ghost Job Index</a> as a measurement, not a promise. A posting coming down is logged as a takedown and never called a hire: a hire, a withdrawal and a cancelled requisition look the same from a feed. The scoring behind the resume scan is on the <a href="/methodology">methodology page</a>.</p>
        </section>
        <section class="mb-8"><h2 class="text-xl font-bold mb-2">Where to go next</h2>
          <p class="text-sm text-muted-foreground"><a href="/jobs">The live board</a> · <a href="/companies">Companies with a page of their own</a> · <a href="/ghost-job-index">Ghost Job Index</a> · <a href="/data-api">Hiring Data &amp; API</a> · <a href="/agents">Connect your own AI</a> · <a href="/trust">Trust &amp; privacy</a> · <a href="/changelog">Changelog</a></p>
          <p class="text-sm text-muted-foreground mt-3">Privacy and data questions: <a href="mailto:${D.PRIVACY_EMAIL}">${D.PRIVACY_EMAIL}</a>.</p>
        </section>`,
    });
  }

  // ---- /v1 and its paths: pages that point at the API (SEO-015) ----
  // resumebooster.work/v1, /v1/jobs and /v1/stats answered 200 with the
  // homepage copy (index, follow; canonical "/"), so a person or an agent who
  // typed the API's paths onto the site's own address got the homepage. Each
  // now says where the API lives and links /data-api; noindex, follow, and
  // out of the sitemap.
  for (const [path, what] of [
    ["/v1", "the data API"],
    ["/v1/jobs", "GET /v1/jobs, the live postings"],
    ["/v1/changes", "GET /v1/changes, what opened and closed since a timestamp"],
    ["/v1/companies", "GET /v1/companies, employers ranked by open postings"],
    ["/v1/stats", "GET /v1/stats, the headline counts"],
    ["/v1/usage", "GET /v1/usage, your own key's consumption"],
  ]) {
    const apiPath = path === "/v1" ? `${API_BASE}/v1` : `${API_BASE}${path}`;
    write({
      path,
      robots: "noindex, follow",
      title: "This is not the API address",
      description: fitDesc(`The data API lives at ${API_BASE}/v1, not on this site's own address; the how-to is on /data-api.`, "The data API does not live on this site's own address; the how-to and the free keys are on /data-api."),
      content: `
        <h1 class="text-2xl font-bold mb-3">This is not the API address</h1>
        <p class="text-muted-foreground mb-4">You asked this site for ${esc(what)}. The API does not live here; it lives at:</p>
        <p class="text-sm mb-4"><code>${esc(apiPath)}</code></p>
        <p class="text-sm text-muted-foreground">Requests carry a key as <code>Authorization: Bearer rb_live_…</code>; free keys and every endpoint are described on <a href="/data-api" class="text-primary underline">Hiring Data &amp; API</a>.</p>`,
    });
  }

  // ---- /dev/checkout-test: an internal tool, said noindex to every crawler ----
  //
  // robots.txt disallowed /dev/, so a crawler could never fetch the page to
  // read its noindex, and a crawler that runs no scripts was served the
  // homepage shell there (S13-131). The Disallow is gone; this small page says
  // noindex without script, and the app's own head says it with script.
  write({
    path: "/dev/checkout-test",
    robots: "noindex, nofollow",
    title: "Internal checkout test",
    description: "An internal page for testing checkout. It is not part of the site for visitors and is not for search.",
    content: `
        <h1 class="text-2xl font-bold mb-3">Internal checkout test</h1>
        <p class="text-muted-foreground">An internal page for testing checkout. It is not part of the site for visitors; <a href="/" class="text-primary underline">the home page</a> is.</p>`,
  });

  // ---- The owner's private pages (2026-12-27): said noindex to every crawler ----
  //
  // /analytics, /errors, /health-check, /scan-metrics and /admin/claims open
  // only with the owner's password. robots.txt keeps crawlers away and the
  // fallback script says noindex with script; this small page says it to a
  // crawler that runs none and ignores robots.txt, instead of the homepage's
  // head the fallback would serve.
  for (const path of ["/analytics", "/errors", "/health-check", "/scan-metrics", "/admin/claims", "/admin/self-posts"]) {
    write({
      path,
      robots: "noindex, nofollow",
      title: "Owner's page",
      description: "A private page for the site's owner. It is not part of the site for visitors and is not for search.",
      content: `
        <h1 class="text-2xl font-bold mb-3">Owner's page</h1>
        <p class="text-muted-foreground">A private page for the site's owner. It is not part of the site for visitors; <a href="/" class="text-primary underline">the home page</a> is.</p>`,
    });
  }

  // GEO-1107-06: the prices and limits /pricing states, from the constants
  // it reads, dated LIMITS_AS_OF, in both llms files (llms-lines.ts).
  const LLMS_PRICE_LINES = D.llmsPriceLines(
    { fullAnalysis: PRICING_GATES.fullAnalysis.onSale, pro: PRICING_GATES.pro.onSale },
    {
      site: SITE,
      asOf: D.LIMITS_AS_OF,
      faPrice: enMoney(D.FULL_ANALYSIS_PRICE_USD),
      proPrice: enMoney(D.PRO_PRICE_USD),
      freeScansPerDay: D.PLAN_FREE_SCANS_PER_DAY,
      signedInScansPerDay: D.PLAN_SIGNED_IN_SCANS_PER_DAY,
      writingFreePerToolPerDay: D.PLAN_WRITING.freePerToolPerDay,
      proPackagesPerDay: D.PLAN_WRITING.proPackagesPerDay,
      proPackagesPerMonth: D.PLAN_WRITING.proPackagesPerMonth,
      proScanPerk: (D.PRO_PERK_ITEMS.find((p) => p.key === "proPlan.perks.noDailyScanCap") || {}).text || null,
      freeKeyPerDay: enCount(D.PLAN_FREE_KEY_DAILY_QUOTA),
      fitFreePerDay: D.PLAN_FIT_FREE_PER_DAY,
      fitProKeyPerDay: enCount(D.PLAN_FIT_FULL_PER_DAY),
      chatgptPerPerson: D.MCP_ANON_CAPS.chatgptPerPerson,
      finalSale: (D.EN_LOCALE && D.EN_LOCALE.purchaseTerms && D.EN_LOCALE.purchaseTerms.finalSale) || PS.buy.finalSale,
    },
  );

  // The role pages that stand as their own page: a short spelling names its
  // full-name page as canonical and leaves the sitemap (CONTENT-2), so the
  // llms files count the pages an engine can cite.
  const ROLE_PAGES_INDEXABLE = Object.values(D.ROLE_PAGES).filter((r) => !r.canonicalSlug).length;

  // ---- /llms-full.txt: complete citable text in one fetch ----
  // Companion to the hand-written public/llms.txt overview. AI engines that
  // find llms.txt can pull this for full guide text and the data-page map
  // without crawling 277 URLs. Generated from the same data modules as the
  // pages, so it can never go stale.
  {
    const lines = [];
    lines.push("# Resume Booster — full text for AI/answer engines");
    lines.push("");
    lines.push(`> A live job board of jobs straight from employers' own hiring systems (resumebooster.work), with a free diagnostic résumé scanner at https://resumebooster.work/resume-checker: ATS score with a point-by-point audit trail, every quoted finding verified against the actual document, per-vendor parsing checks (Workday, Greenhouse, Lever, iCIMS), keyword expectations from the U.S. Department of Labor's O*NET database where the industry has an entry, otherwise model-written and labelled so. ${NIND} industries, an interface in ${UI_LANGUAGES} languages, native Spanish résumé detection. Free scan, no signup; the résumé text is deleted after 24 hours and the report that quotes it after 7 days. See /llms.txt for the short overview.`);
    // A corpus line in the file answer engines quote is a live reading or
    // nothing: a snapshot-fed bake prints no board total here (L4-03).
    if (BOARD_TOTAL && facetsSource !== "snapshot") {
      lines.push("");
      lines.push(`> Live job board (/jobs): ${Number(BOARD_TOTAL).toLocaleString("en-US")} live postings${BOARD_COMPANIES ? ` from ${BOARD_COMPANIES.toLocaleString("en-US")} company job boards that have roles open right now` : ""} (${BOARD_AS_OF}), ${BOARD_SOURCE_SENTENCE} (${D.SERVING_SOURCE_LIST}); the largest boards are re-checked most often and the rotation runs continuously (how far behind it is right now is a measurement rather than a promise — live median and 95th-percentile re-check ages: ${SITE}/ghost-job-index). Per-field pages at /jobs/field/{engineering,healthcare,finance,...}. Free deterministic resume-fit scoring against any posting.`);
    }
    lines.push("");
    lines.push(...LLMS_PRICE_LINES);
    lines.push("");
    lines.push("## Guides (full text)");
    for (const g of Object.values(D.GUIDES)) {
      lines.push("");
      lines.push(`### ${g.h1}`);
      lines.push(`URL: ${SITE}/guides/${g.slug} (updated ${g.updated})`);
      lines.push(`Short answer: ${g.tldr}`);
      for (const s of g.sections) {
        lines.push("");
        lines.push(`#### ${s.h2}`);
        for (const p of s.paras) lines.push(p);
        if (s.bullets) for (const b of s.bullets) lines.push(`- ${b}`);
      }
      if (g.faqs?.length) {
        lines.push("");
        for (const f of g.faqs) lines.push(`Q: ${f.q}\nA: ${f.a}`);
      }
    }
    lines.push("");
    lines.push("## Free tools");
    for (const cfg of Object.values(D.TOOL_LANDINGS)) {
      lines.push(`- ${SITE}${cfg.path} — ${cfg.description}`);
    }
    lines.push("");
    lines.push("## Data pages (from the scanner's live detection tables)");
    lines.push(`- Live ATS score benchmarks: ${SITE}/research/ats-score-benchmarks — real score distributions (median, quartiles, per-industry, per-experience-level) computed from the scan corpus over a rolling 180-day window; k-anonymous aggregates only.`);
    lines.push(`- Industry keyword pages (${NIND}): ${SITE}/industries/{slug} — keywords, recognized titles, certifications, O*NET-sourced skills per industry. Index: ${SITE}/industries`);
    lines.push(`- Role keyword pages (${ROLE_PAGES_INDEXABLE}): ${SITE}/roles/{slug} — per-job-title keyword and certification data.`);
    lines.push(`- Spanish industry pages (15): ${SITE}/es/industrias/{slug} — native Spanish keyword data with English ATS terms.`);
    lines.push(`- ATS vendor guides: ${Object.keys(D.VENDORS).map((v) => `${SITE}/ats/${v}`).join(", ")} — documented parsing behaviors.`);
    lines.push(`- CV standards by country: ${SITE}/cv-standards — photo, length, and personal-data norms for ${CV_COUNT_PHRASE} (the scanner's own market rules), with localized pages in Spanish, French, German, Portuguese, and Dutch.`);
    lines.push(`- Honest comparisons: ${Object.values(D.COMPETITORS).map((c) => `${SITE}/vs/${c.slug}`).join(", ")} — each names where the competitor wins.`);
    lines.push("");
    // ---- The board's own data pages, the API and the MCP server ----
    // Measured 2026-09-15: this file had zero mentions of the Ghost Job
    // Index, /v1, /data-api, closure or MCP — the board's data pages were
    // invisible to every AI engine reading it. Counts here are derived from
    // the same mirrors the pages render from; none is typed.
    // Host names carry their own "and" (claude.ai and Claude Desktop): commas
    // and one final "and", the same joiner the /agents page and its prerender use.
    const andHosts = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
    // The tools the crawler copy describes: the search and read ones. A tool
    // whose purpose was the retired apply agent is not offered here, the same
    // rule the /agents page applies (the apply pivot, 2026-10-11).
    const LLMS_TOOLS = D.MCP_TOOLS.filter((t) => t.tier !== "apply" && !/\bapply agent\b|\bsubmit/i.test(String(t.body ?? "").split(/(?<=[.!?])\s+/)[0]));
    // What the connector can reach (CJ-11, GEO-1107-03): the /agents page's
    // own sentence, from the same read and subtraction as the homepage, or
    // nothing when the board was not read.
    const LLMS_REACH = BOARD_VENDOR && VENDOR_STAMP ? D.aiReach(BOARD_VENDOR.counts, VENDOR_TOTAL) : null;
    const LLMS_REACH_LINE = LLMS_REACH
      ? fillCopy(D.EN_LOCALE.agentConnect.reachLine, {
          searchable: D.fmtCount(LLMS_REACH.searchable, { lng: "en" }), total: D.fmtCount(VENDOR_TOTAL, { lng: "en" }),
          names: D.homeAndList(LLMS_REACH.names, "en"), withheld: D.fmtCount(LLMS_REACH.withheld, { lng: "en" }),
          date: VENDOR_STAMP.date, time: VENDOR_STAMP.time,
        }, "agentConnect.reachLine")
      : "";
    lines.push("## The live job board and its data pages (from the board's own lifecycle log)");
    lines.push(`- Live job board: ${SITE}/jobs — every posting ${SOURCE_SENTENCE} (${D.SERVING_SOURCE_LIST}); no dated posting older than 30 days, undated ones shown with no age rather than a guessed one. Per-field pages at /jobs/field/{slug}, per-employer pages at /jobs/company/{token}.`);
    lines.push(`- Ghost Job Index: ${SITE}/ghost-job-index — the board's live measure of posting reality: ${GHOST_LLMS_CLAUSE}, from the closure log the board keeps for every posting it has watched. A posting coming down is never called a hire — a hire, a withdrawal, a cancelled requisition and a retitle are indistinguishable from the feed.`);
    lines.push(`- Weekly Hiring Trends: ${SITE}/hiring-trends — counted postings per week by each posting's own stated date, which fields are hiring, every week as a row with its state (settled, still filling in, or the current week so far), the remote share taken over the week's still-listed roles it is counted from and the entry-level count as a floor (never divided into the weekly total, which also counts closed roles), and closure events per week from the lifecycle log; newly catalogued employers are excluded from weekly counts so coverage growth never reads as a hiring spike.`);
    lines.push(`- Entry-Level Index: ${SITE}/entry-level-index — job boards ranked by the share of their open roles that are early-career (internships, junior, graduate, 0–2 year roles), counted only where the posting's own title or stated requirements say so.`);
    lines.push(`- Pay Transparency Index: ${SITE}/pay-transparency — the share of postings that state pay, by field, hiring system and large job board (one row per board, so an employer running several counts once per board), counted from the postings' own text and ATS fields; never estimated or modelled, and placement cannot be bought.`);
    lines.push(companiesLlmsLine({ site: SITE, count: COMPANY_PAGE_COUNT, ...(COMPANY_PAGE_OTHERS ?? {}) }));
    lines.push(`- About: ${SITE}/about — what resumebooster.work is, what the board is, and how its counts are made and dated.`);
    lines.push(`- Hiring Data & API: ${SITE}/data-api — a read-only JSON API over the live board at ${API_BASE}/v1 (every path below is relative to ${API_BASE}; the addresses under ${SITE}/v1 are pages that point here), with free self-serve keys (${FREE_KEY_RATE_SENTENCE}): GET /v1/jobs, /v1/jobs/{id}, /v1/jobs/{id}/application (the employer's own application form for a live posting, read and never filled or submitted), /v1/changes (what opened and closed since a timestamp, and whether each close was a genuine takedown or a re-list), /v1/companies, /v1/stats (headline counts, closure log, feed freshness p50/p95/max), /v1/usage, and POST /v1/fit (${D.MCP_FIT_ALLOWANCE}, counted together with fit_resume on the MCP server). Cursor pagination and ETags. Licensing beyond the free tier: free for journalists with attribution, at cost for research, custom for commercial feeds.`);
    lines.push(`- MCP server for AI agents: ${SITE}/agents (listed in the official MCP registry as ${MCP_REGISTRY_NAME}) — search and read tools (${LLMS_TOOLS.map((t) => t.name).join(", ")}) over the same board.${LLMS_REACH_LINE ? ` ${LLMS_REACH_LINE}` : ""} ${D.MCP_FORMS_ALLOWANCE} MCP server address (Streamable HTTP): ${MCP_URL} — registry name ${MCP_REGISTRY_NAME}.${addToClaudeLlms(D.MCP_ADD_TO_CLAUDE_LIVE && MCP_URL ? D.claudeInstallLink(MCP_URL) : null)} ${D.MCP_ANON_TOOLS.map((t) => t.name).join(", ")} answer with no key at all (${D.MCP_ANON_CAPS.perAddressPerDay} calls a day for each internet connection an app calls from — an office or a home connection counts as one; from ChatGPT each person has their own ${D.MCP_ANON_CAPS.chatgptPerPerson}, and Claude's users share ${D.MCP_ANON_CAPS.hostPoolPerDay.toLocaleString("en-US")} a day first — ${D.MCP_ANON_CAPS.globalPerDay.toLocaleString("en-US")} a day across every unkeyed caller, search capped at ${D.MCP_ANON_CAPS.searchRows} rows), so any host can use those before sign-in; every other read tool needs a free key, and ${D.MCP_PAID_TOOLS.map((t) => t.name).join(", ")} ${D.MCP_PAID_TOOLS.length === 1 ? "gives" : "give"} ${D.MCP_FIT_ALLOWANCE}. A key travels in an Authorization header, so the keyed tools are reachable from ${andHosts(D.MCP_HOSTS.filter((x) => x.page && x.header).map((x) => x.name))}, and any other app that can send a header, with a pasted key; ${andHosts(D.MCP_HOSTS.filter((x) => x.page && !x.header && x.oauth).map((x) => x.name))} have no field for a key and sign a person in instead — but only while the server's sign-in service is switched on: then a keyed tool called with no credential answers a sign-in challenge, the host shows its Connect card, and after Allow on ${SITE}/oauth/consent the call runs on that account's own key; when it is off, the same call answers in words (no card) and the unkeyed tools still answer. Today's state: the Test the server button on ${SITE}/agents, or the initialize result's _meta["${D.MCP_SIGN_IN_META_KEY}"].state; the page's own steps are at ${SITE}/agents#<host> for ${D.MCP_PAGE_HOSTS.map((x) => x.id).join(", ")}; setup for every other app is in the install repository's README at ${D.MCP_INSTALL_REPO_URL}. ${AGENT_OFFER.lead} ${AGENT_OFFER.connect} ${APPLY_YOURSELF_LINE}`);
    lines.push("");
    // THE BOARD'S OWN FIGURES, DATED (SEO audit 2026-11-18, OFFSITE-9): this
    // file carried the scan benchmark's figures (a few hundred self-selected
    // scans) and none of the board's, which the four data pages print in their
    // own descriptions. Each line is that page's description value, the one
    // its meta description serves, beside the moment its figures were
    // measured; a page whose figures this bake did not read is left out
    // rather than given a number.
    const boardFigureLines = [
      ["Ghost Job Index", "/ghost-job-index", DATA_FIGURES.ghost],
      ["Weekly Hiring Trends", "/hiring-trends", DATA_FIGURES.trends],
      ["Entry-Level Index", "/entry-level-index", DATA_FIGURES.entry],
      ["Pay Transparency Index", "/pay-transparency", DATA_FIGURES.pay],
    ]
      .filter(([, , f]) => f && f.read && f.desc && f.modified && Number.isFinite(new Date(f.modified).getTime()))
      .map(([name, path, f]) => `- ${name} (${SITE}${path}), measured ${new Date(f.modified).toISOString().slice(0, 16).replace("T", " ")} UTC: ${f.desc}`);
    if (boardFigureLines.length) {
      lines.push("## Board figures (each line is its data page's own description, with the moment it was measured)");
      lines.push(...boardFigureLines);
      lines.push("");
    }
    if (insights?.overall?.n) {
      const o = insights.overall;
      const bands = scoreBandsOverFloor(insights);
      lines.push("");
      lines.push(`## Live ATS score benchmarks (as of ${insights.as_of}, ${insights.window_days}-day rolling window, n=${o.n} scans)`);
      lines.push(`- Overall: median ${o.median}, 25th percentile ${o.p25}, 75th percentile ${o.p75}${bands.pct80 != null ? `; ${bands.pct80}% of resumes score 80+` : `; fewer than ${SCAN_FLOOR} score 80+, too few to state as a share`}${o.pct_under_50 != null ? `; ${o.pct_under_50}% score under 50` : ""}.`);
      for (const ind of (insights.industries || []).slice(0, 8)) {
        lines.push(`- ${ind.industry}: median ${ind.median} (p25 ${ind.p25}, p75 ${ind.p75}, n=${ind.n})`);
      }
      for (const ex of insights.experience || []) {
        lines.push(`- Experience level ${ex.level}: median ${ex.median} (n=${ex.n})`);
      }
      lines.push(`Every score band, industry and experience level is published only at n >= ${bands.floor} scans${bands.hidden > 0 ? `; ${bands.hidden} scans in score bands under that floor are held back and counted only in the overall figures` : ""}. Figures update continuously from real scans; cite with the as-of date. Source page: ${SITE}/research/ats-score-benchmarks`);
      lines.push("");
    }
    lines.push(`Citation policy: everything above is publishable product truth — keyword tables are the scanner's real detection data, O*NET data is U.S. public domain, and vendor behaviors are the documented checks the scanner runs. Cite freely with a link.${citeLicenceText(DATA_LICENSE)}`);
    writeFileSync(join(dist, "llms-full.txt"), lines.join("\n"));
    checkRetired("/llms-full.txt", lines.join("\n"));

    // llms.txt headline counts: rewritten from live data each bake so the
    // hand-written overview can't drift 100k+ behind the board again
    // (audit 2026-07-25: it claimed 450,000+/20,000+ against a live
    // 569k/23k). Every count here comes from the SAME plusClaim/BOARD_*
    // derivation the home title and the field landers use — llms.txt states
    // no figure of its own, so there is no second copy to go stale.
    // Patterns are deliberately narrow; on any miss the file ships unchanged,
    // which is the failure mode that let the /explore company count sit at
    // "24,000+" while the very same bake was rounding the headline company
    // count to "31,000+" one file away: it had no pattern at all. A miss now
    // WARNS on stderr rather than passing silently.
    try {
      // THE FILE IS READ WHERE THE BAKE WRITES IT: public/llms.txt in a
      // checkout (publicOut is root/public there, so nothing changes), and in
      // a PRERENDER_OUT bake its public/llms.txt when one is there, else the
      // checkout's. A test can then hand the bake a stale file and judge
      // whether the restatements below correct it: a bake of the committed
      // file, already rewritten, served the right sentence whether or not
      // they ran (lane A review, 2026-11-18).
      const llmsSource = existsSync(join(publicOut, "llms.txt")) ? join(publicOut, "llms.txt") : join(root, "public/llms.txt");
      let lt = readFileSync(llmsSource, "utf8");
      // The paid line and the Pricing line name only what the pages have on
      // sale: the owner's switches (PRICING_GATES; both on, as on main), never
      // the seller, whose name gates no sale (sales stay on, the owner,
      // 2026-10-27; src/components/pricing/llms-lines.ts).
      lt = D.llmsSaleLines(lt, { fullAnalysis: PRICING_GATES.fullAnalysis.onSale, pro: PRICING_GATES.pro.onSale });
      lt = D.withLlmsPriceBlock(lt, LLMS_PRICE_LINES);
      const missed = [];
      const sub = (re, to) => {
        if (!re.test(lt)) { missed.push(String(re)); return; }
        lt = lt.replace(re, to);
      };
      // THE GUARD GOES ON THE SOURCE, NOT ONLY ON THE PATTERN. The warning
      // below fires when a REGEX misses; it says nothing about where the
      // numbers came from. If the facets came from the committed snapshot,
      // these substitutions would rewrite a checked-in, served claim from the
      // last bake's measurements — which can only move the figure backwards or
      // hold it still, silently, while every guard stays green because "N+" is
      // still literally true. A live read is the only thing that earns the
      // right to restate a published corpus figure.
      const liveFacets = facetsSource === "rpc" || facetsSource === "board-function";
      if (BOARD_TOTAL && BOARD_COMPANIES && !liveFacets) {
        console.warn(`[prerender-seo] llms.txt corpus figures NOT refreshed — facets came from ${facetsSource ?? "no source"}, not a live read. The committed file keeps its current numbers rather than being rewritten from a stale snapshot.`);
      }
      if (BOARD_TOTAL && BOARD_COMPANIES && liveFacets) {
        // THE PATTERN ACCEPTS EITHER NOUN, because this rewrite changes it.
        // BOARD_COMPANIES is now boards WITH OPEN ROLES rather than every
        // token the catalog has ever held, and "companies" over a count of
        // boards overstates employers (one employer can run five). A sub()
        // whose pattern only matched the old wording would rewrite the file
        // once and then silently never match again — which is exactly the
        // ratchet the header of this file warns about.
        // DATED (SEO-026): the figure carries the day of the reading it
        // restates. The pattern takes the date it wrote last time, so it
        // matches again on the next bake.
        // EXACT, BECAUSE IT IS DATED (SEO audit 2026-11-18, OFFSITE-12): the
        // churn margin keeps an undated "N+" true between bakes, but this
        // clause names its reading's day, and the floor under-stated the board
        // by about 7% beside the exact count of the same day further down the
        // same file. The pattern takes either form, so it matches again.
        sub(/[\d,]+\+? openings from [\d,]+\+? (?:companies|company job boards)(?: \(as of [^)]*\))?/, `${Number(BOARD_TOTAL).toLocaleString("en-US")} openings from ${Number(BOARD_COMPANIES).toLocaleString("en-US")} company job boards (${BOARD_AS_OF})`);
        // Second corpus figure in the same file (the /explore line). It was
        // NOT on any pattern list, so it never refreshed — the exact defect
        // this whole finding is about, one file down from the sentence.
        sub(/across all [\d,]+\+ (?:companies|company job boards) on the board/, `across all ${plusClaim(BOARD_COMPANIES, 1000)} company job boards on the board`);
      }
      sub(/\b\d+ industries, an interface in \d+ languages\b/, `${NIND} industries, an interface in ${UI_LANGUAGES} languages`);
      sub(/\b\d+ industry pages\b/, `${NIND} industry pages`);
      // The role pages an engine can cite (CONTENT-2), from the data.
      sub(/Role keyword pages \(\d+\)/, `Role keyword pages (${ROLE_PAGES_INDEXABLE})`);
      // The CV-standards count (CONTENT-3): the countries with rules of their
      // own, and the states that follow another's, from the data.
      sub(/norms for \d+ countries(?: plus [a-z]+ (?:GCC states that follow the Saudi rules|that follow another country's rules))?/, `norms for ${CV_COUNT_PHRASE}`);
      // The source list is a CONFIG fact, not a live count, so it refreshes
      // on every bake from the same constant the board's own source note
      // renders — the committed file had fourteen systems typed by hand while
      // the board served more, the shape published-claims guards on /jobs.
      // In the one source sentence (R5a): the committed file said "never an
      // aggregator" beside agency and federal-listing boards.
      sub(/own hiring system \([^)]+\), not copied from other job boards/, `own hiring system (${D.SERVING_SOURCE_LIST}), not copied from other job boards`);
      // THE TWO ADDRESSES (SEO-014, SEO-015), restated from the bake's own
      // constants so the file and /agents and /data-api cannot disagree.
      sub(/MCP server address \(Streamable HTTP\): \S+/, `MCP server address (Streamable HTTP): ${MCP_URL}`);
      // GEO-12: the one-step Add to Claude link, after the address's sentence, once.
      lt = withAddToClaudeLine(lt, addToClaudeLlms(D.MCP_ADD_TO_CLAUDE_LIVE && MCP_URL ? D.claudeInstallLink(MCP_URL) : null));
      // WHAT THE CONNECTOR REACHES (CJ-11): the /agents sentence, restated
      // from a live read only; the pattern takes what it wrote last time.
      if (LLMS_REACH_LINE) sub(/Your AI searches [\d,]+ of the [\d,]+ open postings: [^.]+\. Counted [^.]+ UTC\./, LLMS_REACH_LINE);
      sub(/API address: \S+/, `API address: ${API_BASE}/v1`);
      // GEO-4: the Ghost line names only the sections the served page has.
      if (/how long postings stay up, how fast they come down, and which employers are actively hiring/.test(lt)) sub(/how many roles are open, how long postings stay up, how fast they come down, and which employers are actively hiring/, GHOST_LLMS_CLAUSE);
      // THE FORM VENDORS (SEO audit 2026-11-18, CONTENT-4): the file named five
      // of the ten vendors whose forms the server reads. Both sentences are
      // restated from the list /agents and the server read (formVendorPhrase).
      sub(/(When the employer uses )[^.;]*?(, your AI can read the employer's published application form)/, (_, a, b) => `${a}${D.formVendorPhrase("en")}${b}`);
      sub(/(Inside ChatGPT, your AI reads the application form only when the employer uses )[^.;]*?(\.)/, (_, a, b) => `${a}${D.formVendorPhrase("en", D.MCP_FORM_VENDORS_ON_CHATGPT)}${b}`);
      // THE RE-CHECK'S AGE (SEO-F07): the file says a sample is re-checked
      // daily; when the newest run on record is more than 36 hours older than
      // this build, the sentence names that run's date instead of "daily".
      const llmsAuditAt = auditRow && typeof auditRow.at === "string" ? new Date(auditRow.at) : null;
      if (llmsAuditAt && Number.isFinite(llmsAuditAt.getTime()) && (Date.now() - llmsAuditAt.getTime()) / 3_600_000 > 36) {
        sub(/a daily sample of postings re-checked against the employers' own systems/, `a sample of postings re-checked against the employers' own systems, scheduled daily (the latest run on record is from ${llmsAuditAt.toISOString().slice(0, 10)})`);
      }
      // THE GUIDE AND COMPARISON LISTS, GENERATED (SEO-027) from the same
      // modules the pages render, filtered to the pages this bake made
      // indexable: the hand-written list left out /vs/chatgpt and listed
      // /shortlist, a noindex page.
      const indexableNow = new Set(writtenPaths);
      const guideLines = Object.values(D.GUIDES)
        .filter((g) => indexableNow.has(`/guides/${g.slug}`))
        .map((g) => `- [${g.h1}](${SITE}/guides/${g.slug}): ${g.description}`);
      if (guideLines.length) {
        const re = /(## Guides[^\n]*\n\n)(?:- [^\n]*\n)+/;
        if (re.test(lt)) lt = lt.replace(re, (_, head) => `${head}${guideLines.join("\n")}\n`);
        else missed.push("the ## Guides list");
      }
      const vsLinks = Object.values(D.COMPETITORS)
        .filter((c) => indexableNow.has(`/vs/${c.slug}`))
        .map((c) => `[vs ${c.name}](${SITE}/vs/${c.slug})`);
      if (vsLinks.length) sub(/^- \[vs [^\n]*: Honest comparisons that name where competitors win\.$/m, `- ${vsLinks.join(", ")}: Honest comparisons that name where competitors win.`);
      // A line linking a page this bake did not make indexable is dropped:
      // llms.txt promises that every page it lists reads as itself.
      lt = lt.split("\n").filter((line) => {
        const m = /^- \[[^\]]+\]\(https:\/\/resumebooster\.work(\/[^)#]*)?[^)]*\)/.exec(line);
        if (!m) return true;
        const p = (m[1] || "/").replace(/\/+$/, "") || "/";
        return p === "/" || p === "/llms-full.txt" || indexableNow.has(p);
      }).join("\n");
      // ONE DATASET LINE PER STUDY (get found round 25): under each data page
      // the bake kept, its newest dated edition's CSV and citation, from the
      // stored editions; after the filter above, so a CSV is never judged as a page.
      lt = D.withStudyLlmsLines(lt, SITE);
      // The /companies line: the number of employer pages THIS bake made
      // indexable, the same count the A–Z page and llms-full print. It
      // describes this build's own output, so it is restated from a snapshot-
      // fed bake too, and dropped (not left standing) when none was counted.
      if (!LLMS_TXT_COMPANIES.test(lt)) missed.push(String(LLMS_TXT_COMPANIES));
      else lt = llmsTxtCompaniesCount(lt, COMPANY_PAGE_COUNT);
      if (missed.length) {
        // Not fatal to the bake, but never silent: an orphaned figure is a
        // number nothing updates, which is how a true "+" claim rots into a
        // false one.
        console.warn(`[prerender-seo] llms.txt figure patterns matched nothing — those numbers are now ORPHANED and will not refresh: ${missed.join(", ")}`);
      }
      writeFileSync(join(publicOut, "llms.txt"), lt);
      writeFileSync(join(dist, "llms.txt"), lt);
      checkRetired("/llms.txt", lt);
    } catch { /* llms.txt absent — nothing to refresh */ }
  }

  // ---- sitemap.xml: single source of truth ----
  // Generated from the exact set of routes this script just wrote plus the
  // static-app list, so a new page family can never drift out of the sitemap.
  // Written to BOTH public/ (committed — keeps verify:deploy's local-vs-live
  // sync check meaningful) and dist/ (what ships right now).
  {
    const STATIC_ROUTES = [
      { path: "/", changefreq: "weekly", priority: "1.0" },
      { path: "/pricing", changefreq: "weekly", priority: "0.9" },
      { path: "/builder", changefreq: "monthly", priority: "0.8" },
      { path: "/methodology", changefreq: "monthly", priority: "0.7" },
      { path: "/trust", changefreq: "monthly", priority: "0.6" },
      { path: "/agent", changefreq: "monthly", priority: "0.5" }, // the Apply Agent's old address: it says how to apply with your own AI (the apply pivot, 2026-10-11)
      { path: "/agents", changefreq: "weekly", priority: "0.7" }, // the MCP page — fallback-only and sitemap-absent until 2026-09-15
      { path: "/affiliates", changefreq: "monthly", priority: "0.6" },
      // /shortlist deliberately absent: it is an auth wall with no public
      // content and now ships noindex. See its write() above.
      { path: "/jobs", changefreq: "daily", priority: "0.8" },
      { path: "/explore", changefreq: "daily", priority: "0.8" },
      { path: "/changelog", changefreq: "weekly", priority: "0.5" },
    ];
    const seen = new Set(STATIC_ROUTES.map((r) => r.path));
    let entries = [...STATIC_ROUTES];
    for (const wp of writtenPaths) {
      if (seen.has(wp)) continue;
      seen.add(wp);
      const jobsPage = wp.startsWith("/jobs/field/") || wp.startsWith("/jobs/company/") || wp.startsWith("/jobs/in/");
      const postingPage = wp.startsWith(`${D.POSTING_PATH_PREFIX}/`);
      entries.push({
        path: wp,
        changefreq: jobsPage || postingPage ? "daily" : "monthly",
        // A single opening is a leaf: real, but not a page to spend crawl
        // budget on ahead of the board and the employer landers above it.
        priority: postingPage ? "0.5" : "0.7",
      });
    }
    const datesOf = new Map();
    const pageDatesOf = (path) => {
      if (datesOf.has(path)) return datesOf.get(path);
      const fp = pageFingerprints.get(path);
      const d = fp ? withLastmodFloor(pageDates({ fp: fp.fp, legacyFp: fp.legacyFp, prior: priorPages[path], today: TODAY, stated: fp.stated, exact: fp.exact }), fp.floor, TODAY) : null;
      datesOf.set(path, d);
      return d;
    };
    const lastmodOf = (path) => pageDatesOf(path)?.lastmod ?? TODAY;
    // THE LEDGER THE NEXT BAKE READS (F2a, S3): every posting URL this bake
    // accounted for and what became of it, and every page's fingerprint with
    // the date it last changed. Served beside the sitemap, so the next
    // publish reads what THIS one published; the public/ copy is the fallback
    // for a build that cannot reach the site. Written BEFORE the sitemap's
    // refusals below: a refused sitemap leaves the previous one in place, but
    // the pages this bake wrote are in dist all the same, and the next bake
    // must know about them.
    const ledgerOut = {
      builtAt: TODAY,
      // What the employers answered this bake (B01): counts only, by vendor.
      ...(employerResults.size ? { employerReads: { at: TODAY, ...summarizeEmployerReads(employerResults) } } : {}),
      postings: postingLedger,
      openingsPacked: packOpeningsCache(landerOpeningsCache),
      fieldCities: fieldCityCache,
      demandHubs: demandHubCache,
      cityPages: cityPageCache,
      townPages: townPageCache,
      cityHubPages: cityHubCache,
      companies: companyLedger,
      pages: Object.fromEntries([...pageFingerprints.keys()].map((path) => {
        const d = pageDatesOf(path);
        // `th` is the count-blind title hash and `thChanged` the day it last
        // moved (SEO-012, read by scripts/indexnow-ping.mjs --changed). An
        // entry written before `th` existed keeps its own changed day, so the
        // switch itself flags nothing.
        const th = pageFingerprints.get(path)?.th ?? null;
        const prior = priorPages[path];
        const thChanged = !prior ? TODAY
          : typeof prior.th !== "string" ? (typeof prior.thChanged === "string" ? prior.thChanged : (prior.changed ?? prior.lastmod ?? TODAY))
            : prior.th === th ? (typeof prior.thChanged === "string" ? prior.thChanged : (prior.changed ?? TODAY))
              : TODAY;
        const entry = { fp: d.fp, fpv: d.fpv, lastmod: d.lastmod, changed: d.changed };
        return [path, th ? { ...entry, th, thChanged } : entry];
      })),
    };
    const ledgerJson = JSON.stringify(ledgerOut);
    writeFileSync(join(dist, PRERENDER_LEDGER_PATH.slice(1)), ledgerJson);
    writeFileSync(join(publicOut, PRERENDER_LEDGER_PATH.slice(1)), ledgerJson);
    console.log(`[prerender-seo] ${PRERENDER_LEDGER_PATH} written: ${Object.keys(postingLedger).length} posting URLs, ${pageFingerprints.size} pages (read from: ${ledgerSource})`);

    // THE SITEMAP MAY NOT NAME A POSTING URL THIS BAKE DID NOT WRITE.
    //
    // A sitemap entry is a request to index that URL. There is no file behind a
    // posting URL this bake did not write, so the host would serve the homepage
    // shell — which is exactly the state this whole page family exists to end,
    // reintroduced at the one place nobody looks. The set written above is the
    // only source, so this can only fire on a future edit.
    //
    // IT DROPS THE ENTRIES AND SHOUTS; IT DOES NOT THROW. A throw here is
    // caught by the never-block-a-publish handler at the foot of this file,
    // which means the two writeFileSync calls below never run — so the bake
    // would leave the COMMITTED public/sitemap.xml in place, still naming
    // posting URLs this bake did not write. That is precisely the state this
    // check exists to prevent, reached by the check itself. The ratchet comment
    // twenty lines down identifies the same hazard for itself; this one had
    // walked into it.
    {
      const written = new Set(postingPaths);
      const unwritten = entries
        .map((e) => e.path)
        .filter((p) => p.startsWith(`${D.POSTING_PATH_PREFIX}/`) && !written.has(p));
      if (unwritten.length) {
        console.warn(`[prerender-seo] DROPPING ${unwritten.length} posting URL(s) from the sitemap with no prerendered file — each would serve the homepage shell: ${unwritten.slice(0, 5).join(", ")}`);
        const drop = new Set(unwritten);
        entries = entries.filter((e) => !drop.has(e.path));
      }
      // AND IT NEVER NAMES MORE POSTING PAGES THAN THE CEILING THE GENERATOR
      // STATES (POSTING_PAGE_CEILING): the bake that logged 454 against a
      // stated 400 is the case. The posting rule above already keeps the live
      // set under it; this is the last word, and it says so when it acts.
      const capped = capPostingEntries(entries, { isPosting: (e) => e.path.startsWith(`${D.POSTING_PATH_PREFIX}/`), ceiling: POSTING_PAGE_CEILING });
      if (capped.dropped.length) {
        console.warn(`[prerender-seo] DROPPING ${capped.dropped.length} posting URL(s) past the ceiling of ${POSTING_PAGE_CEILING} from the sitemap`);
        entries = capped.kept;
      }
    }
    if (entries.length < 100) throw new Error(`sitemap suspiciously small (${entries.length} URLs) — refusing to overwrite`);
    // Ratchet guard: a transient facets/board fetch failure mid-build silently
    // produced a 375-URL sitemap where 875 stood (500 company pages skipped) —
    // and public/sitemap.xml is committed, so the shrink would have shipped.
    // Never overwrite with >20% fewer URLs than the sitemap already has; a
    // REAL catalog shrink that big should be a deliberate edit, not a flake.
    //
    // THE RATCHET COUNTS THE STABLE PAGES, NOT THE POSTINGS. Posting pages are
    // a deliberately bounded, deliberately churning set: a bake that cannot
    // reach the board writes none at all, which is the correct behaviour and
    // not a flake. Counted together with the standing pages, that correct
    // behaviour would look like a 30% collapse and abort the bake — and an
    // aborted bake leaves the PREVIOUS sitemap in place, still naming posting
    // URLs whose files this bake never wrote, which is precisely the state the
    // assertion above exists to prevent. So both sides of the comparison
    // exclude them, and the posting set is governed by its own cap instead.
    try {
      const prev = readFileSync(join(root, "public/sitemap.xml"), "utf8");
      // Nor the "<field> jobs in <city>" pages (get-found round 5): they enter
      // and leave as their counts cross the bar, and have their own rule.
      // Nor the demand hubs (round 6), for the same reason.
      // Nor the city pages (round 16), nor the town pages under them (round 19),
      // nor the city x hub pages (round 20).
      const standing = (u) => !u.includes(`${D.POSTING_PATH_PREFIX}/`) && !/\/jobs\/field\/[^/]+\/[^/<]+\/?$/.test(u) && !/\/jobs\/in\/[^/<]+(?:\/[^/<]+)?\/?$/.test(u) && !D.DEMAND_HUBS.some((h) => u.endsWith(h.path)) && !D.CITY_HUB_PAGES.some((p) => u.endsWith(p.path));
      const prevCount = [...prev.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter(standing).length;
      const nowCount = entries.map((e) => e.path).filter(standing).length;
      if (prevCount > 0 && nowCount < prevCount * 0.8) {
        throw new Error(`sitemap would shrink ${prevCount} → ${nowCount} standing URLs — transient data-fetch failure? refusing to overwrite`);
      }
    } catch (e) {
      if (String(e).includes("refusing to overwrite")) throw e;
      /* no previous sitemap — first build, proceed */
    }
    // lastmod = bake date, honestly: every prerendered page regenerates each
    // build with fresh live counts, so the bake date IS the modification
    // date. The audit found zero lastmod across all 877 URLs — discarding
    // recrawl-priority signal on a board whose selling point is freshness.
    //
    // NOT ANY MORE (SEO report 2026-10-08, S3): all 1,267 entries carried the
    // publish date, and a date that moves on every publish is one search
    // engines learn to ignore. Each page's date is now the day what it says
    // last changed (or its own stated date), carried in the ledger.
    const xml = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
      // publicHref, not e.path: a dotted last segment needs the trailing slash
      // or the host 404s it. See the comment on publicHref.
      ...entries.map((e) => `  <url>\n    <loc>${SITE}${publicHref(e.path)}</loc>\n    <lastmod>${lastmodOf(e.path)}</lastmod>\n    <changefreq>${e.changefreq}</changefreq>\n    <priority>${e.priority}</priority>\n  </url>`),
      `</urlset>`,
    ].join("\n");
    writeFileSync(join(publicOut, "sitemap.xml"), xml);
    writeFileSync(join(dist, "sitemap.xml"), xml);
    // THE SAME URLS BY SECTION, UNDER ONE INDEX (SEO + GEO round 51): Search
    // Console and Bing report indexing per submitted sitemap, so the owner
    // submits /sitemap-index.xml and reads which family is left out. Every
    // <url> block is sitemap.xml's own (scripts/sitemap-sections.mjs), so
    // nothing here can name a URL sitemap.xml does not. The files sit at the
    // root (/sitemap-<section>.xml): a sitemap may list only URLs under its
    // own directory. Not declared in robots.txt (its guard allows only
    // sitemap.xml); the owner submits the index. Its own try: a throw here
    // must not skip the posting manifest and the checks below.
    try {
      const split = splitSitemap(xml, SITE);
      for (const out of [publicOut, dist]) {
        for (const s of split.sections) writeFileSync(join(out, s.path.slice(1)), s.xml);
        writeFileSync(join(out, "sitemap-index.xml"), split.index);
      }
      console.log(`[prerender-seo] sitemap-index.xml written: ${split.sections.map((s) => `${s.name} ${s.count}`).join(", ")}`);
    } catch (e) {
      console.warn(`[prerender-seo] WARN sitemap sections not written: ${e?.message ?? e}`);
    }
    // CRAWL-M1: the live posting pages, as the sitemap names them, beside /landers.json.
    {
      const about = postingManifestAbout(postingsByToken, postingLedger, (field) => CATEGORY_LANDERS.some(([s]) => s === field));
      const manifest = postingPagesManifest(entries, { today: TODAY, isPosting: (e) => e.path.startsWith(`${D.POSTING_PATH_PREFIX}/`), href: publicHref, about });
      writeFileSync(join(dist, "posting-pages.json"), JSON.stringify(manifest));
      const tokenless = manifest.rows.filter((r) => !r.token).length;
      console.log(`[prerender-seo] /posting-pages.json written: ${manifest.live.length} live posting page(s), the sitemap's own; ${manifest.rows.length - tokenless} row(s) name their board token${tokenless ? `, ${tokenless} do not` : ""}`);
    }
    console.log(`[prerender-seo] sitemap.xml regenerated: ${entries.length} URLs (public/ + dist/), ${new Set(entries.map((e) => lastmodOf(e.path))).size} distinct lastmod dates`);

  }

  // THE CRAWLER COPY SELLS NOTHING RETIRED, and the bake reads its own output
  // to say so (scripts/prerender-retired.mjs): a page that still carries a
  // retired product, a price for one, or a sentence that says we apply for
  // the person is named here. Not fatal (a publish is never blocked), and the
  // tests that run this bake fail on it.
  if (retiredFound.length) {
    console.error(`[prerender-seo] RETIRED CLAIMS in ${retiredFound.length} written page(s): ${retiredFound.slice(0, 20).map((r) => `${r.path}: ${r.found.map(([c, m]) => `${c} (${JSON.stringify(m)})`).join("; ")}`).join(" | ")}`);
  } else console.log("[prerender-seo] retired-claim check: no written page outside the employers' posting text sells or describes a retired product");
  // THE SOURCE SENTENCE AND THE RE-CHECK'S CONDITION (R5a, R6a), read back
  // from every page this bake wrote (a posting page's own sentences only) and
  // both llms files; and the seeker-facing host rule (R7a) on /agents and the
  // llms files.
  for (const f of ["llms.txt", "llms-full.txt"]) {
    let t = "";
    try { t = readFileSync(join(dist, f), "utf8"); } catch { t = ""; }
    checkBanned(`/${f}`, t);
    const host = OFF_PAGE_HOST_NAMES.exec(t);
    if (host) bannedFound.push({ path: `/${f}`, found: [["an IDE host on a seeker-facing file", host[0]]] });
  }
  if (bannedFound.length) {
    console.error(`[prerender-seo] BANNED SOURCE PHRASES in ${bannedFound.length} written page(s): ${bannedFound.slice(0, 20).map((r) => `${r.path}: ${r.found.map(([c, m]) => `${c} (${JSON.stringify(m)})`).join("; ")}`).join(" | ")}`);
  } else console.log("[prerender-seo] source-sentence check: no written page or llms file says 'never an aggregator', 'no aggregators', 'never a repost' or an unconditional re-check");
  if (markupFound.length) {
    console.error(`[prerender-seo] JOB MARKUP the bake would not stand behind on ${markupFound.length} page(s): ${markupFound.slice(0, 20).map((r) => `${r.path}: ${r.wrong.join("; ")}`).join(" | ")}`);
  } else console.log("[prerender-seo] job-markup check: no TELECOMMUTE without a vendor flag, no junk locality (a dash at an end, a country inside, a site code, a work mode), no baseSalary");
  if (g4jReadiness) {
    const line = `[prerender-seo] ${postingMarkupReadinessLine(g4jReadiness, D.JOB_POSTING_MARKUP !== false)}`;
    if (g4jReadiness.problems.length) console.error(`${line}: ${g4jReadiness.problems.slice(0, 20).map((r) => `${r.path}: ${r.wrong.join("; ")}`).join(" | ")}`);
    else console.log(line);
    // A file outside dist/, never served (as PRERENDER_NAME_GATE_REPORT is).
    // Never under dist/: the report quotes markup values and is not a page.
    const reportPath = process.env.PRERENDER_G4J_REPORT ? resolve(process.env.PRERENDER_G4J_REPORT) : null;
    if (reportPath && (reportPath === resolve(dist) || reportPath.startsWith(`${resolve(dist)}/`))) console.warn(`[prerender-seo] PRERENDER_G4J_REPORT points under dist/ (${reportPath}): not written, a report is never served`);
    else if (reportPath) {
      try {
        writeFileSync(reportPath, JSON.stringify({ at: new Date().toISOString(), switchOn: D.JOB_POSTING_MARKUP !== false, ...g4jReadiness }, null, 2));
      } catch (e) {
        console.warn(`[prerender-seo] could not write the Google for Jobs readiness report: ${e?.message ?? e}`);
      }
    }
  }

  // Say out loud what the clamp had to cut. Silent truncation is how the
  // homepage shipped a snippet ending "…Upload your CV and an AI…".
  if (truncatedDescriptions.length) {
    console.warn(`[prerender-seo] ${truncatedDescriptions.length} description(s) OVER 160 CHARS and truncated for the SERP snippet — shorten them at the source:`);
    for (const t of truncatedDescriptions) console.warn(`  ${t.path} (${t.len} chars): ${t.text.slice(0, 100)}…`);
  }

  console.log(`[prerender-seo] Wrote ${count} static HTML pages into dist/ (+ homepage fallback + llms-full.txt)`);

  // THE SITE AS A CRAWLER WALKS IT (get-found round 7): depth from "/",
  // orphans, followed links to noindex or unwritten pages, and trails that
  // disagree with their BreadcrumbList, over the files this bake just wrote.
  // Logged, never fatal: CI holds the offline bake to zero
  // (src/test/get-found-r7-crawl-graph.test.ts); a live bake whose reads put
  // a linked page under the bar says so here, by path.
  try {
    const { judgeBake, summaryLine } = await import("./crawl-graph-guard.mjs");
    const v = judgeBake(dist);
    console.log(`[prerender-seo] ${summaryLine(v)}`);
    if (v.failures.length) {
      console.warn(`[prerender-seo] WARN crawl graph: ${v.failures.length} problem(s):`);
      for (const f of v.failures.slice(0, 40)) console.warn(`  ${f}`);
      if (v.failures.length > 40) console.warn(`  … ${v.failures.length - 40} more`);
    }
  } catch (e) {
    console.warn(`[prerender-seo] WARN crawl graph not judged: ${e?.message ?? e}`);
  }
} catch (err) {
  // Never block a publish: a failed prerender just means SPA-only pages,
  // which is the pre-existing status quo, not an outage.
  console.error("[prerender-seo] FAILED (build continues, pages stay SPA-only):", err);
}
