/**
 * "DOWNLOAD ALL MY DATA" CARRIES THE OFFERS THIS BROWSER KEEPS, THE FILE IS
 * LET GO OF SAFELY, AND THE TRACKER ROW'S WIRING (acct round 2: T10, T15 and
 * the round's adds). Each case failed before the fix:
 *  T10 the offers and counter-offer notes typed into Know your number live
 *      only in localStorage, and the file left them out;
 *  T15 the link was clicked detached and the blob revoked in the same tick;
 *  add a job saved from "Jobs like the ones that closed" reached the tracker
 *      only on reload (no onTracked);
 *  add Follow sat inside the row's collapsed Details.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { offerKey, savedOffersOf, writeSavedOffer } from "@/lib/negotiation";

const root = resolve(__dirname, "../../../..");
const account = readFileSync(resolve(root, "src/pages/Account.tsx"), "utf8");

beforeEach(() => { localStorage.clear(); });

describe("T10: the offers kept in this browser", () => {
  it("are read for this person only, by row", () => {
    writeSavedOffer("u1", "row-a", { amount: "95000", currency: "USD", period: "year", note: "Thank you for the offer" });
    writeSavedOffer("u1", "row-b", { amount: "48", currency: "GBP", period: "hour" });
    writeSavedOffer("u2", "row-c", { amount: "1", currency: "USD", period: "year" });
    localStorage.setItem(offerKey("u1", "row-bad"), "not json");
    localStorage.setItem("rb:other", "x");
    expect(savedOffersOf("u1")).toEqual({
      "row-a": { amount: "95000", currency: "USD", period: "year", note: "Thank you for the offer" },
      "row-b": { amount: "48", currency: "GBP", period: "hour" },
    });
    expect(savedOffersOf("")).toEqual({});
  });

  it("go in the export file", () => {
    const body = account.slice(account.indexOf("const exportData = async"), account.indexOf("const saveLabel = async"));
    expect(body).toMatch(/keptInThisBrowser:\s*\{\s*offers:\s*savedOffersOf\(uid\)\s*\}/);
  });
});

describe("T15: the download", () => {
  const body = account.slice(account.indexOf("const exportData = async"), account.indexOf("const saveLabel = async"));
  it("puts the link in the page to click it and takes it out after", () => {
    expect(body).toMatch(/document\.body\.appendChild\(a\)/);
    expect(body).toMatch(/a\.remove\(\)/);
  });
  it("revokes the file later, never in the same tick", () => {
    expect(body).toMatch(/setTimeout\(\(\) => URL\.revokeObjectURL\(url\), 30_000\)/);
    expect(body.replace(/setTimeout\(\(\) => URL\.revokeObjectURL\(url\), 30_000\)/, "")).not.toMatch(/URL\.revokeObjectURL/);
  });
});

describe("the tracker row", () => {
  it("a job saved from the closed-job replacements reaches the tracker at once", () => {
    expect(account).toMatch(/<ClosedReplacementsPanel[^>]*onTracked=\{onJobTracked\}/);
  });
  it("Follow is on the row, not inside its collapsed Details", () => {
    const details = account.slice(account.indexOf("<details className=\"-mt-1\" data-row-details>"));
    const inside = details.slice(0, details.indexOf("</details>"));
    expect(inside).not.toMatch(/<FollowButton/);
    expect(account).toMatch(/name="row-follow"/);
  });
});
