// Full debug D10 (frontend, 2027-01-01). At 375 px in German the entry-level
// study's tables ran past the screen edge (headers "Einstiegsstellen" and
// "Anzeigen" ended at 378 and 457 px) and the whole page scrolled sideways,
// because the study HTML put its tables straight into the page with no
// scrolling box. The place table of the pay-laws study had the same shape
// (its laws table already had the box). A table is now held in a box that
// scrolls sideways on its own, can take keyboard focus (tabindex 0) and is
// named in the reader's language (the data-study shard's tableRegionLabel).
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ENTRY_SHARE_EDITIONS, ENTRY_SHARE_LATEST, entryShareHtml, entryBandsHtml, type EntryBandReading } from "@/lib/studies/entry-share-study";
import { PAY_LAWS_EDITIONS, PAY_LAWS_LATEST, payPlaceHtml, type PayPlaceReading } from "@/lib/studies/pay-laws-study";

const shardDir = join(__dirname, "..", "..", "i18n", "shards", "data-study");
const shard = (lang: string) => JSON.parse(readFileSync(join(shardDir, `${lang}.json`), "utf8")).dataStudy as Record<string, string>;
const LANGS = readdirSync(shardDir).filter((f) => f.endsWith(".json")).map((f) => f.replace(".json", ""));

const E = ENTRY_SHARE_EDITIONS.find((x) => x.edition === "2026-12") ?? ENTRY_SHARE_LATEST;
const L = PAY_LAWS_EDITIONS.find((x) => x.edition === "2026-12") ?? PAY_LAWS_LATEST;
const BANDS: EntryBandReading = {
  edition: "2027-01", computed_at: "2027-01-05T10:00:00Z", window_days: 30, audit_years: 3,
  fields: [
    { category: "healthcare", postings: 1000, entry: 200, mid: 300, senior: 100, expert: 0, unspecified: 400, entry_with_description: 150, entry_contradicted: 15 },
    { category: "sales", postings: 500, entry: 50, mid: 50, senior: 0, expert: 0, unspecified: 400, entry_with_description: 40, entry_contradicted: 4 },
  ],
};
// A made-up reading, as in get-found-r22-pay-laws.test.ts: the place table prints only once one is stored.
const PLACE: PayPlaceReading = {
  edition: "2027-01", laws_edition: "2026-12", computed_at: "2027-01-05T03:00:00Z", min_postings: 500,
  regions: [
    { region_code: "US-CO", total: 1000, pay_n: 800, pay_pct: 80 },
    { region_code: "US-WA", total: 3000, pay_n: 2100, pay_pct: 70 },
    { region_code: "US-TX", total: 4000, pay_n: 800, pay_pct: 20 },
    { region_code: "US-FL", total: 2000, pay_n: 600, pay_pct: 30 },
  ],
  countries: [{ country: "US", total: 12000, pay_n: 5000, pay_pct: 41.7 }, { country: "CA", total: 3000, pay_n: 1500, pay_pct: 50 }],
  coverage: { total: 20000, pay_n: 8000, pay_pct: 40, us_total: 12000, us_with_region: 10700, ca_total: 3000, ca_with_region: 900 },
};

/** Every <table> in the HTML, with whether its nearest open ancestor is a named, focusable sideways-scrolling box. */
function tables(html: string): { boxed: boolean; label: string | null }[] {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  return [...doc.querySelectorAll("table")].map((t) => {
    const box = t.parentElement;
    const boxed = !!box && box.classList.contains("overflow-x-auto") && box.getAttribute("tabindex") === "0" && box.getAttribute("role") === "region";
    return { boxed, label: box?.getAttribute("aria-label") ?? null };
  });
}

describe("a study table scrolls inside its own box instead of widening the page", () => {
  const cases: [string, (S: Record<string, string>, lang: string) => string][] = [
    ["the entry-level share table", (S, lang) => entryShareHtml(E, S, { lang, bands: null })],
    ["the entry-level bands table", (S, lang) => entryBandsHtml(BANDS, S, lang)],
    ["the pay-laws place table", (S, lang) => payPlaceHtml(PLACE, L, S, { lang })],
  ];
  for (const [name, make] of cases) {
    it(`${name}: every table is boxed, in every language, and the box is named in that language`, () => {
      for (const lang of LANGS) {
        const S = shard(lang);
        const found = tables(make(S, lang === "en" ? "en-US" : lang));
        expect(found.length, `${name} (${lang}) printed no table`).toBeGreaterThan(0);
        for (const t of found) {
          expect(t.boxed, `${name} (${lang}): a table sits straight in the page`).toBe(true);
          expect(t.label, `${name} (${lang})`).toBe(S.tableRegionLabel);
        }
      }
    });
  }
});
