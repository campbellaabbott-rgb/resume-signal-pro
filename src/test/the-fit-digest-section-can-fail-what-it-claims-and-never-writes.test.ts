// @vitest-environment node
//
// Node, not jsdom: this file runs the verifier section in bash, with a fake
// curl on PATH, through child_process.
/**
 * VERIFY SECTION 99zzzzzzz-fix1119-fit-digest CAN FAIL WHAT IT CLAIMS, NEVER
 * FAILS ON TODAY'S PRODUCTION, AND NEVER WRITES.
 *
 * scripts/verify-deploy.d/99zzzzzzz-fix1119-fit-digest.sh judges one claim:
 * job-fit and application-fit both serve 2026-11-21.1 or later. Both are
 * stamped on main (job-fit.2026-11-12.2, application-fit.2026-11-09.1), so a
 * preflight with no x-fn-build is never "not pasted yet": it is a function
 * that did not boot or did not answer, which is this deploy's own risk
 * (job-fit's import graph grows through _shared/self-apply.ts). The review
 * of 2026-11-28 ran the section with both preflights answering no header and
 * it printed two INFO lines and no FAIL. Run here against a fake curl:
 *   - production as it is today prints INFO for both and no FAIL;
 *   - a good deploy, or a later one, prints PASS for both;
 *   - a preflight with no x-fn-build is a FAIL whatever the other answers,
 *     both missing included, and so is a preflight that never answers;
 *   - one function new and the other on main's build is a FAIL (a partial
 *     paste);
 *   - every request is an OPTIONS, and the key is never printed.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

vi.setConfig({ testTimeout: 60_000 });

const ROOT = resolve(__dirname, "../..");
const SCRIPT = readFileSync(resolve(ROOT, "scripts/verify-deploy.sh"), "utf8");
const SECTION = readFileSync(resolve(ROOT, "scripts/verify-deploy.d/99zzzzzzz-fix1119-fit-digest.sh"), "utf8");
const BUILD_GE = /^build_ge\(\) \{[\s\S]*?^\}$/m.exec(SCRIPT)?.[0] ?? "";
const KEY = "pk_test_SECRET_marker_fd";
const P = "https://p\\.supabase\\.co";

type Route = { match: string; status?: number; headers?: Record<string, string>; body?: string };

const FAKE_CURL = `#!/usr/bin/env node
const fs=require("fs");const a=process.argv.slice(2);
let method="GET",url="",D=null,o=null,data=null;const hs=[];
for(let i=0;i<a.length;i++){const x=a[i];
  if(x==="-X")method=a[++i];else if(x==="-D")D=a[++i];else if(x==="-o")o=a[++i];
  else if(x==="-d"||x==="--data")data=a[++i];else if(x==="-H")hs.push(a[++i]);else if(["-m","-A","--max-time","-w"].includes(x))i++;
  else if(/^https?:/.test(x))url=x;}
if(data!==null&&method==="GET")method="POST";
fs.appendFileSync(process.env.VD_CALLS,"curl\\t"+method+" "+url+(data!==null?"\\t"+data:"")+"\\theaders:"+hs.join("|")+"\\n");
const routes=JSON.parse(fs.readFileSync(process.env.VD_ROUTES,"utf8"));
const key=method+" "+url+(data!==null?"\\t"+data:"");
const r=routes.find((x)=>new RegExp(x.match).test(key));
if(!r)process.exit(28);
const st=r.status??200;
const hdr="HTTP/2 "+st+"\\r\\n"+Object.entries(r.headers||{}).map(([k,v])=>k+": "+v+"\\r\\n").join("")+"\\r\\n";
let out="";if(D==="-")out+=hdr;else if(D)fs.writeFileSync(D,hdr);
const body=r.body??"";if(o&&o!=="/dev/null")fs.writeFileSync(o,body);else if(!o)out+=body;
process.stdout.write(out);
`;

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

function run(routes: Route[]): { lines: string[]; calls: string[]; out: string } {
  const dir = mkdtempSync(join(tmpdir(), "vdfd-"));
  dirs.push(dir);
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin", "curl"), FAKE_CURL);
  chmodSync(join(dir, "bin", "curl"), 0o755);
  writeFileSync(join(dir, "routes.json"), JSON.stringify(routes));
  writeFileSync(join(dir, "calls.log"), "");
  const prelude = `set -u\nK=${KEY}; B=https://p.supabase.co; SITE=https://site.test; UA=ua\n${BUILD_GE}\n`;
  writeFileSync(join(dir, "run.sh"), prelude + SECTION.split("/tmp/").join(`${dir}/`));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${join(dir, "bin")}:${dirname(process.execPath)}:${process.env.PATH ?? ""}`,
    VD_ROUTES: join(dir, "routes.json"), VD_CALLS: join(dir, "calls.log"),
  };
  let out = "";
  try { out = execFileSync("bash", [join(dir, "run.sh")], { cwd: ROOT, env, encoding: "utf8", timeout: 55_000, stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { out = String((e as { stdout?: string }).stdout ?? ""); }
  return { lines: out.split("\n").filter(Boolean), calls: readFileSync(join(dir, "calls.log"), "utf8").split("\n").filter(Boolean), out };
}

/** The two preflights. A build of null answers with no x-fn-build; "silent" never answers at all. */
function routes(jobFit: string | null | "silent", applicationFit: string | null | "silent", status = 200): Route[] {
  const one = (fn: string, b: string | null | "silent"): Route[] =>
    b === "silent" ? [] : [{ match: `^OPTIONS ${P}/functions/v1/${fn}$`, status: b === null ? status : 200, headers: b ? { "x-fn-build": b } : {} }];
  return [...one("job-fit", jobFit), ...one("application-fit", applicationFit)];
}

const verdicts = (lines: string[]) => lines.filter((l) => /^(PASS|FAIL|INFO) {2}B /.test(l));
const fails = (lines: string[]) => lines.filter((l) => l.startsWith("FAIL"));

describe("verify section 99zzzzzzz-fix1119-fit-digest", () => {
  it("has the helper it calls, and finds both preflights in the run", () => {
    expect(BUILD_GE).toMatch(/^build_ge\(\) \{/);
    const { calls } = run(routes("job-fit.2026-11-12.2", "application-fit.2026-11-09.1"));
    expect(calls.map((c) => c.split("\t")[1])).toEqual([
      "OPTIONS https://p.supabase.co/functions/v1/job-fit",
      "OPTIONS https://p.supabase.co/functions/v1/application-fit",
    ]);
  });

  it("today's production (main's builds of both) prints INFO for each and no FAIL", () => {
    const { lines } = run(routes("job-fit.2026-11-12.2", "application-fit.2026-11-09.1"));
    expect(fails(lines)).toEqual([]);
    const v = verdicts(lines);
    expect(v).toHaveLength(2);
    expect(v.every((l) => l.startsWith("INFO") && /not pasted yet/.test(l)), v.join("\n")).toBe(true);
  });

  it("a good deploy, or a later one, prints PASS for both", () => {
    for (const [j, a] of [["job-fit.2026-11-21.1", "application-fit.2026-11-21.1"], ["job-fit.2026-11-25.2", "application-fit.2026-12-01.1"]]) {
      const { lines } = run(routes(j, a));
      expect(fails(lines), `${j} ${a}`).toEqual([]);
      expect(lines.filter((l) => l.startsWith("PASS  B ")), lines.join("\n")).toHaveLength(2);
    }
  });

  it("both preflights answering with no x-fn-build is two FAILs, not 'not pasted yet'", () => {
    for (const status of [200, 503]) {
      const { lines } = run(routes(null, null, status));
      const f = fails(lines);
      expect(f, lines.join("\n")).toHaveLength(2);
      expect(f[0]).toMatch(/^FAIL {2}B job-fit preflight carries no x-fn-build/);
      expect(f[1]).toMatch(/^FAIL {2}B application-fit preflight carries no x-fn-build/);
      expect(lines.some((l) => /not pasted yet/.test(l)), lines.join("\n")).toBe(false);
    }
  });

  it("a function that does not answer at all is a FAIL too", () => {
    const { lines } = run(routes("silent", "silent"));
    expect(fails(lines), lines.join("\n")).toHaveLength(2);
  });

  it("one preflight with no x-fn-build is a FAIL whatever the other answers", () => {
    for (const other of ["job-fit.2026-11-12.2", "job-fit.2026-11-21.1"]) {
      const { lines } = run(routes(other, null));
      expect(fails(lines), `${other}:\n${lines.join("\n")}`).toEqual([expect.stringMatching(/^FAIL {2}B application-fit preflight carries no x-fn-build/)]);
    }
    const { lines } = run(routes(null, "application-fit.2026-11-09.1"));
    expect(fails(lines), lines.join("\n")).toEqual([expect.stringMatching(/^FAIL {2}B job-fit preflight carries no x-fn-build/)]);
  });

  it("one function on the new build and the other on main's is a partial paste, a FAIL", () => {
    const a = run(routes("job-fit.2026-11-21.1", "application-fit.2026-11-09.1")).lines;
    expect(fails(a), a.join("\n")).toEqual([expect.stringMatching(/^FAIL {2}B application-fit preflight x-fn-build = application-fit\.2026-11-09\.1 while the other serves 2026-11-21\.1: a partial paste/)]);
    const b = run(routes("job-fit.2026-11-12.2", "application-fit.2026-11-21.1")).lines;
    expect(fails(b), b.join("\n")).toEqual([expect.stringMatching(/^FAIL {2}B job-fit preflight x-fn-build = job-fit\.2026-11-12\.2 while the other serves 2026-11-21\.1: a partial paste/)]);
  });

  it("never writes and never prints the key", () => {
    for (const r of [routes("job-fit.2026-11-21.1", "application-fit.2026-11-21.1"), routes(null, null), routes("silent", "silent")]) {
      const { calls, out } = run(r);
      expect(calls.length).toBeGreaterThan(0);
      for (const c of calls) expect(c.split("\t")[1]).toMatch(/^OPTIONS /);
      expect(out).not.toContain(KEY);
    }
  });
});
