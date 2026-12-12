// @vitest-environment node
//
// Node, not jsdom: this file runs each verify section in bash, with a fake
// curl, fetch, git and npx, through child_process.
/**
 * EVERY VERIFY SECTION THE FIX-1119 SHIP ADDS CAN FAIL WHAT IT CLAIMS, AND
 * NONE OF THEM WRITES.
 *
 * The ship branch fix/1129-ship merges nineteen lanes of the bug reconcile of
 * 2026-11-19, and each lane added a section
 * scripts/verify-deploy.d/99zzzzzzz-fix1119-<lane>.sh. A section that cannot
 * print FAIL proves nothing after the deploy. Each one is run here, in bash,
 * against a stub that answers what production answers when the lane did not
 * land: main's build of a function, or main's text in a chunk or a reader.
 * For each section:
 *   - the old answer prints FAIL on the line that holds the lane's claim;
 *   - the ship's own answer (the build this checkout stamps, the lane's text)
 *     PASSes that same line, so the FAIL is the claim's and not the stub's;
 *   - every request is a GET, a HEAD or an OPTIONS, except the one POST of
 *     exactly {} to save-lead that the scan-server section makes (answered
 *     before the body is read: 410 on the lane's build, 400 at the address
 *     check on main's); git is never asked to fetch or to write; the key is
 *     never printed.
 * The sections sort where their names say: after every 99zzzzzzz-bugs-
 * section and before 99zzzzzzzz-board-103, with the fix1121 section in its
 * rung's place (after every section on its rung or below, before every one a
 * rung higher, such as round 2's 99zzzzzzzzzzzz-fix1122-connector-r2), in
 * byte order, in en-US order and in bash's own glob order. No section names
 * a build above the one this checkout stamps on that function.
 *
 * Where a section reads an all-old production as "not pasted yet" (INFO) by
 * design, the old answer is the mix that section exists to catch:
 *   fit-digest, identity, payments-webhook: one function on the lane's build
 *     and another on main's (a partial paste);
 *   copy-a11y, changelog-i18n, shell, site-copy, site-shell: the lane's stage
 *     mark published while the claim's own text is still main's;
 *   data-pages: the migration's drizzle stub present while the reader still
 *     answers main's rows.
 * ops-alerts prints INFO for main's build by design (section 49 fails a
 * function that serves a build behind the checkout); the FAIL it owns from
 * outside is a preflight that names no build, and that is the stub used.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

vi.setConfig({ testTimeout: 150_000 });

const ROOT = resolve(__dirname, "../..");
const DIR = resolve(ROOT, "scripts/verify-deploy.d");
const SCRIPT = readFileSync(resolve(ROOT, "scripts/verify-deploy.sh"), "utf8");
/** J, R, MC, probe, title and build_ge: the helpers verify-deploy.sh defines before it sources a section. */
const HELPERS = (() => {
  const start = SCRIPT.indexOf("\nJ() {");
  const ge = /^build_ge\(\) \{[\s\S]*?^\}$/m.exec(SCRIPT);
  return start >= 0 && ge && ge.index > start ? SCRIPT.slice(start + 1, ge.index + ge[0].length) : "";
})();
const KEY = "pk_test_SECRET_marker_f1119";
const P = "https://p\\.supabase\\.co";
const S = "https://site\\.test";
const REAL_GIT = (() => {
  try { return execFileSync("which", ["git"], { encoding: "utf8" }).trim() || "/usr/bin/git"; } catch { return "/usr/bin/git"; }
})();

const LANES = [
  "changelog-i18n", "ci-tooling", "company-facts", "copy-a11y", "data-pages", "db-guards", "fit-digest",
  "identity", "money", "names-gate", "ops-alarm", "ops-alerts", "payments-webhook", "scan-report",
  "scan-server", "shell", "shortlist", "site-copy", "site-shell",
] as const;
type Lane = (typeof LANES)[number];
/** The fix1119 sections an earlier merge already put on main: not this ship's. */
const EARLIER = ["account", "board-ui", "free-scan-page", "home-scan", "paid-results", "payments-delivery"];
const fileOf = (lane: string) => `99zzzzzzz-fix1119-${lane}.sh`;

/**
 * A section's rung: the count of z's after its "99" (-1 off the ladder). A
 * section meant to read after the others does so by its rung, so a later
 * round's section, a rung higher, reads after the fix1121 one: pinning
 * fix1121 as the LAST name went red the day fix/1122-connector-r2 added
 * 99zzzzzzzzzzzz-fix1122-connector-r2.sh, with nothing judged changed.
 */
const rungOf = (name: string): number => /^99(z*)-/.exec(name)?.[1].length ?? -1;
const FIX1121 = "99zzzzzzzzzzz-fix1121-connector-errors.sh";
/** The names in `sorted` out of place around `name`: on its rung or below yet after it, or a rung higher yet before it. */
function outOfRung(sorted: readonly string[], name: string): string[] {
  const at = sorted.indexOf(name);
  if (at < 0) return [`${name} is not among the sections`];
  return sorted.filter((other, i) => other !== name && (rungOf(other) > rungOf(name)) !== (i > at));
}

type Route = { match: string; status?: number; headers?: Record<string, string>; body?: string };
type Run = { lines: string[]; calls: string[]; out: string };

// ── the fakes ───────────────────────────────────────────────────────────────

/** curl: answers from VD_ROUTES by "METHOD URL", logs every call to VD_CALLS, never touches the network. */
const FAKE_CURL = String.raw`#!/usr/bin/env node
const fs = require("fs");
const a = process.argv.slice(2);
let method = null, url = "", D = null, o = null, data = null, w = null, head = false;
const hs = [];
const SKIP = new Set(["-m", "-A", "--max-time", "--connect-timeout", "-e", "--retry", "--user-agent"]);
for (let i = 0; i < a.length; i++) {
  const x = a[i];
  if (x === "-X" || x === "--request") method = a[++i];
  else if (x === "-D" || x === "--dump-header") D = a[++i];
  else if (x === "-o" || x === "--output") o = a[++i];
  else if (x === "-d" || x === "--data" || x === "--data-raw" || x === "--data-binary") data = a[++i];
  else if (x === "-H" || x === "--header") hs.push(a[++i]);
  else if (x === "-w" || x === "--write-out") w = a[++i];
  else if (x === "-I" || x === "--head") head = true;
  else if (SKIP.has(x)) i++;
  else if (/^https?:/.test(x)) url = x;
}
if (!method) method = head ? "HEAD" : data !== null ? "POST" : "GET";
fs.appendFileSync(process.env.VD_CALLS, "curl\t" + method + " " + url + (data !== null ? "\tDATA:" + data : "") + "\theaders:" + hs.join("|") + "\n");
const routes = JSON.parse(fs.readFileSync(process.env.VD_ROUTES, "utf8"));
const r = routes.find((x) => new RegExp(x.match).test(method + " " + url));
const wout = (st) => (w === null ? "" : w.split("\\n").join("\n").split("%{http_code}").join(String(st)));
if (!r) { process.stdout.write(wout("000")); process.exit(28); }
const st = r.status ?? 200;
const hdr = "HTTP/2 " + st + "\r\n" + Object.entries(r.headers || {}).map(([k, v]) => k + ": " + v + "\r\n").join("") + "\r\n";
let out = "";
if (D === "-") out += hdr; else if (D) fs.writeFileSync(D, hdr);
const body = method === "HEAD" ? "" : (r.body ?? "");
if (o && o !== "/dev/null") fs.writeFileSync(o, body); else if (!o) out += body;
process.stdout.write(out + wout(st));
`;

/** fetch, preloaded into every node the section starts: the same routes, the same log. */
const FAKE_FETCH = String.raw`const fs = require("fs");
globalThis.fetch = async (input, init = {}) => {
  const url = String(input && input.url ? input.url : input);
  const method = String((init && init.method) || "GET").toUpperCase();
  const body = init && init.body != null ? "\tDATA:" + String(init.body) : "";
  fs.appendFileSync(process.env.VD_CALLS, "fetch\t" + method + " " + url + body + "\n");
  const routes = JSON.parse(fs.readFileSync(process.env.VD_ROUTES, "utf8"));
  const r = routes.find((x) => new RegExp(x.match).test(method + " " + url));
  if (!r) throw new TypeError("fetch failed: the test answers no " + method + " " + url);
  return new Response(method === "HEAD" ? null : (r.body ?? ""), { status: r.status ?? 200, headers: r.headers || {} });
};
`;

/** git: reads go to the real git; a fetch or any write is refused and logged. */
const FAKE_GIT = (real: string) => `#!/bin/sh
sub=""; skip=0
for a in "$@"; do
  if [ "$skip" = 1 ]; then skip=0; continue; fi
  case "$a" in -C|-c|--git-dir|--work-tree) skip=1;; -*) ;; *) sub=$a; break;; esac
done
case "$sub" in
  rev-parse|log|show|cat-file|merge-base|diff|status|grep|ls-files|ls-tree|rev-list|merge-tree|for-each-ref|name-rev|describe|symbolic-ref|show-ref|version|blame)
    exec "${real}" "$@";;
  *) printf 'git-refused\\t%s\\n' "$*" >> "$VD_CALLS"; exit 1;;
esac
`;

/** npx: the ci-tooling section's suite run, answered green without starting a second vitest. */
const FAKE_NPX = String.raw`#!/usr/bin/env node
const fs = require("fs");
const a = process.argv.slice(2);
fs.appendFileSync(process.env.VD_CALLS, "npx\t" + a.join(" ") + "\n");
const of = (a.find((x) => x.startsWith("--outputFile=")) || "").slice("--outputFile=".length);
const files = a.filter((x) => /\.test\.tsx?$/.test(x));
if (of) fs.writeFileSync(of, JSON.stringify({ numPassedTests: files.length * 2, numFailedTests: 0, testResults: files.map((f) => ({ name: f, status: "passed" })) }));
`;

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

const SCRATCH = mkdtempSync(join(tmpdir(), "vdf1119-fx-"));
dirs.push(SCRATCH);
const DRIZZLE_EMPTY = join(SCRATCH, "drizzle-empty");
const DRIZZLE_TREND = join(SCRATCH, "drizzle-trend");
mkdirSync(DRIZZLE_EMPTY);
mkdirSync(DRIZZLE_TREND);
writeFileSync(join(DRIZZLE_TREND, "0001_trending_fields_compare_two_settled_weeks.sql"), "-- a stub Lovable wrote for the applied migration\n");

function run(lane: Lane, routes: Route[], env: Record<string, string> = {}): Run {
  const section = readFileSync(join(DIR, fileOf(lane)), "utf8");
  const dir = mkdtempSync(join(tmpdir(), "vdf1119-"));
  dirs.push(dir);
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const put = (name: string, body: string) => { writeFileSync(join(bin, name), body); chmodSync(join(bin, name), 0o755); };
  put("curl", FAKE_CURL);
  put("npx", FAKE_NPX);
  put("git", FAKE_GIT(REAL_GIT));
  writeFileSync(join(dir, "fetch.cjs"), FAKE_FETCH);
  writeFileSync(join(dir, "routes.json"), JSON.stringify(routes));
  writeFileSync(join(dir, "calls.log"), "");
  const prelude = `set -u\nK=${KEY}; B=https://p.supabase.co; SITE=https://site.test; UA=ua\n${HELPERS}\n`;
  writeFileSync(join(dir, "run.sh"), prelude + section.split("/tmp/").join(`${dir}/`));
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_") && k !== "NODE_OPTIONS"));
  const full: NodeJS.ProcessEnv = {
    ...inherited,
    PATH: `${bin}:${dirname(process.execPath)}:${process.env.PATH ?? ""}`,
    // No heavy.sh gate and no user config: the section runs on this checkout alone.
    HOME: dir,
    NODE_OPTIONS: `--require "${join(dir, "fetch.cjs")}"`,
    VD_ROUTES: join(dir, "routes.json"),
    VD_CALLS: join(dir, "calls.log"),
    ...env,
  };
  let out = "";
  try {
    out = execFileSync("bash", [join(dir, "run.sh")], { cwd: ROOT, env: full, encoding: "utf8", timeout: 140_000, maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    out = String((e as { stdout?: string }).stdout ?? "");
  }
  return { lines: out.split("\n").filter(Boolean), calls: readFileSync(join(dir, "calls.log"), "utf8").split("\n").filter(Boolean), out };
}

// ── what a run said and sent ────────────────────────────────────────────────

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const said = (r: Run, verdict: "PASS" | "FAIL" | "INFO", id: string) =>
  r.lines.filter((l) => new RegExp(`^${verdict}\\s+${esc(id)}(\\s|$)`).test(l));

/** The one POST a section may send: exactly {} to save-lead, which answers before it reads a body. */
const SAVE_LEAD_PROBE = /^curl\tPOST https:\/\/p\.supabase\.co\/functions\/v1\/save-lead\tDATA:\{\}\t/;
function writes(calls: string[]): string[] {
  return calls.filter((c) => {
    if (c.startsWith("npx\t")) return false;
    // The deploy ledger fetches origin/main before it reads; the fake refuses it, so no ref moves.
    if (c.startsWith("git-refused\t")) return !/^git-refused\tfetch( |$)/.test(c);
    const m = /^(?:curl|fetch)\t([A-Z]+) /.exec(c);
    if (!m) return true;
    if (["GET", "HEAD", "OPTIONS"].includes(m[1])) return false;
    return !SAVE_LEAD_PROBE.test(c);
  });
}

// ── the stubs ───────────────────────────────────────────────────────────────

const opt = (fn: string, build: string | null): Route => ({
  match: `^OPTIONS ${P}/functions/v1/${fn}$`,
  headers: build ? { "access-control-allow-origin": "*", "x-fn-build": build } : { "access-control-allow-origin": "*" },
});
const rpc = (fn: string, body: unknown, status = 200): Route => ({ match: `^GET ${P}/rest/v1/rpc/${fn}(\\?.*)?$`, status, body: JSON.stringify(body) });
const table = (t: string, body: unknown, status = 200): Route => ({ match: `^GET ${P}/rest/v1/${t}\\?`, status, body: JSON.stringify(body) });
const page = (path: string, body: string, status = 200): Route => ({ match: `^GET ${S}${esc(path)}(\\?.*)?$`, status, body });
const REFUSED = { code: "42501", details: null, hint: null, message: "permission denied" };

/** The build this checkout stamps on a function: what the ship deploys. */
function shipped(fn: string): string {
  const src = readFileSync(resolve(ROOT, `supabase/functions/${fn}/index.ts`), "utf8");
  const m = new RegExp(`(?:FN_BUILD = |'x-fn-build': )["'](${esc(fn)}\\.20\\d\\d-\\d\\d-\\d\\d\\.[^"']+)["']`).exec(src);
  if (!m) throw new Error(`supabase/functions/${fn}/index.ts names no build`);
  return m[1];
}

const EIGHT = ["industryDetectionAccuracy", "dataAiIndustrySplit", "industryDetectionAccuracy8Fixes", "marketIntelligenceCards",
  "resumeTimelineAnalysis", "gatedKeywordGap", "phraseAwareKeywordMatching", "roleLockDetection"];
function changelog(translated: number): Route[] {
  const entries = (title: (k: string, i: number) => string) =>
    "const c={" + EIGHT.map((k, i) => `${k}:{title:${JSON.stringify(title(k, i))},description:"d"}`).join(",") + "};export{c as changelogEntries};";
  return [
    page("/", '<script type="module" src="/assets/index-Cl0gI18n.js"></script>'),
    page("/assets/index-Cl0gI18n.js", 'const l={de:()=>import("./de-Ab12Cd34.js"),en:()=>import("./en-Ef56Gh78.js")};'),
    page("/assets/de-Ab12Cd34.js", entries((k, i) => (i < translated ? `Der Eintrag ${i + 1} auf Deutsch` : `The ${k} entry, in English`))),
    page("/assets/en-Ef56Gh78.js", entries((k) => `The ${k} entry, in English`)),
  ];
}

function copyA11y(coachNamed: boolean): Route[] {
  const fkr = [
    's.jsx("textarea",{placeholder:t("freeResults.posting.placeholder"),"aria-label":t("freeResults.posting.label"),rows:6});',
    `s.jsx("textarea",{placeholder:t("interviewCoach.answerPlaceholder")${coachNamed ? ',"aria-label":t("interviewCoach.answerLabel")' : ""},rows:4});`,
    's.jsx("input",{placeholder:t("accountPage.namePlaceholder"),"aria-label":t("accountPage.nameLabel")});',
  ].join("");
  return [
    page("/resume-checker", '<link rel="modulepreload" href="/assets/Index-Ca11y0Ix.js">'),
    page("/assets/Index-Ca11y0Ix.js", 'const R=()=>import("./FreeKeywordResults-Ca11yFkr.js");'),
    page("/assets/FreeKeywordResults-Ca11yFkr.js", fkr),
  ];
}

function trending(settled: boolean): Route[] {
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 4)).toISOString();
  const rows = [{ category: "Engineering", this_week: 120, last_week: 100 }, { category: "Sales", this_week: 40, last_week: 50 }];
  return [rpc("get_trending_categories", settled ? rows.map((r) => ({ ...r, window_end: end })) : rows)];
}

const FX = JSON.parse(readFileSync(resolve(ROOT, "src/test/fixtures/path-named-boards-2026-11-18.json"), "utf8")) as { boards: { name: string }[] };
function namesGate(name: string, title: string): Route[] {
  const p = "/jobs/company/vd-test-board";
  return [
    page("/prerender-ledger.json", JSON.stringify({ builtAt: "2026-11-20T06:00:00.000Z", companies: { [p]: { name } } })),
    page("/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?><urlset><url><loc>https://site.test${p}</loc></url></urlset>`),
    page(p, `<!doctype html><html><head><title>${title}</title></head><body></body></html>`),
  ];
}

const WEBHOOK_OLD: Record<string, string> = {
  "stripe-webhook": "stripe-webhook.2026-11-12.1",
  "verify-product-purchase": "verify-product-purchase.2026-11-12.1",
  "create-product-checkout": "create-product-checkout.2026-11-18.2",
  "create-checkout": "create-checkout.2026-11-12.1",
};
function webhook(onLane: string[]): Route[] {
  return [
    ...Object.entries(WEBHOOK_OLD).map(([fn, old]) => opt(fn, onLane.includes(fn) ? shipped(fn) : old)),
    rpc("payment_revoke", REFUSED, 401), rpc("payment_revoke_credits", REFUSED, 401), rpc("log_webhook_event", REFUSED, 401),
  ];
}

function shell(flag: boolean): Route[] {
  const notFound = 'import n from"./NotFound-Sh0NfAbc.js";export default function P(){return n()}';
  return [
    page("/", '<script type="module" src="/assets/index-Sh0EntrY.js"></script>'),
    page("/assets/index-Sh0EntrY.js",
      'const a=()=>import("./AtsVendorGuide-Sh0AtsVg.js"),b=()=>import("./GuideArticle-Sh0GdArt.js"),c=()=>import("./IndustryKeywordsEs-Sh0IndEs.js");' +
      `h(r,{future:{v7_relativeSplatPath:!0${flag ? ",v7_startTransition:!0" : ""}}});`),
    page("/assets/AtsVendorGuide-Sh0AtsVg.js", notFound),
    page("/assets/GuideArticle-Sh0GdArt.js", notFound),
    page("/assets/IndustryKeywordsEs-Sh0IndEs.js", notFound),
  ];
}

function siteCopy(cv: boolean): Route[] {
  const LOC = ["en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
  const chunk = (l: string) => `${l}-Sc0${l.replace("-", "")}.js`;
  const map = "{" + LOC.map((l) => `${l.includes("-") ? JSON.stringify(l) : l}:()=>p(()=>import("./${chunk(l)}"))`).join(",") + "}";
  const entry = 'import"./rb-en_all-Sc0EnAll.js";import"./rb-en_ns_jobsPage-Sc0EnJob.js";' +
    'const r=[()=>import("./Success-Sc0Succs.js"),()=>import("./EntryLevelIndex-Sc0EntLv.js"),()=>import("./Jobs-Sc0JobsP.js"),' +
    '()=>import("./Index-Sc0Index.js"),()=>import("./AtsVendorGuide-Sc0AtsVg.js"),()=>import("./GuideArticle-Sc0GdArt.js")];const L=' + map + ";";
  const locale = (l: string) =>
    l === "en-GB" ? `const e={entryLevelIndex:{a:"b"},freeResults:{live:${JSON.stringify(cv ? "Live openings matching this CV" : "Live openings matching this resume")}}};export{e as default};`
      : l === "de" ? 'const e={entryLevelIndex:{a:"b"},agentConnect:{pickerHeading:"Welchen Agenten nutzt du?"}};export{e as default};'
        : 'const e={entryLevelIndex:{a:"b"}};export{e as default};';
  return [
    page("/", '<script type="module" src="/assets/index-Sc0EntrY.js"></script>'),
    page("/assets/index-Sc0EntrY.js", entry),
    page("/assets/rb-en_all-Sc0EnAll.js", 'const e={agentConnect:{pickerHeading:"Which agent do you use?"}};export{e as default};'),
    page("/assets/rb-en_ns_jobsPage-Sc0EnJob.js", 'const e={jobsPage:{x:"y"}};export{e as default};'),
    page("/assets/Success-Sc0Succs.js", 'u(t("resumeRecovery.title"));v({"aria-label":t("resumeRecovery.removeFile")});'),
    page("/assets/EntryLevelIndex-Sc0EntLv.js", 'h("Ranked by the largest early-career share");'),
    page("/assets/Jobs-Sc0JobsP.js", "export const J=1;"),
    page("/assets/Index-Sc0Index.js", "export const I=1;"),
    page("/assets/AtsVendorGuide-Sc0AtsVg.js", "export const A=1;"),
    page("/assets/GuideArticle-Sc0GdArt.js", 'import{g as a}from"./guides-Sc0Guides.js";export const G=a;'),
    page("/assets/guides-Sc0Guides.js", "export const g=[];"),
    ...LOC.map((l) => page(`/assets/${chunk(l)}`, locale(l))),
  ];
}

function siteShell(guardNew: boolean): Route[] {
  const guard = guardNew
    ? 'function withClock(p){return Promise.race([p,new Promise((r)=>setTimeout(()=>r("timeout"),8e3))])}function askGuard(){return invoke("auth-signed-in")}'
    : 'function askGuard(){return invoke("auth-signed-in")}';
  const boundary = 'function Rb(){const{pathname:a,search:b}=useLocation();useEffect(()=>{addEventListener("popstate",f)});return jsx(Eb,{resetKey:a+b+n,source:"page"})}';
  const call = guardNew ? "const w=withClock(askGuard());" : "const w=askGuard();";
  return [
    page("/", '<script type="module" src="/assets/index-Ss0EntrY.js"></script>'),
    page("/assets/index-Ss0EntrY.js", guard + boundary + call),
  ];
}

// ── the cases ───────────────────────────────────────────────────────────────

type Case = {
  lane: Lane;
  /** What production answers when the lane did not land. */
  old: string;
  oldRoutes: () => Route[];
  /** The lines that must FAIL on the old answer and PASS on the ship's. */
  ids: string[];
  shipRoutes: () => Route[];
  env?: Record<string, string>;
};

const HEAD = execFileSync(REAL_GIT, ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();

const CASES: Case[] = [
  {
    lane: "changelog-i18n", ids: ["NEW-COPY-I18N-01"],
    old: "a German changelog with one of the eight titles translated and seven still in English",
    oldRoutes: () => changelog(1), shipRoutes: () => changelog(8),
  },
  {
    lane: "ci-tooling", ids: ["B1"],
    old: "a site that answers /build.json with its app page",
    oldRoutes: () => [page("/build.json", "<!doctype html><html><body><div id=root></div></body></html>")],
    shipRoutes: () => [page("/build.json", JSON.stringify({ sha: HEAD, source: "git" }))],
  },
  {
    lane: "company-facts", ids: ["F1"],
    old: "get_company_financials answering U-Haul's figures with no loaded_at",
    oldRoutes: () => [rpc("get_company_financials", { ticker: "UHAL", revenue_usd: 5_000_000_000 }), rpc("client_callable_census", { allowlisted: 12, allowlisted_not_callable: [] })],
    shipRoutes: () => [rpc("get_company_financials", { ticker: "UHAL", revenue_usd: 5_000_000_000, loaded_at: "2026-11-20" }), rpc("client_callable_census", { allowlisted: 12, allowlisted_not_callable: [] })],
  },
  {
    lane: "copy-a11y", ids: ["SH-07"],
    old: "the report chunk published with the interview coach's answer box still unnamed",
    oldRoutes: () => copyA11y(false), shipRoutes: () => copyA11y(true),
  },
  {
    lane: "data-pages", ids: ["T1 DS-1.29"],
    old: "the trending migration's drizzle stub present while get_trending_categories answers rows with no window_end",
    oldRoutes: () => trending(false), shipRoutes: () => trending(true),
    env: { VDFDP_DRIZZLE: DRIZZLE_TREND },
  },
  {
    lane: "db-guards", ids: ["D1"],
    old: "ab_test_events answering a stranger 200 with no row",
    oldRoutes: () => [table("ab_test_events", []), table("user_applications", REFUSED, 401)],
    shipRoutes: () => [table("ab_test_events", REFUSED, 401), table("user_applications", REFUSED, 401)],
  },
  {
    lane: "fit-digest", ids: ["B application-fit"],
    old: "job-fit on the lane's build and application-fit on main's",
    oldRoutes: () => [opt("job-fit", shipped("job-fit")), opt("application-fit", "application-fit.2026-11-09.1")],
    shipRoutes: () => [opt("job-fit", shipped("job-fit")), opt("application-fit", shipped("application-fit"))],
  },
  {
    lane: "identity", ids: ["B affiliate-account"],
    old: "company-claim on the lane's build and affiliate-account on main's",
    oldRoutes: () => [opt("affiliate-account", "affiliate-account.2026-11-12.2"), opt("company-claim", shipped("company-claim")), table("api_key_agent_mints", REFUSED, 401)],
    shipRoutes: () => [opt("affiliate-account", shipped("affiliate-account")), opt("company-claim", shipped("company-claim")), table("api_key_agent_mints", REFUSED, 401)],
  },
  {
    lane: "money", ids: ["B"],
    old: "create-checkout on main's build",
    oldRoutes: () => [opt("create-checkout", "create-checkout.2026-11-12.1"), table("analysis_run_leases", REFUSED, 401), table("pro_grants", REFUSED, 401)],
    shipRoutes: () => [opt("create-checkout", shipped("create-checkout")), table("analysis_run_leases", REFUSED, 401), table("pro_grants", REFUSED, 401)],
  },
  {
    lane: "names-gate", ids: ["NG2"],
    old: "the published ledger naming a sitemap company page by a file path",
    oldRoutes: () => namesGate(FX.boards[0].name, `${FX.boards[0].name} jobs`),
    shipRoutes: () => namesGate("Hutson Inc", "Hutson Inc jobs"),
  },
  {
    lane: "ops-alarm", ids: ["B"],
    old: "check-error-spikes on main's build",
    oldRoutes: () => [opt("check-error-spikes", "check-error-spikes.2026-11-12.1")],
    shipRoutes: () => [opt("check-error-spikes", shipped("check-error-spikes"))],
  },
  {
    lane: "ops-alerts", ids: ["B1"],
    old: "a scan-heartbeat preflight that names no build",
    oldRoutes: () => [opt("scan-heartbeat", null)],
    shipRoutes: () => [opt("scan-heartbeat", shipped("scan-heartbeat"))],
  },
  {
    lane: "payments-webhook", ids: ["B2 verify-product-purchase", "B3 create-product-checkout", "B4 create-checkout"],
    old: "stripe-webhook on the lane's build and the other three on main's",
    oldRoutes: () => webhook(["stripe-webhook"]),
    shipRoutes: () => webhook(Object.keys(WEBHOOK_OLD)),
    env: { VDFPW_DRIZZLE: DRIZZLE_EMPTY },
  },
  {
    lane: "scan-report", ids: ["B generate-ats-defense"],
    old: "generate-ats-defense on main's build",
    oldRoutes: () => [opt("generate-ats-defense", "generate-ats-defense.2026-11-12.1")],
    shipRoutes: () => [opt("generate-ats-defense", shipped("generate-ats-defense"))],
  },
  {
    lane: "scan-server", ids: ["B", "P"],
    old: "save-lead on main's build, answering a POST of {} 400 at its address check",
    oldRoutes: () => [opt("save-lead", "save-lead.2026-11-12.1"), { match: `^POST ${P}/functions/v1/save-lead$`, status: 400, body: '{"error":"A valid email is required"}' }],
    shipRoutes: () => [opt("save-lead", shipped("save-lead")), { match: `^POST ${P}/functions/v1/save-lead$`, status: 410, headers: { "x-fn-build": shipped("save-lead") }, body: '{"error":"retired"}' }],
  },
  {
    lane: "shell", ids: ["SH-01"],
    old: "the three pages published with the entry still passing the router no v7_startTransition",
    oldRoutes: () => shell(false), shipRoutes: () => shell(true),
  },
  {
    lane: "shortlist", ids: ["F1"],
    old: "shortlist-evaluate on main's build",
    oldRoutes: () => [opt("shortlist-evaluate", "shortlist-evaluate.2026-11-13.1")],
    shipRoutes: () => [opt("shortlist-evaluate", shipped("shortlist-evaluate"))],
  },
  {
    lane: "site-copy", ids: ["L1"],
    old: "three of the lane's marks published while the en-GB chunk still says resume",
    oldRoutes: () => siteCopy(false), shipRoutes: () => siteCopy(true),
  },
  {
    lane: "site-shell", ids: ["SS2"],
    old: "the route boundary published while the auth-signed-in call still has no clock beside it",
    oldRoutes: () => siteShell(false), shipRoutes: () => siteShell(true),
  },
];

// ── the tests ───────────────────────────────────────────────────────────────

describe("the fix-1119 ship's verify sections", () => {
  it("has the helpers a section calls, and one case for each section the ship adds", () => {
    expect(HELPERS).toMatch(/^J\(\) \{/);
    expect(HELPERS).toMatch(/^probe\(\) \{/m);
    expect(HELPERS).toMatch(/^build_ge\(\) \{/m);
    expect(CASES.map((c) => c.lane)).toEqual([...LANES]);
    for (const lane of LANES) expect(existsSync(join(DIR, fileOf(lane))), fileOf(lane)).toBe(true);
    // A fix1119 section added later without a case here fails this line.
    const present = readdirSync(DIR).filter((f) => /^99zzzzzzz-fix1119-.*\.sh$/.test(f)).map((f) => f.slice("99zzzzzzz-fix1119-".length, -3));
    expect(present.filter((l) => !(LANES as readonly string[]).includes(l) && !EARLIER.includes(l))).toEqual([]);
  });

  for (const c of CASES) {
    describe(fileOf(c.lane), () => {
      it(`FAILs ${c.ids.join(", ")} on ${c.old}, sends no write and prints no key`, () => {
        const r = run(c.lane, c.oldRoutes(), c.env);
        expect(r.calls.length, `${c.lane} made no request at all:\n${r.out}`).toBeGreaterThan(0);
        for (const id of c.ids) expect(said(r, "FAIL", id), `${id}\n${r.out}`).not.toEqual([]);
        expect(writes(r.calls), r.calls.join("\n")).toEqual([]);
        expect(r.out).not.toContain(KEY);
      });

      it(`PASSes ${c.ids.join(", ")} on the ship's own answer, so the FAIL is the claim's`, () => {
        const r = run(c.lane, c.shipRoutes(), c.env);
        for (const id of c.ids) {
          expect(said(r, "FAIL", id), `${id}\n${r.out}`).toEqual([]);
          expect(said(r, "PASS", id), `${id}\n${r.out}`).not.toEqual([]);
        }
        expect(writes(r.calls), r.calls.join("\n")).toEqual([]);
        expect(r.out).not.toContain(KEY);
      });
    });
  }

  it("ops-alerts reads main's build as not pasted yet (INFO), as its header says: section 49 fails that build", () => {
    const r = run("ops-alerts", [opt("scan-heartbeat", "scan-heartbeat.2026-11-12.1")]);
    expect(said(r, "INFO", "B1"), r.out).not.toEqual([]);
    expect(said(r, "FAIL", "B1"), r.out).toEqual([]);
  });

  it("the partial-paste sections read an all-old production as not pasted yet, never as a pass", () => {
    const fit = run("fit-digest", [opt("job-fit", "job-fit.2026-11-12.2"), opt("application-fit", "application-fit.2026-11-09.1")]);
    expect(said(fit, "PASS", "B job-fit"), fit.out).toEqual([]);
    expect(said(fit, "INFO", "B job-fit"), fit.out).not.toEqual([]);
    const pw = run("payments-webhook", webhook([]), { VDFPW_DRIZZLE: DRIZZLE_EMPTY });
    expect(pw.lines.filter((l) => /^PASS\s+B[1-4] /.test(l)), pw.out).toEqual([]);
    expect(pw.lines.filter((l) => /^INFO\s+B[1-4] /.test(l)), pw.out).toHaveLength(4);
  });

  it("TEETH: the write filter catches what no section may send", () => {
    expect(writes([`curl\tPOST https://p.supabase.co/rest/v1/rpc/payment_revoke\tDATA:{}\theaders:`])).toHaveLength(1);
    expect(writes([`curl\tPOST https://p.supabase.co/functions/v1/save-lead\tDATA:{"email":"a@b.co"}\theaders:`])).toHaveLength(1);
    expect(writes([`fetch\tPATCH https://p.supabase.co/rest/v1/user_applications`])).toHaveLength(1);
    expect(writes([`git-refused\tpush origin HEAD`])).toHaveLength(1);
    expect(writes([`curl\tPOST https://p.supabase.co/functions/v1/save-lead\tDATA:{}\theaders:Content-Type: application/json`])).toEqual([]);
    expect(writes([`git-refused\tfetch --quiet origin main`, `curl\tOPTIONS https://p.supabase.co/functions/v1/job-fit\theaders:`])).toEqual([]);
  });

  it("each section sorts where its name says: after every bugs section, before board-103, with the fix1121 section in its rung's place", () => {
    const names = readdirSync(DIR).filter((f) => f.endsWith(".sh"));
    const bash = (lc: string | null) => {
      const env = { ...process.env };
      if (lc) env.LC_ALL = lc;
      return execFileSync("bash", ["-c", 'for f in scripts/verify-deploy.d/*.sh; do echo "${f##*/}"; done'], { cwd: ROOT, env, encoding: "utf8" }).split("\n").filter(Boolean);
    };
    const orders: [string, string[]][] = [
      ["byte order", [...names].sort()],
      ["en-US order", [...names].sort((a, b) => a.localeCompare(b, "en-US"))],
      ["bash's glob order here", bash(null)],
      ["bash's glob order under C", bash("C")],
    ];
    for (const [what, sorted] of orders) {
      const at = (n: string) => sorted.indexOf(n);
      const lastBugs = Math.max(...sorted.filter((n) => n.startsWith("99zzzzzzz-bugs-")).map(at));
      for (const lane of LANES) {
        const i = at(fileOf(lane));
        expect(i, `${what}: ${fileOf(lane)}`).toBeGreaterThan(lastBugs);
        expect(i, `${what}: ${fileOf(lane)}`).toBeGreaterThan(at("49-deploy-ledger.sh"));
        expect(i, `${what}: ${fileOf(lane)}`).toBeLessThan(at("99zzzzzzzz-board-103.sh"));
      }
      expect(outOfRung(sorted, FIX1121), what).toEqual([]);
    }
  });

  it("TEETH: a later round's section a rung higher leaves the fix1121 section in place, and one on its rung after it does not", () => {
    const names = readdirSync(DIR).filter((f) => f.endsWith(".sh"));
    const byBytes = (list: string[]) => [...list].sort();
    expect(outOfRung(byBytes([...names, "99zzzzzzzzzzzz-fix1122-connector-r2.sh"]), FIX1121)).toEqual([]);
    expect(outOfRung(byBytes([...names, "99zzzzzzzzzzzzz-a-later-round.sh"]), FIX1121)).toEqual([]);
    expect(outOfRung(byBytes([...names, "99zzzzzzzzzzz-zz-a-later-topic.sh"]), FIX1121)).toEqual(["99zzzzzzzzzzz-zz-a-later-topic.sh"]);
    expect(outOfRung(byBytes(names.filter((n) => n !== FIX1121)), FIX1121)).toEqual([`${FIX1121} is not among the sections`]);
  });

  // Section 49 and every fix1119 B line judge a function by the build it
  // serves; a section that names a build above the one this checkout stamps
  // can never pass after the deploy, and main stays frozen.
  it("each section names no build of a function above the build this checkout stamps on it", () => {
    const stamped = (fn: string) => {
      try { return /\.(20\d\d-\d\d-\d\d)\.(\d+)$/.exec(shipped(fn)); } catch { return null; }
    };
    const above: string[] = [];
    let named = 0;
    for (const lane of LANES) {
      const text = readFileSync(join(DIR, fileOf(lane)), "utf8");
      for (const m of text.matchAll(/(?<![a-z0-9-])([a-z][a-z0-9-]*?)[:.](20\d\d-\d\d-\d\d)[:.](\d+)(?!\d)/g)) {
        const [, fn, day, n] = m;
        if (!existsSync(resolve(ROOT, `supabase/functions/${fn}/index.ts`))) continue;
        named++;
        const s = stamped(fn);
        if (!s || s[1] < day || (s[1] === day && Number(s[2]) < Number(n))) above.push(`${fileOf(lane)}: ${m[0]} (this checkout stamps ${s ? fn + s[0] : "no build"})`);
      }
    }
    expect(named).toBeGreaterThanOrEqual(10);
    expect(above).toEqual([]);
  });

  it("each section's banner names its own file and lane", () => {
    for (const lane of LANES) {
      const banner = (/^echo "== ([^"\n]*)/m.exec(readFileSync(join(DIR, fileOf(lane)), "utf8")) || [])[1] || "";
      expect(banner, fileOf(lane)).toMatch(/^99zzzzzzz[-.]/);
      expect(banner, fileOf(lane)).toContain(lane);
    }
  });
});
