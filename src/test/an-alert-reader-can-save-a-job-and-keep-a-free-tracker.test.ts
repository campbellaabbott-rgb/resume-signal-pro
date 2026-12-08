// @vitest-environment node
/**
 * AN ALERT READER CAN SAVE A JOB AND KEEP A FREE TRACKER (owner, 2026-12-08:
 * "continue with our plg motion").
 *
 * The weekly job-alert mail goes to people with no account. Each opening in it
 * now carries a Save link that opens the posting with the board's own save
 * prompt (/jobs?job=…&save=1, SaveFromLinkPrompt: sign in first, nothing saved
 * until they choose), and one closing line says what the free tracker keeps,
 * linking to sign-in with the alert's board as the way back. Held here: the
 * copy exists in all nine languages and names no price or plan; the links are
 * the save prompt's own shape and a `next` that Auth's safeNextPath accepts;
 * each link is tagged so the click can be told apart.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ACCOUNT_COPY, CONFIRM_COPY } from "../../supabase/functions/job-alerts/copy.ts";
import { alertBoardUrl } from "../../supabase/functions/job-alerts/alert.ts";
import { safeNextPath } from "@/lib/auth-fragment";
import { saveRequestFrom } from "@/components/jobs/SaveFromLinkPrompt";

const FN = readFileSync("supabase/functions/job-alerts/index.ts", "utf8");

describe("the copy", () => {
  it("covers every language the confirmation mail covers", () => {
    expect(Object.keys(ACCOUNT_COPY).sort()).toEqual(Object.keys(CONFIRM_COPY).sort());
  });

  it("each language has a Save word and a tracker line with exactly one link, and no price or plan", () => {
    for (const [lang, c] of Object.entries(ACCOUNT_COPY)) {
      expect(c.save.trim(), lang).not.toBe("");
      const line = c.tracker((t) => `<a>${t}</a>`);
      expect(line.match(/<a>/g)?.length, lang).toBe(1);
      expect(line, lang).not.toMatch(/\$|€|£|₹|\bpro\b|premium|subscription/i);
    }
  });
});

describe("the mail", () => {
  it("puts a Save link beside each opening, shaped as the board's save prompt reads it", () => {
    expect(FN).toMatch(/const saveUrl = j\.id \? `\$\{SITE_URL\}\/jobs\?job=\$\{encodeURIComponent\(j\.id\)\}&save=1&utm_source=email&utm_medium=job_alert&utm_content=save`/);
    expect(FN).toContain("${acct.save}</a>");
    const sample = new URLSearchParams("job=greenhouse%3Aacme%3A1&save=1&utm_source=email&utm_medium=job_alert&utm_content=save");
    expect(saveRequestFrom(`?${sample.toString()}`)).toBe("greenhouse:acme:1");
  });

  it("closes with the tracker line, signing in back to the alert's own board", () => {
    expect(FN).toMatch(/data-alert-account=""/);
    expect(FN).toMatch(/const accountUrl = `\$\{SITE_URL\}\/auth\?next=\$\{encodeURIComponent\(boardPath\)\}&utm_source=email&utm_medium=job_alert&utm_content=account`/);
    for (const p of [{ q: "nurse", location: "New York, NY" }, { category: "healthcare" }, { companies: ["acme"] }, {}]) {
      const u = new URL(alertBoardUrl(p as Parameters<typeof alertBoardUrl>[0]));
      const path = `${u.pathname}${u.search}`;
      expect(safeNextPath(path), path).toBe(path);
    }
  });
});
