/**
 * AN ALERT EMAIL OFFERS ANOTHER ROLE AND A FRIEND (2026-12-12, owner: free job
 * alerts for the roles people want; "continue with our plg motion"). Every
 * digest closes with one line: add an alert for another role, or send the free
 * alerts page to someone who is looking. Both links are /job-alerts, told apart
 * by utm_content, in every language the mail is written in.
 */
// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ACCOUNT_COPY } from "../../supabase/functions/job-alerts/copy";

const LANGS = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"] as const;

describe("the closing line", () => {
  it.each(LANGS)("%s wraps exactly one 'mine' and one 'friend' link", (l) => {
    const out = ACCOUNT_COPY[l].another((t) => `<M>${t}</M>`, (t) => `<F>${t}</F>`);
    expect(out.match(/<M>[^<]{4,}<\/M>/g)).toHaveLength(1);
    expect(out.match(/<F>[^<]{4,}<\/F>/g)).toHaveLength(1);
  });
  it("the digest draws it with both /job-alerts links, and the build moved", () => {
    const src = readFileSync("supabase/functions/job-alerts/index.ts", "utf8");
    expect(src).toContain('data-alert-another=""');
    expect(src).toContain("/job-alerts?utm_source=email&amp;utm_medium=job_alert&amp;utm_content=another");
    expect(src).toContain("/job-alerts?utm_source=email&amp;utm_medium=job_alert&amp;utm_content=friend");
    expect(src).toMatch(/const FN_BUILD = "job-alerts\.2026-12-(?:19|2\d|3[01])\.\d+";/);
  });
});
