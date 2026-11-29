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
 * THE FIRST FIX WENT TOO FAR (review of 2026-11-28). It masked a hiragana
 * part of the reading wherever no hiragana touched it, so kanji and katakana
 * were word edges: もり けん cost "見積もり書" and "けん引免許" a word, たかはし
 * まい cost "住まい探し". And any kana line directly above a name written in
 * one part ("氏名 山田花子") was taken for its reading, so a katakana heading
 * ("プロフィール", "キャリアサマリー") was masked as a heading and as evidence.
 *
 * WHAT HOLDS NOW: the reading row (a ふりがな / フリガナ / よみ line above or
 * below the labelled name) is masked, and the whole reading wherever no
 * letter touches it (a katakana one, run together or joined by a middle dot,
 * wherever a katakana part may stand); a part of it is masked on its own, a
 * hiragana part only between spaces or line ends, a katakana part only where
 * no katakana, kanji, Latin letter, digit or middle dot touches it
 * ("サチとして" loses it, "ケイ・エス株式会社" keeps it); a bare kana line
 * above the name is its reading only in hiragana, in a reading's shape (as
 * many parts as the name, each fitting its own, no small vowel; or, beside a
 * name written in one part, one or two parts that fit it); a katakana line
 * there is one only under フリガナ on a line of its own. The Japanese corpus
 * (fixtures/shortlist-japanese-reading-corpus-2026-11-28.json: 443 real
 * lines that hold a reading inside a word, 400 real katakana words, set one
 * and two to a line) holds both. A team, league, club, squad, choir or crew
 * named by its members' sex loses the possessive and keeps the sport; the age
 * rule takes a following word and never a figure. The English near misses
 * below reach the scorer exactly as written, as the 314-line corpus does
 * (shortlist-redaction-passed-english-prose-proxies.test.ts).
 *
 * THE SECOND REVIEW (2026-11-28). A bare katakana line in two words above a
 * name written in two parts was taken for its reading: "システム エンジニア"
 * above 氏名 山田 花子 lost the title, and システム and エンジニア were masked
 * across the résumé wherever hiragana or punctuation touched them
 * ("[CANDIDATE]の設計"). And the middle dot was not part of a katakana word,
 * so the reading タナカ ケイ cost "ケイ・エス株式会社" its company.
 */
import { describe, expect, it } from "vitest";
import { redactForScoring } from "../../supabase/functions/shortlist-evaluate/redaction";
import corpus from "./fixtures/shortlist-japanese-reading-corpus-2026-11-28.json";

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

describe("a reading part inside a Japanese word is never the name", () => {
  it("けん引免許, 見積もり書の作成 and 住まい探し reach the scorer word for word, and the reading row does not", () => {
    const mori = redactForScoring("履歴書\nふりがな もり けん\n氏名 森 健\n免許・資格\n大型自動車第一種運転免許、けん引免許\n職歴\n見積もり書の作成");
    expect(mori.redacted).toBe("履歴書\nふりがな [CANDIDATE]\n氏名 [CANDIDATE]\n免許・資格\n大型自動車第一種運転免許、けん引免許\n職歴\n見積もり書の作成");
    const mai = redactForScoring("ふりがな たかはし まい\n氏名 高橋 舞\n住まい探しの営業");
    expect(mai.redacted).toBe("ふりがな [CANDIDATE]\n氏名 [CANDIDATE]\n住まい探しの営業");
    const surnameAlone = redactForScoring("履歴書\nふりがな もり けんいち\n氏名 森 健一\n職歴\n見積もり書の作成");
    expect(surnameAlone.redacted).toBe("履歴書\nふりがな [CANDIDATE]\n氏名 [CANDIDATE]\n職歴\n見積もり書の作成");
  });

  it("a reading part beside a middle dot is a company's, and the name written with a middle dot is masked whole", () => {
    expect(redactForScoring("履歴書\nフリガナ タナカ ケイ\n氏名 田中 圭\n職歴\nケイ・エス株式会社").redacted)
      .toBe("履歴書\nフリガナ [CANDIDATE]\n氏名 [CANDIDATE]\n職歴\nケイ・エス株式会社");
    expect(redactForScoring("履歴書\nフリガナ\nモリ ケン\n氏名 森 健\n職歴\nケン・コーポレーション、モリ・ビルディング").redacted)
      .toBe("履歴書\nフリガナ\n[CANDIDATE]\n氏名 [CANDIDATE]\n職歴\nケン・コーポレーション、モリ・ビルディング");
    expect(redactForScoring("履歴書\nフリガナ タナカ ケイ\n氏名 田中 圭\n職歴\nタナカ・ケイとして登録").redacted)
      .toBe("履歴書\nフリガナ [CANDIDATE]\n氏名 [CANDIDATE]\n職歴\n[CANDIDATE]として登録");
  });

  it("a katakana heading above a name written in one part stays a heading and stays evidence, and a hiragana reading there is masked", () => {
    expect(redactForScoring("履歴書\nプロフィール\n氏名 山田花子\n職歴\nプロフィール作成とマーケティング").redacted)
      .toBe("履歴書\nプロフィール\n氏名 [CANDIDATE]\n職歴\nプロフィール作成とマーケティング");
    expect(redactForScoring("職務経歴書\nキャリアサマリー\n氏名 山田花子\nキャリアサマリーを記載").redacted)
      .toBe("職務経歴書\nキャリアサマリー\n氏名 [CANDIDATE]\nキャリアサマリーを記載");
    expect(redactForScoring("履歴書\nスキル\n氏名 山田花子\n職歴\nスキルを活かした提案").redacted)
      .toBe("履歴書\nスキル\n氏名 [CANDIDATE]\n職歴\nスキルを活かした提案");
    expect(redactForScoring("履歴書\nやまだはなこ\n氏名 山田花子\n職歴").redacted).toBe("履歴書\n[CANDIDATE]\n氏名 [CANDIDATE]\n職歴");
  });
});

type Kana = { kanji: string; hira: string; kata: string };
const HANAKO: Kana = { kanji: "花子", hira: "はなこ", kata: "ハナコ" };
const YAMADA: Kana = { kanji: "山田", hira: "やまだ", kata: "ヤマダ" };
/** The five ways a 履歴書 writes a name's reading, with the line as its job evidence. */
const readingRows = (s: Kana, g: Kana, line: string) => [
  `履歴書\nふりがな ${s.hira} ${g.hira}\n氏名 ${s.kanji} ${g.kanji}\n職歴\n${line}`,
  `履歴書\n氏名 ${s.kanji} ${g.kanji}\nフリガナ ${s.kata} ${g.kata}\n職歴\n${line}`,
  `履歴書\n${s.hira} ${g.hira}\n氏名 ${s.kanji} ${g.kanji}\n職歴\n${line}`,
  `履歴書\n${s.hira}${g.hira}\n氏名 ${s.kanji}${g.kanji}\n職歴\n${line}`,
  `履歴書\nフリガナ\n${s.kata} ${g.kata}\n氏名 ${s.kanji} ${g.kanji}\n職歴\n${line}`,
];

describe("the Japanese corpus: real lines and real headings beside a name read in kana", () => {
  it(`${corpus.evidence.length} real lines that hold a reading inside a word reach the scorer word for word, and the reading row never does`, () => {
    expect(corpus.evidence.length).toBeGreaterThanOrEqual(300);
    const damaged: string[] = [];
    const leaked: string[] = [];
    let cases = 0;
    for (const { text: line } of corpus.evidence) {
      // Every name whose reading is written inside this line, with a partner that fits a four-character name.
      const people: Array<[Kana, Kana]> = [
        ...corpus.names.surnames.filter((s) => [...s.kanji].length <= 2 && (line.includes(s.hira) || line.includes(s.kata))).map((s): [Kana, Kana] => [s, HANAKO]),
        ...corpus.names.given.filter((g) => [...g.kanji].length <= 2 && (line.includes(g.hira) || line.includes(g.kata))).map((g): [Kana, Kana] => [YAMADA, g]),
      ];
      expect(people.length, line).toBeGreaterThan(0);
      for (const [s, g] of people) {
        for (const resume of readingRows(s, g, line)) {
          cases++;
          const out = redactForScoring(resume).redacted.split("\n");
          const evidence = out[out.length - 1];
          if (evidence !== line) damaged.push(`${s.hira} ${g.hira}: ${evidence}`);
          const row = out.slice(1, out.indexOf("職歴")).join("\n");
          if ([s.hira, g.hira, s.kata, g.kata].some((r) => row.includes(r))) leaked.push(`${s.hira} ${g.hira}: ${row}`);
        }
      }
    }
    expect(cases).toBeGreaterThanOrEqual(3000);
    expect(damaged).toEqual([]);
    expect(leaked).toEqual([]);
  });

  it(`${corpus.headings.length} real katakana words above the name, one and two to a line, stay as written, and the name is masked`, () => {
    expect(corpus.headings.length).toBeGreaterThanOrEqual(300);
    const wrong: string[] = [];
    for (const { text: heading } of corpus.headings) {
      for (const name of ["山田花子", "山田 花子", "森健", "高橋 舞"]) {
        const out = redactForScoring(`職務経歴書\n${heading}\n氏名 ${name}\n職歴\n${heading}を担当`).redacted;
        const want = `職務経歴書\n${heading}\n氏名 [CANDIDATE]\n職歴\n${heading}を担当`;
        if (out !== want) wrong.push(`${name}: ${JSON.stringify(out)}`);
      }
    }
    // Two words to a line ("システム エンジニア") above a name written in two parts: a title, not its reading.
    const words = corpus.headings.map(({ text }) => text);
    const pairs: Array<[string, string]> = [["システム", "エンジニア"], ["インフラ", "エンジニア"]];
    words.forEach((w, k) => pairs.push([w, words[(k + 1) % words.length]]));
    for (const [a, b] of pairs) {
      for (const name of ["山田 花子", "佐藤 健一"]) {
        const body = `${a}${b}として5年。${a}の設計と${b}の育成を担当、${a}、${b}。`;
        const out = redactForScoring(`職務経歴書\n${a} ${b}\n氏名 ${name}\n職務要約\n${body}`).redacted;
        const want = `職務経歴書\n${a} ${b}\n氏名 [CANDIDATE]\n職務要約\n${body}`;
        if (out !== want) wrong.push(`${name}: ${JSON.stringify(out)}`);
      }
    }
    expect(pairs.length).toBeGreaterThanOrEqual(400);
    expect(wrong).toEqual([]);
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
