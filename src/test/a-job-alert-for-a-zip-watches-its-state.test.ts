// @vitest-environment node
/**
 * A JOB ALERT FOR A ZIP WATCHES ITS STATE (debug round 2026-12-20).
 *
 * Live 2026-12-20: the board answers "registered nurse" in "78701" with no
 * jobs, in "Texas" with 689. search_jobs reads a U.S. ZIP as its state;
 * create_job_alert and the /job-alerts page kept the digits, so the person
 * confirmed an alert that could never match and never heard from us.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { alertBoardUrl, alertKey, labelAsWatched, normaliseAlertParams } from "../../supabase/functions/job-alerts/alert";
import { jobAlertOutcome, jobAlertParams, readJobAlertArgs } from "../../supabase/functions/agent-mcp/job-alert-tool";

describe("the alert itself, new or already stored", () => {
  it("watches the state, on the board link and in its key too", () => {
    const p = normaliseAlertParams({ q: "registered nurse", location: "78701" });
    expect(p).toEqual({ q: "registered nurse", location: "Texas" });
    expect(alertBoardUrl(p)).toContain("location=Texas");
    expect(alertKey(p)).toBe(alertKey(normaliseAlertParams({ q: "registered nurse", location: "Texas" })));
    expect(normaliseAlertParams({ location: "78701-1234", country: "us" }).location).toBe("Texas");
  });
  it("leaves another country's postal code, a place's name and an unassigned number as sent", () => {
    expect(normaliseAlertParams({ location: "10115", country: "DE" }).location).toBe("10115");
    expect(normaliseAlertParams({ location: "Austin, TX" }).location).toBe("Austin, TX");
    expect(normaliseAlertParams({ location: "00000" }).location).toBe("00000");
  });
  it("its mails name the state it watches", () => {
    const raw = { q: "nurse", location: "78701" };
    expect(labelAsWatched("“nurse” jobs in 78701", raw, normaliseAlertParams(raw))).toBe("“nurse” jobs in Texas");
    const named = { q: "nurse", location: "Austin" };
    expect(labelAsWatched("“nurse” jobs in Austin", named, normaliseAlertParams(named))).toBe("“nurse” jobs in Austin");
    const fn = readFileSync("supabase/functions/job-alerts/index.ts", "utf8");
    expect(fn.match(/labelAsWatched\(/g)).toHaveLength(3); // the confirmation, the confirm page, the digest
  });
  it("the ZIP table is one table", () => {
    expect(readFileSync("supabase/functions/job-alerts/zip-state.ts", "utf8")).toBe(readFileSync("supabase/functions/agent-mcp/zip-state.ts", "utf8"));
  });
});

describe("the connector's create_job_alert", () => {
  it("asks for the state and tells the assistant so", () => {
    const r = readJobAlertArgs({ email: "a@b.co", query: "nurse", location: "78701" });
    if (r.ok === false) throw new Error(r.message);
    expect(jobAlertParams(r.value)).toEqual({ q: "nurse", location: "Texas" });
    const o = jobAlertOutcome(200, r.value);
    expect(o.ok && o.data.alert).toBe("“nurse” jobs in Texas");
    expect(o.ok && o.data.locationNote).toMatch(/^78701 was read as a U\.S\. ZIP code and searched as all of Texas/);
    expect(o.ok && o.data.manage).toContain("location=Texas");
  });
  it("says nothing about a place that was a name", () => {
    const r = readJobAlertArgs({ email: "a@b.co", query: "nurse", location: "Ohio" });
    const o = r.ok ? jobAlertOutcome(200, r.value) : null;
    expect(o?.ok && "locationNote" in o.data).toBe(false);
  });
});
