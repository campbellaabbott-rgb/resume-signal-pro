// @vitest-environment node
//
// Node, not jsdom: this file runs the verifier section in bash, with a fake
// curl, a fake sleep and a fake ioreg on PATH, through child_process.
/**
 * VERIFY SECTION 99zzzzzzzz-board-104 CAN FAIL WHAT IT CLAIMS, PRINTS NO FAIL
 * BEFORE .104 SERVES, READS VENDOR FEEDS ONLY THROUGH DISCOVERY'S MACHINE,
 * LOCKS AND STOPS, AND WRITES NOTHING BUT ITS OWN FILES AND DISCOVERY'S.
 *
 * WHAT HAPPENED. Job-board .104 (spec all-jobs-api4-2026-11-18 section 4.2)
 * stops job-board's own Ashby questions call, re-admits the five
 * recruitment-firm boards labelled, ships the manifest's repoints and adds,
 * gates Lever's second caller and makes every board count what its window
 * left out. Its verify section re-reads eight big AI and tech boards' feeds
 * (UNDER1), every repoint's feed (RP4) and every Greenhouse, Ashby or Lever
 * add's feed (HA1) from this Mac, the machine a Workday challenge stopped on
 * 2026-11-17 when a reader switched clients. The first draft of the section
 * compared discovery's JSON HOME_MACHINE marker with a hostname (so it read
 * nothing on the one machine the marker names, and read anywhere without
 * one), kept its own lock and stop files beside discovery's, read the bare
 * oversize keys production serves as no board at all, and guessed the
 * manifest's action words by pattern, so M-104's "repoint-from" read old
 * Lever feeds as repoints and "not-added" counted as an add.
 *
 * THE PROPERTY. Run against a fake curl that answers from a small model of
 * production and of the vendors, and logs every request in order (the fake
 * sleep logs its pause into the same log):
 *   - before the deploy (job-board .103) every line is INFO, ROOM included,
 *     and nothing past the one preflight is read;
 *   - .104 answering before any slice of it judges the code lines and leaves
 *     every data line INFO, with no vendor request;
 *   - a good .104, two days in, prints PASS for every claim and no FAIL;
 *   - each line FAILs alone on a fixture that breaks only its own claim: a
 *     missing age band, an undated band on greenhouse, too few boards
 *     stating all five, a federal feedTotal of 0, a lap's read over 10,000,
 *     who-may-apply under 95%, an added board that serves 0, a named
 *     board this checkout's catalogue does not carry;
 *   - the .104 widening (2026-11-19): AGE1 reads five bands, UJ1 and WMA1
 *     read status.usajobs, HA1's list gains Radfield, Vår Omtanke and Lyzr
 *     and loses Lindy and 8090, DK is INFO only (the owner's no-disk-gate
 *     answer) and flags a database near 36 GB, RB1 waits for the notes'
 *     .104 entry, and the manifest falls back to M-104's draft until the
 *     hot lane's fixture is in the checkout;
 *   - the bands, the undated vendors and HA1's list are the ones the
 *     contract fixture (verify-104-age-bands-and-federal.json) names;
 *   - the manifest is read in both shapes M-104 writes, with its action words
 *     mapped exactly; a file that yields nothing FAILs MAN and leaves the
 *     manifest lines INFO, never PASS;
 *   - HA1 FAILs on a re-read that lists postings, on any add on its list
 *     this checkout's catalogue lacks (a named board the manifest leaves out
 *     is looked up by its default key), and on a named Teamtailor board,
 *     which no reader here re-reads, that has served nothing at this build a
 *     lap + 24 h on though the 2026-11-19 read listed in-window postings;
 *     any other unread add that serves nothing is INFO; AS3 and R1 PASS only
 *     on what they evaluated;
 *   - the feeds are read only where discovery's HOME_MACHINE marker names
 *     this machine, robots first, one host at a time, at least
 *     max(1.1 s, Crawl-delay) apart, under discovery's own host and family
 *     locks; the first 429 or challenge is written to discovery's stops.jsonl
 *     and closes the vendor family, and discovery's stops and owner clears
 *     close and reopen it; no Workable host, ever;
 *   - every job-board read declares the probe and the maintenance caller,
 *     every list is noLog, the POSTs are reads only, the key is never
 *     printed, and nothing is written outside the run's directory (HOME is
 *     the run's directory).
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { hostname, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

vi.setConfig({ testTimeout: 180_000 });

const ROOT = resolve(__dirname, "../..");
const SCRIPT = readFileSync(resolve(ROOT, "scripts/verify-deploy.sh"), "utf8");
const SECTION = readFileSync(resolve(ROOT, "scripts/verify-deploy.d/99zzzzzzzz-board-104.sh"), "utf8");
const BUILD_GE = /^build_ge\(\) \{[\s\S]*?^\}$/m.exec(SCRIPT)?.[0] ?? "";
const KEY = "pk_test_SECRET_marker_board_104";
// The status fields .104 adds and HA1's list, as one contract both lanes pin.
const CONTRACT = JSON.parse(readFileSync(resolve(ROOT, "src/test/fixtures/verify-104-age-bands-and-federal.json"), "utf8")) as {
  agedInFeed: { bandKeys: string[]; undatedBand: string; undatedVendors: string[]; example: Record<string, unknown> & { bands: Record<string, number>; byVendor: Record<string, Record<string, number>> } };
  usajobs: { example: Record<string, number> };
  dbBand: { example: Record<string, unknown> };
  ha1: { add: Array<{ key: string; name: string; host: string | null }>; drop: string[] };
};
const FRESH = "rb_test_FRESH_marker_board_104";

// The fake curl answers job-board (status, list counts and rows keyed
// "<vendor>:<companies joined by ,>" with an optional "@<limit>", searches,
// application-questions), the connector (tools/list, tools/call), the /v1
// index and application, and vendor hosts (robots.txt per host, feeds per
// URL). raw[...] answers a body verbatim.
const FAKE_CURL = `#!/usr/bin/env node
const fs=require("fs");const a=process.argv.slice(2);
let method="GET",url="",D=null,o=null,w=null,data=null,ua=null;const hs=[];
for(let i=0;i<a.length;i++){const x=a[i];
  if(x==="-X")method=a[++i];else if(x==="-D")D=a[++i];else if(x==="-o")o=a[++i];else if(x==="-w")w=a[++i];else if(x==="-A")ua=a[++i];
  else if(x==="-d"||x==="--data")data=a[++i];else if(x==="-H")hs.push(a[++i]);else if(["-m","--max-time"].includes(x))i++;
  else if(/^https?:/.test(x))url=x;}
if(data!==null&&method==="GET")method="POST";
const has=(re)=>hs.some((h)=>re.test(h));
fs.appendFileSync(process.env.VD_CALLS,JSON.stringify({method,url,data,ua,probe:has(/^x-rb-budget: probe$/i),caller:has(/^x-rb-caller: maintenance$/i),keyed:has(/^Authorization: Bearer rb_/i)})+"\\n");
const W=JSON.parse(fs.readFileSync(process.env.VD_WORLD,"utf8"));
let st=200,hdr={},body="";
const fn=(n)=>new RegExp("/functions/v1/"+n+"$").test(url);
if(method==="OPTIONS"){if(fn("job-board")&&W.build)hdr["x-fn-build"]="job-board."+W.build;else if(fn("fetch-job-posting")&&W.fjp)hdr["x-fn-build"]=W.fjp;else if(fn("layoff-filings")&&W.lf)hdr["x-fn-build"]=W.lf}
else if(method==="POST"&&fn("job-board")){const b=JSON.parse(data||"{}");
  if(b.action==="status")body=JSON.stringify(W.status);
  else if(b.action==="application-questions")body=JSON.stringify(W.aq);
  else if(b.action==="list"&&typeof b.q==="string")body=JSON.stringify(W.search[b.q]||{jobs:[],total:null,countUnavailable:true});
  else if(b.action==="list"&&!b.companies&&b.countOnly)body=JSON.stringify({total:W.counts[(b.vendor||[])[0]+":*"]??0,jobs:[]});
  else if(b.action==="list"&&!b.companies)body=JSON.stringify(W.ashList);
  else if(b.action==="list"){const k=(b.vendor||[])[0]+":"+b.companies.join(",");const kl=k+"@"+b.limit;
    if(!b.countOnly&&W.raw[kl]!==undefined)body=W.raw[kl];
    else body=JSON.stringify(b.countOnly?{total:W.counts[k]??0,jobs:[]}:{jobs:W.rows[kl]??W.rows[k]??[]});}
  else{st=400;body="{}"}}
else if(method==="POST"&&fn("agent-mcp")){const b=JSON.parse(data||"{}");
  if(b.method==="tools/list")body=JSON.stringify(W.mcpTools);else if(b.method==="tools/call")body=JSON.stringify(W.mcpApply);else{st=400;body="{}"}}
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
// On a Mac the section asks ioreg for the platform id, as discovery's reader does.
const FAKE_UUID = "VD104-TEST-PLATFORM-UUID";
const FAKE_IOREG = `#!/bin/sh\nprintf '  | "IOPlatformUUID" = "%s"\\n' "${FAKE_UUID}"\n`;
// The machine id discovery's reader computes: sha256 of "discovery-home:" and the platform id, 24 hex.
const platformId = () => {
  if (process.platform === "darwin") return FAKE_UUID;
  let raw = "";
  try { raw = readFileSync("/etc/machine-id", "utf8").trim(); } catch { /* the fallback below */ }
  return raw || "hostname:" + hostname();
};
const THIS_MACHINE = createHash("sha256").update("discovery-home:" + platformId()).digest("hex").slice(0, 24);
const OTHER_MACHINE = "0123456789abcdef01234567";
const marker = (machineId: string) => JSON.stringify({ machineId, label: "test machine", claimedAt: "2026-11-18T19:20:46.850Z", how: "test", rule: "test" }, null, 1) + "\n";
const DISCOVERY_UA = /^board-discovery\/1\.0 /;

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

const NOW = Date.now();
const MIN = 60_000;
const H = 60 * MIN;
const DAY = 24 * H;
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const SINCE = iso(50 * H);
const BUILD = "2026-09-09.104";

// ── the model: a small manifest in M-104's own entry shape and words, the vendors, job-board ──
type Entry = Record<string, unknown> & { key: string | null; action: string };
const ENTRIES = (): Entry[] => [
  { item: "C1", key: "greenhouse:amplitude", action: "repoint-from", pair: "ashby:amplitude", name: "Amplitude", vendor: "greenhouse", inWindow: null, inWindowStatus: "not-needed", evidence: ["fixture:1768"] },
  { item: "C1", key: "ashby:amplitude", action: "repoint-to", pair: "greenhouse:amplitude", name: "Amplitude", vendor: "ashby", inWindow: 29, inWindowStatus: "measured", readAt: "2026-11-17T21:07:55Z", evidence: ["fixture:1768 (inWindow 29 of 46)"] },
  { item: "A1", key: "lever:whoop", action: "repoint-from", pair: "ashby:whoop", name: "Whoop", vendor: "lever", inWindow: 0, evidence: ["spec.md:262"] },
  { item: "A1", key: "ashby:whoop", action: "repoint-to", pair: "lever:whoop", name: "Whoop", vendor: "ashby", inWindow: 32, evidence: ["dead-probe.json:34"] },
  { item: "C2", key: "ashby:mistral.ai", action: "append", name: "Mistral AI", vendor: "ashby", inWindow: 12, inWindowStatus: "cited", basis: "M 2026-11-17", evidence: ["spec.md:255"] },
  { item: "C2", key: "ashby:recursive-si", action: "append", name: "Recursive Superintelligence", vendor: "ashby", inWindow: null, inWindowStatus: "group-only", basis: "P 2026-10-24" },
  { item: "C4", key: "greenhouse:veramed", action: "append", name: "Veramed", vendor: "greenhouse", inWindow: null, inWindowStatus: "group-only", basis: "M 2026-11-17", evidence: ["spec.md:256"] },
  { item: "C4", key: "teamtailor:opplane", action: "append", name: "Opplane", vendor: "teamtailor", host: "careers.opplane.com", inWindow: null, inWindowStatus: "group-only", basis: "M 2026-11-17" },
  { item: "C5", key: "ashby:Hippocratic AI", action: "append", name: "Hippocratic AI", vendor: "ashby", inWindow: null, inWindowStatus: "group-only", basis: "P 2026-10-24", tokenUnverified: true },
  { item: "C4", key: "workday:momentive~wd1~MC", action: "repoint-from", pair: "ashby:surveymonkey", name: "Momentive", vendor: "workday", condition: "only if the SurveyMonkey overlap check chooses repoint", inWindow: null },
  { item: "C4", key: "ashby:surveymonkey", action: "append", name: "SurveyMonkey", vendor: "ashby", condition: "append, OR repoint workday:momentive~wd1~MC in place", inWindow: 26, inWindowStatus: "cited", basis: "M 2026-11-17" },
  { item: "C4", key: "ashby:artificialanalysis", action: "append", name: "Artificial Analysis", vendor: "ashby", condition: "only if G3 (>= 3 in-window) passes at the freeze re-read", inWindow: 2, inWindowStatus: "cited", basis: "M 2026-11-17" },
  { item: "C3", key: "workable:weekday-1", action: "readmit-labelled", agency: true, name: "Weekday AI", vendor: "workable", inWindow: null, inWindowStatus: "unmeasured", freezeReRead: false },
  { item: "C3", key: "workable:nogigiddy", action: "readmit-labelled", agency: true, name: "NoGigiddy", vendor: "workable", inWindow: null, inWindowStatus: "unmeasured", freezeReRead: false },
  { item: "C7", key: "greenhouse:applied", action: "display-name", name: "Applied Intuition", vendor: "greenhouse", inWindow: 61 },
  { item: "C8", key: "workable:afg", action: "retire", vendor: "workable", inWindow: null },
  { item: "C9", key: "workable:tehora", action: "label-if-evidenced", agency: true, name: "Tehora", vendor: "workable", inWindow: null },
  { item: "", key: "ashby:parallel", action: "not-added", name: null, vendor: "ashby", inWindow: 8, why: "token collision" },
  // M-104 writes a null key for a not-added name it found no vendor for.
  { item: "Not added", key: null, action: "not-added", vendor: null, token: "unify", name: "unify", inWindow: null },
  { item: "A3", key: "lever:shieldai", action: "prune-if-dead", vendor: "lever", inWindow: 0 },
];
const ROLES = [{ q: "backend developer", before: 283 }, { q: "data scientist", before: 1421 }];
const MANIFEST = (entries: Entry[] = ENTRIES()) => ({ what: "test manifest", entries, searchedRoles: ROLES });
// The same entries in the grouped shape of M-104's board-104-manifest.fixture.json.
const GROUPED = (entries: Entry[] = ENTRIES()) => {
  const g: Record<string, Array<Record<string, unknown>>> = { repointed: [], conditionalRepoint: [], appended: [], renamed: [], retired: [], pruned: [], pruneIfDead: [], notAdded: [], labelIfEvidenced: [] };
  for (const e of entries) {
    const { action, pair, key, ...rest } = e;
    if (action === "repoint-to") g.repointed.push({ ...rest, from: pair, to: key });
    else if (action === "repoint-from") { if (e.condition) g.conditionalRepoint.push({ item: e.item, from: key, to: pair, rule: e.condition }); }
    else if (action === "append" || action === "readmit-labelled") g.appended.push({ ...rest, key });
    else if (action === "display-name") g.renamed.push({ ...rest, key });
    else if (action === "retire") g.retired.push({ ...rest, key });
    else if (action === "prune-if-dead") g.pruneIfDead.push({ ...rest, key });
    else if (action === "not-added") g.notAdded.push({ ...rest, key });
    else if (action === "label-if-evidenced") g.labelIfEvidenced.push({ ...rest, key });
  }
  return { about: "test fixture", base: { catalogSize: 44_163 }, ...g, retiredTwinKeysAdded: ["greenhouse:amplitude", "lever:whoop"], searchedRoles: ROLES };
};
const ADDS = ENTRIES().filter((e) => e.action === "append");
const FD_ASHBY = "ashby:" + ADDS.filter((e) => String(e.key).startsWith("ashby:")).map((e) => String(e.key).slice(6)).join(",");

const UNDER: Array<[string, number]> = [["greenhouse:anthropic", 20], ["ashby:openai", 30], ["greenhouse:databricks", 25], ["greenhouse:cloudflare", 15], ["greenhouse:stripe", 26], ["greenhouse:xai", 7], ["ashby:cohere", 9], ["ashby:mistral.ai", 12]];
const REPOINT_FEEDS: Array<[string, number]> = [["ashby:amplitude", 29], ["ashby:whoop", 32]];
const HA1_FEEDS: Array<[string, number]> = [["ashby:recursive-si", 4], ["greenhouse:veramed", 5], ["ashby:Hippocratic AI", 20], ["ashby:surveymonkey", 26]];
const feedUrl = (k: string) => {
  const v = k.slice(0, k.indexOf(":")), t = k.slice(k.indexOf(":") + 1);
  return v === "greenhouse" ? `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(t)}/jobs` : `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(t)}`;
};
const ghFeed = (n: number) => ({ jobs: [...Array.from({ length: n }, (_, i) => ({ id: i + 1, first_published: iso(2 * DAY + i * MIN) })), ...Array.from({ length: 3 }, (_, i) => ({ id: 900 + i, first_published: iso(60 * DAY) }))] });
const ashFeed = (n: number) => ({ jobs: [...Array.from({ length: n }, (_, i) => ({ id: `a${i}`, publishedAt: iso(2 * DAY), isListed: true })), { id: "old", publishedAt: iso(60 * DAY), isListed: true }, { id: "hidden", publishedAt: iso(DAY), isListed: false }] });
type Reply = { code: number; body?: unknown; hdr?: Record<string, string> };
const FEEDS = (): Record<string, Reply> => Object.fromEntries([...UNDER, ...REPOINT_FEEDS, ...HA1_FEEDS].map(([k, n]) => [feedUrl(k), { code: 200, body: k.startsWith("greenhouse:") ? ghFeed(n) : ashFeed(n) }]));
const FEED_URLS = [...UNDER, ...REPOINT_FEEDS, ...HA1_FEEDS].map(([k]) => feedUrl(k)).sort();
const ROBOTS = (): Record<string, Reply> => ({
  "boards-api.greenhouse.io": { code: 200, body: "User-agent: *\nDisallow: /embed/\n" },
  "api.ashbyhq.com": { code: 401, body: "Unauthorized" },
  "careers.opplane.com": { code: 200, body: "User-agent: *\nDisallow: /admin\n" },
});

// The five-band counter as the contract's example states it; o patches it.
const AGED = (o: Record<string, unknown> = {}) => ({ ...structuredClone(CONTRACT.agedInFeed.example), ...o });
// Production's oversize rows: key is the bare token unless the token is shared (oversize-registry.ts, dormancy.ts boardKey).
const STATUS = (o: Record<string, unknown> = {}): Record<string, unknown> => ({
  version: BUILD,
  sliceStats: { build: BUILD, buildSince: SINCE, at: iso(MIN), hop: 41 },
  questionVendors: ["bamboohr", "greenhouse", "lever", "pinpoint", "recruitee"],
  bootstrapQueue: { pending: 0, forVersion: BUILD },
  freshness: { p50_min: 210, p95_min: 480, computed_at: iso(10 * MIN) },
  passEnd: { startedAt: iso(2 * H), hop0At: iso(2 * H - 30_000), doneAt: iso(2 * H - 6 * MIN) },
  pacing: { "api.lever.co": { reads: 512, minGapMs: 1_050, since: SINCE } },
  oversizeBoards: [
    { token: "weekday-1", key: "weekday-1", source: "workable", mb: 6.1, at: iso(2 * H), got: 905, inWindow: 140 },
    { token: "cxg", key: "cxg", source: "workable", mb: 4.4, at: iso(3 * H), bare: true, got: 70, inWindow: 52 },
  ],
  agedInFeed: AGED(),
  usajobs: { ...CONTRACT.usajobs.example },
  dbBand: { ...CONTRACT.dbBand.example },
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
});
const COUNTS = (): Record<string, number> => ({
  ...Object.fromEntries(UNDER),
  "ashby:amplitude": 28, "ashby:whoop": 31, "ashby:recursive-si": 4, "greenhouse:veramed": 5, "teamtailor:opplane": 3, "ashby:Hippocratic AI": 20, "ashby:surveymonkey": 25,
  "workable:weekday-1": 129, "workable:nogigiddy": 40, "workable:tehora": 10, "workable:afg": 0, "workday:momentive~wd1~MC": 0, "workable:cxg": 50,
  // HA1's three named Teamtailor boards, which this manifest leaves out (judged by their default keys).
  "teamtailor:radfieldhomecare": 30, "teamtailor:varomtanke-1636017729": 12, "teamtailor:lyzr": 6,
  // The federal rows the board carries (one vendor-scoped countOnly).
  "usajobs:*": 18_200,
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
  "ashby:surveymonkey@20": [0, 1].map((i) => row("SurveyMonkey", i)),
  "greenhouse:applied@20": [0, 1].map((i) => row("Applied Intuition", i)),
  [`${FD_ASHBY}@60`]: [0, 1, 2].map((i) => row("Mistral AI", i)),
  "greenhouse:veramed@60": [0].map((i) => row("Veramed", i)),
});
// This checkout's catalogue: afg retired, the SurveyMonkey repoint taken, Artificial Analysis left out by its condition,
// and HA1's three named Teamtailor boards carried under their default keys.
const CATALOG = (has: Record<string, boolean> = {}) => JSON.stringify({ size: 44_187, has: { "workable:afg": false, "workday:momentive~wd1~MC": false, "ashby:surveymonkey": true, "ashby:artificialanalysis": false, "teamtailor:radfieldhomecare": true, "teamtailor:varomtanke-1636017729": true, "teamtailor:lyzr": true, ...has } });
const GOOD_NOTES = "DISK. S8-SMALL(b), the owner's yes.\n\nROLLBACK\n- job-board: deploy .104-r (this build with the catalogue reverted and ASH-1 kept); never redeploy .103 after .104.\n- layoff-filings: redeploy 2026-11-17.2.";
const NOTES = (block = GOOD_NOTES) => `# job-board deploy notes\n\n## 2026-09-09.104\n\nBOARD-104 test entry.\n\n${block}\n\nOWNER STEPS. Paste the generated message.\n\n## 2026-09-09.103\n\nROLLBACK\n- job-board: redeploy .102.\n`;
const MCP_TOOLS = (desc = "Hands your own AI the employer's application form, when the hiring system publishes one (Greenhouse, Lever or Recruitee).") => ({ jsonrpc: "2.0", id: 1, result: { tools: [{ name: "search_jobs", description: "Search the board." }, { name: "apply_myself", description: desc }] } });
const MCP_APPLY = (source = "not-read-on-this-surface") => ({ jsonrpc: "2.0", id: 2, result: { structuredContent: { state: "open", form: { source, vendor: "ashby" } }, content: [{ type: "text", text: "{}" }] } });

type World = {
  build: string | null; fjp: string; lf: string; status: Record<string, unknown>; counts: Record<string, number>; rows: Record<string, unknown[]>;
  raw: Record<string, string>; search: Record<string, unknown>; ashList: unknown; aq: unknown; v1: unknown; v1app: unknown; mcpTools: unknown; mcpApply: unknown;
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
  mcpTools: MCP_TOOLS(), mcpApply: MCP_APPLY(),
  robots: ROBOTS(), feeds: FEEDS(),
  ...o,
});

type Call = { method?: string; url?: string; data?: string | null; ua?: string | null; probe?: boolean; caller?: boolean; keyed?: boolean; sleep?: string };
type Opts = { state?: unknown; manifest?: unknown | null; rawManifest?: string; notes?: string; marker?: string | null; env?: Record<string, string>; files?: Record<string, string> };
type Run = { lines: string[]; calls: Call[]; out: string; state: Record<string, unknown> | null; dir: string; disc: string };

function run(world: World, opts: Opts = {}): Run {
  const dir = mkdtempSync(join(tmpdir(), "vd104-"));
  dirs.push(dir);
  const disc = join(dir, "discovery");
  mkdirSync(join(dir, "bin"));
  mkdirSync(disc);
  for (const [n, body] of [["curl", FAKE_CURL], ["sleep", FAKE_SLEEP], ["ioreg", FAKE_IOREG]]) { writeFileSync(join(dir, "bin", n), body); chmodSync(join(dir, "bin", n), 0o755); }
  writeFileSync(join(dir, "world.json"), JSON.stringify(world));
  writeFileSync(join(dir, "calls.log"), "");
  writeFileSync(join(dir, "laps.json"), JSON.stringify({ wraps: [{ endedAt: "2026-11-18T10:00:00Z", wrapMin: 575, build: "2026-09-09.103" }] }));
  writeFileSync(join(dir, "notes.md"), opts.notes ?? NOTES());
  const mk = opts.marker === undefined ? marker(THIS_MACHINE) : opts.marker;
  if (mk !== null) writeFileSync(join(disc, "HOME_MACHINE"), mk);
  const statePath = join(dir, "state", "board-104.json");
  const state = opts.state === undefined ? STATE() : opts.state;
  if (state !== null) { mkdirSync(dirname(statePath), { recursive: true }); writeFileSync(statePath, JSON.stringify(state)); }
  if (opts.rawManifest !== undefined) writeFileSync(join(dir, "manifest.json"), opts.rawManifest);
  else { const manifest = opts.manifest === undefined ? MANIFEST() : opts.manifest; if (manifest !== null) writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest)); }
  for (const [p, body] of Object.entries(opts.files ?? {})) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), body); }
  const prelude = `set -u\nK=${KEY}; B=https://p.supabase.co; SITE=https://site.test; UA=ua\n${BUILD_GE}\n`;
  writeFileSync(join(dir, "run.sh"), prelude + SECTION.split("/tmp/").join(`${dir}/`));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: dir,
    PATH: `${join(dir, "bin")}:${dirname(process.execPath)}:${process.env.PATH ?? ""}`,
    VD_WORLD: join(dir, "world.json"), VD_CALLS: join(dir, "calls.log"),
    VD104_STATE: statePath, VD104_MANIFEST: join(dir, "manifest.json"), VD104_NOTES: join(dir, "notes.md"), VD104_LAPS: join(dir, "laps.json"),
    VD104_DISCOVERY: disc, VD104_BATCH_LIB: join(dir, "no-batch-lib.sh"), VD104_TALLY: "4421000", VD104_CATALOG: CATALOG(),
    RB_API_KEY_FRESH: "", VD104_FEEDS: "1",
    ...Object.fromEntries(Object.entries(opts.env ?? {}).map(([k, v]) => [k, v.split("__DIR__").join(dir)])),
  };
  let out = "";
  try { out = execFileSync("bash", [join(dir, "run.sh")], { cwd: ROOT, env, encoding: "utf8", timeout: 170_000, stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { out = String((e as { stdout?: string }).stdout ?? ""); }
  const calls = readFileSync(join(dir, "calls.log"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) as Call[];
  let saved: Record<string, unknown> | null = null;
  try { saved = JSON.parse(readFileSync(statePath, "utf8")); } catch { /* none */ }
  return { lines: out.split("\n").filter((l) => /^(PASS|FAIL|INFO)/.test(l)), calls, out, state: saved, dir, disc };
}

const fails = (lines: string[]) => lines.filter((l) => l.startsWith("FAIL"));
const failTags = (lines: string[]) => fails(lines).map((l) => l.slice(6, l.indexOf(":", 6)));
const verdict = (lines: string[], tag: string) => lines.filter((l) => l.slice(6).startsWith(tag + ":")).map((l) => l.slice(0, 4));
const line = (lines: string[], tag: string) => lines.find((l) => l.slice(6).startsWith(tag + ":")) ?? "";
const vendorCalls = (calls: Call[]) => calls.filter((c) => c.url && /^https:\/\//.test(c.url) && !c.url.startsWith("https://p.supabase.co/"));
const hostOf = (u: string) => new URL(u).host;
const callsTo = (r: Run, host: string) => vendorCalls(r.calls).filter((c) => hostOf(c.url as string) === host);
const stopsOf = (r: Run) => (existsSync(join(r.disc, "stops.jsonl")) ? readFileSync(join(r.disc, "stops.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []) as Array<Record<string, unknown>>;
const lockFiles = (r: Run) => (existsSync(join(r.disc, "locks")) ? readdirSync(join(r.disc, "locks")).filter((f) => f.endsWith(".lock")).sort() : []);
const holder = (o: Record<string, unknown> = {}) => JSON.stringify({ lock: "x", pid: process.pid, machineId: THIS_MACHINE, hostname: "test", startedAt: iso(MIN), script: "probe.mjs", ...o }) + "\n";
const stopRow = (key: string, host: string, msAgo: number) => JSON.stringify({ at: iso(msAgo), day: iso(msAgo).slice(0, 10), key, host, reason: "429", status: 429, script: "probe.mjs" });

const TAGS = ["BUILD", "MAN", "AS1", "AS2", "AS3", "RP4", "HA1", "AG1", "AG2", "MILL", "RT2", "N1", "SM1", "LV1", "WB1", "AGE1", "UJ1", "WMA1", "UNDER1", "PV1", "ID1", "SR1", "FD1", "B1", "H1", "G2", "L", "FR1", "SMP", "R1", "DK", "RB1"];
const CODE_TAGS = ["BUILD", "MAN", "AS1", "AS2", "AS3", "PV1", "RB1"];
const DATA_TAGS = ["RP4", "HA1", "AG1", "AG2", "MILL", "RT2", "N1", "SM1", "LV1", "WB1", "AGE1", "UJ1", "WMA1", "UNDER1", "ID1", "SR1", "FD1", "B1", "H1", "G2", "L", "FR1"];
const PASS_TAGS = ["BUILD", "MAN", "AS1", "AS2", "RP4", "HA1", "AG1", "RT2", "N1", "SM1", "LV1", "WB1", "AGE1", "UJ1", "WMA1", "UNDER1", "PV1", "ID1", "SR1", "B1", "H1", "G2", "L", "FR1", "R1", "RB1"];
const INFO_TAGS = ["ROOM", "AS3", "AG2", "MILL", "FD1", "SMP", "clock", "WB1 served", "AGE1 totals", "UJ1 carried", "DK"];
const MANIFEST_TAGS = ["RP4", "HA1", "N1", "SM1", "PV1", "ID1", "FD1", "G2", "R1", "B1"];

describe("section 99zzzzzzzz-board-104: before .104 serves", () => {
  it("prints every line INFO, ROOM included, and reads nothing past the one preflight", () => {
    const r = run(WORLD({ build: "2026-09-09.103" }), { env: { VD104_TALLY: "4445000" } });
    expect(fails(r.lines)).toEqual([]);
    for (const t of [...TAGS, "ROOM"]) expect(verdict(r.lines, t), t).toEqual(["INFO"]);
    expect(r.calls.map((c) => [c.method, c.url])).toEqual([["OPTIONS", "https://p.supabase.co/functions/v1/job-board"]]);
  });
  it("judges the code lines once .104 answers, waits for a slice for the data lines, and reads no vendor", () => {
    const r = run(WORLD({ status: STATUS({ sliceStats: { build: "2026-09-09.103", buildSince: iso(9 * DAY) } }) }), { state: null, env: { RB_API_KEY_FRESH: FRESH } });
    expect(fails(r.lines)).toEqual([]);
    for (const t of CODE_TAGS) expect(verdict(r.lines, t), t).toEqual(["PASS"]);
    for (const t of [...DATA_TAGS, "SMP", "DK"]) expect(verdict(r.lines, t), t).toEqual(["INFO"]);
    // No record covers the new Teamtailor host and nothing was re-read, so R1 waits.
    expect(verdict(r.lines, "R1")).toEqual(["INFO"]);
    expect(line(r.lines, "R1")).toContain("careers.opplane.com");
    expect(vendorCalls(r.calls)).toEqual([]);
  });
});

describe("section 99zzzzzzzz-board-104: a good .104, two days in", () => {
  it("passes every claim, prints no FAIL, and keeps its laps and pass ends", () => {
    const r = run(WORLD());
    expect(fails(r.lines)).toEqual([]);
    for (const t of PASS_TAGS) expect(verdict(r.lines, t), t).toEqual(["PASS"]);
    for (const t of INFO_TAGS) expect(verdict(r.lines, t), t).toEqual(["INFO"]);
    expect(line(r.lines, "UNDER1")).toContain("0 unmeasured");
    expect(line(r.lines, "MILL")).toContain("owner ruled");
    expect(line(r.lines, "R1")).toContain("careers.opplane.com");
    expect((r.state as { wraps: unknown[] }).wraps).toHaveLength(2);
    expect((r.state as { passEnds: unknown[] }).passEnds).toHaveLength(2);
  });
  it("reads every feed robots first, one host at a time, at least 1.1 s apart, as discovery's one client, under locks it then removes", () => {
    const r = run(WORLD());
    const seq = r.calls.filter((c) => c.sleep !== undefined || (c.url && vendorCalls([c]).length));
    const hosts = seq.filter((c) => c.url).map((c) => hostOf(c.url as string));
    expect(new Set(hosts)).toEqual(new Set(["boards-api.greenhouse.io", "api.ashbyhq.com", "careers.opplane.com"]));
    // One host at a time: each host's requests are one unbroken run.
    expect(hosts.filter((h, i) => i === 0 || h !== hosts[i - 1])).toHaveLength(3);
    for (const h of new Set(hosts)) {
      const mine = seq.filter((c) => c.url && hostOf(c.url) === h);
      expect(mine[0].url, h).toBe(`https://${h}/robots.txt`);
      expect(mine.slice(1).every((c) => !/robots\.txt$/.test(c.url as string)), h).toBe(true);
    }
    // The new Teamtailor host gets its robots.txt read and nothing else.
    expect(callsTo(r, "careers.opplane.com").map((c) => c.url)).toEqual(["https://careers.opplane.com/robots.txt"]);
    // Every request after the first follows a pause of at least 1.1 s; only GETs go out, all with discovery's user agent.
    seq.forEach((c, i) => { if (c.url && i > 0) expect(Number(seq[i - 1]?.sleep), c.url).toBeGreaterThanOrEqual(1.1); });
    expect(vendorCalls(r.calls).every((c) => c.method === "GET" && DISCOVERY_UA.test(String(c.ua)))).toBe(true);
    expect(vendorCalls(r.calls).filter((c) => !/robots\.txt$/.test(c.url as string)).map((c) => c.url).sort()).toEqual(FEED_URLS);
    expect(lockFiles(r)).toEqual([]);
    // Discovery's request ledger and daily budget count every request this run made.
    const day = new Date().toISOString().slice(0, 10);
    const ledger = readdirSync(join(r.disc, "requests")).flatMap((k) => readFileSync(join(r.disc, "requests", k, `${day}.jsonl`), "utf8").split("\n").filter(Boolean));
    expect(ledger).toHaveLength(vendorCalls(r.calls).length);
    expect(JSON.parse(readFileSync(join(r.disc, "budget", "ashbyhq.com", `${day}.json`), "utf8")).count).toBe(callsTo(r, "api.ashbyhq.com").length);
    expect(stopsOf(r)).toEqual([]);
  });
});

describe("section 99zzzzzzzz-board-104: each line fails alone", () => {
  const block = (s: string) => NOTES(s);
  const withEntry = (key: string, patch: Record<string, unknown>, drop: string[] = []) => ENTRIES().map((e) => {
    if (e.key !== key) return e;
    const x: Entry = { ...e, ...patch };
    for (const d of drop) delete x[d];
    return x;
  });
  const keyed = { env: { RB_API_KEY_FRESH: FRESH } };
  const cases: Array<[string, () => { world: World; opts?: Opts }, string[]]> = [
    ["fetch-job-posting is still at its 2026-11-12 build", () => ({ world: WORLD({ fjp: "fetch-job-posting.2026-11-12.1" }) }), ["BUILD"]],
    ["the manifest carries an action word outside M-104's vocabulary", () => ({ world: WORLD(), opts: { manifest: MANIFEST([...ENTRIES(), { item: "C2", key: "ashby:extra", action: "add", name: "Extra" }]) } }), ["MAN"]],
    ["an add in the manifest names no vendor:token key", () => ({ world: WORLD(), opts: { manifest: MANIFEST([...ENTRIES(), { item: "C2", key: "spellbook", action: "append", name: "Spellbook" }]) } }), ["MAN"]],
    ["application-questions still reads an Ashby form", () => ({ world: WORLD({ aq: { vendor: "ashby", supported: true, questions: [{ label: "Why us?" }] } }) }), ["AS1"]],
    ["status still lists ashby as a question reader", () => ({ world: WORLD({ status: STATUS({ questionVendors: ["ashby", "greenhouse"] }) }) }), ["AS2"]],
    ["the /v1 index still names an Ashby form reader", () => ({ world: WORLD({ v1: { modes: { applicationForm: "forms for Ashby, Greenhouse and Lever" } } }) }), ["AS3"]],
    ["the connector's apply_myself still names an Ashby form reader", () => ({ world: WORLD({ mcpTools: MCP_TOOLS("Reads the form (Ashby, Greenhouse or Lever)") }) }), ["AS3"]],
    ["/v1's keyed application answer reads the Ashby form", () => ({ world: WORLD({ v1app: { data: { form: { source: "employer-published", vendor: "ashby" } } } }), opts: keyed }), ["AS3"]],
    ["the connector's keyed apply_myself answer reads the Ashby form", () => ({ world: WORLD({ mcpApply: MCP_APPLY("employer-published") }), opts: keyed }), ["AS3"]],
    ["a repoint serves a third of its feed 48 h in", () => ({ world: WORLD({ counts: { ...COUNTS(), "ashby:amplitude": 10 } }) }), ["RP4"]],
    ["a repoint serves nothing a lap + 24 h in while its feed lists postings", () => ({ world: WORLD({ counts: { ...COUNTS(), "ashby:whoop": 0 } }) }), ["RP4"]],
    ["an add serves nothing a lap + 24 h in while this run's re-read lists postings", () => ({ world: WORLD({ counts: { ...COUNTS(), "greenhouse:veramed": 0 }, rows: { ...ROWS(), "greenhouse:veramed@20": [] } }) }), ["HA1"]],
    ["this checkout's catalogue lacks Lyzr, which the manifest leaves to its default key", () => ({ world: WORLD(), opts: { env: { VD104_CATALOG: CATALOG({ "teamtailor:lyzr": false }) } } }), ["HA1"]],
    ["Vår Omtanke has served nothing at this build a lap + 24 h in, though the 2026-11-19 read listed 10", () => ({ world: WORLD({ counts: { ...COUNTS(), "teamtailor:varomtanke-1636017729": 0 } }) }), ["HA1"]],
    ["a Weekday AI row lost its agency flag", () => ({ world: WORLD({ rows: { ...ROWS(), "workable:weekday-1@20": [row("Weekday AI", 0, { agency: true }), row("Weekday AI", 1)] } }) }), ["AG1"]],
    ["a recruitment-firm board serves 0 after two laps though its reader counted postings (production's bare oversize key)", () => ({
      world: WORLD({
        counts: { ...COUNTS(), "workable:nogigiddy": 0 }, rows: { ...ROWS(), "workable:nogigiddy@20": [], "workable:nogigiddy@100": [] },
        status: STATUS({ oversizeBoards: [...(STATUS().oversizeBoards as unknown[]), { token: "nogigiddy", key: "nogigiddy", source: "workable", mb: 5, at: iso(H), got: 300, inWindow: 30 }] }),
      }),
    }), ["AG2"]],
    ["a recruitment-firm list answers a gateway page", () => ({ world: WORLD({ raw: { "workable:weekday-1@100": "<html>502 Bad Gateway</html>" } }) }), ["MILL"]],
    ["ApexFocusGroup is still in the catalogue", () => ({ world: WORLD(), opts: { env: { VD104_CATALOG: CATALOG({ "workable:afg": true }) } } }), ["RT2"]],
    ["ApexFocusGroup still serves after the pass end", () => ({ world: WORLD({ counts: { ...COUNTS(), "workable:afg": 3 } }) }), ["RT2"]],
    ["a new board serves under its slug", () => ({ world: WORLD({ rows: { ...ROWS(), "ashby:recursive-si@20": [row("recursive-si", 0)] } }) }), ["N1"]],
    ["Momentive still serves after SurveyMonkey replaced it", () => ({ world: WORLD({ counts: { ...COUNTS(), "workday:momentive~wd1~MC": 5 } }) }), ["SM1"]],
    ["Lever read closer than its stated second", () => ({ world: WORLD({ status: STATUS({ pacing: { "api.lever.co": { reads: 400, minGapMs: 300 } } }) }) }), ["LV1"]],
    ["the Lever gate saw no read over a lap", () => ({ world: WORLD({ status: STATUS({ pacing: {} }) }) }), ["LV1"]],
    ["an oversize entry lacks got and inWindow a day in", () => ({
      world: WORLD({ status: STATUS({ oversizeBoards: [(STATUS().oversizeBoards as unknown[])[0], { token: "cxg", key: "cxg", source: "workable", mb: 4.4, at: iso(3 * H), bare: true }] }) }),
    }), ["WB1"]],
    ["under 90% of the boards visited since the deploy state all five bands", () => ({ world: WORLD({ status: STATUS({ agedInFeed: AGED({ boards: 20_000 }) }) }) }), ["AGE1"]],
    ["a band is missing from agedInFeed", () => {
      const a = AGED(); delete (a.bands as Record<string, number>)[">180"];
      return { world: WORLD({ status: STATUS({ agedInFeed: a }) }) };
    }, ["AGE1"]],
    ["a band reads null", () => { const a = AGED(); (a.bands as Record<string, unknown>)["31-60"] = null; return { world: WORLD({ status: STATUS({ agedInFeed: a }) }) }; }, ["AGE1"]],
    ["the undated band is non-zero on greenhouse", () => {
      const a = AGED(); (a.byVendor as Record<string, Record<string, number>>).greenhouse.undated = 40;
      return { world: WORLD({ status: STATUS({ agedInFeed: a }) }) };
    }, ["AGE1"]],
    ["agedInFeed states no byVendor", () => { const a = AGED(); delete a.byVendor; return { world: WORLD({ status: STATUS({ agedInFeed: a }) }) }; }, ["AGE1"]],
    ["status carries no agedInFeed after a lap", () => { const st = STATUS(); delete st.agedInFeed; return { world: WORLD({ status: st }) }; }, ["AGE1"]],
    ["the federal feed's own count is 0 after a lap", () => ({ world: WORLD({ status: STATUS({ usajobs: { ...CONTRACT.usajobs.example, feedTotal: 0 } }) }) }), ["UJ1"]],
    ["the lap read more federal postings than the search API pages to", () => ({ world: WORLD({ status: STATUS({ usajobs: { ...CONTRACT.usajobs.example, readThisLap: 12_000 } }) }) }), ["UJ1"]],
    ["who may apply reaches under 95% of the federal rows read", () => ({ world: WORLD({ status: STATUS({ usajobs: { ...CONTRACT.usajobs.example, labelled: 9_000 } }) }) }), ["WMA1"]],
    ["more federal rows are labelled than were read", () => ({ world: WORLD({ status: STATUS({ usajobs: { ...CONTRACT.usajobs.example, labelled: 10_400 } }) }) }), ["WMA1"]],
    ["no federal row was read in a whole lap", () => ({ world: WORLD({ status: STATUS({ usajobs: { ...CONTRACT.usajobs.example, labelled: 0, readSinceDeploy: 0 } }) }) }), ["WMA1"]],
    ["status carries no usajobs after a lap", () => { const st = STATUS(); delete st.usajobs; return { world: WORLD({ status: st }) }; }, ["UJ1", "WMA1"]],
    ["Anthropic serves half of its feed's in-window postings", () => ({ world: WORLD({ counts: { ...COUNTS(), "greenhouse:anthropic": 10 } }) }), ["UNDER1"]],
    ["an add rests on Common Crawl", () => ({ world: WORLD(), opts: { manifest: MANIFEST(withEntry("ashby:mistral.ai", { evidence: ["Common Crawl CDX census, 2026-10"] })) } }), ["PV1"]],
    ["an add names no provenance", () => ({ world: WORLD(), opts: { manifest: MANIFEST(withEntry("greenhouse:veramed", {}, ["evidence", "basis"])) } }), ["PV1"]],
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
    ["a new board's recorded robots read refuses its path", () => ({
      world: WORLD(), opts: { manifest: MANIFEST(withEntry("greenhouse:veramed", { robots: { host: "boards-api.greenhouse.io", status: 200, allowed: false } })) },
    }), ["R1"]],
    ["the new host's robots.txt refuses /jobs.rss", () => ({
      world: WORLD({ robots: { ...ROBOTS(), "careers.opplane.com": { code: 200, body: "User-agent: *\nDisallow: /jobs\n" } } }),
    }), ["R1"]],
    ["robots.txt now disallows the feed path", () => ({
      world: WORLD({ robots: { ...ROBOTS(), "boards-api.greenhouse.io": { code: 200, body: "User-agent: *\nDisallow: /v1/boards/\n" } } }),
    }), ["R1"]],
    ["the notes' .104 entry has no ROLLBACK paragraph", () => ({ world: WORLD(), opts: { notes: block("DISK. Nothing to gate.") } }), ["RB1"]],
    ["the notes roll back to .103", () => ({ world: WORLD(), opts: { notes: block("DISK. S8-SMALL(b).\n\nROLLBACK\n- job-board: redeploy .103 and layoff-filings 2026-11-17.2.") } }), ["RB1"]],
    ["the notes' rollback names no .104-r", () => ({ world: WORLD(), opts: { notes: block("DISK. S8-SMALL(b).\n\nROLLBACK\n- job-board: redeploy the previous build.") } }), ["RB1"]],
    ["the upload is over the 4,440,000 trigger", () => ({ world: WORLD(), opts: { env: { VD104_TALLY: "4445000" } } }), ["ROOM"]],
  ];
  it.each(cases)("%s", (_name, make, want) => {
    const { world, opts } = make();
    const r = run(world, opts);
    expect(failTags(r.lines).sort()).toEqual([...want].sort());
  });
});

describe("section 99zzzzzzzz-board-104: disk never gates and the rollback waits for its entry", () => {
  const block = (s: string) => NOTES(s);
  const sinceDay = (days: number) => new Date(Date.parse(SINCE) - days * DAY).toISOString().slice(0, 10);
  it("DK is INFO whatever the notes say: no S8 answer, a 29 GB reading or a stale one never FAILs, and the line names the owner's no-disk-gate answer", () => {
    for (const notes of [block("DISK. Nothing named.\n\nROLLBACK\n- job-board: deploy .104-r."), block(`DISK. OD6 reading ${sinceDay(1)}: 29.2 GB used of 40 GB.\n\nROLLBACK\n- job-board: deploy .104-r.`), block(`DISK. OD6 reading ${sinceDay(12)}: 26.0 GB used of 40 GB.\n\nROLLBACK\n- job-board: deploy .104-r.`), "# no notes\n"]) {
      const r = run(WORLD(), { notes });
      expect(verdict(r.lines, "DK"), notes).toEqual(["INFO"]);
      expect(line(r.lines, "DK")).toContain("diskNoGate_2026_11_19");
      expect(failTags(r.lines).filter((t) => t === "DK"), notes).toEqual([]);
    }
  });
  it("DK prints the database size from status.dbBand and names it near 36 GB from the 34 GB band, still INFO", () => {
    const low = run(WORLD());
    expect(line(low.lines, "DK")).toContain('band "<28"');
    expect(line(low.lines, "DK")).not.toContain("near 36 GB");
    for (const dbBand of [{ band: "\u226534", at: iso(2 * H) }, { band: "32-34", at: iso(2 * H), gb: 35.2 }]) {
      const near = run(WORLD({ status: STATUS({ dbBand }) }));
      expect(verdict(near.lines, "DK"), JSON.stringify(dbBand)).toEqual(["INFO"]);
      expect(line(near.lines, "DK"), JSON.stringify(dbBand)).toContain("near 36 GB");
      expect(fails(near.lines)).toEqual([]);
    }
    for (const st of [STATUS({ dbBand: null }), (() => { const x = STATUS(); delete x.dbBand; return x; })()]) {
      const none = run(WORLD({ status: st }));
      expect(verdict(none.lines, "DK")).toEqual(["INFO"]);
      expect(line(none.lines, "DK")).toContain("no database size is printed");
    }
  });
  it("RB1 is INFO, not FAIL, while the deploy notes carry no .104 entry", () => {
    const r = run(WORLD(), { notes: "# job-board deploy notes\n\n## 2026-09-09.103\n\nROLLBACK\n- job-board: redeploy .102.\n" });
    expect(verdict(r.lines, "RB1")).toEqual(["INFO"]);
    expect(line(r.lines, "RB1")).toContain("no ## 2026-09-09.104 entry yet");
    expect(fails(r.lines)).toEqual([]);
  });
});

describe("section 99zzzzzzzz-board-104: the five bands and the federal lines wait for a lap", () => {
  it("prints AGE1, UJ1 and WMA1 INFO before a lap of this build, whatever status lacks, and FAILs nothing", () => {
    const st = STATUS({ lastWrapAt: iso(50 * H + MIN), usajobs: { feedTotal: null, readThisLap: 40, labelled: 3, readSinceDeploy: 4 } });
    delete st.agedInFeed;
    const r = run(WORLD({ status: st }), { state: { ...STATE(), wraps: [] } });
    for (const t of ["AGE1", "UJ1", "WMA1"]) expect(verdict(r.lines, t), t).toEqual(["INFO"]);
    expect(line(r.lines, "UJ1")).toContain("FAIL once a lap has ended");
    expect(fails(r.lines).filter((l) => /^FAIL {2}(AGE1|UJ1|WMA1):/.test(l))).toEqual([]);
  });
  it("UJ1 FAILs a lap's read over 10,000 at once, before any lap", () => {
    const st = STATUS({ lastWrapAt: iso(50 * H + MIN), usajobs: { ...CONTRACT.usajobs.example, readThisLap: 10_001 } });
    expect(verdict(run(WORLD({ status: st }), { state: { ...STATE(), wraps: [] } }).lines, "UJ1")).toEqual(["FAIL"]);
  });
  it("prints the totals by vendor and band, and the federal count against the rows the board carries", () => {
    const r = run(WORLD());
    expect(line(r.lines, "AGE1 totals")).toContain('["workday",0,0,0,0,3000]');
    expect(line(r.lines, "AGE1 totals")).toContain('["31-60","61-90","91-180",">180","undated"]');
    expect(line(r.lines, "UJ1 carried")).toContain("18505 against 18200");
    const asked = r.calls.filter((c) => c.data && /job-board$/.test(c.url as string)).map((c) => JSON.parse(c.data as string));
    expect(asked.filter((b) => b.action === "list" && !b.companies && b.vendor && b.countOnly)).toEqual([{ action: "list", vendor: ["usajobs"], countOnly: true, noLog: true }]);
  });
});

describe("section 99zzzzzzzz-board-104: the manifest M-104 writes", () => {
  it("reads the grouped fixture shape as it reads the entries shape", () => {
    const r = run(WORLD(), { manifest: GROUPED() });
    expect(fails(r.lines)).toEqual([]);
    for (const t of PASS_TAGS) expect(verdict(r.lines, t), t).toEqual(["PASS"]);
    expect(line(r.lines, "MAN")).toContain("grouped shape");
    expect(line(r.lines, "PV1")).toContain("6 add(s)");
    expect(line(r.lines, "B1")).toContain("new boards + 10 = 20");
  });
  it("never reads or counts a repoint's old key, never counts a not-added or conditional left-out board as an add", () => {
    const r = run(WORLD());
    const urls = vendorCalls(r.calls).map((c) => c.url as string);
    expect(urls.some((u) => /amplitude/.test(u) && /greenhouse/.test(u))).toBe(false);
    expect(urls.some((u) => hostOf(u) === "api.lever.co")).toBe(false);
    expect(urls.some((u) => /artificialanalysis|parallel/.test(u))).toBe(false);
    expect(line(r.lines, "PV1")).toContain("6 add(s)");
    expect(line(r.lines, "B1")).toContain("new boards + 10 = 20");
    expect(line(r.lines, "RP4")).toContain("2 of 2 repoint(s) re-read");
    expect(line(r.lines, "MAN")).toContain("ashby:artificialanalysis");
    expect(line(r.lines, "MAN")).toContain("1 not-added name(s) with no vendor key");
  });
  it("FAILs MAN and judges no manifest line when a present file yields no entry", () => {
    for (const bad of [{ rawManifest: JSON.stringify({ boards: [{ key: "ashby:x", action: "append" }] }) }, { rawManifest: "{ not json" }, { manifest: { entries: [] } }]) {
      const r = run(WORLD(), bad);
      expect(failTags(r.lines), JSON.stringify(bad)).toEqual(["MAN"]);
      for (const t of MANIFEST_TAGS) expect(verdict(r.lines, t), t).toEqual(["INFO"]);
    }
  });
  it("leaves SM1 INFO when this checkout still carries Momentive, whatever it serves", () => {
    const r = run(WORLD({ counts: { ...COUNTS(), "workday:momentive~wd1~MC": 5 } }), { env: { VD104_CATALOG: CATALOG({ "workday:momentive~wd1~MC": true }) } });
    expect(verdict(r.lines, "SM1")).toEqual(["INFO"]);
    expect(fails(r.lines)).toEqual([]);
  });
  it("prints INFO for every manifest line and reads no manifest key when the checkout lacks the manifest", () => {
    const r = run(WORLD(), { manifest: null });
    expect(fails(r.lines)).toEqual([]);
    for (const t of ["MAN", ...MANIFEST_TAGS, "SR1"]) expect(verdict(r.lines, t), t).toEqual(["INFO"]);
    expect(verdict(r.lines, "UNDER1")).toEqual(["PASS"]);
    const asked = r.calls.filter((c) => c.data && /job-board$/.test(c.url as string)).map((c) => JSON.stringify(JSON.parse(c.data as string).companies ?? []));
    for (const t of ["amplitude", "whoop", "recursive-si", "veramed", "Hippocratic AI", "surveymonkey", "applied", "tehora", "opplane"]) expect(asked.some((s) => s.includes(`"${t}"`)), t).toBe(false);
    expect(vendorCalls(r.calls).some((c) => /amplitude|whoop|veramed|opplane/.test(c.url as string))).toBe(false);
  });
  it("hands PV1, ID1, SR1 and FD1 to DISC-1's library when it defines board_batch_lines, and runs them inline when it does not", () => {
    const lib = 'board_batch_lines() { printf "%s\\n%s\\n" "$1" "$2" > "$HOME/lib-args.txt"; echo "PASS  PV1: lib"; echo "PASS  ID1: lib"; echo "INFO  SR1: lib"; echo "INFO  FD1: lib"; }\n';
    const r = run(WORLD(), { files: { "batch-lib.sh": lib }, env: { VD104_BATCH_LIB: "__DIR__/batch-lib.sh" } });
    for (const t of ["PV1", "ID1", "SR1", "FD1"]) expect(r.lines.filter((l) => l.slice(6).startsWith(`${t}:`)), t).toHaveLength(1);
    expect(r.lines).toContain("PASS  PV1: lib");
    expect(readFileSync(join(r.dir, "lib-args.txt"), "utf8")).toBe(`${join(r.dir, "manifest.json")}\njob-board.${BUILD}\n`);
    const bare = run(WORLD(), { files: { "batch-lib.sh": "# DISC-1 has not defined it yet\n" }, env: { VD104_BATCH_LIB: "__DIR__/batch-lib.sh" } });
    expect(verdict(bare.lines, "PV1")).toEqual(["PASS"]);
    expect(line(bare.lines, "PV1")).not.toContain("lib");
    expect(bare.lines.some((l) => l.startsWith("INFO  batch lib:"))).toBe(true);
  });
});

describe("section 99zzzzzzzz-board-104: HA1's list of 2026-11-19", () => {
  const add = (o: Partial<Entry> & { key: string }): Entry => ({ item: "C2", action: "append", vendor: o.key.slice(0, o.key.indexOf(":")), inWindow: null, basis: "R 2026-11-19 permission-free reads", ...o });
  it("judges Radfield under whatever item the manifest files it, by name, and Vår Omtanke and Lyzr by their default keys when the manifest names neither", () => {
    const manifest = MANIFEST([...ENTRIES(), add({ item: "P1", key: "teamtailor:radfield-home-care", name: "Radfield Home Care", host: "careers.radfieldhomecare.co.uk" })]);
    // Radfield served under the manifest's key in an earlier run at this build, so a 0 now is unmeasured, not a fault.
    const r = run(WORLD({ counts: { ...COUNTS(), "teamtailor:radfield-home-care": 0 } }), { manifest, state: { ...STATE(), ha1Served: ["teamtailor:radfield-home-care"] } });
    expect(verdict(r.lines, "HA1")).toEqual(["INFO"]);
    expect(line(r.lines, "HA1")).toContain('["teamtailor:radfield-home-care",null,"served earlier at this build; ');
    expect(line(r.lines, "HA1")).toContain('judged by default key because the manifest names none: ["teamtailor:varomtanke-1636017729","teamtailor:lyzr"]');
    const asked = r.calls.filter((c) => c.data && /job-board$/.test(c.url as string)).map((c) => JSON.parse(c.data as string) as { companies?: string[]; vendor?: string[]; countOnly?: boolean });
    for (const t of ["radfield-home-care", "varomtanke-1636017729", "lyzr"]) expect(asked.some((b) => b.countOnly && b.vendor?.[0] === "teamtailor" && (b.companies ?? []).includes(t)), t).toBe(true);
    // Radfield is matched by name, so its default key is never asked for as well.
    expect(asked.some((b) => (b.companies ?? []).includes("radfieldhomecare"))).toBe(false);
    expect(fails(r.lines)).toEqual([]);
  });
  it("fails Radfield, matched by name under the manifest's key, when it has served nothing at this build a lap + 24 h on, against the 31 in-window postings the 2026-11-19 read listed", () => {
    const manifest = MANIFEST([...ENTRIES(), add({ item: "P1", key: "teamtailor:radfield-home-care", name: "Radfield Home Care", host: "careers.radfieldhomecare.co.uk" })]);
    const r = run(WORLD({ counts: { ...COUNTS(), "teamtailor:radfield-home-care": 0 } }), { manifest });
    expect(failTags(r.lines)).toEqual(["HA1"]);
    expect(line(r.lines, "HA1")).toContain('[["teamtailor:radfield-home-care",0,31]]');
    expect(line(r.lines, "HA1")).toContain("no reader here re-reads their feed");
  });
  it("never judges Lindy or 8090, and never re-reads 8090's feed, though both serve nothing and 8090's feed lists postings", () => {
    const manifest = MANIFEST([...ENTRIES(), add({ item: "C5", key: "ashby:8090", name: "8090" }), add({ item: "C6", key: "teamtailor:lindy", name: "Lindy", host: "lindy.na.teamtailor.com" })]);
    const feeds = { ...FEEDS(), [feedUrl("ashby:8090")]: { code: 200, body: ashFeed(5) } };
    const r = run(WORLD({ feeds, counts: { ...COUNTS(), "ashby:8090": 0, "teamtailor:lindy": 0 } }), { manifest });
    expect(verdict(r.lines, "HA1")).toEqual(["PASS"]);
    expect(vendorCalls(r.calls).some((c) => c.url === feedUrl("ashby:8090"))).toBe(false);
    expect(fails(r.lines)).toEqual([]);
  });
});

describe("section 99zzzzzzzz-board-104: HA1 can fail the three boards the .104 widening adds", () => {
  it("fails at once, before any lap has ended, when this checkout's catalogue lacks a named board the manifest leaves to its default key", () => {
    // No lap of this build seen before this run; the one this run's status reports ended an hour ago.
    const r = run(WORLD(), { state: { ...STATE(), wraps: [] }, env: { VD104_CATALOG: CATALOG({ "teamtailor:lyzr": false }) } });
    expect(verdict(r.lines, "HA1")).toEqual(["FAIL"]);
    expect(line(r.lines, "HA1")).toContain('[["teamtailor:lyzr","named, by its default key"]]');
    expect(line(r.lines, "HA1")).toContain("not in this checkout's catalogue");
    // With the catalogue carrying it, the same run waits for a lap + 24 h.
    const ok = run(WORLD(), { state: { ...STATE(), wraps: [] } });
    expect(verdict(ok.lines, "HA1")).toEqual(["INFO"]);
  });
  it("asks the catalogue for every named board's default key, even one the manifest names under another key", () => {
    // Radfield is matched by name under the manifest's key; its default key is still looked up (locally, no request).
    const manifest = MANIFEST([...ENTRIES(), { item: "P1", key: "teamtailor:radfield-home-care", action: "append", vendor: "teamtailor", name: "Radfield Home Care", host: "careers.radfieldhomecare.co.uk", inWindow: null, basis: "R 2026-11-19 permission-free reads" }]);
    const r = run(WORLD(), { manifest });
    const keys = JSON.parse(readFileSync(join(r.dir, "vd_104_catkeys.json"), "utf8")) as string[];
    for (const a of CONTRACT.ha1.add) expect(keys, a.key).toContain(a.key);
    expect(keys).toContain("teamtailor:radfield-home-care");
  });
  it("records which adds served at this build, so a named board that served once and is empty now is INFO, not FAIL", () => {
    const good = run(WORLD());
    expect(verdict(good.lines, "HA1")).toEqual(["PASS"]);
    expect((good.state as { ha1Served: string[] }).ha1Served).toEqual(expect.arrayContaining(CONTRACT.ha1.add.map((a) => a.key)));
    const empty = run(WORLD({ counts: { ...COUNTS(), "teamtailor:lyzr": 0 } }), { state: { ...STATE(), ha1Served: ["teamtailor:lyzr"] } });
    expect(verdict(empty.lines, "HA1")).toEqual(["INFO"]);
    expect(line(empty.lines, "HA1")).toContain('"teamtailor:lyzr",null,"served earlier at this build; ');
    const never = run(WORLD({ counts: { ...COUNTS(), "teamtailor:lyzr": 0 } }));
    expect(verdict(never.lines, "HA1")).toEqual(["FAIL"]);
    expect(line(never.lines, "HA1")).toContain('[["teamtailor:lyzr",0,5]]');
  });
});

describe("section 99zzzzzzzz-board-104: which manifest it reads", () => {
  it("reads the hot lane's fixture when the checkout carries it, else M-104's draft and says so, else neither and judges no manifest line", () => {
    const fixture = run(WORLD(), { env: { VD104_MANIFEST: "", VD104_FIXTURE: "__DIR__/manifest.json", VD104_DRAFT: "__DIR__/draft.json" }, files: { "draft.json": "{ not json" } });
    expect(verdict(fixture.lines, "MAN")).toEqual(["PASS"]);
    expect(line(fixture.lines, "MAN")).not.toContain("draft");
    const draft = run(WORLD(), { env: { VD104_MANIFEST: "", VD104_FIXTURE: "__DIR__/no-fixture.json", VD104_DRAFT: "__DIR__/manifest.json" } });
    expect(verdict(draft.lines, "MAN")).toEqual(["PASS"]);
    expect(line(draft.lines, "MAN")).toContain("read from M-104's draft");
    expect(fails(draft.lines)).toEqual([]);
    const neither = run(WORLD(), { env: { VD104_MANIFEST: "", VD104_FIXTURE: "__DIR__/no-fixture.json", VD104_DRAFT: "__DIR__/no-draft.json" } });
    expect(verdict(neither.lines, "MAN")).toEqual(["INFO"]);
    expect(line(neither.lines, "MAN")).toContain("no M-104 draft is at");
    for (const t of MANIFEST_TAGS) expect(verdict(neither.lines, t), t).toEqual(["INFO"]);
  });
  it("defaults the draft to M-104's place under HOME", () => {
    const r = run(WORLD(), { env: { VD104_MANIFEST: "", VD104_FIXTURE: "__DIR__/no-fixture.json" }, files: { ".config/resumebooster/all-jobs-api4-2026-11-18/manifest-104/manifest.json": JSON.stringify(MANIFEST()) } });
    expect(line(r.lines, "MAN")).toContain(".config/resumebooster/all-jobs-api4-2026-11-18/manifest-104/manifest.json");
  });
});

describe("section 99zzzzzzzz-board-104: its lists are the contract's", () => {
  const constOf = (name: string) => JSON.parse(/^const NAME = (\[[^\n]*\]);$/m.exec(SECTION.replace(/^const (\w+) = /gm, (m, n) => (n === name ? "const NAME = " : m)))?.[1] ?? "null");
  it("judges the five bands, the undated vendors and HA1's additions and drops the contract fixture names", () => {
    expect(constOf("BANDS")).toEqual(CONTRACT.agedInFeed.bandKeys);
    expect(JSON.parse(/^const UNDATED = ("[^"]+");$/m.exec(SECTION)?.[1] ?? "null")).toBe(CONTRACT.agedInFeed.undatedBand);
    expect(constOf("UNDATED_VENDORS")).toEqual(CONTRACT.agedInFeed.undatedVendors);
    expect(constOf("HA1_ADD")).toEqual(CONTRACT.ha1.add.map((a) => [a.key, a.name, a.host]));
    expect(constOf("HA1_DROP")).toEqual(CONTRACT.ha1.drop);
    // The 2026-11-19 permission-free read's in-window (0-30 day) counts, one per named board, in the contract's order
    // (more-good-jobs-2026-11-18 permission-free-reads-2026-11-19/analysis.json, read 01:49-01:50Z).
    expect(constOf("HA1_READ_1119")).toEqual([["teamtailor:radfieldhomecare", 31], ["teamtailor:varomtanke-1636017729", 10], ["teamtailor:lyzr", 5]]);
    expect((constOf("HA1_READ_1119") as Array<[string, number]>).map(([k]) => k)).toEqual(CONTRACT.ha1.add.map((a) => a.key));
    expect(CONTRACT.agedInFeed.bandKeys).toHaveLength(5);
    for (const v of Object.values(CONTRACT.agedInFeed.example.byVendor)) expect(Object.keys(v).sort()).toEqual([...CONTRACT.agedInFeed.bandKeys].sort());
  });
});

describe("section 99zzzzzzzz-board-104: HA1, AS3 and R1 judge only what they evaluated", () => {
  it("HA1 passes an add that serves nothing when this run's re-read lists nothing in the window", () => {
    const r = run(WORLD({ counts: { ...COUNTS(), "greenhouse:veramed": 0 }, rows: { ...ROWS(), "greenhouse:veramed@20": [] }, feeds: { ...FEEDS(), [feedUrl("greenhouse:veramed")]: { code: 200, body: ghFeed(0) } } }));
    expect(verdict(r.lines, "HA1")).toEqual(["PASS"]);
    expect(line(r.lines, "HA1")).toContain("greenhouse:veramed");
    expect(fails(r.lines)).toEqual([]);
  });
  it("HA1 is INFO, never FAIL, for an add that serves nothing and could not be re-read", () => {
    // Teamtailor has no feed reader here; Hippocratic AI's host is closed by a discovery stop today.
    const tt = run(WORLD({ counts: { ...COUNTS(), "teamtailor:opplane": 0 } }));
    expect(verdict(tt.lines, "HA1")).toEqual(["INFO"]);
    expect(line(tt.lines, "HA1")).toContain("teamtailor:opplane");
    const shut = run(WORLD({ counts: { ...COUNTS(), "ashby:Hippocratic AI": 0 } }), { files: { "discovery/stops.jsonl": stopRow("ashbyhq.com", "api.ashbyhq.com", 10 * MIN) + "\n" } });
    expect(verdict(shut.lines, "HA1")).toEqual(["INFO"]);
    expect(line(shut.lines, "HA1")).toContain("ashby:Hippocratic AI");
    expect(fails(shut.lines)).toEqual([]);
  });
  it("AS3 is INFO without the key, asks no keyed answer, and PASSes only once both answers are read", () => {
    const bare = run(WORLD());
    expect(verdict(bare.lines, "AS3")).toEqual(["INFO"]);
    expect(line(bare.lines, "AS3")).toContain("RB_API_KEY_FRESH");
    expect(bare.calls.some((c) => c.keyed || /\/application$/.test(String(c.url)) || /tools\/call/.test(String(c.data)))).toBe(false);
    const k = run(WORLD(), { env: { RB_API_KEY_FRESH: FRESH } });
    expect(verdict(k.lines, "AS3")).toEqual(["PASS"]);
  });
  it("R1 is INFO, not PASS, when no record covers a new host and none was read; a record that allows it passes", () => {
    const off = { env: { VD104_FEEDS: "0" } };
    const r = run(WORLD(), off);
    expect(verdict(r.lines, "R1")).toEqual(["INFO"]);
    expect(line(r.lines, "R1")).toContain("careers.opplane.com");
    const rec = run(WORLD(), { ...off, manifest: MANIFEST(ENTRIES().map((e) => (e.key === "teamtailor:opplane" ? { ...e, robots: { host: "careers.opplane.com", status: 200, allowed: true } } : e))) });
    expect(verdict(rec.lines, "R1")).toEqual(["PASS"]);
  });
});

describe("section 99zzzzzzzz-board-104: the feed re-reads go through discovery's machine, locks and stops", () => {
  const ashby = (r: Run) => callsTo(r, "api.ashbyhq.com");
  it("stops a family at its first 429, writes the stop to discovery's stops.jsonl, and sends it nothing the rest of the day", () => {
    const feeds = { ...FEEDS(), [feedUrl("ashby:cohere")]: { code: 429, body: "slow down" } };
    const r = run(WORLD({ feeds }));
    expect(fails(r.lines)).toEqual([]);
    expect(ashby(r).map((c) => c.url)).toEqual(["https://api.ashbyhq.com/robots.txt", feedUrl("ashby:openai"), feedUrl("ashby:cohere")]);
    expect(stopsOf(r).map((s) => [s.key, s.host, s.reason])).toEqual([["ashbyhq.com", "api.ashbyhq.com", "429"]]);
    expect(verdict(r.lines, "RP4")).toEqual(["INFO"]);
    expect(line(r.lines, "UNDER1")).toContain("2 unmeasured");
    const again = run(WORLD({ feeds }), { files: { "discovery/stops.jsonl": readFileSync(join(r.disc, "stops.jsonl"), "utf8") } });
    expect(ashby(again)).toEqual([]);
    expect(vendorCalls(again.calls).length).toBeGreaterThan(0);
    expect(fails(again.lines)).toEqual([]);
  });
  it("two stops within 7 days of each other close the family until an owner clear row, however old they are", () => {
    for (const [a, b] of [[3 * DAY, 5 * DAY], [6 * DAY, 8 * DAY]]) {
      const r = run(WORLD(), { files: { "discovery/stops.jsonl": stopRow("ashbyhq.com", "api.ashbyhq.com", b) + "\n" + stopRow("ashbyhq.com", "api.ashbyhq.com", a) + "\n" } });
      expect(ashby(r)).toEqual([]);
      expect(line(r.lines, "clock")).toContain("until the owner clears it");
    }
    const cleared = run(WORLD(), { files: { "discovery/stops.jsonl": [stopRow("ashbyhq.com", "api.ashbyhq.com", 8 * DAY), stopRow("ashbyhq.com", "api.ashbyhq.com", 6 * DAY), JSON.stringify({ at: iso(DAY), clear: "ashbyhq.com", by: "owner", note: "test" })].join("\n") + "\n" } });
    expect(ashby(cleared).length).toBeGreaterThan(0);
  });
  it("honours a stop discovery recorded today on another host of the same vendor family", () => {
    const r = run(WORLD(), { files: { "discovery/stops.jsonl": stopRow("greenhouse.io", "boards.greenhouse.io", 10 * MIN) + "\n" } });
    expect(callsTo(r, "boards-api.greenhouse.io")).toEqual([]);
    expect(ashby(r).length).toBeGreaterThan(0);
  });
  it("stops at a challenge on robots.txt and reads no feed on that host", () => {
    const robots = { ...ROBOTS(), "api.ashbyhq.com": { code: 403, hdr: { "cf-mitigated": "challenge" }, body: "<html>Just a moment...</html>" } };
    const r = run(WORLD({ robots }));
    expect(ashby(r).map((c) => c.url)).toEqual(["https://api.ashbyhq.com/robots.txt"]);
    expect(stopsOf(r)[0]).toMatchObject({ key: "ashbyhq.com", host: "api.ashbyhq.com" });
    expect(fails(r.lines)).toEqual([]);
  });
  it("stops at a Cloudflare 1015 page on a feed", () => {
    const feeds = { ...FEEDS(), [feedUrl("ashby:openai")]: { code: 403, body: "<html>error code: 1015</html>" } };
    const r = run(WORLD({ feeds }));
    expect(ashby(r).map((c) => c.url)).toEqual(["https://api.ashbyhq.com/robots.txt", feedUrl("ashby:openai")]);
    expect(stopsOf(r)).toHaveLength(1);
  });
  it("does not read a host whose robots.txt answers 5xx or 403, without calling it a disallow or a stop", () => {
    for (const code of [503, 403]) {
      const robots = { ...ROBOTS(), "boards-api.greenhouse.io": { code, body: "busy" } };
      const r = run(WORLD({ robots }));
      expect(callsTo(r, "boards-api.greenhouse.io").map((c) => c.url)).toEqual(["https://boards-api.greenhouse.io/robots.txt"]);
      expect(fails(r.lines)).toEqual([]);
      expect(stopsOf(r)).toEqual([]);
    }
  });
  it("paces a host at its stated Crawl-delay when that is over 1.1 s", () => {
    const robots = { ...ROBOTS(), "boards-api.greenhouse.io": { code: 200, body: "User-agent: *\nCrawl-delay: 5\nDisallow: /embed/\n" } };
    const r = run(WORLD({ robots }));
    const seq = r.calls.filter((c) => c.sleep !== undefined || (c.url && vendorCalls([c]).length));
    const gh = seq.map((c, i) => [c, seq[i - 1]] as const).filter(([c]) => c.url && hostOf(c.url) === "boards-api.greenhouse.io" && !/robots\.txt$/.test(c.url));
    expect(gh).toHaveLength(6);
    for (const [, before] of gh) expect(Number(before?.sleep)).toBeGreaterThanOrEqual(5);
  });
  it("stays off a host while discovery holds its host or family lock, or a lock written on another machine, and leaves those locks alone", () => {
    const both = { "discovery/locks/host.api.ashbyhq.com.lock": holder({ lock: "host.api.ashbyhq.com" }), "discovery/locks/family.ashbyhq.com.lock": holder({ lock: "family.ashbyhq.com" }) };
    const r = run(WORLD(), { files: both });
    expect(ashby(r)).toEqual([]);
    expect(lockFiles(r)).toEqual(["family.ashbyhq.com.lock", "host.api.ashbyhq.com.lock"]);
    expect(readFileSync(join(r.disc, "locks", "family.ashbyhq.com.lock"), "utf8")).toBe(both["discovery/locks/family.ashbyhq.com.lock"]);
    const fam = run(WORLD(), { files: { "discovery/locks/family.greenhouse.io.lock": holder({ lock: "family.greenhouse.io" }) } });
    expect(callsTo(fam, "boards-api.greenhouse.io")).toEqual([]);
    expect(ashby(fam).length).toBeGreaterThan(0);
    expect(lockFiles(fam)).toEqual(["family.greenhouse.io.lock"]);
    const away = run(WORLD(), { files: { "discovery/locks/host.api.ashbyhq.com.lock": holder({ pid: 1, machineId: OTHER_MACHINE }) } });
    expect(ashby(away)).toEqual([]);
    expect(lockFiles(away)).toEqual(["host.api.ashbyhq.com.lock"]);
  });
  it("clears a dead holder's lock as discovery does, logs it, and reads the host", () => {
    const dead = spawnSync(process.execPath, ["-e", ""]).pid;
    const r = run(WORLD(), { files: { "discovery/locks/host.api.ashbyhq.com.lock": holder({ pid: dead }) } });
    expect(ashby(r).length).toBeGreaterThan(0);
    expect(lockFiles(r)).toEqual([]);
    const log = readFileSync(join(r.disc, "locks", "cleared.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ lock: "host.api.ashbyhq.com" });
  });
  it("reads only where discovery's JSON HOME_MACHINE marker names this machine: never on another machine's marker, a plain-text one, or none", () => {
    expect(vendorCalls(run(WORLD()).calls).length).toBeGreaterThan(0);
    for (const mk of [marker(OTHER_MACHINE), `${hostname()}\n`, null]) {
      const r = run(WORLD(), { marker: mk });
      expect(vendorCalls(r.calls), String(mk)).toEqual([]);
      expect(fails(r.lines)).toEqual([]);
      expect(line(r.lines, "clock")).toContain("HOME_MACHINE");
    }
  });
  it("reads no feed before 24 h or with VD104_FEEDS=0", () => {
    const early = run(WORLD({ status: STATUS({ sliceStats: { build: BUILD, buildSince: iso(10 * H), at: iso(MIN) } }) }), { state: null });
    expect(vendorCalls(early.calls)).toEqual([]);
    expect(fails(early.lines)).toEqual([]);
    expect(vendorCalls(run(WORLD(), { env: { VD104_FEEDS: "0" } }).calls)).toEqual([]);
  });
  it("never sends a request to a Workable host, though five Workable boards are judged", () => {
    const r = run(WORLD());
    expect(r.calls.some((c) => c.url && /workable\.com/i.test(c.url))).toBe(false);
    expect(r.calls.some((c) => c.url && /commoncrawl/i.test(c.url))).toBe(false);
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
    // The connector gets one unmetered tools/list and, keyed, one apply_myself call; nothing else.
    const mcp = r.calls.filter((c) => c.url && /\/functions\/v1\/agent-mcp$/.test(c.url)).map((c) => { const b = JSON.parse(c.data as string); return [c.method, b.method, b.params?.name ?? null, c.keyed]; });
    expect(mcp).toEqual([["POST", "tools/list", null, false], ["POST", "tools/call", "apply_myself", true]]);
    // Everything else is a GET or a preflight: the /v1 index, one keyed application read, vendor feeds and robots.
    for (const c of r.calls.filter((x) => x.url && !/\/functions\/v1\/(job-board|agent-mcp)$/.test(x.url))) expect(["GET", "OPTIONS"], c.url).toContain(c.method);
    expect(r.calls.filter((c) => c.url && /\/application$/.test(c.url))).toHaveLength(1);
    expect(r.out).not.toContain(KEY);
    expect(r.out).not.toContain(FRESH);
    expect(readdirSync(r.dir).some((f) => f.startsWith("vd_104_st_"))).toBe(true);
    expect(readdirSync(r.dir).some((f) => /^vd_104_v[hb]_/.test(f))).toBe(false);
    expect(lockFiles(r)).toEqual([]);
  });
});
