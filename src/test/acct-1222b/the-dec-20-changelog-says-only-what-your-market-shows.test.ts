// @vitest-environment node
/**
 * THE 20 DECEMBER CHANGELOG SAYS ONLY WHAT YOUR MARKET STILL SHOWS (acct 2026-12-22).
 *
 * The entry said Your market shows who is hiring most for the role and
 * whether the work is remote, hybrid or on-site. Both blocks were cut from the
 * card on 2026-12-21. The two clauses are gone in all nine languages, and
 * section 52k no longer asks the live page for those blocks' keys, nor for the
 * Emails & alerts heading that was replaced on purpose.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const KEY = "yourMarketAndKnowYourNumberShowWhatPostingsForYourRoleState";
const entry = (l: string) => JSON.parse(read(`src/i18n/changelog/${l}.json`)).changelogEntries[KEY] as { title: string; description: string };
const CUT: Record<string, RegExp> = {
  en: /hiring most|remote, hybrid|on-site/, "en-GB": /hiring most|remote, hybrid|on-site/,
  de: /am meisten dafür einstellt|remote, hybrid|vor Ort/, es: /contrata más|híbrido|presencial/,
  fr: /recrute le plus|hybride|sur site/, hi: /सबसे ज़्यादा भर्ती|हाइब्रिड|ऑफ़िस/,
  nl: /het meest voor aanneemt|hybride|op locatie/, pt: /mais contrata|híbrido|presencial/,
  tl: /pinakamaraming nagha-hire|hybrid|on-site/,
};

describe("the Your market entry", () => {
  it.each(Object.keys(CUT))("%s names neither who hires most nor the work mode, and still names pay and skills", (l) => {
    const d = entry(l).description;
    expect(d).not.toMatch(CUT[l]);
    expect(d.length).toBeGreaterThan(200);
  });

  it("British English is the US text with CV for résumé", () => {
    expect(entry("en-GB").description).toBe(entry("en").description.replace(/résumé/g, "CV"));
    expect(entry("en").description).toContain("and shows the pay those postings state at your level and the skills they ask for, marking the ones your résumé doesn't name yet.");
  });
});

describe("section 52k", () => {
  const s = read("scripts/verify-deploy.d/52k-changelog1219.sh");
  it("asks the live page for no cut key", () => {
    expect(s).not.toMatch(/T\("mktEmployersTitle"\)|T\("mktModeTitle"\)|"settingsCards\.notif\.hereTitle"/);
    expect(s).toContain('keysCheck("K1", ACC, "acc", [T("mktTitle"), T("mktTermAdd"), T("mktPayLevelLeftOut")]');
    expect(s).toContain('keysCheck("E1", ACC, "acc", ["settingsCards.notif.otherTitle"]');
  });
  it("each claim's words are in the entry's English description", () => {
    const claims = /<<'VD52K_CLAIMS'\n([\s\S]*?)\nVD52K_CLAIMS\n/.exec(s)![1].split("\n").map((x) => x.split("|"));
    const en = entry("en").description;
    for (const [check, id, ...w] of claims.filter((c) => c[1] === KEY)) expect(en, check).toContain(w.join("|"));
    expect(claims.some((c) => c[1] === KEY && c[0] === "K1")).toBe(true);
  });
});
