/**
 * A TITLE THAT SAYS NON-REMOTE BEATS A LOCATION THAT SAYS REMOTE (2026-12-27).
 *
 * Verify line "negated-remote titles under workMode=remote" read 3 of 10 live:
 * Amynta's "Member Guide - Central Monmouth County, New Jersey (NON-REMOTE)"
 * at "NJ - Remote". The negation was stripped, but the site label's "Remote"
 * survived, so the job stayed remote. A live read of 546 distinct postings
 * changed exactly the five cases below and nothing else.
 *
 * The code rule (detectWorkMode) and the repair migration (20261227140000)
 * must be the same rule: the code reaches a row only when it is next read,
 * the migration takes the stored falsehood off the board.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { detectWorkMode } from "../../supabase/functions/job-board/normalize.ts";

type Mode = "remote" | "hybrid" | "onsite" | null;
const MIG = resolve(__dirname, "../../supabase/migrations/20261227140000_a_title_that_says_non_remote_beats_a_location_that_says_remote.sql");
const OLD = resolve(__dirname, "../../supabase/migrations/20260909213000_a_title_that_says_not_remote_is_not_a_remote_job.sql");

// [title, location, what the board should say]: the five live rows, then controls.
const CASES: Array<[string, string, Mode]> = [
  ["Member Guide - Central Monmouth County, New Jersey (NON-REMOTE)", "NJ - Remote", null],
  ["Billing Guide - Central Monmouth County, New Jersey (NON-REMOTE)", "NJ - Remote", null],
  ["Member Services Manager - Central Monmouth County, New Jersey (NON-REMOTE)", "NJ - Remote", null],
  ["ABAD Lead System Administrator (International Assignment) Ramstein Air Base, Germany *NO REMOTE*", "US - Remote (Any Location)", null],
  ["ABAD Senior Systems Engineer**This position is located at Ramstein Air Base, Germany (International Assignment) *NO REMOTE*", "US - Remote (Any Location)", null],
  // A negation with a stated mode keeps that mode.
  ["Nurse (Non-Remote, Hybrid)", "Remote", "hybrid"],
  ["Analyst - Not Remote - Onsite", "Remote", "onsite"],
  // A title that negates AND names remote of its own stays remote (the old rule).
  ["Remote Support Agent (not remote-first company)", "Austin, TX", "remote"],
  // Controls: no negation anywhere.
  ["DB2 DBA - Remote", "Atlanta, GA", "remote"],
  ["Remote Recruiter", "Remote", "remote"],
  ["Estimator", "United States - Remote", "remote"],
  ["Accountant", "Boston, MA", null],
];

describe("detectWorkMode: one field that only negates outranks another's bare Remote", () => {
  for (const [title, location, want] of CASES) {
    it(`${title.slice(0, 60)} @ ${location} -> ${want}`, () => {
      expect(detectWorkMode(location, title)).toBe(want);
      expect(detectWorkMode(title, location)).toBe(want);
    });
  }
});

describe("the repair migration", () => {
  const sql = readFileSync(MIG, "utf8");
  const old = readFileSync(OLD, "utf8");
  const grab = (src: string, name: string) => [...src.matchAll(new RegExp(`${name} constant text := \\$re\\$([\\s\\S]*?)\\$re\\$;`, "g"))].map((m) => m[1]);

  it("carries the same patterns as 20260909213000, every copy byte-identical", () => {
    for (const name of ["v_neg", "v_pos", "v_hyb", "v_ons"]) {
      const copies = new Set([...grab(sql, name), ...grab(old, name)]);
      expect(grab(sql, name).length, name).toBeGreaterThan(0);
      expect(copies.size, `${name} differs from 20260909213000`).toBe(1);
    }
  });

  it("is ordered after job-board .120 in the ledger, so .119 cannot read a repaired row back to remote", () => {
    const ledger = JSON.parse(readFileSync(resolve(__dirname, "../../docs/deploy-ledger.json"), "utf8"));
    expect(ledger.migrationOrder["20261227140000"].after).toBe("fn:job-board@2026-09-09.120");
    // .120 or any later build: each carries .120's work-mode reading, so none can read a repaired row back to remote.
    const build = readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8").match(/const BUILD_VERSION = "2026-09-09\.(\d+)"/);
    expect(Number(build?.[1])).toBeGreaterThanOrEqual(120);
  });

  it("run on a table that holds every case, it writes what detectWorkMode computes, touches no control, and runs twice cleanly", async () => {
    const db = new PGlite();
    await db.exec(`CREATE TABLE public.job_board_postings (id serial PRIMARY KEY, title text, location text, work_mode text, remote boolean);`);
    for (const [title, location] of CASES) {
      // Stored as the old code stored them: remote wherever any remote word survived the negation.
      const stored = /remote/i.test(`${title} ${location}`.replace(/\b(?:non|not|no)[-\s]?remote\b/gi, " ")) ? "remote" : null;
      await db.query(`INSERT INTO public.job_board_postings (title, location, work_mode, remote) VALUES ($1, $2, $3, $4)`, [title, location, stored, stored === "remote"]);
    }
    const body = sql.replace(/^SET LOCAL .*$/gm, "");
    await db.exec(body);
    await db.exec(body);
    const rows = (await db.query<{ title: string; location: string; work_mode: Mode; remote: boolean }>(`SELECT title, location, work_mode, remote FROM public.job_board_postings ORDER BY id`)).rows;
    for (const r of rows) {
      const want = detectWorkMode(r.location, r.title);
      const before = /remote/i.test(`${r.title} ${r.location}`.replace(/\b(?:non|not|no)[-\s]?remote\b/gi, " ")) ? "remote" : null;
      // A row the migration's WHERE leaves alone keeps what was stored; every other row now says what the code says.
      if (want === "remote" || before !== "remote") expect(r.work_mode, r.title).toBe(before);
      else { expect(r.work_mode, r.title).toBe(want); expect(r.remote, r.title).toBe(false); }
    }
    await db.close();
  }, 60_000); // pglite's start, not the repair, is what takes the time on a busy machine
});
