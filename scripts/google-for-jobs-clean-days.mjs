// THE CLEAN-DAYS CHECK BEFORE GOOGLE FOR JOBS IS TURNED BACK ON (get-found
// round 3, 2026-12-30). READ-ONLY: it changes nothing anywhere.
//
// The STOP rule (src/config/seo-switches.ts, scripts/posting-closure-check.mjs)
// fired on 2026-11-29 after two consecutive daily checks over 5% closed at the
// employer, and the switch has been off since. Turning it back on is the
// owner's decision. This script says whether the facts that decision rests on
// hold. It reuses the STOP rule's own definitions, mirrored:
//
//   1. CLEAN DAYS (the history the daily check keeps): the newest
//      CLEAN_DAYS_REQUIRED records are consecutive UTC dates ending no more than
//      MAX_RECORD_AGE_DAYS ago, and each one is
//        - judged by the STOP rule's own test (posting-closure-check `judged`:
//          something checked, a closed share, unknown answers at most
//          MAX_UNKNOWN_SHARE = 20%);
//        - not over the owner's line (closed share at most STOP_SHARE = 5%, the
//          same line "over" fires on);
//        - representative: at most MAX_NOT_MEASURABLE_SHARE (20%, the unknown
//          ceiling again) of the served pages left out as not measurable from
//          CI. A page nobody could ask about is an unknown answer by another
//          name; 2026-12-30 left out 292 of 474 (Workday, challenged
//          2026-12-26), and Workday is where the closures were.
//      Two days because the rule that switched the markup off counts two.
//   2. A LIVE SAMPLE (--live, GET only): APPLY_SAMPLE live posting pages
//      spread over the sitemap, each page read once from the site (3 s apart,
//      x-rb-budget: probe) and its posting read at its employer
//      (scripts/employer-reads.mjs, the closure check's own reader):
//        - apply links: every sampled posting answers open at its employer
//          (20/20; one unknown answer and the sample is not judged);
//        - dates employer-sourced: every page prints "Posted <day>, as stated
//          by the employer", and where the employer's own system states a
//          posted date, the page's day is that day (none differs);
//        - no JobPosting served while the switch is off, and every sampled
//          page is indexable.
//
// Usage:
//   node scripts/google-for-jobs-clean-days.mjs (--history FILE | --from-ci)
//        [--days N] [--live] [--site URL] [--sample N] [--date YYYY-MM-DD] [--json]
//        [--exclude-unmeasured workday] [--readiness REPORT.json]
// --from-ci downloads the newest posting-closure run's artifact with `gh run
// download` (read-only) into a temporary folder and reads its history.json.
//   3. READINESS (--readiness FILE): the report a bake writes when
//      PRERENDER_G4J_REPORT names a file outside dist/: the would-be markup of
//      at least one page, and no page whose markup states a value its row did
//      not (src/components/jobs/posting-markup-guard.ts).
// Exit: 0 every check ran and holds (the owner may flip the switch); 1 a
// check does not hold; 2 the history or the site could not be read, or a bad
// argument; 3 the history holds but --readiness or --live was not given;
// 4 the live sample was not judged (an employer did not answer).

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_UNKNOWN_SHARE, STOP_SHARE, applyUrlOfPage, judged, sitemapPostingPaths } from "./posting-closure-check.mjs";
import { idFromPostingPath, idParts, isChallenge, readEmployers } from "./employer-reads.mjs";
import { OPEN_READ_FRESH_HOURS, employerStatedList } from "./employer-statements.mjs";

/** Consecutive clean daily records the switch needs: the STOP rule's "twice", mirrored. */
export const CLEAN_DAYS_REQUIRED = 2;
/** A record older than this many days is not today's evidence. */
export const MAX_RECORD_AGE_DAYS = 2;
/** The served pages a record may leave out as not measurable from CI: the unknown ceiling. */
export const MAX_NOT_MEASURABLE_SHARE = MAX_UNKNOWN_SHARE;
/** Live posting pages the sample reads. */
export const APPLY_SAMPLE = 20;
/** Between two reads of our own site. */
export const SITE_GAP_MS = 3_000;

const pct = (x) => (x === null || x === undefined ? "n/a" : `${(x * 100).toFixed(1)}%`);
const dayMs = (d) => Date.parse(`${d}T00:00:00Z`);

/**
 * One daily record against the three clean-day conditions: { clean, why[] }.
 * `excludeUnmeasured` names vendors whose not-measurable pages the third
 * condition leaves out (--exclude-unmeasured): only honest when the publish
 * carries a fresh scripts/seo-seed/employer-stated.txt, so the bake's
 * unread-Workday rule withholds the markup of every Workday page no read found
 * open, and the owner accepts that the daily check cannot see those pages
 * close once they are marked up by the bake's own read.
 */
export function cleanDay(rec, { excludeUnmeasured = [] } = {}) {
  const why = [];
  if (!rec || typeof rec !== "object") return { clean: false, why: ["no record"] };
  if (!judged(rec)) why.push(`not judged (checked ${rec.checked ?? 0}, unknown ${pct(rec.unknownShare)} against a ${pct(MAX_UNKNOWN_SHARE)} ceiling)`);
  else if (rec.closedShare > STOP_SHARE) why.push(`closed ${pct(rec.closedShare)}, over the ${pct(STOP_SHARE)} line`);
  const left = Object.entries(rec.notMeasurable ?? {}).filter(([v]) => !excludeUnmeasured.includes(v));
  const served = typeof rec.served === "number" && rec.served > 0 ? rec.served : null;
  const nm = served ? left.reduce((a, [, n]) => a + n, 0) / served : excludeUnmeasured.length && Object.keys(rec.notMeasurable ?? {}).length ? 1 : typeof rec.notMeasurableShare === "number" ? rec.notMeasurableShare : 0;
  if (nm > MAX_NOT_MEASURABLE_SHARE) {
    const who = left.map(([v, n]) => `${v} ${n}`).join(", ");
    why.push(`${pct(nm)} of the served pages not measurable from CI${who ? ` (${who})` : ""}, over ${pct(MAX_NOT_MEASURABLE_SHARE)}`);
  }
  return { clean: why.length === 0, why };
}

/**
 * The clean streak ending at the newest record: how many consecutive UTC
 * dates, newest first, are clean days. A gap in the dates ends the streak.
 */
export function cleanStreak(history, opts = {}) {
  // One record per date, the last one kept (withRecord replaces a date's record the same way).
  const byDate = new Map();
  for (const r of Array.isArray(history) ? history : []) if (r && typeof r.date === "string") byDate.set(r.date, r);
  const recs = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
  const days = recs.map((r) => ({ date: r.date, closedShare: r.closedShare ?? null, unknownShare: r.unknownShare ?? null, notMeasurableShare: r.notMeasurableShare ?? null, ...cleanDay(r, opts) }));
  let streak = 0;
  let broken = null;
  for (let i = 0; i < days.length; i++) {
    if (i > 0 && dayMs(days[i - 1].date) - dayMs(days[i].date) !== 86_400_000) { broken = `no record between ${days[i].date} and ${days[i - 1].date}`; break; }
    if (!days[i].clean) { broken = `${days[i].date}: ${days[i].why.join("; ")}`; break; }
    streak++;
  }
  return { streak, newest: days[0]?.date ?? null, days, broken };
}

/** The history half of the verdict: { ok, streak, message, days }. */
export function historyVerdict(history, today, { days = CLEAN_DAYS_REQUIRED, excludeUnmeasured = [] } = {}) {
  const s = cleanStreak(history, { excludeUnmeasured });
  if (!s.newest) return { ok: false, ...s, message: "no daily record to judge" };
  const age = Math.round((dayMs(today) - dayMs(s.newest)) / 86_400_000);
  if (age < 0) return { ok: false, ...s, message: `the newest daily record is dated ${s.newest}, after ${today}` };
  if (age > MAX_RECORD_AGE_DAYS) return { ok: false, ...s, message: `the newest daily record is ${s.newest}, ${age} days before ${today}: the daily check has not run lately` };
  if (s.streak >= days) return { ok: true, ...s, message: `${s.streak} consecutive clean day(s) to ${s.newest} (${days} needed): closed at most ${pct(STOP_SHARE)}, unknown at most ${pct(MAX_UNKNOWN_SHARE)}, at most ${pct(MAX_NOT_MEASURABLE_SHARE)} of served pages not measurable` };
  return { ok: false, ...s, message: `${s.streak} consecutive clean day(s) to ${s.newest}, ${days} needed; ${s.broken ?? "too few records"}` };
}

/** `n` paths spread evenly over `paths` sorted, so the sample is the same for the same set. */
export function spreadSample(paths, n) {
  const sorted = [...new Set(paths)].sort();
  if (sorted.length <= n) return sorted;
  const out = [];
  for (let i = 0; i < n; i++) out.push(sorted[Math.floor((i * sorted.length) / n)]);
  return out;
}

/** What one sampled page prints: its employer-stated day, its apply link, its robots and JobPosting count. */
export function pageFacts(html, robotsHeader = null) {
  const text = String(html ?? "");
  // A system that moves its date prints it as a feed date (full debug D2): the same day, hedged.
  const said = /Posted (\d{4}-\d{2}-\d{2}), as stated by the employer|Feed date (\d{4}-\d{2}-\d{2});/.exec(text);
  const printed = said ? said[1] ?? said[2] ?? null : null;
  const metas = [...text.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]).filter((m) => /name=["']robots["']/i.test(m));
  const noindex = metas.some((m) => /content=["'][^"']*noindex/i.test(m)) || /noindex/i.test(String(robotsHeader ?? ""));
  // Every JobPosting among the ld+json blocks, an array type or an @graph member included.
  let jobPostings = 0;
  for (const m of text.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    const body = m[1];
    jobPostings += (body.match(/"@type"\s*:\s*(?:\[[^\]]*)?"JobPosting"/g) ?? []).length;
  }
  return { printed, applyUrl: applyUrlOfPage(text), noindex, jobPostings };
}

/** The live half of the verdict from the sample's page facts and employer answers. */
export function liveVerdict(sample, { switchOn = false } = {}) {
  const n = sample.length;
  const open = sample.filter((s) => s.state === "open").length;
  const closed = sample.filter((s) => s.state === "closed");
  const unknown = sample.filter((s) => s.state !== "open" && s.state !== "closed");
  const noDate = sample.filter((s) => !s.printed);
  const stated = sample.filter((s) => s.printed && s.statedPostedAt);
  const differ = stated.filter((s) => s.statedPostedAt.slice(0, 10) !== s.printed);
  const noindex = sample.filter((s) => s.noindex);
  const leak = switchOn ? [] : sample.filter((s) => s.jobPostings > 0);
  const lines = [
    `apply links: ${open}/${n} open at the employer${closed.length ? `; closed: ${closed.map((s) => s.path).join(", ")}` : ""}${unknown.length ? `; not answered: ${unknown.map((s) => `${s.path} (${s.why ?? s.state})`).join(", ")}` : ""}`,
    `dates: ${n - noDate.length}/${n} pages print the employer's stated date; ${stated.length} employer systems state one, ${differ.length} differ${differ.length ? ` (${differ.map((s) => `${s.path}: page ${s.printed}, employer ${s.statedPostedAt.slice(0, 10)}`).join("; ")})` : ""}`,
    `indexable: ${n - noindex.length}/${n}; JobPosting served while the switch is off: ${leak.length}`,
  ];
  const ok = n > 0 && open === n && noDate.length === 0 && differ.length === 0 && noindex.length === 0 && leak.length === 0;
  return { ok, judged: unknown.length === 0, open, n, lines };
}

/** Reads the live sample. GET only; our own site is read one page at a time, SITE_GAP_MS apart. */
export async function readLiveSample({ site, sample = APPLY_SAMPLE, fetchImpl = globalThis.fetch, gapMs = SITE_GAP_MS, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = () => {} }) {
  let first = true;
  const get = async (url) => {
    if (!first) await sleep(gapMs);
    first = false;
    try {
      const r = await fetchImpl(url, { headers: { "User-Agent": "resumebooster-clean-days-check/1.0", "x-rb-budget": "probe" }, signal: AbortSignal.timeout(30_000) });
      const cf = r.headers?.get?.("cf-mitigated") ?? null;
      if (r.status === 429 || cf) return { stop: true, status: r.status };
      const text = await r.text();
      if (isChallenge(r.status, text, cf)) return { stop: true, status: r.status };
      return { status: r.status, text: r.status === 200 ? text : null, robots: r.headers?.get?.("x-robots-tag") ?? null };
    } catch {
      return { status: 0, text: null };
    }
  };
  const xml = await get(`${site}/sitemap.xml`);
  if (xml.stop) return { error: `the site answered ${xml.status} or a challenge: stopped` };
  const ledgerRes = await get(`${site}/prerender-ledger.json`);
  if (ledgerRes.stop) return { error: `the site answered ${ledgerRes.status} or a challenge: stopped` };
  let ledger = null;
  try { ledger = ledgerRes.text ? JSON.parse(ledgerRes.text) : null; } catch { ledger = null; }
  if (!xml.text || !ledger || typeof ledger.postings !== "object") return { error: "the live sitemap or ledger could not be read" };
  const live = sitemapPostingPaths(xml.text).filter((p) => ledger.postings[p]?.state === "live");
  const paths = spreadSample(live, sample);
  log(`sampling ${paths.length} of ${live.length} live posting pages`);
  const pages = [];
  for (const path of paths) {
    const r = await get(`${site}${path}`);
    if (r.stop) return { error: `the site answered ${r.status} or a challenge at ${path}: stopped` };
    const facts = pageFacts(r.text, r.robots);
    const e = ledger.postings[path] ?? {};
    pages.push({ path, id: idFromPostingPath(path), status: r.status, ...facts, applyUrl: typeof e.applyUrl === "string" ? e.applyUrl : facts.applyUrl });
  }
  const reads = await readEmployers(pages.filter((p) => p.id), { fetchImpl });
  const out = pages.map((p) => {
    const a = (p.id && reads.get(p.id)) || { state: "unknown", why: "unread" };
    return { ...p, vendor: a.vendor ?? idParts(p.id)?.source ?? "?", state: p.status === 200 ? a.state : "unknown", why: p.status === 200 ? a.why : `HTTP ${p.status}`, statedPostedAt: typeof a.stated?.postedAt === "string" ? a.stated.postedAt : null };
  });
  return { live: live.length, sample: out };
}

/**
 * The newest posting-closure run's history, via `gh run download` (read-only
 * on the repository; the artifact goes to a temporary folder, removed after).
 * ANY CONCLUSION COUNTS: an unjudged day ends the run in failure and a day
 * over the line with the markup off ends it in success, and both upload the
 * day's history. So the newest completed run on main that carries a
 * history.json is read, whatever its conclusion, and the conclusion is said.
 */
export function historyFromCi({ repoDir = process.cwd() } = {}) {
  const runs = JSON.parse(execFileSync("gh", ["run", "list", "--workflow", "posting-closure.yml", "--branch", "main", "-L", "6", "--json", "databaseId,status,conclusion,createdAt"], { cwd: repoDir, encoding: "utf8" }));
  for (const run of runs ?? []) {
    if (run.status !== "completed") continue;
    const dir = mkdtempSync(join(tmpdir(), "g4j-clean-days-"));
    try {
      try { execFileSync("gh", ["run", "download", String(run.databaseId), "-D", dir], { cwd: repoDir, stdio: "ignore" }); } catch { continue; }
      const find = (d) => {
        for (const e of readdirSync(d, { withFileTypes: true })) {
          const p = join(d, e.name);
          if (e.isDirectory()) { const f = find(p); if (f) return f; } else if (e.name === "history.json") return p;
        }
        return null;
      };
      const file = find(dir);
      if (!file) continue;
      return { history: JSON.parse(readFileSync(file, "utf8")), source: `posting-closure run ${run.databaseId} of ${run.createdAt} (conclusion ${run.conclusion})` };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  throw new Error("no completed posting-closure run on main carries a history.json");
}

/**
 * Whether scripts/seo-seed/employer-stated.txt is fresh enough for the bake's
 * unread-Workday rule to be on (its newest line within OPEN_READ_FRESH_HOURS
 * of `nowMs`), the condition --exclude-unmeasured rests on.
 */
export function statedFileFresh(text, nowMs, hours = OPEN_READ_FRESH_HOURS) {
  const reads = employerStatedList(text, nowMs);
  let newest = null;
  for (const e of reads.values()) if (newest === null || e.at > newest) newest = e.at;
  return { fresh: newest !== null && nowMs - newest <= hours * 3_600_000, newest };
}

/**
 * THE BAKE'S READINESS REPORT (PRERENDER_G4J_REPORT): the owner may flip the
 * switch only on a bake whose would-be markup the guard passed. Returns
 * { ok, message }.
 */
export function readinessVerdict(report) {
  if (!report || typeof report !== "object") return { ok: false, message: "no readiness report" };
  const problems = Array.isArray(report.problems) ? report.problems.length : null;
  if (problems === null || typeof report.wouldMark !== "number") return { ok: false, message: "the readiness report is not the bake's" };
  if (report.wouldMark <= 0) return { ok: false, message: `the bake of ${report.at ?? "?"} would mark up no page` };
  if (problems > 0) return { ok: false, message: `the bake of ${report.at ?? "?"} found ${problems} page(s) whose would-be markup states a value the row did not, e.g. ${report.problems[0].path}: ${report.problems[0].wrong?.[0]}` };
  return { ok: true, message: `the bake of ${report.at ?? "?"}: ${report.wouldMark} of ${report.live} live pages would carry JobPosting, none with a value the row did not state` };
}

/** The switch as committed, read as section 98-r2 reads it: true, false, or null when the line is not there. */
export function switchAsCommitted(file = null) {
  try {
    if (!file) {
      let here;
      try { here = fileURLToPath(new URL(".", import.meta.url)); } catch { here = resolve(process.cwd(), "scripts"); }
      file = resolve(here, "../src/config/seo-switches.ts");
    }
    const m = /^export const JOB_POSTING_MARKUP = (true|false);$/m.exec(readFileSync(file, "utf8"));
    return m ? m[1] === "true" : null;
  } catch {
    return null;
  }
}

const arg = (argv, name) => {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : null;
};

const isMain = (() => {
  try { return !!process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
})();

if (isMain) {
  const argv = process.argv.slice(2);
  const today = arg(argv, "--date") ?? new Date().toISOString().slice(0, 10);
  const days = Number(arg(argv, "--days") ?? CLEAN_DAYS_REQUIRED);
  if (!Number.isInteger(days) || days < CLEAN_DAYS_REQUIRED) {
    console.log(`clean days: --days must be at least ${CLEAN_DAYS_REQUIRED}, the STOP rule's own count`);
    process.exit(2);
  }
  const site = (arg(argv, "--site") ?? "https://resumebooster.work").replace(/\/$/, "");
  let history;
  let source;
  try {
    if (argv.includes("--from-ci")) ({ history, source } = historyFromCi());
    else {
      const f = arg(argv, "--history");
      if (!f || !existsSync(f)) throw new Error("give --history FILE (the posting-closure artifact's history.json) or --from-ci");
      history = JSON.parse(readFileSync(f, "utf8"));
      source = f;
    }
  } catch (e) {
    console.log(`clean days: the history could not be read: ${e?.message ?? e}`);
    process.exit(2);
  }
  const excludeUnmeasured = (arg(argv, "--exclude-unmeasured") ?? "").split(",").map((v) => v.trim().toLowerCase()).filter(Boolean);
  if (excludeUnmeasured.length) {
    const known = new Set((Array.isArray(history) ? history : []).flatMap((r) => Object.keys(r?.notMeasurable ?? {})));
    const unknownNames = excludeUnmeasured.filter((v) => !known.has(v));
    if (unknownNames.length) {
      console.log(`clean days: --exclude-unmeasured names ${unknownNames.join(", ")}, which no record left out`);
      process.exit(2);
    }
    // Honest only when the bake's unread-Workday rule is on: the check's file is fresh.
    const seed = resolve(fileURLToPath(new URL(".", import.meta.url)), "seo-seed/employer-stated.txt");
    const f = statedFileFresh(existsSync(seed) ? readFileSync(seed, "utf8") : "", Date.now());
    if (!f.fresh) {
      console.log(`clean days: --exclude-unmeasured refused: scripts/seo-seed/employer-stated.txt has ${f.newest === null ? "no line" : `its newest line from ${new Date(f.newest).toISOString()}`}, older than ${OPEN_READ_FRESH_HOURS} h, so the bake's unread-Workday rule is OFF and every unmeasured page would be marked up. Merge the posting-closure/next-publish pull request first.`);
      process.exit(1);
    }
  }
  const h = historyVerdict(history, today, { days, excludeUnmeasured });
  if (excludeUnmeasured.length) console.log(`clean days: NOT-MEASURABLE PAGES OF ${excludeUnmeasured.join(", ")} LEFT OUT of the third condition (--exclude-unmeasured). Honest only if the publish carries a fresh scripts/seo-seed/employer-stated.txt, so no such page the daily check could not read is marked up unless the bake's own read found it open, and the daily check cannot see those pages close afterwards.`);
  console.log(`clean days: history from ${source}`);
  for (const d of h.days.slice(0, 7)) console.log(`clean days:   ${d.date} ${d.clean ? "CLEAN" : "not clean"}  closed ${pct(d.closedShare)}, unknown ${pct(d.unknownShare)}, not measurable ${pct(d.notMeasurableShare)}${d.why.length ? `  (${d.why.join("; ")})` : ""}`);
  console.log(`clean days: ${h.ok ? "HOLDS" : "DOES NOT HOLD"}: ${h.message}`);
  let readiness = null;
  const readinessFile = arg(argv, "--readiness");
  if (readinessFile) {
    let report = null;
    try { report = JSON.parse(readFileSync(readinessFile, "utf8")); } catch { report = null; }
    readiness = readinessVerdict(report);
    console.log(`clean days: readiness ${readiness.ok ? "HOLDS" : "DOES NOT HOLD"}: ${readiness.message}`);
  }
  let live = null;
  if (argv.includes("--live") && h.ok && (!readiness || readiness.ok)) {
    const JOB_POSTING_MARKUP = switchAsCommitted();
    const r = await readLiveSample({ site, sample: Number(arg(argv, "--sample") ?? APPLY_SAMPLE), log: (m) => console.log(`clean days: ${m}`) });
    if (r.error) {
      console.log(`clean days: live sample: ${r.error}`);
      process.exit(2);
    }
    live = liveVerdict(r.sample, { switchOn: JOB_POSTING_MARKUP === true });
    for (const l of live.lines) console.log(`clean days: live sample: ${l}`);
    console.log(`clean days: live sample ${live.ok ? "HOLDS" : live.judged ? "DOES NOT HOLD" : "NOT JUDGED (an employer did not answer)"}`);
  }
  if (argv.includes("--json")) console.log(`CLEAN_DAYS_JSON ${JSON.stringify({ today, excludeUnmeasured, history: { ok: h.ok, streak: h.streak, newest: h.newest, message: h.message }, readiness, live })}`);
  const code = !h.ok || (readiness && !readiness.ok) || (live && live.judged && !live.ok) ? 1 : live && !live.judged ? 4 : live && readiness ? 0 : 3;
  console.log(code === 0
    ? `clean days: every check holds${excludeUnmeasured.length ? ` (not-measurable pages of ${excludeUnmeasured.join(", ")} left out by --exclude-unmeasured)` : ""}. Turning JobPosting back on is the owner's decision: set JOB_POSTING_MARKUP to true in src/config/seo-switches.ts, merge, publish.`
    : code === 3 ? `clean days: the history holds; ${readiness ? "" : "give --readiness REPORT (a bake run with PRERENDER_G4J_REPORT) "}${live ? "" : "run --live "}before deciding.`
    : code === 4 ? "clean days: the live sample was not judged (an employer did not answer); run again later." : "clean days: not ready; the switch stays off.");
  process.exit(code);
}
