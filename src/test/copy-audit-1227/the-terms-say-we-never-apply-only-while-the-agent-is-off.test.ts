/**
 * THE TERMS SAY WE NEVER SUBMIT AN APPLICATION ONLY WHILE THAT IS TRUE
 * (copy-audit review L3, 2026-12-27).
 *
 * The rewritten Description of Service says the service "never submits a job
 * application for you". That holds because the server-side apply agent is
 * switched off (APPLY_AGENT_ON = false). If the switch is turned back on, the
 * clause becomes false, so this test fails until the Terms are reworded.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { APPLY_AGENT_ON } from "../../../supabase/functions/_shared/apply-agent-switch";

const ROOT = resolve(__dirname, "../../..");

describe("the Terms' never-applies clause rides on the apply agent's switch", () => {
  const terms = readFileSync(resolve(ROOT, "src/pages/Terms.tsx"), "utf8");
  const claims = /never submits a job application for you/.test(terms);

  it("the Terms carry the clause", () => {
    expect(claims).toBe(true);
  });

  it("the apply agent is switched off, so the clause is true", () => {
    expect(APPLY_AGENT_ON, "the Terms say we never submit an application; reword them before switching the agent on").toBe(false);
  });
});
