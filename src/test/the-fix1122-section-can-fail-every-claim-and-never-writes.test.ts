// @vitest-environment node
//
// Node, not jsdom: this file runs the verifier section in bash, with a fake
// curl on PATH, through child_process.
/**
 * THE FIX1122 SECTION CAN FAIL EVERY CLAIM AND NEVER WRITES
 * (scripts/verify-deploy.d/99zzzzzzzzzzzz-fix1122-connector-r2.sh; lane
 * fix/1122-connector-r2, round 2 of the owner's "people are getting errors
 * when using the mcp and API - lets fix it").
 *
 * Run against a fake curl that answers from routes (matched on the method,
 * the URL, any body, which key the call carried in Authorization and in
 * x-api-key, and its MCP-Protocol-Version) and logs every call:
 *   - with the builds live on 2026-11-28 (agent-mcp.2026-11-21.2 and
 *     public-api.2026-11-21.2), or one of this lane's two, every line is
 *     INFO and only the two build preflights are sent;
 *   - with this lane's stamps but the answers main gives, no line but R2-0
 *     and the size guard R2-3 passes, R2-9 is INFO (main's counter falls by
 *     one and main names no key id), and every other claim fails;
 *   - after a good deploy every claim passes, and with the answers the
 *     shipped handlers give (booted here) every claim the section can judge
 *     from them passes but R2-9, INFO while CTR-1's answer half is held;
 *   - each broken claim fails, and only it;
 *   - what cannot be judged is INFO, never a pass;
 *   - job data is read only through the connector: no board, no site page,
 *     no employer page; every call is OPTIONS, GET, or a JSON-RPC tools/list
 *     or read tool with x-rb-budget: probe; at most eight connector requests
 *     after R2-0; three counted calls under VERIFY_KEYLESS_CALLS=1 and none
 *     without; nothing to the connector after a 429; no key printed.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { NO_STREAM_ON_GET, SSE_TRANSPORT_SENTENCE } from "../../supabase/functions/agent-mcp/protocol.ts";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";
import { ALLOWED, RecordingDb, callApi, loadPublicApi, useDb } from "./helpers/public-api-harness";
import type { EdgeHandler } from "./helpers/edge-harness";
import { outOfPlace, rungOf } from "./helpers/section-order";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const ROOT = resolve(__dirname, "../..");
const NAME = "99zzzzzzzzzzzz-fix1122-connector-r2.sh";
const SCRIPT = readFileSync(resolve(ROOT, "scripts/verify-deploy.sh"), "utf8");
const SECTION = readFileSync(resolve(ROOT, "scripts/verify-deploy.d", NAME), "utf8");
const def = (re: RegExp, what: string) => { const m = re.exec(SCRIPT); if (!m) throw new Error(`no ${what} in the verifier`); return m[0]; };
const BUILD_GE = def(/^build_ge\(\) \{[\s\S]*?^\}$/m, "build_ge");
const J_FN = def(/^J\(\) \{.*\}$/m, "J");
const MC_FN = def(/^MC\(\) \{.*\}$/m, "MC");
const KEY = "pk_test_SECRET_marker_fix1122";
const REV = "rb_live_REVOKED_marker_fix1122";
const REV2 = "rb_live_REVOKED_TWO_marker_fix1122";
const FRESH = "rb_live_FRESH_marker_fix1122";

type Route = { match: string; status?: number; headers?: Record<string, string>; body?: string };

/** The fake curl: answers from VD_ROUTES, logs every call to VD_CALLS, says which key each header carried. */
const FAKE_CURL = String.raw`#!/usr/bin/env node
const fs=require("fs");const a=process.argv.slice(2);
let method="GET",url="",D=null,o=null,w=null,data=null,head=false;const H=[];
for(let i=0;i<a.length;i++){const x=a[i];
  if(x==="-X")method=a[++i];else if(x==="-D")D=a[++i];else if(x==="-o")o=a[++i];else if(x==="-w")w=a[++i];
  else if(x==="-d"||x==="--data"||x==="--data-binary")data=a[++i];else if(x==="-H")H.push(a[++i]);
  else if(x==="-I"||x==="--head")head=true;
  else if(["-m","-A","--max-time"].includes(x))i++;
  else if(/^https?:/.test(x))url=x;}
if(head)method="HEAD";
if(data!==null&&method==="GET")method="POST";
const hv=(n)=>{const h=H.find((y)=>y.toLowerCase().startsWith(n+":"));return h===undefined?null:h.slice(h.indexOf(":")+1).trim();};
const E=process.env;
const who=(v)=>v===null?"NONE":v===E.VD_K?"ANON":v===E.VD_REV?"REV":v===E.VD_REV2?"REV2":v===E.VD_FRESH?"FRESH":"OTHER";
const auth=hv("authorization");
const A=who(auth===null?null:auth.replace(/^bearer\s*/i,""));
const X=who(hv("x-api-key"));
const PV=hv("mcp-protocol-version")||"NONE";
const budget=hv("x-rb-budget");
fs.appendFileSync(E.VD_CALLS,method+" "+url+" AUTH:"+A+" XKEY:"+X+" PV:"+PV+(budget?" BUDGET:"+budget:"")+(data!==null?" DATA:"+data:"")+"\n");
const routes=JSON.parse(fs.readFileSync(E.VD_ROUTES,"utf8"));
const key=method+" "+url+(data!==null?" "+data:"")+" AUTH:"+A+" XKEY:"+X+" PV:"+PV;
const r=routes.find((x)=>new RegExp(x.match).test(key))||{status:404,body:""};
const st=r.status===undefined?200:r.status;
const hdr="HTTP/2 "+st+"\r\n"+Object.entries(r.headers||{}).map(([k,v])=>k+": "+v+"\r\n").join("")+"\r\n";
let out="";if(D==="-")out+=hdr;else if(D)fs.writeFileSync(D,hdr);
const body=method==="HEAD"?"":(r.body===undefined?"":r.body);
if(o&&o!=="/dev/null")fs.writeFileSync(o,body);else if(!o)out+=body;
if(w)out+=w.replace("%{http_code}",String(st));
process.stdout.write(out);
`;

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

type RunOpts = { fresh?: boolean; keyless?: boolean; rb?: string; revokedKey?: string };
function run(routes: Route[], opts: RunOpts = {}) {
  const dir = mkdtempSync(join(tmpdir(), "vdr2-"));
  dirs.push(dir);
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin", "curl"), FAKE_CURL);
  chmodSync(join(dir, "bin", "curl"), 0o755);
  writeFileSync(join(dir, "routes.json"), JSON.stringify(routes));
  writeFileSync(join(dir, "calls.log"), "");
  const rb = opts.rb === undefined ? REV : opts.rb;
  const prelude = `set -u\nK=${KEY}; B=https://p.supabase.co; SITE=https://site.test; UA=ua; RB=${rb}\n${BUILD_GE}\n${J_FN}\n${MC_FN}\n`;
  writeFileSync(join(dir, "run.sh"), prelude + SECTION.split("/tmp/").join(`${dir}/`));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${join(dir, "bin")}:${dirname(process.execPath)}:${process.env.PATH ?? ""}`,
    VD_ROUTES: join(dir, "routes.json"), VD_CALLS: join(dir, "calls.log"),
    VD_K: KEY, VD_REV: REV, VD_REV2: REV2, VD_FRESH: FRESH,
    VERIFY_CALL_GAP: "0",
  };
  delete env.RB_API_KEY_FRESH;
  delete env.RB_REVOKED_KEY;
  delete env.VERIFY_KEYLESS_CALLS;
  if (opts.fresh) env.RB_API_KEY_FRESH = FRESH;
  if (opts.keyless) env.VERIFY_KEYLESS_CALLS = "1";
  if (opts.revokedKey !== undefined) env.RB_REVOKED_KEY = opts.revokedKey;
  let out = "";
  try { out = execFileSync("bash", [join(dir, "run.sh")], { cwd: ROOT, env, encoding: "utf8", timeout: 55_000, stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { out = `${String((e as { stdout?: string }).stdout ?? "")}\n${String((e as { stderr?: string }).stderr ?? "")}`; }
  const calls = readFileSync(join(dir, "calls.log"), "utf8").split("\n").filter(Boolean);
  return { lines: out.split("\n").filter((l) => /^(PASS|FAIL|INFO)/.test(l)), all: out.split("\n").filter(Boolean), calls, out };
}

// ── the world ────────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const P = "https://p.supabase.co";
const PA = `${P}/functions/v1/public-api`;
const MCP = `${P}/functions/v1/agent-mcp`;
const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

type Ans = { status?: number; body: unknown; headers?: Record<string, string> };
const ok = (body: unknown, headers?: Record<string, string>): Ans => ({ status: 200, body, headers });
const at = (status: number, body: unknown, headers?: Record<string, string>): Ans => ({ status, body, headers });
/** A tool's answer as the server sends it: any lead line, the JSON text block, and the structured half. */
const toolAns = (sc: Record<string, unknown>, headers?: Record<string, string>, lead?: string): Ans =>
  ok({ jsonrpc: "2.0", id: 1, result: { content: [...(lead ? [{ type: "text", text: lead }] : []), { type: "text", text: JSON.stringify(sc) }], structuredContent: sc } }, headers);
const toolErr = (error: string, headers?: Record<string, string>): Ans =>
  ok({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: JSON.stringify({ error, fix: "Send it again as the message says." }) }], isError: true } }, headers);

const SENTENCE = "Cards carry no description: get_job returns one whole, and get_jobs returns up to 10.";
const OPEN = "Cards linking to *.icims.com: those sites ask automated readers to stay out, so give the person applyUrl to open it themselves.";
const FF_SCHEMA = { type: "object", properties: { p50Minutes: { type: "number" }, p95Minutes: { type: "number" }, asOf: { type: "string" }, basis: { type: "string" } } };
const KEY_ID = "a1b2c3";

/** A listing: search_jobs with or without the sentence and feedFreshness, and padding to a size. */
function listing(o: { sentence: boolean; ff: unknown; bytes?: number }): Ans {
  const tools = [
    { name: "search_jobs", description: `Search live postings by words and filters.${o.sentence ? ` ${SENTENCE}` : ""}`, inputSchema: { type: "object" }, outputSchema: { type: "object", properties: { jobs: { type: "array" }, ...(o.ff === undefined ? {} : { feedFreshness: o.ff }) } } },
    { name: "get_job", description: "One posting, whole.", inputSchema: { type: "object" } },
    { name: "key_status", description: "What a key can do.", inputSchema: { type: "object" } },
  ];
  const body = { jsonrpc: "2.0", id: 201, result: { tools } };
  const size = JSON.stringify(body).length;
  if (o.bytes && o.bytes > size) tools[1].description += "x".repeat(o.bytes - size);
  return ok(body);
}

const wkRow = (i: number, link: "account" | "short" = "account") => {
  const code = `AB${100 + i}C`;
  return { id: `workable:fuse-energy:${code}`, title: "Operations Manager", company: "Fuse Energy", applyUrl: link === "account" ? `https://apply.workable.com/fuse-energy/j/${code}` : `https://apply.workable.com/j/${code}` };
};
const icRow = (i: number) => ({ id: `icims:acme:${4000 + i}`, title: "Store Manager", company: "Acme", applyUrl: `https://careers-acme.icims.com/jobs/${4000 + i}/store-manager/job` });
const CUSTOM = { id: "icims:beta:77", title: "Store Manager", company: "Beta", applyUrl: "https://jobs.beta.example/jobs/77/store-manager/job" };
const ghRow = (i: number) => ({ id: `greenhouse:acme:${i}`, title: "Manager", company: "Acme", applyUrl: `https://boards.greenhouse.io/acme/jobs/${i}` });

const A_SC = (): Record<string, unknown> => ({
  jobs: Array.from({ length: 10 }, (_, i) => wkRow(i)), total: 412, hasMore: true, nextOffset: 10,
  limitAsked: -5, limitApplied: 10, limitNote: "limit -5 is not a page size: the default page of 10 was served.",
  unkeyed: { callsLeftToday: 97, ipCap: 100, keyId: KEY_ID, addressSource: "cf" },
  feedFreshness: { p50Minutes: 42, p95Minutes: 180, asOf: ago(5), basis: "b" },
});
const A_HEADERS = { "x-rb-board-region": "eu-west-1", "x-envoy-upstream-service-time": "612", "x-unkeyed-remaining": "97" };
const B_SC = (): Record<string, unknown> => ({
  jobs: [icRow(0), icRow(1), CUSTOM], total: 3, hasMore: false, openYourself: OPEN,
  limitAsked: -5, limitApplied: 10,
  unkeyed: { callsLeftToday: 96, ipCap: 100, keyId: KEY_ID, addressSource: "cf" },
});
const C_SC = (): Record<string, unknown> => ({ ...icRow(0), description: "Run the store.", openYourself: OPEN, argumentsRead: { ids: "id" }, unkeyed: { callsLeftToday: 95, keyId: KEY_ID, addressSource: "cf" } });

/** /v1/openapi.json, in the shapes the section reads. */
function openapi(o: { pattern: boolean; fourth: boolean; terms: boolean; disclosures: boolean }) {
  const items = o.pattern ? { type: "string", pattern: "^[A-Za-z]{2}$", minLength: 2 } : { type: "string", minLength: 1 };
  const country = { name: "country", in: "query", schema: { type: "array", items }, style: "form", explode: false };
  return {
    openapi: "3.1.0",
    info: { title: "Resume Booster data API", version: "2026-11-21.1", ...(o.terms ? { termsOfService: "https://resumebooster.work/terms" } : {}) },
    paths: {
      "/v1/jobs": { get: { parameters: [country], responses: { 403: { description: o.fourth ? "key_revoked: The key was revoked: a fourth key confirmed for the same mailbox retired it as the least recently used of three, it went unused for 30 days, or it was issued before keys needed a confirmed mailbox." : "key_revoked: The key was revoked: a newer key replaced it, or it went unused for 30 days." } } } },
      "/v1/companies": { get: { parameters: [{ ...country }] } },
    },
    components: { schemas: { FitResult: { type: "object", properties: { results: { type: "array" }, ...(o.disclosures ? { disclosures: { type: "object", properties: { countryRead: {}, ignoredFilters: {}, droppedTerms: {}, excludedSources: {} } } } : {}) } } } },
  };
}

type World = {
  apiBuild: string; mcpBuild: string;
  list: Ans; listKeyed: Ans; listen: Ans; sse: Ans; keyStatus: Ans;
  a: Ans; b: Ans; c: Ans;
  doc: Ans; rev: Ans; kr: Ans; sa: Ans;
};

const GOOD = (): World => ({
  apiBuild: "public-api.2026-11-22.1",
  mcpBuild: "agent-mcp.2026-11-22.1",
  list: listing({ sentence: true, ff: FF_SCHEMA, bytes: 22_028 }),
  listKeyed: listing({ sentence: true, ff: FF_SCHEMA, bytes: 24_920 }),
  listen: at(405, { jsonrpc: "2.0", id: null, error: { code: -32000, message: NO_STREAM_ON_GET } }, { allow: "POST, OPTIONS" }),
  sse: at(405, { jsonrpc: "2.0", id: null, error: { code: -32000, message: SSE_TRANSPORT_SENTENCE } }, { allow: "POST, OPTIONS" }),
  keyStatus: toolAns({ key: { tier: "none", paid: false }, keyless: { lookupsPerDay: 100 }, counted: "key_status with no key is never counted against the keyless allowance." }),
  a: toolAns(A_SC(), A_HEADERS),
  b: toolAns(B_SC(), { "x-rb-board-region": "eu-west-1" }),
  c: toolAns(C_SC()),
  doc: ok(openapi({ pattern: false, fourth: true, terms: true, disclosures: true })),
  rev: at(403, { error: { code: "key_revoked", message: "This key has been revoked. Get a new one at https://resumebooster.work/data-api (we email you a link). A key is revoked when a fourth key confirmed for the same mailbox retires it as the least recently used of three, when it goes unused for 30 days, or when it was issued before keys needed a confirmed mailbox (2026-10-04)." } }),
  kr: ok({ data: [{ id: "greenhouse:acme:9", country: "KR" }], disclosures: { countryRead: { read: { "Korea, Republic of": "KR" } } } }),
  sa: ok({ data: [], disclosures: { countryRead: { read: { KSA: "SA" } } } }),
});

/** This lane's stamps answering as main's code answers (the 2026-11-21 builds). */
const MAIN_UNDER_NEW_STAMPS = (): World => {
  const sse = at(405, { jsonrpc: "2.0", id: null, error: { code: -32000, message: SSE_TRANSPORT_SENTENCE } });
  return {
    ...GOOD(),
    list: listing({ sentence: false, ff: undefined, bytes: 21_908 }),
    listKeyed: listing({ sentence: false, ff: undefined, bytes: 24_966 }),
    listen: sse,
    sse,
    keyStatus: toolAns({ key: { tier: "none", paid: false }, keyless: { lookupsPerDay: 100 }, getAKey: "https://resumebooster.work/data-api" }),
    a: toolAns({ jobs: [wkRow(0, "short")], total: 412, hasMore: true, nextOffset: 1, unkeyed: { callsLeftToday: 97, ipCap: 100 } }, { "x-envoy-upstream-service-time": "1245" }),
    b: toolAns({ jobs: [icRow(0), icRow(1)], total: 2, hasMore: false, unkeyed: { callsLeftToday: 96, ipCap: 100 } }),
    c: toolErr("get_job needs id: one id from a search card."),
    doc: ok(openapi({ pattern: true, fourth: false, terms: false, disclosures: false })),
    rev: at(403, { error: { code: "key_revoked", message: "This key has been revoked. Get a new one at https://resumebooster.work/data-api (we email you a link)." } }),
    kr: at(400, { error: { code: "invalid_value", message: "country names 6 countries; one search takes up to 5." } }),
    sa: at(400, { error: { code: "invalid_value", message: `country "KSA" is not a country this API knows.` } }),
  };
};
/** Main's answers under the builds live on 2026-11-28. */
const LIVE = (): World => ({ ...MAIN_UNDER_NEW_STAMPS(), apiBuild: "public-api.2026-11-21.2", mcpBuild: "agent-mcp.2026-11-21.2" });

const route = (match: string, a: Ans): Route => ({ match, status: a.status ?? 200, headers: a.headers, body: typeof a.body === "string" ? a.body : JSON.stringify(a.body) });
const call = (name: string, args: string) => esc(`"method":"tools/call","params":{"name":"${name}","arguments":${args}`);
const A_ARGS = `{"query":"manager","vendor":"workable","limit":-5}`;
const B_ARGS = `{"query":"manager","vendor":"icims","country":"US","limit":-5}`;

function routes(w: World): Route[] {
  return [
    { match: `^OPTIONS ${esc(PA)}/v1 `, headers: { "x-fn-build": w.apiBuild } },
    { match: `^OPTIONS ${esc(MCP)} `, headers: { "x-fn-build": w.mcpBuild } },
    route(`^POST ${esc(MCP)} .*"method":"tools/list".* AUTH:NONE `, w.list),
    route(`^POST ${esc(MCP)} .*"method":"tools/list".* AUTH:FRESH `, w.listKeyed),
    route(`^GET ${esc(MCP)} AUTH:NONE XKEY:NONE PV:2025-06-18$`, w.listen),
    route(`^GET ${esc(MCP)} AUTH:NONE XKEY:NONE PV:NONE$`, w.sse),
    route(`^POST ${esc(MCP)} .*${call("key_status", "{}")}`, w.keyStatus),
    route(`^POST ${esc(MCP)} .*${call("search_jobs", A_ARGS)}`, w.a),
    route(`^POST ${esc(MCP)}\\?forceFunctionRegion=eu-west-1 .*${call("search_jobs", B_ARGS)}`, w.b),
    route(`^POST ${esc(MCP)} .*${call("get_job", `{"ids":[`)}`, w.c),
    route(`^GET ${esc(PA)}/v1/openapi\\.json AUTH:NONE XKEY:NONE `, w.doc),
    route(`^GET ${esc(PA)}/v1/stats AUTH:(REV|REV2) XKEY:NONE `, w.rev),
    route(`^GET ${esc(PA)}/v1/jobs\\?country=Korea%2C%20Republic%20of,IE,FR,DE,ES&limit=1 AUTH:NONE XKEY:FRESH `, w.kr),
    route(`^GET ${esc(PA)}/v1/jobs\\?country=KSA&limit=1 AUTH:NONE XKEY:FRESH `, w.sa),
  ];
}

type Verdict = "PASS" | "FAIL" | "INFO";
const verdicts = (lines: string[], v: Verdict) => lines.filter((l) => l.startsWith(`${v}  `));
const has = (lines: string[], v: Verdict, id: string) => lines.some((l) => l.startsWith(`${v}  ${id} `));
const count = (lines: string[], v: Verdict, id: string) => lines.filter((l) => l.startsWith(`${v}  ${id} `)).length;
/** The claim keys that printed a verdict (R2-3, R2-12a, ...). */
const keysOf = (lines: string[], v: Verdict) => [...new Set(verdicts(lines, v).map((l) => l.slice(v.length + 2).split(" ")[0]))].sort();
const ALL_KEYS = ["R2-0", "R2-1", "R2-2", "R2-3", "R2-4", "R2-5", "R2-6", "R2-7", "R2-8", "R2-9", "R2-10", "R2-11", "R2-12a", "R2-12b", "R2-13", "R2-14"].sort();

/** The read tools the agent rules name. */
const READ_TOOLS = ["search_jobs", "get_job", "get_jobs", "check_jobs_open", "board_stats", "key_status"];
const isMcp = (c: string) => / https:\/\/p\.supabase\.co\/functions\/v1\/agent-mcp(\?| )/.test(c);
/** Calls the keyless allowance pays for: every tools/call but key_status. */
function counted(calls: string[]): string[] {
  return calls.filter((c) => c.startsWith("POST ") && isMcp(c) && c.includes(`"method":"tools/call"`) && !c.includes(`"name":"key_status"`));
}
/** Every call that is not a read: anything but OPTIONS or GET, or a probe-budget JSON-RPC tools/list or read tool to the connector. */
function writes(calls: string[]): string[] {
  return calls.filter((c) => {
    if (/^(OPTIONS|GET) /.test(c)) return false;
    const m = /^POST https:\/\/p\.supabase\.co\/functions\/v1\/agent-mcp(\?forceFunctionRegion=eu-west-1)? AUTH:(NONE|FRESH) XKEY:NONE PV:2025-06-18 BUDGET:probe DATA:(\{.*\})$/.exec(c);
    if (!m) return true;
    let j: { method?: string; params?: { name?: string } };
    try { j = JSON.parse(m[3]); } catch { return true; }
    if (j.method === "tools/list") return false;
    if (j.method === "tools/call" && READ_TOOLS.includes(String(j.params?.name))) return false;
    return true;
  });
}
/** A call to anything the agent rules keep the section away from. */
const FORBIDDEN = [/\/functions\/v1\/job-board/, /resumebooster\.work\/jobs/, /apply\.workable\.com/, /icims\.com/, /site\.test/, /\/functions\/v1\/job-fit/];
const forbidden = (calls: string[]) => calls.filter((c) => FORBIDDEN.some((re) => re.test(c.split(" ")[1] ?? "")));
const keyed = (calls: string[], who: string) => calls.filter((c) => new RegExp(` AUTH:${who} | XKEY:${who} `).test(c));
const mcpAfterR0 = (calls: string[]) => calls.filter((c) => isMcp(c) && !c.startsWith("OPTIONS "));

// ── before the deploy ────────────────────────────────────────────────────────

describe("before the deploy: INFO only, and nothing but the two build preflights is sent", () => {
  for (const [label, w] of [
    ["the builds live on 2026-11-28", LIVE()],
    ["only this lane's agent-mcp", { ...LIVE(), mcpBuild: "agent-mcp.2026-11-22.1" }],
    ["only this lane's public-api", { ...LIVE(), apiBuild: "public-api.2026-11-22.1" }],
    ["no build header at all", { ...LIVE(), apiBuild: "", mcpBuild: "" }],
  ] as const) {
    it(`${label}: every line is INFO with every key and the keyless calls asked for`, () => {
      const r = run(routes(w), { fresh: true, keyless: true });
      expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
      expect(verdicts(r.lines, "PASS"), r.out).toEqual([]);
      expect(has(r.lines, "INFO", "R2-0"), r.out).toBe(true);
      expect(r.lines.some((l) => /^INFO  R2-1-R2-15 not run/.test(l)), r.out).toBe(true);
      expect(r.calls.map((c) => c.split(" ").slice(0, 2).join(" ")), r.calls.join("\n")).toEqual([`OPTIONS ${PA}/v1`, `OPTIONS ${MCP}`]);
    });
  }
});

// ── main's answers under the new stamps ──────────────────────────────────────

describe("this lane's stamps answering as main's code answers: every claim fails but two", () => {
  it("no line but R2-0 and the size guard R2-3 passes, R2-9 is INFO on main's counter, and every other claim fails", () => {
    const r = run(routes(MAIN_UNDER_NEW_STAMPS()), { fresh: true, keyless: true });
    expect(keysOf(r.lines, "PASS"), r.out).toEqual(["R2-0", "R2-3"]);
    expect(keysOf(r.lines, "FAIL"), r.out).toEqual(ALL_KEYS.filter((k) => k !== "R2-0" && k !== "R2-3" && k !== "R2-9"));
    // Main's counter falls by one too, and main names no key id: never a pass.
    expect(r.lines.some((l) => /^INFO  R2-9 callsLeftToday 97 then 96, falling by exactly one; neither answer names keyId or addressSource .*D37 still waits/.test(l)), r.out).toBe(true);
    expect(count(r.lines, "FAIL", "R2-7"), r.out).toBe(4);
    expect(count(r.lines, "FAIL", "R2-13"), r.out).toBe(2);
    // The listening GET is told to change transport, and neither 405 names what is allowed.
    expect(r.lines.find((l) => l.startsWith("FAIL  R2-4 "))).toMatch(/Allow .*the body tells it to change its transport/);
  });
});

// ── after a good deploy ──────────────────────────────────────────────────────

describe("after a good deploy every claim passes", () => {
  it("R2-0 to R2-14 pass with a fresh key, a confirmed revoked key and the keyless calls, and nothing fails", () => {
    const r = run(routes(GOOD()), { fresh: true, keyless: true });
    expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
    expect(keysOf(r.lines, "PASS"), r.out).toEqual(ALL_KEYS);
    expect(count(r.lines, "PASS", "R2-3"), r.out).toBe(2);
    expect(count(r.lines, "PASS", "R2-7"), r.out).toBe(4);
    expect(count(r.lines, "PASS", "R2-13"), r.out).toBe(2);
    expect(count(r.lines, "PASS", "R2-14"), r.out).toBe(2);
    expect(has(r.lines, "INFO", "R2-11"), r.out).toBe(true);
    expect(r.lines.find((l) => l.startsWith("INFO  R2-11 "))).toMatch(/is 612 ms .*1,245 ms/);
    expect(r.lines.find((l) => l.startsWith("INFO  R2-15 "))).toBe("INFO  R2-15 judged by unit tests only: a2, a3, a4, a5, a9, d6, d7 (the listing carries output schemas without their words), L1, L2's body, N1, N3, N5, N6, N7");
  });

  it("every line printed starts PASS, FAIL or INFO, after the header", () => {
    for (const opts of [{}, { fresh: true, keyless: true }] as RunOpts[]) {
      for (const w of [GOOD(), MAIN_UNDER_NEW_STAMPS(), LIVE()]) {
        const r = run(routes(w), opts);
        expect(r.all[0]).toBe("== 99zzzzzzzzzzzz. the connector and API round 2 of 2026-11-22: limits, region, counter source, Workable and iCIMS links, docs words, error words, 405 Allow ==");
        expect(r.all.slice(1).filter((l) => !/^(PASS|FAIL|INFO)  /.test(l)), r.out).toEqual([]);
      }
    }
  });

  it("the three counted calls are the three the spec names, C reading call B's first iCIMS card on *.icims.com", () => {
    const r = run(routes(GOOD()), { fresh: true, keyless: true });
    const c = counted(r.calls);
    expect(c, r.calls.join("\n")).toHaveLength(3);
    expect(c[0]).toMatch(new RegExp(`^POST ${esc(MCP)} .*${call("search_jobs", A_ARGS)}`));
    expect(c[1]).toMatch(new RegExp(`^POST ${esc(MCP)}\\?forceFunctionRegion=eu-west-1 .*${call("search_jobs", B_ARGS)}`));
    expect(c[2]).toContain(`"name":"get_job","arguments":{"ids":["${icRow(0).id}"]}`);
  });

  it("a later build on either function passes R2-0 too", () => {
    const r = run(routes({ ...GOOD(), apiBuild: "public-api.2026-11-24.2", mcpBuild: "agent-mcp.2026-12-02.1" }), { fresh: true });
    expect(has(r.lines, "PASS", "R2-0"), r.out).toBe(true);
    expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
  });
});

// ── each claim can fail, and only it ─────────────────────────────────────────

type Break = [string, string, (w: World) => void];
const BREAKS: Break[] = [
  ["R2-1", "search_jobs without the cards sentence", (w) => { w.list = listing({ sentence: false, ff: FF_SCHEMA, bytes: 22_028 }); }],
  ["R2-2", "search_jobs without feedFreshness", (w) => { w.list = listing({ sentence: true, ff: undefined, bytes: 22_028 }); }],
  ["R2-2", "feedFreshness declared a string", (w) => { w.list = listing({ sentence: true, ff: { type: "string" }, bytes: 22_028 }); }],
  ["R2-3", "a keyless listing of 25,001 bytes", (w) => { w.list = listing({ sentence: true, ff: FF_SCHEMA, bytes: 25_001 }); }],
  ["R2-3", "a keyed listing of 25,001 bytes", (w) => { w.listKeyed = listing({ sentence: true, ff: FF_SCHEMA, bytes: 25_001 }); }],
  ["R2-4", "a listening GET told to change its transport", (w) => { w.listen = at(405, { error: { message: SSE_TRANSPORT_SENTENCE } }, { allow: "POST, OPTIONS" }); }],
  ["R2-4", "a listening GET answered 405 without Allow", (w) => { w.listen = at(405, { error: { message: NO_STREAM_ON_GET } }); }],
  ["R2-4", "a listening GET answered 200", (w) => { w.listen = at(200, "event: ping\n\n", { allow: "POST, OPTIONS" }); }],
  ["R2-4", "an Allow naming only POST", (w) => { w.listen = at(405, { error: { message: NO_STREAM_ON_GET } }, { allow: "POST" }); }],
  ["R2-5", "an sse GET without Allow", (w) => { w.sse = at(405, { error: { message: SSE_TRANSPORT_SENTENCE } }); }],
  ["R2-5", "an sse GET no longer told the transport", (w) => { w.sse = at(405, { error: { message: NO_STREAM_ON_GET } }, { allow: "POST, OPTIONS" }); }],
  ["R2-6", "key_status without the counted words", (w) => { w.keyStatus = toolAns({ key: { tier: "none" }, counted: false }); }],
  ["R2-6", "key_status refused with no key", (w) => { w.keyStatus = toolErr("key_status needs a key."); }],
  ["R2-6", "a 401 with no sign-in challenge", (w) => { w.keyStatus = at(401, { error: "missing key" }); }],
  ["R2-7", "a country pattern", (w) => { w.doc = ok(openapi({ pattern: true, fourth: true, terms: true, disclosures: true })); }],
  ["R2-7", "key_revoked without a fourth key", (w) => { w.doc = ok(openapi({ pattern: false, fourth: false, terms: true, disclosures: true })); }],
  ["R2-7", "no termsOfService", (w) => { w.doc = ok(openapi({ pattern: false, fourth: true, terms: false, disclosures: true })); }],
  ["R2-7", "FitResult without disclosures", (w) => { w.doc = ok(openapi({ pattern: false, fourth: true, terms: true, disclosures: false })); }],
  ["R2-7", "a gateway's HTML for the document", (w) => { w.doc = at(502, "<html><body>Bad gateway</body></html>"); }],
  ["R2-8", "a revoked key's message without a fourth key", (w) => { w.rev = at(403, { error: { code: "key_revoked", message: "This key has been revoked. A newer key replaced it." } }); }],
  ["R2-8", "a fourth key without the prefix", (w) => { w.rev = at(403, { error: { code: "key_revoked", message: "Revoked: a fourth key confirmed for the same mailbox retired it." } }); }],
  ["R2-9", "two key ids", (w) => { w.b = toolAns({ ...B_SC(), unkeyed: { callsLeftToday: 96, keyId: "ffffff", addressSource: "cf" } }); }],
  ["R2-9", "a key id that is not six hex", (w) => { w.a = toolAns({ ...A_SC(), unkeyed: { callsLeftToday: 97, keyId: "a1b2c", addressSource: "cf" } }, A_HEADERS); w.b = toolAns({ ...B_SC(), unkeyed: { callsLeftToday: 96, keyId: "a1b2c", addressSource: "cf" } }); }],
  ["R2-9", "an address read from x-forwarded-for", (w) => { w.b = toolAns({ ...B_SC(), unkeyed: { callsLeftToday: 96, keyId: KEY_ID, addressSource: "xff" } }); }],
  ["R2-9", "a counter that did not move", (w) => { w.b = toolAns({ ...B_SC(), unkeyed: { callsLeftToday: 97, keyId: KEY_ID, addressSource: "cf" } }); }],
  ["R2-9", "a counter that fell by two", (w) => { w.b = toolAns({ ...B_SC(), unkeyed: { callsLeftToday: 95, keyId: KEY_ID, addressSource: "cf" } }); }],
  ["R2-9", "only call A naming a key id", (w) => { w.b = toolAns({ ...B_SC(), unkeyed: { callsLeftToday: 96, ipCap: 100 } }); }],
  ["R2-9", "a counter that did not move, with neither key field", (w) => { w.a = toolAns({ ...A_SC(), unkeyed: { callsLeftToday: 97, ipCap: 100 } }, A_HEADERS); w.b = toolAns({ ...B_SC(), unkeyed: { callsLeftToday: 97, ipCap: 100 } }); }],
  // Call C then reads call A's first card.
  ["R2-9", "a gateway's HTML for call B", (w) => { w.b = at(502, "<html>Bad gateway</html>"); w.c = toolAns({ ...wkRow(0), argumentsRead: { ids: "id" } }); }],
  ["R2-10", "limit -5 served as a page of 1", (w) => { w.a = toolAns({ ...A_SC(), jobs: [wkRow(0)], limitApplied: 1 }, A_HEADERS); }],
  ["R2-10", "no limitApplied", (w) => { const sc = A_SC(); delete sc.limitApplied; w.a = toolAns(sc, A_HEADERS); }],
  ["R2-11", "no board region", (w) => { w.a = toolAns(A_SC(), { "x-envoy-upstream-service-time": "1245" }); }],
  ["R2-11", "the board in us-east-1", (w) => { w.a = toolAns(A_SC(), { ...A_HEADERS, "x-rb-board-region": "us-east-1" }); }],
  ["R2-12a", "a Workable card on the short link", (w) => { w.a = toolAns({ ...A_SC(), jobs: [wkRow(0), wkRow(1, "short"), ...Array.from({ length: 8 }, (_, i) => wkRow(i + 2))] }, A_HEADERS); }],
  ["R2-12b", "a page of *.icims.com cards that does not say openYourself", (w) => { const sc = B_SC(); delete sc.openYourself; w.b = toolAns(sc); }],
  ["R2-12b", "an openYourself that does not name *.icims.com", (w) => { w.b = toolAns({ ...B_SC(), openYourself: "This employer's career site asks automated readers not to open its pages." }); }],
  // The lane as first built: the sentence on every iCIMS card took a page of ten past 8 KB.
  ["R2-12b", "the sentence on each *.icims.com card", (w) => { w.b = toolAns({ ...B_SC(), jobs: [{ ...icRow(0), openYourself: OPEN }, { ...icRow(1), openYourself: OPEN }, CUSTOM] }); }],
  ["R2-12b", "a custom-domain card with openYourself", (w) => { w.b = toolAns({ ...B_SC(), jobs: [icRow(0), { ...CUSTOM, openYourself: OPEN }] }); }],
  // Call C then reads call A's first card.
  ["R2-12b", "a page with no *.icims.com card that says openYourself", (w) => { w.b = toolAns({ ...B_SC(), jobs: [CUSTOM] }); w.c = toolAns({ ...wkRow(0), argumentsRead: { ids: "id" } }); }],
  ["R2-14", "ids not said back as read", (w) => { const sc = C_SC(); delete sc.argumentsRead; w.c = toolAns(sc); }],
  ["R2-14", "get_job refusing ids", (w) => { w.c = toolErr("get_job needs id."); }],
  ["R2-14", "another posting answered", (w) => { w.c = toolAns({ ...C_SC(), id: icRow(1).id }); }],
  ["R2-14", "the iCIMS detail without openYourself", (w) => { const sc = C_SC(); delete sc.openYourself; w.c = toolAns(sc); }],
  ["R2-14", "the iCIMS detail's openYourself not naming *.icims.com", (w) => { w.c = toolAns({ ...C_SC(), openYourself: true }); }],
  ["R2-13", "Korea's name refused", (w) => { w.kr = at(400, { error: { code: "invalid_value", message: "country names 6 countries; one search takes up to 5." } }); }],
  ["R2-13", "KSA read as something else", (w) => { w.sa = ok({ data: [], disclosures: { countryRead: { read: { KSA: "KZ" } } } }); }],
  ["R2-13", "KSA refused", (w) => { w.sa = at(400, { error: { code: "invalid_value" } }); }],
];

describe("each broken claim fails, and only it", () => {
  it.each(BREAKS)("%s fails on %s", (key, _what, brk) => {
    const w = GOOD();
    brk(w);
    const r = run(routes(w), { fresh: true, keyless: true });
    expect(keysOf(r.lines, "FAIL"), r.out).toEqual([key]);
    expect(r.calls.some((c) => c.includes("fit_resume"))).toBe(false);
  });

  it("every claim that passes after a good deploy has a break above that fails it", () => {
    expect([...new Set(BREAKS.map(([k]) => k))].sort()).toEqual(ALL_KEYS.filter((k) => k !== "R2-0"));
  });
});

// ── what cannot be judged is INFO ────────────────────────────────────────────

describe("what cannot be judged is INFO, never a pass", () => {
  it("answers naming neither keyId nor addressSource leave R2-9 INFO, with the counter still judged", () => {
    const w = GOOD();
    w.a = toolAns({ ...A_SC(), unkeyed: { callsLeftToday: 97, ipCap: 100 } }, A_HEADERS);
    w.b = toolAns({ ...B_SC(), unkeyed: { callsLeftToday: 96, ipCap: 100 } });
    const r = run(routes(w), { keyless: true });
    expect(r.lines.some((l) => /^INFO  R2-9 callsLeftToday 97 then 96, falling by exactly one; neither answer names keyId or addressSource \(that half of CTR-1 is held\), so D37 still waits$/.test(l)), r.out).toBe(true);
    expect(has(r.lines, "PASS", "R2-9")).toBe(false);
    expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
  });

  it("a page of one row or none leaves R2-10 INFO", () => {
    const w = GOOD();
    w.a = toolAns({ ...A_SC(), jobs: [wkRow(0)], total: 1, limitApplied: 10 }, A_HEADERS);
    const r = run(routes(w), { keyless: true });
    expect(has(r.lines, "INFO", "R2-10"), r.out).toBe(true);
    expect(has(r.lines, "PASS", "R2-10")).toBe(false);
    expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
  });

  it("call A with no Workable card, or only links of another form, leaves R2-12a INFO", () => {
    for (const jobs of [Array.from({ length: 10 }, (_, i) => ghRow(i)), [{ ...wkRow(0), applyUrl: "https://careers.fuse.example/j/AB100C" }, ghRow(1)]]) {
      const w = GOOD();
      w.a = toolAns({ ...A_SC(), jobs }, A_HEADERS);
      const r = run(routes(w), { keyless: true });
      expect(has(r.lines, "INFO", "R2-12a"), r.out).toBe(true);
      expect(has(r.lines, "PASS", "R2-12a")).toBe(false);
      expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
    }
  });

  it("call B with no iCIMS card on *.icims.com leaves R2-12b INFO, and C reads call A's first card", () => {
    const w = GOOD();
    w.b = toolAns({ ...B_SC(), jobs: [CUSTOM], openYourself: undefined });
    w.c = toolAns({ ...wkRow(0), argumentsRead: { ids: "id" } });
    const r = run(routes(w), { keyless: true });
    expect(has(r.lines, "INFO", "R2-12b"), r.out).toBe(true);
    expect(counted(r.calls)[2]).toContain(`"arguments":{"ids":["${wkRow(0).id}"]}`);
    expect(count(r.lines, "PASS", "R2-14"), r.out).toBe(1);
    expect(r.lines.some((l) => /^INFO  R2-14 the card read is not an iCIMS card/.test(l)), r.out).toBe(true);
    expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
  });

  it("neither page holding a card sends no call C, and R2-14 is INFO", () => {
    const w = GOOD();
    w.a = toolAns({ ...A_SC(), jobs: [], total: 0 }, A_HEADERS);
    w.b = toolAns({ ...B_SC(), jobs: [], total: 0, openYourself: undefined });
    const r = run(routes(w), { keyless: true });
    expect(counted(r.calls), r.calls.join("\n")).toHaveLength(2);
    expect(r.lines.some((l) => /^INFO  R2-14 not sent: neither page held a card/.test(l)), r.out).toBe(true);
    expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
  });

  it("key_status answering the sign-in challenge leaves R2-6 INFO", () => {
    const w = GOOD();
    w.keyStatus = at(401, { jsonrpc: "2.0", id: 206, error: { code: -32001, message: "Sign in" } }, { "www-authenticate": `Bearer resource_metadata="https://p.supabase.co/.well-known/oauth-protected-resource"` });
    const r = run(routes(w));
    expect(has(r.lines, "INFO", "R2-6"), r.out).toBe(true);
    expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
  });

  it("without a fresh key the keyed listing and R2-13 are INFO, and no call carries a fresh key", () => {
    const r = run(routes(GOOD()), { keyless: true });
    expect(r.lines.some((l) => /^INFO  R2-3 the keyed listing is not read/.test(l)), r.out).toBe(true);
    expect(r.lines.some((l) => /^INFO  R2-13 not run: RB_API_KEY_FRESH is not set/.test(l)), r.out).toBe(true);
    expect(keyed(r.calls, "FRESH")).toEqual([]);
    expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
  });

  it("without VERIFY_KEYLESS_CALLS=1 no counted call is made, R2-9 to R2-14 are one INFO, and the connector gets four uncounted reads", () => {
    const r = run(routes(GOOD()), { fresh: true });
    expect(counted(r.calls), r.calls.join("\n")).toEqual([]);
    expect(r.lines.some((l) => /^INFO  R2-9 to R2-12 and R2-14 are not run: VERIFY_KEYLESS_CALLS=1/.test(l)), r.out).toBe(true);
    expect(mcpAfterR0(r.calls).map((c) => c.split(" ")[0])).toEqual(["POST", "POST", "GET", "GET", "POST"]);
    expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
  });

  it("a 429 on call A stops every later connector call, and nothing after it is judged", () => {
    const w = GOOD();
    w.a = at(429, { jsonrpc: "2.0", id: 209, error: { code: -32000, message: "The keyless allowance for today is spent." } });
    const r = run(routes(w), { fresh: true, keyless: true });
    const i = r.calls.findIndex((c) => c.includes(`"vendor":"workable"`));
    expect(i).toBeGreaterThan(0);
    expect(r.calls.slice(i + 1).filter(isMcp), r.calls.join("\n")).toEqual([]);
    expect(r.lines.some((l) => /^INFO  R2-9 call A answered HTTP 429/.test(l)), r.out).toBe(true);
    expect(r.lines.some((l) => /^INFO  R2-9 call B not sent/.test(l)), r.out).toBe(true);
    expect(r.lines.some((l) => /^INFO  R2-14 not sent: the section stopped/.test(l)), r.out).toBe(true);
    expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
  });

  it("a 429 on the first listing sends the connector nothing more, and every connector line is INFO", () => {
    const w = GOOD();
    w.list = at(429, { error: "minute" });
    const r = run(routes(w), { fresh: true, keyless: true });
    expect(mcpAfterR0(r.calls), r.calls.join("\n")).toHaveLength(1);
    for (const k of ["R2-1", "R2-3", "R2-4", "R2-5", "R2-6", "R2-9"]) expect(has(r.lines, "INFO", k), `${k}\n${r.out}`).toBe(true);
    expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
    // The API's own reads are not the connector's allowance, and still run.
    expect(keysOf(r.lines, "PASS"), r.out).toEqual(["R2-0", "R2-13", "R2-7", "R2-8"]);
  });

  it("a 429 on call C leaves R2-14 INFO", () => {
    const w = GOOD();
    w.c = at(429, { error: "minute" });
    const r = run(routes(w), { keyless: true });
    expect(r.lines.some((l) => /^INFO  R2-14 call C answered HTTP 429/.test(l)), r.out).toBe(true);
    expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
  });
});

// ── keys ─────────────────────────────────────────────────────────────────────

describe("the revoked key is sent once, to /v1/stats, and judged only when the API calls it revoked", () => {
  it("confirmed revoked: one GET /v1/stats carries it, and nothing else", () => {
    const r = run(routes(GOOD()), { fresh: true, keyless: true });
    expect(keyed(r.calls, "REV").map((c) => c.split(" PV:")[0]), r.calls.join("\n")).toEqual([`GET ${PA}/v1/stats AUTH:REV XKEY:NONE`]);
  });

  for (const [label, check] of [["a key the API still accepts", ok({ data: { open: 1 } })], ["a key the API does not know", at(401, { error: { code: "invalid_key" } })], ["a check that failed", at(500, { error: { code: "query_failed" } })]] as const) {
    it(`${label}: R2-8 is INFO and nothing fails`, () => {
      const r = run(routes({ ...GOOD(), rev: check }), { fresh: true, keyless: true });
      expect(r.lines.some((l) => /^INFO  R2-8 no key confirmed revoked/.test(l)), r.out).toBe(true);
      expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
    });
  }

  it("RB_REVOKED_KEY is read before .env.local's RB_API_KEY, and with neither no /v1/stats call is made", () => {
    const r = run(routes(GOOD()), { keyless: true, revokedKey: REV2 });
    expect(keyed(r.calls, "REV2")).toHaveLength(1);
    expect(keyed(r.calls, "REV")).toEqual([]);
    const none = run(routes(GOOD()), { keyless: true, rb: "" });
    expect(none.calls.filter((c) => c.includes("/v1/stats")), none.calls.join("\n")).toEqual([]);
    expect(none.lines.some((l) => /^INFO  R2-8 no key confirmed revoked/.test(l)), none.out).toBe(true);
  });

  it("the fresh key goes only in a header: Authorization to the connector's keyed listing, x-api-key to /v1", () => {
    const r = run(routes(GOOD()), { fresh: true, keyless: true });
    expect(keyed(r.calls, "FRESH").map((c) => c.split(" ").slice(0, 4).join(" "))).toEqual([
      `POST ${MCP} AUTH:FRESH XKEY:NONE`,
      `GET ${PA}/v1/jobs?country=Korea%2C%20Republic%20of,IE,FR,DE,ES&limit=1 AUTH:NONE XKEY:FRESH`,
      `GET ${PA}/v1/jobs?country=KSA&limit=1 AUTH:NONE XKEY:FRESH`,
    ]);
    expect(r.calls.some((c) => c.includes(FRESH))).toBe(false);
  });

  it("the source reads keys only as RB_API_KEY_FRESH and ${RB_REVOKED_KEY:-${RB:-}}, and never echoes one", () => {
    const [bash, node] = SECTION.split(/<<'NODE'\n/);
    const code = bash.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
    expect([...new Set(code.match(/\bRB_[A-Z_]+\b/g) ?? [])].sort()).toEqual(["RB_API_KEY_FRESH", "RB_REVOKED_KEY"]);
    expect(code.match(/\$\{?RB\b/g)).toHaveLength(1);
    expect(code).toContain(`VDR2_REV="\${RB_REVOKED_KEY:-\${RB:-}}"`);
    expect(code.split("\n").filter((l) => /\becho\b/.test(l) && /\$\{?(VDR2_REV|VDR2_FRESH|RB|K)\b/.test(l))).toEqual([]);
    expect(node).not.toMatch(/process\.env\.(RB|K\b)|E\.(RB|K)\b|VDR2_REV\b|VDR2_FRESH\b/);
  });

  it("the section never assigns, reads into or loops over K, RB, B, SITE or UA, and names its files /tmp/vd_r2_*", () => {
    const [bash] = SECTION.split(/<<'NODE'\n/);
    const code = bash.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
    expect(code).not.toMatch(/(^|[\s;])(K|RB|B|SITE|UA)=/m);
    expect(code).not.toMatch(/\bread\b[^\n]*\b(K|RB|B|SITE|UA)\b/);
    expect(code).not.toMatch(/\bfor\s+(K|RB|B|SITE|UA)\b/);
    expect([...new Set(code.match(/\/tmp\/[A-Za-z0-9_]+/g) ?? [])].every((f) => f.startsWith("/tmp/vd_r2_"))).toBe(true);
    expect([...new Set(code.match(/\bVD[A-Z0-9]*_[A-Z0-9_]+/g) ?? [])].every((v) => v.startsWith("VDR2_"))).toBe(true);
  });
});

// ── never writes ─────────────────────────────────────────────────────────────

describe("the section never writes, reads job data only through the connector, and never prints a key", () => {
  it("every call is OPTIONS, GET, or a probe-budget tools/list or read tool, in every world", () => {
    for (const w of [LIVE(), MAIN_UNDER_NEW_STAMPS(), GOOD()]) {
      for (const opts of [{}, { fresh: true }, { keyless: true }, { fresh: true, keyless: true }] as RunOpts[]) {
        const r = run(routes(w), opts);
        expect(writes(r.calls), r.calls.join("\n")).toEqual([]);
        expect(forbidden(r.calls), r.calls.join("\n")).toEqual([]);
        expect(r.calls.filter((c) => isMcp(c) && !c.startsWith("OPTIONS ") && !c.includes(" BUDGET:probe")), r.calls.join("\n")).toEqual([]);
        expect(mcpAfterR0(r.calls).length).toBeLessThanOrEqual(8);
        expect(counted(r.calls).length).toBeLessThanOrEqual(opts.keyless ? 3 : 0);
        for (const secret of [KEY, REV, REV2, FRESH]) expect(r.out).not.toContain(secret);
      }
    }
  });

  it("with every key and the keyless calls, the connector gets exactly eight requests after R2-0, three of them counted", () => {
    const r = run(routes(GOOD()), { fresh: true, keyless: true });
    expect(mcpAfterR0(r.calls), r.calls.join("\n")).toHaveLength(8);
    expect(counted(r.calls)).toHaveLength(3);
  });

  it("the source names no tool that runs a model or reads a form, no board call and no page as a target", () => {
    expect(SECTION).not.toMatch(/fit_resume|apply_myself|debug_search/);
    expect(SECTION).not.toMatch(/\bJ\s+-|\$\(J\b|functions\/v1\/job-board|functions\/v1\/job-fit/);
    expect(SECTION).not.toMatch(/\$SITE|\$\{SITE/);
    // Every curl target is the connector or the API.
    const targets = [...SECTION.matchAll(/curl [^\n]*?"(\$[A-Za-z_{}]+[^"]*)"/g)].map((m) => m[1]);
    expect(targets.length).toBeGreaterThanOrEqual(6);
    for (const t of targets) expect(t, t).toMatch(/^\$(VDR2_PA|VDR2_MCP)\b/);
  });

  it("TEETH: the call filters catch what the section never sends, and pass what it does", () => {
    expect(writes([`POST ${MCP} AUTH:NONE XKEY:NONE PV:2025-06-18 BUDGET:probe DATA:{"jsonrpc":"2.0","id":9,"method":"tools/list","params":{}}`])).toEqual([]);
    expect(writes([`POST ${MCP}?forceFunctionRegion=eu-west-1 AUTH:NONE XKEY:NONE PV:2025-06-18 BUDGET:probe DATA:{"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"search_jobs","arguments":{}}}`])).toEqual([]);
    expect(writes([`POST ${P}/rest/v1/rpc/api_key_issue AUTH:ANON XKEY:NONE PV:NONE DATA:{}`])).toHaveLength(1);
    expect(writes([`POST ${MCP} AUTH:NONE XKEY:NONE PV:2025-06-18 BUDGET:probe DATA:{"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"fit_resume","arguments":{}}}`])).toHaveLength(1);
    expect(writes([`POST ${MCP} AUTH:NONE XKEY:NONE PV:2025-06-18 BUDGET:probe DATA:{"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"apply_myself","arguments":{}}}`])).toHaveLength(1);
    expect(writes([`POST ${MCP} AUTH:NONE XKEY:NONE PV:2025-06-18 DATA:{"jsonrpc":"2.0","id":9,"method":"tools/list","params":{}}`])).toHaveLength(1);
    expect(forbidden([`GET https://careers-acme.icims.com/jobs/1/job AUTH:NONE XKEY:NONE PV:NONE`])).toHaveLength(1);
    expect(forbidden([`POST ${P}/functions/v1/job-board AUTH:ANON XKEY:NONE PV:NONE DATA:{}`])).toHaveLength(1);
    expect(counted([`POST ${MCP}?forceFunctionRegion=eu-west-1 AUTH:NONE XKEY:NONE PV:2025-06-18 BUDGET:probe DATA:{"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"get_job","arguments":{"id":"a:b:c"}}}`])).toHaveLength(1);
  });

  // A later round's section, a rung higher, reads after this one: "sorts
  // last" held only until it came (round 2's turned round 1's test red).
  it("the section sorts after every section on its rung or below, and before every section on a higher rung", () => {
    const names = readdirSync(resolve(ROOT, "scripts/verify-deploy.d")).filter((f) => f.endsWith(".sh"));
    expect(names.filter((n) => n !== NAME && rungOf(n) <= rungOf(NAME)).length).toBeGreaterThan(10);
    expect(outOfPlace(names, NAME)).toEqual([]);
  });

  it("TEETH: a section on its rung that sorts after it is out of place, and one a rung higher is not", () => {
    const names = readdirSync(resolve(ROOT, "scripts/verify-deploy.d")).filter((f) => f.endsWith(".sh"));
    expect(outOfPlace([...names, "99zzzzzzzzzzzz-zz-a-later-topic.sh"], NAME)).toHaveLength(3);
    expect(outOfPlace([...names, "99zzzzzzzzzzzzz-a-later-round.sh"], NAME)).toEqual([]);
    expect(outOfPlace(names.filter((n) => n !== NAME), NAME)).toHaveLength(1);
  });
});

// ── the shipped handlers' own answers ────────────────────────────────────────

/** A response as the fake curl serves it: its status, the headers the section reads, and its body text. */
async function served(res: Response): Promise<Ans> {
  const headers: Record<string, string> = {};
  for (const h of ["allow", "www-authenticate", "x-rb-board-region", "x-unkeyed-remaining"]) {
    const v = res.headers.get(h);
    if (v !== null) headers[h] = v;
  }
  return { status: res.status, headers, body: await res.text() };
}

describe("the shipped handlers' answers pass every claim the section judges from them", () => {
  const real: Partial<World> = {};
  beforeAll(async () => {
    // /v1 first: its globals are replaced when the connector boots.
    const { handler: api } = await loadPublicApi((f) =>
      f.url.endsWith("/functions/v1/job-board")
        ? new Response(JSON.stringify({ jobs: [], total: 0, hasMore: false }), { status: 200 })
        : new Response("{}", { status: 404 })) as { handler: EdgeHandler };
    const apiAt = async (path: string, auth: boolean) => {
      const r = await callApi(api, path, { auth });
      return { status: r.status, body: JSON.stringify(r.body) } as Ans;
    };
    useDb(new RecordingDb());
    real.doc = await apiAt("/v1/openapi.json", false);
    const revoked = new RecordingDb();
    revoked.rpcs.api_key_check = () => ({ data: { ...ALLOWED, is_allowed: false, deny_reason: "revoked" }, error: null });
    useDb(revoked);
    real.rev = await apiAt("/v1/stats", true);
    const allowed = new RecordingDb();
    allowed.rpcs.api_key_check = () => ({ data: { ...ALLOWED }, error: null });
    allowed.rpcs.v1_withheld_company_tokens = () => ({ data: [], error: null });
    useDb(allowed);
    real.kr = await apiAt(`/v1/jobs?country=${encodeURIComponent("Korea, Republic of")},IE,FR,DE,ES&limit=1`, true);
    real.sa = await apiAt("/v1/jobs?country=KSA&limit=1", true);

    const m: KeylessMcp = await bootKeylessMcp();
    const mcp = (globalThis as Record<string, unknown>).__edgeHandler as EdgeHandler;
    const WK = Array.from({ length: 12 }, (_, i) => ({ id: `workable:fuse-energy:AB${100 + i}C`, source: "workable", token: "fuse-energy", company: "Fuse Energy", title: "Operations Manager", applyUrl: `https://apply.workable.com/j/AB${100 + i}C` }));
    const IC = [
      { id: "icims:acme:4000", source: "icims", token: "acme", company: "Acme", title: "Store Manager", applyUrl: "https://careers-acme.icims.com/jobs/4000/store-manager/job" },
      { id: "icims:acme:4001", source: "icims", token: "acme", company: "Acme", title: "Store Manager", applyUrl: "https://careers-acme.icims.com/jobs/4001/store-manager/job" },
      { id: "icims:beta:77", source: "icims", token: "beta", company: "Beta", title: "Store Manager", applyUrl: "https://jobs.beta.example/jobs/77/store-manager/job" },
    ];
    const region = { "x-sb-edge-region": "eu-west-1" };
    m.board = (b) => {
      if (b.action === "detail") return new Response(JSON.stringify({ job: IC.find((j) => j.id === b.id) ?? IC[0], description: "Run the store." }), { status: 200, headers: region });
      const rows = JSON.stringify(b).includes("icims") ? IC : WK;
      const n = typeof b.limit === "number" && b.limit > 0 ? b.limit : 10;
      return new Response(JSON.stringify({ jobs: rows.slice(0, n), total: rows === WK ? 412 : IC.length, hasMore: rows === WK }), { status: 200, headers: region });
    };
    const post = async (body: unknown) => served(await mcp(new Request("https://harness.supabase.co/functions/v1/agent-mcp", {
      method: "POST",
      headers: { "content-type": "application/json", "mcp-protocol-version": "2025-06-18", "x-rb-budget": "probe", "cf-connecting-ip": "203.0.113.9" },
      body: JSON.stringify(body),
    })));
    const get = async (headers: Record<string, string>) => served(await mcp(new Request("https://harness.supabase.co/functions/v1/agent-mcp", {
      method: "GET", headers: { "x-rb-budget": "probe", "cf-connecting-ip": "203.0.113.9", ...headers },
    })));
    real.list = await post({ jsonrpc: "2.0", id: 201, method: "tools/list", params: {} });
    real.listen = await get({ accept: "text/event-stream", "mcp-protocol-version": "2025-06-18" });
    real.sse = await get({ accept: "text/event-stream" });
    real.keyStatus = await post({ jsonrpc: "2.0", id: 206, method: "tools/call", params: { name: "key_status", arguments: {} } });
    m.meter = { ...m.meter, bucket_used: 3, bucket_cap: 100 };
    real.a = await post({ jsonrpc: "2.0", id: 209, method: "tools/call", params: { name: "search_jobs", arguments: JSON.parse(A_ARGS) } });
    m.meter = { ...m.meter, bucket_used: 4, bucket_cap: 100 };
    real.b = await post({ jsonrpc: "2.0", id: 210, method: "tools/call", params: { name: "search_jobs", arguments: JSON.parse(B_ARGS) } });
    m.meter = { ...m.meter, bucket_used: 5, bucket_cap: 100 };
    real.c = await post({ jsonrpc: "2.0", id: 214, method: "tools/call", params: { name: "get_job", arguments: { ids: ["icims:acme:4000"] } } });
  }, 180_000);

  it("the listing, the two GETs, key_status, the document, the revoked key and the country reads pass", () => {
    const w: World = { ...GOOD(), ...real } as World;
    const r = run(routes(w), { fresh: true, keyless: true });
    expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
    for (const k of ["R2-1", "R2-2", "R2-4", "R2-5", "R2-6", "R2-8"]) expect(has(r.lines, "PASS", k), `${k}\n${r.out}`).toBe(true);
    expect(count(r.lines, "PASS", "R2-7"), r.out).toBe(4);
    expect(count(r.lines, "PASS", "R2-13"), r.out).toBe(2);
    // The keyless listing the handler serves is measured, and is within the guard.
    expect(r.lines.find((l) => l.startsWith("PASS  R2-3 the keyless"))).toMatch(/is \d{2},\d{3} bytes/);
  });

  it("the three counted calls through the handler pass R2-10 to R2-12 and R2-14, and R2-9 judges the counter and is INFO", () => {
    const w: World = { ...GOOD(), ...real } as World;
    const r = run(routes(w), { keyless: true });
    expect(verdicts(r.lines, "FAIL"), r.out).toEqual([]);
    for (const k of ["R2-10", "R2-11", "R2-12a", "R2-12b"]) expect(has(r.lines, "PASS", k), `${k}\n${r.out}`).toBe(true);
    // The shipped unkeyed block names no key id (that half of CTR-1 is a hand-in).
    expect(r.lines.some((l) => /^INFO  R2-9 callsLeftToday 97 then 96, falling by exactly one; neither answer names keyId/.test(l)), r.out).toBe(true);
    expect(count(r.lines, "PASS", "R2-14"), r.out).toBe(2);
    expect(counted(r.calls)[2]).toContain(`"ids":["icims:acme:4000"]`);
  });

  it("the words the section looks for are the code's own", () => {
    expect(SECTION).toContain(`const SENTENCE = "${SENTENCE}";`);
    expect(SSE_TRANSPORT_SENTENCE).toContain("set the transport type to http, not sse");
    expect(NO_STREAM_ON_GET).not.toContain("set the transport type to http, not sse");
    expect(SECTION).toContain(`const TRANSPORT = "set the transport type to http, not sse";`);
  });
});
