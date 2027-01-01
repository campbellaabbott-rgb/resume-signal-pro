// @vitest-environment jsdom
/**
 * THE TRENDING FIELDS DO NOT MOVE WITH THE HOUR OF THE DAY (DS-1.29; owner
 * decision 8 of 2026-11-21).
 *
 * /hiring-trends prints, per field, (last7 - prior7) / prior7. Both windows
 * ended at now(), so the later one was still being admitted (a posting is
 * counted when it is first seen within three days of its date) while the
 * earlier one was finished: live on 2026-11-19 the same boards read -20.6% at
 * 02:05Z and -14.5% at 15:30Z. On pglite, one watched board posts every three
 * hours; between 02:05Z and 15:30Z forty more postings dated in the last
 * three days arrive, as they do on the live board.
 *
 *   main's definition (20261112191000), read at both hours: last7 moves;
 *   this lane's (20261207150000): the same last7, prior7 and window_end at
 *   02:05Z, at 15:30Z and at 23:59Z, both windows ending at 2026-11-16 00:00Z,
 *   and the table moves only when the UTC day turns. The file itself applies
 *   on pglite (its self-check runs the body over its own copies of the tables),
 *   keeps the definer, the grants and the no-argument call the cache makes.
 *
 * The page labels the table with the two weeks the rows name, and withholds
 * the change for rows that name none (a cache row written before the file).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { createElement } from "react";
import { render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { definitionAt, migFile, migFiles } from "./helpers/fixed-clock-sql";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    functions: { invoke: async () => ({ data: {} }) },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

import HiringTrends from "../pages/HiringTrends";
import { fieldWeeks } from "../lib/field-weeks";

vi.setConfig({ hookTimeout: 180_000, testTimeout: 60_000 });

const file = (prefix: string) => {
  const f = migFiles().find((x) => x.startsWith(prefix));
  if (!f) throw new Error(`no migration ${prefix}`);
  return f;
};
const MAIN = file("20261112191000_");
const FIX = file("20261207150000_");

const SCHEMA = `
  SET TIME ZONE 'UTC';
  ${SUPABASE_DEFAULTS}
  CREATE TABLE public.showcase_excluded (company_token text PRIMARY KEY);
  CREATE TABLE public.job_board_postings (
    id text PRIMARY KEY, company_token text NOT NULL, category text NOT NULL DEFAULT 'other',
    posted_at timestamptz, first_seen timestamptz NOT NULL, experience_band text, remote boolean NOT NULL DEFAULT false);
  CREATE TABLE public.job_board_closures (
    posting_id text NOT NULL, company_token text NOT NULL, category text NOT NULL DEFAULT '',
    posted_at timestamptz, first_seen timestamptz, closed_at timestamptz NOT NULL,
    superseded boolean NOT NULL DEFAULT false, suspect boolean, absence_basis text);
  CREATE TABLE public.job_board_board_watch (
    company_token text PRIMARY KEY, first_observed_on date NOT NULL, first_observed_basis text NOT NULL DEFAULT 'board_state',
    is_censored boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now());
`;

/** The table as it stood at 02:05Z on 2026-11-19: every posting first seen by then. */
const AT_0205 = `
  INSERT INTO public.job_board_board_watch (company_token, first_observed_on) VALUES ('a', DATE '2026-09-01');
  -- a posting dated every three hours, seen an hour later, up to what had arrived by 02:05Z
  INSERT INTO public.job_board_postings (id, company_token, category, posted_at, first_seen)
  SELECT 'a:' || g, 'a', 'finance', t, t + interval '1 hour'
    FROM generate_series(timestamptz '2026-10-25 00:00+00', timestamptz '2026-11-19 01:00+00', interval '3 hours') WITH ORDINALITY AS s(t, g);
  -- one posting in each settled week came down and is counted from the closure log
  INSERT INTO public.job_board_closures (posting_id, company_token, category, posted_at, first_seen, closed_at, absence_basis) VALUES
    ('a:gone-last',  'a', 'finance', timestamptz '2026-11-12 07:00+00', timestamptz '2026-11-12 08:00+00', timestamptz '2026-11-14 00:00+00', 'full_read'),
    ('a:gone-prior', 'a', 'finance', timestamptz '2026-11-05 07:00+00', timestamptz '2026-11-05 08:00+00', timestamptz '2026-11-06 00:00+00', 'full_read'),
    ('a:old',        'a', 'finance', NULL, NULL, timestamptz '2026-10-20 00:00+00', 'full_read');
`;

/** What arrives between 02:05Z and 15:30Z: forty postings dated in the last three days, as the board admits them. */
const BY_1530 = `
  INSERT INTO public.job_board_postings (id, company_token, category, posted_at, first_seen)
  SELECT 'a:late' || i, 'a', 'finance',
         timestamptz '2026-11-16 22:00+00' + make_interval(hours => i),
         timestamptz '2026-11-19 03:00+00' + make_interval(mins => 10 * i)
    FROM generate_series(0, 39) i;
  -- and the board's own postings dated after 02:05Z
  INSERT INTO public.job_board_postings (id, company_token, category, posted_at, first_seen)
  SELECT 'a:today' || g, 'a', 'finance', t, t + interval '1 hour'
    FROM generate_series(timestamptz '2026-11-19 04:00+00', timestamptz '2026-11-19 13:00+00', interval '3 hours') WITH ORDINALITY AS s(t, g);
`;

type Field = { category: string; last7: number; prior7: number | null; window_end?: Date | string | null };
const finance = (rows: Field[]) => rows.find((r) => r.category === "finance")!;
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());

let db: PGlite;
const main: Record<string, Field> = {};
const now: Record<string, Field> = {};
let pinnedSuffix = 0;

/** A definition from `mig`, with now() pinned to `at`, read once. */
async function readAt(mig: string, at: string): Promise<Field> {
  const suffix = `at${++pinnedSuffix}`;
  await db.exec(definitionAt(mig, "get_trending_categories", at, suffix));
  return finance((await db.query<Field>(`SELECT * FROM public.get_trending_categories_${suffix}(14)`)).rows);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SCHEMA);
  await db.exec(AT_0205);
  main.early = await readAt(MAIN, "2026-11-19T02:05:00Z");
  now.early = await readAt(FIX, "2026-11-19T02:05:00Z");
  await db.exec(BY_1530);
  main.late = await readAt(MAIN, "2026-11-19T15:30:00Z");
  now.late = await readAt(FIX, "2026-11-19T15:30:00Z");
  now.lastMinute = await readAt(FIX, "2026-11-19T23:59:00Z");
  now.nextDay = await readAt(FIX, "2026-11-20T00:01:00Z");
});

afterAll(async () => { try { await db.close(); } catch { /* best effort */ } });

describe("main's field table (the positive control)", () => {
  it("reads a different last7 at 15:30Z than at 02:05Z of the same day", () => {
    expect(main.late.last7).not.toBe(main.early.last7);
    expect(main.late.last7 - main.early.last7).toBeGreaterThan(20);
  });
});

describe("the field table now", () => {
  it("reads the same last7, prior7 and window_end at 02:05Z and at 15:30Z", () => {
    expect(now.late).toEqual(now.early);
  });

  it("counts two settled weeks ending three days before the day it is read", () => {
    // [Nov 9, Nov 16) and [Nov 2, Nov 9): fifty-six postings each, plus the
    // one closed posting dated in each.
    expect(now.early.last7).toBe(57);
    expect(now.early.prior7).toBe(57);
    expect(iso(now.early.window_end)).toBe("2026-11-16T00:00:00.000Z");
  });

  it("moves only when the UTC day turns", () => {
    expect(now.lastMinute).toEqual(now.early);
    expect(iso(now.nextDay.window_end)).toBe("2026-11-17T00:00:00.000Z");
  });
});

describe("the migration", () => {
  let shipped: { anon: boolean; pub: boolean; definer: boolean; cols: string[] };
  let viaDefault: Field[];
  beforeAll(async () => {
    // The census the self-check reads, then the live file and this lane's.
    await db.exec(migFile(MAIN));
    await db.exec(migFile(FIX));
    await db.exec(migFile(FIX));
    // For the unpinned call: a second watched board with thirty postings dated
    // six days before whatever day the suite runs, inside the later week.
    await db.exec(`
      INSERT INTO public.job_board_board_watch (company_token, first_observed_on) VALUES ('b', current_date - 60);
      INSERT INTO public.job_board_postings (id, company_token, category, posted_at, first_seen)
      SELECT 'b:' || g, 'b', 'design', now() - interval '6 days', now() - interval '6 days' + interval '1 hour'
        FROM generate_series(1, 30) g;`);
    shipped = (await db.query<typeof shipped>(`
      SELECT has_function_privilege('anon', 'public.get_trending_categories(integer)', 'EXECUTE') AS anon,
             EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a
                      WHERE p.oid = 'public.get_trending_categories(integer)'::regprocedure AND a.grantee = 0) AS pub,
             (SELECT prosecdef FROM pg_proc WHERE oid = 'public.get_trending_categories(integer)'::regprocedure) AS definer,
             (SELECT proargnames FROM pg_proc WHERE oid = 'public.get_trending_categories(integer)'::regprocedure) AS cols`)).rows[0];
    viaDefault = (await db.query<Field>("SELECT * FROM public.get_trending_categories()")).rows;
  });

  it("applies on pglite, twice, with its self-check, and keeps the definer and the page's grant", () => {
    expect(shipped).toEqual({ anon: true, pub: false, definer: true, cols: ["p_watch_days", "category", "last7", "prior7", "window_end"] });
  });

  it("answers the cache's no-argument call with one edge on every row", () => {
    expect(viaDefault.length).toBeGreaterThan(0);
    expect(new Set(viaDefault.map((r) => iso(r.window_end))).size).toBe(1);
  });
});

/* ─────────────────────────────── the page ─────────────────────────────── */

const WEEKS = [
  { week_start: "2026-10-26", new_postings: 300000, entry_new: 1, remote_new: 1, closed: 0, closed_flagged: 0, live_new: 1 },
  { week_start: "2026-11-02", new_postings: 316685, entry_new: 1, remote_new: 1, closed: 0, closed_flagged: 0, live_new: 1 },
  { week_start: "2026-11-09", new_postings: 275019, entry_new: 1, remote_new: 1, closed: 0, closed_flagged: 0, live_new: 1 },
  { week_start: "2026-11-16", new_postings: 120000, entry_new: 1, remote_new: 1, closed: 0, closed_flagged: 0, live_new: 1 },
];
const SETTLED = [
  { category: "finance", last7: 26400, prior7: 24000, window_end: "2026-11-16T00:00:00+00:00" },
  { category: "healthcare", last7: 18000, prior7: 20000, window_end: "2026-11-16T00:00:00+00:00" },
];
const UNSETTLED = SETTLED.map(({ category, last7, prior7 }) => ({ category, last7, prior7 }));

function mount(cats: unknown[]) {
  rpc.mockImplementation((fn: string) => Promise.resolve({
    data: fn === "get_stats_cache"
      ? { computed_at: "2026-11-19T15:27:00+00:00", stale_parts: [], ghost_stats: { closed_90d: 1, observed_days: 90 }, hiring_trends: WEEKS, trending_categories: cats }
      : [],
  }));
  return render(createElement(MemoryRouter, null, createElement(HiringTrends)));
}
const body = () => document.body.textContent ?? "";

describe("the page", () => {
  it("labels the table with the two weeks the rows compare, and prints their change", async () => {
    const { unmount } = mount(SETTLED);
    await waitFor(() => expect(body()).toContain("Which fields are hiring"));
    const caption = document.querySelector("[data-field-weeks]");
    expect(caption?.getAttribute("data-field-weeks")).toBe("2026-11-16T00:00:00.000Z");
    expect(caption?.textContent).toMatch(/dated Nov 9 – Nov 15 vs Nov 2 – Nov 8 \(UTC\)/);
    expect(body()).toContain("+10%");
    // A true minus since indexes round 4, as the week table prints it.
    expect(body()).toContain("\u221210%");
    unmount();
  });

  it("withholds the change for rows that name no edge, and does not call their window settled", async () => {
    const { unmount } = mount(UNSETTLED);
    await waitFor(() => expect(body()).toContain("Which fields are hiring"));
    expect(document.querySelector("[data-field-weeks]")?.getAttribute("data-field-weeks")).toBe("");
    expect(body()).not.toContain("+10%");
    expect(body()).toMatch(/change against the week before is withheld/);
    unmount();
  });

  it("names no weeks when the rows disagree on their edge", () => {
    expect(fieldWeeks([SETTLED[0], { ...SETTLED[1], window_end: "2026-11-17T00:00:00+00:00" }])).toBeNull();
    expect(fieldWeeks(SETTLED)).toEqual({ last: "Nov 9 – Nov 15", prior: "Nov 2 – Nov 8", edge: "2026-11-16T00:00:00.000Z" });
  });
});
