/**
 * "DOWNLOAD ALL MY DATA" SAYS WHAT HAPPENED (acct round 3, r2 leftover 9).
 *
 * BEFORE. The card said "Your file is downloading" whatever happened: a file
 * missing its server records, its CV list or the credits (written as
 * "credits: 0" when that read had not landed) read the same as a full one.
 *
 * NOW. The page counts the parts the file could not read (each is marked in
 * the file with why) and the card says how many; a full file says it is made
 * and what to do if the browser did not save it. Credits not yet read are
 * marked as not included, never 0.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DataPrivacyCard } from "@/components/account/DataPrivacyCard";
import { exportGaps } from "@/lib/account-export";
import en from "../../../i18n/shards/account-settings/en.json";

afterEach(cleanup);
const p = en.settingsCards.privacy as Record<string, string>;

describe("the card", () => {
  it("a full file: made, and press again if it isn't in your downloads", async () => {
    render(<DataPrivacyCard onExport={async () => ({ gaps: 0 })} onDelete={async () => null} />);
    fireEvent.click(screen.getByRole("button", { name: /Download all my data/ }));
    await waitFor(() => expect(document.querySelector('[data-export-msg="ok"]')).not.toBeNull());
    const msg = document.querySelector('[data-export-msg="ok"]')!;
    expect(msg.textContent).toBe(p.exportReady);
    expect(msg.hasAttribute("data-export-partial")).toBe(false);
    expect(document.body.textContent).not.toMatch(/Your file is downloading/);
  });

  it("a file missing parts says how many, and to download again", async () => {
    render(<DataPrivacyCard onExport={async () => ({ gaps: 2 })} onDelete={async () => null} />);
    fireEvent.click(screen.getByRole("button", { name: /Download all my data/ }));
    await waitFor(() => expect(document.querySelector("[data-export-partial]")).not.toBeNull());
    expect(document.querySelector("[data-export-partial]")!.textContent).toBe(p.exportPartial.replace("{{n}}", "2"));
  });
});

describe("exportGaps", () => {
  it("counts each part marked as unread, and nothing else", () => {
    expect(exportGaps({
      exportedAt: "x", account: { email: "a@b.c" }, targetScore: null,
      scans: [], applications: { error: "permission denied" }, cvFiles: { error: "bucket" },
      serverRecords: { notIncluded: true, reason: "x" }, credits: { notIncluded: true, reason: "x" },
      keptInThisBrowser: { offers: {} }, profile: [],
    })).toBe(4);
    expect(exportGaps({ scans: [], serverRecords: { purchases: [] }, credits: 3, purchases: [] })).toBe(0);
  });

  it("the page writes unread credits as not included, never 0, and hands the count to the card", () => {
    const page = readFileSync(resolve(__dirname, "../../../pages/Account.tsx"), "utf8");
    expect(page).not.toContain("credits: account?.credits ?? 0");
    expect(page).toContain("return { gaps: exportGaps(payload), activityCapped: exportActivityCapped(payload) };");
  });
});
