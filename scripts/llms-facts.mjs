#!/usr/bin/env node
/**
 * THE FACTS AN ANSWER ENGINE QUOTES ARE THE FACTS THE PAGES PRINT
 * (Get found, round 9: AI answer engines, 2026-12-30).
 *
 * The bake (scripts/prerender-seo.mjs) writes dist/llms.txt and
 * dist/llms-full.txt from the same board reading (BOARD_SNAPSHOT) the pages
 * use. This step runs after it (vite.config.ts) and does three things to the
 * built files, and only to them (public/ is not touched):
 *
 *  1. ONE BOARD COUNT PER FILE. The bake restates the /explore line as a
 *     floor ("across all 26,000+ company job boards") two paragraphs below the
 *     exact dated reading of the same quantity ("28,623 company job boards
 *     (as of 2026-12-29)"). An assistant quoting the file met two sizes for
 *     one thing. The line is restated from the file's own headline reading,
 *     with its date; when the headline is not an exact dated reading (a bake
 *     from a snapshot, which the bake does not restate), nothing is changed.
 *
 *  2. KEY FACTS. A short block near the top that an assistant can quote line
 *     by line: what the site is, its size with the day of the reading, where
 *     the jobs come from, the free tools, the MCP server and Add to Claude,
 *     the data API. Every value in it is read from a sentence the bake already
 *     wrote into the same file; a fact whose source sentence is missing is
 *     left out, never typed here. No number in this module is a fact.
 *
 *  3. A GUARD (llmsFactProblems): each board figure in both files is the
 *     headline reading, exact, with no floor beside it; the addresses equal
 *     the ones the baked /agents and /data-api pages print; every page the
 *     files list was baked; "every page in the sitemap is prerendered" holds;
 *     and the files name no AI tool beyond Claude, ChatGPT and Claude Code
 *     (memory: feedback_audience_is_chat_seekers). Problems are printed; like
 *     the bake, a problem never blocks a publish. `--check DIR` exits 1 on any
 *     problem and writes nothing (for verify runs and CI).
 */
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SITE = "https://resumebooster.work";

const num = (s) => Number(String(s).replace(/,/g, ""));
const fmt = (n) => Number(n).toLocaleString("en-US");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The board reading the bake wrote into llms.txt's headline: exact figures and
 * an ISO day. Null when the headline is a floor ("950,000+") or carries no
 * day: then nothing is restated from it.
 */
export function boardAnchor(llms) {
  const m = /(\d[\d,]*)(\+?) openings from (\d[\d,]*)(\+?) company job boards \(as of (\d{4}-\d{2}-\d{2})\)/.exec(llms ?? "");
  if (!m || m[2] || m[4]) return null;
  return { total: num(m[1]), boards: num(m[3]), asOf: m[5] };
}

/** "2026-12-29" -> "29 Dec 2026", the form the pages print beside "counted". */
export function pageDay(iso) {
  const [y, mo, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[mo - 1]} ${y}`;
}

const EXPLORE = /across all \d[\d,]*\+? (?:companies|company job boards) on the board(?: \(as of \d{4}-\d{2}-\d{2}\))?/;

/** The /explore line names the headline's board count, exact and dated. */
export function restateExploreBoards(text, anchor) {
  if (!anchor || !EXPLORE.test(text)) return text;
  return text.replace(EXPLORE, `across all ${fmt(anchor.boards)} company job boards on the board (as of ${anchor.asOf})`);
}

/**
 * The values the Key facts block is built from, each read from a sentence the
 * bake wrote. A claim is carried only while its source sentence is there: a
 * tool, a "free", a dialog's behaviour, a date on an outside source.
 */
export function readSources(llms) {
  const t = llms ?? "";
  const pick = (re) => re.exec(t)?.[1] ?? null;
  const reach = /Your AI searches (\d[\d,]*) of the (\d[\d,]*) open postings: [^.]+\. Counted ([^.]+?) UTC\./.exec(t);
  const linked = (p) => t.includes(`](${SITE}${p})`) || t.includes(`](${SITE}${p}#`) || t.includes(`${SITE}${p} `);
  const tools = [
    // [page, source sentence, what the block says]
    ["/resume-checker", /free diagnostic resume scanner/i, /Free scan requires no signup/.test(t) ? "a résumé scanner, no signup" : "a résumé scanner"],
    ["/jobs", /Free deterministic resume-fit scoring against any posting/, "résumé-fit scoring against any posting"],
    ["/builder", /Free structured builder with professionally typeset PDF and DOCX export/, "a résumé builder with PDF and DOCX export"],
  ];
  return {
    anchor: boardAnchor(t),
    whatItIs: /A live job board of jobs straight from employers' own hiring systems/.test(t),
    searchFree: /Free, signed out: search the board/.test(t),
    sources: pick(/own hiring system \(([^)]+)\), not copied from other job boards/),
    mcpUrl: pick(/MCP server address \(Streamable HTTP\): (https:\/\/\S+?)(?=[\s,;)]|\.\s|$)/),
    apiUrl: pick(/API address: (https:\/\/\S+?)(?=[\s,;)]|\.\s|$)/),
    apiFreeKeys: /with free self-serve keys/.test(t),
    apiReadOnly: /A read-only JSON API/.test(t),
    pricesBelow: /Prices and limits are below and on/.test(t),
    threeHosts: /steps are for Claude, ChatGPT and Claude Code/.test(t),
    addToClaude: pick(/Add to Claude in one step: (https:\/\/claude\.ai\/\S+?)(?=\s)/),
    addToClaudeDoes: pick(/Add to Claude in one step: https:\/\/claude\.ai\/\S+ (opens Claude's custom-connector dialog[^;.]*; you confirm it there)/),
    registry: pick(/listed in the official MCP registry as (work\.[A-Za-z0-9.-]+\/[A-Za-z0-9-]+)/),
    reach: reach ? { searched: num(reach[1]), of: num(reach[2]), at: reach[3] } : null,
    neverSubmits: /Resume Booster never submits an application for anyone/.test(t),
    chatgptFreeCannot: pick(/ChatGPT Free cannot add a custom connector( \([^)]*\))?/) ?? (/ChatGPT Free cannot add a custom connector/.test(t) ? "" : null),
    claudeFreeCan: /Claude's free plan can add one/.test(t),
    tools: tools.filter(([p, src]) => linked(p) && src.test(t)).map(([p, , what]) => [p, what]),
    pricingLinked: linked("/pricing"),
    agentsLinked: linked("/agents"),
    dataApiLinked: linked("/data-api"),
  };
}

const KEY_FACTS_HEAD = "## Key facts";
const IN_LLMS = "each line restates a sentence further down this file";
const IN_FULL = "each line restates a sentence of /llms.txt";

/** The block, or "" when the file holds no exact dated board reading. */
export function keyFactsBlock(llms, { where = IN_LLMS } = {}) {
  const s = readSources(llms);
  if (!s.anchor) return "";
  const a = s.anchor;
  const lines = [`${KEY_FACTS_HEAD} (${where}; figures as of ${a.asOf})`, ""];
  if (s.whatItIs) lines.push(`- What it is: Resume Booster (${SITE}) is a live job board of jobs straight from employers' own hiring systems${s.searchFree ? "; searching it is free, with no account" : ""}.`);
  lines.push(`- Size: ${fmt(a.total)} openings on ${fmt(a.boards)} company job boards, as of ${a.asOf}.`);
  if (s.sources) {
    lines.push(`- Where the jobs come from: each employer's own hiring system (${s.sources}), not copied from other job boards.${s.neverSubmits ? " You apply on the employer's own site; Resume Booster never submits an application for anyone." : ""}`);
  }
  if (s.tools.length) {
    const tools = s.tools.map(([p, what]) => `${what} (${SITE}${p})`);
    const list = tools.length > 1 ? `${tools.slice(0, -1).join(", ")} and ${tools[tools.length - 1]}` : tools[0];
    lines.push(`- Free tools: ${list}.${s.pricingLinked && s.pricesBelow ? ` Prices and daily limits: ${SITE}/pricing.` : ""}`);
  }
  if (s.mcpUrl) {
    const reach = s.reach
      ? ` The server searches ${fmt(s.reach.searched)} of the ${fmt(s.reach.of)} open postings (counted ${s.reach.at} UTC).`
      : "";
    const chatgpt = s.chatgptFreeCannot != null ? ` ChatGPT's free plan cannot add a custom connector${s.chatgptFreeCannot}${s.claudeFreeCan ? "; Claude's free plan can" : ""}.` : "";
    lines.push(`- Your own AI: ${s.threeHosts ? "Claude, ChatGPT and Claude Code can search the board" : "your AI can search the board"} through the MCP server at ${s.mcpUrl}${s.registry ? ` (official MCP registry name ${s.registry})` : ""}${s.agentsLinked ? `; setup at ${SITE}/agents` : ""}.${reach}${chatgpt}`);
  }
  if (s.addToClaude && s.addToClaudeDoes) lines.push(`- Add to Claude: ${s.addToClaude} ${s.addToClaudeDoes}.`);
  if (s.apiUrl) lines.push(`- Data API: a${s.apiReadOnly ? " read-only" : ""} JSON API at ${s.apiUrl}${s.apiFreeKeys ? " with free self-serve keys" : ""}${s.dataApiLinked ? `; documentation at ${SITE}/data-api` : ""}.`);
  return `${lines.join("\n")}\n`;
}

/** Put (or replace) the block before the file's first "## " heading. */
export function withKeyFacts(text, block) {
  const re = new RegExp(`^${KEY_FACTS_HEAD}(?: [^\\n]*)?\\n[\\s\\S]*?(?=\\n## |$(?![\\s\\S]))`, "m");
  let t = text;
  const old = re.exec(text);
  if (old) {
    // Collapse only the gap the removed block leaves, nothing elsewhere.
    const head = text.slice(0, old.index).replace(/\n+$/, "\n\n");
    const tail = text.slice(old.index + old[0].length).replace(/^\n+/, "");
    t = `${head}${tail}`;
  }
  if (!block) return t;
  const at = t.search(/^## /m);
  if (at < 0) return `${t.replace(/\n*$/, "\n\n")}${block}`;
  return `${t.slice(0, at).replace(/\n+$/, "\n\n")}${block}\n${t.slice(at)}`;
}

/** Both files, rewritten from llms.txt's own sentences. llms-full gets the block only when its own headline reads the same. */
export function restateFactFiles({ llms, llmsFull }) {
  const anchor = boardAnchor(llms);
  const nextLlms = withKeyFacts(restateExploreBoards(llms, anchor), "");
  const block = keyFactsBlock(nextLlms);
  const out = { llms: withKeyFacts(nextLlms, block), llmsFull };
  if (typeof llmsFull === "string") {
    const full = fullAnchor(llmsFull);
    const same = anchor && full && full.total === anchor.total && full.boards === anchor.boards && full.asOf === anchor.asOf;
    // Nothing in llms-full is restated from llms.txt unless both read the same.
    out.llmsFull = same ? withKeyFacts(restateExploreBoards(llmsFull, anchor), keyFactsBlock(nextLlms, { where: IN_FULL })) : withKeyFacts(llmsFull, "");
  }
  return out;
}

/** llms-full.txt's own board sentence. */
export function fullAnchor(full) {
  const m = /(\d[\d,]*)(\+?) live postings from (\d[\d,]*)(\+?) company job boards that have roles open right now \(as of (\d{4}-\d{2}-\d{2})\)/.exec(full ?? "");
  if (!m || m[2] || m[4]) return null;
  return { total: num(m[1]), boards: num(m[3]), asOf: m[5] };
}

/** Visible text of a page: tags out, the entities the bake writes decoded. */
export function pageText(html) {
  return String(html ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&middot;|&#183;/g, "·")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ");
}

/**
 * AI tools a seeker-facing file must not name (only Claude, ChatGPT and Claude
 * Code): assistants and IDE/CLI hosts. "PerplexityBot" and "Perplexity-User"
 * are crawler names in the rules, not tools offered to a seeker; "Cursor
 * pagination" is the API's paging.
 */
export const OTHER_AI_TOOLS = /\b(?:Gemini|Copilot|Grok|DeepSeek|Le Chat|Meta AI|Perplexity(?![A-Za-z-])|Cursor(?! pagination)|VS Code|Visual Studio Code|Cline|Windsurf|Codex CLI)\b/g;

/** The pages a fact file lists: markdown links in llms.txt, "- Label: URL" items in llms-full.txt. */
export function listedPaths(text, { full = false } = {}) {
  const out = new Set();
  const re = full
    ? /^- [^:\n]+: (https:\/\/resumebooster\.work(?:\/[A-Za-z0-9._~/-]*)?)(\{)?/gm
    : /\]\((https:\/\/resumebooster\.work(?:\/[^)#?\s{]*)?)(\{)?/g;
  let m;
  while ((m = re.exec(text ?? ""))) {
    // A templated address (/roles/{slug}) names a family of pages, not a page.
    if (m[2]) continue;
    const p = (m[1].slice(SITE.length).replace(/[.,;:]+$/, "").replace(/\/+$/, "")) || "/";
    out.add(p);
  }
  return [...out];
}

const BOARDS_FIG = /(\d[\d,]*)(\+?) (?:company job boards|companies on the board)/g;
// The board reading's own sentences. The connector's reach ("of the N open
// postings") is a separate read with its own time; it is judged against the
// baked /agents page, not against this reading.
const TOTAL_FIGS = [
  /(\d[\d,]*)(\+?) openings (?:from|on)/g,
  /(\d[\d,]*)(\+?) live postings from/g,
];

/**
 * Everything wrong with the fact files, as sentences. `pages` maps a path to
 * its baked HTML ("/", "/agents", "/data-api", "/jobs"); `exists(path)` says
 * whether the build wrote that page; `sitemapPaths` is the built sitemap's.
 * `requireAnchor: false` is for an offline bake (CI): its headline is not
 * this build's reading, so the figure checks are skipped and the structural
 * checks (addresses, listed pages, sitemap claim, AI tools) still run.
 */
export function llmsFactProblems({ llms, llmsFull = "", pages = {}, exists = null, sitemapPaths = null, requireAnchor = true }) {
  const problems = [];
  // Structural checks only when the bake was offline: its llms.txt headline
  // is whatever public/llms.txt carried (the committed floor, or a reading a
  // local live bake wrote back there), not this build's reading.
  const anchor = requireAnchor ? boardAnchor(llms) : null;
  if (!anchor && requireAnchor) {
    problems.push("llms.txt: the headline is not an exact dated board reading (this bake did not restate it from a live read), so its figures may disagree with the pages");
  }
  const files = [["llms.txt", llms ?? ""], ["llms-full.txt", llmsFull ?? ""]];
  for (const [name, text] of files) {
    if (!text) continue;
    if (anchor) {
      for (const m of text.matchAll(BOARDS_FIG)) {
        if (m[2]) problems.push(`${name}: "${m[0]}" is a floor beside the exact reading of ${fmt(anchor.boards)} (as of ${anchor.asOf})`);
        else if (num(m[1]) !== anchor.boards) problems.push(`${name}: "${m[0]}" disagrees with the headline reading of ${fmt(anchor.boards)} (as of ${anchor.asOf})`);
      }
      for (const re of TOTAL_FIGS) {
        for (const m of text.matchAll(re)) {
          if (m[2]) problems.push(`${name}: "${m[0]}" is a floor beside the exact reading of ${fmt(anchor.total)} (as of ${anchor.asOf})`);
          else if (num(m[1]) !== anchor.total) problems.push(`${name}: "${m[0]}" disagrees with the headline reading of ${fmt(anchor.total)} (as of ${anchor.asOf})`);
        }
      }
      for (const m of text.matchAll(/company job boards[^()\n]{0,40}\(as of (\d{4}-\d{2}-\d{2})\)/g)) {
        if (m[1] !== anchor.asOf) problems.push(`${name}: a board figure is dated ${m[1]}, the headline reading ${anchor.asOf}`);
      }
    }
    for (const m of text.matchAll(OTHER_AI_TOOLS)) problems.push(`${name}: names "${m[0]}"; seeker-facing files name only Claude, ChatGPT and Claude Code`);
  }
  if (llmsFull && anchor) {
    const full = fullAnchor(llmsFull);
    if (!full) problems.push("llms-full.txt: its board sentence is missing or not an exact dated reading");
  }

  const s = readSources(llms);
  const agents = pages["/agents"];
  if (agents != null) {
    const raw = String(agents);
    const text = pageText(raw);
    if (s.mcpUrl && !text.includes(s.mcpUrl)) problems.push(`llms.txt: the MCP server address ${s.mcpUrl} is not the one the baked /agents page prints`);
    if (s.registry && !text.includes(s.registry)) problems.push(`llms.txt: the registry name ${s.registry} is not on the baked /agents page`);
    if (s.addToClaude && !raw.includes(s.addToClaude) && !raw.includes(s.addToClaude.replace(/&/g, "&amp;"))) problems.push("llms.txt: names an Add to Claude link the baked /agents page does not carry");
    if (s.reach) {
      const m = /(\d[\d,]*) of the (\d[\d,]*) open postings/.exec(text);
      if (m && (num(m[1]) !== s.reach.searched || num(m[2]) !== s.reach.of)) problems.push(`llms.txt: "${fmt(s.reach.searched)} of the ${fmt(s.reach.of)}" disagrees with the baked /agents page ("${m[0]}")`);
    }
  }
  if (llmsFull && s.mcpUrl && !llmsFull.includes(s.mcpUrl)) problems.push(`llms-full.txt: does not print the MCP server address llms.txt prints (${s.mcpUrl})`);
  const dataApi = pages["/data-api"];
  if (dataApi != null && s.apiUrl && !pageText(dataApi).includes(s.apiUrl.replace(/\/v1$/, ""))) problems.push(`llms.txt: the API address ${s.apiUrl} is not on the baked /data-api page`);
  if (anchor) {
    const jobs = pages["/jobs"];
    if (jobs != null) {
      for (const m of pageText(jobs).matchAll(BOARDS_FIG)) {
        if (!m[2] && num(m[1]) !== anchor.boards) problems.push(`/jobs prints "${m[0]}"; llms.txt says ${fmt(anchor.boards)} (as of ${anchor.asOf})`);
      }
    }
  }
  if (exists) {
    for (const [name, text, full] of [["llms.txt", llms, false], ["llms-full.txt", llmsFull, true]]) {
      for (const p of listedPaths(text, { full })) {
        if (p === "/llms-full.txt" || p === "/llms.txt") continue;
        if (!exists(p)) problems.push(`${name}: lists ${p}, a page this build did not write`);
      }
    }
    if (sitemapPaths && /Every page in the sitemap is prerendered static HTML/.test(llms ?? "")) {
      const unbaked = sitemapPaths.filter((p) => !exists(p));
      if (unbaked.length) problems.push(`llms.txt says every sitemap page is prerendered; ${unbaked.length} are not (${unbaked.slice(0, 5).join(", ")})`);
    }
  }
  return [...new Set(problems)];
}

/** Does `dist` hold a page for `path`? Both layouts the bake writes count. */
export function distHas(dist, path) {
  if (path === "/") return existsSync(join(dist, "index.html"));
  const parts = path.split("/").filter(Boolean);
  const isFile = (f) => { try { return statSync(f).isFile(); } catch { return false; } };
  return isFile(join(dist, ...parts, "index.html")) || isFile(join(dist, ...parts) + ".html") || isFile(join(dist, ...parts));
}

export function sitemapPathsOf(xml) {
  return [...String(xml ?? "").matchAll(/<loc>https:\/\/resumebooster\.work(\/[^<]*)?<\/loc>/g)].map((m) => (m[1] || "/").replace(/\/+$/, "") || "/");
}

/** Read, restate and judge one built dist. `write: false` judges only. */
export function runOnDist(dist, { write = true, requireAnchor = true } = {}) {
  const read = (f) => { try { return readFileSync(join(dist, f), "utf8"); } catch { return null; } };
  const llms0 = read("llms.txt");
  if (llms0 == null) return { skipped: "no dist/llms.txt", problems: [] };
  const full0 = read("llms-full.txt");
  const { llms, llmsFull } = write ? restateFactFiles({ llms: llms0, llmsFull: full0 ?? undefined }) : { llms: llms0, llmsFull: full0 };
  if (write) {
    if (llms !== llms0) writeFileSync(join(dist, "llms.txt"), llms);
    if (typeof llmsFull === "string" && llmsFull !== full0) writeFileSync(join(dist, "llms-full.txt"), llmsFull);
  }
  const page = (p) => read(p === "/" ? "index.html" : join(...p.split("/").filter(Boolean), "index.html"));
  const pages = {};
  for (const p of ["/", "/agents", "/data-api", "/jobs"]) { const h = page(p); if (h != null) pages[p] = h; }
  const sm = read("sitemap.xml");
  const problems = llmsFactProblems({ llms, llmsFull: llmsFull ?? "", pages, exists: (p) => distHas(dist, p), sitemapPaths: sm ? sitemapPathsOf(sm) : null, requireAnchor });
  return { problems, changed: { llms: llms !== llms0, llmsFull: llmsFull !== full0 } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--check");
  const check = i > -1;
  const dist = resolve(check && process.argv[i + 1] ? process.argv[i + 1] : join(fileURLToPath(new URL("..", import.meta.url)), "dist"));
  let r;
  try {
    r = runOnDist(dist, { write: !check });
  } catch (e) {
    console.error(`[llms-facts] skipped: ${e?.message ?? e}`);
    process.exit(check ? 1 : 0);
  }
  if (r.skipped) console.warn(`[llms-facts] skipped: ${r.skipped}`);
  else if (r.problems.length) console.error(`[llms-facts] ${r.problems.length} problem(s) in the fact files: ${r.problems.slice(0, 20).join(" | ")}`);
  else console.log(`[llms-facts] llms.txt and llms-full.txt agree with the baked pages${r.changed?.llms ? " (restated)" : ""}`);
  process.exit(check && (r.skipped || r.problems.length) ? 1 : 0);
}
