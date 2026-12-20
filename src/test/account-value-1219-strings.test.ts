// @vitest-environment node
/**
 * THE TRACKER'S BOARD FACTS AND THE INSIGHTS PANEL SPEAK NINE LANGUAGES (2026-12-19).
 *
 * TrackerRowIntel and ApplicationInsights ask t() only for keys every bundle
 * the app serves holds, the new accountView lines are translated rather than
 * English copies, each keeps the placeholders its English line has, en-GB
 * says CV, and no seeker line names an AI.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { codeOf } from "./helpers/strip-comments";
import { LOCALE_FILES, readLocale } from "./helpers/locale-strings";

const root = resolve(__dirname, "../..");
const FILES = [
  "src/components/account/TrackerRowIntel.tsx",
  "src/components/account/ApplicationInsights.tsx",
];
const keysOf = (file: string) =>
  [...new Set([...codeOf(readFileSync(resolve(root, file), "utf8")).matchAll(/\bt\(\s*["']([A-Za-z0-9_.-]+)["']/g)].map((m) => m[1]))];
const at = (bundle: Record<string, unknown>, k: string) =>
  k.split(".").reduce<unknown>((o, p) => (o && typeof o === "object" ? (o as Record<string, unknown>)[p] : undefined), bundle);
const shard = (lng: string) => JSON.parse(readFileSync(resolve(root, `src/i18n/shards/account/${lng}.json`), "utf8")).accountView as Record<string, string>;
// The page's own new lines from the debug pass's six defects (Account.tsx).
const PAGE_KEYS = ["matchingSaveFailed", "trackerCapReached", "trackerAddFailed", "followUpSaveFailed", "interviewSaveFailed", "deleteFailed", "weekCountCapped"];
// A counted line is held as its plural forms: the key read is its "_other" leaf.
const leafOf = (k: string) => (typeof shard("en")[k] === "string" ? k : `${k}_other`);
const NEW_KEYS = ([...new Set([...FILES.flatMap(keysOf).filter((k) => k.startsWith("accountView.")).map((k) => k.slice("accountView.".length)), ...PAGE_KEYS])]).map(leafOf);
const placeholders = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("the tracker facts and the insights panel, in every language", () => {
  it("the page asks for each of its new keys", () => {
    const page = codeOf(readFileSync(resolve(root, "src/pages/Account.tsx"), "utf8"));
    for (const k of PAGE_KEYS) expect(page, k).toContain(`"accountView.${k}"`);
  });

  it("reads the keys it says", () => {
    expect(NEW_KEYS).toEqual(expect.arrayContaining(["intelChecked", "intelHiring", "intelPay", "insightsTitle", "insightsRate", "insightsNextNoReplies", "insightsTally"]));
    expect(LOCALE_FILES).toHaveLength(9);
  });

  it.each(FILES)("%s asks only for keys all nine bundles hold", (file) => {
    const missing: string[] = [];
    for (const lf of LOCALE_FILES) {
      const bundle = readLocale(lf);
      for (const k of keysOf(file)) if (typeof at(bundle, k) !== "string" && typeof at(bundle, `${k}_other`) !== "string") missing.push(`${lf}: ${k}`);
    }
    expect(missing).toEqual([]);
  });

  it.each(["de", "es", "fr", "hi", "nl", "pt", "tl"])("%s translates the new lines and keeps their placeholders", (lng) => {
    const en = shard("en");
    const tr = shard(lng);
    const same = NEW_KEYS.filter((k) => tr[k] === en[k] && !/^\{\{|^Open$/.test(en[k]));
    // A handful of short words can legitimately coincide; most must differ.
    expect(same.length, `${lng} copies English: ${same.join(", ")}`).toBeLessThanOrEqual(2);
    for (const k of NEW_KEYS) expect(placeholders(tr[k] ?? ""), `${lng} ${k}`).toEqual(placeholders(en[k]));
  });

  it("en-GB says CV where en says résumé", () => {
    const gb = shard("en-GB");
    for (const k of NEW_KEYS) expect(gb[k], k).not.toMatch(/résumé/i);
  });

  it("no new line names an AI product", () => {
    for (const lf of LOCALE_FILES) {
      const s = shard(lf.replace(/\.json$/, ""));
      for (const k of NEW_KEYS) expect(s[k], `${lf} ${k}`).not.toMatch(/\b(?:GPT|Gemini|Copilot|Perplexity|Llama|Mistral)\b/i);
    }
  });
});
