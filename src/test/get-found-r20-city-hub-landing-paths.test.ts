// @vitest-environment node
/**
 * THE CITY x HUB PAGES ARE HUB LANDING PATHS (get-found round 20).
 *
 * Round 20 routes /jobs/<hub>/:city for the four live hubs. Round 43's
 * analytics helpers did not know the shape, so a visit landing on one read
 * family "other" and path "(unrouted page)". Migration 20261231090000
 * re-issues analytics_landing_family and analytics_landing_path: the pages
 * are family "hub", and the city is kept only when the pair is a page of the
 * site (CITY_HUB_PAGE_SLUGS), else :other. Held here: the catalogue it lists
 * is the site's own, word for word; every pair, a typed address and a pair
 * with no page; the hub arms never leave their family; and the file's shape
 * (the lovable line, replace-only, grants by name, its one ledger entry).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { freshDb, one, plain, sqlOf } from "./analytics-v2-data/db";
import { CITY_HUB_HUBS, CITY_HUB_PAGE_SLUGS } from "@/data/city-hub-pages";
import { DEMAND_HUBS } from "@/data/demand-hubs";

const R41 = "20261231040000_where_visitors_come_from_and_what_they_do.sql";
const R42 = "20261231050000_each_landing_family_lists_its_top_landing_paths.sql";
const R43 = "20261231060000_the_weekly_report_compares_each_week_with_the_one_before.sql";
const R20 = "20261231090000_the_city_hub_pages_are_hub_landing_paths.sql";

let db: PGlite;
const path = (p: string | null) => one<string | null>(db, "SELECT public.analytics_landing_path($1) AS x", [p]);
const fam = (p: string | null) => one<string>(db, "SELECT public.analytics_landing_family($1) AS x", [p]);

beforeAll(async () => {
  db = await freshDb();
  for (const f of [R41, R42, R43, R20, R20]) await db.exec(sqlOf(f));
}, 120_000);
afterAll(async () => { await db?.close(); });

describe("the catalogue", () => {
  it("is the site's own city x hub pairs, word for word", () => {
    const m = /-- CITY_HUB_PAGE_SLUGS[^\n]*\n([\s\S]*?)\]::text\[\]/.exec(sqlOf(R20));
    expect([...(m?.[1] ?? "").matchAll(/'([^']+)'/g)].map((x) => x[1])).toEqual([...CITY_HUB_PAGE_SLUGS]);
    expect(CITY_HUB_PAGE_SLUGS.length).toBeGreaterThan(0);
  });

  it("keeps round 43's fields, metros and towns as they were", () => {
    const arr = (sql: string, label: string) => {
      const m = new RegExp(`-- ${label}[^\\n]*\\n([\\s\\S]*?)\\]::text\\[\\]`).exec(sql);
      return [...(m?.[1] ?? "").matchAll(/'([^']+)'/g)].map((x) => x[1]);
    };
    for (const label of ["BOARD_CATEGORY_SLUGS", "CITY_PAGE_SLUGS", "TOWN_PAGE_SLUGS"]) {
      expect([label, arr(sqlOf(R20), label)]).toEqual([label, arr(sqlOf(R43), label)]);
      expect(arr(sqlOf(R20), label).length).toBeGreaterThan(0);
    }
  });
});

describe("the hub arms", () => {
  it("keeps every pair the site has, as family hub", async () => {
    for (const s of CITY_HUB_PAGE_SLUGS) {
      expect([s, await path(`/jobs/${s}`), await fam(`/jobs/${s}`)]).toEqual([s, `/jobs/${s}`, "hub"]);
      expect(await path(`/jobs/${s.toUpperCase()}/?utm_source=x#top`)).toBe(`/jobs/${s}`);
    }
  });

  it("makes a pair with no page, or anything typed, :other, and never leaves the family", async () => {
    const cases: Array<[string, string]> = [
      ["/jobs/part-time/denver-co", "/jobs/part-time/:other"],
      ["/jobs/second-chance/san-francisco-ca", "/jobs/second-chance/:other"],
      ["/jobs/remote/jane@example.com", "/jobs/remote/:other"],
      ["/jobs/entry-level/jane-doe", "/jobs/entry-level/:other"],
      ["/jobs/remote/a%40b.com", "/jobs/remote/:other"],
      ["/jobs/remote", "/jobs/remote"],
      ["/jobs/no-degree", "/jobs/no-degree"],
      ["/jobs/no-degree/chicago-il", "(unrouted page)"],
      ["/jobs/remote/chicago-il/extra", "(unrouted page)"],
    ];
    for (const [p, want] of cases) expect([p, await path(p)]).toEqual([p, want]);
    for (const [p] of cases) {
      const out = (await path(p))!;
      if (out === "(unrouted page)") expect([p, await fam(p)]).toEqual([p, "other"]);
      else expect([p, await fam(out)]).toEqual([p, await fam(p)]);
    }
    // Only the hubs that have pairs get the arm, and each is a live hub.
    for (const h of CITY_HUB_HUBS) expect(await fam(`/jobs/${h.slug}/x`)).toBe("hub");
    for (const h of DEMAND_HUBS.filter((d) => !CITY_HUB_HUBS.includes(d))) expect(await fam(`/jobs/${h.slug}/x`)).toBe("other");
  });

  it("leaves round 43's other arms as they were", async () => {
    const r43 = await freshDb();
    try {
      for (const f of [R41, R42, R43]) await r43.exec(sqlOf(f));
      for (const p of ["/", "/jobs", "/jobs/remote", "/jobs/in/seattle-wa/bellevue-wa", "/jobs/in/jane", "/jobs/field/healthcare/chicago-il", "/jobs/field/x",
        "/jobs/posting/greenhouse/acme/1", "/companies/acme", "/r/ABC", "/guides/a@b.c", "/research/x", "/job-alerts", "/pricing", "/nope", "/someone@example.com"]) {
        const before = await one<string | null>(r43, "SELECT public.analytics_landing_path($1) AS x", [p]);
        const beforeFam = await one<string>(r43, "SELECT public.analytics_landing_family($1) AS x", [p]);
        expect([p, await path(p), await fam(p)]).toEqual([p, before, beforeFam]);
      }
    } finally {
      await r43.close();
    }
  });
});

describe("the file", () => {
  it("only the service role can call either helper, each with one argument list, both IMMUTABLE", async () => {
    const r = plain((await db.query<{ f: string; anon: boolean; auth: boolean; svc: boolean; v: string }>(`
      SELECT p.oid::regprocedure::text AS f, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
             has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth, has_function_privilege('service_role', p.oid, 'EXECUTE') AS svc, p.provolatile AS v
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname IN ('analytics_landing_family', 'analytics_landing_path') ORDER BY 1`)).rows);
    expect(r).toEqual([
      { f: "analytics_landing_family(text)", anon: false, auth: false, svc: true, v: "i" },
      { f: "analytics_landing_path(text)", anon: false, auth: false, svc: true, v: "i" },
    ]);
  });

  it("starts with the lovable reviewed line, replaces only, revokes by name, and splices one migrationOrder entry after round 43", () => {
    const sql = sqlOf(R20);
    expect(sql.split("\n")[0]).toMatch(/^-- lovable-cron-fallback-reviewed: \S/);
    expect(sql).not.toMatch(/cron\.schedule/);
    expect(sql).not.toMatch(/^\s*(DROP|ALTER|CREATE TABLE|CREATE INDEX|INSERT|UPDATE|DELETE)\b/im);
    expect(sql.match(/^CREATE (?!OR REPLACE)/gm)).toBeNull();
    for (const f of ["analytics_landing_family", "analytics_landing_path"]) {
      expect(sql).toMatch(new RegExp(`^REVOKE ALL ON FUNCTION public\\.${f}\\(text\\) FROM PUBLIC, anon, authenticated;$`, "m"));
      expect(sql).toMatch(new RegExp(`^GRANT EXECUTE ON FUNCTION public\\.${f}\\(text\\) TO service_role;$`, "m"));
    }
    expect(sql).toMatch(/^DO \$check\$/m);
    const ledgerText = readFileSync(resolve(__dirname, "../../docs/deploy-ledger.json"), "utf8");
    const ledger = JSON.parse(ledgerText);
    expect(ledger.migrationOrder["20261231090000"].afterMigrations).toEqual(["20261231060000"]);
    expect(ledgerText.match(/"20261231090000": \{/g)).toHaveLength(1);
  });
});
