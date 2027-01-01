/**
 * COMPANIES ROUND 17 (2027-01-01): THE BAKED COMPANY PAGE LINKS ITS PEERS.
 *
 * A crawler that runs no scripts, and every AI answer engine, read a company
 * page that linked no other company page (live probe 2027-01-01, Googlebot
 * UA, /jobs/company/anthropic: 0 links to /jobs/company/<other>), while the
 * React page lists six employers hiring in the same field. The bake now
 * prints that list from its own field lists (scripts/prerender-company-peers.mjs;
 * the wiring into prerender-seo.mjs is companies-1231/r17's patch, held by
 * indexes-r04's claim on that file).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  COMPANY_PEERS_MAX, COMPANY_PEERS_MIN, companyPeers, companyPeersHtml, peerNameKey, peersField,
} from "../../../scripts/prerender-company-peers.mjs";

const ROOT = resolve(__dirname, "../../..");
const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n: number) => n.toLocaleString("en-US");
const emp = (token: string, name: string, n: number) => ({ token, name, n, href: `/jobs/company/${token}` });

describe("which employers a company page names", () => {
  const field = [
    emp("accenture", "Accenture", 900), emp("aecom", "AECOM", 700), emp("anthropic", "Anthropic", 120),
    emp("leidos", "Leidos", 500), emp("accenture-2", "accenture", 450), emp("bosch", "Bosch Group", 400),
    emp("ng", "Northrop Grumman", 300), emp("bjak", "BJAK", 200), emp("zed", "Zed", 100),
  ];

  it("the page's neighbours in the field list: three with more of its roles, three with fewer, in the list's order", () => {
    // Anthropic sits third in the list, the other Accenture board is folded into Accenture:
    // two above it, so the window takes those two and the four below.
    const peers = companyPeers({ token: "anthropic", name: "Anthropic", employers: field });
    expect(peers.map((p) => p.token)).toEqual(["accenture", "aecom", "leidos", "bosch", "ng", "bjak"]);
    expect(peers).toHaveLength(COMPANY_PEERS_MAX);
  });

  it("the window sits around the page, and slides inward at either end of the list (review M2)", () => {
    const list = Array.from({ length: 20 }, (_, i) => emp(`e${i}`, `E${i}`, 100 - i));
    const around = (i: number) => companyPeers({ token: `e${i}`, name: `E${i}`, employers: list }).map((p) => p.token);
    expect(around(10)).toEqual(["e7", "e8", "e9", "e11", "e12", "e13"]);
    expect(around(0)).toEqual(["e1", "e2", "e3", "e4", "e5", "e6"]);
    expect(around(1)).toEqual(["e0", "e2", "e3", "e4", "e5", "e6"]);
    expect(around(19)).toEqual(["e13", "e14", "e15", "e16", "e17", "e18"]);
    // Two pages far apart in the field print different lists.
    expect(around(4)).not.toEqual(around(15));
    // A page the list does not hold gets the list's first employers.
    expect(companyPeers({ token: "x", name: "X", employers: list }).map((p) => p.token)).toEqual(["e0", "e1", "e2", "e3", "e4", "e5"]);
  });

  it("another board of the page's own employer (same name, another token) is not a peer", () => {
    const peers = companyPeers({ token: "accenture", name: "Accenture", employers: field });
    expect(peers.map((p) => p.name)).not.toContain("accenture");
    expect(peers.map((p) => p.token)).not.toContain("accenture-2");
  });

  it("fewer than three is no list", () => {
    expect(COMPANY_PEERS_MIN).toBe(3);
    expect(companyPeers({ token: "a", name: "A", employers: [emp("a", "A", 9), emp("b", "B", 8), emp("c", "C", 7)] })).toEqual([]);
    expect(companyPeers({ token: "a", name: "A", employers: [emp("b", "B", 8), emp("c", "C", 7), emp("d", "D", 6)] })).toHaveLength(3);
    expect(companyPeers({ token: "a", name: "A", employers: undefined })).toEqual([]);
  });

  it("a row with no count, or a count of zero, is skipped rather than printed", () => {
    const rows = [emp("b", "B", 0), { token: "c", name: "C", href: "/jobs/company/c" }, emp("d", "D", 5), emp("e", "E", 4), emp("f", "F", 3)];
    expect(companyPeers({ token: "a", name: "A", employers: rows }).map((p) => p.token)).toEqual(["d", "e", "f"]);
  });

  it("names fold case, accents and punctuation: one employer is one name", () => {
    expect(peerNameKey("L'Oréal")).toBe(peerNameKey("l oreal"));
    expect(peerNameKey("AT&T")).toBe(peerNameKey("at and t"));
  });

  it("the field is the page's largest among the fields its own text links", () => {
    const counts = [{ category: "sales", n: 40 }, { category: "engineering", n: 90 }, { category: "finance", n: 95 }];
    expect(peersField(counts, new Set(["sales", "engineering"]))).toBe("engineering");
    expect(peersField(counts, new Set(["legal"]))).toBeNull();
    expect(peersField([], new Set(["sales"]))).toBeNull();
  });
});

describe("what the block prints", () => {
  const peers = [emp("accenture", "Accenture", 900), emp("at-t", "AT&T", 1), emp("leidos", "Leidos", 1500)];
  const html = companyPeersHtml({
    peers, field: "engineering", fieldLabel: "Engineering & IT",
    heading: "Also hiring in Engineering & IT (any country)", linkText: "See all Engineering & IT jobs",
    readOn: "2027-01-01", esc, fmt,
  });

  it("the shard's heading, each employer's page with its roles in the field, the basis with its day, and the field's page", () => {
    expect(html).toContain("<h2>Also hiring in Engineering &amp; IT (any country)</h2>");
    expect(html).toContain('<li><a href="/jobs/company/accenture">Accenture</a> — 900 Engineering &amp; IT roles</li>');
    expect(html).toContain('<li><a href="/jobs/company/at-t">AT&amp;T</a> — 1 Engineering &amp; IT role</li>');
    expect(html).toContain("1,500 Engineering &amp; IT roles");
    expect(html).toContain("read 2027-01-01");
    expect(html).toMatch(/Staffing agencies and the federal listing site are left out\./);
    expect(html).toContain("that name Engineering &amp; IT among their largest fields, the ones nearest this employer by Engineering &amp; IT roles");
    expect(html).not.toMatch(/three largest/);
    expect(html).toContain('<a href="/jobs/field/engineering">See all Engineering &amp; IT jobs</a>');
  });

  it("nothing at all without peers or a field", () => {
    expect(companyPeersHtml({ peers: [], field: "engineering", fieldLabel: "x", heading: "h", linkText: "l", readOn: null, esc, fmt })).toBe("");
    expect(companyPeersHtml({ peers, field: null, fieldLabel: "x", heading: "h", linkText: "l", readOn: null, esc, fmt })).toBe("");
  });

  it("the words the bake is handed are the company shard's English, the words React prints", () => {
    const en = JSON.parse(readFileSync(resolve(ROOT, "src/i18n/shards/company/en.json"), "utf8")).companyProfile.similar;
    expect(en.title).toBe("Also hiring in {{field}} (any country)");
    expect(en.fieldLink).toBe("See all {{field}} jobs");
    const react = readFileSync(resolve(ROOT, "src/components/jobs/SimilarCompanies.tsx"), "utf8");
    expect(react).toContain('t("companyProfile.similar.title"');
    expect(react).toContain('t("companyProfile.similar.fieldLink"');
  });

  it("no word the seeker pages may not say", () => {
    expect(html).not.toMatch(/startup|USAJOBS/i);
    expect(readFileSync(resolve(ROOT, "scripts/prerender-company-peers.mjs"), "utf8")).not.toMatch(/startup|USAJOBS/i);
  });
});
