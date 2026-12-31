#!/usr/bin/env node
// THE MONTHLY STUDY REFRESH (get found, round 25). Run with tsx:
//
//   npx tsx scripts/data-study-capture.mjs <study> --live            read the served aggregates now, store the new month
//   npx tsx scripts/data-study-capture.mjs <study> --from DIR        the same, from raw answers saved in DIR (no network)
//   npx tsx scripts/data-study-capture.mjs <study> ... --dry-run     build and gate only: write nothing into the repo
//   npx tsx scripts/data-study-capture.mjs pay-laws --from FILE      store a laws table re-read this month (research step)
//   npx tsx scripts/data-study-capture.mjs pay-by-place|listing-age-bands|entry-bands --from FILE   store an owner SQL answer
//   npx tsx scripts/data-study-capture.mjs register [--check]        rewrite (or check) src/data/studies/editions.ts
//
// <study> is pay-transparency, listing-age, entry-share, or all (the three
// together share one get_stats_cache read: 4 requests in all).
//
// Reads: the same anon aggregates the first editions were made from (rounds
// 21, 23, 24), POST with the publishable key and `x-rb-budget: probe`, at
// least MIN_GAP_MS apart, never more than MAX_REQUESTS a run, one reader, and
// a full STOP on a 429, a 403 or a challenge page (never retried, never
// another client). Each request is logged (time, name, status) to
// --log (default: <capture dir>/requests.log) and its raw answer is saved
// beside it, outside the repository.
//
// Writes, only for a reading every gate passes (src/lib/studies/study-capture.ts):
//   src/data/studies/<study>-<YYYY-MM>.json   (opened with "wx": an existing file is never overwritten)
//   src/data/studies/editions.ts              (the registry, regenerated)
//   public/data/*.csv                          (scripts/data-study-csv.mjs, in a child process)
//   <drafts>/<study>-<YYYY-MM>.changelog.json  (a DRAFT; nothing is added to the changelog)
// A refused reading is printed with its reasons and the run exits 3.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, appendFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { registrySource, studyFileName } from "../src/lib/studies/study-registry.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const STUDIES_DIR = join(root, "src", "data", "studies");
const REGISTRY = join(STUDIES_DIR, "editions.ts");
export const MIN_GAP_MS = 3000;
export const MAX_REQUESTS = 5;

const args = process.argv.slice(2);
const cmd = args[0];
const flag = (n) => args.includes(n);
const opt = (n) => { const i = args.indexOf(n); return i > 0 && i + 1 < args.length ? args[i + 1] : null; };
const today = new Date().toISOString().slice(0, 10);
const captureDir = resolve(opt("--raw-dir") ?? join(homedir(), ".config", "resumebooster", "get-found-1230", "captures", today));
const logFile = resolve(opt("--log") ?? join(captureDir, "requests.log"));
const draftsDir = resolve(opt("--drafts") ?? join(homedir(), ".config", "resumebooster", "get-found-1230", "changelog-drafts"));
const outDir = resolve(opt("--out") ?? STUDIES_DIR);
const dryRun = flag("--dry-run");
// Compared by the real path (review L6): a link to the repo's directory is the repo's directory.
const real = (p) => { try { return realpathSync(p); } catch { return p; } };
const intoRepo = real(outDir) === real(STUDIES_DIR);
if (!intoRepo && real(outDir).startsWith(real(root) + "/")) { console.error("[capture] --out inside the repository must be src/data/studies itself"); process.exit(2); }

function register(check) {
  const want = registrySource(readdirSync(STUDIES_DIR));
  const have = existsSync(REGISTRY) ? readFileSync(REGISTRY, "utf8") : null;
  if (have === want) { console.log("[capture] registry current"); return 0; }
  if (check) { console.error("[capture] src/data/studies/editions.ts is stale: run `npx tsx scripts/data-study-capture.mjs register`"); return 1; }
  writeFileSync(REGISTRY, want);
  console.log("[capture] wrote src/data/studies/editions.ts");
  return 0;
}

if (cmd === "register") process.exit(register(flag("--check")));

const KNOWN = ["pay-transparency", "listing-age", "entry-share", "all", "pay-laws", "pay-by-place", "listing-age-bands", "entry-bands"];
if (!KNOWN.includes(cmd)) {
  console.error(`usage: npx tsx scripts/data-study-capture.mjs <${KNOWN.join("|")}|register> (--live | --from DIR|FILE) [--dry-run] [--out DIR] [--log FILE] [--raw-dir DIR] [--drafts DIR]`);
  process.exit(2);
}

// Imported only now, so `register` runs even when a study module would not load.
const C = await import("../src/lib/studies/study-capture.ts");
const shardDir = join(root, "src", "i18n", "shards", "data-study");
const shards = Object.fromEntries(readdirSync(shardDir).filter((f) => f.endsWith(".json")).map((f) => [f.replace(/\.json$/, ""), JSON.parse(readFileSync(join(shardDir, f), "utf8")).dataStudy]));
const S = shards.en;

// ---- Reading ----
/** The reads each study needs; "stats" serves listing-age and entry-share alike. */
const READS = {
  transparency: { file: "transparency-cache.json", kind: "rpc", path: "rpc/get_transparency_cache", body: {} },
  stats: { file: "stats-cache.json", kind: "rpc", path: "rpc/get_stats_cache", body: {} },
  facets: { file: "board-facets.json", kind: "fn", path: "job-board", body: { action: "facets" } },
  audit: { file: "audit-result.json", kind: "rpc", path: "rpc/get_audit_result", body: {} },
};
const NEEDS = {
  "pay-transparency": ["transparency"],
  "listing-age": ["stats"],
  "entry-share": ["stats", "facets", "audit"],
  all: ["transparency", "stats", "facets", "audit"],
};

function env() {
  const f = join(root, ".env");
  const t = existsSync(f) ? readFileSync(f, "utf8") : "";
  const g = (k) => process.env[k] || (t.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1] ?? "").trim().replace(/^["']|["']$/g, "");
  const url = g("VITE_SUPABASE_URL"), key = g("VITE_SUPABASE_PUBLISHABLE_KEY");
  if (!url || !key) { console.error("[capture] missing VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY"); process.exit(2); }
  return { url, key };
}

const log = (line) => { mkdirSync(dirname(logFile), { recursive: true }); appendFileSync(logFile, line + "\n"); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One gentle reader: spaced, capped, and stopped for good by a 429, a 403 or a challenge. */
async function readLive(names) {
  const { url, key } = env();
  if (names.length > MAX_REQUESTS) { console.error(`[capture] ${names.length} reads asked, the cap is ${MAX_REQUESTS}`); process.exit(2); }
  mkdirSync(captureDir, { recursive: true });
  const raw = {}, at = {};
  let last = 0;
  for (const n of names) {
    const spec = READS[n];
    const wait = last + MIN_GAP_MS - Date.now();
    if (last && wait > 0) await sleep(wait);
    last = Date.now();
    const sent = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    const target = spec.kind === "rpc" ? `${url}/rest/v1/${spec.path}` : `${url}/functions/v1/${spec.path}`;
    let res;
    try {
      res = await fetch(target, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", "x-rb-budget": "probe", "User-Agent": "resumebooster-study-capture/1.0" },
        body: JSON.stringify(spec.body),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (e) {
      log(`${sent} POST ${n} ERROR ${String(e?.message ?? e).slice(0, 120)}`);
      console.error(`[capture] ${n}: ${e?.message ?? e}; stopping`);
      process.exit(4);
    }
    const text = await res.text();
    const type = res.headers.get("content-type") ?? "";
    const challenge = res.status === 429 || res.status === 403 || !!res.headers.get("cf-mitigated") || /text\/html/i.test(type);
    log(`${sent} POST ${n} ${res.status}${challenge ? " STOP" : ""}`);
    writeFileSync(join(captureDir, spec.file.replace(/\.json$/, ".headers")), `HTTP ${res.status}\n${[...res.headers].map(([k, v]) => `${k}: ${v}`).join("\n")}\n`);
    if (challenge) { console.error(`[capture] ${n}: HTTP ${res.status} (${type}) - a limit or a challenge. Stopped; nothing retried, no other client.`); process.exit(4); }
    if (!res.ok) { console.error(`[capture] ${n}: HTTP ${res.status}; stopping`); process.exit(4); }
    writeFileSync(join(captureDir, spec.file), text);
    raw[n] = JSON.parse(text);
    at[n] = sent;
  }
  writeFileSync(join(captureDir, "reads.json"), JSON.stringify(at, null, 2) + "\n");
  return { raw, at };
}

/** Saved answers: DIR holds the files READS names plus reads.json ({name: ISO read time}); a read time is never invented. */
function readSaved(dir, names) {
  const readsFile = join(dir, "reads.json");
  if (!existsSync(readsFile)) { console.error(`[capture] ${readsFile} missing: each answer's read time must be recorded, not guessed`); process.exit(2); }
  const at = JSON.parse(readFileSync(readsFile, "utf8"));
  const raw = {};
  for (const n of names) {
    const f = join(dir, READS[n].file);
    if (!existsSync(f) || !at[n]) { console.error(`[capture] ${f} or its read time is missing`); process.exit(2); }
    raw[n] = JSON.parse(readFileSync(f, "utf8"));
  }
  return { raw, at };
}

// ---- Gating ----
const verdicts = [];
if (NEEDS[cmd]) {
  const names = NEEDS[cmd];
  if (!flag("--live") && !opt("--from")) { console.error("[capture] give --live or --from DIR"); process.exit(2); }
  const { raw, at } = flag("--live") ? await readLive(names) : readSaved(resolve(opt("--from")), names);
  if (cmd === "pay-transparency" || cmd === "all") verdicts.push(C.capturePayTransparency(raw.transparency, at.transparency, { S }));
  if (cmd === "listing-age" || cmd === "all") verdicts.push(C.captureListingAge(raw.stats, at.stats, { S }));
  if (cmd === "entry-share" || cmd === "all") verdicts.push(C.captureEntryShare({ stats: raw.stats, facets: raw.facets, audit: raw.audit }, { stats: at.stats, facets: at.facets, audit: at.audit }, { S, log: basename(logFile) }));
} else {
  const file = opt("--from");
  if (!file || !existsSync(file)) { console.error(`[capture] ${cmd} needs --from FILE (the stored answer)`); process.exit(2); }
  const doc = JSON.parse(readFileSync(file, "utf8"));
  if (cmd === "pay-laws") verdicts.push(C.checkPayLawsEdition(doc, { S, today }));
  if (cmd === "pay-by-place") verdicts.push(C.checkPlaceReading(doc, { S }));
  if (cmd === "listing-age-bands") verdicts.push(C.checkAgeBandsReading(doc, {}));
  if (cmd === "entry-bands") verdicts.push(C.checkEntryBandsReading(doc, {}));
}

// ---- Writing (passing verdicts only) ----
let wrote = 0;
for (const v of verdicts) {
  if (!v.ok) {
    console.error(`[capture] REFUSED ${v.kind} ${v.edition ?? "(no edition)"}:\n  - ${v.reasons.join("\n  - ")}`);
    continue;
  }
  const name = studyFileName(v.kind, v.edition);
  if (dryRun) { console.log(`[capture] ${v.kind} ${v.edition}: every gate passes (dry run: ${name} not written)`); continue; }
  mkdirSync(outDir, { recursive: true });
  try {
    writeFileSync(join(outDir, name), JSON.stringify(v.value, null, 2) + "\n", { flag: "wx" });
  } catch (e) {
    console.error(`[capture] REFUSED ${v.kind} ${v.edition}: ${name} exists (${e.code}); an edition is never overwritten`);
    v.ok = false;
    continue;
  }
  wrote++;
  console.log(`[capture] stored ${join(outDir, name)}`);
  if (["pay-transparency", "listing-age", "entry-share", "pay-laws"].includes(v.kind)) {
    mkdirSync(draftsDir, { recursive: true });
    const draft = join(draftsDir, `${v.kind}-${v.edition}.changelog.json`);
    writeFileSync(draft, JSON.stringify(C.changelogDraft(v.kind, v.value, shards), null, 2) + "\n");
    console.log(`[capture] changelog DRAFT (not published): ${draft}`);
  }
}
if (wrote && intoRepo) {
  register(false);
  const r = spawnSync("npx", ["tsx", join(root, "scripts", "data-study-csv.mjs")], { cwd: root, stdio: "inherit" });
  if (r.status !== 0) { console.error("[capture] the edition IS stored and registered, but the CSV writer failed: fix it and run `npx tsx scripts/data-study-csv.mjs` before committing (a rerun of the capture refuses: the edition exists)"); process.exit(1); }
}
process.exit(verdicts.every((v) => v.ok) ? 0 : 3);
