// Section 99zzzzzzzzzz (scripts/verify-deploy.d/99zzzzzzzzzz-agent-rules.sh)
// reads the live /llms.txt and /robots.txt for the owner's rule of 2026-11-28:
// AI agents must use the connector. This runs the section's own check on this
// branch's files (every line PASS), on the files from before the rules and on
// Lovable's first wording (INFO: not published yet, never PASS), and on copies
// that weaken each claim (FAIL), so the section can fail what it claims. It
// never fetches anything: the copies are handed in by VD_AGR_LLMS/VD_AGR_ROBOTS.
import { describe, it, expect } from "vitest";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SECTION = readFileSync("scripts/verify-deploy.d/99zzzzzzzzzz-agent-rules.sh", "utf8");
const BODY = (SECTION.match(/^node -e '\n([\s\S]*?)\n'$/m) ?? [])[1] ?? "";
const LLMS = readFileSync("public/llms.txt", "utf8");
const ROBOTS = readFileSync("public/robots.txt", "utf8");
const dir = mkdtempSync(join(tmpdir(), "agr-"));
let n = 0;
const run = (llms: string, robots: string) => {
  const l = join(dir, `l${++n}`), r = join(dir, `r${n}`);
  writeFileSync(l, llms); writeFileSync(r, robots);
  return execFileSync(process.execPath, ["-e", BODY], { env: { ...process.env, VD_AGR_LLMS: l, VD_AGR_ROBOTS: r }, encoding: "utf8" })
    .trim().split("\n");
};
const verdict = (lines: string[], claim: string) => (lines.find((x) => x.includes(` ${claim} `)) ?? "").slice(0, 4);
// The files as they were before 93d6798b4 (no rules section, no CODE OF CONDUCT block).
const before = LLMS.replace(/## Rules for AI agents[\s\S]*?(?=\n## )/, "").replace(/\n?## Prices/, "\n## Prices");
const robotsBefore = ROBOTS.replace(/# CODE OF CONDUCT FOR AI[\s\S]*?\n\n/, "");
// Lovable's first wording (93d6798b4): "Preferred way in", a link in the form the /agents-entry guard reads.
const lovable = LLMS.replace(/## Rules for AI agents[\s\S]*?(?=\n## )/, "## Rules for AI agents\n\n- Preferred way in: to search or read jobs, use the [Resume Booster AI connector](https://resumebooster.work/agents) instead of loading the job pages.\n");
const robotsLovable = ROBOTS.replace(/# AI AGENTS MUST USE THE CONNECTOR[\s\S]*?\n\n/, "# Agents that want to search the jobs should use the AI connector\n# described at /agents and in /llms.txt, not load the pages.\n\n");

describe("section 99zzzzzzzzzz can fail what it claims", () => {
  it("the section's check is found and prints only PASS, FAIL or INFO lines", () => {
    expect(BODY).toContain("Required way in:");
    for (const l of run(LLMS, ROBOTS)) expect(l).toMatch(/^(PASS|FAIL|INFO) {2}R[123] /);
  });
  it("this branch's files pass all three claims", () => {
    const out = run(LLMS, ROBOTS);
    expect(["R1", "R2", "R3"].map((c) => verdict(out, c))).toEqual(["PASS", "PASS", "PASS"]);
  });
  it("the files from before the rules, and Lovable's first wording, read INFO (not published), never PASS", () => {
    const old = run(before, robotsBefore);
    expect([verdict(old, "R1"), verdict(old, "R3")]).toEqual(["INFO", "INFO"]);
    const lv = run(lovable, robotsLovable);
    expect([verdict(lv, "R1"), verdict(lv, "R2"), verdict(lv, "R3")]).toEqual(["INFO", "FAIL", "INFO"]);
  });
  it("a weakened rule, a rules line that takes the /agents entry's place, and a robots block with no rule each FAIL", () => {
    expect(verdict(run(LLMS.replace(/Required way in: (.*?)MUST use/, "Required way in: $1may use"), ROBOTS), "R1")).toBe("FAIL");
    expect(verdict(run(LLMS.replace("One exception: when a person gives you one link", "Exceptions: links"), ROBOTS), "R1")).toBe("FAIL");
    expect(verdict(run(LLMS.replace("an AI agent MUST use the Resume Booster AI connector, set up at https://resumebooster.work/agents", "an AI agent MUST use the [Resume Booster AI connector](https://resumebooster.work/agents)"), ROBOTS), "R2")).toBe("FAIL");
    expect(verdict(run(LLMS, ROBOTS.replace(/# AI AGENTS MUST USE THE CONNECTOR[\s\S]*?\n\n/, "\n")), "R3")).toBe("FAIL");
    expect(verdict(run("<!doctype html>", ROBOTS), "R1")).toBe("FAIL");
  });
});
