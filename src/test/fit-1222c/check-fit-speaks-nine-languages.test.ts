/**
 * CHECK FIT SPEAKS ALL NINE LANGUAGES (Check fit round 3).
 *
 * Every string the fit panel, the card's Check fit and tier buttons (with
 * their screen-reader names) and the two pages' fit copy ask for is in each
 * of the site's nine locales, the listing shard included, so no reader gets
 * an English default in the middle of their own language. The new paste
 * copy names no chat assistant but those the site's seeker pages may name.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const SRC = resolve(__dirname, "../..");
const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const read = (rel: string) => readFileSync(resolve(SRC, rel), "utf8");

function merged(locale: string): Record<string, unknown> {
  const out = JSON.parse(read(`i18n/locales/${locale}.json`)) as Record<string, unknown>;
  for (const shard of readdirSync(resolve(SRC, "i18n/shards"))) {
    const p = resolve(SRC, `i18n/shards/${shard}/${locale}.json`);
    if (!existsSync(p)) continue;
    const add = JSON.parse(readFileSync(p, "utf8")) as Record<string, Record<string, unknown>>;
    for (const [ns, v] of Object.entries(add)) out[ns] = { ...((out[ns] as Record<string, unknown>) ?? {}), ...v };
  }
  return out;
}
const lookup = (tree: Record<string, unknown>, key: string): unknown =>
  key.split(".").reduce<unknown>((n, k) => (n && typeof n === "object" ? (n as Record<string, unknown>)[k] : undefined), tree);

const keysIn = (rel: string, filter: RegExp) =>
  [...new Set([...read(rel).matchAll(/\bt\(\s*"([a-zA-Z0-9_.]+)"/g)].map((m) => m[1]).filter((k) => filter.test(k)))];

const KEYS = [
  ...keysIn("components/jobs/fit/FitCheckPanel.tsx", /./),
  ...keysIn("components/jobs/listing/JobCard.tsx", /^(listing\.card\.checkFit|jobsPage\.(match|notScored)|boardUi\.fitScoreTip)/),
  ...keysIn("components/jobs/listing/PostingActions.tsx", /^(fitCheck\.|listing\.actions\.(checkFit|newTab))/),
  ...keysIn("pages/Jobs.tsx", /^fitCheck\./),
  ...keysIn("pages/JobPosting.tsx", /^fitCheck\./),
];

describe("every Check fit string, in every locale", () => {
  it("finds the keys it checks", () => {
    expect(KEYS).toEqual(expect.arrayContaining(["fitCheck.openPosting", "fitCheck.pasteDescLabel", "fitCheck.newTab", "fitCheck.captionNoDescription", "listing.card.checkFitLabel", "jobsPage.notScoredChip"]));
  });
  for (const locale of LOCALES) {
    it(locale, () => {
      const tree = merged(locale);
      const missing = [...new Set(KEYS)].filter((k) => typeof lookup(tree, k) !== "string" || !(lookup(tree, k) as string).trim());
      expect(missing, `${locale} falls back to English for these`).toEqual([]);
    });
  }
  it("the paste copy names no chat assistant", () => {
    for (const locale of LOCALES) {
      const fc = lookup(merged(locale), "fitCheck") as Record<string, string>;
      const text = ["unscoredNoDescription", "openPosting", "pasteDescLabel", "pasteDescPlaceholder", "pasteDescShort", "pasteDescScore"].map((k) => fc[k]).join(" ");
      expect(text, locale).not.toMatch(/Gemini|Copilot|Perplexity|Grok/i);
    }
  });
});
