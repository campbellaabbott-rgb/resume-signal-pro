// Full debug D10 (frontend, 2027-01-01), the held half of
// a-table-wider-than-a-phone-scrolls-in-its-own-box.test.ts. At 375 px in
// German the pay-transparency study's table ran to 483 px ("Mit
// Arbeitsmodell") and widened the whole page. The listing-age study's three
// tables had the same shape. Every study table is now held in a named,
// focusable box that scrolls sideways on its own.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PAY_STUDY_EDITIONS, PAY_STUDY_LATEST, payStudyHtml } from "@/lib/studies/pay-transparency-study";
import { LISTING_AGE_EDITIONS, LISTING_AGE_LATEST, listingAgeHtml, listingAgeBandsHtml, type ListingAgeBandReading } from "@/lib/studies/listing-age-study";

const shardDir = join(__dirname, "..", "..", "i18n", "shards", "data-study");
const shard = (lang: string) => JSON.parse(readFileSync(join(shardDir, `${lang}.json`), "utf8")).dataStudy as Record<string, string>;
const LANGS = readdirSync(shardDir).filter((f) => f.endsWith(".json")).map((f) => f.replace(".json", ""));

const P = PAY_STUDY_EDITIONS.find((x) => x.edition === "2026-12") ?? PAY_STUDY_LATEST;
const A = LISTING_AGE_EDITIONS.find((x) => x.edition === "2026-12") ?? LISTING_AGE_LATEST;
// A made-up reading, as in get-found-r23-listing-age.test.ts: the band table prints only once one is stored.
const BANDS: ListingAgeBandReading = {
  edition: "2027-01", computed_at: "2027-01-05T10:00:00Z", max_days: 90, window_days: 30, min_postings: 500,
  long_open_last_write: "2027-01-05T09:00:00Z",
  board_read_max_days: 3, stale_rows_in_postings: 0,
  boards: { greenhouse: { read: 90, all: 100 }, workable: { read: 50, all: 50 }, ashby: { read: 40, all: 40 }, personio: { read: 10, all: 10 } },
  systems: [
    { source: "greenhouse", dated: 2000, d0_30: 1400, d31_60: 400, d61_90: 200 },
    { source: "workable", dated: 1000, d0_30: 900, d31_60: 60, d61_90: 40 },
    { source: "ashby", dated: 800, d0_30: 700, d31_60: 80, d61_90: 20 },
    { source: "personio", dated: 100, d0_30: 90, d31_60: 5, d61_90: 5 },
  ],
} as ListingAgeBandReading;

function tables(html: string): { boxed: boolean; label: string | null }[] {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  return [...doc.querySelectorAll("table")].map((t) => {
    const box = t.parentElement;
    const boxed = !!box && box.classList.contains("overflow-x-auto") && box.getAttribute("tabindex") === "0" && box.getAttribute("role") === "region";
    return { boxed, label: box?.getAttribute("aria-label") ?? null };
  });
}

describe("the pay and listing-age study tables scroll inside their own box", () => {
  const cases: [string, (S: Record<string, string>, lang: string) => string][] = [
    ["the pay-transparency study", (S, lang) => payStudyHtml(P, S, { lang })],
    ["the listing-age study", (S, lang) => listingAgeHtml(A, S, { lang, bands: null })],
    ["the listing-age bands", (S, lang) => listingAgeBandsHtml(BANDS, S, lang)],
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
