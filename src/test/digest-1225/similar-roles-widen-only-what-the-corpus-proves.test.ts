// @vitest-environment node
/**
 * SIMILAR ROLES WIDEN ONLY WHAT THE CORPUS PROVES (2026-12-25).
 *
 * The digest's "Similar roles" section searches the saved query with its level
 * taken off (more-jobs.ts widenTitleQuery). It is a heuristic, so it is held
 * to a corpus of real posting titles from the live board, each widened case
 * labelled by reading the rows the section would list: at least 300 queries,
 * and at least 95% of the widened ones the same occupation. A change to the
 * rule that moves any query's answer fails here until that query is labelled
 * again.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  EXTRA_WINDOW_DAYS, ROLE_NOUNS, SENIORITY_PREFIX, SHOWN_MAX, extraWindowDays, pickExtras, plainText, titleCarries, widenTitleQuery,
} from "../../../supabase/functions/send-search-digest/more-jobs";

type Case = { q: string; widened: string | null; label: "same" | "different" | "refused"; top?: string[] };
const corpus = JSON.parse(readFileSync(resolve(__dirname, "widen-corpus.json"), "utf8")) as { cases: Case[] };

describe("the corpus", () => {
  it("holds at least 300 real title queries", () => {
    expect(corpus.cases.length).toBeGreaterThanOrEqual(300);
    expect(new Set(corpus.cases.map((c) => c.q.toLowerCase())).size).toBe(corpus.cases.length);
  });

  it("every query still widens exactly as labelled", () => {
    const moved = corpus.cases.filter((c) => widenTitleQuery(c.q) !== c.widened).map((c) => `${c.q}: ${c.widened} -> ${widenTitleQuery(c.q)}`);
    expect(moved, "re-read the live rows and label these again").toEqual([]);
  });

  it("at least 95% of the widened queries list the same occupation", () => {
    const widened = corpus.cases.filter((c) => c.widened !== null);
    expect(widened.every((c) => c.label === "same" || c.label === "different")).toBe(true);
    expect(corpus.cases.filter((c) => c.widened === null).every((c) => c.label === "refused")).toBe(true);
    const right = widened.filter((c) => c.label === "same").length;
    expect(widened.length).toBeGreaterThanOrEqual(100);
    expect(right / widened.length).toBeGreaterThanOrEqual(0.95);
  });

  it("the case the owner showed: staff accountant widens to accountant", () => {
    expect(corpus.cases.find((c) => c.q === "Staff Accountant")).toMatchObject({ widened: "accountant", label: "same" });
  });
});

describe("widenTitleQuery refuses when unsure", () => {
  it.each([
    ["accountant", null], ["Accountant", null], ["nurse", null], ["", null], [undefined, null],
    ["senior engineer", null], ["Senior Manager", null], ["lead analyst", null], ["Senior Auditor", null], ["Staff Chief Engineer", null],
    ["senior nurse", null], ["senior \"software engineer\"", null], ["senior engineer OR developer", null], ["senior accountant, tax", null],
    ["Director of Engineering", null], ["staff augmentation specialist", null], ["data analyst", null], ["Graduate Education Administrator", null],
  ])("%s -> %s", (q, want) => {
    expect(widenTitleQuery(q)).toBe(want);
  });

  it.each([
    ["staff accountant", "accountant"], ["Senior Staff Accountant", "accountant"], ["Accountant II", "accountant"],
    ["Senior Software Engineer", "software engineer"], ["Junior Data Analyst", "data analyst"], ["Sr. Recruiter", "recruiter"],
    ["Senior Tax Accountant", "tax accountant"], ["Warehouse Associate II", "warehouse associate"],
    ["senior lead generation specialist", "lead generation specialist"],
  ])("%s -> %s", (q, want) => {
    expect(widenTitleQuery(q)).toBe(want);
  });
});

describe("the reused rule is the one src/lib/mandateProposal.ts holds", () => {
  const src = readFileSync(resolve(__dirname, "../../lib/mandateProposal.ts"), "utf8");
  it("SENIORITY_PREFIX is its SENIORITY_RE", () => {
    const m = /const SENIORITY_RE =\s*\n?\s*(\/.+\/i);/.exec(src);
    expect(m?.[1]).toBe(String(SENIORITY_PREFIX));
  });
  it("ROLE_NOUNS are its ROLE_NOUNS", () => {
    const m = /const ROLE_NOUNS = \[([\s\S]*?)\];/.exec(src);
    const theirs = [...(m?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    expect(theirs.length).toBeGreaterThan(50);
    expect(ROLE_NOUNS).toEqual(theirs);
  });
});

describe("pickExtras and the windows", () => {
  const now = Date.parse("2026-12-25T12:00:00Z");
  type R = { id?: string; title: string; postedAt: string | null };
  const row = (id: string, title: string, days: number | null): R => ({ id, title, postedAt: days === null ? null : new Date(now - days * 86_400_000).toISOString() });
  it("drops what has no id, is already in the mail or sent, is past the window, or lacks the phrase; keeps the order; stops at room", () => {
    const rows: R[] = [row("a", "Senior Accountant", 2), { title: "Accountant", postedAt: null }, row("b", "Accounts Payable Clerk", 2),
      row("c", "Accountant", 40), row("d", "Tax Accountants", 3), row("e", "Accountant", null), row("f", "Chief Accountant", 1), row("g", "Accountant", 1)];
    expect(pickExtras(rows, { exclude: new Set(["e"]), room: 2, windowDays: 30, now, titlePhrase: "accountant" }).map((r) => r.id)).toEqual(["a", "d"]);
    expect(pickExtras(rows, { exclude: new Set(), room: 10, windowDays: 30, now }).map((r) => r.id)).toEqual(["a", "b", "d", "e", "f", "g"]);
    expect(pickExtras(rows, { exclude: new Set(), room: 0, windowDays: 30, now })).toEqual([]);
  });
  it("the window is the search's own, at most the 30 days the sent record keeps", () => {
    expect([extraWindowDays(undefined), extraWindowDays(7), extraWindowDays(60), extraWindowDays("14"), extraWindowDays(0)]).toEqual([30, 7, 30, 14, 30]);
    expect([SHOWN_MAX, EXTRA_WINDOW_DAYS]).toEqual([10, 30]);
  });
  it("a title carries a phrase only as whole words", () => {
    expect(titleCarries("Sr. Accountant - GL", "accountant")).toBe(true);
    expect(titleCarries("Accountants Payable", "accountant")).toBe(true);
    expect(titleCarries("Accounting Manager", "accountant")).toBe(false);
    expect(titleCarries("Nursery Worker", "nurse")).toBe(false);
  });
  it("plain text takes the tags and escapes out", () => {
    expect(plainText("<b>3</b> new &amp; open &lt;now&gt;")).toBe("3 new & open <now>");
  });
});
