// @vitest-environment node
//
// Node, not jsdom: this file runs the verifier section in bash, with a fake curl on PATH, through child_process.
/**
 * THE .135 SECTION CAN FAIL WHAT IT CLAIMS, AND NEVER WRITES (fix/0101-job-board-size).
 *
 * scripts/verify-deploy.d/99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-jobboardsize0101.sh proves the .135 deploy: job-board's upload
 * deployed (JS-0), its respelled catalogue decodes to .128's boards (JS-1), the catalogue copy ships (JS-2) and the
 * nine functions that took a file out of _shared answer their new builds (JS-3). A PASS is worth something only if a
 * regression could have turned it into a FAIL, so the section runs here against a fake curl that answers from routes.
 * Also pinned: the digest it expects is the sha256 of JSON.stringify(JOB_SOURCES) in this checkout, with the boards
 * later builds appended undone (.137's, board-1230/as128.ts), so this stays a statement about .135.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { JOB_SOURCES as LIVE } from "../../../supabase/functions/job-board/sources";
import { as128 } from "../board-1230/as128";

/** .135's catalogue: .137 (free jobs search R12) appends 204 boards after it, undone here (board-1230/as128.ts). */
const JOB_SOURCES = as128(LIVE);

vi.setConfig({ testTimeout: 300_000 });

const ROOT = resolve(__dirname, "../../..");
const SCRIPT = readFileSync(resolve(ROOT, "scripts/verify-deploy.sh"), "utf8");
const SECTION_PATH = "scripts/verify-deploy.d/99zzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-jobboardsize0101.sh";
const SECTION = readFileSync(resolve(ROOT, SECTION_PATH), "utf8");
const BUILD_GE = /^build_ge\(\) \{[\s\S]*?^\}$/m.exec(SCRIPT)?.[0] ?? "";
const J_HELPER = /^J\(\) \{.*\}$/m.exec(SCRIPT)?.[0] ?? "";
const KEY = "pk_test_SECRET_marker_js0101";
const MOVED = ["send-market-pulse", "employer-profiles", "generate-application-answers", "shortlist-evaluate", "create-subscription-checkout",
  "stripe-webhook", "industry-corrections-digest", "generate-apply-package", "send-agent-digest"];

type Route = { match: string; status?: number; headers?: Record<string, string>; body?: string };
const FAKE_CURL = `#!/usr/bin/env node
const fs=require("fs");const a=process.argv.slice(2);
let method="GET",url="",D=null,o=null,data=null;const hs=[];
for(let i=0;i<a.length;i++){const x=a[i];
  if(x==="-X")method=a[++i];else if(x==="-D")D=a[++i];else if(x==="-o")o=a[++i];
  else if(x==="-d"||x==="--data")data=a[++i];else if(x==="-H")hs.push(a[++i]);else if(["-m","--max-time"].includes(x))i++;
  else if(/^https?:/.test(x))url=x;}
if(data!==null&&method==="GET")method="POST";
fs.appendFileSync(process.env.VD_CALLS,method+" "+url+(data!==null?"\\t"+data:"")+"\\n");
const routes=JSON.parse(fs.readFileSync(process.env.VD_ROUTES,"utf8"));
const key=method+" "+url+(data!==null?"\\t"+data:"");
const r=routes.find((x)=>new RegExp(x.match).test(key))||{status:404,body:""};
const hdr="HTTP/2 "+(r.status??200)+"\\r\\n"+Object.entries(r.headers||{}).map(([k,v])=>k+": "+v+"\\r\\n").join("")+"\\r\\n";
let out="";if(D==="-")out+=hdr;
const body=r.body??"";if(o&&o!=="/dev/null")fs.writeFileSync(o,body);else if(!o)out+=body;
process.stdout.write(out);
`;

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

function run(routes: Route[]): { lines: string[]; calls: string[] } {
  const dir = mkdtempSync(join(tmpdir(), "vdjs0101-"));
  dirs.push(dir);
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin", "curl"), FAKE_CURL);
  chmodSync(join(dir, "bin", "curl"), 0o755);
  writeFileSync(join(dir, "routes.json"), JSON.stringify(routes));
  writeFileSync(join(dir, "calls.log"), "");
  writeFileSync(join(dir, "run.sh"), `set -u\nK=${KEY}; B=https://p.supabase.co\n${BUILD_GE}\n${J_HELPER}\n${SECTION.split("/tmp/").join(`${dir}/`)}`);
  const env: NodeJS.ProcessEnv = {
    ...process.env, PATH: `${join(dir, "bin")}:${dirname(process.execPath)}:${process.env.PATH ?? ""}`,
    VD_ROUTES: join(dir, "routes.json"), VD_CALLS: join(dir, "calls.log"),
  };
  let out = "";
  try { out = execFileSync("bash", [join(dir, "run.sh")], { cwd: ROOT, env, encoding: "utf8", timeout: 120_000, stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { out = String((e as { stdout?: string }).stdout ?? ""); }
  return { lines: out.split("\n").filter(Boolean), calls: readFileSync(join(dir, "calls.log"), "utf8").split("\n").filter(Boolean) };
}

const DIGEST = createHash("sha256").update(JSON.stringify(JOB_SOURCES)).digest("hex").slice(0, 16);
const pre = (fn: string, build: string): Route => ({ match: `^OPTIONS https://p\\.supabase\\.co/functions/v1/${fn}$`, headers: { "x-fn-build": build } });
const status = (o: Record<string, unknown>): Route => ({ match: `^POST https://p\\.supabase\\.co/functions/v1/job-board\\t\\{"action":"status"\\}$`, body: JSON.stringify(o) });
const good = { version: "2026-09-09.135", catalogSize: 45_195, catalogDigest: DIGEST, orphanPruneBlocked: false };
const allNew = [pre("layoff-filings", "layoff-filings.2027-01-01.1"), ...MOVED.map((f) => pre(f, `${f}.2027-01-01.1`))];
const line = (lines: string[], id: string) => lines.filter((l) => new RegExp(`^(PASS|FAIL|INFO)  ${id} `).test(l));

describe("the .135 section", () => {
  it("expects the digest of the catalogue this checkout decodes, and .128's size", () => {
    expect(JOB_SOURCES.length).toBe(45_195);
    expect(DIGEST).toBe("7519a1e69c38323c");
    expect(SECTION).toContain(`VDJS_DIGEST_128=${DIGEST}`);
    expect(SECTION).toContain("VDJS_SIZE_128=45195");
  });

  it("a good deploy passes every claim, and only sends OPTIONS and one status read", () => {
    const { lines, calls } = run([pre("job-board", "job-board.2026-09-09.135"), status(good), ...allNew]);
    expect(lines.filter((l) => /^(FAIL|INFO) /.test(l))).toEqual([]);
    expect(line(lines, "JS-0")[0]).toMatch(/^PASS/);
    expect(line(lines, "JS-1")[0]).toMatch(/^PASS .*decodes to the same boards/);
    expect(line(lines, "JS-2")[0]).toMatch(/^PASS/);
    expect(line(lines, "JS-3").filter((l) => l.startsWith("PASS"))).toHaveLength(MOVED.length);
    expect(calls.filter((c) => !c.startsWith("OPTIONS ")), "only the status read is a POST").toEqual([`POST https://p.supabase.co/functions/v1/job-board\t{"action":"status"}`]);
  });

  it("before .135 it judges nothing and reads no status", () => {
    const { lines, calls } = run([pre("job-board", "job-board.2026-09-09.126"), status(good), ...allNew]);
    expect(line(lines, "JS-0")[0]).toMatch(/^INFO/);
    expect(line(lines, "JS-1")[0]).toMatch(/^INFO/);
    expect(calls.some((c) => c.startsWith("POST "))).toBe(false);
  });

  it("a different digest, a different size or a blocked prune on .135 is a FAIL", () => {
    for (const bad of [{ catalogDigest: "0000000000000000" }, { catalogDigest: null }, { catalogSize: 45_194 }, { orphanPruneBlocked: true }]) {
      const { lines } = run([pre("job-board", "job-board.2026-09-09.135"), status({ ...good, ...bad }), ...allNew]);
      expect(line(lines, "JS-1")[0], JSON.stringify(bad)).toMatch(/^FAIL/);
    }
    const { lines } = run([pre("job-board", "job-board.2026-09-09.135"), { match: "^POST ", body: "<html>gateway</html>" }, ...allNew]);
    expect(line(lines, "JS-1")[0]).toMatch(/^FAIL  JS-1 status unreadable/);
  });

  it("a status answered by an old isolate is INFO, and a later build's catalogue is not judged", () => {
    expect(line(run([pre("job-board", "job-board.2026-09-09.135"), status({ ...good, version: "2026-09-09.126" }), ...allNew]).lines, "JS-1")[0]).toMatch(/^INFO .*old build/);
    expect(line(run([pre("job-board", "job-board.2026-09-09.136"), status({ ...good, version: "2026-09-09.136", catalogDigest: "x" }), ...allNew]).lines, "JS-1")[0]).toMatch(/^INFO .*not judged/);
  });

  it("an older copy or an older function build is INFO, never a PASS", () => {
    const { lines } = run([pre("job-board", "job-board.2026-09-09.135"), status(good), pre("layoff-filings", "layoff-filings.2026-12-30.7"),
      ...MOVED.map((f) => pre(f, f === "stripe-webhook" ? "stripe-webhook.2026-12-27.1" : `${f}.2027-01-01.1`))]);
    expect(line(lines, "JS-2")[0]).toMatch(/^INFO/);
    expect(line(lines, "JS-3").filter((l) => l.startsWith("INFO"))).toEqual([expect.stringContaining("stripe-webhook stripe-webhook.2026-12-27.1")]);
  });
});
