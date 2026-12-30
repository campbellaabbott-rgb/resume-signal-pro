// @vitest-environment node
/**
 * ACCOUNTS ROUND 4: EVERY NEW STRING IS IN THE NINE LANGUAGES, WITH ITS
 * PLACEHOLDERS, AND THE FILTER WORDS READ RIGHT.
 *
 * Every key round 4's code asks for (accountView.ss*, accountView.alert*,
 * jobAlerts.sentTo / wrongAddress) exists in each locale's shard, keeps the
 * English placeholders, and a plural carries both forms; Tagalog's "one" form
 * covers 1, 2, 3, 5, 7, 8 and more, so it must carry the count. Seeker copy
 * names AI only as Claude or ChatGPT.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { TFunction } from "i18next";
import { describeSearchFilters, searchFilterChips } from "@/lib/saved-search-filters";

const ROOT = resolve(__dirname, "../../..");
const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const shard = (dir: string, loc: string) => JSON.parse(readFileSync(resolve(ROOT, `src/i18n/shards/${dir}/${loc}.json`), "utf8"));
const FILES = ["src/components/account/PauseChooser.tsx", "src/components/account/SavedSearchesCard.tsx", "src/components/account/EmailAlertsList.tsx", "src/lib/saved-search-filters.ts", "src/components/account/NotificationsPanel.tsx"];
const keysAsked = (() => {
  const out = new Set<string>();
  for (const f of FILES) {
    const src = readFileSync(resolve(ROOT, f), "utf8");
    for (const m of src.matchAll(/t\("accountView\.((?:ss(?:F(?!it)|Rename|Pause|Resume)|alert)[A-Za-z]*)"/g)) out.add(m[1]);
  }
  return [...out];
})();
const PLURAL = new Set(["ssFEmployers", "ssFYears", "ssFFresh", "ssPauseDays"]);
const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("the round's strings", () => {
  it("finds the keys the code asks for", () => {
    expect(keysAsked.length).toBeGreaterThan(55);
  });

  for (const loc of LOCALES) {
    it(`${loc}: every key, its placeholders, both plural forms`, () => {
      const acc = shard("account", loc).accountView as Record<string, string>;
      const en = shard("account", "en").accountView as Record<string, string>;
      for (const k of keysAsked) {
        if (PLURAL.has(k)) {
          for (const form of ["_one", "_other"]) {
            expect(acc[k + form], `${loc} ${k}${form}`).toBeTruthy();
            expect(vars(acc[k + form]), `${loc} ${k}${form}`).toEqual(["count"]);
          }
        } else {
          expect(acc[k], `${loc} ${k}`).toBeTruthy();
          expect(vars(acc[k]), `${loc} ${k}`).toEqual(vars(en[k]));
        }
      }
      const ja = shard("job-alerts", loc).jobAlerts as Record<string, string>;
      expect(vars(ja.sentTo)).toEqual(["email"]);
      expect(ja.wrongAddress).toBeTruthy();
    });
  }

  it("names AI only as Claude or ChatGPT", () => {
    for (const loc of LOCALES) {
      const text = JSON.stringify(shard("account", loc).accountView);
      expect(text).not.toMatch(/\b(Gemini|Copilot|Perplexity|Grok|an AI assistant)\b/i);
    }
  });
});

describe("the filter words", () => {
  const t = ((k: string, d: string, o?: Record<string, unknown>) => {
    let s = typeof o?.count === "number" && d.includes("{{count}}") ? d : d;
    for (const [name, v] of Object.entries(o ?? {})) s = s.split(`{{${name}}}`).join(String(v));
    return s;
  }) as unknown as TFunction;

  it("names each kind once, skips what it does not know, and says the whole board for none", () => {
    expect(describeSearchFilters({ q: "nurse", remote: true, company: "acme", maxYears: 3, payBasis: "hourly", hasStatedPay: true, includeUnstatedPay: true, department: "ICU", vendor: "workday,greenhouse", nonsense: 1 }, t).map((c) => c.key))
      .toEqual(["q", "workMode", "companies", "maxYears", "payBasis", "hasStatedPay", "includeUnstatedPay", "department", "vendor"]);
    expect(searchFilterChips({}, t)).toEqual([{ key: "all", text: "Every job on the board" }]);
    expect(searchFilterChips(null, t)).toEqual([{ key: "all", text: "Every job on the board" }]);
    expect(describeSearchFilters({ category: "healthcare", includeUncategorised: true, salaryCeiling: 90000 }, t).map((c) => c.text))
      .toEqual(["Field: healthcare", "Also roles with no field", "Pay up to 90,000"]);
    // Zero and junk are the controls' off positions, never a chip.
    expect(describeSearchFilters({ maxYears: 0, salaryFloor: "", maxAgeDays: -3, workMode: "space" }, t)).toEqual([]);
  });
});
