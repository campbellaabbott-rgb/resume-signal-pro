/**
 * SEO + GEO ROUND 51: A DOTTED COMPANY ADDRESS WITHOUT ITS TRAILING SLASH
 * MOVES TO THE ADDRESS THAT SERVES IT, AND IS NOT A DEAD END.
 *
 * An employer whose board token is a host name (careers.akima.com,
 * jobs.sprouts.com) has its page at /jobs/company/careers.akima.com/ . The host
 * reads the dotted last segment without the slash as a file name and answers
 * a 9-byte text/plain 404, so the bake links, lists and submits only the
 * slash form (publicHref in scripts/prerender-seo.mjs, urlOfPath in
 * scripts/indexnow-ping.mjs). But the slash-less forms were submitted before
 * that fix, and Bingbot still asks for them: Cloudflare 2026-12-25..31 shows
 * 11 to 16 Bingbot 404s a day on exactly these addresses
 * (seo-geo-0101/r51.md). The worker now answers such a 404 with a 301 to the
 * same address plus "/", keeping the query, so the crawler lands on the page
 * and drops the dead address.
 *
 * Only a 404 from the origin, only GET/HEAD, only a path the router has a
 * route for whose last segment carries a dot and no trailing slash: an asset,
 * a real file, an unknown path and every 200 pass through as before. The user
 * agent is never read.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { dottedSlashTarget } from "../../cloudflare/unknown-path-status/worker.mjs";

const SITE = "https://resumebooster.work";
const origin404 = () => new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=UTF-8" } });

describe("which 404 is a dotted address missing its slash", () => {
  it("names the slash form for a dotted company token", () => {
    expect(dottedSlashTarget("/jobs/company/careers.akima.com")).toBe("/jobs/company/careers.akima.com/");
    expect(dottedSlashTarget("/jobs/company/jobs.sprouts.com")).toBe("/jobs/company/jobs.sprouts.com/");
  });

  it("names nothing for an address that already ends in a slash, has no dot, or has no route", () => {
    expect(dottedSlashTarget("/jobs/company/careers.akima.com/")).toBeNull();
    expect(dottedSlashTarget("/jobs/company/dominos")).toBeNull();
    expect(dottedSlashTarget("/assets/index-xPt2i_Yw.js")).toBeNull();
    expect(dottedSlashTarget("/nope.html")).toBeNull();
    expect(dottedSlashTarget("/wp-config.php")).toBeNull();
    expect(dottedSlashTarget("/jobs/company/a.b/extra")).toBeNull();
    expect(dottedSlashTarget("/guides/x.md"), "a dotted slug outside the host-name families keeps its 404").toBeNull();
    expect(dottedSlashTarget("/r/a.png")).toBeNull();
    expect(dottedSlashTarget("/v1/jobs.json")).toBeNull();
  });
});

describe("the fetch handler", () => {
  afterEach(() => vi.unstubAllGlobals());
  const call = async (url: string, init: RequestInit = {}, answer: () => Response = origin404) => {
    vi.stubGlobal("fetch", vi.fn(async () => answer()));
    return worker.fetch(new Request(url, init));
  };

  it("answers the slash-less dotted company address 301 to its slash form, keeping the query", async () => {
    const r = await call(`${SITE}/jobs/company/careers.akima.com?utm_source=x`);
    expect(r.status).toBe(301);
    expect(r.headers.get("location")).toBe(`${SITE}/jobs/company/careers.akima.com/?utm_source=x`);
    expect(r.headers.get("x-rb-fallback")).toBe("dotted-slash");
  });

  it("does the same for a HEAD, and for any user agent", async () => {
    const head = await call(`${SITE}/jobs/company/jobs.sprouts.com`, { method: "HEAD" });
    expect(head.status).toBe(301);
    const bot = await call(`${SITE}/jobs/company/jobs.sprouts.com`, { headers: { "user-agent": "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)" } });
    const person = await call(`${SITE}/jobs/company/jobs.sprouts.com`, { headers: { "user-agent": "Mozilla/5.0 (Macintosh) Chrome/131" } });
    expect([bot.status, bot.headers.get("location")]).toEqual([person.status, person.headers.get("location")]);
  });

  it("never loops: a 404 at the slash form passes through", async () => {
    const r = await call(`${SITE}/jobs/company/careers.akima.com/`);
    expect(r.status).toBe(404);
    expect(r.headers.get("location")).toBeNull();
  });

  it("keeps an encoded segment as it came, so the target is the same page", async () => {
    const r = await call(`${SITE}/jobs/company/careers.foo.com%2Fus`);
    expect(r.headers.get("location")).toBe(`${SITE}/jobs/company/careers.foo.com%2Fus/`);
  });

  it("redirects only the host's bare text/plain 404, never an HTML or JSON one", async () => {
    const htmlNotFound = () => new Response("<!doctype html><title>x</title>", { status: 404, headers: { "content-type": "text/html" } });
    expect((await call(`${SITE}/jobs/company/careers.akima.com`, {}, htmlNotFound)).status).toBe(404);
    const jsonNotFound = () => new Response("{}", { status: 404, headers: { "content-type": "application/json" } });
    expect((await call(`${SITE}/jobs/company/careers.akima.com`, {}, jsonNotFound)).status).toBe(404);
  });

  it("passes every other 404, a POST, and an origin 200 at a dotted address through", async () => {
    expect((await call(`${SITE}/assets/index-xPt2i_Yw.js`)).status).toBe(404);
    expect((await call(`${SITE}/nope.html`)).status).toBe(404);
    expect((await call(`${SITE}/jobs/company/careers.akima.com`, { method: "POST", body: "x" })).status).toBe(404);
    const ok = await call(`${SITE}/jobs/company/careers.akima.com`, {}, () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } }));
    expect(ok.status).toBe(200);
  });
});
