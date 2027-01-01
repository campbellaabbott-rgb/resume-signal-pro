// @vitest-environment node
/**
 * A CONFIRMATION MAIL IS NOT A WAY TO FLOOD AN INBOX (bug hunt 2026-12-12).
 *
 * Asking again for an alert that is still pending updates its row and mails a
 * new confirmation link. The sign-up limits count inserted rows, so a resend
 * passed all of them; only a 10-minute gap held it, and a script (or a chat
 * assistant through the connector) repeating one sign-up mailed one address
 * ~144 times a day per search, with up to 5 new searches a day. Now a pending
 * alert is resent every 10 minutes only in its first hour, then once a day,
 * and an address gets at most 5 confirmation mails a day across its alerts.
 *
 * Found in the same hunt: the alert mail's last line called it a saved search
 * (alert readers have no account); a spent confirm link still answered with
 * the alert's search to any token; and one run a day reached ~50-100 alerts in
 * its 100-second budget, leaving the rest days late.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ACCOUNT_COPY } from "../../supabase/functions/job-alerts/copy";

const src = readFileSync("supabase/functions/job-alerts/index.ts", "utf8");
const sub = src.slice(src.indexOf('if (body.action === "subscribe")'), src.indexOf('if (body.action === "confirm")'));

describe("a resend", () => {
  it("is fast only in the alert's first hour, then daily", () => {
    expect(src).toContain("const RESEND_CONFIRM_AFTER_MS = 10 * 60 * 1000;");
    expect(src).toContain("const RESEND_FAST_FOR_MS = 60 * 60 * 1000;");
    expect(src).toContain("const RESEND_CONFIRM_SLOW_MS = 24 * 60 * 60 * 1000;");
    expect(sub).toContain('.select("id, status, confirm_sent_at, created_at, confirm_token_hash")');
    expect(sub).toContain("const young = Date.now() - Date.parse(live.created_at) < RESEND_FAST_FOR_MS;");
    expect(sub).toContain("(young ? RESEND_CONFIRM_AFTER_MS : RESEND_CONFIRM_SLOW_MS)) return accepted;");
  });
  it("counts against the address's daily confirmations before any mail goes", () => {
    expect(src).toContain("const CONFIRMS_PER_ADDRESS_DAY = 5;");
    expect(sub).toMatch(/\.eq\("email", email\)\.eq\("status", "pending"\)\.gte\("confirm_sent_at", dayAgo\)/);
    expect(sub).toContain("if ((confirmsToday ?? 0) >= CONFIRMS_PER_ADDRESS_DAY) return accepted;");
    const cap = sub.indexOf("CONFIRMS_PER_ADDRESS_DAY) return accepted");
    expect(cap).toBeGreaterThan(0);
    expect(cap, "the cap must be read before the row is updated or the mail sent").toBeLessThan(sub.indexOf("if (live) {"));
    // The one place the sign-up mails: sendMail wraps emails.send, so a throw is a refusal (2026-12-20.1).
    expect(cap).toBeLessThan(sub.indexOf("sendMail("));
    expect(sub, "no mail goes around sendMail").not.toContain(".emails.send(");
  });
  it("answers the same 'check your inbox' either way, so the cap tells a caller nothing", () => {
    expect(sub.match(/return accepted;/g)!.length).toBeGreaterThanOrEqual(6);
  });
});

describe("the alert mail's stop line", () => {
  it("names a job alert, not a saved search, with one link, in every language", () => {
    expect(src).toContain("${acct.stop((text) => `<a href=\"${escapeHtml(unsubUrl)}\"");
    expect(src).not.toMatch(/\$\{c\.footer\(/);
    for (const [lang, c] of Object.entries(ACCOUNT_COPY)) {
      const line = c.stop((t) => `<a>${t}</a>`);
      expect(line.match(/<a>/g)?.length, lang).toBe(1);
      expect(line, lang).not.toMatch(/saved search|gespeicherte|guardada|enregistrée|सहेजी|opgeslagen|salva|naka-save/i);
    }
  });
});

describe("a spent confirm link", () => {
  it("says the alert is on without telling what it is for", () => {
    const confirm = src.slice(src.indexOf('if (body.action === "confirm")'));
    expect(confirm).toContain('if (row?.status === "confirmed") return json({ confirmed: true });');
  });
});

describe("the send job", () => {
  it("runs hourly; the 20-hour due rule keeps it to one mail a day", () => {
    const sched = readFileSync("supabase/migrations/20261208100100_job_alerts_are_sent_daily_on_the_scheduler_key.sql", "utf8");
    expect(sched).toContain("cron.schedule('job-alerts', '23 * * * *'");
    expect(sched).not.toMatch(/weekly/i);
  });
});
