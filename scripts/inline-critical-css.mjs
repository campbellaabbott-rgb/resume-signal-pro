#!/usr/bin/env node
/**
 * A BAKED PAGE PAINTS WITHOUT WAITING FOR THE STYLESHEET (owner, 2026-12-08:
 * "content on the site takes a long time to load for users").
 *
 * Measured: the homepage's largest paint IS its first paint (Lovable's RUM,
 * 2026-12-08: first paint 4.24 s and main content 4.33 s at p75; Playwright
 * at 1024-2560 px: the baked <h1> every time, React's swap never larger). A
 * baked page's first paint waits for two files: the HTML and the one
 * render-blocking stylesheet (/assets/index-*.css, 122 KB, 20 KB gzip), each a
 * round trip to the origin while the CDN answers cf-cache-status BYPASS.
 *
 * After the bake, this step writes into each baked page only the CSS rules
 * that page's own markup can match (every rule with no class in its selector,
 * plus each rule whose classes all appear in the page), as one <style>, and
 * turns the stylesheet <link> into a non-blocking one that applies when it
 * arrives. The page paints from the HTML alone. The full stylesheet still
 * loads at once (the app's own pages need it) and long before the app's
 * JavaScript, which is ten times its size, has run.
 *
 * Never blocks a publish: any failure leaves the page as the bake wrote it.
 * Inlining the whole stylesheet instead would add 122 KB to each of about
 * 1,350 baked files.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const unescapeIdent = (s) =>
  s.replace(/\\([0-9a-fA-F]{1,6}) ?/g, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, "$1");

/** The class names a selector requires; classes inside :not(...) are not required. */
export function selectorClasses(selector) {
  const plain = selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, "");
  const out = [];
  const re = /\.((?:\\[0-9a-fA-F]{1,6} ?|\\[^\n]|[A-Za-z0-9_ -￿-])+)/g;
  let m;
  while ((m = re.exec(plain))) out.push(unescapeIdent(m[1]));
  return out;
}

/** Split at top-level commas (none inside parentheses or brackets). */
function splitSelectors(list) {
  const out = [];
  let depth = 0, start = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c === "\\") { i++; continue; }
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "," && depth === 0) { out.push(list.slice(start, i)); start = i + 1; }
  }
  out.push(list.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

/** The index of the brace that closes the block opening at `open`, skipping strings and escapes. */
function closeOf(css, open) {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    const c = css[i];
    if (c === "\\") { i++; continue; }
    if (c === '"' || c === "'") { const q = c; i++; while (i < css.length && css[i] !== q) { if (css[i] === "\\") i++; i++; } continue; }
    if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) return i; }
  }
  return -1;
}

/** The prelude's end: the next "{" or ";" at depth 0 outside strings. */
function preludeEnd(css, from) {
  for (let i = from; i < css.length; i++) {
    const c = css[i];
    if (c === "\\") { i++; continue; }
    if (c === '"' || c === "'") { const q = c; i++; while (i < css.length && css[i] !== q) { if (css[i] === "\\") i++; i++; } continue; }
    if (c === "{" || c === ";") return i;
  }
  return css.length;
}

/** Group at-rules whose body is more rules, filtered the same way; every other at-rule is kept whole. */
const NESTING = /^@(media|supports|layer|container|document)\b/i;

/** The rules of `css` that markup carrying `classes` can match. */
export function criticalCss(css, classes) {
  let out = "";
  let i = 0;
  while (i < css.length) {
    while (i < css.length && /\s/.test(css[i])) i++;
    if (i >= css.length) break;
    const end = preludeEnd(css, i);
    const prelude = css.slice(i, end).trim();
    if (end >= css.length) break;
    if (css[end] === ";") { out += prelude + ";"; i = end + 1; continue; }
    const close = closeOf(css, end);
    if (close < 0) { out += css.slice(i); break; }
    const body = css.slice(end + 1, close);
    if (prelude.startsWith("@")) {
      if (NESTING.test(prelude)) {
        const inner = criticalCss(body, classes);
        if (inner) out += `${prelude}{${inner}}`;
      } else {
        out += `${prelude}{${body}}`;
      }
    } else {
      const keep = splitSelectors(prelude).some((sel) => selectorClasses(sel).every((c) => classes.has(c)));
      if (keep) out += `${prelude}{${body}}`;
    }
    i = close + 1;
  }
  return out;
}

/** Every class named in a class attribute of `html`. */
export function htmlClasses(html) {
  const set = new Set();
  const re = /\sclass\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let m;
  while ((m = re.exec(html))) for (const c of (m[1] ?? m[2]).split(/\s+/)) if (c) set.add(c.replace(/&amp;/g, "&"));
  return set;
}

const LINK = /<link rel="stylesheet" crossorigin href="(\/assets\/index-[A-Za-z0-9_-]+\.css)">/;

/**
 * The baked page with its critical rules inlined and the stylesheet loading
 * without blocking paint; null when the page is not baked or carries no
 * stylesheet link of the shape Vite writes (left as it is).
 */
export function inlineCritical(html, readCss) {
  if (!/<meta name="x-prerendered"/.test(html)) return null;
  const m = LINK.exec(html);
  if (!m) return null;
  const href = m[1];
  const css = readCss(href);
  if (!css) return null;
  const critical = criticalCss(css, htmlClasses(html)).replace(/<\/style/gi, "<\\/style");
  const swap =
    `<style data-critical-css="">${critical}</style>` +
    `<link rel="stylesheet" crossorigin href="${href}" media="print" onload="this.media='all'">` +
    `<noscript><link rel="stylesheet" crossorigin href="${href}"></noscript>`;
  return html.replace(m[0], swap);
}

function htmlFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...htmlFiles(p));
    else if (name.endsWith(".html")) out.push(p);
  }
  return out;
}

function main() {
  const dist = resolve(fileURLToPath(new URL("..", import.meta.url)), "dist");
  const cssCache = new Map();
  const readCss = (href) => {
    if (!cssCache.has(href)) {
      try { cssCache.set(href, readFileSync(join(dist, href), "utf8")); } catch { cssCache.set(href, ""); }
    }
    return cssCache.get(href);
  };
  let done = 0, skipped = 0, added = 0;
  for (const file of htmlFiles(dist)) {
    try {
      const html = readFileSync(file, "utf8");
      const next = inlineCritical(html, readCss);
      if (next === null) { skipped++; continue; }
      writeFileSync(file, next);
      added += next.length - html.length;
      done++;
    } catch (e) {
      skipped++;
      console.error(`[critical-css] left ${file} as baked: ${e?.message ?? e}`);
    }
  }
  console.log(`[critical-css] ${done} baked pages paint without waiting for the stylesheet (${skipped} left as they were; +${Math.round(added / 1024)} KB in all)`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(`[critical-css] skipped: ${e?.message ?? e}`); }
}
