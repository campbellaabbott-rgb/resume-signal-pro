// @vitest-environment node
/**
 * SEO + GEO ROUND 53, ON THE REAL BAKE: after scripts/prerender-seo.mjs and
 * scripts/llms-facts.mjs, llms.txt and llms-full.txt name only pages the
 * built sitemap lists, give only figures their pages print, and carry a dated
 * "Read at bake" block written from that sitemap and those pages.
 *
 * Two bakes against a stubbed network (every request not listed is refused;
 * nothing leaves the machine): one that reads the index figures, one offline.
 * The stubbed figures are the shapes llms-full-carries-the-data-pages-figures
 * uses.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import * as F from "../../scripts/llms-facts.mjs";

vi.setConfig({ testTimeout: 180_000 });

const ROOT = resolve(__dirname, "../..");
const STATS = {
  computed_at: "2026-11-17T06:00:00+00:00",
  ghost_stats: { total_open: 1024429, total_company_names: 31000, closed_90d: 1286209, observed_days: 120, median_days_open: 14, posted_coverage_pct: 99.5, computed_at: "2026-11-17T05:30:00+00:00" },
  entry_stats: { total_entry: 139290, total_open: 1024429, companies_with_entry: 4000, remote_entry: 3000, by_category: { other: 9000, engineering: 4000 } },
  entry_companies: [{ company: "Ms", company_token: "ms~wd5~external", entry_roles: 40, open_roles: 605 }],
  hiring_trends: [
    { week_start: "2026-10-27", new_postings: 280000, closed: 100, closed_flagged: 0, remote_new: 1, entry_new: 1 },
    { week_start: "2026-11-03", new_postings: 288808, closed: 100, closed_flagged: 0, remote_new: 1, entry_new: 1 },
    { week_start: "2026-11-10", new_postings: 1000, closed: 1, remote_new: 1, entry_new: 1 },
  ],
  trending_categories: [{ category: "engineering", last7: 90000, prior7: 80000 }],
};
const TRANSPARENCY = {
  computed_at: "2026-11-17T06:10:00+00:00",
  pay: { overall: { pay_pct: 33.3, total: 1045070 }, categories: [{ category: "engineering", pay_pct: 20, total: 5000 }], top_companies: [] },
  coverage: { overall: { mode_pct: 40 } },
};

type Baked = { dist: string; out: string; result: ReturnType<typeof F.runOnDist> | null };
function bake(routes: Record<string, unknown> | null): Baked {
  const out = mkdtempSync(join(tmpdir(), "sg53-llms-"));
  mkdirSync(join(out, "dist"), { recursive: true });
  copyFileSync(join(ROOT, "index.html"), join(out, "dist", "index.html"));
  let env: Record<string, string> = { PRERENDER_OUT: out, PRERENDER_OFFLINE: "1", VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" };
  if (routes) {
    const stub = join(out, "stub-fetch.cjs");
    writeFileSync(stub, `
const routes = ${JSON.stringify(routes)};
globalThis.fetch = async (input) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const m = /\\/rest\\/v1\\/rpc\\/([a-z_0-9]+)$/.exec(url);
  if (m && routes[m[1]]) return new Response(JSON.stringify(routes[m[1]]), { status: 200, headers: { "content-type": "application/json" } });
  throw new Error("stubbed network: " + url);
};`);
    env = { PRERENDER_OUT: out, PRERENDER_OFFLINE: "", VITE_SUPABASE_URL: "https://stub.supabase.test", VITE_SUPABASE_PUBLISHABLE_KEY: "stub-key", NODE_OPTIONS: `--require ${stub}` };
  }
  const r = spawnSync("node", [join(ROOT, "scripts/prerender-seo.mjs")], { cwd: ROOT, env: { ...process.env, ...env }, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  expect(r.status, r.stderr).toBe(0);
  const dist = join(out, "dist");
  // The build's own step, as vite.config.ts runs it after the bake.
  return { dist, out, result: F.runOnDist(dist, { write: true, requireAnchor: false, builtOn: "2027-01-01" }) };
}

let READ: Baked = { dist: "", out: "", result: null };
let OFFLINE: Baked = { dist: "", out: "", result: null };
beforeAll(() => {
  READ = bake({ get_public_scan_insights: {}, get_stats_cache: STATS, get_transparency_cache: TRANSPARENCY });
  OFFLINE = bake(null);
}, 400_000);
afterAll(() => {
  for (const d of [READ.out, OFFLINE.out]) if (d && d.startsWith(tmpdir())) rmSync(d, { recursive: true, force: true });
});

const read = (dist: string, f: string) => readFileSync(join(dist, f), "utf8");
const pageOf = (dist: string, p: string) => { try { return read(dist, join(...p.split("/").filter(Boolean), "index.html")); } catch { return undefined; } };
const blockOf = (t: string) => /^## Read at bake[\s\S]*?(?=\n## |$(?![\s\S]))/m.exec(t)?.[0] ?? "";

for (const [label, get] of [["a bake that read the figures", () => READ], ["an offline bake", () => OFFLINE]] as const) {
  describe(label, () => {
    it("names no page the built sitemap lacks and gives no figure its page does not print", () => {
      const { dist } = get();
      const pages = Object.fromEntries(F.FACT_PAGES.map((p) => [p, pageOf(dist, p)]).filter(([, h]) => h != null));
      const drift = F.driftProblems({ llms: read(dist, "llms.txt"), llmsFull: read(dist, "llms-full.txt"), pages, sitemapPaths: F.sitemapPathsOf(read(dist, "sitemap.xml")) });
      expect(drift).toEqual([]);
      // And the step's own run says the same.
      expect((get().result?.problems ?? []).filter((p) => /sitemap does not list|but the sitemap lists|page says|page counts/.test(p))).toEqual([]);
    });

    it("carries one dated Read at bake block after Key facts and the rules, its sitemap line counted from the built sitemap", () => {
      const { dist } = get();
      const lt = read(dist, "llms.txt");
      expect(lt.match(/^## Read at bake/gm)).toHaveLength(1);
      const block = blockOf(lt);
      expect(block).toMatch(/^## Read at bake \(2027-01-01: /);
      const st = F.sitemapStats(read(dist, "sitemap.xml"))!;
      expect(block).toContain(`lists ${st.total.toLocaleString("en-US")} pages`);
      expect(block).toContain(`${st.companies.toLocaleString("en-US")} company pages (the A–Z index included), ${st.postings.toLocaleString("en-US")} posting pages`);
      expect(block).toMatch(/the connector's setup for Claude, ChatGPT and Claude Code \(https:\/\/resumebooster\.work\/agents\)/);
      expect(block.match(F.OTHER_AI_TOOLS)).toBeNull();
      expect(block).not.toMatch(/USAJOBS/);
      expect(read(dist, "llms-full.txt").match(/^## Read at bake/gm)).toHaveLength(1);
      // The rules for AI agents stay right after Key facts, above this block.
      const heads = [...lt.matchAll(/^## (\S+)/gm)].map((m) => m[1]);
      expect(heads.filter((h) => h !== "Key").slice(0, 2)).toEqual(["Rules", "Read"]);
      if (heads.includes("Key")) expect(heads[0]).toBe("Key");
      // Run again: the same files.
      const before = [lt, read(dist, "llms-full.txt")];
      F.runOnDist(dist, { write: true, requireAnchor: false, builtOn: "2027-01-01" });
      expect([read(dist, "llms.txt"), read(dist, "llms-full.txt")]).toEqual(before);
    });

    it("copies each index line from its page's own description and dateModified", () => {
      const { dist } = get();
      const block = blockOf(read(dist, "llms.txt"));
      for (const [name, path] of F.INDEX_PAGES) {
        const pf = F.bakedPageFacts(pageOf(dist, path));
        const line = block.split("\n").find((l) => l.startsWith(`- ${name} (`));
        if (pf.description && pf.measured && /\d/.test(pf.description)) expect(line, name).toBe(`- ${name} (https://resumebooster.work${path}), measured ${pf.measured} UTC: ${pf.description}`);
        else expect(line, `${name}: no dated figure on the page, so no line`).toBeUndefined();
      }
    });
  });
}

describe("the read bake's index lines", () => {
  it("carry the figures the stubbed read gave the pages, measured when the read says", () => {
    const block = blockOf(read(READ.dist, "llms.txt"));
    expect(block).toContain("measured 2026-11-17 05:30 UTC: 1,024,429 open roles");
    expect(block).toContain("33.3% of the 1,045,070 postings");
  });

  it("are caught when one drifts from its page", () => {
    const { dist } = READ;
    const lt = read(dist, "llms.txt").replace("1,024,429 open roles", "1,024,000 open roles");
    const pages = Object.fromEntries(F.FACT_PAGES.map((p) => [p, pageOf(dist, p)]).filter(([, h]) => h != null));
    expect(F.driftProblems({ llms: lt, pages, sitemapPaths: F.sitemapPathsOf(read(dist, "sitemap.xml")) }).join("\n")).toMatch(/the Ghost Job Index line says "1,024,000 open roles/);
  });
});
