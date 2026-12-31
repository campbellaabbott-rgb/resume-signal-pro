// @vitest-environment node
/**
 * THE ENTRIES WAITING FOR THE NEXT PUBLISH KEEP THE HOUSE RULES.
 *
 * On 2026-12-31 the site still served what the changelog of 27 December
 * describes: job-board 2026-09-09.119, layoff-filings 2026-12-27.1,
 * send-search-digest 2026-12-25.1, and crawler pages without the 30 December
 * titles. The changes merged since then are not live, so by the standing rule
 * (2026-10-10: an entry only for a change that is live and checked live) they
 * get no entry yet. Their eight entries wait in
 * docs/changelog-pending/dec31-merged-since-dec27.json, dated DATE_OF_DEPLOY,
 * for scripts/apply-pending-changelog.mjs to apply once the publish verifies:
 *   - the new look, and the job board's first job higher on the screen (194);
 *   - the Companies page: well-known employers first, tile figures, rails (195, 198, 204, 209);
 *   - 163 employers' own boards joining and 11 closed ones leaving (191, 205, 213, 215);
 *   - erase and export, My activity, reminders, Today to 2,000 rows (197, 200);
 *   - the free scan's reasons, a kept résumé, Markdown download (206);
 *   - the Docs section and its connector page (187);
 *   - the second-chance board for partner sites (193);
 *   - near-miss values from an AI assistant read as the nearest real one (192).
 * Left out, as no seeker would notice them: search-engine work (201, 210, 214),
 * owner analytics and dashboard (183, 196, 208), the copy audit (188), the
 * dated constants (190), the outlook reader and the degree column, which no
 * page reads yet (199, 203).
 * Held here: the file applies cleanly (in memory, nothing written), and every
 * entry keeps the nine-language rules of the 27 December test.
 * Eight more were added the same day for what merged after them (sixteen in
 * all; the count pinned below moved from 8 to 16 for that reason alone):
 *   - pages for 58 US cities and 12 towns near them, and the footer row (get found 16-19);
 *   - field-in-a-city pages and the remote, entry-level, part-time and second-chance pages (5, 6);
 *   - the Companies A to Z letter pages (13-15);
 *   - the pay transparency study and laws table (21, 22, 25);
 *   - the listing-age and entry-level studies and the ghost index median fix (23, 24);
 *   - copy link, email it and share pictures (29-31);
 *   - ready-made city boards and the visible credit for partner sites (26, 27);
 *   - 48 employers' own boards found through the UK register of licensed sponsors.
 * Left out, as no seeker would notice them or they are not yet on any page:
 * the crawl links and guards (7, 11, 12, 18), field data on page speed (8),
 * the facts files for AI answer engines (9), language links for search engines
 * (35), the owner's traffic dashboard (41-43), the smaller catalogue (free jobs
 * search 4), the long-title snippet fix, and the job-alert box for these pages,
 * whose component no page mounts yet (32).
 * Whoever applies it checks each claim live first, drops any entry whose
 * change is not served, and writes that day's verify section.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LOCALES } from "../../../scripts/apply-pending-changelog.mjs";

const ROOT = resolve(__dirname, "../../..");
const read = (p: string) => {
  try {
    return readFileSync(resolve(ROOT, p), "utf8");
  } catch {
    return null;
  }
};
// PUBLISHED 2026-12-31 (owner: "Publish now"): the pending file was applied with
// that date and deleted, so the sixteen entries are read back from what the
// apply wrote: the ids changelog.ts dates 2026-12-31, and each shard's text.
type Text = { title: string; description: string };
type Entry = { key: string; category: string } & Record<string, Text | string>;
const TS = read("src/data/changelog.ts")!;
const DATED = [...TS.matchAll(/\{ id: "([A-Za-z0-9]+)", date: "2026-12-31", tags: \[([^\]]*)\] \}/g)];
const SHARDS = Object.fromEntries(LOCALES.map((l: string) => [l, JSON.parse(read(`src/i18n/changelog/${l}.json`)!).changelogEntries]));
const ENTRIES = DATED.map(([, key, tags]) => ({
  key,
  category: tags.replace(/"/g, ""),
  ...Object.fromEntries(LOCALES.map((l: string) => [l, SHARDS[l][key]])),
})) as Entry[];

const OTHERS = ["de", "es", "fr", "hi", "nl", "pt", "tl"];
const OTHER_AI = /Cursor|Gemini|Copilot|OpenAI|Anthropic|\bGPT\b|GPT-|Perplexity|Mistral|Llama|Grok|Claude|ChatGPT/;
const quotesIn = (s: string) => s.replace(/(?<=\p{L})[’'](?=\p{L})/gu, "").match(/[“”„«»"‘’‚‹›]/g) ?? [];
const INTERNAL = /(?<!\p{L})(PR|build|round \d|Workday|digest|aria)(?!\p{L})|#\d|job-fit|job-board|job-alerts|send-search-digest|fit-score|agent-mcp|application-fit|x-fn-build|supabase|migration|localStorage|\.tsx?(?!\p{L})|\.json|\.ics|src\/|skeleton|toast|chunk/iu;
const GERMAN_DU = /\b(du|dich|dir|dein|deine|deinen|deinem|deiner|deines)\b/i;

function checkLanguages(e: Entry) {
  const get = (l: string) => e[l] as Text;
  const all = (l: string) => `${get(l).title} ${get(l).description}`;
  for (const l of LOCALES) {
    expect(get(l)?.title?.length, `${e.key} ${l}`).toBeGreaterThan(20);
    expect(get(l)?.description?.length, `${e.key} ${l}`).toBeGreaterThan(200);
    expect(all(l), `${e.key} ${l}`).not.toMatch(/DATE_OF_DEPLOY|\{\{/);
    expect(all(l), `${e.key} ${l}`).not.toMatch(OTHER_AI);
    expect(quotesIn(all(l)), `${e.key} ${l}`).toEqual([]);
    expect(all(l), `${e.key} ${l}`).not.toMatch(INTERNAL);
  }
  expect(all("de"), `${e.key} de`).not.toMatch(GERMAN_DU);
  expect(all("de"), `${e.key} de`).toMatch(/\b(Sie|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihnen)\b/);
  const gb = (s: string) => s.replace(/Résumés/g, "CVs").replace(/résumés/g, "CVs").replace(/Résumé/g, "CV").replace(/résumé/g, "CV");
  for (const f of ["title", "description"] as const) {
    expect(get("en-GB")[f], `${e.key} en-GB ${f}`).toBe(gb(get("en")[f]));
    for (const l of OTHERS) expect(get(l)[f], `${e.key} ${l} ${f}`).not.toBe(get("en")[f]);
  }
  expect(all("en-GB").replace(/Resume Booster/g, ""), e.key).not.toMatch(/résumé|resume/i);
  expect(all("en").replace(/Resume Booster/g, ""), e.key).not.toMatch(/resume/i);
  expect((all("hi").match(/[ऀ-ॿ]/g) ?? []).length, e.key).toBeGreaterThan(150);
}

describe("the entries waiting for the next publish", () => {
  it("are published, sixteen of them, dated 2026-12-31, and the queue is empty", () => {
    // 8 written first, 8 more for what merged after them (see the header).
    expect(ENTRIES).toHaveLength(16);
    expect(read("docs/changelog-pending/dec31-merged-since-dec27.json")).toBeNull();
    for (const e of ENTRIES) for (const l of LOCALES) expect(e[l], `${e.key} ${l}`).toBeTruthy();
  });

  it.each(ENTRIES.map((e) => [e.key, e] as const))("%s keeps the nine-language rules", (_k, e) => {
    checkLanguages(e);
  });

  it("say the numbers the merged work carries, and only those", () => {
    const en = Object.fromEntries(ENTRIES.map((e) => [e.key, (e.en as Text).description]));
    expect(en.oneHundredSixtyThreeMoreEmployersOwnJobBoardsAndElevenClosedOnesGone).toMatch(/163 employers.*Five employers.*11 boards.*three/s);
    expect(en.downloadOrEraseYourDataSeeYourOwnActivityAndSetRemindersOnSavedJobs).toMatch(/up to 2,000 saved jobs/);
    expect(en.downloadOrEraseYourDataSeeYourOwnActivityAndSetRemindersOnSavedJobs).toMatch(/no reminder email is sent/);
    expect(en.aiAssistantSearchesNoLongerFailOnANearlyRightValue).toMatch(/69 of 505/);
    expect(en.partnerSitesCanShowABoardOfSecondChanceEmployersJobs).toMatch(/background check may still apply/);
  });
});
