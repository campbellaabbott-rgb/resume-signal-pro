#!/usr/bin/env node
// EMPLOYERS THAT SILENTLY MOVED THEIR ATS (more-employers-1219, 2026-12-19).
//
// Advocate Health, Arrive Logistics and Ibotta were found dark: each still had a
// catalogued board, and each had moved to another vendor without a sound. This tool
// finds the next ones, read-only and bounded:
//
//   zero   read the vendor feed of carried boards on one CLEAR vendor (greenhouse,
//          lever, ashby) and write the ones that answer 404 or no postings;
//   jibe   for each employer careers host given, ask the host's own /api/jobs (the iCIMS Jibe
//          careers API the board's icims reader uses; Crawl-delay obeyed) and write its total;
//   trace  for each board (or candidate employer), read the employer's OWN site (a
//          careers URL if known, else the homepage of a domain guessed from the name
//          and token) and report every ATS link on it, with vendor and token.
//
// Every request is a GET with a generic User-Agent, robots.txt first on every host
// (RFC 9309: longest match, Allow on a tie, Crawl-delay obeyed), at least 1.6 s from
// the end of one response to the next request on a host, redirects followed by hand
// through the same gates, and a 429 or a challenge page STOPS that host for the run
// (no retry, no other client). It writes nothing anywhere but its --out file and
// never touches the database. No Common Crawl, no CDX: employers' own sites only.
//
// Usage:
//   node scripts/discovery/ats-move-detector.mjs zero  --vendor lever --catalog cat.json --out zero.jsonl [--limit N] [--offset N]
//   node scripts/discovery/ats-move-detector.mjs trace --in boards.jsonl --out trace.jsonl [--limit N]
//     boards.jsonl rows: {"key":"lever:acme","name":"Acme","url"?: "https://acme.com/careers"}
//   node scripts/discovery/ats-move-detector.mjs jibe  --in hosts.jsonl --out jibe.jsonl   rows: {"name":"Acme","host":"careers.acme.com"}
//   (cat.json: the JOB_SOURCES array as JSON, e.g. dumped with deno from job-board/sources.ts)

import { appendFileSync, readFileSync } from "node:fs";

const UA = "Mozilla/5.0 (compatible; job-board-research/1.0)";
const MIN_GAP_MS = 1600;
/** The one named exception (.103 rule R1): Ashby answers 401 to every robots read, read as "unavailable = no rules". */
export const ROBOTS_401_NO_RULES = new Set(["api.ashbyhq.com"]);

/** Vendors the owner allows growth on (2026-12-19). A move onto one of these is added in place. */
export const CLEAR = new Set(["greenhouse", "lever", "ashby", "workable", "teamtailor", "personio", "recruitee", "pinpoint", "jazzhr", "icims"]);
/** Vendors that wait for counsel or are AT RISK: a move onto one is listed for the owner, never added. */
export const EXCLUDED = new Set(["workday", "oracle", "bamboohr", "smartrecruiters", "ukg", "breezy", "adp", "rippling", "paylocity", "taleo", "successfactors", "phenom", "avature", "paycom", "dayforce", "jobvite"]);

/** One ATS link in a page: vendor and the token the catalogue would carry, or null. */
const LINK_RULES = [
  ["greenhouse", /(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_board(?:\/js)?\?for=)?([A-Za-z0-9_-]+)/g],
  ["greenhouse", /greenhouse\.io\/embed\/job_board(?:\/js)?\?(?:[^"'\s]*&)?for=([A-Za-z0-9_-]+)/g],
  ["lever", /jobs\.(?:eu\.)?lever\.co\/([A-Za-z0-9_.-]+)/g],
  ["ashby", /jobs\.ashbyhq\.com\/([A-Za-z0-9_.%-]+)/g],
  ["workable", /apply\.workable\.com\/([A-Za-z0-9_-]+)/g],
  ["teamtailor", /\/\/([a-z0-9-]+)\.teamtailor\.com/g],
  ["personio", /\/\/([a-z0-9-]+)\.jobs\.personio\.(?:de|com)/g],
  ["recruitee", /\/\/([a-z0-9-]+)\.recruitee\.com/g],
  ["pinpoint", /\/\/([a-z0-9-]+)\.pinpointhq\.com/g],
  ["jazzhr", /\/\/([a-z0-9-]+)\.applytojob\.com/g],
  ["workday", /\/\/([a-z0-9-]+)\.(wd\d+)\.myworkday(?:jobs|site)\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([A-Za-z0-9_-]+)/g],
  ["oracle", /\/\/([a-z0-9-]+)\.fa\.([a-z0-9]+)\.oraclecloud\.com\/hcmUI\/CandidateExperience\/[a-z]{2}\/sites\/([A-Za-z0-9_]+)/g],
  ["smartrecruiters", /(?:jobs|careers)\.smartrecruiters\.com\/([A-Za-z0-9_-]+)/g],
  ["ukg", /recruiting2?\.ultipro\.com\/([A-Z0-9]+)/g],
  ["breezy", /\/\/([a-z0-9-]+)\.breezy\.hr/g],
  ["bamboohr", /\/\/([a-z0-9-]+)\.bamboohr\.com/g],
  ["paylocity", /recruiting\.paylocity\.com\/recruiting\/jobs\/All\/([0-9a-f-]{36})/gi],
  ["rippling", /ats\.rippling\.com\/([A-Za-z0-9_-]+)/g],
  ["adp", /workforcenow\.adp\.com\/[^"'\s]*cid=([0-9a-f-]{36})/gi],
  ["icims", /\/\/([a-z0-9-]+\.icims\.com)/g],
  ["taleo", /\/\/([a-z0-9-]+)\.taleo\.net/g],
  ["successfactors", /successfactors\.(?:com|eu)|career\d*\.sapsf/g],
  ["paycom", /paycomonline\.net/g],
  ["dayforce", /dayforcehcm\.com/g],
  ["jobvite", /jobs\.jobvite\.com\/([A-Za-z0-9_-]+)/g],
];
const NOT_TOKENS = new Set(["embed", "js", "jobs", "job", "v1", "api", "www", "app", "careers", "static", "assets", "cdn", "help", "support", "boards", "job-boards", "search"]);

/** Every ATS link in an HTML page, deduplicated: [{ vendor, token }]. */
export function atsLinks(html) {
  const out = new Map();
  for (const [vendor, re] of LINK_RULES) {
    re.lastIndex = 0;
    for (const m of html.matchAll(re)) {
      let token = m[1] ?? "";
      if (vendor === "workday") token = `${m[1]}~${m[2]}~${m[3]}`;
      if (vendor === "oracle") token = `${m[1]}~${m[2]}~${m[3]}`;
      token = decodeURIComponent(token).replace(/[.]+$/, "");
      if (token && NOT_TOKENS.has(token.toLowerCase())) continue;
      if (vendor === "workday" && /^(login|apply|job|details)$/i.test(m[3])) continue;
      const k = `${vendor}:${token}`;
      if (!out.has(k)) out.set(k, { vendor, token });
    }
  }
  return [...out.values()];
}

// ── the paced reader ──────────────────────────────────────────────────────
const robots = new Map(); // host -> { rules, delay } | null (unreadable)
const lastEnd = new Map();
const stopped = new Set();
export const log = [];

export function parseRobots(txt) {
  const groups = []; let cur = null; let lastUa = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    const i = line.indexOf(":"); if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase(); const v = line.slice(i + 1).trim();
    if (k === "user-agent") { if (!lastUa) { cur = { ua: [], rules: [], delay: 0 }; groups.push(cur); } cur.ua.push(v.toLowerCase()); lastUa = true; continue; }
    lastUa = false;
    if (!cur) continue;
    if (k === "allow" || k === "disallow") cur.rules.push([k, v]);
    if (k === "crawl-delay") cur.delay = Number(v) || 0;
  }
  const star = groups.filter((g) => g.ua.includes("*"));
  return { rules: star.flatMap((g) => g.rules), delay: Math.max(0, ...star.map((g) => g.delay)) };
}
const pat = (p) => new RegExp("^" + p.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*"));
export function allowed(rules, path) {
  let best = null;
  for (const [k, v] of rules) {
    if (!v) continue;
    if (pat(v).test(path) && (!best || v.length > best[1].length || (v.length === best[1].length && k === "allow"))) best = [k, v];
  }
  return !best || best[0] === "allow";
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHALLENGE = /Just a moment\.\.\.|Attention Required! \| Cloudflare|cf_chl_opt|\/cdn-cgi\/challenge-platform\/|captcha-delivery|_Incapsula_|px-captcha/;

async function raw(url) {
  const host = new URL(url).host;
  const gap = Math.max(MIN_GAP_MS, (robots.get(host)?.delay ?? 0) * 1000) - (Date.now() - (lastEnd.get(host) ?? 0));
  if (gap > 0) await sleep(gap);
  let status = 0, body = "", loc = null, ctype = "", mitigated = false;
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, accept: "*/*" }, redirect: "manual", signal: AbortSignal.timeout(25_000) });
    status = r.status; loc = r.headers.get("location"); ctype = r.headers.get("content-type") ?? "";
    mitigated = r.headers.get("cf-mitigated") === "challenge";
    body = await r.text();
  } catch (e) { body = String(e); }
  lastEnd.set(host, Date.now());
  const challenge = status === 429 || mitigated || (!/json|xml|rss/.test(ctype) && (status >= 400 || /html/.test(ctype)) && CHALLENGE.test(body.slice(0, 20000)));
  log.push({ at: new Date().toISOString(), status, bytes: body.length, url });
  if (challenge) stopped.add(host);
  return { status, body, loc, challenge };
}

/** GET through robots, pacing, manual redirects and the stop rule. verdict: ok | stopped | robots-disallowed | robots-unreadable | challenge. */
export async function get(url, hops = 3) {
  for (;;) {
    const u = new URL(url); const host = u.host;
    if (stopped.has(host)) return { verdict: "stopped", url };
    if (!robots.has(host)) {
      const r = await raw(`${u.protocol}//${host}/robots.txt`);
      if (r.challenge) return { verdict: "challenge", url };
      robots.set(host, r.status === 401 && ROBOTS_401_NO_RULES.has(host) ? { rules: [], delay: 0 } : r.status === 200 ? parseRobots(r.body) : (r.status >= 400 && r.status < 500 && r.status !== 401 && r.status !== 403 && r.status !== 429) ? { rules: [], delay: 0 } : null);
    }
    const rb = robots.get(host);
    if (!rb) return { verdict: "robots-unreadable", url };
    if (!allowed(rb.rules, u.pathname + u.search)) return { verdict: "robots-disallowed", url };
    const r = await raw(url);
    if (r.challenge) return { verdict: "challenge", url, status: r.status };
    if (r.status >= 300 && r.status < 400 && r.loc && hops > 0) { url = new URL(r.loc, url).href; hops--; continue; }
    return { verdict: "ok", url, status: r.status, body: r.body };
  }
}

// ── zero: which carried boards does the vendor answer empty for ──────────
const FEED = {
  greenhouse: (t) => `https://boards-api.greenhouse.io/v1/boards/${t}/jobs?content=false`,
  lever: (t) => `https://api.lever.co/v0/postings/${t}?mode=json`,
  ashby: (t) => `https://api.ashbyhq.com/posting-api/job-board/${t}`,
};
function feedCount(vendor, status, body) {
  if (status === 404) return { state: "gone", n: 0 };
  if (status !== 200) return { state: `http-${status}`, n: null };
  try {
    const d = JSON.parse(body);
    const n = vendor === "lever" ? (Array.isArray(d) ? d.length : null) : Array.isArray(d.jobs) ? d.jobs.length : null;
    return { state: n === 0 ? "empty" : n === null ? "unreadable" : "live", n };
  } catch { return { state: "unreadable", n: null }; }
}

// ── trace: what the employer's own site links to ─────────────────────────
const SUFFIX = /\b(inc|llc|l\.l\.c|ltd|limited|corp|corporation|co|company|gmbh|ag|plc|pllc|lp|llp|sa|bv|group|holdings|the)\b\.?/gi;
export function guessDomains(name, token) {
  const base = name.toLowerCase().replace(/&/g, "and").replace(/\(.*?\)/g, "").replace(SUFFIX, "").replace(/[^a-z0-9]+/g, "");
  const tok = String(token).toLowerCase().split(/[~.]/)[0].replace(/[^a-z0-9]/g, "");
  return [...new Set([base, tok].filter((s) => s.length >= 3))].map((s) => `${s}.com`);
}
const CAREER_HREF = /href=["']([^"'#]*(?:career|jobs|join-us|joinus|work-with-us|employment|opportunities)[^"'#]*)["']/gi;

export async function trace(row) {
  const tried = [];
  const pages = row.url ? [row.url] : guessDomains(row.name, row.key.slice(row.key.indexOf(":") + 1)).map((d) => `https://www.${d}/`);
  for (const start of pages) {
    const home = await get(start);
    tried.push({ url: start, verdict: home.verdict, status: home.status });
    if (home.verdict !== "ok" || home.status !== 200) continue;
    const words = row.name.toLowerCase().replace(SUFFIX, "").split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
    const named = words.length === 0 || words.some((w) => home.body.toLowerCase().includes(w));
    let links = atsLinks(home.body);
    let careers = null;
    if (!links.length) {
      const hrefs = [...home.body.matchAll(CAREER_HREF)].map((m) => { try { return new URL(m[1], home.url).href; } catch { return null; } }).filter(Boolean);
      careers = hrefs.find((h) => new URL(h).host.endsWith(new URL(home.url).host.replace(/^www\./, ""))) ?? hrefs[0] ?? null;
      if (careers) {
        const c = await get(careers);
        tried.push({ url: careers, verdict: c.verdict, status: c.status });
        if (c.verdict === "ok" && c.status === 200) links = atsLinks(c.body);
        else if (c.verdict === "ok" && c.url !== careers) links = atsLinks(c.url);
        if (!links.length && c.url) links = atsLinks(c.url);
      }
    }
    return { ...row, site: home.url, named, careers, links, tried };
  }
  return { ...row, site: null, links: [], tried };
}

// ── CLI ───────────────────────────────────────────────────────────────────
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
if (import.meta.url === `file://${process.argv[1]}`) {
  const mode = process.argv[2];
  const out = arg("out");
  const limit = Number(arg("limit", "1000000")); const offset = Number(arg("offset", "0"));
  if (!out || !["zero", "trace", "jibe"].includes(mode)) { console.error("usage: see the header"); process.exit(2); }
  if (mode === "zero") {
    const vendor = arg("vendor");
    if (!FEED[vendor]) { console.error("--vendor greenhouse|lever|ashby"); process.exit(2); }
    const cat = JSON.parse(readFileSync(arg("catalog"), "utf8")).filter((s) => s.source === vendor && !s.host).slice(offset, offset + limit);
    for (const s of cat) {
      // Board .128: a source-scoped company key (`${board}-${source}`) is read under its vendor name `board`.
      const r = await get(FEED[vendor](s.board ?? s.token));
      if (r.verdict !== "ok") { appendFileSync(out, JSON.stringify({ key: `${vendor}:${s.token}`, name: s.name, state: r.verdict }) + "\n"); if (r.verdict === "challenge" || r.verdict === "stopped") { console.error(`STOP ${vendor}: ${r.verdict}`); process.exit(3); } continue; }
      const c = feedCount(vendor, r.status, r.body);
      if (c.state !== "live") appendFileSync(out, JSON.stringify({ key: `${vendor}:${s.token}`, name: s.name, ...c }) + "\n");
    }
  } else if (mode === "jibe") {
    const rows = readFileSync(arg("in"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).slice(offset, offset + limit);
    for (const row of rows) {
      const r = await get(`https://${row.host}/api/jobs?page=1&limit=100`, 0);
      let total = null, sample = [];
      if (r.verdict === "ok" && r.status === 200) {
        try { const d = JSON.parse(r.body); total = Number(d.totalCount ?? NaN); sample = (d.jobs ?? []).map((j) => j.data ?? j).map((j) => ({ title: j.title, place: [j.city, j.state].filter(Boolean).join(", "), brand: j.brand ?? j.hiring_organization ?? null, posted: j.posted_date ?? j.create_date ?? null })); } catch { /* not a Jibe API */ }
      }
      appendFileSync(out, JSON.stringify({ ...row, verdict: r.verdict, status: r.status ?? null, total: Number.isFinite(total) ? total : null, sample }) + "\n");
    }
  } else {
    const rows = readFileSync(arg("in"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).slice(offset, offset + limit);
    for (const row of rows) appendFileSync(out, JSON.stringify(await trace(row)) + "\n");
  }
  appendFileSync(`${out}.requests.jsonl`, log.map((l) => JSON.stringify(l)).join("\n") + (log.length ? "\n" : ""));
}
