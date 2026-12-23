// @vitest-environment node
/**
 * THE TICKER'S COMMENT MATCHES THE WINDOW ITS BODY COUNTS (S11-106).
 *
 * get_takedowns_today(), the /jobs ticker, counts closures logged in the last
 * 24 hours, rolling, since 20261008111000. 20261008140000 shares that date,
 * sorts after it, and restated the description from a text written against
 * the older since-midnight body, so the catalogue still opens "Non-superseded
 * closures logged since midnight UTC". CREATE OR REPLACE keeps a description,
 * so every later re-issue of the ticker kept it.
 *
 * Read from the migrations in apply order, the last description says the
 * last 24 hours (on main it says since midnight). On pglite, with the ticker
 * main serves (20261113102000) and main's description (20261008140000):
 * 20261207153000 leaves a description that says the last 24 hours and keeps
 * the feed's opt-in and the absence-basis paragraph; the body it describes
 * counts a closure 23 hours old and not one 25 hours old; it runs twice; and
 * its last block refuses a body that no longer counts the rolling 24 hours
 * and a database with no ticker.
 */
import { describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { definitionOf, migFile, migFiles } from "./helpers/fixed-clock-sql";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";

vi.setConfig({ hookTimeout: 120_000, testTimeout: 60_000 });

const ALL = migFiles();
const file = (prefix: string) => {
  const f = ALL.find((x) => x.startsWith(prefix));
  if (!f) throw new Error(`no migration ${prefix}`);
  return f;
};
const TICKER = definitionOf(migFile(file("20261113102000_")), "get_takedowns_today");
const MAIN_COMMENT = file("20261008140000_");
const FIX = file("20261207153000_");

const SCHEMA = `
  SET TIME ZONE 'UTC';
  ${SUPABASE_DEFAULTS}
  CREATE TABLE public.job_board_closures (
    posting_id text, source text, company_token text, category text NOT NULL DEFAULT '',
    first_seen timestamptz, posted_at timestamptz, closed_at timestamptz NOT NULL DEFAULT now(),
    superseded boolean NOT NULL DEFAULT false, suspect boolean, batch_live_before integer, absence_basis text);
`;

const describeOf = async (d: PGlite) => (await d.query<{ d: string | null }>(
  "SELECT obj_description(to_regprocedure('public.get_takedowns_today()'), 'pg_proc') AS d")).rows[0].d;

async function boot(): Promise<PGlite> {
  const d = new PGlite();
  await d.exec(SCHEMA);
  await d.exec(TICKER);
  await d.exec(migFile(MAIN_COMMENT));
  return d;
}

/** The text of the last COMMENT ON FUNCTION public.get_takedowns_today() in apply order. */
function lastDescriptionInTheChain(): { file: string; text: string } {
  let last = { file: "", text: "" };
  for (const f of ALL) {
    const sql = migFile(f).replace(/^\s*--.*$/gm, "");
    const re = /COMMENT\s+ON\s+FUNCTION\s+public\.get_takedowns_today\(\)\s+IS\s+((?:'(?:[^']|'')*'\s*)+);/gi;
    for (const m of sql.matchAll(re)) {
      const text = [...m[1].matchAll(/'((?:[^']|'')*)'/g)].map((x) => x[1].replace(/''/g, "'")).join("");
      last = { file: f, text };
    }
  }
  return last;
}

describe("the last description the migrations leave on the ticker", () => {
  it("says the last 24 hours, rolling, and never that the count runs since midnight", () => {
    const { file: f, text } = lastDescriptionInTheChain();
    expect(text, f).toMatch(/^Non-superseded closures logged in the last 24 hours, rolling/);
    expect(text, f).not.toMatch(/^Non-superseded closures logged since midnight/);
    expect(text, f).not.toMatch(/today's figure/);
  });
});

describe("20261207153000 on the ticker main serves", () => {
  it("starts from main's description, which says since midnight (the positive control)", async () => {
    const d = await boot();
    try {
      expect(await describeOf(d)).toMatch(/^Non-superseded closures logged since midnight UTC/);
    } finally {
      await d.close();
    }
  });

  it("leaves a description that says the last 24 hours and keeps the feed's opt-in and the absence bases", async () => {
    const d = await boot();
    try {
      const mainText = (await describeOf(d))!;
      await d.exec(migFile(FIX));
      const now = (await describeOf(d))!;
      expect(now).toMatch(/^Non-superseded closures logged in the last 24 hours, rolling/);
      expect(now).not.toMatch(/since midnight UTC --/);
      const tail = (s: string) => s.slice(s.indexOf("EXCLUDES batches"), s.indexOf("This is the surface"));
      expect(tail(now)).toBe(tail(mainText));
      expect(tail(now)).toContain("include_suspect=true");
      expect(tail(now)).toContain("lap_backfill is EXCLUDED");
      await d.exec(migFile(FIX));
      expect(await describeOf(d)).toBe(now);
    } finally {
      await d.close();
    }
  });

  it("describes the body it sits on: a closure 23 hours old counts and one 25 hours old does not", async () => {
    const d = await boot();
    try {
      await d.exec(migFile(FIX));
      await d.exec(`
        INSERT INTO public.job_board_closures (posting_id, closed_at, absence_basis) VALUES
          ('in', now() - interval '23 hours', 'full_read'),
          ('out', now() - interval '25 hours', 'full_read');`);
      expect((await d.query<{ n: number }>("SELECT public.get_takedowns_today() AS n")).rows[0].n).toBe(1);
    } finally {
      await d.close();
    }
  });

  it("refuses a ticker that counts since midnight again", async () => {
    const d = await boot();
    try {
      const midnight = TICKER.replace("closed_at > now() - interval '24 hours'", "closed_at >= date_trunc('day', now())");
      expect(midnight).not.toBe(TICKER);
      await d.exec(midnight);
      await expect(d.exec(migFile(FIX))).rejects.toThrow(/no longer counts the rolling 24 hours/);
    } finally {
      await d.close();
    }
  });

  it("refuses a database with no ticker", async () => {
    const d = new PGlite();
    try {
      await d.exec(SCHEMA);
      await expect(d.exec(migFile(FIX))).rejects.toThrow();
    } finally {
      await d.close();
    }
  });
});
