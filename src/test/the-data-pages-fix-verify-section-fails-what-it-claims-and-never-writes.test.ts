// @vitest-environment node
//
// Node, not jsdom: this file runs the verifier section in bash, with a fake
// curl on PATH, through child_process.
/**
 * THE DATA-PAGES FIX VERIFY SECTION FAILS WHAT IT CLAIMS, AND NEVER WRITES.
 *
 * scripts/verify-deploy.d/99zzzzzzz-fix1119-data-pages.sh is run against a
 * fake curl that answers from routes and logs every call, with a drizzle
 * stub directory standing in for what Lovable applied:
 *   - before the migrations apply (main's answers, no stub) it prints INFO
 *     for every claim the migrations make true, and the one claim already
 *     true on main (24 boards answer) PASSes;
 *   - a good deploy PASSes all five claims and prints no FAIL;
 *   - once a migration applied, a trending row with no window_end, a
 *     window_end later than three days back, rows that disagree, a curve that
 *     answers 61 boards, a curve that refuses 24, and a layoff row with no
 *     temporary flag each print a FAIL;
 *   - the served /hiring-trends bake (B1, DS-1.29): a field table baked
 *     before this lane is INFO until the trending migration applies and a
 *     FAIL after; one marked with an edge PASSes only when its heading and
 *     both columns name the two weeks that edge closes, and one marked with
 *     none only when it prints no change column. The pages it is shown are
 *     the shipped builder's own output, sliced out of the bake;
 *   - a stub that holds the file's SQL under another name counts as applied;
 *   - every call is a GET of a read RPC or of the served page, and the
 *     publishable key is never printed.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fieldWeeks } from "../lib/field-weeks";
import { TRENDS_EN } from "./indexes-r04-0101/trends-copy";

vi.setConfig({ testTimeout: 180_000 });

const ROOT = resolve(__dirname, "../..");
const SECTION = readFileSync(resolve(ROOT, "scripts/verify-deploy.d/99zzzzzzz-fix1119-data-pages.sh"), "utf8");
const KEY = "pk_test_SECRET_marker_fix1119_data_pages";
const FILES = [
  "trending_fields_compare_two_settled_weeks",
  "the_company_curve_cap_is_read_from_the_request_that_names_it",
  "a_company_curve_takes_no_more_boards_than_a_page_sends",
  "a_temporary_layoff_is_read_as_temporary",
  "the_takedown_ticker_comment_says_the_last_24_hours",
];

type Answer = { status?: number; body?: string };
type Route = Answer & { match: string };

const FAKE_CURL = `#!/usr/bin/env node
const fs=require("fs");const a=process.argv.slice(2);
let method="GET",url="",o=null,w=null,data=null;
for(let i=0;i<a.length;i++){const x=a[i];
  if(x==="-X")method=a[++i];else if(x==="-o")o=a[++i];else if(x==="-w")w=a[++i];
  else if(x==="-d"||x==="--data"||x==="--data-binary")data=a[++i];else if(["-H","-m","-A","-D","--max-time"].includes(x))i++;
  else if(/^https?:/.test(x))url=x;}
if(data!==null&&method==="GET")method="POST";
fs.appendFileSync(process.env.VD_CALLS,"curl\\t"+method+" "+url+(data!==null?"\\t"+data:"")+"\\n");
const routes=JSON.parse(fs.readFileSync(process.env.VD_ROUTES,"utf8"));
const r=routes.find((x)=>new RegExp(x.match).test(method+" "+url))||{status:404,body:""};
const st=r.status??200;
const body=r.body??"";let out="";if(o&&o!=="/dev/null")fs.writeFileSync(o,body);else if(!o)out+=body;
if(w)out+=w.split("\\\\n").join("\\n").replace("%{http_code}",String(st));
process.stdout.write(out);
`;

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

function run(routes: Route[], stubs: Record<string, string> = {}): { lines: string[]; calls: string[]; out: string } {
  const dir = mkdtempSync(join(tmpdir(), "vdfdp-"));
  dirs.push(dir);
  mkdirSync(join(dir, "bin"));
  mkdirSync(join(dir, "drizzle"));
  for (const [name, text] of Object.entries(stubs)) writeFileSync(join(dir, "drizzle", name), text);
  writeFileSync(join(dir, "bin", "curl"), FAKE_CURL);
  chmodSync(join(dir, "bin", "curl"), 0o755);
  writeFileSync(join(dir, "routes.json"), JSON.stringify(routes));
  writeFileSync(join(dir, "calls.log"), "");
  const prelude = `set -u\nK=${KEY}; B=https://p.supabase.co; SITE=https://site.test; UA=ua\n`;
  writeFileSync(join(dir, "run.sh"), prelude + SECTION.split("/tmp/").join(`${dir}/`));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${join(dir, "bin")}:${dirname(process.execPath)}:${process.env.PATH ?? ""}`,
    VD_ROUTES: join(dir, "routes.json"), VD_CALLS: join(dir, "calls.log"), VDFDP_DRIZZLE: join(dir, "drizzle"),
  };
  let out = "";
  try { out = execFileSync("bash", [join(dir, "run.sh")], { cwd: ROOT, env, encoding: "utf8", timeout: 85_000, stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { out = String((e as { stdout?: string }).stdout ?? ""); }
  const calls = readFileSync(join(dir, "calls.log"), "utf8").split("\n").filter(Boolean);
  return { lines: out.split("\n").filter((l) => /^(PASS|FAIL|INFO)/.test(l)), calls, out };
}

const DAY = 86_400_000;
const utcMidnight = (daysBack: number) => {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()) - daysBack * DAY).toISOString().replace(".000Z", "+00:00");
};
const fields = (end: string | null | ((i: number) => string)) => JSON.stringify(["engineering", "sales", "design"].map((category, i) => ({
  category, last7: 40 + i, prior7: 30 + i,
  ...(end === null ? {} : { window_end: typeof end === "function" ? end(i) : end }),
})));
const curveRows = (n: number) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ company_token: `vd-fdp-no-such-board-${i + 1}`, open_roles: null })));
const REFUSED = JSON.stringify({ code: "22023", details: null, hint: "Ask in batches of 60 or fewer; the board asks 12, then 24 at a time.", message: "get_company_fill_curve answers at most 60 boards a call; this call asked for 61" });
const layoffRow = (withFlag: boolean) => JSON.stringify([{ lf_company_token: "vd-fdp-no-such-board", lf_source: null, lf_workforce: null, ...(withFlag ? { lf_is_temporary: null } : {}) }]);

// THE SERVED /hiring-trends PAGE (B1): the shipped builder's own field table,
// sliced out of the bake, and the table main's bake serves.
const PRERENDER = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
const figures = new Function(`${PRERENDER.slice(PRERENDER.indexOf("// >>> DATA-PAGE FIGURE BUILDER START"), PRERENDER.indexOf("// <<< DATA-PAGE FIGURE BUILDER END"))}; return dataPageFigures;`)() as (p: unknown) => { trends: { html: string } };
const WEEKS = [
  { week_start: "2026-11-02", new_postings: 280000, closed: 100, closed_flagged: 0, remote_new: 1, entry_new: 1 },
  { week_start: "2026-11-09", new_postings: 288808, closed: 100, closed_flagged: 0, remote_new: 1, entry_new: 1 },
  { week_start: "2026-11-16", new_postings: 291000, closed: 100, closed_flagged: 0, remote_new: 1, entry_new: 1 },
];
const page = (body: string) => `<!doctype html><html><body><h1>Weekly Hiring Trends</h1>${body}</body></html>`;
// The real caller hands /hiring-trends its copy (indexes round 4).
const baked = (rows: string) => page(figures({ stats: { computed_at: new Date().toISOString(), hiring_trends: WEEKS, trending_categories: JSON.parse(rows) }, fieldWeeks, trendsCopy: TRENDS_EN }).trends.html);
const MAIN_BAKE = page(`<section class="mb-8"><h2 class="text-xl font-bold mb-3">Which fields are hiring, last 7 days</h2><table class="w-full text-sm"><thead><tr><th class="text-left py-1 pr-3 font-medium">Field</th><th class="text-left py-1 pr-3 font-medium">New postings</th><th class="text-left py-1 pr-3 font-medium">vs the 7 days before</th></tr></thead><tbody><tr><td class="py-1 pr-3">Engineering &amp; IT</td><td class="py-1 pr-3">40</td><td class="py-1 pr-3">+33%</td></tr></tbody></table><p class="text-xs text-muted-foreground mt-3">basis</p></section>`);

function routes(o: { trend?: string; curve61?: Answer; curve24?: Answer; layoff?: string; bake?: Answer } = {}): Route[] {
  return [
    { match: "^GET https://site\\.test/hiring-trends$", ...(o.bake ?? { body: MAIN_BAKE }) },
    { match: "^GET .*/rest/v1/rpc/get_trending_categories\\?p_watch_days=14$", body: o.trend ?? fields(null) },
    { match: "^GET .*/rest/v1/rpc/get_company_fill_curve\\?p_tokens=.*vd-fdp-no-such-board-61%7D$", ...(o.curve61 ?? { body: curveRows(61) }) },
    { match: "^GET .*/rest/v1/rpc/get_company_fill_curve\\?p_tokens=.*vd-fdp-no-such-board-24%7D$", ...(o.curve24 ?? { body: curveRows(24) }) },
    { match: "^GET .*/rest/v1/rpc/get_employer_layoff_filings\\?p_tokens=%7Bvd-fdp-no-such-board%7D$", body: o.layoff ?? layoffRow(false) },
  ];
}
const ALL_APPLIED = Object.fromEntries(FILES.map((f, i) => [`00${i}_${f}.sql`, "-- stub\n"]));
const GOOD = () => routes({ trend: fields(utcMidnight(4)), curve61: { status: 400, body: REFUSED }, layoff: layoffRow(true), bake: { body: baked(fields(utcMidnight(4))) } });
const line = (lines: string[], id: string) => lines.filter((l) => new RegExp(`^(PASS|FAIL|INFO)  ${id} `).test(l));
const verdict = (lines: string[], id: string) => {
  const ls = line(lines, id);
  expect(ls, `${id}: ${lines.join("\n")}`).toHaveLength(1);
  return ls[0].split("  ")[0];
};

describe("before the migrations apply (main's answers, no drizzle stub)", () => {
  const r = run(routes());
  it("prints INFO for each claim the migrations make true, PASS for 24 boards, and no FAIL", () => {
    expect(r.lines.filter((l) => l.startsWith("FAIL")), r.out).toEqual([]);
    expect(verdict(r.lines, "T1")).toBe("INFO");
    expect(verdict(r.lines, "C1")).toBe("INFO");
    expect(verdict(r.lines, "C2")).toBe("PASS");
    expect(verdict(r.lines, "L1")).toBe("INFO");
    expect(verdict(r.lines, "B1")).toBe("INFO");
    expect(r.lines[0]).toMatch(/^INFO  stages: .*trending_fields_compare_two_settled_weeks pending/);
  });
});

describe("a good deploy", () => {
  const r = run(GOOD(), ALL_APPLIED);
  it("PASSes every claim and prints no FAIL", () => {
    expect(r.lines.filter((l) => l.startsWith("FAIL")), r.out).toEqual([]);
    for (const id of ["T1", "C1", "C2", "L1", "B1"]) expect(verdict(r.lines, id), id).toBe("PASS");
    expect(r.lines[0]).toMatch(/trending_fields_compare_two_settled_weeks applied/);
  });

  it("calls only GETs of read RPCs and of the served page, and never prints the publishable key", () => {
    expect(r.calls.length).toBe(5);
    expect(r.calls.filter((c) => c === "curl\tGET https://site.test/hiring-trends")).toHaveLength(1);
    for (const c of r.calls.filter((x) => !x.includes("site.test"))) expect(c).toMatch(/^curl\tGET https:\/\/p\.supabase\.co\/rest\/v1\/rpc\/(get_trending_categories|get_company_fill_curve|get_employer_layoff_filings)\?/);
    expect(r.out).not.toContain(KEY);
  });

  it("asks the curve for exactly 61 and exactly 24 boards that exist nowhere", () => {
    const counts = r.calls.filter((c) => c.includes("get_company_fill_curve"))
      .map((c) => decodeURIComponent(/p_tokens=(\S+)/.exec(c)![1]).replace(/^\{|\}$/g, "").split(","));
    expect(counts.map((t) => t.length)).toEqual([61, 24]);
    for (const t of counts.flat()) expect(t).toMatch(/^vd-fdp-no-such-board-\d+$/);
  });
});

describe("once the migrations applied, a broken answer FAILs", () => {
  it("a trending row with no window_end", () => {
    const r = run(routes({ curve61: { status: 400, body: REFUSED }, trend: fields(null) }), ALL_APPLIED);
    expect(verdict(r.lines, "T1")).toBe("FAIL");
    expect(line(r.lines, "T1")[0]).toMatch(/carry no window_end/);
  });

  it("a window_end later than the start of today less three days", () => {
    const r = run(routes({ trend: fields(utcMidnight(0)) }), ALL_APPLIED);
    expect(verdict(r.lines, "T1")).toBe("FAIL");
    expect(line(r.lines, "T1")[0]).toMatch(/later than the start of today/);
  });

  it("rows that disagree on window_end", () => {
    const r = run(routes({ trend: fields((i) => utcMidnight(4 + i)) }), ALL_APPLIED);
    expect(verdict(r.lines, "T1")).toBe("FAIL");
    expect(line(r.lines, "T1")[0]).toMatch(/disagree/);
  });

  it("a curve that answers the publishable key 61 boards", () => {
    expect(verdict(run(routes(), ALL_APPLIED).lines, "C1")).toBe("FAIL");
  });

  it("a curve that refuses 24 boards, before or after the migrations", () => {
    const refused24 = { status: 400, body: REFUSED.replace("61", "24") };
    expect(verdict(run(routes({ curve24: refused24 })).lines, "C2")).toBe("FAIL");
    expect(verdict(run(routes({ curve24: refused24 }), ALL_APPLIED).lines, "C2")).toBe("FAIL");
    expect(verdict(run(routes({ curve24: { body: curveRows(23) } }), ALL_APPLIED).lines, "C2")).toBe("FAIL");
  });

  it("a curve that calls a cap the database does not hold", () => {
    const missing = { status: 404, body: JSON.stringify({ code: "42883", message: "function public.fill_curve_tokens_within_cap(text[], text, text) does not exist" }) };
    const r = run(routes({ curve61: missing }), ALL_APPLIED);
    expect(verdict(r.lines, "C1")).toBe("FAIL");
    expect(line(r.lines, "C1")[0]).toMatch(/cap the database does not hold/);
  });

  it("a layoff row with no temporary flag", () => {
    expect(verdict(run(routes({ layoff: layoffRow(false) }), ALL_APPLIED).lines, "L1")).toBe("FAIL");
  });

  it("a served field table baked before this lane, once the trending weeks moved", () => {
    const r = run(GOOD().map((x) => (x.match.includes("site") ? { ...x, body: MAIN_BAKE } : x)), ALL_APPLIED);
    expect(verdict(r.lines, "B1")).toBe("FAIL");
    expect(line(r.lines, "B1")[0]).toMatch(/carries no data-field-weeks.*last 7 days.*although trending_fields_compare_two_settled_weeks applied/);
  });

  it("a served field table marked with an edge whose heading still says the last seven days", () => {
    const wrong = baked(fields(utcMidnight(4))).replace(/New postings dated [^<(]*\(UTC\)/, "New postings in the last 7 days");
    expect(wrong).not.toBe(baked(fields(utcMidnight(4))));
    const r = run(routes({ bake: { body: wrong } }), ALL_APPLIED);
    expect(verdict(r.lines, "B1")).toBe("FAIL");
    expect(line(r.lines, "B1")[0]).toMatch(/is marked with the edge/);
  });

  it("a served field table marked with an edge later than three days back", () => {
    const r = run(routes({ bake: { body: baked(fields(utcMidnight(0))) } }), ALL_APPLIED);
    expect(verdict(r.lines, "B1")).toBe("FAIL");
    expect(line(r.lines, "B1")[0]).toMatch(/later than the start of today/);
  });

  it("a served field table that names no weeks but prints a change column", () => {
    const r = run(routes({ bake: { body: MAIN_BAKE.replace('<section class="mb-8">', '<section class="mb-8" data-field-weeks="">') } }), ALL_APPLIED);
    expect(verdict(r.lines, "B1")).toBe("FAIL");
    expect(line(r.lines, "B1")[0]).toMatch(/names no settled weeks but prints a comparison/);
  });

  it("a served page that does not answer", () => {
    expect(verdict(run(routes({ bake: { status: 503, body: "busy" } })).lines, "B1")).toBe("FAIL");
  });

  it("an answer that is not JSON", () => {
    const r = run(routes({ trend: "<html>", layoff: "oops" }), ALL_APPLIED);
    expect(verdict(r.lines, "T1")).toBe("FAIL");
    expect(verdict(r.lines, "L1")).toBe("FAIL");
  });
});

describe("the served field table, from rows that name no settled edge", () => {
  it("PASSes when the shipped builder prints it, with no change column", () => {
    const r = run(routes({ bake: { body: baked(fields(null)) } }), ALL_APPLIED);
    expect(verdict(r.lines, "B1")).toBe("PASS");
    expect(line(r.lines, "B1")[0]).toMatch(/prints no change, only dashes/);
  });
});

describe("the stage is read from the stub's text as well as its name", () => {
  it("a stub that holds the trending file's SQL under a title of Lovable's own counts as applied", () => {
    const mig = readdirSync(resolve(ROOT, "supabase/migrations")).find((f) => f.endsWith(`_${FILES[0]}.sql`))!;
    const sql = readFileSync(resolve(ROOT, "supabase/migrations", mig), "utf8");
    const r = run(routes(), { "0042_wise_title_of_its_own.sql": `-- retitled\n${sql}` });
    expect(verdict(r.lines, "T1")).toBe("FAIL");
    expect(verdict(r.lines, "C1")).toBe("INFO");
  });
});
