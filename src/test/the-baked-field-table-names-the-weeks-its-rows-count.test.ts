// @vitest-environment node
/**
 * THE BAKED FIELD TABLE NAMES THE WEEKS ITS ROWS COUNT (DS-1.29, owner
 * decision 8 of 2026-11-21: "label the table with that date").
 *
 * 20261207150000 moved both of get_trending_categories' windows back to a
 * settled edge three days before the day began, and each row says where
 * (window_end). The browser page captions its field table with the two dated
 * weeks (fieldWeeks). The bake, the copy crawlers index and every visitor sees
 * until the app replaces it, still printed the old heading of the last seven
 * days with a change column against the seven before them, over the same
 * rows: read on 2026-11-28 the rows count Nov 18 - Nov 24 against Nov 11 -
 * Nov 17, and the bake said Nov 21 - Nov 27.
 *
 * Now the bake reads the weeks by the browser's own rule: rows that share
 * one window_end print the two dated weeks, and the Dataset markup names them
 * too; rows that name no edge (written before the migration) or disagree
 * print no change. Since indexes round 4 the bake prints the browser's field
 * table in the browser's words: rank, field, "N new", change, and the
 * caption that names the two weeks (hiringTrends.fieldCaptionSettled).
 *
 * The real bake runs against a stubbed network (every request not listed is
 * refused; nothing leaves the machine), and the builder sliced out of the
 * shipped file covers the set that disagrees.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fieldWeeks } from "../lib/field-weeks";
import { withTrendsCopy } from "./indexes-r04-0101/trends-copy";

vi.setConfig({ testTimeout: 180_000 });

const ROOT = resolve(__dirname, "../..");
const SCRIPT = join(ROOT, "scripts/prerender-seo.mjs");
/** The edge the rows read on 2026-11-28 carry: the start of Nov 25 (UTC). */
const EDGE = "2026-11-25T00:00:00+00:00";
const WEEKS = [
  { week_start: "2026-11-02", new_postings: 280000, closed: 100, closed_flagged: 0, remote_new: 1, entry_new: 1 },
  { week_start: "2026-11-09", new_postings: 288808, closed: 100, closed_flagged: 0, remote_new: 1, entry_new: 1 },
  { week_start: "2026-11-16", new_postings: 291000, closed: 100, closed_flagged: 0, remote_new: 1, entry_new: 1 },
  { week_start: "2026-11-23", new_postings: 1000, closed: 1, remote_new: 1, entry_new: 1 },
];
const ROWS = [
  { category: "engineering", last7: 90000, prior7: 80000 },
  { category: "sales", last7: 41000, prior7: 50000 },
];
const settledRows = ROWS.map((r) => ({ ...r, window_end: EDGE }));
const stats = (cats: unknown[]) => ({
  computed_at: "2026-11-28T06:00:00+00:00",
  ghost_stats: { total_open: 1024429, total_company_names: 31000, closed_90d: 1286209, observed_days: 120, median_days_open: 14, posted_coverage_pct: 99.5, computed_at: "2026-11-28T05:30:00+00:00" },
  hiring_trends: WEEKS,
  trending_categories: cats,
});

function bake(cats: unknown[]): { dist: string; out: string } {
  const out = mkdtempSync(join(tmpdir(), "field-weeks-bake-"));
  mkdirSync(join(out, "dist"), { recursive: true });
  copyFileSync(join(ROOT, "index.html"), join(out, "dist", "index.html"));
  const routes = { get_public_scan_insights: {}, get_stats_cache: stats(cats) };
  const stub = join(out, "stub-fetch.cjs");
  writeFileSync(stub, `
const routes = ${JSON.stringify(routes)};
globalThis.fetch = async (input) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const m = /\\/rest\\/v1\\/rpc\\/([a-z_0-9]+)$/.exec(url);
  if (m && routes[m[1]]) return new Response(JSON.stringify(routes[m[1]]), { status: 200, headers: { "content-type": "application/json" } });
  throw new Error("stubbed network: " + url);
};`);
  const env = { PRERENDER_OUT: out, PRERENDER_OFFLINE: "", VITE_SUPABASE_URL: "https://stub.supabase.test", VITE_SUPABASE_PUBLISHABLE_KEY: "stub-key", NODE_OPTIONS: `--require ${stub}` };
  const r = spawnSync("node", [SCRIPT], { cwd: ROOT, env: { ...process.env, ...env }, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  expect(r.status, r.stderr).toBe(0);
  return { dist: join(out, "dist"), out };
}

const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const text = (html: string) => decode(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

/** The field table's section in a built page: its marker, heading, column heads and rows. */
function fieldTable(html: string) {
  const at = html.search(/<h2[^>]*>Which fields are hiring/);
  expect(at, "the page bakes a field table").toBeGreaterThan(-1);
  const open = html.lastIndexOf("<section", at);
  const section = html.slice(open, html.indexOf("</section>", at));
  return {
    section,
    marker: (/^<section[^>]*\sdata-field-weeks="([^"]*)"/.exec(section) || [])[1],
    heading: text((/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(section) || [])[1] ?? ""),
    heads: [...section.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(m[1])),
    rows: [...section.matchAll(/<tr>((?:<td[\s\S]*?<\/td>)+)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1]))),
    basis: text((/<p[^>]*data-field-caption[^>]*>([\s\S]*?)<\/p>/.exec(section) || [])[1] ?? ""),
  };
}
const page = (dist: string) => readFileSync(join(dist, "hiring-trends", "index.html"), "utf8");
const variables = (html: string): string[] => {
  for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    let j: unknown;
    try { j = JSON.parse(m[1]); } catch { continue; }
    const nodes = (Array.isArray(j) ? j : (j as { "@graph"?: unknown[] })?.["@graph"] ?? [j]) as Array<Record<string, unknown>>;
    for (const n of nodes) if (n && n["@type"] === "Dataset" && Array.isArray(n.variableMeasured)) return n.variableMeasured.map(String);
  }
  return [];
};

let SETTLED = { dist: "", out: "" };
let ROLLING = { dist: "", out: "" };
beforeAll(() => {
  SETTLED = bake(settledRows);
  ROLLING = bake(ROWS);
}, 400_000);
afterAll(() => {
  for (const d of [SETTLED.out, ROLLING.out]) if (d && d.startsWith(tmpdir())) rmSync(d, { recursive: true, force: true });
});

describe("rows that share one window_end", () => {
  it("print the two dated weeks the browser page names, in the caption under the table", () => {
    const weeks = fieldWeeks(settledRows)!;
    expect(weeks).toEqual({ last: "Nov 18 – Nov 24", prior: "Nov 11 – Nov 17", edge: "2026-11-25T00:00:00.000Z" });
    const t = fieldTable(page(SETTLED.dist));
    expect(t.marker).toBe(weeks.edge);
    expect(t.heading).toBe("Which fields are hiring");
    expect(t.basis).toContain(`New postings dated ${weeks.last} vs ${weeks.prior} (UTC), per field.`);
    expect(t.basis).toMatch(/Both weeks end three days back/);
    // Each field's count and its change between those two weeks.
    expect(t.rows.map((r) => r.slice(2))).toEqual([["90,000 new", "+13%"], ["41,000 new", "\u221218%"]]);
  });

  it("never call them the last seven days", () => {
    const words = text(fieldTable(page(SETTLED.dist)).section);
    expect(words).not.toMatch(/last 7 days|7 days before/i);
  });

  it("and the Dataset markup names the same two weeks", () => {
    const v = variables(page(SETTLED.dist));
    expect(v).toContain("new postings by field dated Nov 18 – Nov 24 against Nov 11 – Nov 17 (UTC)");
    expect(v.join(" | ")).not.toMatch(/last 7 days/);
  });
});

describe("rows that name no window_end, written before the migration", () => {
  it("print no change", () => {
    const t = fieldTable(page(ROLLING.dist));
    expect(t.marker).toBe("");
    expect(t.basis).toMatch(/New postings in the last 7 days/);
    for (const r of t.rows) expect(r[3]).toBe("—");
    expect(t.section).not.toMatch(/\d+%/);
    expect(t.basis).toMatch(/withheld until the figures are recomputed over two finished weeks/);
  });

  it("and the Dataset markup claims no comparison", () => {
    const v = variables(page(ROLLING.dist));
    expect(v).toContain("new postings by field, last 7 days");
    expect(v.join(" | ")).not.toMatch(/against/);
  });
});

describe("rows that disagree on window_end (the builder sliced out of the shipped file)", () => {
  const src = readFileSync(SCRIPT, "utf8");
  const a = src.indexOf("// >>> DATA-PAGE FIGURE BUILDER START");
  const b = src.indexOf("// <<< DATA-PAGE FIGURE BUILDER END");
  const rawBuild = new Function(`${src.slice(a, b)}; return dataPageFigures;`)() as (p: unknown) => Record<"trends", { html: string; fieldVariable?: string }>;
  // The real caller hands /hiring-trends its copy (indexes round 4).
  const build = (p: unknown) => rawBuild(withTrendsCopy(p));
  const mixed = [{ ...ROWS[0], window_end: EDGE }, { ...ROWS[1], window_end: "2026-11-24T00:00:00+00:00" }];

  it("print no change column and name no window at all", () => {
    expect(fieldWeeks(mixed)).toBeNull();
    const out = build({ stats: stats(mixed), fieldWeeks }).trends;
    const t = fieldTable(out.html);
    expect(t.heading).toBe("Which fields are hiring");
    for (const r of t.rows) expect(r[3]).toBe("—");
    expect(text(t.section)).not.toMatch(/last 7 days|7 days before|Nov 1\d/);
    expect(out.fieldVariable).toBe("new postings by field");
  });

  it("and a caller that hands the builder no rule gets no change column either", () => {
    const t = fieldTable(build({ stats: stats(settledRows) }).trends.html);
    for (const r of t.rows) expect(r[3]).toBe("—");
    expect(t.marker).toBe("");
  });
});
