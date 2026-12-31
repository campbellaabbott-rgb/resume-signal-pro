/**
 * "<FIELD> JOBS IN <CITY>" PAGES FROM REAL COUNTS ONLY (get-found round 5,
 * 2026-12-30). What is held here:
 *   - the pairs: demand fields x metros, one address each, every field a
 *     board field, every address one the page component resolves;
 *   - the read: a refusal, a capped or withheld count, or no rows is no read;
 *     rows are deduped and capped; the towns are the board's own;
 *   - the bar: an indexed page has at least FIELD_CITY_MIN_OPENINGS openings
 *     and FIELD_CITY_MIN_ROWS rows from a read under FIELD_CITY_MAX_AGE_DAYS;
 *     each way of missing it fails on its own;
 *   - the rotation and the ledger cache;
 *   - the head: inside the guard's budgets, every figure printed by the body
 *     the bake writes from the same keys, no two pairs sharing a title or a
 *     description, through scripts/seo-head-guard.mjs itself;
 *   - the words: every cityLander key in all nine locales with the same
 *     placeholders, translated;
 *   - the switch: no page is written until src/App.tsx routes the page
 *     component at the address, and the bake says so; below the bar a page is
 *     noindex and the field page lists only the indexed ones.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  FIELD_CITY_FIELDS, FIELD_CITY_MAX_AGE_DAYS, FIELD_CITY_METROS, FIELD_CITY_MIN_OPENINGS, FIELD_CITY_MIN_ROWS, FIELD_CITY_PAIRS, FIELD_CITY_READS, FIELD_CITY_ROUTE,
  FIELD_CITY_ROWS_ASKED, fieldCityBoardBody, fieldCityPairOf, fieldCityPlace, fieldCityReadFrom, fieldCityReadOrder, fieldCityRouteArmed, fieldCitySearchHref,
  fieldCitySiblings, fieldCityState, fieldCityTowns, nextFieldCityCache, fieldCityBakedScript, parseFieldCityBaked, FIELD_CITY_DATA_ID, type FieldCityRead,
} from "@/data/field-city-landers";
import { BOARD_CATEGORY_SLUGS } from "@/lib/job-board-categories";
import { BOARD_CATEGORY_LABELS } from "@/lib/board-category-labels";
import { fieldCityBoardHead, SERP_TITLE_MAX, type HeadT } from "@/lib/seo/board-heads";
import { headProblems, sharedHeads, STRICT_TITLE_PATHS } from "../../scripts/seo-head-guard.mjs";
import { routeChunkPrefix } from "../../scripts/prerender-preload.mjs";

const ROOT = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");
const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"] as const;
const localeOf = (l: string) => JSON.parse(read(`src/i18n/locales/${l}.json`)) as { jobsPage: Record<string, unknown> };
const EN = localeOf("en").jobsPage as Record<string, string>;
/** The bake's enT: the en.json value, else the default, {{var}} filled verbatim. */
const enT: HeadT = (key, def, vars = {}) => {
  const k = key.replace(/^jobsPage\./, "");
  const tpl = typeof EN[k] === "string" ? EN[k] : def;
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, name) => (vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : all));
};
const TODAY = "2026-12-30";
const row = (i: number, over: Record<string, unknown> = {}) => ({
  id: `greenhouse:acmehealth:${1000 + i}`, title: `Registered Nurse ${i}`, company: "Acme Health", token: "acmehealth",
  location: "Chicago, IL, United States", postedAt: "2026-12-29T10:00:00Z", ...over,
});
const body = (n: number, total: number, extra: Record<string, unknown> = {}) => ({ jobs: Array.from({ length: n }, (_, i) => row(i)), total, ...extra });

describe("the pairs", () => {
  it("are the demand fields across the metros, one address each", () => {
    expect(FIELD_CITY_PAIRS.length).toBe(FIELD_CITY_FIELDS.length * FIELD_CITY_METROS.length);
    expect(new Set(FIELD_CITY_PAIRS.map((p) => p.path)).size).toBe(FIELD_CITY_PAIRS.length);
    for (const f of FIELD_CITY_FIELDS) expect(BOARD_CATEGORY_SLUGS as readonly string[]).toContain(f);
    for (const m of FIELD_CITY_METROS) {
      expect(m.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}$/);
      expect(m.location).toBe(`${m.city}, ${m.state}`);
    }
    // No place the board's substring match would read as two places.
    for (const m of FIELD_CITY_METROS) expect(["Washington", "Portland", "Columbus", "Springfield"]).not.toContain(m.city);
  });

  it("resolve from their own address and nothing else", () => {
    for (const p of FIELD_CITY_PAIRS) {
      expect(p.path).toBe(`/jobs/field/${p.field}/${p.metro.slug}`);
      expect(fieldCityPairOf(p.field, p.metro.slug)).toBe(p);
      expect(STRICT_TITLE_PATHS.test(p.path), p.path).toBe(true);
      expect(routeChunkPrefix(p.path)).toBe("FieldCityJobs");
    }
    expect(fieldCityPairOf("healthcare", "chicago-il")?.metro.location).toBe("Chicago, IL");
    expect(fieldCityPairOf("legal", "chicago-il")).toBeNull();
    expect(fieldCityPairOf("healthcare", "gotham-ny")).toBeNull();
    expect(fieldCityPairOf(undefined, undefined)).toBeNull();
    // The field page itself keeps its own chunk and budget.
    expect(routeChunkPrefix("/jobs/field/healthcare")).toBe("Jobs");
  });

  it("send one request and link one search, both naming the field, the place and the country", () => {
    const p = fieldCityPairOf("finance", "new-york-ny")!;
    expect(fieldCityBoardBody(p)).toEqual({ action: "list", category: "finance", location: "New York, NY", country: "US", sort: "newest", limit: FIELD_CITY_ROWS_ASKED, includeFacets: false });
    const href = fieldCitySearchHref(p);
    const q = new URLSearchParams(href.split("?")[1]);
    expect(href.startsWith("/jobs?")).toBe(true);
    expect([q.get("category"), q.get("location"), q.get("country")]).toEqual(["finance", "New York, NY", "US"]);
  });

  it("link their siblings: every other field in the place, the field in every other place", () => {
    const p = fieldCityPairOf("design", "austin-tx")!;
    const s = fieldCitySiblings(p);
    expect(s.sameCity.length).toBe(FIELD_CITY_FIELDS.length - 1);
    expect(s.sameField.length).toBe(FIELD_CITY_METROS.length - 1);
    expect([...s.sameCity, ...s.sameField].some((x) => x.path === p.path)).toBe(false);
  });
});

describe("a board answer is a read only when it is a count", () => {
  it("refuses a refusal, an error, a missing list and every count that is not exact", () => {
    expect(fieldCityReadFrom(429, body(20, 100), "Chicago")).toBeNull();
    expect(fieldCityReadFrom(200, null, "Chicago")).toBeNull();
    expect(fieldCityReadFrom(200, { total: 100 }, "Chicago")).toBeNull();
    expect(fieldCityReadFrom(200, { jobs: [] }, "Chicago")).toBeNull();
    expect(fieldCityReadFrom(200, body(20, 10000, { countCapped: true }), "Chicago")).toBeNull();
    expect(fieldCityReadFrom(200, body(20, 400, { countUnavailable: true }), "Chicago")).toBeNull();
    expect(fieldCityReadFrom(200, body(20, 400, { totalAtLeast: 400 }), "Chicago")).toBeNull();
    expect(fieldCityReadFrom(200, body(20, 120), "Chicago")?.total).toBe(120);
  });

  it("keeps each row once, with a title, at most the rows asked, with the employer's own day", () => {
    const b = { total: 300, jobs: [row(1), row(1), row(2, { title: "  " }), row(3, { postedAt: null }), ...Array.from({ length: 40 }, (_, i) => row(10 + i))] };
    const r = fieldCityReadFrom(200, b, "Chicago")!;
    expect(r.rows.length).toBe(FIELD_CITY_ROWS_ASKED);
    expect(new Set(r.rows.map((x) => x.id)).size).toBe(r.rows.length);
    expect(r.rows.some((x) => x.title === "")).toBe(false);
    expect(r.rows[0].postedOn).toBe("2026-12-29");
    expect(r.rows.find((x) => x.id.endsWith(":1003"))?.postedOn).toBeNull();
  });

  it("names the nearby towns the board searched, never the city's own spellings", () => {
    const chicago = ["Chicago", "Naperville", "Schaumburg", "Skokie"];
    expect(fieldCityTowns(chicago, "Chicago")).toEqual(["Naperville", "Schaumburg", "Skokie"]);
    expect(fieldCityTowns(["New York, NY", "NY - New York", "New York,NY"], "New York")).toEqual([]);
    expect(fieldCityTowns(undefined, "Chicago")).toEqual([]);
    expect(fieldCityReadFrom(200, body(20, 100, { locationSearched: chicago }), "Chicago")!.towns).toEqual(["Naperville", "Schaumburg", "Skokie"]);
  });
});

describe("the bar", () => {
  const r = (total: number, rows: number): FieldCityRead => fieldCityReadFrom(200, body(rows, total), "Chicago")!;
  it("indexes a page only at the count and the rows, from a young read", () => {
    expect(fieldCityState(r(FIELD_CITY_MIN_OPENINGS, FIELD_CITY_MIN_ROWS), TODAY, TODAY)).toBe("indexed");
    expect(fieldCityState(r(FIELD_CITY_MIN_OPENINGS - 1, 25), TODAY, TODAY)).toBe("thin");
    expect(fieldCityState(r(5000, FIELD_CITY_MIN_ROWS - 1), TODAY, TODAY)).toBe("thin");
    expect(fieldCityState(r(5000, 25), "2026-12-30", "2027-01-06")).toBe("indexed");
    expect(fieldCityState(r(5000, 25), "2026-12-30", "2027-01-07")).toBe("stale");
    expect(fieldCityState(r(5000, 25), "2027-01-02", TODAY), "a read from the future is no read").toBe("stale");
    expect(fieldCityState(null, null, TODAY)).toBe("uncounted");
    expect(FIELD_CITY_MAX_AGE_DAYS).toBe(7);
  });
});

describe("the rotation and the cache", () => {
  it("reads the never-read pairs first, then the oldest, at most the bake's share", () => {
    expect(fieldCityReadOrder({}).map((p) => p.path)).toEqual(FIELD_CITY_PAIRS.slice(0, FIELD_CITY_READS).map((p) => p.path));
    const cache = Object.fromEntries(FIELD_CITY_PAIRS.map((p, i) => [p.path, { at: i < 10 ? "2026-12-20" : "2026-12-29", total: 1, rows: [], towns: [] }]));
    delete cache[FIELD_CITY_PAIRS[40].path];
    const order = fieldCityReadOrder(cache);
    expect(order.length).toBe(FIELD_CITY_READS);
    expect(order[0].path).toBe(FIELD_CITY_PAIRS[40].path);
    expect(order.slice(1, 11).map((p) => p.path)).toEqual(FIELD_CITY_PAIRS.slice(0, 10).map((p) => p.path));
    expect(Math.ceil(FIELD_CITY_PAIRS.length / FIELD_CITY_READS), "every pair re-read within three bakes").toBeLessThanOrEqual(3);
  });

  it("carries this bake's reads over the young prior entries, and drops the old and the unknown", () => {
    const [a, b, c] = FIELD_CITY_PAIRS;
    const prior = {
      [a.path]: { at: "2026-12-20", total: 9, rows: [], towns: [] },
      [b.path]: { at: "2026-12-28", total: 70, rows: [], towns: [] },
      "/jobs/field/healthcare/gotham-ny": { at: TODAY, total: 70, rows: [], towns: [] },
    };
    const fresh = fieldCityReadFrom(200, body(20, 120), "New York")!;
    const next = nextFieldCityCache(prior, new Map([[c.path, fresh]]), TODAY);
    expect(Object.keys(next).sort()).toEqual([b.path, c.path].sort());
    expect(next[c.path]).toEqual({ at: TODAY, ...fresh });
    expect(next[b.path].total).toBe(70);
  });

  it("stamps an ask that got no count, so the pair waits behind the rest instead of leading every bake", () => {
    const [a, b] = FIELD_CITY_PAIRS;
    const prior = { [b.path]: { at: "2026-12-28", total: 70, rows: [], towns: [] } };
    const next = nextFieldCityCache(prior, new Map(), TODAY, new Set([a.path, b.path]));
    expect(next[a.path]).toEqual({ triedAt: TODAY });
    expect(next[b.path]).toMatchObject({ at: "2026-12-28", total: 70, triedAt: TODAY });
    expect(fieldCityState(next[a.path] as FieldCityRead, next[a.path].at, TODAY)).toBe("uncounted");
    const order = fieldCityReadOrder(next).map((p) => p.path);
    expect(order).not.toContain(a.path);
    expect(order).not.toContain(b.path);
    // An old stamp is dropped, so the pair is asked again.
    expect(nextFieldCityCache({ [a.path]: { triedAt: "2026-12-01" } }, new Map(), TODAY)[a.path]).toBeUndefined();
  });
});

describe("the head of every pair", () => {
  const plus = (n: number) => `${(Math.floor((n * 0.93) / (n >= 1000 ? 100 : 10)) * (n >= 1000 ? 100 : 10)).toLocaleString("en-US")}+`;
  /** The indexed page as the bake writes it, from the same keys, reduced to what the guard reads. */
  const page = (field: string, slug: string, total: number) => {
    const p = fieldCityPairOf(field, slug)!;
    const label = BOARD_CATEGORY_LABELS[field as keyof typeof BOARD_CATEGORY_LABELS];
    const place = fieldCityPlace(p.metro);
    const exact = total.toLocaleString("en-US");
    const head = fieldCityBoardHead({ label, place, t: enT, n: plus(total), exact, countsDay: enT("jobsPage.cityLanderCounted", "", { day: TODAY }), roles: field === "healthcare" ? ["registered nurse"] : [] });
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const html = `<html><head><title>${esc(head.title)}</title><meta name="description" content="${esc(head.description)}"></head><body><div id="root">
      <h1>${esc(enT("jobsPage.cityLanderH1", "", { category: label, place }))}</h1>
      <p>${esc(enT("jobsPage.cityLanderCountLine", "", { category: label, place, exact, day: TODAY }))}</p>
      <ul><li><a href="/x" rel="nofollow">Registered Nurse - ICU</a></li></ul></div></body></html>`;
    return { path: p.path, head, html };
  };

  it("holds the guard's budgets and figures for every pair, at a small count and a large one", () => {
    const bad: string[] = [];
    for (const p of FIELD_CITY_PAIRS) {
      for (const total of [FIELD_CITY_MIN_OPENINGS, 1210, 23456]) {
        const { path, head, html } = page(p.field, p.metro.slug, total);
        expect(head.title.length, head.title).toBeLessThanOrEqual(SERP_TITLE_MAX);
        bad.push(...headProblems(path, html).map((x: string) => `${path} @${total}: ${x}`));
      }
    }
    expect(bad).toEqual([]);
  });

  it("names the searched role when it fits, the count when it does not, and never a role it was not handed", () => {
    expect(fieldCityBoardHead({ label: "Design", place: "Austin, TX", t: enT, n: "100+", exact: "120", countsDay: "counted 2026-12-30", roles: ["ux designer"] }).title).toBe("Design Jobs in Austin, TX: UX Designer & More");
    expect(fieldCityBoardHead({ label: "Healthcare & Clinical", place: "Chicago, IL", t: enT, n: "1,100+", exact: "1,210", countsDay: "counted 2026-12-30", roles: ["registered nurse"] }).title).toBe("1,100+ Healthcare & Clinical Jobs in Chicago, IL");
    const bare = fieldCityBoardHead({ label: "Finance & Accounting", place: "Boston, MA", t: enT });
    expect(bare.title).toBe("Finance & Accounting Jobs in Boston, MA");
    expect(bare.description).not.toMatch(/\d{2,}/);
  });

  it("gives no two pairs one title or one description", () => {
    const pages = FIELD_CITY_PAIRS.map((p) => page(p.field, p.metro.slug, 1210)).map((x) => [x.path, x.html] as [string, string]);
    expect(sharedHeads(pages, "title")).toEqual([]);
    expect(sharedHeads(pages, "description")).toEqual([]);
  });
});

describe("the baked read the React page prints", () => {
  const read = fieldCityReadFrom(200, { total: 77, jobs: [row(1, { title: "Nurse </script><script>alert(1)</script>" })], locationSearched: ["Chicago", "Skokie"] }, "Chicago")!;
  it("round-trips through the head script, and no row text can close it", () => {
    const html = fieldCityBakedScript({ path: "/jobs/field/healthcare/chicago-il", state: "thin", at: TODAY, read });
    expect(html.startsWith(`<script type="application/json" id="${FIELD_CITY_DATA_ID}">`)).toBe(true);
    expect(html.match(/<\/script>/g)?.length).toBe(1);
    const text = html.replace(/^<script[^>]*>/, "").replace(/<\/script>$/, "");
    expect(parseFieldCityBaked(text, "/jobs/field/healthcare/chicago-il")).toEqual({ path: "/jobs/field/healthcare/chicago-il", state: "thin", at: TODAY, read });
  });
  it("is not this page's when it names another address, a state it cannot be, or a printable state with no read", () => {
    const text = (o: unknown) => JSON.stringify(o);
    expect(parseFieldCityBaked(text({ path: "/jobs/field/design/austin-tx", state: "thin", at: TODAY, read }), "/jobs/field/healthcare/chicago-il")).toBeNull();
    expect(parseFieldCityBaked(text({ path: "/x", state: "great", at: TODAY, read }), "/x")).toBeNull();
    expect(parseFieldCityBaked(text({ path: "/x", state: "indexed", at: null, read: null }), "/x")).toBeNull();
    expect(parseFieldCityBaked("{not json", "/x")).toBeNull();
    expect(parseFieldCityBaked(text({ path: "/x", state: "stale", at: null, read: null }), "/x")).toEqual({ path: "/x", state: "stale", at: null, read: null });
  });
});

describe("the words, in nine locales", () => {
  const keys = Object.keys(EN).filter((k) => k.startsWith("cityLander"));
  const holes = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();
  it("has every key the page and the bake read", () => {
    const used = new Set([...read("src/pages/FieldCityJobs.tsx"), ...read("scripts/prerender-seo.mjs"), ...read("src/lib/seo/board-heads.ts")].join("").match(/jobsPage\.cityLander\w+/g) ?? []);
    for (const k of used) expect(keys, k).toContain(k.replace("jobsPage.", ""));
    expect(keys.length).toBeGreaterThanOrEqual(20);
  });

  it("states each in every locale with the same placeholders, and translates it", () => {
    for (const l of LOCALES) {
      const jp = localeOf(l).jobsPage as Record<string, string>;
      for (const k of keys) {
        expect(typeof jp[k], `${l} ${k}`).toBe("string");
        expect(holes(jp[k]), `${l} ${k}`).toEqual(holes(EN[k]));
        if (!l.startsWith("en") && !["cityLanderCrumbBoard"].includes(k)) expect(jp[k], `${l} ${k} is still English`).not.toBe(EN[k]);
      }
    }
  });
});

describe("no page is written until the router can show it", () => {
  const bake = read("scripts/prerender-seo.mjs");
  it("arms only on the route with the page component as its element", () => {
    expect(fieldCityRouteArmed(`<Route path="${FIELD_CITY_ROUTE}" element={<FieldCityJobs />} />`)).toBe(true);
    expect(fieldCityRouteArmed(`<Route path="${FIELD_CITY_ROUTE}" element={<Jobs />} />`)).toBe(false);
    expect(fieldCityRouteArmed(`<Route path="/jobs/field/:category" element={<Jobs />} />\n<FieldCityJobs />`)).toBe(false);
    expect(fieldCityRouteArmed("")).toBe(false);
  });

  it("the bake reads src/App.tsx for it, and reads and writes nothing unarmed", () => {
    expect(bake).toMatch(/readFileSync\(join\(root, "src\/App\.tsx"\), "utf8"\)/);
    expect(bake).toMatch(/const armed = D\.fieldCityRouteArmed\(appSource\);/);
    expect(bake).toMatch(/const order = armed && supaUrl7 && supaKey7 \? D\.fieldCityReadOrder\(fieldCityCache\) : \[\];/);
    expect(bake).toMatch(/for \(const pair of armed \? D\.FIELD_CITY_PAIRS : \[\]\)/);
    expect(bake).toMatch(/if \(armed\) fieldCityCache = D\.nextFieldCityCache\(fieldCityCache, reads, TODAY, tried\);/);
  });

  it("marks a page below the bar noindex, lists only indexed pages on the field page, and carries the counts in the ledger", () => {
    expect(bake).toMatch(/\.\.\.\(state === "indexed" \? \{\} : \{ robots: "noindex, follow" \}\)/);
    expect(bake).toMatch(/if \(state === "indexed"\) fieldCityIndexed\.set\(/);
    expect(bake).toMatch(/\(fieldCityIndexed\.get\(slug\) \?\? \[\]\)\.map\(/);
    expect(bake).toMatch(/fieldCities: fieldCityCache,/);
    expect(bake).toMatch(/let fieldCityCache = ledgerIn && ledgerIn\.fieldCities/);
    // Every page hands React the read it printed; a 429 stops every later ask; the sitemap ratchet leaves these pages out.
    expect(bake).toMatch(/headData: D\.fieldCityBakedScript\(\{ path: pair\.path, state,/);
    // Round 18: a 429 earlier in the bake (boardRefusal) stops it too.
    expect(bake).toMatch(/if \(refused \|\| boardRefusal\.by \|\| !fieldCityBudget\.take\(\)\)/);
    expect(bake).toMatch(/const standing = \(u\) => !u\.includes\(`\$\{D\.POSTING_PATH_PREFIX\}\/`\) && !\/\\\/jobs\\\/field\\\/\[\^\/\]\+\\\/\[\^\/<\]\+\\\/\?\$\/\.test\(u\)/);
    // No job markup on these pages: the STOP switch's pages are the posting pages alone.
    // Since round 7 the reads run before the posting pages (a posting links its
    // pair when the pair is indexed), so the two halves are held apart.
    // (Round 18 moved the city block, whose reads also start "const order = armed", above this one.)
    const readsAt = bake.indexOf("const order = armed && supaUrl7");
    const reads = bake.slice(readsAt, bake.indexOf("return { armed, reads, order, unread, refused, refusedBefore, states };", readsAt));
    const writes = bake.slice(bake.indexOf("// ---- field x city pages: the writes ----"), bake.indexOf("[prerender-seo] field x city pages"));
    expect(reads.length).toBeGreaterThan(200);
    expect(writes.length).toBeGreaterThan(2000);
    expect(reads).not.toMatch(/JobPosting|postingJsonLd/);
    expect(writes).not.toMatch(/JobPosting|postingJsonLd/);
  });

  it("the page component is the one the route names, and React's rows link as the bake's do", () => {
    const tsx = read("src/pages/FieldCityJobs.tsx");
    expect(tsx).toMatch(/export default function FieldCityJobs\(/);
    expect(tsx).toMatch(/fieldCityBoardBody\(pair\)/);
    expect(tsx).toMatch(/const noIndex = loaded\.state === "read" && state === "thin";/);
    expect(tsx).toMatch(/rel="nofollow"/);
    expect(bake).toMatch(/<a href="\$\{D\.postingPagePath\(r\.id\)\}" rel="nofollow">/);
  });
});
