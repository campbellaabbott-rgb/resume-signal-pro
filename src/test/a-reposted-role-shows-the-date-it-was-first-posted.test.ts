// @vitest-environment node
/**
 * A RE-POSTED ROLE SHOWS THE DATE IT WAS FIRST POSTED (job-board .105; jobs audit 2026-12-08 finding 4).
 *
 * WHAT HAPPENED. Paylocity and UKG re-post a role under the same id with a new feed date, and the board stored
 * only that newer date: 8 of 25 sampled Paylocity rows and 3 of 20 UKG rows were first posted over 30 days
 * before their feed date (up to 662 days), and the pane printed only the feed date.
 *
 * THE PROPERTY. The description sweep, which already reads each new row's posting page, reads the page's own
 * first date (Paylocity's JobPosting datePosted, UKG's OpportunityDetail PostedDate) and stores it as
 * first_posted_at when it is more than a day before posted_at (migration 20261208120000). The list attaches it
 * and the Posted row says "First posted ..., re-posted ...". posted_at, effective_posted and the 30-day fence
 * are untouched: this file pins that nothing in the window reads the new column.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { TFunction } from "i18next";
import { firstPostedPatch, ukgFirstPosted } from "../../supabase/functions/job-board/reposted";
import { jobPostingLd } from "../../supabase/functions/job-board/descriptions";
import { postedFactText } from "@/components/jobs/listing/listing-text";
import { codeOf } from "./helpers/strip-comments";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const IDX = codeOf(read("supabase/functions/job-board/index.ts"));
const MIG = read("supabase/migrations/20261208120000_a_reposted_role_keeps_the_date_it_was_first_posted.sql");

/** A t that fills defaultValue the way i18next does, so the sentence is the one the page prints. */
const t = ((key: string, o?: unknown) => {
  if (typeof o === "string") return o;
  const opts = (o ?? {}) as Record<string, unknown>;
  return String(opts.defaultValue ?? key).replace(/\{\{(\w+)\}\}/g, (_, k) => String(opts[k]));
}) as unknown as TFunction;

describe("the first date is kept only when the page states an earlier one", () => {
  it("Paylocity and UKG only, over a day earlier, never before 2010", () => {
    expect(firstPostedPatch("paylocity", "2025-02-14", "2026-11-30T00:00:00Z")).toEqual({ first_posted_at: "2025-02-14T00:00:00.000Z" });
    expect(firstPostedPatch("ukg", "2026-10-01T09:00:00Z", "2026-11-30T00:00:00Z")).toEqual({ first_posted_at: "2026-10-01T09:00:00.000Z" });
    expect(firstPostedPatch("paylocity", "2026-11-29T12:00:00Z", "2026-11-30T00:00:00Z"), "within a day is the same post").toBeNull();
    expect(firstPostedPatch("paylocity", "2026-12-01", "2026-11-30T00:00:00Z"), "a later page date is not a first date").toBeNull();
    expect(firstPostedPatch("paylocity", "0001-01-01", "2026-11-30T00:00:00Z")).toBeNull();
    expect(firstPostedPatch("greenhouse", "2025-02-14", "2026-11-30T00:00:00Z")).toBeNull();
    expect(firstPostedPatch("ukg", null, "2026-11-30T00:00:00Z")).toBeNull();
    expect(firstPostedPatch("ukg", "2025-02-14", null)).toBeNull();
  });

  it("reads Paylocity's datePosted from the JobPosting node and UKG's PostedDate", () => {
    const body = "x".repeat(150);
    const html = `<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", description: body, datePosted: "2025-02-14" })}</script>`;
    expect(jobPostingLd(html)).toMatchObject({ description: body, posted: "2025-02-14" });
    expect(jobPostingLd("<p>none</p>").posted).toBeNull();
    expect(ukgFirstPosted({ PostedDate: "2025-03-01T00:00:00Z" })).toBe("2025-03-01T00:00:00Z");
    expect(ukgFirstPosted({ PostedDate: 5 })).toBeNull();
    expect(ukgFirstPosted(null)).toBeNull();
  });
});

describe("the sweep writes it, the list carries it", () => {
  it("the description sweep writes first_posted_at in its own update, and nothing else writes it", () => {
    expect(IDX).toMatch(/const fp = firstPosted \? firstPostedPatch\(row\.source, firstPosted, row\.posted_at\) : null;\s*if \(fp\) await client\.from\("job_board_postings"\)\.update\(fp\)\.eq\("id", row\.id\);/);
    expect(IDX).toMatch(/firstPosted = ld\.posted;/);
    expect(IDX).toMatch(/firstPosted = ukgFirstPosted\(j\);/);
    expect(IDX).not.toMatch(/\.(?:insert|upsert)\([^)]*first_posted_at/);
  });

  it("a stored row and a listed row carry firstPostedAt", () => {
    expect(IDX).toMatch(/\.\.\.\(r\.first_posted_at \? \{ firstPostedAt: r\.first_posted_at \} : \{\}\)/);
    expect(IDX).toMatch(/attachFirstPosted\(client, kept\)/);
  });

  it("the 30-day window never reads it", () => {
    for (const m of IDX.matchAll(/first_posted_at/g)) {
      const around = IDX.slice(Math.max(0, m.index! - 300), m.index! + 300);
      expect(around).not.toMatch(/effective_posted|POSTED_WINDOW|freshCutoff/);
    }
  });

  it("the migration adds one nullable column and grants nothing", () => {
    expect(MIG).toMatch(/ALTER TABLE public\.job_board_postings ADD COLUMN IF NOT EXISTS first_posted_at timestamptz;/);
    expect(MIG.replace(/--[^\n]*/g, "")).not.toMatch(/\bGRANT\b|DEFAULT|NOT NULL|CREATE INDEX/i);
    expect(MIG).toMatch(/has_column_privilege\(r, 'public\.job_board_postings', 'first_posted_at', 'SELECT'\)/);
  });
});

describe("the Posted row says both dates", () => {
  const now = new Date("2026-12-08T12:00:00Z");
  it("a re-posted Paylocity role", () => {
    const s = postedFactText(t, { id: "p1", source: "paylocity", postedAt: "2026-11-30T00:00:00Z", firstPostedAt: "2025-02-14T00:00:00Z" }, "en", now);
    expect(s).toMatch(/^First posted .*2025.*, re-posted .*2026.*, as the employer's system states them$/);
  });

  it("no first date, or one not earlier, keeps the re-dated sentence", () => {
    const plain = postedFactText(t, { id: "p1", source: "paylocity", postedAt: "2026-11-30T00:00:00Z" }, "en", now);
    expect(plain).not.toMatch(/First posted/);
    expect(postedFactText(t, { id: "p1", source: "paylocity", postedAt: "2026-11-30T00:00:00Z", firstPostedAt: "2026-11-30T00:00:00Z" }, "en", now)).toBe(plain);
  });

  it("every locale has the sentence, with both dates", () => {
    for (const lng of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const shard = JSON.parse(read(`src/i18n/shards/ingest-parsers/${lng}.json`));
      const s = shard?.ingestParsers?.reposted?.postedFact ?? shard?.reposted?.postedFact;
      expect(s, lng).toMatch(/\{\{first\}\}/);
      expect(s, lng).toMatch(/\{\{date\}\}/);
    }
  });
});
