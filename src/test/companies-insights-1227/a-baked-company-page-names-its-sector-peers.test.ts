/**
 * COMPANIES ROUND 18 (2027-01-01): THE BAKED COMPANY PAGE NAMES A WELL-KNOWN
 * EMPLOYER'S SECTOR PEERS, AS THE REACT PAGE DOES.
 *
 * scripts/prerender-company-peers.mjs sectorPeers / sectorPeersHtml. The
 * wiring into prerender-seo.mjs is companies-1231/r18's patch
 * (company-pages-bake-sector-peers.patch), which follows r17's patch, which
 * follows feat/0101-indexes-r04 (the file is held there).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SECTOR_MIN_COUNTED, sectorPeers, sectorPeersHtml } from "../../../scripts/prerender-company-peers.mjs";

const ROOT = resolve(__dirname, "../../..");
const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const e = (name: string, tokens: string[], category = "ai") => ({ name, category, tier: 1, tokens });
const WK = [
  e("OpenAI", ["openai"]), e("Anthropic", ["anthropic"]), e("Databricks", ["databricks"]),
  e("Harvey", ["harvey"]), e("Replit", ["replit"]), e("Zoox", ["zoox"]), e("Noindex AI", ["thin"]),
  e("Two Boards AI", ["tb-noindex", "tb-main"]), e("NVIDIA", ["nvidia"], "tech"),
];
const C = (rows: Array<[string, number]>) => rows.map(([category, n]) => ({ category, n }));
const PAGES: Record<string, { href: string; counts: Array<{ category: string; n: number }> }> = {
  anthropic: { href: "/jobs/company/anthropic", counts: C([["engineering", 40], ["sales", 38], ["finance", 23], ["other", 50]]) },
  openai: { href: "/jobs/company/openai", counts: C([["engineering", 42], ["sales", 29], ["operations", 27]]) },
  databricks: { href: "/jobs/company/databricks", counts: C([["sales", 48], ["engineering", 22]]) },
  harvey: { href: "/jobs/company/harvey", counts: C([["legal", 25], ["sales", 20]]) },
  replit: { href: "/jobs/company/replit", counts: C([["sales", 3], ["marketing", 1]]) },
  zoox: { href: "/jobs/company/zoox", counts: C([["operations", 35]]) },
  "tb-main": { href: "/jobs/company/tb-main", counts: C([["engineering", 30]]) },
  nvidia: { href: "/jobs/company/nvidia", counts: C([["engineering", 300]]) },
};
const pageFor = (t: string) => PAGES[t] ?? null;

describe("which employers a well-known employer's baked page names", () => {
  it("the other well-known employers in its sector with an indexable employer page, by field overlap, then the list's order", () => {
    const peers = sectorPeers({ token: "anthropic", wellKnown: WK, pageFor });
    expect(peers.map((p: { name: string }) => p.name)).toEqual(["OpenAI", "Databricks", "Two Boards AI", "Harvey", "Zoox", "Replit"]);
    // Never a page without an indexable employer page, never another sector, never itself.
    expect(peers.map((p: { token: string }) => p.token)).not.toContain("thin");
    expect(peers.map((p: { token: string }) => p.token)).not.toContain("nvidia");
    expect(peers.map((p: { token: string }) => p.token)).not.toContain("anthropic");
  });

  it("an employer is linked by its first board with an indexable page", () => {
    const tb = sectorPeers({ token: "anthropic", wellKnown: WK, pageFor }).find((p: { name: string }) => p.name === "Two Boards AI");
    expect(tb.token).toBe("tb-main");
    expect(tb.href).toBe("/jobs/company/tb-main");
  });

  it(`a mix from fewer than ${SECTOR_MIN_COUNTED} counted roles is listed last, with no field`, () => {
    const replit = sectorPeers({ token: "anthropic", wellKnown: WK, pageFor }).find((p: { name: string }) => p.name === "Replit");
    expect(replit.top).toBeNull();
  });

  it("no list for a board not on the well-known list, a page with too few roles of its own, or fewer than three peers", () => {
    expect(sectorPeers({ token: "initech", wellKnown: WK, pageFor })).toEqual([]);
    expect(sectorPeers({ token: "replit", wellKnown: WK, pageFor: (t: string) => (t === "replit" ? PAGES.replit : pageFor(t)) })).toEqual([]);
    expect(sectorPeers({ token: "anthropic", wellKnown: WK, pageFor: (t: string) => (["anthropic", "openai", "zoox"].includes(t) ? PAGES[t] : null) })).toEqual([]);
  });
});

describe("what the sector block prints", () => {
  const peers = sectorPeers({ token: "anthropic", wellKnown: WK, pageFor });
  const html = sectorPeersHtml({
    peers, sector: "ai", esc,
    heading: "Similar employers in AI", basis: "Similar here means: X (read 2027-01-01).", linkText: "See every well-known employer in AI",
    mostly: (f: string) => `Mostly ${f}`, mostOften: (f: string) => `Most often ${f}`, labelOf: (f: string) => (f === "engineering" ? "Engineering & IT" : f),
  });

  it("the shard's heading, one line on what similar means with its day, each employer's page and largest field, the sector on /companies", () => {
    expect(html).toContain('data-company-peers="sector"');
    expect(html).toContain("<h2>Similar employers in AI</h2>");
    expect(html).toContain("<p>Similar here means: X (read 2027-01-01). Each employer links");
    // Review H1: OpenAI's 42 of 98 is not over half; Zoox's 35 of 35 is.
    expect(html).toContain('<li><a href="/jobs/company/openai">OpenAI</a> — Most often Engineering &amp; IT</li>');
    expect(html).toContain('<li><a href="/jobs/company/zoox">Zoox</a> — Mostly operations</li>');
    expect(html).toContain('<li><a href="/jobs/company/replit">Replit</a></li>');
    expect(html).toContain('<a href="/companies?sector=ai">See every well-known employer in AI</a>');
  });

  it("nothing without peers or a sector", () => {
    const args = { heading: "h", basis: "b", linkText: "l", mostly: (f: string) => f, mostOften: (f: string) => f, labelOf: (f: string) => f, esc };
    expect(sectorPeersHtml({ ...args, peers: [], sector: "ai" })).toBe("");
    expect(sectorPeersHtml({ ...args, peers, sector: null })).toBe("");
  });

  it("the words the bake is handed are the company shard's English, the words React prints", () => {
    const shard = JSON.parse(readFileSync(resolve(ROOT, "src/i18n/shards/company/en.json"), "utf8")).companyProfile;
    expect(shard.similar.sectorTitle).toBe("Similar employers in {{sector}}");
    expect(shard.similar.sectorLink).toBe("See every well-known employer in {{sector}}");
    expect(shard.directory.mostlyField).toBe("Mostly {{field}}");
    expect(shard.directory.mostOftenField).toBe("Most often {{field}}");
    expect(shard.similar.sectorBasisOn).toContain("{{date}}");
    const react = readFileSync(resolve(ROOT, "src/components/jobs/SimilarCompanies.tsx"), "utf8");
    for (const k of ["companyProfile.similar.sectorTitle", "companyProfile.similar.sectorBasisOn", "companyProfile.similar.sectorLink", "companyProfile.directory.mostlyField", "companyProfile.directory.mostOftenField"]) expect(react).toContain(`t("${k}"`);
  });

  it("no word the seeker pages may not say", () => {
    expect(html).not.toMatch(/startup|USAJOBS/i);
    expect(readFileSync(resolve(ROOT, "scripts/prerender-company-peers.mjs"), "utf8")).not.toMatch(/startup|USAJOBS/i);
  });
});
