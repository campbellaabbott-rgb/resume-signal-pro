// A NEW ACCOUNT STARTS WITH THE JOB LOOP, AND A QUIET CONSOLE (account walk
// 2026-12-19, owner: "create an account for me and test everything and
// upgrade everything. even the ui/ux").
//
// What the walk on a fresh live account found, one claim each:
//   1. The first card led with a score ("Welcome! Let's get your first score",
//      "Set your target score"): the product is finding a job, so the steps
//      are now résumé → search with fit ranking and email → tracker, and the
//      primary button goes to the board.
//   2. Every /account load logged a 401 from agent-access, a function only the
//      switched-off apply agent reads: no call while the switch is off.
//   3. On the scan page "Step 1: Verify Resume" floated over the progress card
//      and the $5 bar covered it on a phone, for the whole scan.
//   4. The employer Shortlist promo sat as a full card in a seeker's account.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");
const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const KEYS = ["welcomeJobs", "welcomeJobsSub", "welcomeJobsStep1", "welcomeJobsStep2", "welcomeJobsStep3", "welcomeJobsCtaFit", "welcomeJobsCta", "welcomeJobsScan"];

describe("a new account's first card is the job loop", () => {
  const account = read("src/pages/Account.tsx");

  it("names the three job steps and sends the main button to the board", () => {
    expect(account).toContain('data-testid="welcome-job-steps"');
    for (const k of ["welcomeJobsStep1", "welcomeJobsStep2", "welcomeJobsStep3"]) expect(account).toContain(`accountView.${k}`);
    const card = account.slice(account.indexOf('data-testid="welcome-job-steps"'));
    expect(card.indexOf('to="/jobs"')).toBeGreaterThan(-1);
    expect(card.indexOf('to="/jobs"')).toBeLessThan(card.indexOf('to="/resume-checker#upload"'));
  });

  it("no longer asks a new account for a target score before anything else", () => {
    expect(account).not.toContain("accountPage.welcomeStep2");
    expect(account).not.toContain("Let's get your first score");
  });

  it("links step one to the matching résumé card, which carries that anchor", () => {
    expect(account).toContain('href: "#matching-resume"');
    expect(account).toContain('id="matching-resume"');
  });

  it.each(LOCALES)("has every new line in %s", (lng) => {
    const shard = JSON.parse(read(`src/i18n/shards/account/${lng}.json`)).accountView;
    for (const k of KEYS) expect(typeof shard[k] === "string" && shard[k].trim().length > 0, `${lng} ${k}`).toBe(true);
  });

  it("translates the new lines rather than repeating English", () => {
    const en = JSON.parse(read("src/i18n/shards/account/en.json")).accountView;
    for (const lng of ["de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const shard = JSON.parse(read(`src/i18n/shards/account/${lng}.json`)).accountView;
      expect(shard.welcomeJobs, lng).not.toBe(en.welcomeJobs);
      expect(shard.welcomeJobsStep2, lng).not.toBe(en.welcomeJobsStep2);
    }
  });

  it("puts the Shortlist cross-link at the foot as one line, after the data card", () => {
    expect(account).not.toContain("accountPage.shortlistBody");
    expect(account.indexOf('data-testid="shortlist-crosslink"')).toBeGreaterThan(account.indexOf("<DataPrivacyCard"));
  });
});

describe("the account page asks agent-access nothing while the agent is off", () => {
  for (const file of ["src/components/account/MorningQueuePanel.tsx", "src/components/account/AgentStatusBand.tsx"]) {
    it(`${file} returns before the call when APPLY_AGENT_ON is false`, () => {
      const src = read(file);
      const call = src.indexOf('invoke("agent-access"');
      expect(call).toBeGreaterThan(-1);
      const guard = src.lastIndexOf("if (!APPLY_AGENT_ON)", call);
      expect(guard).toBeGreaterThan(-1);
      // The guard is the nearest statement before the call, not one elsewhere in the file.
      expect(call - guard).toBeLessThan(400);
    });
  }
});

describe("nothing floats over a scan while it runs", () => {
  const index = read("src/pages/Index.tsx");

  it("hides the floating verify button while either scan loads", () => {
    expect(index).toMatch(/hasContent=\{showFloatingScan && !isLoading && !isFreeScanLoading\}/);
  });

  it("hides the $5 bar while either scan loads", () => {
    expect(index).toMatch(/!freeKeywordResult && !\(isLoading \|\| isFreeScanLoading\) && \(\s*<StickyBottomCTA/);
  });
});
