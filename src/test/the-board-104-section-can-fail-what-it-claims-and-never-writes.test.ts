// @vitest-environment node
//
// Node, not jsdom: this file runs the verifier section in bash, with a fake
// curl and a fake sleep on PATH, through child_process.
/**
 * VERIFY SECTION 99zzzzzzzz-board-104 CAN FAIL WHAT IT CLAIMS, PRINTS NO FAIL
 * BEFORE .104 SERVES, READS VENDOR FEEDS ONLY ROBOTS-FIRST, PACED AND STOPPED
 * AT THE FIRST 429 OR CHALLENGE, AND WRITES NOTHING BUT ITS OWN FILES.
 *
 * WHAT HAPPENED. Job-board .104 (spec all-jobs-api4-2026-11-18 section 4.2)
 * stops job-board's own Ashby questions call, re-admits the five
 * recruitment-firm boards labelled, ships the manifest's repoints and adds,
 * gates Lever's second caller and makes every board count what its window
 * left out. Its verify section re-reads eight big AI and tech boards' feeds
 * (UNDER1) and every Ashby repoint's feed (RP4) from this Mac, the machine a
 * Workday challenge stopped on 2026-11-17 when a reader switched clients.
 *
 * THE PROPERTY. Run against a fake curl that answers from a small model of
 * production and of the vendors, and logs every request in order (the fake
 * sleep logs its pause into the same log):
 *   - before the deploy (job-board .103) every line is INFO, ROOM included,
 *     and nothing past the one preflight is read;
 *   - .104 answering before any slice of it judges the code lines (the build,
 *     the Ashby stop on three surfaces, provenance, robots records, the disk
 *     answer, the rollback) and leaves every data line INFO, with no vendor
 *     request;
 *   - a good .104, two days in, prints PASS for every claim and no FAIL;
 *   - each line FAILs alone on a fixture that breaks only its own claim;
 *   - the feeds are read robots first, one host at a time, every request at
 *     least max(1.1 s, Crawl-delay) after the last one to that host, under
 *     the shared host lock; the first 429 or challenge stops the host for the
 *     day (a second run that day sends it nothing); robots 5xx closes the host;
 *     a live lock holder keeps the run off the host; no Workable host, ever;
 *   - a checkout without the manifest prints INFO for the manifest lines and
 *     reads no manifest key; DISC-1's batch library, when present, prints the
 *     discovery lines instead of the inline ones;
 *   - every job-board read declares the probe and the maintenance caller,
 *     every list is noLog, the POSTs are status, list and
 *     application-questions only, the key is never printed, and nothing is
 *     written outside the run's directory (HOME is the run's directory).
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

const ROOT = resolve(__dirname, "../..");
const SCRIPT = readFileSync(resolve(ROOT, "scripts/verify-deploy.sh"), "utf8");
const SECTION = readFileSync(resolve(ROOT, "scripts/verify-deploy.d/99zzzzzzzz-board-104.sh"), "utf8");
const BUILD_GE = /^build_ge\(\) \{[\s\S]*?^\}$/m.exec(SCRIPT)?.[0] ?? "";
const KEY = "pk_test_SECRET_marker_board_104";
const FRESH = "rb_test_FRESH_marker_board_104";

// The fake curl answers job-board (status, list counts and rows keyed
// "<vendor>:<companies joined by ,>" with an optional "@<limit>", searches,
// application-questions), the /v1 index and application, and vendor hosts
// (robots.txt per host, feeds per URL). raw[...] answers a body verbatim.
const FAKE_CURL = `#!/usr/bin/env node
const fs=require("fs");const a=process.argv.slice(2);
let method="GET",url="",D=null,o=null,w=null,data=null;const hs=[];
for(let i=0;i<a.length;i++){const x=a[i];
  if(x==="-X")method=a[++i];else if(x==="-D")D=a[++i];else if(x==="-o")o=a[++i];else if(x==="-w")w=a[++i];
  else if(x==="-d"||x==="--data")data=a[++i];else if(x==="-H")hs.push(a[++i]);else if(["-m","-A","--max-time"].includes(x))i++;
  else if(/^https?:/.test(x))url=x;}
if(data!==null&&method==="GET")method="POST";
const has=(re)=>hs.some((h)=>re.test(h));
fs.appendFileSync(process.env.VD_CALLS,JSON.stringify({method,url,data,probe:has(/^x-rb-budget: probe$/i),caller:has(/^x-rb-caller: maintenance$/i)})+"\\n");
const W=JSON.parse(fs.readFileSync(process.env.VD_WORLD,"utf8"));
let st=200,hdr={},body="";
const fn=(n)=>new RegExp("/functions/v1/"+n+"$").test(url);
if(method==="OPTIONS"){if(fn("job-board")&&W.build)hdr["x-fn-build"]="job-board."+W.build;else if(fn("fetch-job-posting")&&W.fjp)hdr["x-fn-build"]=W.fjp;else if(fn("layoff-filings")&&W.lf)hdr["x-fn-build"]=W.lf}
else if(method==="POST"&&fn("job-board")){const b=JSON.parse(data||"{}");
  if(b.action==="status")body=JSON.stringify(W.status);
  else if(b.action==="application-questions")body=JSON.stringify(W.aq);
  else if(b.action==="list"&&typeof b.q==="string")body=JSON.stringify(W.search[b.q]||{jobs:[],total:null,countUnavailable:true});
  else if(b.action==="list"&&!b.companies)body=JSON.stringify(W.ashList);
  else if(b.action==="list"){const k=(b.vendor||[])[0]+":"+b.companies.join(",");const kl=k+"@"+b.limit;
    if(!b.countOnly&&W.raw[kl]!==undefined)body=W.raw[kl];
    else body=JSON.stringify(b.countOnly?{total:W.counts[k]??0,jobs:[]}:{jobs:W.rows[kl]??W.rows[k]??[]});}
  else{st=400;body="{}"}}
else if(method==="GET"&&/\\/functions\\/v1\\/public-api\\/v1$/.test(url))body=JSON.stringify(W.v1);
else if(method==="GET"&&/\\/functions\\/v1\\/public-api\\/v1\\/jobs\\/[^/]+\\/application$/.test(url))body=JSON.stringify(W.v1app);
else if(method==="GET"&&/^https:\\/\\/[^/]+\\/robots\\.txt$/.test(url)){const r=W.robots[new URL(url).host]||{code:404,body:""};st=r.code;hdr=r.hdr||{};body=r.body||""}
else if(method==="GET"&&/^https:\\/\\//.test(url)&&!/\\/functions\\/v1\\//.test(url)){const r=W.feeds[url]||{code:404,body:"{}"};st=r.code;hdr=r.hdr||{};body=typeof r.body==="string"?r.body:JSON.stringify(r.body)}
else st=404;
const h="HTTP/2 "+st+"\\r\\n"+Object.entries(hdr).map(([k,v])=>k+": "+v+"\\r\\n").join("")+"\\r\\n";
let out="";if(D==="-")out+=h;else if(D)fs.writeFileSync(D,h);
if(o&&o!=="/dev/null")fs.writeFileSync(o,body);else if(!o)out+=body;
if(w)out+=w.replace("%{http_code}",String(st));
process.stdout.write(out);
`;
const FAKE_SLEEP = `#!/bin/sh\nprintf '{"sleep":"%s"}\\n' "$1" >> "$VD_CALLS"\nexit 0\n`;

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

const NOW = Date.now();
const MIN = 60_000;
const H = 60 * MIN;
const DAY = 24 * H;
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const SINCE = iso(50 * H);
const BUILD = "2026-09-09.104";

// ── the model: the manifest the 104-catalogue lane carries (small), the vendors, job-board ──
type Entry = Record<string, unknown> & { key: string };
const ENTRIES = (): Entry[] => [
  { item: "C1", key: "ashby:amplitude", from: "greenhouse:amplitude", action: "repoint", name: "Amplitude", vendor: "ashby", inWindow: 29, at: "2026-11-19T08:00:00Z", evidence: "organization Amplitude" },
  { item: "A1", key: "ashby:whoop", from: "lever:whoop", action: "repoint", name: "WHOOP", vendor: "ashby", inWindow: 32, at: "2026-11-19T08:01:00Z", evidence: "organization WHOOP" },
  { item: "C2", key: "ashby:mistral.ai", action: "append", name: "Mistral AI", vendor: "ashby", inWindow: 12, provenance: "ai-startup coverage 2026-10-24: the employer's careers page links its board", robots: { host: "api.ashbyhq.com", status: 401, allowed: true } },
  { item: "C2", key: "ashby:recursive-si", action: "append", name: "Recursive Superintelligence", vendor: "ashby", inWindow: 4, provenance: "ai-startup coverage 2026-10-24", robots: { host: "api.ashbyhq.com", status: 401, allowed: true } },
  { item: "C4", key: "greenhouse:veramed", action: "append", name: "Veramed", vendor: "greenhouse", inWindow: 5, provenance: "UK register of licensed sponsors, 2026-11-17 edition", robots: { host: "boards-api.greenhouse.io", status: 200, allowed: true } },
  { item: "C5", key: "ashby:Hippocratic AI", action: "append", name: "Hippocratic AI", vendor: "ashby", inWindow: 20, provenance: "ai-startup coverage 2026-10-24", robots: { host: "api.ashbyhq.com", status: 401, allowed: true } },
  { item: "C4", key: "ashby:surveymonkey", from: "workday:momentive~wd1~MC", action: "repoint", name: "SurveyMonkey", vendor: "ashby", inWindow: 26, evidence: "most Momentive titles on Ashby" },
  { item: "C3", key: "workable:weekday-1", action: "re-admit", agency: true, name: "Weekday AI" },
  { item: "C3", key: "workable:nogigiddy", action: "re-admit", agency: true, name: "NoGigiddy" },
  { item: "C7", key: "greenhouse:applied", action: "name", name: "Applied Intuition" },
  { item: "C8", key: "workable:afg", action: "retire" },
  { item: "C9", key: "workable:tehora", action: "label", agency: true, name: "Tehora" },
];
const MANIFEST = (entries: Entry[] = ENTRIES()) => ({ about: "test manifest", entries, searchedRoles: [{ q: "backend developer", before: 283 }, { q: "data scientist", before: 1421 }] });
const ADDS = ENTRIES().filter((e) => e.action === "append");
const FD_ASHBY = "ashby:" + ADDS.filter((e) => e.key.startsWith("ashby:")).map((e) => e.key.slice(6)).join(",");

const UNDER: Array<[string, number]> = [["greenhouse:anthropic", 20], ["ashby:openai", 30], ["greenhouse:databricks", 25], ["greenhouse:cloudflare", 15], ["greenhouse:stripe", 26], ["greenhouse:xai", 7], ["ashby:cohere", 9], ["ashby:mistral.ai", 12]];
const REPOINT_FEEDS: Array<[string, number]> = [["ashby:amplitude", 29], ["ashby:whoop", 32]];
const feedUrl = (k: string) => {
  const v = k.slice(0, k.indexOf(":")), t = k.slice(k.indexOf(":") + 1);
  return v === "greenhouse" ? `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(t)}/jobs` : `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(t)}`;
};
const ghFeed = (n: number) => ({ jobs: [...Array.from({ length: n }, (_, i) => ({ id: i + 1, first_published: iso(2 * DAY + i * MIN) })), ...Array.from({ length: 3 }, (_, i) => ({ id: 900 + i, first_published: iso(60 * DAY) }))] });
const ashFeed = (n: number) => ({ jobs: [...Array.from({ length: n }, (_, i) => ({ id: `a${i}`, publishedAt: iso(2 * DAY), isListed: true })), { id: "old", publishedAt: iso(60 * DAY), isListed: true }, { id: "hidden", publishedAt: iso(DAY), isListed: false }] });
type Reply = { code: number; body?: unknown; hdr?: Record<string, string> };
const FEEDS = (): Record<string, Reply> => Object.fromEntries([...UNDER, ...REPOINT_FEEDS].map(([k, n]) => [feedUrl(k), { code: 200, body: k.startsWith("greenhouse:") ? ghFeed(n) : ashFeed(n) }]));
const ROBOTS = (): Record<string, Reply> => ({
  "boards-api.greenhouse.io": { code: 200, body: "User-agent: *\nDisallow: /embed/\n" },
  "api.ashbyhq.com": { code: 401, body: "Unauthorized" },
});

const STATUS = (o: Record<string, unknown> = {}): Record<string, unknown> => ({
  version: BUILD,
  sliceStats: { build: BUILD, buildSince: SINCE, at: iso(MIN), hop: 41 },
  questionVendors: ["bamboohr", "greenhouse", "lever", "pinpoint", "recruitee"],
  bootstrapQueue: { pending: 0, forVersion: BUILD },
  freshness: { p50_min: 210, p95_min: 480, computed_at: iso(10 * MIN) },
  passEnd: { startedAt: iso(2 * H), hop0At: iso(2 * H - 30_000), doneAt: iso(2 * H - 6 * MIN) },
  pacing: { "api.lever.co": { reads: 512, minGapMs: 1_050, since: SINCE } },
  oversizeBoards: [
    { token: "weekday-1", key: "workable:weekday-1", source: "workable", mb: 6.1, at: iso(2 * H), bare: true, got: 905, inWindow: 140 },
    { token: "cxg", key: "workable:cxg", source: "workable", mb: 4.4, at: iso(3 * H), bare: true, got: 70, inWindow: 52 },
  ],
  agedInFeed: { boards: 43_000, total: 9_514, top10: [{ key: "greenhouse:palantir", source: "greenhouse", aged: 400 }] },
  catalogSize: 44_187, catalogHighwater: 44_187, orphanPruneBlocked: false,
  lastWrapMin: 430, lastWrapAt: iso(H),
  ...o,
});
const STATE = () => ({
  build: BUILD,
  passEnds: [{ startedAt: iso(12 * H), doneAt: iso(12 * H - 5 * MIN) }],
  // [wrap end ms, wrap min]: one lap of this build seen before this run, ended 30 h ago.
  wraps: [[NOW - 30 * H, 420]],
  // [computed_at ms, p50, p95] on that lap and after it.
  fresh: [[NOW - 36 * H, 250, 520], [NOW - 20 * H, 230, 500], [NOW - 10 * H, 220, 490]],
  // [read ms, pending, catalogSize]: the seed drained to 0 at this build.
  boot: [[NOW - 30 * H, 14, 44_187], [NOW - 20 * H, 0, 44_187]],
  stops: [],
});
const COUNTS = (): Record<string, number> => ({
  ...Object.fromEntries(UNDER),
  "ashby:amplitude": 28, "ashby:whoop": 31, "ashby:recursive-si": 4, "greenhouse:veramed": 5, "ashby:Hippocratic AI": 20, "ashby:surveymonkey": 25,
  "workable:weekday-1": 129, "workable:nogigiddy": 40, "workable:tehora": 10, "workable:afg": 0, "workday:momentive~wd1~MC": 0, "workable:cxg": 50,
});
const row = (company: string, i: number, o: Record<string, unknown> = {}) => ({ id: `r:${company}:${i}`, company, title: `Role ${i % 4}`, location: `City ${i}`, category: i % 2 ? "data_ai" : "engineering", ...o });
const ROWS = (): Record<string, unknown[]> => ({
  "workable:weekday-1@20": [0, 1, 2].map((i) => row("Weekday AI", i, { agency: true })),
  "workable:weekday-1@100": [0, 1, 2, 3, 4, 5].map((i) => row("Weekday AI", i, { agency: true })),
  "workable:nogigiddy@20": [0, 1].map((i) => row("NoGigiddy", i, { agency: true })),
  "workable:nogigiddy@100": [0, 1].map((i) => row("NoGigiddy", i, { agency: true })),
  "workable:tehora@20": [0, 1].map((i) => row("Tehora", i, { agency: true })),
  "ashby:mistral.ai@20": [0, 1].map((i) => row("Mistral AI", i)),
  "ashby:recursive-si@20": [0, 1].map((i) => row("Recursive Superintelligence", i)),
  "greenhouse:veramed@20": [0, 1].map((i) => row("Veramed", i)),
  "ashby:Hippocratic AI@20": [0, 1].map((i) => row("Hippocratic AI", i)),
  "greenhouse:applied@20": [0, 1].map((i) => row("Applied Intuition", i)),
  [`${FD_ASHBY}@60`]: [0, 1, 2].map((i) => row("Mistral AI", i)),
  "greenhouse:veramed@60": [0].map((i) => row("Veramed", i)),
});
const GOOD_NOTES = "DISK. S8-SMALL(b), the owner's yes.\n\nROLLBACK\n- job-board: deploy .104-r (this build with the catalogue reverted and ASH-1 kept); never redeploy .103 after .104.\n- layoff-filings: redeploy 2026-11-17.2.";
const NOTES = (block = GOOD_NOTES) => `# job-board deploy notes\n\n## 2026-09-09.104\n\nBOARD-104 test entry.\n\n${block}\n\nOWNER STEPS. Paste the generated message.\n\n## 2026-09-09.103\n\nROLLBACK\n- job-board: redeploy .102.\n`;

type World = {
  build: string | null; fjp: string; lf: string; status: Record<string, unknown>; counts: Record<string, number>; rows: Record<string, unknown[]>;
  raw: Record<string, string>; search: Record<string, unknown>; ashList: unknown; aq: unknown; v1: unknown; v1app: unknown;
  robots: Record<string, Reply>; feeds: Record<string, Reply>;
};
const WORLD = (o: Partial<World> = {}): World => ({
  build: BUILD, fjp: "fetch-job-posting.2026-11-19.1", lf: "layoff-filings.2026-11-19.1",
  status: STATUS(), counts: COUNTS(), rows: ROWS(), raw: {},
  search: { "backend developer": { jobs: [], total: 290 }, "data scientist": { jobs: [], total: 1_430 } },
  ashList: { jobs: [{ id: "ashby:openai:0f6c-11aa" }] },
  aq: { vendor: "ashby", supported: false, questions: [], notReadReason: "this surface does not read Ashby forms" },
  v1: { modes: { applicationForm: "GET /v1/jobs/{id}/application: the form, when the hiring system publishes one (BambooHR, Greenhouse, Lever or Recruitee)" } },
  v1app: { data: { form: { source: "not-read-on-this-surface", vendor: "ashby" } } },
  robots: ROBOTS(), feeds: FEEDS(),
  ...o,
});

type Call = { method?: string; url?: string; data?: string | null; probe?: boolean; caller?: boolean; sleep?: string };
type Opts = { state?: unknown; manifest?: unknown | null; notes?: string; env?: Record<string, string>; files?: Record<string, string> };
type Run = { lines: string[]; calls: Call[]; out: string; state: Record<string, unknown> | null; dir: string };

function run(world: World, opts: Opts = {}): Run {
  const dir = mkdtempSync(join(tmpdir(), "vd104-"));
  dirs.push(dir);
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin", "curl"), FAKE_CURL);
  chmodSync(join(dir, "bin", "curl"), 0o755);
  writeFileSync(join(dir, "bin", "sleep"), FAKE_SLEEP);
  chmodSync(join(dir, "bin", "sleep"), 0o755);
  writeFileSync(join(dir, "world.json"), JSON.stringify(world));
  writeFileSync(join(dir, "calls.log"), "");
  writeFileSync(join(dir, "laps.json"), JSON.stringify({ wraps: [{ endedAt: "2026-11-18T10:00:00Z", wrapMin: 575, build: "2026-09-09.103" }] }));
  writeFileSync(join(dir, "notes.md"), opts.notes ?? NOTES());
  const statePath = join(dir, "state", "board-104.json");
  const state = opts.state === undefined ? STATE() : opts.state;
  if (state !== null) { mkdirSync(dirname(statePath), { recursive: true }); writeFileSync(statePath, JSON.stringify(state)); }
  const manifest = opts.manifest === undefined ? MANIFEST() : opts.manifest;
  if (manifest !== null) writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
  for (const [p, body] of Object.entries(opts.files ?? {})) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), body); }
  const prelude = `set -u\nK=${KEY}; B=https://p.supabase.co; SITE=https://site.test; UA=ua\n${BUILD_GE}\n`;
  writeFileSync(join(dir, "run.sh"), prelude + SECTION.split("/tmp/").join(`${dir}/`));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: dir,
    PATH: `${join(dir, "bin")}:${dirname(process.execPath)}:${process.env.PATH ?? ""}`,
    VD_WORLD: join(dir, "world.json"), VD_CALLS: join(dir, "calls.log"),
    VD104_STATE: statePath, VD104_MANIFEST: join(dir, "manifest.json"), VD104_NOTES: join(dir, "notes.md"), VD104_LAPS: join(dir, "laps.json"),
    VD104_LOCKS: join(dir, "locks"), VD104_STOPS: join(dir, "stops.jsonl"), VD104_HOME_MARKER: join(dir, "HOME_MACHINE"),
    VD104_BATCH_LIB: join(dir, "no-batch-lib.sh"), VD104_TALLY: "4421000", VD104_CATALOG: JSON.stringify({ size: 44_187, has: { "workable:afg": false } }),
    RB_API_KEY_FRESH: "", VD104_FEEDS: "1",
    ...Object.fromEntries(Object.entries(opts.env ?? {}).map(([k, v]) => [k, v.split("__DIR__").join(dir)])),
  };
  let out = "";
  try { out = execFileSync("bash", [join(dir, "run.sh")], { cwd: ROOT, env, encoding: "utf8", timeout: 170_000, stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { out = String((e as { stdout?: string }).stdout ?? ""); }
  const calls = readFileSync(join(dir, "calls.log"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) as Call[];
  let saved: Record<string, unknown> | null = null;
  try { saved = JSON.parse(readFileSync(statePath, "utf8")); } catch { /* none */ }
  return { lines: out.split("\n").filter((l) => /^(PASS|FAIL|INFO)/.test(l)), calls, out, state: saved, dir };
}

const fails = (lines: string[]) => lines.filter((l) => l.startsWith("FAIL"));
const failTags = (lines: string[]) => fails(lines).map((l) => l.slice(6, l.indexOf(":", 6)));
const verdict = (lines: string[], tag: string) => lines.filter((l) => l.slice(6).startsWith(tag + ":")).map((l) => l.slice(0, 4));
const VENDOR = /^https:\/\/(boards-api\.greenhouse\.io|api\.ashbyhq\.com|api\.lever\.co)\//;
const vendorCalls = (calls: Call[]) => calls.filter((c) => c.url && VENDOR.test(c.url));
const hostOf = (u: string) => new URL(u).host;

const TAGS = ["BUILD", "AS1", "AS2", "AS3", "RP4", "HA1", "AG1", "AG2", "MILL", "RT2", "N1", "SM1", "LV1", "WB1", "AGE1", "UNDER1", "PV1", "ID1", "SR1", "FD1", "B1", "H1", "G2", "L", "FR1", "SMP", "R1", "DK", "RB1"];
const CODE_TAGS = ["BUILD", "AS1", "AS2", "AS3", "PV1", "R1", "DK", "RB1"];
const DATA_TAGS = ["RP4", "HA1", "AG1", "AG2", "MILL", "RT2", "N1", "SM1", "LV1", "WB1", "AGE1", "UNDER1", "ID1", "SR1", "FD1", "B1", "H1", "G2", "L", "FR1"];
const PASS_TAGS = ["BUILD", "AS1", "AS2", "AS3", "RP4", "HA1", "AG1", "RT2", "N1", "SM1", "LV1", "WB1", "AGE1", "UNDER1", "PV1", "ID1", "SR1", "B1", "H1", "G2", "L", "FR1", "R1", "DK", "RB1"];
const INFO_TAGS = ["ROOM", "AG2", "MILL", "FD1", "SMP", "clock", "WB1 served", "AGE1 totals"];

describe("section 99zzzzzzzz-board-104: before .104 serves", () => {
  it("prints every line INFO, ROOM included, and reads nothing past the one preflight", () => {
    const r = run(WORLD({ build: "2026-09-09.103" }), { env: { VD104_TALLY: "4445000" } });
    expect(fails(r.lines)).toEqual([]);
    for (const t of [...TAGS, "ROOM"]) expect(verdict(r.lines, t), t).toEqual(["INFO"]);
    expect(r.calls.map((c) => [c.method, c.url])).toEqual([["OPTIONS", "https://p.supabase.co/functions/v1/job-board"]]);
  });
  it("judges the code lines once .104 answers, waits for a slice for the data lines, and reads no vendor", () => {
    const r = run(WORLD({ status: STATUS({ sliceStats: { build: "2026-09-09.103", buildSince: iso(9 * DAY) } }) }), { state: null });
    expect(fails(r.lines)).toEqual([]);
    for (const t of CODE_TAGS) expect(verdict(r.lines, t), t).toEqual(["PASS"]);
    for (const t of [...DATA_TAGS, "SMP"]) expect(verdict(r.lines, t), t).toEqual(["INFO"]);
    expect(vendorCalls(r.calls)).toEqual([]);
  });
});

describe("section 99zzzzzzzz-board-104: a good .104, two days in", () => {
  it("passes every claim, prints no FAIL, and keeps its laps and pass ends", () => {
    const r = run(WORLD());
    expect(fails(r.lines)).toEqual([]);
    for (const t of PASS_TAGS) expect(verdict(r.lines, t), t).toEqual(["PASS"]);
    for (const t of INFO_TAGS) expect(verdict(r.lines, t), t).toEqual(["INFO"]);
    expect(r.lines.find((l) => l.startsWith("PASS  UNDER1:"))).toContain("0 unmeasured");
    expect(r.lines.find((l) => l.startsWith("INFO  MILL:"))).toContain("owner ruled");
    expect((r.state as { wraps: unknown[] }).wraps).toHaveLength(2);
    expect((r.state as { passEnds: unknown[] }).passEnds).toHaveLength(2);
  });
  it("reads every feed robots first, one host at a time, at least 1.1 s apart, under a lock it then removes", () => {
    const r = run(WORLD());
    const seq = r.calls.filter((c) => c.sleep !== undefined || (c.url && VENDOR.test(c.url)));
    const hosts = seq.filter((c) => c.url).map((c) => hostOf(c.url as string));
    expect(new Set(hosts)).toEqual(new Set(["boards-api.greenhouse.io", "api.ashbyhq.com"]));
    // One host at a time: each host's requests are one unbroken run.
    expect(hosts.filter((h, i) => i === 0 || h !== hosts[i - 1])).toHaveLength(2);
    for (const h of new Set(hosts)) {
      const mine = seq.filter((c) => c.url && hostOf(c.url) === h);
      expect(mine[0].url, h).toBe(`https://${h}/robots.txt`);
      expect(mine.slice(1).every((c) => !/robots\.txt$/.test(c.url as string)), h).toBe(true);
    }
    // Every feed request follows a pause of at least 1.1 s, and only GETs go to a vendor.
    seq.forEach((c, i) => { if (c.url && !/robots\.txt$/.test(c.url)) expect(Number(seq[i - 1]?.sleep), c.url).toBeGreaterThanOrEqual(1.1); });
    expect(vendorCalls(r.calls).every((c) => c.method === "GET")).toBe(true);
    expect(vendorCalls(r.calls).filter((c) => !/robots\.txt$/.test(c.url as string)).map((c) => c.url).sort())
      .toEqual([...UNDER, ...REPOINT_FEEDS].map(([k]) => feedUrl(k)).sort());
    expect(existsSync(join(r.dir, "locks")) ? readdirSync(join(r.dir, "locks")) : []).toEqual([]);
  });
});

describe("section 99zzzzzzzz-board-104: each line fails alone", () => {
  const block = (s: string) => NOTES(s);
  const sinceDay = (days: number) => new Date(Date.parse(SINCE) - days * DAY).toISOString().slice(0, 10);
  const withEntry = (key: string, patch: Record<string, unknown>, drop: string[] = []) => ENTRIES().map((e) => {
    if (e.key !== key) return e;
    const x: Entry = { ...e, ...patch };
    for (const d of drop) delete x[d];
    return x;
  });
  const cases: Array<[string, () => { world: World; opts?: Opts }, string[]]> = [
    ["fetch-job-posting is still at its 2026-11-12 build", () => ({ world: WORLD({ fjp: "fetch-job-posting.2026-11-12.1" }) }), ["BUILD"]],
    ["application-questions still reads an Ashby form", () => ({ world: WORLD({ aq: { vendor: "ashby", supported: true, questions: [{ label: "Why us?" }] } }) }), ["AS1"]],
    ["status still lists ashby as a question reader", () => ({ world: WORLD({ status: STATUS({ questionVendors: ["ashby", "greenhouse"] }) }) }), ["AS2"]],
    ["the /v1 index still names an Ashby form reader", () => ({ world: WORLD({ v1: { modes: { applicationForm: "forms for Ashby, Greenhouse and Lever" } } }) }), ["AS3"]],
    ["/v1's keyed application answer reads the Ashby form", () => ({
      world: WORLD({ v1app: { data: { form: { source: "employer-published", vendor: "ashby" } } } }), opts: { env: { RB_API_KEY_FRESH: FRESH } },
    }), ["AS3"]],
    ["a repoint serves a third of its feed 48 h in", () => ({ world: WORLD({ counts: { ...COUNTS(), "ashby:amplitude": 10 } }) }), ["RP4"]],
    ["a repoint serves nothing a lap + 24 h in while its feed lists postings", () => ({ world: WORLD({ counts: { ...COUNTS(), "ashby:whoop": 0 } }) }), ["RP4"]],
    ["an add serves nothing a lap + 24 h in", () => ({ world: WORLD({ counts: { ...COUNTS(), "greenhouse:veramed": 0 }, rows: { ...ROWS(), "greenhouse:veramed@20": [] } }) }), ["HA1"]],
    ["a Weekday AI row lost its agency flag", () => ({ world: WORLD({ rows: { ...ROWS(), "workable:weekday-1@20": [row("Weekday AI", 0, { agency: true }), row("Weekday AI", 1)] } }) }), ["AG1"]],
    ["a recruitment-firm board serves 0 after two laps though its reader counted postings", () => ({
      world: WORLD({
        counts: { ...COUNTS(), "workable:nogigiddy": 0 }, rows: { ...ROWS(), "workable:nogigiddy@20": [], "workable:nogigiddy@100": [] },
        status: STATUS({ oversizeBoards: [...(STATUS().oversizeBoards as unknown[]), { token: "nogigiddy", key: "workable:nogigiddy", source: "workable", mb: 5, at: iso(H), bare: true, got: 300, inWindow: 30 }] }),
      }),
    }), ["AG2"]],
    ["a recruitment-firm list answers a gateway page", () => ({ world: WORLD({ raw: { "workable:weekday-1@100": "<html>502 Bad Gateway</html>" } }) }), ["MILL"]],
    ["ApexFocusGroup is still in the catalogue", () => ({ world: WORLD(), opts: { env: { VD104_CATALOG: JSON.stringify({ size: 44_188, has: { "workable:afg": true } }) } } }), ["RT2"]],
    ["ApexFocusGroup still serves after the pass end", () => ({ world: WORLD({ counts: { ...COUNTS(), "workable:afg": 3 } }) }), ["RT2"]],
    ["an add serves under its slug", () => ({ world: WORLD({ rows: { ...ROWS(), "ashby:recursive-si@20": [row("recursive-si", 0)] } }) }), ["N1"]],
    ["Momentive still serves after SurveyMonkey replaced it", () => ({ world: WORLD({ counts: { ...COUNTS(), "workday:momentive~wd1~MC": 5 } }) }), ["SM1"]],
    ["Lever read closer than its stated second", () => ({ world: WORLD({ status: STATUS({ pacing: { "api.lever.co": { reads: 400, minGapMs: 300 } } }) }) }), ["LV1"]],
    ["the Lever gate saw no read over a lap", () => ({ world: WORLD({ status: STATUS({ pacing: {} }) }) }), ["LV1"]],
    ["an oversize entry lacks got and inWindow a day in", () => ({
      world: WORLD({ status: STATUS({ oversizeBoards: [(STATUS().oversizeBoards as unknown[])[0], { token: "cxg", key: "workable:cxg", source: "workable", mb: 4.4, at: iso(3 * H), bare: true }] }) }),
    }), ["WB1"]],
    ["under 90% of the boards a lap visited carry aged_in_feed", () => ({ world: WORLD({ status: STATUS({ agedInFeed: { boards: 20_000, total: 4_000, top10: [] } }) }) }), ["AGE1"]],
    ["Anthropic serves half of its feed's in-window postings", () => ({ world: WORLD({ counts: { ...COUNTS(), "greenhouse:anthropic": 10 } }) }), ["UNDER1"]],
    ["an add rests on Common Crawl", () => ({ world: WORLD(), opts: { manifest: MANIFEST(withEntry("ashby:mistral.ai", { provenance: "Common Crawl CDX census, 2026-10" })) } }), ["PV1"]],
    ["an add names no provenance", () => ({ world: WORLD(), opts: { manifest: MANIFEST(withEntry("greenhouse:veramed", {}, ["provenance"])) } }), ["PV1"]],
    ["a register add serves under another name", () => ({ world: WORLD({ rows: { ...ROWS(), "greenhouse:veramed@20": [row("Veramed Group", 0)] } }) }), ["ID1"]],
    ["a C7 display name did not reach the rows a lap + 24 h in", () => ({ world: WORLD({ rows: { ...ROWS(), "greenhouse:applied@20": [row("Applied", 0)] } }) }), ["ID1"]],
    ["a searched role lost reach", () => ({ world: WORLD({ search: { "backend developer": { jobs: [], total: 290 }, "data scientist": { jobs: [], total: 1_000 } } }) }), ["SR1"]],
    ["the adds' category sample answers a gateway page", () => ({ world: WORLD({ raw: { [`${FD_ASHBY}@60`]: "<html>gateway</html>" } }) }), ["FD1"]],
    ["the first seed at this build holds more than what is new", () => ({
      world: WORLD({ status: STATUS({ bootstrapQueue: { pending: 100, forVersion: BUILD } }) }), opts: { state: { ...STATE(), boot: [] } },
    }), ["B1"]],
    ["the queue was seeded again at an unchanged version", () => ({
      world: WORLD({ status: STATUS({ bootstrapQueue: { pending: 12, forVersion: BUILD } }) }), opts: { state: { ...STATE(), boot: [[NOW - 2 * H, 10, 44_187]] } },
    }), ["B1"]],
    ["the high-water is not the catalogue after the pass end", () => ({ world: WORLD({ status: STATUS({ catalogHighwater: 44_499 }) }) }), ["H1"]],
    ["the orphan prune is blocked after the pass end", () => ({ world: WORLD({ status: STATUS({ orphanPruneBlocked: true }) }) }), ["H1"]],
    ["the build serves under half of its freeze in-window rows after two laps", () => ({ world: WORLD(), opts: { manifest: MANIFEST(withEntry("ashby:mistral.ai", { inWindow: 400 })) } }), ["G2"]],
    ["freshness p50 over 300 on a lap (S2)", () => ({ world: WORLD({ status: STATUS({ freshness: { p50_min: 320, p95_min: 500, computed_at: iso(10 * MIN) } }) }) }), ["L"]],
    ["a lap over the bar (S1)", () => ({ world: WORLD({ status: STATUS({ lastWrapMin: 700 }) }) }), ["L"]],
    ["freshness was not recomputed in 35 minutes", () => ({ world: WORLD({ status: STATUS({ freshness: { p50_min: 210, p95_min: 480, computed_at: iso(50 * MIN) } }) }) }), ["FR1"]],
    ["an add's recorded robots read refuses its path", () => ({
      world: WORLD(), opts: { manifest: MANIFEST(withEntry("greenhouse:veramed", { robots: { host: "boards-api.greenhouse.io", status: 200, allowed: false } })) },
    }), ["R1"]],
    ["robots.txt now disallows the feed path", () => ({
      world: WORLD({ robots: { ...ROBOTS(), "boards-api.greenhouse.io": { code: 200, body: "User-agent: *\nDisallow: /v1/boards/\n" } } }),
    }), ["R1"]],
    ["the notes name no S8 answer and no reading", () => ({ world: WORLD(), opts: { notes: block("DISK. Nothing named.\n\nROLLBACK\n- job-board: deploy .104-r.") } }), ["DK"]],
    ["the named disk reading is 29 GB", () => ({ world: WORLD(), opts: { notes: block(`DISK. OD6 reading ${sinceDay(1)}: 29.2 GB used of 40 GB.\n\nROLLBACK\n- job-board: deploy .104-r.`) } }), ["DK"]],
    ["the named disk reading is 12 days older than the deploy", () => ({ world: WORLD(), opts: { notes: block(`DISK. OD6 reading ${sinceDay(12)}: 26.0 GB used of 40 GB.\n\nROLLBACK\n- job-board: deploy .104-r.`) } }), ["DK"]],
    ["the notes roll back to .103", () => ({ world: WORLD(), opts: { notes: block("DISK. S8-SMALL(b).\n\nROLLBACK\n- job-board: redeploy .103 and layoff-filings 2026-11-17.2.") } }), ["RB1"]],
    ["the notes' rollback names no .104-r", () => ({ world: WORLD(), opts: { notes: block("DISK. S8-SMALL(b).\n\nROLLBACK\n- job-board: redeploy the previous build.") } }), ["RB1"]],
    ["the upload is over the 4,440,000 trigger", () => ({ world: WORLD(), opts: { env: { VD104_TALLY: "4445000" } } }), ["ROOM"]],
  ];
  it.each(cases)("%s", (_name, make, want) => {
    const { world, opts } = make();
    const r = run(world, opts);
    expect(failTags(r.lines).sort()).toEqual([...want].sort());
  });
  it("a dated disk reading under 28 GB and two days old passes DK", () => {
    const r = run(WORLD(), { notes: block(`DISK. OD6 reading ${sinceDay(2)}: 27.1 GB used of 40 GB.\n\nROLLBACK\n- job-board: deploy .104-r.`) });
    expect(verdict(r.lines, "DK")).toEqual(["PASS"]);
    expect(fails(r.lines)).toEqual([]);
  });
});

describe("section 99zzzzzzzz-board-104: the feed re-reads stop where they must", () => {
  const ashbyCalls = (r: Run) => vendorCalls(r.calls).filter((c) => hostOf(c.url as string) === "api.ashbyhq.com");
  it("stops a host at its first 429, reads nothing more there, records the stop, and sends it nothing the rest of the day", () => {
    const feeds = { ...FEEDS(), [feedUrl("ashby:cohere")]: { code: 429, body: "slow down" } };
    const r = run(WORLD({ feeds }));
    expect(fails(r.lines)).toEqual([]);
    expect(ashbyCalls(r).map((c) => c.url)).toEqual(["https://api.ashbyhq.com/robots.txt", feedUrl("ashby:openai"), feedUrl("ashby:cohere")]);
    expect((r.state?.stops as Array<{ host: string }>).map((s) => s.host)).toEqual(["api.ashbyhq.com"]);
    expect(verdict(r.lines, "RP4")).toEqual(["INFO"]);
    expect(r.lines.find((l) => l.startsWith("PASS  UNDER1:"))).toContain("2 unmeasured");
    const again = run(WORLD({ feeds }), { state: r.state });
    expect(ashbyCalls(again)).toEqual([]);
    expect(vendorCalls(again.calls).length).toBeGreaterThan(0);
    expect(fails(again.lines)).toEqual([]);
  });
  it("two stops on a host within 7 days close it until the owner clears them", () => {
    const stops = [{ host: "api.ashbyhq.com", at: iso(3 * DAY), why: "429 on ashby:openai" }, { host: "api.ashbyhq.com", at: iso(5 * DAY), why: "429 on ashby:cohere" }];
    const r = run(WORLD(), { state: { ...STATE(), stops } });
    expect(ashbyCalls(r)).toEqual([]);
    expect(r.lines.find((l) => l.startsWith("INFO  clock:"))).toContain("until the owner clears them");
  });
  it("honours a stop discovery recorded today on the same host", () => {
    const r = run(WORLD(), { files: { "stops.jsonl": JSON.stringify({ host: "api.ashbyhq.com", at: iso(MIN), why: "429" }) + "\n" } });
    expect(ashbyCalls(r)).toEqual([]);
  });
  it("stops at a challenge on robots.txt and reads no feed on that host", () => {
    const robots = { ...ROBOTS(), "api.ashbyhq.com": { code: 403, hdr: { "cf-mitigated": "challenge" }, body: "<html>Just a moment...</html>" } };
    const r = run(WORLD({ robots }));
    expect(ashbyCalls(r).map((c) => c.url)).toEqual(["https://api.ashbyhq.com/robots.txt"]);
    expect((r.state?.stops as Array<{ host: string; why: string }>)[0]).toMatchObject({ host: "api.ashbyhq.com" });
    expect(fails(r.lines)).toEqual([]);
  });
  it("stops at a Cloudflare 1015 page on a feed", () => {
    const feeds = { ...FEEDS(), [feedUrl("ashby:openai")]: { code: 403, body: "<html>error code: 1015</html>" } };
    const r = run(WORLD({ feeds }));
    expect(ashbyCalls(r).map((c) => c.url)).toEqual(["https://api.ashbyhq.com/robots.txt", feedUrl("ashby:openai")]);
  });
  it("closes a host whose robots.txt answers 5xx, without calling it a disallow", () => {
    const robots = { ...ROBOTS(), "boards-api.greenhouse.io": { code: 503, body: "busy" } };
    const r = run(WORLD({ robots }));
    expect(vendorCalls(r.calls).filter((c) => hostOf(c.url as string) === "boards-api.greenhouse.io").map((c) => c.url)).toEqual(["https://boards-api.greenhouse.io/robots.txt"]);
    expect(fails(r.lines)).toEqual([]);
    expect(r.state?.stops).toEqual([]);
  });
  it("paces a host at its stated Crawl-delay when that is over 1.1 s", () => {
    const robots = { ...ROBOTS(), "boards-api.greenhouse.io": { code: 200, body: "User-agent: *\nCrawl-delay: 5\nDisallow: /embed/\n" } };
    const r = run(WORLD({ robots }));
    const seq = r.calls.filter((c) => c.sleep !== undefined || (c.url && VENDOR.test(c.url)));
    const gh = seq.map((c, i) => [c, seq[i - 1]] as const).filter(([c]) => c.url && hostOf(c.url) === "boards-api.greenhouse.io" && !/robots\.txt$/.test(c.url));
    expect(gh).toHaveLength(5);
    for (const [, before] of gh) expect(Number(before?.sleep)).toBeGreaterThanOrEqual(5);
  });
  it("stays off a host another live reader holds, and leaves that reader's lock alone", () => {
    const lock = JSON.stringify({ pid: process.pid, startedAt: iso(MIN), by: "discovery probe" });
    const r = run(WORLD(), { files: { "locks/api.ashbyhq.com.lock": lock } });
    expect(ashbyCalls(r)).toEqual([]);
    expect(readFileSync(join(r.dir, "locks", "api.ashbyhq.com.lock"), "utf8")).toBe(lock);
    expect(readdirSync(join(r.dir, "locks"))).toEqual(["api.ashbyhq.com.lock"]);
  });
  it("reads no feed before 24 h, with VD104_FEEDS=0, or on a machine the HOME_MACHINE marker does not name", () => {
    const early = run(WORLD({ status: STATUS({ sliceStats: { build: BUILD, buildSince: iso(10 * H), at: iso(MIN) } }) }), { state: null });
    expect(vendorCalls(early.calls)).toEqual([]);
    expect(fails(early.lines)).toEqual([]);
    expect(vendorCalls(run(WORLD(), { env: { VD104_FEEDS: "0" } }).calls)).toEqual([]);
    expect(vendorCalls(run(WORLD(), { files: { HOME_MACHINE: "some-other-machine.example\n" } }).calls)).toEqual([]);
  });
  it("never sends a request to a Workable host, though five Workable boards are judged", () => {
    const r = run(WORLD());
    expect(r.calls.some((c) => c.url && /workable\.com/i.test(c.url))).toBe(false);
    expect(r.calls.some((c) => c.url && /commoncrawl/i.test(c.url))).toBe(false);
  });
});

describe("section 99zzzzzzzz-board-104: the manifest and the batch library", () => {
  it("prints INFO for every manifest line and reads no manifest key when the checkout lacks the manifest", () => {
    const r = run(WORLD(), { manifest: null });
    expect(fails(r.lines)).toEqual([]);
    for (const t of ["RP4", "HA1", "N1", "SM1", "PV1", "ID1", "SR1", "FD1", "G2"]) expect(verdict(r.lines, t), t).toEqual(["INFO"]);
    expect(verdict(r.lines, "UNDER1")).toEqual(["PASS"]);
    const asked = r.calls.filter((c) => c.data).map((c) => JSON.stringify(JSON.parse(c.data as string).companies ?? []));
    for (const t of ["amplitude", "whoop", "recursive-si", "veramed", "Hippocratic AI", "surveymonkey", "applied", "tehora"]) expect(asked.some((s) => s.includes(`"${t}"`)), t).toBe(false);
    expect(vendorCalls(r.calls).some((c) => /amplitude|whoop/.test(c.url as string))).toBe(false);
  });
  it("hands PV1, ID1, SR1 and FD1 to DISC-1's library when it defines board_batch_lines, and runs them inline when it does not", () => {
    const lib = 'board_batch_lines() { printf "%s\\n%s\\n" "$1" "$2" > "$HOME/lib-args.txt"; echo "PASS  PV1: lib"; echo "PASS  ID1: lib"; echo "INFO  SR1: lib"; echo "INFO  FD1: lib"; }\n';
    const r = run(WORLD(), { files: { "batch-lib.sh": lib }, env: { VD104_BATCH_LIB: "__DIR__/batch-lib.sh" } });
    for (const t of ["PV1", "ID1", "SR1", "FD1"]) expect(r.lines.filter((l) => l.slice(6).startsWith(`${t}:`)), t).toHaveLength(1);
    expect(r.lines).toContain("PASS  PV1: lib");
    expect(readFileSync(join(r.dir, "lib-args.txt"), "utf8")).toBe(`${join(r.dir, "manifest.json")}\njob-board.${BUILD}\n`);
    const bare = run(WORLD(), { files: { "batch-lib.sh": "# DISC-1 has not defined it yet\n" }, env: { VD104_BATCH_LIB: "__DIR__/batch-lib.sh" } });
    expect(verdict(bare.lines, "PV1")).toEqual(["PASS"]);
    expect(bare.lines.find((l) => l.startsWith("PASS  PV1:"))).not.toContain("lib");
    expect(bare.lines.some((l) => l.startsWith("INFO  batch lib:"))).toBe(true);
  });
});

describe("section 99zzzzzzzz-board-104: what it sends and writes", () => {
  it("declares the probe and the maintenance caller on every job-board read, sends only reads, never prints a key, and writes only in its own directory", () => {
    const r = run(WORLD(), { env: { RB_API_KEY_FRESH: FRESH } });
    expect(fails(r.lines)).toEqual([]);
    const jb = r.calls.filter((c) => c.url && /\/functions\/v1\/job-board$/.test(c.url));
    for (const c of jb) {
      expect(c, JSON.stringify(c)).toMatchObject({ probe: true, caller: true });
      if (c.method === "POST") {
        const b = JSON.parse(c.data as string);
        expect(["status", "list", "application-questions"]).toContain(b.action);
        if (b.action === "list") expect(b.noLog, c.data as string).toBe(true);
      }
    }
    // Everything else is a GET or a preflight: the /v1 index, one keyed application read, vendor list feeds.
    for (const c of r.calls.filter((x) => x.url && !/\/functions\/v1\/job-board$/.test(x.url))) expect(["GET", "OPTIONS"], c.url).toContain(c.method);
    expect(r.calls.filter((c) => c.url && /\/application$/.test(c.url))).toHaveLength(1);
    expect(r.out).not.toContain(KEY);
    expect(r.out).not.toContain(FRESH);
    expect(readdirSync(r.dir).some((f) => f.startsWith("vd_104_st_"))).toBe(true);
    expect(readdirSync(r.dir).some((f) => /^vd_104_v[hb]_/.test(f))).toBe(false);
  });
});
