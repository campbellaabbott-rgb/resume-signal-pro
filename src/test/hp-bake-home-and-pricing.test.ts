// @vitest-environment node
/**
 * THE CRAWLER'S "/" AND "/pricing" ARE THE NEW PAGES (homepage switch-over,
 * docs/homepage-pricing/README.md step 10).
 *
 * The real bake runs against a stubbed network: get_board_vendor_counts
 * answers a fixture, and every other request is refused, so nothing leaves
 * the machine. What it wrote for "/" and "/pricing" is read back:
 *   - "/" serves the owner's headline in React's own classes (the baked paint
 *     stays the Largest Contentful Paint), a GET /jobs form with q and
 *     location, and the one open-postings figure exactly as React prints it
 *     ("1,040,488 open postings · counted 17 Oct 2026, 22:45 UTC"), never a
 *     floored "950,000+"; field links only from the category list; the three
 *     /agents setups; the sources table from the same read; the plan strip
 *     with both paid products on sale and no seller named (sales stay on,
 *     the owner, 2026-10-27); the FAQ in open <details>;
 *   - "/pricing" serves the page's own head for its gates, both paid cards
 *     on sale with no gate note and no button (React's own), the currency
 *     sentences, no line naming a place as unsold (a buyer in the EU, the EEA,
 *     the UK or India checks out as on main), the comparison and the FAQ in
 *     open <details>;
 *   - the structured data of both is the pricing page's own pricingJsonLd:
 *     the free offer, the Full Analysis and Pro, with no seller named;
 *   - each page preloads its own route chunk (HomePage, PricingPage).
 * And a failed count read prints no figure at all (the offline bake).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { crawlerText } from "../../scripts/prerender-retired.mjs";
import { routeChunkPrefix } from "../../scripts/prerender-preload.mjs";
import HOME from "@/i18n/shards/home/en.json";
import PRICING from "@/i18n/shards/pricing/en.json";
import EN from "@/i18n/locales/en.json";
import { HOME_H1_CLASS } from "@/lib/home/hero-classes";
import { HOME_FIELD_SLUGS } from "@/lib/home/fields";
import { BOARD_CATEGORY_SLUGS } from "@/lib/job-board-categories";
import { pricingJsonLd } from "@/components/pricing/pricing-jsonld";
import { resolveSaleGates } from "@/components/pricing/sale-gates";
import { pricingMetaKeys } from "@/components/pricing/pricing-meta";
import { sellerIdentity, SELLER } from "@/config/seller";
import { parseVendorCounts } from "@/lib/home/vendor-counts";

vi.setConfig({ testTimeout: 180_000 });

const ROOT = resolve(__dirname, "../..");
const H = HOME.home;
const P = PRICING.pricingPlans;
/** The fixture row: three systems and USAJOBS, summing to openTotal. */
const ROW = {
  sourcesFacet: { workday: 640000, oracle: 220000, greenhouse: 90000, usajobs: 50000, smartrecruiters: 40000, lever: 488 },
  openTotal: 1040488,
  as_of: "2026-10-17T22:45:00.000Z",
};

let OUT = "";
let OFFLINE_OUT = "";
const page = (out: string, p: string) => readFileSync(join(out, "dist", ...(p === "/" ? ["index.html"] : [...p.split("/").filter(Boolean), "index.html"])), "utf8");
const ld = (html: string) => [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

function bake(out: string, env: Record<string, string>) {
  mkdirSync(join(out, "dist", "assets"), { recursive: true });
  copyFileSync(join(ROOT, "index.html"), join(out, "dist", "index.html"));
  // Route chunks with the names Vite gives the two lazy pages, so the preload hints have something to name.
  writeFileSync(join(out, "dist", "assets", "HomePage-abc123.js"), 'import{a}from"./HomeSearchHero-d4.js";');
  writeFileSync(join(out, "dist", "assets", "HomeSearchHero-d4.js"), "");
  writeFileSync(join(out, "dist", "assets", "PricingPage-ef56.js"), "");
  writeFileSync(join(out, "dist", "assets", "Index-gh78.js"), 'import{u}from"./ResumeUploader-ij90.js";');
  writeFileSync(join(out, "dist", "assets", "ResumeUploader-ij90.js"), "");
  return execFileSync("node", [join(ROOT, "scripts/prerender-seo.mjs")], {
    cwd: ROOT,
    env: { ...process.env, PRERENDER_OUT: out, ...env },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
}

beforeAll(() => {
  OUT = mkdtempSync(join(tmpdir(), "hp-bake-"));
  const stub = join(OUT, "stub-fetch.cjs");
  writeFileSync(stub, `
const row = ${JSON.stringify(ROW)};
globalThis.fetch = async (input) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (/\\/rest\\/v1\\/rpc\\/get_board_vendor_counts$/.test(url)) return new Response(JSON.stringify(row), { status: 200, headers: { "content-type": "application/json" } });
  throw new Error("stubbed network: " + url);
};`);
  bake(OUT, { VITE_SUPABASE_URL: "https://stub.supabase.test", VITE_SUPABASE_PUBLISHABLE_KEY: "stub-key", NODE_OPTIONS: `--require ${stub}` });
  OFFLINE_OUT = mkdtempSync(join(tmpdir(), "hp-bake-offline-"));
  bake(OFFLINE_OUT, { PRERENDER_OFFLINE: "1", VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" });
}, 400_000);
afterAll(() => {
  for (const d of [OUT, OFFLINE_OUT]) if (d && d.startsWith(tmpdir())) rmSync(d, { recursive: true, force: true });
});

describe('the crawler\'s "/" is the board-first homepage', () => {
  it("the owner's headline, in React's own classes, and the line under it", () => {
    const html = page(OUT, "/");
    const h1 = /<h1 id="home-h1" class="([^"]*)">([^<]*)<\/h1>/.exec(html);
    expect(h1, "the baked H1").not.toBeNull();
    expect(h1![1]).toBe(HOME_H1_CLASS);
    expect(unescape(h1![2])).toBe("Live jobs, straight from employers' own hiring systems.");
    expect(crawlerText(html)).toContain(H.hero.sub);
    const title = unescape((/<title>([^<]*)<\/title>/.exec(html) || [])[1] ?? "");
    expect(title).toBe(H.seo.title);
  });

  it("a real GET /jobs form with q and location", () => {
    const html = page(OUT, "/");
    const form = /<form action="\/jobs" method="get"[\s\S]*?<\/form>/.exec(html)?.[0] ?? "";
    expect(form).toMatch(/name="q"/);
    expect(form).toMatch(/name="location"/);
    expect(form).toMatch(/<button type="submit"[^>]*>Search jobs<\/button>/);
  });

  it("the one open-postings figure, exactly as React prints it, with its UTC moment; never a floor", () => {
    const html = page(OUT, "/");
    const line = /<p[^>]*data-home-count="">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "";
    expect(crawlerText(line).trim()).toBe("1,040,488 open postings · counted 17 Oct 2026, 22:45 UTC");
    expect(line).toContain('<time datetime="2026-10-17T22:45:00.000Z">');
    expect(crawlerText(html)).not.toMatch(/\d{1,3},000\+/);
  });

  it("no flow figure, no 'verified', no probability, no never-submit promise", () => {
    const t = crawlerText(page(OUT, "/"));
    expect(t).not.toMatch(/new · /);
    expect(t).not.toMatch(/verified/i);
    expect(t).not.toMatch(/never submit/i);
    expect(t).not.toMatch(/zero ghost/i);
  });

  it("field links only from the category list, never /jobs/field/retail or /hospitality", () => {
    const html = page(OUT, "/");
    // The page's own field links; the site footer links every field page (SEO audit 2026-11-28, upgrade 6).
    const [body, footer = ""] = html.split(/<footer\b/);
    const fields = [...body.matchAll(/href="\/jobs\/field\/([a-z_]+)"/g)].map((m) => m[1]);
    expect(fields).toEqual([...HOME_FIELD_SLUGS]);
    expect([...footer.matchAll(/href="\/jobs\/field\/([a-z_]+)"/g)].map((m) => m[1])).toEqual([...BOARD_CATEGORY_SLUGS]);
    expect(html).not.toMatch(/\/jobs\/field\/(?:retail|hospitality)"/);
  });

  it("the three AI setups, and only Claude, ChatGPT and Claude Code", () => {
    const html = page(OUT, "/");
    for (const a of ["claude", "chatgpt", "claude-code"]) expect(html).toContain(`<a href="/agents#${a}"`);
    expect(crawlerText(html)).not.toMatch(/\b(?:Cursor|Windsurf|Gemini|Copilot|VS Code)\b/);
  });

  it("the sources table and the AI's reach come from the same read", () => {
    const t = crawlerText(page(OUT, "/"));
    expect(t).toContain("Open postings by source · counted 17 Oct 2026, 22:45 UTC · 1,040,488 in all, the same count as above");
    expect(t).toContain("Workday 640,000");
    expect(t).toMatch(/USAJOBS \(the federal government's listing site\) 50,000/);
    expect(t).toContain("Your AI searches 950,488 of the 1,040,488 open postings: USAJOBS and SmartRecruiters postings (90,000) stay on this website. Counted 17 Oct 2026, 22:45 UTC.");
  });

  it("the plan strip shows both paid products with no seller named, says each product's currency, and names no place as unsold", () => {
    expect(sellerIdentity(SELLER), "the premise: no seller in src/config/seller.ts").toBeNull();
    const t = crawlerText(page(OUT, "/"));
    expect(t).toContain(H.plans.ledeTwo);
    expect(t).toContain(H.plans.faBody);
    expect(t).toContain(H.plans.proIncludesFa);
    expect(t).toContain(H.plans.termCurrency);
    expect(t).not.toMatch(/open soon/i);
    expect(t).not.toContain(H.plans.faGatedDelivery);
    expect(t).not.toMatch(/EU.*EEA.*UK.*India|registered for tax/);
    expect(t).not.toMatch(/IP address|lookup|billing address/i);
  });

  it("the FAQ sits in open <details>", () => {
    const html = page(OUT, "/");
    const opened = [...html.matchAll(/<details open[^>]*><summary[^>]*>([^<]*)<\/summary>/g)].map((m) => unescape(m[1]));
    for (const q of [H.faq.sourcesQ, H.faq.applyQ, H.faq.currentQ, H.faq.fitQ, H.faq.resumeQ]) expect(opened).toContain(q);
  });

  it("its structured data is the pricing page's own offers: the free one, the Full Analysis and Pro, with no seller named", () => {
    const blocks = ld(page(OUT, "/"));
    const app = blocks.find((b) => b["@type"] === "SoftwareApplication");
    expect(app).toBeTruthy();
    const offers = pricingJsonLd(resolveSaleGates()).offers as Array<{ name: string }>;
    expect(app.offers).toEqual(offers);
    expect(app.offers.map((o: { name: string }) => o.name)).toEqual(["Free", "Full Analysis", "Pro"]);
    expect(JSON.stringify(blocks)).not.toMatch(/verified/i);
  });

  it("the homepage's chunks are preloaded on \"/\", and the scanner's only on a scanner address of it", () => {
    expect(routeChunkPrefix("/")).toBe("HomePage");
    const html = page(OUT, "/");
    const script = /<script data-home-preload="1">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    expect(script).toMatch(/^if\(location\.pathname==="\/"\)\{\(\(function\(\)\{var p=new URLSearchParams/);
    expect(script).toMatch(/\?\["Index-gh78\.js","ResumeUploader-ij90\.js"\]:\["HomePage-abc123\.js","HomeSearchHero-d4\.js"\]\)/);
    expect(html).not.toMatch(/<link rel="modulepreload" href="\/assets\/(?:Index|HomePage)-/);
  });

  it("a scanner address of the fallback file clears the baked homepage and its home-only blocks (review round 2026-10-26)", () => {
    const html = page(OUT, "/");
    const clear = [...html.matchAll(/<script>(if\(location\.pathname!=="\/"\|\|[\s\S]*?)<\/script>/g)].map((m) => m[1])[0] ?? "";
    expect(clear, "the fallback's clear script reads the scanner rule").toContain('location.hash==="#upload"');
    const run = (search: string, hash: string) => {
      let cleared = false;
      const removed: string[] = [];
      const doc = {
        getElementById: () => ({ set innerHTML(_v: string) { cleared = true; } }),
        querySelector: () => ({ remove: () => removed.push("canonical") }),
        querySelectorAll: () => [{ remove: () => removed.push("home-only") }],
      };
      // eslint-disable-next-line @typescript-eslint/no-implied-eval
      new Function("location", "document", "URLSearchParams", clear)({ pathname: "/", search, hash }, doc, URLSearchParams);
      return { cleared, removed };
    };
    expect(run("", "#upload")).toEqual({ cleared: true, removed: ["canonical", "home-only"] });
    expect(run("?ref=0a1b2c3d4e5f", "")).toEqual({ cleared: true, removed: ["canonical", "home-only"] });
    expect(run("", "")).toEqual({ cleared: false, removed: [] });
    expect(run("?ref=producthunt", "")).toEqual({ cleared: false, removed: [] });
  });

  it("/resume-checker preloads the scanner's own chunk", () => {
    expect(page(OUT, "/resume-checker")).toContain('<link rel="modulepreload" href="/assets/Index-gh78.js" fetchpriority="low">');
  });

  it("the baked header's links wrap, so a 320 px phone scrolls no page sideways", () => {
    // In one row the four links made "/" 13 px and "/pricing" 10 px wider
    // than a 320 px screen, for no-JS readers and during the baked first
    // paint (review round 2026-10-26).
    for (const p of ["/", "/pricing"]) {
      const nav = /<header[\s\S]*?<nav class="([^"]*)"/.exec(page(OUT, p))?.[1] ?? "";
      expect(nav.split(/\s+/), p).toContain("flex-wrap");
    }
  });

  it("an unread count prints no figure at all (the offline bake)", () => {
    const html = page(OFFLINE_OUT, "/");
    expect(/<p[^>]*data-home-count="">([\s\S]*?)<\/p>/.exec(html)?.[1].trim()).toBe("");
    expect(crawlerText(html)).not.toMatch(/open postings ·/);
  });
});

describe('the crawler\'s "/pricing" is the new pricing page', () => {
  it("its head is the page's own for its gates", () => {
    const html = page(OUT, "/pricing");
    const g = resolveSaleGates();
    const meta = pricingMetaKeys(g);
    const fill = (s: string) => s.replace(/\{\{faPrice\}\}/g, "$5").replace(/\{\{proPrice\}\}/g, "$45");
    const pick = (k: string) => P.meta[k.replace("pricingPlans.meta.", "") as keyof typeof P.meta];
    expect(unescape((/<title>([^<]*)<\/title>/.exec(html) || [])[1] ?? "")).toBe(fill(pick(meta.title)));
    expect(unescape((/<meta name="description" content="([^"]*)"/.exec(html) || [])[1] ?? "")).toBe(fill(pick(meta.description)));
    expect(html).toMatch(/<h1 id="pricing-h1"/);
  });

  it("both paid cards are on sale with no seller named: no gate note, and no button is baked", () => {
    const html = page(OUT, "/pricing");
    const t = crawlerText(html);
    expect(html).not.toMatch(/data-gate=/);
    expect(t).not.toMatch(/open soon/i);
    for (const gate of [P.buy.gateFaDelivery, P.buy.gateProWatched]) expect(t).not.toContain(gate);
    expect(html).toContain('<a href="/resume-checker#upload" class="text-primary underline">Buy the Full Analysis, $5</a>');
    expect(t).toContain("Go Pro, $45 a month");
    expect(html).not.toMatch(/<button/);
  });

  it("the currency sentences, all sales final, and no line naming a place as unsold", () => {
    const t = crawlerText(page(OUT, "/pricing"));
    expect(t).toContain("Pro is billed in US dollars");
    expect(t).toContain("priced in US dollars and charged at about the same value in the currency of your device's time zone when we recognize the zone and support its currency, or in US dollars otherwise");
    expect(t).not.toMatch(/Prices (?:are )?in US dollars|your local currency/i);
    expect(t).toContain("All sales are final");
    expect(t).not.toMatch(/EU.*EEA.*UK.*India|registered for VAT|GST/);
    expect(t).not.toMatch(/IP address|lookup|billing address/i);
  });

  it("Pro is the writing tools in packages, the comparison and the FAQ sit in open <details>", () => {
    const html = page(OUT, "/pricing");
    const t = crawlerText(html);
    expect(t).toContain(EN.proPlan.perks.writingToolsPackages);
    expect(t).not.toMatch(/\bun(?:limited)\b/i);
    expect(t).not.toMatch(/Freelance Boost|Transition Pro|Scan Pack/);
    const opened = [...html.matchAll(/<details open[^>]*><summary[^>]*>([^<]*)<\/summary>/g)].map((m) => unescape(m[1]));
    expect(opened).toContain(P.adds.summary);
    for (const id of ["refund", "fit", "package", "cancel", "apply", "interviews"]) expect(opened).toContain(P.faq[`${id}Q` as keyof typeof P.faq]);
  });

  it("its structured data is pricingJsonLd of its gates, beside the breadcrumb, and preloads PricingPage", () => {
    const html = page(OUT, "/pricing");
    const blocks = ld(html);
    expect(blocks.find((b) => b["@type"] === "SoftwareApplication")).toEqual(pricingJsonLd(resolveSaleGates()));
    expect(blocks.some((b) => b["@type"] === "BreadcrumbList")).toBe(true);
    expect(routeChunkPrefix("/pricing")).toBe("PricingPage");
    expect(html).toContain('<link rel="modulepreload" href="/assets/PricingPage-ef56.js" fetchpriority="low">');
  });

  it("the plan cards carry no id a fresh /pricing#pro could anchor to: React's cards own them", () => {
    // Chrome anchored a fresh /pricing#pro to the baked card, React's page
    // pushed it down, the baked nodes went and the reader was left at the
    // footer (review round 2026-10-26, src/lib/scroll-to-fragment.ts).
    const html = page(OUT, "/pricing");
    for (const plan of ["free", "full-analysis", "pro"]) {
      expect(html, plan).toMatch(new RegExp(`<section[^>]*data-plan="${plan}"`));
      expect(html, plan).not.toMatch(new RegExp(`\\bid="${plan}"`));
    }
  });

  it("the open-postings figure on the free card names its moment", () => {
    const t = crawlerText(page(OUT, "/pricing"));
    expect(t).toContain("Search 1,040,488 open postings counted 17 Oct 2026, 22:45 UTC");
  });
});

describe("one reading of get_board_vendor_counts, for the hook and the bake", () => {
  it("a measurement: positive counts, the total, the moment", () => {
    expect(parseVendorCounts(ROW)).toEqual({
      counts: ROW.sourcesFacet,
      openTotal: 1040488,
      asOf: "2026-10-17T22:45:00.000Z",
    });
  });
  it("absence is not zero: a cold row, an empty facet, a zero or a junk value is no reading or no count", () => {
    expect(parseVendorCounts(null)).toBeNull();
    expect(parseVendorCounts({ sourcesFacet: {}, openTotal: null })).toBeNull();
    expect(parseVendorCounts({ sourcesFacet: { workday: 0, oracle: "x" } })).toBeNull();
    expect(parseVendorCounts({ sourcesFacet: { workday: 5, oracle: 0 }, openTotal: 0, as_of: "nope" })).toEqual({ counts: { workday: 5 }, openTotal: null, asOf: null });
  });
  it("the hook and the bake both read it", () => {
    expect(readFileSync(join(ROOT, "src/hooks/useBoardVendorCounts.ts"), "utf8")).toMatch(/const reading = parseVendorCounts\(data\);/);
    expect(readFileSync(join(ROOT, "scripts/prerender-seo.mjs"), "utf8")).toMatch(/D\.parseVendorCounts\(await r\.json\(\)\)/);
  });
});
