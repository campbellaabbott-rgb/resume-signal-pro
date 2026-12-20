// @vitest-environment node
/**
 * SAVED SEARCHES AND EMAILS READ AS ONE SECTION (account round 3, 2026-12-19).
 *
 * Not merged into one card, and why: Saved job searches writes
 * user_job_searches (open, delete, bell, rhythm, fit bar), Emails & alerts
 * writes the same rows' switches and the agent mandate's, and Email
 * preferences acts through account-settings (the pulse, the mailbox proof,
 * the do-not-mail state, one read shared with Connected AIs). Each write path
 * has pinned refusal and in-step tests. So they read as one instead: one
 * heading over the first two, the email rhythm said once (it was said by
 * both cards), each card's heading under it.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");
const page = read("src/pages/Account.tsx");
const ss = read("src/components/account/SavedSearchesCard.tsx");
const notif = read("src/components/account/NotificationsPanel.tsx");

describe("one section for saved searches and their emails", () => {
  it("has one heading over both cards, with the rhythm said once", () => {
    const at = page.indexOf('<section aria-labelledby="emails-section-title"');
    expect(at).toBeGreaterThan(0);
    const section = page.slice(at, page.indexOf("</section>", at));
    expect(section).toContain('id="emails-section-title"');
    expect(section).toContain("accountView.emailSectionLine");
    expect(section.indexOf("<SavedSearchesCard />")).toBeGreaterThan(section.indexOf("emails-section-title"));
    expect(section).toContain("<NotificationsPanel />");
    // #searches still lands on the section, as the cards' links expect.
    expect(section).toContain('id="searches"');
  });

  it("the cards no longer each explain when a search emails", () => {
    expect(ss).not.toContain("accountPage.ssFootnoteBCadence");
    expect(notif).not.toContain('t("accountPage.notifBlurbCadence"');
    expect(ss).toContain('<h3 className="font-semibold text-foreground text-sm">{t("accountPage.ssTitle"');
    expect(notif).toContain('<h3 className="font-semibold text-foreground text-sm">{t("accountPage.notifTitle"');
  });

  it("every write path is where it was", () => {
    for (const w of ["toggleDigest", "setCadence", "setThreshold", "remove("]) expect(ss, w).toContain(w);
    for (const w of ["toggle(", "setCadence(", "toggleMandate("]) expect(notif, w).toContain(w);
    expect(read("src/components/account/ConnectedAIsCard.tsx")).toContain("onPulseOff");
  });
});
