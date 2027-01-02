#!/usr/bin/env node
/**
 * MACHINE-READABLE FACTS SAY WHAT THE PAGE SAYS (SEO + GEO round 54, 2027-01-01).
 *
 * Answer engines and search engines read a page twice: its visible text and
 * its JSON-LD. The rule here is the GEO rule of the programme: no cloaking.
 * Every number and date a JSON-LD block states must be text a person sees on
 * the same page. Round 54's audit found the two had drifted on the data pages
 * (temporalCoverage windows typed as 30 and 35 days beside pages that print
 * other spans), and nothing checked it.
 *
 * This step runs after the bake (vite.config.ts, after the critical CSS and
 * before scripts/llms-facts.mjs) and does two things to the built dist, and
 * only to it:
 *
 *  1. ONE facts.json PER INDEX PAGE (Ghost Job Index, Weekly Hiring Trends,
 *     Entry-Level Index) at /data/<page>/facts.json: each figure section the
 *     baked page prints, its figures, its method note, its measured time, and
 *     the page's source sentence and citation line. Every string is read out
 *     of the page's own baked HTML, so the file cannot say a number the page
 *     does not. The page then links the file (a line after "How to cite",
 *     which the React page prints too: src/components/data/IndexFactsLink.tsx)
 *     and its Dataset names it as a free DataDownload. No file is written for
 *     a page whose bake printed no figure section, and then no link either.
 *
 *  2. A GUARD (jsonLdProblems): for every baked page, each JSON-LD date
 *     (dateModified, datePublished, dateCreated, datePosted, validThrough,
 *     both ends of temporalCoverage) must be printed on the page, at the
 *     minute where the page prints that day with a time; each number in a
 *     JSON-LD name, description, Question or Answer, and each price or salary
 *     value, must be printed on the page; each FAQ question and answer and
 *     each breadcrumb name must be the page's own text. A coverage start the
 *     page does not print passes only when the page states the span as
 *     "N days" (the window is printed, not typed). Problems are printed;
 *     like the bake, a problem never blocks a publish. `--check DIR` exits 1
 *     on any problem and writes nothing.
 *
 * No number in this module is a fact: the window comes from the page, never
 * from a literal here (the WINDOW-90 ramp moves it).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SITE = "https://resumebooster.work";

/** The index pages that get a facts.json, in the order llms.txt lists them. */
export const FACT_INDEXES = [
  { name: "Ghost Job Index", path: "/ghost-job-index" },
  { name: "Weekly Hiring Trends", path: "/hiring-trends" },
  { name: "Entry-Level Index", path: "/entry-level-index" },
];

/** Where an index page's facts file is served. */
export const factsPathOf = (pagePath) => `/data${pagePath}/facts.json`;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const decode = (s) => String(s ?? "")
  .replace(/&nbsp;|&#160;/g, " ")
  .replace(/&middot;|&#183;/g, "·")
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&ndash;/g, "–").replace(/&mdash;/g, "—").replace(/&hellip;/g, "…")
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&amp;/g, "&");

/** Whitespace folded, and no space left before the punctuation a closing tag stood in front of ("CC BY 4.0</a>."). */
const squash = (s) => String(s ?? "").replace(/\s+/g, " ").replace(/ ([.,;:)])(?=\s|$)/g, "$1").trim();

/** Visible text of the body: scripts, styles, templates and noscript out; tags out; entities decoded. */
export function visibleText(html) {
  const h = String(html ?? "");
  const at = h.search(/<body[\s>]/i);
  return squash(decode((at > -1 ? h.slice(at) : h)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<template[\s\S]*?<\/template>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")));
}

/** Every JSON-LD block of a page, parsed; a block that is not JSON is reported as such. */
export function jsonLdBlocks(html) {
  const out = [];
  for (const m of String(html ?? "").matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { out.push({ data: JSON.parse(m[1]) }); } catch (e) { out.push({ error: String(e?.message ?? e) }); }
  }
  return out;
}

/** The ways the site prints one UTC day: 2026-12-31, 31 Dec 2026, Dec 31, 2026, December 31, 2026, 31 December 2026; and, when the page prints the year, Dec 31. */
export function dayForms(iso, text = "") {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return [iso];
  const [y, mo, d] = [m[1], Number(m[2]), Number(m[3])];
  const long = MONTHS[mo - 1], short = long.slice(0, 3);
  const forms = [iso, `${d} ${short} ${y}`, `${short} ${d}, ${y}`, `${long} ${d}, ${y}`, `${d} ${long} ${y}`];
  if (text.includes(y)) forms.push(`${short} ${d}`, `${d} ${short}`);
  return forms;
}

/** Whether `needle` occurs in `text` as its own token (not inside a longer number or word). */
const hasToken = (text, needle) => {
  const esc = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w,.])${esc}(?![\\w]|[,.]\\d)`).test(text);
};

const printsDay = (text, iso) => dayForms(iso, text).some((f) => hasToken(text, f));

/** A JSON-LD date value: its UTC day, and its minute when it carries a time. */
function instant(v) {
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { day: s, minute: null };
  // A time with no offset is read as UTC, never as the build machine's zone.
  const t = Date.parse(/T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(s) ? `${s}Z` : s);
  if (!Number.isFinite(t)) return null;
  const iso = new Date(t).toISOString();
  return { day: iso.slice(0, 10), minute: /T\d{2}:\d{2}/.test(s) ? iso.slice(11, 16) : null };
}

const DATE_KEYS = new Set(["dateModified", "datePublished", "dateCreated", "datePosted", "validThrough", "uploadDate", "startDate", "endDate"]);
const TEXT_KEYS = new Set(["name", "headline", "description", "text", "disambiguatingDescription", "alternativeHeadline", "caption"]);
const NUMBER_KEYS = new Set(["price", "minValue", "maxValue", "lowPrice", "highPrice", "numberOfItems", "ratingValue", "reviewCount", "totalJobOpenings"]);
/** Numbers inside a text value: 1,462,394 · 98.5 · 45 · 2026 (a lone digit is prose, not a figure). */
const NUMBER_IN_TEXT = /(?<![\w.,])\d[\d,]*(?:\.\d+)?(?![\w])/g;

/** The forms the page may print a JSON-LD number in: 45, 45.00, 1,234, 1234. */
const numberForms = (n) => {
  const x = Number(n);
  if (!Number.isFinite(x)) return [String(n)];
  const s = new Set([String(n), String(x), x.toLocaleString("en-US"), x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })]);
  if (Number.isInteger(x) && Math.abs(x) >= 1000) s.add(`${Math.round(x / 1000)}k`).add(`${Math.round(x / 1000)}K`);
  return [...s];
};

/** Whether the page states a span of exactly `n` days ("30 days", "30-day", "90 days"). */
const printsSpan = (text, n) => new RegExp(`(?<![\\d,.])${n}(?:[ -]days?\\b|-day\\b)`).test(text);

/**
 * What a page's JSON-LD says that its visible text does not, as sentences.
 * Judged per value: a page may print more than its markup, never less.
 */
export function jsonLdProblems(html, { path = "" } = {}) {
  const text = visibleText(html);
  const flat = text.replace(/\s+/g, "");
  const problems = [];
  const at = path ? `${path}: ` : "";
  // The minutes the page prints beside each day ("2026-12-31 23:15 UTC").
  const printedMinutes = new Map();
  for (const m of text.matchAll(/\b(\d{4}-\d{2}-\d{2})[ T,]+(\d{2}:\d{2})\s*UTC\b/g)) {
    if (!printedMinutes.has(m[1])) printedMinutes.set(m[1], new Set());
    printedMinutes.get(m[1]).add(m[2]);
  }
  const checkDate = (type, key, v, node) => {
    const i = instant(v);
    if (!i) { problems.push(`${at}${type}.${key} "${v}" is not a date`); return; }
    if (!printsDay(text, i.day)) {
      // A JobPosting's validThrough is its datePosted plus the window the page
      // prints ("served for at most N days"), or it must be printed itself.
      const from = key === "validThrough" && typeof node?.datePosted === "string" ? instant(node.datePosted) : null;
      const span = from ? Math.round((Date.parse(i.day) - Date.parse(from.day)) / 86_400_000) : null;
      if (from && printsDay(text, from.day) && printsSpan(text, span)) return;
      problems.push(`${at}${type}.${key} says ${i.day}; the page prints no such day`);
      return;
    }
    const mins = printedMinutes.get(i.day);
    if (i.minute && mins && !mins.has(i.minute)) problems.push(`${at}${type}.${key} says ${i.day} ${i.minute} UTC; the page prints ${[...mins].map((x) => `${i.day} ${x} UTC`).join(", ")}`);
  };
  const walk = (node, type, parentKey) => {
    if (Array.isArray(node)) { for (const x of node) walk(x, type, parentKey); return; }
    if (!node || typeof node !== "object") return;
    const t = typeof node["@type"] === "string" ? node["@type"] : type;
    for (const [k, v] of Object.entries(node)) {
      if (k.startsWith("@") || k === "url" || k === "item" || k === "contentUrl" || k === "logo" || k === "sameAs" || k === "license" || k === "urlTemplate" || k === "image") continue;
      if (DATE_KEYS.has(k) && typeof v === "string") { checkDate(t, k, v, node); continue; }
      if (k === "temporalCoverage" && typeof v === "string") {
        const [a, b] = v.split("/");
        if (b && b !== "..") checkDate(t, `${k} end`, b);
        if (a && a !== "..") {
          const ia = instant(a), ib = b && b !== ".." ? instant(b) : null;
          if (!ia) problems.push(`${at}${t}.${k} start "${a}" is not a date`);
          else if (!printsDay(text, ia.day)) {
            const span = ib ? Math.round((Date.parse(ib.day) - Date.parse(ia.day)) / 86_400_000) : null;
            if (span === null || !printsSpan(text, span)) problems.push(`${at}${t}.${k} starts ${ia.day}${span !== null ? ` (${span} days before its end)` : ""}; the page prints neither that day nor a ${span ?? "?"}-day span`);
          }
        }
        continue;
      }
      if (NUMBER_KEYS.has(k) && (typeof v === "number" || (typeof v === "string" && /^\d+(?:\.\d+)?$/.test(v)))) {
        // A price of 0 is the page's "Free".
        const free = (k === "price" || k === "lowPrice") && Number(v) === 0 && /\bfree\b/i.test(text);
        if (!free && !numberForms(v).some((f) => hasToken(text, f))) problems.push(`${at}${t}.${k} is ${v}; the page prints no such number`);
        continue;
      }
      if (k === "value" && parentKey !== "referenceQuantity" && (typeof v === "number" || (typeof v === "string" && /^\d+(?:\.\d+)?$/.test(v)))) {
        if (!numberForms(v).some((f) => hasToken(text, f))) problems.push(`${at}${t}.value is ${v}; the page prints no such number`);
        continue;
      }
      // variableMeasured is a list of names; each is held like a text value.
      if (k === "variableMeasured" && Array.isArray(v)) {
        for (const x of v) if (typeof x === "string") walk({ "@type": t, variableMeasured: x }, t, parentKey);
        continue;
      }
      if ((TEXT_KEYS.has(k) || k === "variableMeasured") && typeof v === "string") {
        for (const m of v.matchAll(NUMBER_IN_TEXT)) {
          const n = m[0].replace(/[,.]$/, "");
          if (n.length < 2 && !/,/.test(n)) continue;
          if (!hasToken(text, n)) problems.push(`${at}${t}.${k} says "${n}"; the page prints no such number`);
        }
        // A FAQ question or answer, and a breadcrumb's name, are the page's own words.
        if ((t === "Question" && k === "name") || (t === "Answer" && k === "text") || (t === "ListItem" && k === "name")) {
          const s = squash(decode(v));
          // Compared with every space out: inline markup on the page ("<a>searching</a>'s")
          // leaves a space the JSON-LD string has no reason to carry.
          if (s && !flat.includes(s.replace(/\s+/g, ""))) problems.push(`${at}${t}.${k} "${s.length > 90 ? `${s.slice(0, 90)}…` : s}" is not printed on the page`);
        }
      }
      if (v && typeof v === "object") walk(v, t, k);
    }
  };
  for (const b of jsonLdBlocks(html)) {
    if (b.error) { problems.push(`${at}a JSON-LD block is not valid JSON (${b.error})`); continue; }
    walk(b.data, undefined, undefined);
  }
  return problems;
}

// ---------------------------------------------------------------------------
// facts.json

const textOf = (frag) => squash(decode(String(frag ?? "")
  .replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1>/gi, " ")
  .replace(/<[^>]+>/g, " ")));
const MEASURED = /\b(?:Measured|measured|Counted|counted)\b[^.]*?(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC/;

/**
 * One block of a page: its figures, its tables, its figure sentences, its
 * method note and the time that note says it was measured. The bake prints
 * figures in three shapes, all read here: a bold value leading a list item
 * ("<li><b>771,681</b> — open roles"), a value/label tile pair (data-v,
 * data-l), and bold figures inside a sentence; rows are table rows or list
 * items of data-c cells.
 */
function blockFacts(html, heading) {
  // Nothing a person cannot see is read: scripts, styles, templates, noscript.
  const frag = String(html ?? "").replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1>/gi, " ");
  const figures = [];
  const tiles = /<(\w+)\b[^>]*\bdata-v=""[^>]*>([\s\S]*?)<\/\1>\s*<(\w+)\b[^>]*\bdata-l=""[^>]*>([\s\S]*?)<\/\3>/g;
  for (const t of frag.matchAll(tiles)) {
    const figure = textOf(t[2]);
    if (figure) figures.push({ figure, says: textOf(t[4]) });
  }
  const rest = frag.replace(tiles, " ");
  const rows = [];
  for (const li of rest.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)) {
    const cells = [...li[1].matchAll(/<(\w+)\b[^>]*\bdata-c=""[^>]*>([\s\S]*?)<\/\1>/g)].map((x) => textOf(x[2]));
    if (cells.length) { rows.push(cells); continue; }
    const fig = /^\s*<b\b[^>]*>([\s\S]*?)<\/b>/.exec(li[1]);
    if (!fig) continue;
    const figure = textOf(fig[1]);
    const says = textOf(li[1].slice(fig.index + fig[0].length)).replace(/^—\s*/, "");
    if (figure) figures.push({ figure, says });
  }
  const tables = [];
  for (const tb of rest.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)) {
    const head = /<thead\b[^>]*>([\s\S]*?)<\/thead>/.exec(tb[1]);
    const columns = head ? [...head[1].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((x) => textOf(x[1])) : [];
    const bodyRows = head ? tb[1].replace(head[0], "") : tb[1];
    const trs = [...bodyRows.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
      .map((r) => [...r[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((x) => textOf(x[1])))
      .filter((r) => r.length);
    const caption = textOf(/<caption\b[^>]*>([\s\S]*?)<\/caption>/.exec(tb[1])?.[1]);
    if (trs.length) tables.push({ ...(caption ? { caption } : {}), columns, rows: trs });
  }
  if (rows.length) tables.push({ columns: [], rows });
  // Figure sentences: a paragraph (not small print) with a bold figure in it.
  const noTables = rest.replace(/<table\b[\s\S]*?<\/table>/g, " ").replace(/<(?:ul|ol)\b[\s\S]*?<\/(?:ul|ol)>/g, " ");
  const sentences = [];
  for (const pm of noTables.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)) {
    if (/class="[^"]*text-xs/.test(pm[1])) continue;
    const bold = [...pm[2].matchAll(/<b\b[^>]*>([\s\S]*?)<\/b>/g)].map((x) => textOf(x[1])).filter((x) => /\d/.test(x));
    if (bold.length) sentences.push({ figures: bold, text: textOf(pm[2]) });
  }
  if (!figures.length && !tables.length && !sentences.length) return null;
  // The method: the block's small-print notes, in page order.
  const notes = [...noTables.matchAll(/<p\b[^>]*class="[^"]*text-xs[^"]*"[^>]*>([\s\S]*?)<\/p>/g)].map((x) => textOf(x[1])).filter(Boolean);
  // Each note as printed: joined, two notes a list apart would not be page text.
  const method = notes.length ? notes : null;
  const mm = notes.map((n) => MEASURED.exec(n)).find(Boolean);
  // No minute printed: the day a note calls measured or counted, never any date in it.
  const day = mm ? null : notes.map((n) => /\b(?:Measured|measured|Counted|counted)\b[^.]*?(\d{4}-\d{2}-\d{2})\b/.exec(n)?.[1]).find(Boolean) ?? null;
  return { heading, figures, ...(tables.length ? { tables } : {}), ...(sentences.length ? { sentences } : {}), method, measured: mm ? `${mm[1]}T${mm[2]}:00Z` : day };
}

/**
 * The page's figure blocks, read from its baked HTML between its H1 and its
 * citation line (the dated study editions below carry their own CSV): each
 * <section> with an H2 is a block under that heading, and whatever figures
 * stand outside every section (a first-screen list of tiles) are a block
 * under the page's H1.
 */
export function figureSections(html) {
  const h = String(html ?? "");
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(h);
  const from = h1 ? h1.index + h1[0].length : 0;
  const cite = h.indexOf("<strong>How to cite:</strong>", from);
  const body = h.slice(from, cite > -1 ? h.lastIndexOf("<p", cite) : h.length);
  const out = [];
  let loose = body;
  for (const m of body.matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/g)) {
    loose = loose.replace(m[0], " ");
    // A section with no heading of its own (a row of tiles) is listed with none.
    const heading = textOf(/<h2\b[^>]*>([\s\S]*?)<\/h2>/.exec(m[1])?.[1]) || null;
    const b = blockFacts(m[1], heading);
    if (b) out.push(b);
  }
  const top = blockFacts(loose, textOf(h1?.[1]) || null);
  if (top) out.unshift(top);
  return out;
}

/** The facts object for one baked index page, or null when the page printed no figure section. */
export function indexFacts(html, { name, path }) {
  const sections = figureSections(html);
  if (!sections.length) return null;
  const h = String(html ?? "");
  const cite = /<p[^>]*><strong>How to cite:<\/strong>([\s\S]*?)<\/p>/.exec(h);
  const citation = cite ? textOf(cite[1]) : null;
  const licence = cite ? /<a href="([^"]+)" rel="license">/.exec(cite[1])?.[1] ?? null : null;
  // The page's source sentence: the paragraph naming the official job boards it reads.
  const source = [...h.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((x) => textOf(x[1])).find((p) => /official (?:company )?job boards/.test(p)) ?? null;
  const dataset = jsonLdBlocks(h).map((b) => b.data).find((d) => d && d["@type"] === "Dataset" && String(d["@id"] ?? "").endsWith("#dataset"));
  const times = sections.map((s) => s.measured).filter(Boolean).sort();
  // The first-screen answer sentence, when the page prints one.
  const answer = textOf(/<p\b[^>]*\bdata-(?:[a-z]+-)?answer=""[^>]*>([\s\S]*?)<\/p>/.exec(h)?.[1]) || null;
  return {
    name,
    page: `${SITE}${path}`,
    about: "Every string in this file is copied from the page above as it was built; the page is the source of truth, and the live page re-reads its figures when it opens in a browser.",
    measured: dataset?.dateModified ?? times[times.length - 1] ?? null,
    ...(dataset?.temporalCoverage ? { temporalCoverage: dataset.temporalCoverage } : {}),
    ...(answer ? { answer } : {}),
    source,
    citation,
    ...(licence ? { license: licence } : {}),
    sections,
  };
}

const LINK_MARK = "data-facts-link";

/** The visible line linking the facts file (the React page prints the same words). */
export const factsLinkHtml = (pagePath) =>
  `<p class="text-xs text-muted-foreground" ${LINK_MARK}=""><strong>Machine-readable figures:</strong> <a href="${factsPathOf(pagePath)}">${factsPathOf(pagePath)}</a> — each figure above with its method, the time it was measured and its source, as JSON.</p>`;

/** The page with the link after its citation line and its Dataset naming the file; unchanged when already done or when the page has no citation line. */
export function withFactsLink(html, pagePath) {
  let h = String(html ?? "");
  if (!h.includes(LINK_MARK)) {
    const m = /<p[^>]*><strong>How to cite:<\/strong>[\s\S]*?<\/p>/.exec(h);
    if (!m) return h;
    h = `${h.slice(0, m.index + m[0].length)}\n          ${factsLinkHtml(pagePath)}${h.slice(m.index + m[0].length)}`;
  }
  const url = `${SITE}${factsPathOf(pagePath)}`;
  return h.replace(/(<script\b[^>]*type="application\/ld\+json"[^>]*>)([\s\S]*?)(<\/script>)/gi, (all, open, body, close) => {
    let d;
    try { d = JSON.parse(body); } catch { return all; }
    if (!d || d["@type"] !== "Dataset" || !String(d["@id"] ?? "").endsWith(`${pagePath}#dataset`)) return all;
    const dist = Array.isArray(d.distribution) ? d.distribution : d.distribution ? [d.distribution] : [];
    if (dist.some((x) => x?.contentUrl === url)) return all;
    d.distribution = [...dist, { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: url }];
    return `${open}${JSON.stringify(d).replace(/</g, "\\u003c")}${close}`;
  });
}

// ---------------------------------------------------------------------------
// Running on a dist

const pageFile = (dist, p) => join(dist, ...p.split("/").filter(Boolean), "index.html");

function* bakedPages(dist, rel = "") {
  let names;
  try { names = readdirSync(join(dist, rel)); } catch { return; }
  for (const n of names) {
    if (rel === "" && (n === "assets" || n === "fonts" || n === "icons" || n === "logos")) continue;
    const r = rel ? `${rel}/${n}` : n;
    let st;
    try { st = statSync(join(dist, r)); } catch { continue; }
    if (st.isDirectory()) yield* bakedPages(dist, r);
    else if (n === "index.html") yield { path: `/${rel}`.replace(/\/$/, "") || "/", file: join(dist, r) };
  }
}

/** Write the facts files and links, then judge every baked page. `write: false` judges only. */
export function runOnDist(dist, { write = true } = {}) {
  if (!existsSync(join(dist, "index.html"))) return { skipped: "no dist/index.html", problems: [], written: [] };
  const written = [];
  const problems = [];
  for (const { name, path } of FACT_INDEXES) {
    const f = pageFile(dist, path);
    if (!existsSync(f)) continue;
    const html = readFileSync(f, "utf8");
    const facts = indexFacts(html, { name, path });
    const out = join(dist, ...factsPathOf(path).split("/").filter(Boolean));
    if (!facts) { if (write) problems.push(`${path}: the page printed no figure section, so no facts file was written`); continue; }
    if (write) {
      // Written only when the linked page bears out every string in it.
      const json = `${JSON.stringify(facts, null, 2)}\n`;
      const linked = withFactsLink(html, path);
      const bad = factsProblems(json, linked, path);
      if (bad.length) { problems.push(...bad, `${path}: its facts file says what the page does not, so none was written`); continue; }
      mkdirSync(join(out, ".."), { recursive: true });
      writeFileSync(out, json);
      if (linked !== html) writeFileSync(f, linked);
      written.push(factsPathOf(path));
    } else if (existsSync(out)) {
      problems.push(...factsProblems(readFileSync(out, "utf8"), readFileSync(f, "utf8"), path));
    }
  }
  let pages = 0;
  for (const { path, file } of bakedPages(dist)) {
    pages += 1;
    problems.push(...jsonLdProblems(readFileSync(file, "utf8"), { path }));
  }
  return { problems, written, pages };
}

/** A facts file that says anything its page does not, as sentences. */
export function factsProblems(json, html, path) {
  let f;
  try { f = JSON.parse(json); } catch (e) { return [`${factsPathOf(path)}: not valid JSON (${e?.message ?? e})`]; }
  const text = visibleText(html);
  const problems = [];
  const need = (s, what) => { if (s && !text.includes(s)) problems.push(`${factsPathOf(path)}: ${what} "${s.length > 80 ? `${s.slice(0, 80)}…` : s}" is not on ${path}`); };
  for (const s of f.sections ?? []) {
    need(s.heading, "the heading");
    for (const x of s.figures ?? []) { need(x.figure, "the figure"); need(x.says, "the label"); }
    for (const tb of s.tables ?? []) for (const r of tb.rows) for (const c of r) need(c, "the table cell");
    for (const x of s.sentences ?? []) need(x.text, "the sentence");
    for (const n of [].concat(s.method ?? [])) need(n, "the method note");
  }
  need(f.answer, "the answer");
  need(f.citation, "the citation");
  need(f.source, "the source sentence");
  if (!html.includes(factsPathOf(path))) problems.push(`${path}: does not link ${factsPathOf(path)}`);
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--check");
  const check = i > -1;
  const dist = resolve(check && process.argv[i + 1] ? process.argv[i + 1] : join(fileURLToPath(new URL("..", import.meta.url)), "dist"));
  let r;
  try {
    r = runOnDist(dist, { write: !check });
  } catch (e) {
    console.error(`[machine-facts] skipped: ${e?.message ?? e}`);
    process.exit(check ? 1 : 0);
  }
  if (r.skipped) console.log(`[machine-facts] skipped: ${r.skipped}`);
  else {
    if (r.written.length) console.log(`[machine-facts] wrote ${r.written.join(", ")}`);
    console.log(`[machine-facts] ${r.pages} baked pages judged, ${r.problems.length} JSON-LD or facts problem(s)`);
    for (const p of r.problems.slice(0, 200)) console.log(`[machine-facts] PROBLEM ${p}`);
  }
  process.exit(check && r.problems.length ? 1 : 0);
}
