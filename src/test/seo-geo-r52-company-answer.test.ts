/**
 * SEO + GEO ROUND 52: A COMPANY PAGE OPENS ON AN ANSWER A CRAWLER CAN READ.
 *
 * Round 51 (seo-geo-0101/r51.md section 3) found the facts a person sees after
 * JS on /jobs/company/<token> -- how many roles in each field and country,
 * how the newest roles split by work mode, how many state pay -- absent from
 * the baked page every crawler and AI reader gets. companyLanderPage now
 * prints the paragraph src/lib/answers/company-answer.ts builds (the same
 * sentences src/components/answers/CompanyAnswer.tsx prints for a person),
 * from reads the bake makes, under the answer's own gates.
 */
import { describe, expect, it } from "vitest";
import { companyLanderPage, readDirectoryFacts, DIRECTORY_FACTS_BATCH } from "../../scripts/prerender-pages.mjs";
import {
  ANSWER_EN, ANSWER_MIN_READ, ENGLISH_RENDER, answerInputFromReads, companyAnswer, mixOfFactsRow, mixReading, renderAnswer,
} from "@/lib/answers/company-answer";

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const page = (extra: Record<string, unknown> = {}) => companyLanderPage({
  token: "acme", name: "Acme", primaryToken: "acme", openN: 120, countedOn: "2027-01-01", intelOn: "2027-01-01",
  facts: { countries: [], fields: [] }, openings: [], boardCompanies: 28_000, site: "https://resumebooster.work",
  esc, possessive: (n: string) => `${n}'s`, fmt: (n: number) => n.toLocaleString("en-US"), href: (t: string) => `/jobs/company/${t}`,
  ...extra,
});
const fieldLabel = (s: string) => ({ engineering: "Engineering & IT", sales: "Sales & Partnerships", other: "Other" } as Record<string, string>)[s] ?? null;
const countryName = (c: string) => ({ US: "United States", CA: "Canada" } as Record<string, string>)[c] ?? null;
const mixRow = { company_token: "acme", read_n: 120, remote_n: 30, hybrid_n: 20, onsite_n: 50, pay_n: 45, entry_n: 12, read_at: "2027-01-01T03:10:00+00:00" };

describe("the baked company page prints its opening answer", () => {
  it("an employer's page opens with the answer paragraph, escaped, right under the lead", () => {
    const html = page({ answer: "On this board <b>x</b>: Engineering & IT: 80." }).content;
    expect(html).toMatch(/<p data-company-answer="">On this board &lt;b&gt;x&lt;\/b&gt;: Engineering &amp; IT: 80\.<\/p>/);
    expect(html.indexOf("data-company-answer")).toBeGreaterThan(html.indexOf("<h1>"));
  });

  it("no answer on the federal listing site, an agency's page or a name two systems share; none when there is none", () => {
    expect(page({ answer: "x", kind: "usajobs" }).content).not.toContain("data-company-answer");
    expect(page({ answer: "x", kind: "agency" }).content).not.toContain("data-company-answer");
    expect(page({ answer: "x", collision: { h1: "Open roles on boards named “acme”", lead: "Two systems." } }).content).not.toContain("data-company-answer");
    expect(page({}).content).not.toContain("data-company-answer");
    expect(page({ answer: "   " }).content).not.toContain("data-company-answer");
  });
});

describe("the answer's sentences and their gates", () => {
  const intelBoard = {
    categories: [{ category: "engineering", n: 900 }],
    countries: [{ country: "US", n: 900 }],
    board_open: 120, board_categories: [{ category: "engineering", n: 80 }, { category: "other", n: 30 }, { category: "sales", n: 10 }], board_countries: [{ country: "US", n: 100 }, { country: "CA", n: 20 }],
  };

  it("reads the board's own counts when the read carries them, and says so", () => {
    const input = answerInputFromReads({ intel: intelBoard, intelOn: "2027-01-01", mix: mixOfFactsRow(mixRow), kind: "employer", fieldLabel, countryName });
    expect(input.fieldsScope).toBe("board");
    expect(input.fields).toEqual([{ label: "Engineering & IT", n: 80 }, { label: "Sales & Partnerships", n: 10 }]);
    const text = renderAnswer(companyAnswer(input), ENGLISH_RENDER);
    expect(text).toBe(
      "On this board, open roles by field (read 1 Jan 2027): Engineering & IT: 80; Sales & Partnerships: 10. "
      + "By country, in the same read: United States: 100; Canada: 20. "
      + "Of the 120 newest dated open roles we read on 1 Jan 2027, the board reads 30 as remote, 20 as hybrid and 50 as on-site; 20 state no work mode. "
      + "45 of those 120 state pay. "
      + "12 of them are early-career by the board's own experience classification: the years the posting states, else its title, else the level its hiring system gives.",
    );
  });

  it("a read without the board's keys is the whole hiring system's, and the sentence names that scope", () => {
    const input = answerInputFromReads({ intel: { categories: [{ category: "engineering", n: 900 }], countries: [{ country: "US", n: 900 }] }, intelOn: "2027-01-01", mix: null, kind: "employer", fieldLabel, countryName });
    expect(input.fieldsScope).toBe("system");
    expect(renderAnswer(companyAnswer(input), ENGLISH_RENDER)).toBe("Across the hiring system this board is on, open roles by field (read 1 Jan 2027): Engineering & IT: 900. By country, in the same read: United States: 900.");
  });

  it("prints nothing it cannot date, and nothing for a page that is not an employer's own", () => {
    expect(companyAnswer(answerInputFromReads({ intel: intelBoard, intelOn: null, mix: null, kind: "employer", fieldLabel, countryName }))).toEqual([]);
    expect(companyAnswer(answerInputFromReads({ intel: intelBoard, intelOn: "2027-01-01", mix: mixOfFactsRow(mixRow), kind: "agency", fieldLabel, countryName }))).toEqual([]);
    expect(companyAnswer(answerInputFromReads({ intel: null, intelOn: "2027-01-01", mix: mixOfFactsRow({ ...mixRow, read_at: null }), kind: "employer", fieldLabel, countryName }))).toEqual([]);
  });

  it("a thin read, a count past the roles read or modes summing past it print no split (dropped, never clamped)", () => {
    expect(mixReading(mixOfFactsRow({ ...mixRow, read_n: ANSWER_MIN_READ - 1, remote_n: 1, hybrid_n: 1, onsite_n: 1 }))).toBeNull();
    expect(mixReading(mixOfFactsRow({ ...mixRow, remote_n: 100, hybrid_n: 20, onsite_n: 50 }))).toBeNull();
    expect(mixReading(mixOfFactsRow({ ...mixRow, remote_n: null }))).toBeNull();
    const overPay = mixReading(mixOfFactsRow({ ...mixRow, pay_n: 121 }));
    expect(overPay?.pay).toBeNull();
    expect(overPay?.remote).toBe(30);
  });

  it("a role with no stated mode is never counted on-site", () => {
    const m = mixReading(mixOfFactsRow({ ...mixRow, remote_n: 0, hybrid_n: 0, onsite_n: 0 }));
    expect(m).toMatchObject({ onsite: 0, unstated: 120 });
  });

  it("no sentence grades the employer", () => {
    for (const v of Object.values(ANSWER_EN)) expect(v).not.toMatch(/\b(good|bad|great|poor|best|worst|score|grade|healthy|red flag)\b/i);
  });
});

describe("the directory read is batched inside the reader's own cap", () => {
  it("never sends more than 60 boards a call, asks each board once, and keeps only rows for boards it asked", async () => {
    const sent: string[][] = [];
    const tokens = Array.from({ length: 130 }, (_, i) => `t${i}`);
    const out = await readDirectoryFacts({
      tokens: [...tokens, "t0"],
      fetchFacts: async (batch: string[]) => { sent.push(batch); return [...batch.map((t) => ({ company_token: t, read_n: 10 })), { company_token: "stranger", read_n: 99 }]; },
    });
    expect(DIRECTORY_FACTS_BATCH).toBe(60);
    expect(sent.map((b) => b.length)).toEqual([60, 60, 10]);
    expect(out.calls).toBe(3);
    expect(out.rowsOf.size).toBe(130);
    expect(out.rowsOf.has("stranger")).toBe(false);
  });

  it("stops at its deadline or after two failed batches, and counts what it left unread", async () => {
    let t = 0;
    const slow = await readDirectoryFacts({ tokens: Array.from({ length: 200 }, (_, i) => `t${i}`), deadlineMs: 10, now: () => t, fetchFacts: async () => { t += 11; return []; } });
    expect(slow.calls).toBe(1);
    expect(slow.skipped).toBe(140);
    const failing = await readDirectoryFacts({ tokens: Array.from({ length: 200 }, (_, i) => `t${i}`), fetchFacts: async () => null });
    expect(failing.calls).toBe(2);
    // The two failed batches are unread too, not only the ones never asked.
    expect(failing.skipped).toBe(200);
  });
});
