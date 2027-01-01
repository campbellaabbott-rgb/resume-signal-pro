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
 * Inventory and design: ~/.config/resumebooster/window-90-1231/w1.md.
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

describe("the serving window: the database's latest function definitions", () => {
  const fns = latestFunctionBodies();
  const carrying = [...fns].filter(([, v]) => numbersAt(sqlCodeOf(v.body), SQL_WINDOW).length > 0);

  it("the census still finds the functions that state the serving rule", () => {
    // 35 on 2026-12-31. Fewer means the walk broke or a function left the rule: either way, look.
    expect(carrying.length).toBeGreaterThanOrEqual(35);
  });

  it("every function that states the serving rule uses the window", () => {
    const off = carrying
      .map(([name, v]) => ({ name, file: v.file, days: numbersAt(sqlCodeOf(v.body), SQL_WINDOW).filter((n) => n !== WINDOW) }))
      .filter((x) => x.days.length > 0)
      .map((x) => `${x.name} (${x.file}): ${[...new Set(x.days)].join(", ")} days`);
    expect(off, `functions whose latest definition serves a different window from ${WINDOW} days`).toEqual([]);
  });

  it("the Ghost Job Index states the window it counted over", () => {
    const g = fns.get("refresh_ghost_stats");
    expect(g, "refresh_ghost_stats has no definition").toBeDefined();
    const n = numbersAt(sqlCodeOf(g!.body), /'open_window_days',\s*(\d+)/g);
    expect(n).toEqual([WINDOW]);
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
