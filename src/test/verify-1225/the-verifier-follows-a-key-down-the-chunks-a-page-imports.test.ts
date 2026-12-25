// @vitest-environment node
//
// Node, not jsdom: this file runs verifier sections in bash through
// child_process, with a fake curl on PATH and (for section 77, whose bundle
// reads are node fetches) a local HTTP server standing in for production.
/**
 * THREE VERIFIER LINES FOLLOW A KEY DOWN THE CHUNKS A PAGE IMPORTS (2026-12-25).
 *
 * The load-time change of 2026-12-24 split the frontend into more chunks, and
 * three lines FAILed with the features live, each because the key it reads
 * had moved one or two imports down:
 *   - 77-wave3-board-data-ingest: the free score beside Apply
 *     (listing.actions.checkFit) is in FitCheckPanel-*.js, the posting
 *     chunk's 53rd import of 59, past the 40 the line read;
 *   - 99zzzzzzz-bugs-ingest-parsers L0: the parse-refusal map
 *     (homepage.toast.fileDamaged) is in parse-failure-copy-*.js, which the
 *     scanner chunk imports;
 *   - 99zzzzzzz-bugs-account Q1: applyProfile.title is in the Agent chunk
 *     itself, which the line never read (and the queue panel's mark rides in
 *     a chunk of its own).
 *
 * Each now walks the named chunk and what it imports, breadth first, at most
 * 3 imports deep and 150 fetches, never the entry. Against a fake site:
 *   - the key in the named chunk itself: PASS;
 *   - the key two imports down: PASS, naming the chunk that holds it;
 *   - the key nowhere the page reaches (only in the entry, which names every
 *     page): FAIL, as before;
 *   - a 429 mid-walk: the walk stops there, unread, and asks for nothing
 *     more; every chunk is fetched once.
 */
import { afterAll, describe, expect, it } from "vitest";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { AddressInfo } from "node:net";

const ROOT = resolve(__dirname, "../../..");
const SCRIPT = readFileSync(resolve(ROOT, "scripts/verify-deploy.sh"), "utf8");
const BUILD_GE = /^build_ge\(\) \{[\s\S]*?^\}$/m.exec(SCRIPT)?.[0] ?? "";
const section = (f: string) => readFileSync(resolve(ROOT, "scripts/verify-deploy.d", f), "utf8");
const KEY = "pk_test_SECRET_marker_1225";

/** A site: path -> body (status 200), or [status, body]. Anything else is a 404. */
type Site = Record<string, string | [number, string]>;

/** curl, answering from the site file and logging each URL. Supports -D, -o, -w. */
const FAKE_CURL = `#!/usr/bin/env node
const fs=require("fs");const a=process.argv.slice(2);
let method="GET",url="",D=null,o=null,w=null,data=null;
for(let i=0;i<a.length;i++){const x=a[i];
  if(x==="-X")method=a[++i];else if(x==="-D")D=a[++i];else if(x==="-o")o=a[++i];else if(x==="-w")w=a[++i];
  else if(x==="-d"||x==="--data")data=a[++i];else if(["-H","-m","-A","--max-time"].includes(x))i++;
  else if(/^https?:/.test(x))url=x;}
if(data!==null&&method==="GET")method="POST";
fs.appendFileSync(process.env.VD_CALLS,method+" "+url+"\\n");
const site=JSON.parse(fs.readFileSync(process.env.VD_SITE,"utf8"));
const u=new URL(url);const hit=method==="GET"&&u.host==="site.test"?site[u.pathname]:undefined;
const [st,body]=hit===undefined?[404,""]:Array.isArray(hit)?hit:[200,hit];
const hdr="HTTP/2 "+st+"\\r\\n\\r\\n";
let out="";if(D==="-")out+=hdr;else if(D)fs.writeFileSync(D,hdr);
if(o&&o!=="/dev/null")fs.writeFileSync(o,body);else if(!o)out+=body;
if(w)out+=w.replace("%{http_code}",String(st));
process.stdout.write(out);
`;

const dirs: string[] = [];
const servers: Server[] = [];
afterAll(() => {
  for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } }
  for (const s of servers) s.close();
});

type Run = { lines: string[]; gets: string[]; out: string };

/** Runs one section against SITE. Bash reads go through the fake curl; with
 *  `serve`, SITE and B are a local server (section 77 reads with fetch). */
async function run(file: string, site: Site, serve = false): Promise<Run> {
  const dir = mkdtempSync(join(tmpdir(), "vd1225-"));
  dirs.push(dir);
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin", "curl"), FAKE_CURL);
  chmodSync(join(dir, "bin", "curl"), 0o755);
  // section 77 asks tsx for the wage-cell bundle; the stand-in answers nothing.
  writeFileSync(join(dir, "bin", "npx"), "#!/bin/sh\nexit 1\n");
  chmodSync(join(dir, "bin", "npx"), 0o755);
  writeFileSync(join(dir, "site.json"), JSON.stringify(site));
  writeFileSync(join(dir, "calls.log"), "");
  writeFileSync(join(dir, "ledger.json"), JSON.stringify({ reservations: { "bug-round": { ownerDecided: {} } } }));
  let siteUrl = "https://site.test";
  let bUrl = "https://p.supabase.co";
  if (serve) {
    const srv = createServer((req, res) => {
      const path = (req.url ?? "/").split("?")[0];
      writeFileSync(join(dir, "calls.log"), `${req.method} ${siteUrl}${path}\n`, { flag: "a" });
      const hit = req.method === "GET" ? site[path] : undefined;
      const [st, body] = hit === undefined ? [404, ""] : Array.isArray(hit) ? hit : [200, hit];
      res.writeHead(st, { "content-type": "text/plain" });
      res.end(body);
    });
    servers.push(srv);
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
    siteUrl = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    bUrl = siteUrl;
  }
  const prelude = `set -u\nK=${KEY}; B=${bUrl}; SITE=${siteUrl}; UA=ua\n${BUILD_GE}\n`;
  writeFileSync(join(dir, "run.sh"), prelude + section(file).split("/tmp/").join(`${dir}/`));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${join(dir, "bin")}:${dirname(process.execPath)}:${process.env.PATH ?? ""}`,
    VD_SITE: join(dir, "site.json"), VD_CALLS: join(dir, "calls.log"), VDIP_LEDGER: join(dir, "ledger.json"),
  };
  const out = await new Promise<string>((r) => {
    execFile("bash", [join(dir, "run.sh")], { cwd: ROOT, env, encoding: "utf8", timeout: 55_000, maxBuffer: 1 << 24 }, (_e, stdout) => r(String(stdout ?? "")));
  });
  const gets = readFileSync(join(dir, "calls.log"), "utf8").split("\n").filter((l) => l.startsWith("GET ")).map((l) => l.replace(/^GET https?:\/\/[^/]+/, ""));
  return { lines: out.split("\n").filter((l) => /^(PASS|FAIL|INFO)/.test(l)), gets, out };
}

const show = (r: Run) => r.out;
const fetchedOnce = (r: Run) => {
  const assets = r.gets.filter((g) => g.startsWith("/assets/"));
  expect(assets.length, `a chunk was fetched twice:\n${assets.join("\n")}`).toBe(new Set(assets).size);
};

// ── 77: the free score beside Apply ─────────────────────────────────────────

describe("77-wave3-board-data-ingest: the fit offer on a posting", () => {
  const FILE = "77-wave3-board-data-ingest.sh";
  const ENTRY = "index-Ent1a2b3.js";
  const POST = "JobPosting-Pst1a2b3.js";
  const FIT = "listing.actions.checkFit";
  // The entry names every page, so it holds the key too: a walk that followed
  // it would pass on any app. It names the posting chunk as the router does.
  const entry = `const r=()=>import("./${POST}");t("header.mainNavAriaLabel");t("${FIT}");`;
  const shell = `<html><head><script type="module" src="/assets/${ENTRY}"></script></head></html>`;
  const line = (r: Run) => r.lines.filter((l) => l.includes("a posting offers the free score against it beside Apply"));
  const base = (post: string, extra: Site = {}): Site => ({ "/": shell, [`/assets/${ENTRY}`]: entry, [`/assets/${POST}`]: post, ...extra });

  it("the key in the posting chunk itself: PASS, naming no other chunk", async () => {
    const r = await run(FILE, base(`import"./${ENTRY}";t("${FIT}");`), true);
    expect(line(r), show(r)).toEqual([`PASS  ${POST}: a posting offers the free score against it beside Apply`]);
  });

  it("the key two imports down, past the 40th of 59 imports: PASS, naming the chunk", async () => {
    const fillers = Array.from({ length: 58 }, (_, i) => `Part${i}-Fil${String(i).padStart(4, "0")}x.js`);
    const post = `import"./${ENTRY}";${fillers.map((f) => `import"./${f}";`).join("")}import"./FitWrap-Wrp1a2b3.js";`;
    const site = base(post, {
      ...Object.fromEntries(fillers.map((f) => [`/assets/${f}`, "export{};"])),
      "/assets/FitWrap-Wrp1a2b3.js": `import"./FitCheckPanel-Fit1a2b3.js";`,
      "/assets/FitCheckPanel-Fit1a2b3.js": `t("${FIT}","Check my fit, free");`,
    });
    const r = await run(FILE, site, true);
    expect(line(r), show(r)).toEqual([`PASS  ${POST}: a posting offers the free score against it beside Apply (in FitCheckPanel-Fit1a2b3.js, which the posting chunk imports, 2 imports deep)`]);
    fetchedOnce(r);
  });

  it("the key nowhere the posting reaches (only in the entry): FAIL", async () => {
    const r = await run(FILE, base(`import"./${ENTRY}";import"./A-Aaa1a2b3.js";`, { "/assets/A-Aaa1a2b3.js": `import"./B-Bbb1a2b3.js";`, "/assets/B-Bbb1a2b3.js": "export{};" }), true);
    const l = line(r);
    expect(l.length, show(r)).toBe(1);
    expect(l[0]).toMatch(new RegExp(`^FAIL  ${POST}: a posting offers the free score against it beside Apply -- in neither the posting chunk nor any chunk it imports \\(2 read, up to 3 imports deep\\)$`));
    fetchedOnce(r);
  });

  it("a 429 mid-walk stops it unread: FAIL, and nothing after it is asked for", async () => {
    const r = await run(FILE, base(`import"./A-Aaa1a2b3.js";import"./B-Bbb1a2b3.js";`, { "/assets/A-Aaa1a2b3.js": [429, "slow down"], "/assets/B-Bbb1a2b3.js": `t("${FIT}");` }), true);
    expect(line(r)[0], show(r)).toMatch(/^FAIL .*UNREAD: the walk stopped at HTTP 429 on A-Aaa1a2b3\.js, not retried/);
    expect(r.gets.filter((g) => g === "/assets/A-Aaa1a2b3.js")).toHaveLength(1);
    expect(r.gets).not.toContain("/assets/B-Bbb1a2b3.js");
  });
});

// ── 99zzzzzzz-bugs-ingest-parsers L0: the parse-refusal map ────────────────

describe("99zzzzzzz-bugs-ingest-parsers L0: the scanner's refusal map", () => {
  const FILE = "99zzzzzzz-bugs-ingest-parsers.sh";
  const ENTRY = "index-Ent1a2b3.js";
  const IDX = "Index-Idx1a2b3.js";
  const MAP = `const ni={damaged_file:{title:"homepage.toast.fileDamaged",description:"homepage.toast.fileDamagedDescription"}};`;
  const page = `<html><head><script type="module" src="/assets/${ENTRY}"></script><link rel="modulepreload" href="/assets/${IDX}"></head></html>`;
  // The entry holds the key too (it names every page): the walk never follows it.
  const base = (idx: string, extra: Site = {}): Site => ({ "/resume-checker": page, [`/assets/${ENTRY}`]: `${MAP}const m=["assets/Account-Acc1a2b3.js"];`, [`/assets/${IDX}`]: idx, ...extra });
  const l0 = (r: Run) => r.lines.filter((l) => / L0 /.test(l));

  it("the map in the scanner chunk itself: no L0 FAIL, and the chunks read name the scanner chunk", async () => {
    const r = await run(FILE, base(`import"./${ENTRY}";${MAP}`));
    expect(l0(r).filter((l) => l.startsWith("FAIL")).filter((l) => /scanner chunk/.test(l)), show(r)).toEqual([]);
    expect(r.out).not.toMatch(/refusal map in /);
  });

  it("the map two imports down: no L0 FAIL for it, and the L0 line names the chunk that holds it", async () => {
    const r = await run(FILE, base(`import{a}from"./${ENTRY}";import{p}from"./parse-glue-Glu1a2b3.js";`, {
      "/assets/parse-glue-Glu1a2b3.js": `import{c}from"./parse-failure-copy-Pfc1a2b3.js";`,
      "/assets/parse-failure-copy-Pfc1a2b3.js": MAP,
    }));
    expect(l0(r).filter((l) => /scanner chunk/.test(l) && l.startsWith("FAIL")), show(r)).toEqual([]);
    // The reader is not served here, so L0 FAILs for it and prints no INFO
    // list; R1 and R2 then judge (INFO: not published) the chunk the walk found.
    expect(r.lines.some((l) => /^INFO  R1 S14X-183 the scanner chunk Index-Idx1a2b3\.js \(its refusal map in parse-failure-copy-Pfc1a2b3\.js, which it imports, 2 imports deep\) maps /.test(l)), show(r)).toBe(true);
    fetchedOnce(r);
  });

  it("the map nowhere the scanner reaches (only in the entry): L0 FAILs, as before", async () => {
    const r = await run(FILE, base(`import"./${ENTRY}";import"./a-Aaa1a2b3.js";`, { "/assets/a-Aaa1a2b3.js": `import"./b-Bbb1a2b3.js";`, "/assets/b-Bbb1a2b3.js": "export{};" }));
    expect(l0(r), show(r)).toContain(`FAIL  L0 the scanner chunk ${IDX} holds no parse-refusal map (homepage.toast.fileDamaged): the bundle layout moved, so R1 and R2 cannot be judged`);
    expect(r.lines.some((l) => /^(PASS|FAIL|INFO) {2}R[12] /.test(l)), show(r)).toBe(false);
    fetchedOnce(r);
  });

  it("a 429 mid-walk stops it unread: L0 FAILs saying so, and nothing after it is asked for", async () => {
    const r = await run(FILE, base(`import"./a-Aaa1a2b3.js";import"./b-Bbb1a2b3.js";`, { "/assets/a-Aaa1a2b3.js": [429, ""], "/assets/b-Bbb1a2b3.js": MAP }));
    expect(l0(r), show(r)).toContain(`FAIL  L0 the scanner chunk ${IDX} holds no parse-refusal map (homepage.toast.fileDamaged) (UNREAD: the walk of its imports stopped at HTTP 429 on a-Aaa1a2b3.js after 1 reads, not retried): the bundle layout moved, so R1 and R2 cannot be judged`);
    expect(r.gets.filter((g) => g === "/assets/a-Aaa1a2b3.js")).toHaveLength(1);
    expect(r.gets).not.toContain("/assets/b-Bbb1a2b3.js");
  });
});

// ── 99zzzzzzz-bugs-account Q1: the Agent page's panels ─────────────────────

describe("99zzzzzzz-bugs-account Q1: the agent panels", () => {
  const FILE = "99zzzzzzz-bugs-account.sh";
  const ENTRY = "index-Ent1a2b3.js";
  const AGT = "Agent-Agt1a2b3.js";
  const PANELS = 't("applyProfile.title","Profile");t("accountView.queueRetired");t("accountView.agentProfileRetired");';
  const home = `<html><head><script type="module" src="/assets/${ENTRY}"></script></head></html>`;
  // The entry holds the key too (it names every page): the walk never follows it.
  const base = (agent: string, extra: Site = {}): Site => ({
    "/": home,
    [`/assets/${ENTRY}`]: `const m=["assets/Account-Acc1a2b3.js","assets/${AGT}"];${PANELS}`,
    "/assets/Account-Acc1a2b3.js": 'e.functions.invoke("get-account-data",{});',
    [`/assets/${AGT}`]: agent,
    ...extra,
  });
  const q = (r: Run) => r.lines.filter((l) => / Q[12] /.test(l));

  it("the panels in the Agent chunk itself: no Q1 layout FAIL, and the marks name the Agent chunk", async () => {
    const r = await run(FILE, base(`import"./${ENTRY}";${PANELS}`));
    expect(q(r).filter((l) => l.startsWith("FAIL")), show(r)).toEqual([]);
    expect(q(r), show(r)).toContain(`PASS  Q1 S14X-165 leftover packets read not sent, the agent is switched off (${AGT})`);
    expect(q(r), show(r)).toContain(`PASS  Q2 S14X-199 the agent settings tab shows what is stored and deletes it, with no CV upload while the agent is off (${AGT})`);
  });

  it("the panels two imports down: PASS naming that chunk; a mark in a sibling chunk is found and named too", async () => {
    const r = await run(FILE, base(`import"./${ENTRY}";import"./AgentShell-Shl1a2b3.js";import"./rb-en_ns_agentQueue-Que1a2b3.js";`, {
      "/assets/AgentShell-Shl1a2b3.js": 'import"./AgentPanels-Pan1a2b3.js";',
      "/assets/AgentPanels-Pan1a2b3.js": 't("applyProfile.title","Profile");t("accountView.agentProfileRetired");',
      "/assets/rb-en_ns_agentQueue-Que1a2b3.js": 't("accountView.queueRetired","Not sent");',
    }));
    expect(q(r).filter((l) => l.startsWith("FAIL")), show(r)).toEqual([]);
    expect(q(r), show(r)).toContain("PASS  Q2 S14X-199 the agent settings tab shows what is stored and deletes it, with no CV upload while the agent is off (AgentPanels-Pan1a2b3.js)");
    expect(q(r), show(r)).toContain("PASS  Q1 S14X-165 leftover packets read not sent, the agent is switched off (rb-en_ns_agentQueue-Que1a2b3.js, which the Agent page imports)");
    fetchedOnce(r);
  });

  it("the panels nowhere the Agent page reaches (only in the entry): the Q1 layout line FAILs, as before", async () => {
    const r = await run(FILE, base(`import"./${ENTRY}";import"./a-Aaa1a2b3.js";`, { "/assets/a-Aaa1a2b3.js": 'import"./b-Bbb1a2b3.js";', "/assets/b-Bbb1a2b3.js": "export{};" }));
    expect(q(r), show(r)).toEqual([`FAIL  Q1 no chunk the Agent page (${AGT}) imports carries applyProfile.title: the bundle layout moved, so the agent panels cannot be judged`]);
    fetchedOnce(r);
  });

  it("a panel mark nowhere the Agent page reaches, once the rest are published: its line FAILs", async () => {
    const r = await run(FILE, base(`import"./${ENTRY}";t("applyProfile.title");t("accountView.agentProfileRetired");`));
    expect(q(r).find((l) => l.startsWith("FAIL  Q1 ")), show(r)).toMatch(/^FAIL  Q1 S14X-165 .*: missing from Agent-Agt1a2b3\.js and every chunk the Agent page imports, up to 3 deep, though 1 of the lane's marks are published$/);
  });

  it("a 429 mid-walk stops it unread: Q1 FAILs saying so, and nothing after it is asked for", async () => {
    const r = await run(FILE, base(`import"./a-Aaa1a2b3.js";import"./b-Bbb1a2b3.js";`, { "/assets/a-Aaa1a2b3.js": [429, ""], "/assets/b-Bbb1a2b3.js": PANELS }));
    expect(q(r), show(r)).toEqual([`FAIL  Q1 no chunk the Agent page (${AGT}) imports carries applyProfile.title: the bundle layout moved, so the agent panels cannot be judged (UNREAD: the walk of its imports stopped at HTTP 429 on a-Aaa1a2b3.js after 1 reads, not retried)`]);
    expect(r.gets).not.toContain("/assets/b-Bbb1a2b3.js");
  });
});
