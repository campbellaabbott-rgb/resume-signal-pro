/**
 * THE OWNER'S PRIVATE PAGES ARE NEVER INDEXED (owner, 2026-12-27).
 *
 * /analytics, /errors, /health-check, /scan-metrics and every /admin/ and
 * /dev/ page say noindex, nofollow once the inline script in index.html runs,
 * on the baked fallback and on the unbaked template alike; robots.txt keeps
 * disallowing them; a public page keeps its own robots.
 */
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { scannerAddressScript } from "@/lib/scanner-address";
import { composeHtml } from "../../../scripts/prerender-seo.mjs";

const TEMPLATE = readFileSync(resolve(__dirname, "../../../index.html"), "utf8");
const ROBOTS_TXT = readFileSync(resolve(__dirname, "../../../public/robots.txt"), "utf8");
const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const bake = (page: Record<string, unknown>): string =>
  composeHtml(
    { title: "A title", description: "A description", content: "<h1>A page</h1>", ...page } as never,
    { template: TEMPLATE, D: { POSTING_LD_TAG_ID: "posting-jsonld", scannerAddressScript }, esc, shell: (c: string) => c, preloadFor: () => "", publicHref: (p: string) => p, onTruncated: () => {} } as never,
  );

function serve(html: string, address: string): void {
  window.history.replaceState({}, "", address);
  const doc = new DOMParser().parseFromString(html, "text/html");
  document.head.innerHTML = doc.head.innerHTML;
  document.body.innerHTML = doc.body.innerHTML;
  for (const s of [...doc.querySelectorAll("script")]) {
    if (s.getAttribute("src") || (s.getAttribute("type") ?? "") !== "") continue;
    new Function(s.textContent ?? "")();
  }
}
const robots = () => [...document.head.querySelectorAll('meta[name="robots"]')].map((m) => m.getAttribute("content"));

afterEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  window.history.replaceState({}, "", "/");
  try { sessionStorage.clear(); } catch { /* none */ }
});

const PRIVATE = ["/analytics", "/errors", "/health-check", "/scan-metrics", "/admin/claims", "/admin/claims/", "/admin/anything", "/dev/checkout-test", "/analytics?x=1"];

describe("the owner's private pages", () => {
  it("say noindex, nofollow on the baked fallback", () => {
    const fallback = bake({ path: "/", isFallback: true });
    for (const a of PRIVATE) {
      serve(fallback, a);
      expect(robots(), a).toEqual(["noindex, nofollow"]);
    }
  });
  it("say noindex, nofollow on the unbaked template too", () => {
    for (const a of PRIVATE) {
      serve(TEMPLATE, a);
      expect(robots(), a).toEqual(["noindex, nofollow"]);
    }
  });
  it("leave public pages alone: the root and a lookalike public path", () => {
    serve(TEMPLATE, "/");
    expect(robots()).toEqual(["index, follow"]);
    serve(TEMPLATE, "/roles/analytics-engineer");
    expect(robots()).toEqual(["index, follow"]);
    serve(TEMPLATE, "/jobs/field/admin");
    expect(robots()).toEqual(["index, follow"]);
  });
  it("stay disallowed in robots.txt", () => {
    for (const p of ["/analytics", "/errors", "/health-check", "/scan-metrics", "/admin/"]) {
      expect(ROBOTS_TXT).toContain(`Disallow: ${p}`);
    }
  });
});
