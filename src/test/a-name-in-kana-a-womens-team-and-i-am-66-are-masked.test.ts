/**
 * A NAME IN KANA, A WOMEN'S TEAM AND "I AM 66" ARE MASKED (S14X-105, S14X-106).
 *
 * WHAT WAS WRONG. Shortlist's redactor read 氏名 山田 花子 as the candidate's
 * name, but the reading printed beside it on every Japanese résumé
 * (ふりがな やまだ はなこ) reached the scorer, so the name passed in kana; a
 * name written with the ideographic space (山田　花子) was found and never
 * masked; a ふりがな label on a line of its own was taken for the name. In
 * English, "Captain, Women's Basketball Team" told the scorer the
 * candidate's sex, and "I am 66 and semi-retired" passed because the age rule
 * wanted "years" or a stop right after the number.
 *
 * WHAT HOLDS NOW: the reading beside a labelled name (a ふりがな / フリガナ /
 * よみ line above or below, or a bare kana line directly above) is masked as
 * written and part by part, but never inside a longer word of its own script;
 * a team, league, club, squad, choir or crew named by its members' sex loses
 * the possessive and keeps the sport; the age rule takes a following word and
 * never a figure. The near misses below are job evidence and reach the scorer
 * exactly as written, as the 314-line corpus does
 * (shortlist-redaction-passed-english-prose-proxies.test.ts).
 */
import { describe, expect, it } from "vitest";
import { redactForScoring } from "../../supabase/functions/shortlist-evaluate/redaction";

const wrap = (line: string) => `Jane Okafor\n\nEXPERIENCE\n${line}\nNext line stays too`;
const body = (line: string) => redactForScoring(wrap(line)).redacted.split("\n")[3];

describe("a Japanese résumé's name reading never reaches the scorer", () => {
  it("the ふりがな line above the 氏名 line is masked with the name", () => {
    const r = redactForScoring("履歴書\nふりがな やまだ はなこ\n氏名 山田 花子\n生年月日 1990年1月1日\n職務経歴書\n株式会社ABCで法人営業を担当");
    expect(r.redacted).not.toMatch(/やまだ|はなこ|山田|花子/);
    expect(r.redacted).toContain("ふりがな [CANDIDATE]");
    expect(r.redacted).toContain("株式会社ABCで法人営業を担当");
    expect(r.exclusionsApplied.find((e) => e.feature === "candidate_name")?.count).toBe(2);
  });

  it("a bare kana line directly above the name, and a name written with the ideographic space", () => {
    const r = redactForScoring("履歴書\nやまだ　はなこ\n氏名　山田　花子\n職歴\n山田花子として登録");
    expect(r.redacted).not.toMatch(/やまだ|はなこ|山田|花子/);
    expect(r.redacted).toContain("職歴");
  });

  it("a katakana reading below the name goes wherever it is written, and a longer katakana word keeps its letters", () => {
    const r = redactForScoring("履歴書\n氏名 佐藤 幸\nフリガナ：サトウ サチ\n職歴\nサトウ サチとして登録\nマサチューセッツ工科大学で研究");
    expect(r.redacted).not.toMatch(/サトウ|佐藤/);
    expect(r.redacted).toContain("[CANDIDATE]として登録");
    expect(r.redacted).toContain("マサチューセッツ工科大学で研究");
  });

  it("a ふりがな label on a line of its own is not taken for the name", () => {
    const r = redactForScoring("履歴書\nふりがな\n氏名 山田花子\n職歴");
    expect(r.redacted).not.toContain("山田花子");
    expect(r.redacted).toContain("ふりがな");
  });

  it("a bare kana line that is not the name's reading stays, and a hiragana run keeps its letters", () => {
    const bare = redactForScoring("履歴書\nけんきゅう かいはつ ぶ\n氏名 山田 花子\n職歴");
    expect(bare.redacted).toContain("けんきゅう かいはつ ぶ");
    expect(bare.redacted).not.toContain("山田");
    const run = redactForScoring("履歴書\nふりがな やまだ はな\n氏名 山田 花\n職歴\nはな として登録\n顧客とのはなしあいを担当");
    expect(run.redacted).not.toMatch(/やまだ|山田/);
    expect(run.redacted).toContain("[CANDIDATE] として登録");
    expect(run.redacted).toContain("顧客とのはなしあいを担当");
  });
});

describe("English prose that tells the scorer sex or age", () => {
  it("a team named by its players' sex loses the possessive and keeps the sport", () => {
    expect(body("Captain, Women's Basketball Team")).toBe("Captain, [REDACTED] Basketball Team");
    expect(body("Played four seasons on the men’s varsity rugby team")).toBe("Played four seasons on the [REDACTED] varsity rugby team");
    expect(body("Assistant coach for the girls' volleyball team")).toBe("Assistant coach for the [REDACTED] volleyball team");
    expect(body("Stroke seat in the womens rowing crew")).toBe("Stroke seat in the [REDACTED] rowing crew");
  });

  it("an age followed by a word is masked", () => {
    expect(body("I am 66 and semi-retired, looking for part-time work")).toBe("[REDACTED] and semi-retired, looking for part-time work");
    expect(body("I'm 58 now and ready for a new challenge")).toBe("[REDACTED] now and ready for a new challenge");
    expect(body("I am 66")).toBe("[REDACTED]");
  });

  it("job evidence beside those words reaches the scorer exactly as written", () => {
    const EVIDENCE = [
      "Merchandiser for the women's apparel team",
      "Product manager, men's footwear team",
      "Women's health product manager at a medtech startup",
      "Senior buyer, menswear and womenswear",
      "Led a team of 12 across men's and women's categories",
      "Coached a mixed team of 40 volunteers",
      "Sponsorship lead for the national soccer league",
      "I'm 15.2% ahead of quota this year",
      "I am 24/7 on call for the payments platform",
      "I'm 10 for 10 on quarterly targets",
      "I am 12 months into a part-time MBA",
      "I am 100% remote and available immediately",
    ];
    const lost = EVIDENCE.filter((line) => body(line) !== line);
    expect(lost).toEqual([]);
  });
});
