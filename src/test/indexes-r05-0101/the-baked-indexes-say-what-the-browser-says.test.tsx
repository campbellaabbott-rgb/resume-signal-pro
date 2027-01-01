// THE CRAWLER'S GHOST JOB INDEX AND ENTRY-LEVEL INDEX SAY WHAT THE BROWSER'S
// SAY, IN EVERY LANGUAGE (indexes round 5, 2027-01-01; owner 01-01, "Yes
// translate now").
//
// Round 4 did this for /hiring-trends. Before this round both of these pages
// were English in the body in every locale -- the Entry-Level Index even
// forced its one translated line back to English -- and their bakes printed
// their own English figure lists, other sentences than the browser's. Now
// every sentence is a ghostIndex.* / entryLevelIndex.* key. This renders each
// React page in each of the nine locales and builds the bake's figure section
// with that locale's bundle and number format, over two cases, and holds every
// shared part equal: the answer, the intro and sources line, the tiles, the
// carried note, the re-check rotation, the self-audit, the closure record, How
// we measure, the method list and the links; on the Entry-Level Index the
// stamp, the tiles, the ranking's heading, rows and caption, the fields and
// the method. Only the parts marked data-bake-only are the bake's own.
//
// Red before this round: the bake printed English in every locale and other
// sentences than the browser's, and the React pages printed English bodies.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, waitFor, cleanup, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import i18n from "@/i18n";
import { trendsIntlLocale } from "@/lib/trends-copy";
import { FRESH_FENCE_DAYS } from "@/lib/hiring-trends-trust";
import { SERVING_SOURCE_LIST, servingSourceSummary } from "@/config/ats-vendors";
import { VERIFY_ON_VIEW_AFTER_HOURS } from "@/lib/seo/source-copy";
import { publicSourceLabel } from "@/lib/public-source-label";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    functions: { invoke: async () => ({ data: {} }) },
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

import GhostJobIndex from "@/pages/GhostJobIndex";
import EntryLevelIndex from "@/pages/EntryLevelIndex";

vi.setConfig({ testTimeout: 90_000 });
const ROOT = resolve(__dirname, "../../..");
const SRC = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
type Page = { html: string; lead?: string; tail?: string };
type Built = { ghost: Page & { answer: string | null }; entry: Page };
/** What the served page prints of a builder's output: the prose around the figures. */
const whole = (x: Page) => `${x.lead ?? ""}${x.html}${x.tail ?? ""}`;
const build = (() => {
  const a = SRC.indexOf("// >>> DATA-PAGE FIGURE BUILDER START");
  const b = SRC.indexOf("// <<< DATA-PAGE FIGURE BUILDER END");
  return new Function(`${SRC.slice(a, b)}; return dataPageFigures;`)() as (p: unknown) => Built;
})();
const LOCALES = ["en", "en-GB", "es", "hi", "tl", "de", "fr", "nl", "pt"] as const;
const bundle = (l: string) => JSON.parse(readFileSync(resolve(ROOT, `src/i18n/locales/${l}.json`), "utf8")) as Record<string, Record<string, string>>;

const H = 3_600_000;
const GHOST = {
  total_open: 771681, total_companies: 30100, total_company_names: 27872, closed_90d: 1462394,
  observed_days: 170, median_days_open: 16.5, posted_coverage_pct: 99.56,
};
const AUDIT = {
  sampled: 111, decided: 99, decidedPct: 89.2, live: 97, gone: 2, accuracyPct: 98,
  unknown: 12, unreachable: 9, pageCapped: 3,
  coverage: { missingSources: [{ source: "icims", sharePct: 2 }, { source: "taleo", sharePct: null }], sourcesSampled: 18, sourcesWithRows: 20, coveredSharePct: 97 },
  byVendor: { smartrecruiters: { sampled: 6, accuracyPct: 100 }, ukg: { sampled: 6, accuracyPct: 83 }, workday: { sampled: 6, accuracyPct: 100 } },
  deepened: [{ source: "ukg", firstPassPct: 50, added: 6 }],
};
const ENTRY = { total_entry: 61234, total_open: 771681, companies_with_entry: 5120, remote_entry: 4021, by_category: { engineering: 12000, healthcare: 9000, customer: 4000, other: 3000 } };
const LEADERS = [
  { company: "Acme Health", company_token: "acmehealth", entry_roles: 219, open_roles: 480 },
  { company: "Northwind Retail", company_token: "northwind", entry_roles: 106, open_roles: 300 },
];
const CASES = [
  // Figures two days old: "as of" tiles, a stale audit (no "daily"), all parts.
  { name: "two-day-old figures and a stale audit", ageH: 50, auditAgeH: 60, gStale: [] as string[], stale: [] as string[] },
  // Fresh figures with carried parts on both pages, a daily audit.
  { name: "fresh figures with carried parts", ageH: 1, auditAgeH: 5, gStale: ["median_days_open", "closures"], stale: ["entry_stats", "entry_companies"] },
];

const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const texts = (root: ParentNode, sel: string) => [...root.querySelectorAll(sel)].map((e) => norm(e.textContent));
const tilesOf = (root: ParentNode, sel: string) => [...root.querySelectorAll(`${sel} > *`)].map((t) => [texts(t, "[data-v]"), texts(t, "[data-l]")]);

function ghostParts(root: ParentNode, kind: "react" | "bake") {
  return {
    answer: texts(root, "[data-ghost-answer]"),
    intro: texts(root, "[data-ghost-intro]"),
    counted: texts(root, "[data-ghost-counted]"),
    tiles: tilesOf(root, "[data-ghost-tiles]"),
    carried: texts(root, "[data-ghost-stats-carried]"),
    freshness: texts(root, "[data-ghost-freshness]"),
    auditTitle: texts(root, "[data-ghost-audit] h2"),
    auditLead: texts(root, "[data-ghost-audit-lead]"),
    auditNarrow: texts(root, "[data-ghost-audit-narrow]"),
    auditVendors: texts(root, "[data-ghost-audit-vendors]"),
    auditDeepened: texts(root, "[data-ghost-audit-deepened]"),
    closureTitle: texts(root, "[data-ghost-closure] h2"),
    closure: texts(root, "[data-ghost-closure-text]"),
    howSummary: kind === "react" ? texts(root, "#how-we-measure details summary") : texts(root, "[data-ghost-how] h2"),
    howTerms: kind === "react" ? texts(root, "#how-we-measure details dt") : texts(root, "[data-ghost-how] dt"),
    howMethods: kind === "react" ? texts(root, "#how-we-measure details dd") : texts(root, "[data-ghost-how] dd"),
    methodTitle: texts(root, "[data-ghost-method-title]"),
    method: texts(root, "[data-ghost-method] li"),
    links: texts(root, "[data-ghost-links] a"),
  };
}
function entryParts(root: ParentNode, kind: "react" | "bake") {
  const fields = root.querySelector("[data-entry-fields]");
  return {
    intro: texts(root, "[data-entry-intro]"),
    counted: texts(root, "[data-entry-counted]"),
    basis: texts(root, "[data-entry-basis]"),
    tiles: tilesOf(root, "[data-entry-tiles]"),
    leadersTitle: texts(root, "[data-entry-leaders] h2"),
    rows: [...root.querySelectorAll("[data-entry-row]")].map((r) => texts(r, "[data-c]")),
    leadersCaption: texts(root, "[data-entry-leaders-caption]").map((x) => x.replace(/ Placement cannot be bought\.$/, "")),
    fieldsTitle: fields ? texts(fields, "h2") : [],
    fieldRows: fields ? (kind === "react"
      ? [...fields.querySelectorAll("li")].map((li) => [...li.querySelectorAll(":scope > span")].filter((s) => !s.querySelector("span")).map((s) => norm(s.textContent)).filter(Boolean))
      : [...fields.querySelectorAll("tbody tr")].map((tr) => texts(tr, "td"))) : [],
    methodTitle: texts(root, "[data-entry-method-title]"),
    method: texts(root, "[data-entry-method] li"),
    links: texts(root, "[data-entry-links] a"),
    howSummary: kind === "react" ? texts(root, "main > details summary") : texts(root, "[data-entry-how] h2"),
    howTerms: kind === "react" ? texts(root, "main > details dt") : texts(root, "[data-entry-how] dt"),
    howMethods: kind === "react" ? texts(root, "main > details dd") : texts(root, "[data-entry-how] dd"),
  };
}

function payload(c: (typeof CASES)[number], now: number) {
  const at = new Date(now - c.ageH * H).toISOString();
  return {
    at,
    stats: { computed_at: at, stale_parts: c.stale, ghost_stats: { ...GHOST, computed_at: at, stale_parts: c.gStale }, entry_stats: ENTRY, entry_companies: LEADERS },
    audit: { ...AUDIT, at: new Date(now - c.auditAgeH * H).toISOString() },
    freshness: { boards: 30211, p50_min: 42.4, p95_min: 311, computed_at: at },
  };
}
function bake(lng: string, c: (typeof CASES)[number], now: number) {
  const p = payload(c, now);
  const out = build({
    stats: p.stats, audit: p.audit, freshness: p.freshness, now, fenceDays: FRESH_FENCE_DAYS,
    indexCopy: bundle(lng), indexLocale: trendsIntlLocale(lng), sourceList: SERVING_SOURCE_LIST, sourceSummary: servingSourceSummary(),
    recheckHours: VERIFY_ON_VIEW_AFTER_HOURS, systemName: (s: string) => publicSourceLabel(s) ?? s,
    fieldHref: () => null,
  });
  const doc = (html: string) => { const d = document.createElement("div"); d.innerHTML = html; return d; };
  const g = doc(`${out.ghost.answer ? `<p data-ghost-answer="">${out.ghost.answer}</p>` : ""}${whole(out.ghost)}`);
  return { ghost: ghostParts(g, "bake"), entry: entryParts(doc(whole(out.entry)), "bake"), answer: out.ghost.answer ?? "" };
}
async function reactGhost(lng: string, c: (typeof CASES)[number], now: number) {
  const p = payload(c, now);
  rpc.mockImplementation((fn: string) => Promise.resolve({ data:
    fn === "get_stats_cache" ? { computed_at: p.at, stale_parts: [], ghost_stats: p.stats.ghost_stats }
      : fn === "get_audit_result" ? p.audit
        : fn === "get_freshness_stats" ? [p.freshness] : null }));
  render(<HelmetProvider><MemoryRouter><GhostJobIndex /></MemoryRouter></HelmetProvider>);
  await waitFor(() => {
    expect(document.querySelector("[data-ghost-audit-lead]")).not.toBeNull();
    expect(document.querySelector("[data-ghost-freshness]")).not.toBeNull();
    expect(document.querySelector("[data-ghost-answer]")).not.toBeNull();
  }, { timeout: 8000 });
  return ghostParts(document.body, "react");
}
async function reactEntry(lng: string, c: (typeof CASES)[number], now: number) {
  const p = payload(c, now);
  rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "get_stats_cache" ? p.stats : null }));
  render(<HelmetProvider><MemoryRouter><EntryLevelIndex /></MemoryRouter></HelmetProvider>);
  await waitFor(() => expect(document.querySelector("[data-entry-row]")).not.toBeNull(), { timeout: 8000 });
  return entryParts(document.body, "react");
}
async function useLocale(lng: string) {
  i18n.addResourceBundle(lng, "translation", bundle(lng), true, true);
  await act(async () => { await i18n.changeLanguage(lng); });
}

afterEach(() => { cleanup(); rpc.mockReset(); });

describe("the baked Ghost Job Index says what the browser says", () => {
  for (const lng of LOCALES) {
    it(`${lng}: every shared part, in both cases`, async () => {
      await useLocale(lng);
      for (const c of CASES) {
        const now = Date.now();
        const r = await reactGhost(lng, c, now);
        const b = bake(lng, c, now);
        // The bake's answer adds the re-check's share; the browser's is its first sentence.
        expect(r.answer.length, `${lng} ${c.name} answer`).toBe(1);
        expect(norm(b.answer).slice(0, r.answer[0].length), `${lng} ${c.name} answer`).toBe(r.answer[0]);
        const { answer: _ra, ...rest } = r;
        const { answer: _ba, ...brest } = b.ghost;
        // The one designed difference: a stale re-check is dated against the
        // page's build in the bake (bakeAuditStale), against now in the browser.
        const g = bundle(lng).ghostIndex;
        const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const [pre, post] = g.auditStale.split("{{age}}");
        const [bpre, bpost] = g.bakeAuditStale.split("{{age}}");
        const stale = new RegExp(`${esc(pre)}(.+?)${esc(post)}`);
        rest.auditLead = rest.auditLead.map((x) => x.replace(stale, (_m, age: string) => `${bpre}${age}${bpost}`));
        for (const k of Object.keys(rest) as (keyof typeof rest)[]) {
          expect(brest[k], `${lng} ${c.name} ${k}`).toEqual(rest[k]);
          if (k !== "carried" || c.gStale.length) expect(rest[k].length, `${lng} ${c.name} ${k} is printed`).toBeGreaterThan(0);
        }
        if (lng !== "en" && lng !== "en-GB") {
          const en = bundle("en").ghostIndex;
          expect(r.intro[0]).not.toBe(en.intro);
          expect(r.auditTitle[0]).not.toBe(en.auditTitle);
        }
        cleanup();
      }
    });
  }
});

describe("the baked Entry-Level Index says what the browser says", () => {
  for (const lng of LOCALES) {
    it(`${lng}: every shared part, in both cases`, async () => {
      await useLocale(lng);
      for (const c of CASES) {
        const now = Date.now();
        const r = await reactEntry(lng, c, now);
        const b = bake(lng, c, now).entry;
        for (const k of Object.keys(r) as (keyof typeof r)[]) {
          expect(b[k], `${lng} ${c.name} ${k}`).toEqual(r[k]);
          expect(r[k].length, `${lng} ${c.name} ${k} is printed`).toBeGreaterThan(0);
        }
        if (lng !== "en" && lng !== "en-GB") expect(r.intro[0]).not.toBe(bundle("en").entryLevelIndex.intro);
        cleanup();
      }
    });
  }
});

describe("the new keys, in all nine locales", () => {
  const en = bundle("en");
  const ph = (s: string) => (s.match(/\{\{\s*\w+\s*\}\}|<\/?\w+>/g) ?? []).sort();
  it("carry every key with the English placeholders and tags, and never the federal site's name", () => {
    for (const l of LOCALES) {
      const b = bundle(l);
      for (const ns of ["ghostIndex", "entryLevelIndex"] as const) {
        for (const [k, v] of Object.entries(en[ns])) {
          expect(typeof b[ns][k], `${l} ${ns}.${k}`).toBe("string");
          expect(ph(b[ns][k]), `${l} ${ns}.${k}`).toEqual(ph(v));
          expect(b[ns][k], `${l} ${ns}.${k}`).not.toMatch(/usajobs/i);
        }
      }
    }
  });
});
