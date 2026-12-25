// @vitest-environment node
/**
 * THE ACCOUNT'S UNIQUE TOOLS AND ITS ORDER (2026-12-19).
 *
 *  - Apply before it closes and Companies you follow ask t() only for keys
 *    every bundle holds, translated, with their English placeholders, en-GB
 *    saying CV, and no AI named.
 *  - The page is ordered by how much a card helps get a job now: Jobs for
 *    you, Do next and the tracker come before the follows and the saved
 *    searches, which come before the résumé tools, and the plan, billing,
 *    security and data close the page.
 *  - The retired apply agent's Morning Queue shows only while the agent is on.
 *  - A follow can be mailed by the digest that exists: send-search-digest asks
 *    the board for every board of a saved search's employer scope.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { codeOf } from "./helpers/strip-comments";
import { ACCOUNT_VIEWS, accountViewOf } from "@/lib/account-views";
import { LOCALE_FILES, readLocale } from "./helpers/locale-strings";

const root = resolve(__dirname, "../..");
const read = (f: string) => readFileSync(resolve(root, f), "utf8");
const FILES = [
  "src/components/account/ClosingSoon.tsx",
  "src/components/account/CompaniesYouFollow.tsx",
  "src/components/account/AccountCardBoundary.tsx",
  "src/components/account/JobsForYouCard.tsx",
  "src/components/account/SavedSearchesCard.tsx",
  "src/components/account/AccountNav.tsx",
  "src/pages/Account.tsx",
];
const keysOf = (file: string) =>
  [...new Set([...codeOf(read(file)).matchAll(/\bt\(\s*["']([A-Za-z0-9_.-]+)["']/g)].map((m) => m[1]))];
const at = (bundle: Record<string, unknown>, k: string) =>
  k.split(".").reduce<unknown>((o, p) => (o && typeof o === "object" ? (o as Record<string, unknown>)[p] : undefined), bundle);
const shard = (lng: string) => JSON.parse(read(`src/i18n/shards/account/${lng}.json`)).accountView as Record<string, string>;
const NEW = [
  "paceFast_one", "paceFast_other", "paceFastToday", "paceSlow", "paceBasis",
  "welcomeResumeLabel", "welcomeResumePlaceholder", "welcomeShowJobs", "welcomeShowJobsSaving",
  "followName", "followFailed", "followAlready", "followDone", "followingLabel", "followLabel", "following", "follow", "followDoneHere",
  "followSearchPh", "followSearchError", "followSearchNone", "followHitOpen", "followShort", "unfollowFailed",
  "followReading", "followReadFailed", "followOpenRole", "followOpenAll", "followNew", "followMailOn", "followMailOff", "unfollowLabel", "unfollow",
  "followTitle", "followCount_one", "followCount_other", "followSub", "followLoadFailed", "followLoading", "followEmpty", "followMore",
  "cardFailed", "curvesFailed", "curvesFailedHiring", "boardRefused", "boardRefusedNoTime",
  "tabToday", "tabSettings", "addBox", "addHint", "addReading", "addFilled", "addUnread", "addBad", "addLinkRemove", "kitNotSaved", "kitSaveAgain", "kitSaved", "kitStillNotSaved",
];
const placeholders = (s: string) => [...new Set([...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]))].sort();

describe("the new account lines, in every language", () => {
  it.each(FILES)("%s asks only for keys all nine bundles hold", (file) => {
    const missing: string[] = [];
    for (const lf of LOCALE_FILES) {
      const bundle = readLocale(lf);
      for (const k of keysOf(file)) if (typeof at(bundle, k) !== "string" && typeof at(bundle, `${k}_other`) !== "string") missing.push(`${lf}: ${k}`);
    }
    expect(missing).toEqual([]);
  });

  it.each(["de", "es", "fr", "hi", "nl", "pt", "tl"])("%s translates them and keeps their placeholders", (lng) => {
    const en = shard("en");
    const tr = shard(lng);
    const same = NEW.filter((k) => tr[k] === en[k] && !/^\{\{/.test(en[k]));
    expect(same.length, `${lng} copies English: ${same.join(", ")}`).toBeLessThanOrEqual(2);
    for (const k of NEW) expect(placeholders(tr[k] ?? ""), `${lng} ${k}`).toEqual(placeholders(en[k]));
  });

  it("en-GB says CV where en says résumé, and no line names an AI", () => {
    const gb = shard("en-GB");
    for (const k of NEW) expect(gb[k], k).not.toMatch(/résumé/i);
    for (const lf of LOCALE_FILES) {
      const s = shard(lf.replace(/\.json$/, ""));
      for (const k of NEW) expect(s[k], `${lf} ${k}`).not.toMatch(/\b(?:GPT|Gemini|Copilot|Perplexity|Llama|Mistral)\b/i);
    }
  });

  it("the pace line says what the number is and never calls our discovery date an age", () => {
    const en = shard("en");
    expect(en.paceFast_other).toMatch(/takes down about 1 in \{\{n\}\} of its postings within 14 days — this one is \{\{count\}\} days old/);
    expect(en.paceBasis).toMatch(/Over \{\{m\}\} postings \{\{company\}\} dated itself, last \{\{days\}\} days/);
    for (const gone of ["closeWindow_other", "applyThisWeek", "closingSoonTitle"]) expect(en[gone], gone).toBeUndefined();
    const src = codeOf(read("src/components/account/ClosingSoon.tsx")) + codeOf(read("src/lib/closing-window.ts"));
    expect(src).not.toMatch(/first_seen|firstSeen|lastSeen|created_at/);
  });
});

describe("the account's order", () => {
  const page = codeOf(read("src/pages/Account.tsx"));
  const pos = (needle: string) => {
    const i = page.indexOf(needle);
    expect(i, needle).toBeGreaterThan(-1);
    return i;
  };

  // Four views since 2026-12-21: the order is held inside each.
  const view = (name: string) => page.slice(pos(`<AccountView name="${name}"`), page.indexOf("</AccountView>", pos(`<AccountView name="${name}"`)));
  it.each([
    // Acct round 4 (X12): the late-landing cards sit under Jobs for you.
    ["today", ["doNext.length > 0", "<InterviewsHub", 'data-testid="welcome-upload"', "<JobsForYouCard", "<SavedSearchNews", "<ClosedReplacementsPanel", "<WeeklyGoal"]],
    ["applications", ['id="pipeline"', "<AddApplication", "<ApplyCopilotPanel", "<CompaniesYouFollow", "<ApplicationInsights"]],
    ["resume", ['id="resume-tools"', 'id="matching-resume"', "latestFixPlan?.fix_plan", "<GapReport", "<YourMarketCard", 'data-testid="score-history-row"']],
    ["settings", ['id="plan"', "<WithdrawalPanel", "<CreditsAndPurchases", "<AccountSettingsCards", "<SecurityCard", "<DataPrivacyCard"]],
  ])("%s holds its cards, what to do first", (name, cards) => {
    const v = view(name);
    const order = cards.map((c) => { const i = v.indexOf(c); expect(i, c).toBeGreaterThan(-1); return i; });
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("opens the tracker with the add box, no closing-soon strip, and each saved row carries its employer's pace and a follow", () => {
    const tracker = page.slice(pos('id="pipeline"'), pos("<CompaniesYouFollow"));
    expect(tracker).not.toContain("<ClosingSoonStrip");
    expect(tracker.indexOf("<AddApplication")).toBeLessThan(tracker.indexOf("tracker-row-strip"));
    expect(tracker).toMatch(/a\.status === "saved" && a\.lifecycle_outcome === "still_standing" && employerToken\(a\.job_id\) && \(\s*<AccountCardBoundary name="row-window" quiet><CloseWindowLine/);
    expect(tracker).toContain("<FollowButton userId={user.id} token={employerToken(a.job_id)}");
  });

  it("puts every card and every row piece inside its own boundary", () => {
    for (const card of ["SavedSearchNews", "JobsForYouCard", "InterviewsHub", "WeeklyGoal", "CompaniesYouFollow", "YourMarketCard",
      "ClosedReplacementsPanel", "ApplicationInsights", "GapReport", "LocalHistoryOffer", "AgentBridgeCard", "ApplyQueuePanel",
      "ApplyCopilotPanel", "ProSubscriptionCard", "WithdrawalPanel", "CreditsAndPurchases", "SecurityCard", "AccountSettingsCards", "DataPrivacyCard",
      "TrackerRowIntel", "CloseWindowLine", "FollowButton", "FollowUpNudge"]) {
      expect(page, card).toMatch(new RegExp(`<AccountCardBoundary name="[a-z-]+"( quiet)?><${card}\\b`));
    }
  });

  it("shows the retired Morning Queue only while the apply agent is on", () => {
    expect(page).toMatch(/\{user && APPLY_AGENT_ON && \(\s*<MorningQueuePanel/);
  });

  it("the nav is the four views, and every section it used to list still opens the view that holds it", () => {
    expect([...ACCOUNT_VIEWS]).toEqual(["today", "applications", "resume", "settings"]);
    const held: Record<string, string> = {
      hq: "today", "jobs-for-you": "today", pipeline: "applications", companies: "applications", searches: "settings", "resume-tools": "resume",
      plan: "settings", orders: "settings", security: "settings", connected: "settings", privacy: "settings",
    };
    for (const [id, view] of Object.entries(held)) expect(accountViewOf("", `#${id}`), id).toBe(view);
  });
});

describe("a follow can be mailed by the digest that exists", () => {
  it("send-search-digest asks the board for the saved search's employer boards", () => {
    const fn = codeOf(read("supabase/functions/send-search-digest/index.ts"));
    expect(fn).toMatch(/function companiesOf\(p: SearchParams\)/);
    expect(fn).toMatch(/companies: companiesOf\(p\),/);
  });

  it("a follow is written with its email off; only the bell turns the daily digest on", () => {
    const lib = codeOf(read("src/lib/company-follows.ts"));
    expect(lib).toMatch(/insert\(\{\s*user_id: userId, name, params, digest_opt_in: false/);
    expect(lib).toMatch(/on \? \{ digest_opt_in: true, digest_cadence: "daily" \}/);
  });
});
