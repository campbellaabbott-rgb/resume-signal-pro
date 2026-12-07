// @vitest-environment node
// Section 02 (scripts/verify-deploy.d/02-the-board-answers-readers.sh) reads
// one page of each /jobs kind and fails, named "CDN challenged", when
// Cloudflare answers with its challenge instead (SEO audit 2026-11-28,
// upgrade 2; /jobs* was challenged to everyone, Googlebot included, from about
// 11-27 to 12-06). This runs the section's own verdict on captures handed in
// by VD_BRD_DIR, so it never fetches anything: the challenge shape, a plain
// error, a page with no title, a missing manifest, and four good pages.
import { describe, it, expect } from "vitest";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SECTION = readFileSync("scripts/verify-deploy.d/02-the-board-answers-readers.sh", "utf8");
const BODIES = [...SECTION.matchAll(/^node -e '\n([\s\S]*?)\n'$/gm)].map((m) => m[1]);
const VERDICT = BODIES[BODIES.length - 1] ?? "";

type Page = { path: string; status: string; head: string; body: string } | null;
// Ordinary pages carry Cloudflare's precursor script (recorded 2026-12-06); that is not a challenge.
const page = (path: string, title: string): Page => ({ path, status: "200", head: "HTTP/2 200\r\nserver: cloudflare\r\ncf-ray: a1-EWR\r\n", body: `<html><head><title>${title}</title></head><body><script src="/cdn-cgi/challenge-platform/scripts/precursor/main.js?ray=a1"></script></body></html>` });
// The shape recorded on 2026-12-06 at /jobs: 403, cf-mitigated: challenge, "Just a moment..."
const challenge = (path: string): Page => ({ path, status: "403", head: "HTTP/2 403\r\ncf-mitigated: challenge\r\nserver: cloudflare\r\ncf-ray: a657cf05881fa142-EWR\r\n", body: "<!DOCTYPE html><html><head><title>Just a moment...</title></head><body><script>(function(){window._cf_chl_opt={}})();</script></body></html>" });
const GOOD: Page[] = [
  page("/jobs", "Live Job Board — 800,000+ Openings Direct From Company Career Pages"),
  page("/jobs/field/healthcare", "Healthcare & Clinical Jobs — 127,000+ Live Openings"),
  page("/jobs/company/stripe", "Stripe jobs: 182 open roles from their own hiring system"),
  page("/jobs/posting/workday/jci~wd5~JCI/WD30275571", "Territory Account Manager — JCI"),
];

let n = 0;
function run(pages: Page[]): string[] {
  const dir = mkdtempSync(join(tmpdir(), `brd${++n}-`));
  pages.forEach((p, k) => {
    if (!p) return;
    const i = k + 1;
    writeFileSync(join(dir, `p${i}`), p.path);
    writeFileSync(join(dir, `s${i}`), p.status);
    writeFileSync(join(dir, `h${i}`), p.head);
    writeFileSync(join(dir, `b${i}`), p.body);
  });
  return execFileSync(process.execPath, ["-e", VERDICT], { env: { ...process.env, VD_BRD_DIR: dir }, encoding: "utf8" }).trim().split("\n");
}

describe("section 02 can fail what it claims", () => {
  it("is found, and every line is PASS, FAIL or INFO", () => {
    expect(BODIES).toHaveLength(1); // the path chooser runs inside $(...), so only the verdict starts a line
    expect(VERDICT).toContain("CDN challenged");
    for (const l of run(GOOD)) expect(l).toMatch(/^(PASS|FAIL|INFO) {2}C[0-4] /);
  });

  it("four pages answering with their own titles pass", () => {
    expect(run(GOOD).map((l) => l.slice(0, 4))).toEqual(["PASS", "PASS", "PASS", "PASS"]);
  });

  it("a challenged page fails as CDN challenged, with its ray, never as page content", () => {
    const out = run([challenge("/jobs"), ...GOOD.slice(1)]);
    expect(out[0]).toMatch(/^FAIL {2}C1 the board \/jobs: CDN challenged \(HTTP 403, a657cf05881fa142-EWR\)/);
    expect(out.slice(1).every((l) => l.startsWith("PASS"))).toBe(true);
  });

  it("the challenge page is named even when the header is missing", () => {
    const c = challenge("/jobs/field/healthcare")!;
    const out = run([GOOD[0], { ...c, head: "HTTP/2 403\r\n" }, GOOD[2], GOOD[3]]);
    expect(out[1]).toMatch(/^FAIL {2}C2 .*CDN challenged/);
  });

  it("another status, or a 200 with no title, fails; an unchosen page is INFO, never PASS", () => {
    const out = run([{ ...GOOD[0]!, status: "502" }, { ...GOOD[1]!, body: "<html></html>" }, null, GOOD[3]]);
    expect(out[0]).toMatch(/^FAIL {2}C1 .*HTTP 502/);
    expect(out[1]).toMatch(/^FAIL {2}C2 .*no <title>/);
    expect(out[2]).toMatch(/^INFO {2}C0 a company page/);
    expect(out[3]).toMatch(/^PASS {2}C4 /);
  });
});
