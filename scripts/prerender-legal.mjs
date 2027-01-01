// The full text of /privacy and /terms for the bake, read from the SAME
// source the app renders (SEO-029, S13-133). Pure: the caller reads the files
// and hands their text in.
//
// MEASURED 2026-10-18: the baked /privacy carried 1,212 characters of body and
// /terms 1,016: the title, "last updated", a sentence saying the full text
// renders in a browser, and the section headings. Every clause (the retention
// windows, the rights, the section-4 refund terms) existed only after
// JavaScript, while llms.txt told answer engines that every sitemap page reads
// without it. The clause text is English JSX literals in src/pages/Privacy.tsx
// and src/pages/Terms.tsx; copying it into a second file would be a second
// copy of a legal text, the one kind of copy that must never drift. So the
// bake reads those two files and converts the policy body (every <section>)
// to plain HTML: headings from the main locale (the keys the page renders),
// interpolations from the same constants the page imports, a router link as a
// link, every class and handler dropped. Anything it does not recognise (a
// component, an expression it has no value for) throws, and the caller falls
// back to the headings page and says so in the log: never a half-converted
// policy.
//
// WAVE 4'S PRIVACY PAGE (merged with main 2026-10-25) adds two shapes the
// first converter refused, so /privacy fell back to its headings: the table
// of what each way of reaching us from an AI receives and keeps, rendered
// from a constant's rows (`{ROWS.map((r) => ( <tr>...{r.field}...</tr> ))}`),
// and a button that reopens the analytics choice. A row list in `vars` is
// expanded row by row, each `{r.field}` filled from that row (a missing field
// throws); the table's tags are written as tags; an attribute's expression
// (`onClick={...}`, `key={r.id}`) goes with the attribute; and a <button> is
// left out whole, because a control does nothing on a page with no script.

// THE ANALYTICS SECTION (2026-12-27) is written in its own shard,
// src/i18n/shards/analytics-privacy/, which the app merges into the main
// locale at start-up (src/i18n/merge-shards.ts). So the bake does the same:
// a key the main locale lacks is looked up in the English shards, read once
// from disk. The one read this file does itself; the page text still comes
// from the caller.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

let englishShards = null;
function shardLookup(key) {
  if (englishShards === null) {
    englishShards = {};
    const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "i18n", "shards");
    if (existsSync(dir)) {
      for (const group of readdirSync(dir)) {
        const file = join(dir, group, "en.json");
        if (existsSync(file)) Object.assign(englishShards, JSON.parse(readFileSync(file, "utf8")));
      }
    }
  }
  return lookup(englishShards, key);
}

const ALLOWED = new Set(["section", "h2", "h3", "h4", "p", "ul", "ol", "li", "strong", "em", "b", "i", "a", "br", "div", "span", "table", "thead", "tbody", "tr", "th", "td"]);

/** A dotted key's value in a locale object, or undefined. */
const lookup = (obj, key) => key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), obj);

/**
 * The policy body of a legal page's TSX source as HTML.
 * `locale` is the main English locale (en.json); `vars` maps every bare
 * identifier the body interpolates ({AI_CACHE_MAX_HOURS}) to its value.
 */
export function legalBodyFromTsx(source, { locale, vars = {}, esc }) {
  const src = String(source ?? "");
  const start = src.indexOf("<section");
  const end = src.lastIndexOf("</section>");
  if (start < 0 || end < start) throw new Error("no <section> body found");
  let body = src.slice(start, end + "</section>".length);
  // JSX comments.
  body = body.replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
  // A control: nothing to read without a script.
  body = body.replace(/<button\b[\s\S]*?<\/button>/g, "");
  // An attribute whose value is an expression goes with the attribute.
  body = body.replace(/\s+[A-Za-z][\w-]*=\{[^{}]*\}/g, "");
  // {ROWS.map((r) => ( ... ))}: the template once per row of a row list in vars.
  body = body.replace(/\{\s*([A-Za-z_$][\w$]*)\.map\(\(\s*([A-Za-z_$][\w$]*)\s*\)\s*=>\s*\(([\s\S]*?)\)\)\s*\}/g, (_, name, item, template) => {
    const rows = vars[name];
    if (!Array.isArray(rows)) throw new Error(`no row list for {${name}.map}`);
    const field = new RegExp(`\\{\\s*${item}\\.([A-Za-z_$][\\w$]*)\\s*\\}`, "g");
    return rows.map((row) => template.replace(field, (_m, key) => {
      if (row == null || typeof row[key] !== "string" && typeof row[key] !== "number") throw new Error(`no ${name} field ${key}`);
      return esc(String(row[key]));
    })).join("\n");
  });
  // {t('key')} and {t("key")}: the main locale's string.
  body = body.replace(/\{\s*t\(\s*(['"])([^'"]+)\1\s*(?:,[^)]*)?\)\s*\}/g, (_, _q, key) => {
    const found = lookup(locale, key);
    const v = typeof found === "string" ? found : shardLookup(key);
    if (typeof v !== "string") throw new Error(`no main-locale string for ${key}`);
    return esc(v);
  });
  // {' '} and {" "}.
  body = body.replace(/\{\s*(['"])\s\1\s*\}/g, " ");
  // A bare identifier the page imports.
  body = body.replace(/\{\s*([A-Za-z_$][\w$]*)\s*\}/g, (_, name) => {
    if (!(name in vars)) throw new Error(`no value for {${name}}`);
    return esc(String(vars[name]));
  });
  if (/[{}]/.test(body)) throw new Error(`an expression the bake cannot read: ${(body.match(/\{[^}]{0,60}/) || [""])[0]}`);
  // Tags: a router Link is a link; every attribute but href goes.
  body = body.replace(/<(\/?)([A-Za-z][\w.]*)((?:\s+[^>]*?)?)(\/?)>/g, (_, close, tag, attrs, self) => {
    let name = tag;
    let href = null;
    if (tag === "Link") {
      name = "a";
      const m = /\bto="([^"]*)"/.exec(attrs || "");
      href = m ? m[1] : null;
    } else if (tag === "a") {
      const m = /\bhref="([^"]*)"/.exec(attrs || "");
      href = m ? m[1] : null;
    }
    if (!ALLOWED.has(name)) throw new Error(`a component the bake cannot render: <${tag}>`);
    if (close) return `</${name}>`;
    if (name === "br") return "<br>";
    if (self) return "";
    return href !== null ? `<${name} href="${href}">` : `<${name}>`;
  });
  return body.replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{2,}/g, "\n").replace(/[ \t]{2,}/g, " ").trim();
}

/** The visible text of a converted body, for the length and sentence checks. */
export const legalText = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
