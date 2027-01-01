// @vitest-environment node
/**
 * SAVED SEARCHES AND EVERY EMAIL ARE ONE CARD (2026-12-21; account round 3 had
 * three cards under one heading, and the same search was listed twice).
 *
 * The parts keep their own write paths: SavedSearchesCard writes
 * user_job_searches (open, delete, bell, rhythm, fit bar), NotificationsPanel
 * the agent mandate's switch, and Email preferences acts through
 * account-settings (the pulse, the mailbox proof, the do-not-mail state).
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
  it("is one card with one heading, the rhythm said once, and the three old anchors on it", () => {
    expect(notif.match(/<h2 /g)).toHaveLength(1);
    expect(notif).toContain("accountView.emailSectionTitle");
    expect(notif).toContain("accountView.emailSectionLine");
    expect(notif).toContain("<SavedSearchesCard />");
    for (const id of ["emails", "searches", "mail"]) expect(notif, id).toContain(`id="${id}"`);
    // The page mounts it once, through the card that reads the mail settings.
    expect(page).not.toMatch(/<(?:SavedSearchesCard|NotificationsPanel)\b/);
    expect(page).toContain("<AccountSettingsCards");
  });

  it("its parts no longer explain when a search emails, nor carry a heading", () => {
    expect(ss).not.toContain("accountPage.ssFootnoteBCadence");
    expect(notif).not.toContain('t("accountPage.notifBlurbCadence"');
    expect(ss).not.toMatch(/<h[23] /);
  });

  it("every write path is where it was", () => {
    for (const w of ["toggleDigest", "setCadence", "setThreshold", "remove("]) expect(ss, w).toContain(w);
    for (const w of ["toggleMandate("]) expect(notif, w).toContain(w);
    expect(read("src/components/account/ConnectedAIsCard.tsx")).toContain("onPulseOff");
  });
});
