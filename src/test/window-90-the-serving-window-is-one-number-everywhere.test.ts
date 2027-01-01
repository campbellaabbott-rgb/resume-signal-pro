/**
 * THE SERVING WINDOW IS ONE NUMBER EVERYWHERE (WINDOW-90 round W1, 2026-12-31).
 *
 * The owner decided on 2026-12-31 to move the job board's posting window from
 * 30 days to 90 ("Let's do 90 days"). That window is not one constant. It is
 * written separately in two Deno functions, two frontend modules, four literal
 * sites in the edge functions and the latest definition of 35 database
 * functions, and it is stated in nine copy keys in all nine locales. Nothing
 * tied them together: flipping the job board's constant alone would have left
 * the public API, the posting pages' structured data, the heartbeat's
 * freshness monitor and every aggregate on the site counting a different board
 * from the one search serves (the claim-drift class).
 *
 * This census changes no behaviour. It reads every one of those sites and
 * requires each to carry the same number as the posting page's
 * BOARD_FRESH_WINDOW_DAYS, today 30. When a later WINDOW-90 round moves the
 * window, this file fails and names every site still on the old number; it
 * passes again only once they all agree. A site that deliberately keeps 30
 * (a "last 30 days" filter, a 30-day trend) must not be matched by the shapes
 * below; if one is, move it to its own named constant rather than loosening
 * a shape here.
 *
 * Every shape must match a fixed number of times, so a rename or a stripped
 * region fails loudly instead of passing with nothing read. The database half
 * walks supabase/migrations in filename order and reads only the LAST
 * definition of each function (effective-definition-wins.test.ts is the
 * precedent), with SQL comments stripped.
 *
 * W2 (2026-12-31) gave the window one source in each runtime: the SQL readers
 * read public.serving_window_days() (20261231210000) instead of typing a number
 * of days, and the edge functions have _shared/serving-window.ts. The database
 * half now requires every serving reader to read the helper and the helper to
 * answer the posting page's window; three readers whose live body a DO block
 * rewrote from the catalogue are checked against the file that rewrote them.
 *
 * Inventory and design: ~/.config/resumebooster/window-90-1231/w1.md and w2.md.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { BOARD_FRESH_WINDOW_DAYS } from "@/components/jobs/posting-page";
import { codeOf, sqlCodeOf } from "./helpers/strip-comments";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const WINDOW = BOARD_FRESH_WINDOW_DAYS;

type Site = { file: string; what: string; shape: RegExp; times: number };

/** Each shape has exactly one capture group: the number of days. */
const CODE_SITES: Site[] = [
  { file: "supabase/functions/job-board/index.ts", what: "the board's own constant", shape: /^const FRESH_WINDOW_DAYS = (\d+);/gm, times: 1 },
  { file: "supabase/functions/job-board/index.ts", what: "the clamp a search reports back", shape: /maxAgeClampedTo(?: =|:) (\d+)\b/g, times: 3 },
  { file: "supabase/functions/job-board/filters.ts", what: "the maxAgeDays clamp", shape: /Math\.min\(ageN, (\d+)\)/g, times: 1 },
  { file: "supabase/functions/job-board/filters.ts", what: "the maxAgeDays clamp flag", shape: /ageN > (\d+);/g, times: 1 },
  { file: "supabase/functions/job-board/long-open.ts", what: "where the older-roles list starts", shape: /\.lt\("posted_at", new Date\(now - (\d+) \* 86_400_000\)/g, times: 1 },
  { file: "supabase/functions/public-api/index.ts", what: "the public API's copy of the window", shape: /^const FRESH_WINDOW_DAYS = (\d+);/gm, times: 1 },
  { file: "supabase/functions/_shared/mandate-reach.ts", what: "the apply agent's copy of the maxAgeDays clamp", shape: /Math\.min\(Math\.floor\(n\), (\d+)\)/g, times: 1 },
  { file: "supabase/functions/_shared/mandate-reach.ts", what: "the serving fences the apply agent counts under", shape: /\.gte\("effective_posted", new Date\(now - (\d+) \* 86_400_000\)/g, times: 1 },
  { file: "supabase/functions/scan-heartbeat/index.ts", what: "the heartbeat's freshness-cap monitor", shape: /const cutoff = new Date\(Date\.now\(\) - (\d+) \* 86_400_000\)\.toISOString\(\);\s*const \{ count: staleCount/g, times: 1 },
  { file: "src/lib/home/posting-href.ts", what: "the homepage's copy of the window", shape: /export const HOME_BOARD_FRESH_WINDOW_DAYS = (\d+);/g, times: 1 },
  { file: "supabase/functions/_shared/serving-window.ts", what: "the edge functions' shared window", shape: /^export const SERVING_WINDOW_DAYS = (\d+);/gm, times: 1 },
];

function numbersAt(src: string, shape: RegExp): number[] {
  return [...src.matchAll(shape)].map((m) => Number(m[1]));
}

describe("the serving window: code", () => {
  it("the posting page's window is a positive whole number of days", () => {
    expect(Number.isInteger(WINDOW) && WINDOW > 0).toBe(true);
  });
  for (const s of CODE_SITES) {
    it(`${s.file}: ${s.what} carries the window`, () => {
      const got = numbersAt(codeOf(read(s.file)), s.shape);
      expect(got.length, `${s.file}: expected ${s.times} match(es) of ${s.shape}; the site moved or was renamed`).toBe(s.times);
      for (const n of got) expect(n, `${s.file}: ${s.what} says ${n} days, the posting page ${WINDOW}`).toBe(WINDOW);
    });
  }
});

/** The last definition of every public function, in migration filename order. */
function latestFunctionBodies(): Map<string, { file: string; body: string }> {
  const dir = resolve(ROOT, "supabase/migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const out = new Map<string, { file: string; body: string }>();
  const head = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?"?([a-zA-Z0-9_]+)"?\s*\(/gi;
  const drop = /DROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?(?:public\.)?"?([a-zA-Z0-9_]+)"?/gi;
  for (const f of files) {
    // Comments blanked first, so a comment that names a DROP or a CREATE is no event.
    const sql = sqlCodeOf(readFileSync(resolve(dir, f), "utf8"));
    const events: Array<{ at: number; name: string; body: string | null }> = [];
    for (const m of sql.matchAll(drop)) events.push({ at: m.index ?? 0, name: m[1], body: null });
    for (const m of sql.matchAll(head)) {
      const rest = sql.slice((m.index ?? 0) + m[0].length);
      const as = /AS\s+(\$[a-zA-Z_]*\$)/i.exec(rest);
      let body: string;
      if (!as || as.index > 4000) body = rest.slice(0, 3000);
      else {
        const start = as.index + as[0].length;
        const end = rest.indexOf(as[1], start);
        body = rest.slice(start, end > 0 ? end : start + 20000);
      }
      events.push({ at: m.index ?? 0, name: m[1], body });
    }
    events.sort((a, b) => a.at - b.at);
    for (const e of events) {
      if (e.body === null) out.delete(e.name);
      else out.set(e.name, { file: f, body: e.body });
    }
  }
  return out;
}

/** The serving rule in SQL: a posting dated inside the window (quotes doubled inside EXECUTE strings).
 *  An employer's-date fence written directly beside the serving fence (get_company_directory_facts)
 *  is the same window and is read too; posted_at alone is left out, because 7- and 90-day
 *  cohorts are written on it. */
const SQL_WINDOW = /(?:effective_posted|posted_at(?=\s*>=\s*now\(\)\s*-\s*interval\s*'{1,2}\d+ days'{1,2}\s+AND\s+(?:\w+\.)?effective_posted\s*>=))\s*>=\s*(?:now\(\)|v_now)\s*-\s*interval\s*'{1,2}(\d+) days'{1,2}/gi;

/** The serving rule read from the helper (W2): the same fence, with the days from public.serving_window_days(). */
const SQL_HELPER_WINDOW = /(?:effective_posted|posted_at)\s*>=\s*(?:now\(\)|v_now)\s*-\s*public\.serving_window_days\(\)\s*\*\s*interval\s*'{1,2}1 day'{1,2}/gi;

/**
 * Readers whose live body a DO block rewrote from the catalogue after their last CREATE, so
 * no CREATE in the folder holds what the database runs: W2 moved each the same way, and the
 * census reads the rewriting file instead (it must sort after the last CREATE, name the
 * reader and replace the typed fence with the helper's).
 */
const CATALOGUE_REWRITTEN: Record<string, { sig: string; by: string }> = {
  get_company_intel: { sig: "public.get_company_intel(text)", by: "20261231212700_get_company_intel_reads_the_serving_window.sql" },
  get_similar_companies: { sig: "public.get_similar_companies(text, integer)", by: "20261231212800_get_similar_companies_reads_the_serving_window.sql" },
  refresh_layoff_partition: { sig: "public.refresh_layoff_partition()", by: "20261231214200_refresh_layoff_partition_reads_the_serving_window.sql" },
};

/**
 * Readers W2 left typed ON PURPOSE, with why. feat/1230-cost-r2 (PR #212) and feat/1230-cost-r3
 * rewrite both fill curves; a W2 re-issue from the older body would be refused by its own drift
 * pre-check once either merged, so W3 moves them from the body live then. Each must STILL type the
 * window here, so moving one is a visible diff to this list.
 */
const DEFERRED_TO_W3: Record<string, string> = {
  get_category_fill_curve: "rewritten by feat/1230-cost-r2 and -r3; W3 moves it after they merge",
  get_company_fill_curve: "rewritten by feat/1230-cost-r2 and -r3; W3 moves it after they merge",
};

describe("the serving window: the database's latest function definitions", () => {
  const fns = latestFunctionBodies();
  const typed = (b: string) => numbersAt(sqlCodeOf(b), SQL_WINDOW).length > 0;
  const helper = (b: string) => (sqlCodeOf(b).match(SQL_HELPER_WINDOW) ?? []).length > 0;
  const carrying = [...fns].filter(([, v]) => typed(v.body) || helper(v.body));

  it("the census still finds the functions that state the serving rule", () => {
    // 35 on 2026-12-31. Fewer means the walk broke or a function left the rule: either way, look.
    expect(carrying.length).toBeGreaterThanOrEqual(35);
  });

  it("the database's window is one function, and it answers the posting page's window", () => {
    const h = fns.get("serving_window_days");
    expect(h, "serving_window_days has no definition").toBeDefined();
    expect(numbersAt(sqlCodeOf(h!.body), /^\s*SELECT\s+(\d+)\s*$/g)).toEqual([WINDOW]);
  });

  it("every serving reader reads the window from that function, not a typed number of days", () => {
    const stillTyped = carrying
      .filter(([name, v]) => typed(v.body) && !CATALOGUE_REWRITTEN[name] && !DEFERRED_TO_W3[name])
      .map(([name, v]) => `${name} (${v.file})`);
    expect(stillTyped, "readers whose latest definition still types the serving window in days").toEqual([]);
  });

  it("the readers left for W3 are still the ones that type it (moving one shortens that list)", () => {
    for (const name of Object.keys(DEFERRED_TO_W3)) {
      const v = fns.get(name);
      expect(v, `${name} has no definition`).toBeDefined();
      expect(typed(v!.body), `${name} no longer types the window: take it off DEFERRED_TO_W3`).toBe(true);
      expect(helper(v!.body), `${name} reads the helper already: take it off DEFERRED_TO_W3`).toBe(false);
    }
  });

  for (const [name, c] of Object.entries(CATALOGUE_REWRITTEN)) {
    it(`${name}: its catalogue rewrite moves the typed fence onto the helper`, () => {
      const last = fns.get(name);
      expect(last, `${name} has no definition`).toBeDefined();
      expect(c.by > last!.file, `${c.by} must sort after ${name}'s last CREATE (${last!.file})`).toBe(true);
      const sql = sqlCodeOf(readFileSync(resolve(ROOT, "supabase/migrations", c.by), "utf8"));
      expect(sql).toContain(`'${c.sig}'`);
      expect(sql).toMatch(/v_old text := \$s\$effective_posted >= now\(\) - interval '\d+ days'\$s\$;/);
      expect(sql).toMatch(/v_new text := \$s\$effective_posted >= now\(\) - public\.serving_window_days\(\) \* interval '1 day'\$s\$;/);
      expect(sql).toMatch(/EXECUTE replace\(v_def, v_old, v_new\);/);
      // The fence it replaces is the one the reader's last CREATE typed (the live body carries the same).
      const was = [...new Set(numbersAt(sqlCodeOf(last!.body), SQL_WINDOW))];
      expect(numbersAt(sql, /v_old text := \$s\$effective_posted >= now\(\) - interval '(\d+) days'\$s\$;/g)).toEqual(was);
    });
  }

  it("every function that states the serving rule uses the window", () => {
    const off = carrying
      .filter(([name]) => !CATALOGUE_REWRITTEN[name])
      .map(([name, v]) => ({ name, file: v.file, days: numbersAt(sqlCodeOf(v.body), SQL_WINDOW).filter((n) => n !== WINDOW) }))
      .filter((x) => x.days.length > 0)
      .map((x) => `${x.name} (${x.file}): ${[...new Set(x.days)].join(", ")} days`);
    expect(off, `functions whose latest definition serves a different window from ${WINDOW} days`).toEqual([]);
  });

  it("the Ghost Job Index states the window it counted over", () => {
    const g = fns.get("refresh_ghost_stats");
    expect(g, "refresh_ghost_stats has no definition").toBeDefined();
    const code = sqlCodeOf(g!.body);
    // It states the window it counted over by reading the helper, never a typed figure.
    expect(numbersAt(code, /'open_window_days',\s*(\d+)/g)).toEqual([]);
    expect(code.match(/'open_window_days',\s*public\.serving_window_days\(\)/g)?.length).toBe(1);
  });
});

/** Copy that states the serving window as a number, in every locale. */
const COPY_KEYS: Array<{ file: string; keys: string[] }> = [
  {
    file: "src/i18n/locales",
    keys: [
      "jobsPage.seoDescription", "jobsPage.openRolesTip", "jobsPage.collision.basis", "jobsPage.subtitleShort",
      "jobsPage.guaranteeFreshTip", "jobsPage.badgeFresh", "jobsPage.guaranteeFresh", "boardHero.trustFresh",
      "boardSource.tailNoOld",
    ],
  },
  { file: "src/i18n/shards/mcp-docs", keys: ["mcpDocs.overview.does1"] },
];
const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];

function flat(o: unknown, p = "", out = new Map<string, string>()): Map<string, string> {
  if (typeof o === "string") out.set(p, o);
  else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) flat(v, p ? `${p}.${k}` : k, out);
  return out;
}

describe("the serving window: copy", () => {
  const num = new RegExp(`(?<!\\d)${WINDOW}(?!\\d)`);
  for (const { file, keys } of COPY_KEYS) {
    for (const loc of LOCALES) {
      it(`${file}/${loc}.json states the window`, () => {
        const strings = flat(JSON.parse(read(`${file}/${loc}.json`)));
        const wrong = keys.filter((k) => !num.test(strings.get(k) ?? ""));
        expect(wrong, `${loc}: keys that no longer state ${WINDOW} days`).toEqual([]);
      });
    }
  }
  it("llms.txt states the window", () => {
    expect(read("public/llms.txt")).toMatch(new RegExp(`no dated posting older than ${WINDOW} days`));
  });
});
