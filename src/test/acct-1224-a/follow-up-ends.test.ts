// @vitest-environment node
/**
 * DO NEXT THAT ENDS (acct 2026-12-24): the 7–21-day window first, "No
 * response" offered once a follow-up has had a quiet week or the application
 * a quiet month, and a row with no role gets a letter that names none.
 */
import { describe, expect, it } from "vitest";
import { byFollowUpValue, followUpDraft, inFollowUpWindow, noResponseDue } from "@/lib/follow-up";

const NOW = new Date(2026, 11, 24, 12).getTime();
const ago = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const row = (quiet: number, over: Record<string, unknown> = {}) => ({ id: `q${quiet}`, status: "applied", status_changed_at: ago(quiet), ...over });

describe("the follow-up window", () => {
  it("is day 7 to day 21", () => {
    expect([6, 7, 21, 22].map((d) => inFollowUpWindow(row(d), NOW))).toEqual([false, true, true, false]);
  });
  it("ranks a 9-day application above a 60-day one", () => {
    const sorted = [row(60), row(9), row(25), row(14)].sort(byFollowUpValue(NOW)).map((r) => r.id);
    expect(sorted).toEqual(["q14", "q9", "q25", "q60"]);
  });
});

describe("no response", () => {
  it("after a follow-up and a quiet week, or a quiet month", () => {
    expect(noResponseDue(row(29), NOW)).toBe(false);
    expect(noResponseDue(row(30), NOW)).toBe(true);
    expect(noResponseDue(row(20, { followed_up_at: ago(6) }), NOW)).toBe(false);
    expect(noResponseDue(row(20, { followed_up_at: ago(7) }), NOW)).toBe(true);
    expect(noResponseDue(row(40, { status: "interviewing" }), NOW)).toBe(false);
  });
});

describe("the draft", () => {
  const t = (_k: string, d: string, o: Record<string, unknown> = {}) => d.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(o[k] ?? ""));
  it("with no role names none", () => {
    for (const role of [null, "", "  "]) {
      const d = followUpDraft(t, { company: "Acme", role }, "");
      expect(d).not.toMatch(/ {2}/);
      expect(d).toContain("Subject: Following up on my application");
      expect(d).toContain("I applied to Acme and remain");
    }
  });
  it("with a role names it", () => {
    expect(followUpDraft(t, { company: "Acme", role: "Analyst" }, " on Dec 1")).toContain("I applied for the Analyst role on Dec 1");
  });
});
