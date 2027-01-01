// @vitest-environment node
//
// Node, not jsdom: this file runs the verifier section in bash, with fetch
// replaced by a fake site, through child_process.
/**
 * VERIFY SECTION 99-seo-audit-1227 CAN FAIL EVERY CLAIM IT MAKES, AND ONLY
 * READS (SEO audit 2026-12-27, docs/seo-audit-2026-12-27.md).
 *
 *   - the site as this branch bakes it prints PASS for T1, T1b, L1 and C1 and
 *     no FAIL;
 *   - the site as main served it on 2026-12-27 (the 84-character /explore
 *     title, pt_BR on the Portugal page, no trail on /vs/ and the index
 *     pages) prints FAIL for each;
 *   - a 429 stops the section with a FAIL instead of reading on;
 *   - every request is a GET with the crawler's user agent, and every line is
 *     a verdict.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

vi.setConfig({ testTimeout: 60_000 });

const ROOT = resolve(__dirname, "../..");
const SECTION = readFileSync(resolve(ROOT, "scripts/verify-deploy.d/99-seo-audit-1227.sh"), "utf8");
const SITE = "https://site.test";

type Page = { status?: number; body: string };
type Site = Record<string, Page>;

const FAKE_FETCH = `
const fs = require("fs");
globalThis.fetch = async (url, init = {}) => {
  const method = (init.method || "GET").toUpperCase();
  const ua = (init.headers && (init.headers["user-agent"] || init.headers["User-Agent"])) || "";
  fs.appendFileSync(process.env.VD_CALLS, method + " " + url + "\\t" + ua + "\\n");
  const site = JSON.parse(fs.readFileSync(process.env.VD_SITE, "utf8"));
  const r = site[url] || { status: 404, body: "<html><head><title>Not found</title></head><body></body></html>" };
  return { status: r.status ?? 200, text: async () => r.body };
};
`;

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) { try { rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ } } });

function run(site: Site): { lines: string[]; calls: string[] } {
  const dir = mkdtempSync(join(tmpdir(), "vd991227-"));
  dirs.push(dir);
  writeFileSync(join(dir, "site.json"), JSON.stringify(site));
  writeFileSync(join(dir, "calls.log"), "");
  writeFileSync(join(dir, "fetch.cjs"), FAKE_FETCH);
  writeFileSync(join(dir, "run.sh"), `set -u\nSITE=${SITE}; UA=crawler-ua\n${SECTION}`);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    VD_SITE: join(dir, "site.json"), VD_CALLS: join(dir, "calls.log"), VD991227_PACE_MS: "1",
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require ${join(dir, "fetch.cjs")}`.trim(),
  };
  let out = "";
  try { out = execFileSync("bash", [join(dir, "run.sh")], { cwd: ROOT, env, encoding: "utf8", timeout: 55_000, stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { out = String((e as { stdout?: string }).stdout ?? "") + String((e as { stderr?: string }).stderr ?? ""); }
  return { lines: out.split("\n").filter(Boolean), calls: readFileSync(join(dir, "calls.log"), "utf8").split("\n").filter(Boolean) };
}

const crumbsLd = (path: string) => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` }, { "@type": "ListItem", position: 2, name: "Here", item: `${SITE}${path}` }] })}</script>`;
const trail = `<nav class="text-xs text-muted-foreground mb-4"><a href="/" class="hover:text-foreground">Home</a> / <span class="text-foreground">Here</span></nav>`;
const doc = (o: { title: string; og?: string; ld?: string; body?: string; robots?: string }) =>
  `<!doctype html><html lang="en"><head><title>${o.title}</title><meta name="robots" content="${o.robots ?? "index, follow"}" /><meta property="og:locale" content="${o.og ?? "en_US"}" />${o.ld ?? ""}<meta name="x-prerendered" content="1" /></head><body>${o.body ?? ""}<h1>Page</h1></body></html>`;

const OG = { "/pt/padroes-cv/brasil": "pt_BR", "/pt/padroes-cv/portugal": "pt_PT", "/fr/normes-cv/belgique": "fr_BE", "/de/lebenslauf-standards/schweiz": "de_CH", "/nl/cv-normen/belgie": "nl_BE" };
const TRAILED = ["/vs/teal", "/vs/jobscan", "/industries", "/guides"];

function siteAs(kind: "fixed" | "main"): Site {
  const s: Site = {};
  const put = (p: string, body: string, status = 200) => { s[`${SITE}${p}`] = { status, body }; };
  const locs = ["/", "/pricing", "/explore", "/vs/teal", "/vs/jobscan", "/industries", "/guides", "/jobs/field/sales", ...Object.keys(OG)];
  put("/sitemap.xml", `<urlset>${locs.map((p) => `<url><loc>${SITE}${p}</loc></url>`).join("")}</urlset>`);
  put("/", doc({ title: "Resume Booster — Live Jobs Straight From Employers" }));
  put("/pricing", doc({ title: "Pricing: free job search, Pro $45 a month | Resume Booster" }));
  put("/explore", doc({ title: kind === "fixed" ? "Explore Every Field on the Board — Live Counts and Roles" : "Explore Every Field on the Board — An Exact Live Count and the Roles Inside Each One" }));
  for (const [p, og] of Object.entries(OG)) put(p, doc({ title: `CV ${p}`, og: kind === "fixed" ? og : og.startsWith("pt") ? "pt_BR" : og.slice(0, 3) + og.slice(0, 2).toUpperCase() }));
  for (const p of TRAILED) put(p, doc({ title: `Page ${p}`, ld: kind === "fixed" ? crumbsLd(p) : "", body: kind === "fixed" ? trail : "" }));
  // The fallback: the homepage's head on an address with no file.
  const fallback = doc({ title: "Resume Booster — Live Jobs Straight From Employers" }).replace("</head>", `<link rel="canonical" href="${SITE}/" /></head>`);
  put("/this-address-does-not-exist-1227", fallback);
  put("/analytics", fallback);
  return s;
}

const verdict = (lines: string[], id: string) => lines.filter((l) => new RegExp(`^(PASS|FAIL|INFO)\\s+${id} `).test(l)).map((l) => l.split(/\s+/)[0]);

describe("verify section 99-seo-audit-1227", () => {
  it("passes every claim on the site this branch bakes", () => {
    const { lines } = run(siteAs("fixed"));
    for (const id of ["T1", "T1b", "L1", "C1"]) expect(verdict(lines, id), `${id}: ${lines.join("\n")}`).toEqual(["PASS"]);
    expect(lines.filter((l) => l.startsWith("FAIL"))).toEqual([]);
    expect(verdict(lines, "I1")).toEqual(["INFO", "INFO"]);
  });

  it("fails each claim on the site as main served it", () => {
    const { lines } = run(siteAs("main"));
    for (const id of ["T1", "T1b", "L1", "C1"]) expect(verdict(lines, id), `${id}: ${lines.join("\n")}`).toEqual(["FAIL"]);
  });

  it("fails C1 when a page carries the markup but shows no trail, and L1 on one wrong country", () => {
    const s = siteAs("fixed");
    s[`${SITE}/guides`] = { status: 200, body: doc({ title: "Guides", ld: crumbsLd("/guides") }) };
    s[`${SITE}/nl/cv-normen/belgie`] = { status: 200, body: doc({ title: "CV be", og: "nl_NL" }) };
    const { lines } = run(s);
    expect(verdict(lines, "C1")).toEqual(["FAIL"]);
    expect(lines.find((l) => /^FAIL\s+C1 /.test(l))).toContain("/guides shows no Home trail");
    expect(verdict(lines, "L1")).toEqual(["FAIL"]);
    expect(verdict(lines, "T1")).toEqual(["PASS"]);
  });

  it("stops reading at a 429", () => {
    const s = siteAs("fixed");
    s[`${SITE}/explore`] = { status: 429, body: "slow down" };
    const { lines, calls } = run(s);
    expect(lines.some((l) => /^FAIL\s+99-1227 \/explore answered 429/.test(l))).toBe(true);
    expect(calls.length).toBe(2); // the sitemap, then /explore, and nothing after it
  });

  it("only GETs the site, with the crawler's user agent, and prints only verdicts", () => {
    const { lines, calls } = run(siteAs("fixed"));
    expect(calls.length).toBeGreaterThan(10);
    for (const c of calls) expect(c).toMatch(new RegExp(`^GET ${SITE.replace(/\./g, "\\.")}/\\S*\\tcrawler-ua$`));
    expect(lines.filter((l) => !/^(PASS|FAIL|INFO) /.test(l) && !l.startsWith("== 99-seo-audit-1227"))).toEqual([]);
  });
});
