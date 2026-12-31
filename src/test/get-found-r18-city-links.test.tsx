/**
 * GET FOUND, ROUND 18: THE CITY PAGES ARE LINKED FROM EVERY PAGE, AND A BAKE
 * STOPS ASKING THE BOARD THE MOMENT IT SAYS NO.
 *
 *   - The footer's "Jobs by city" row: the indexed city pages only, the most
 *     openings first, at most FOOTER_CITY_MAX (src/lib/footer-cities.ts). The
 *     bake prints it in every page's footer and writes the same list into
 *     every page's head; src/components/Footer.tsx renders exactly that list,
 *     and nothing without one. (The seeded offline bake in
 *     get-found-r16-city-pages.test.ts holds the baked side: footer row = head
 *     row on every page, the field pages' city list, the link ceiling.)
 *   - A 429 from the board in any block stops every later block: the posting
 *     block (round 17's mocked bake saw ~680 posting reads after a 429), the
 *     demand hubs, the employer listings and the field x city pairs. Proven by
 *     the real bake with a stand-in network that counts every board call
 *     made after the 429 was answered: none.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Footer } from "@/components/Footer";
import { FOOTER_CITY_DATA_ID, FOOTER_CITY_MAX, footerCitiesScript, footerCityLinks, parseFooterCities } from "@/lib/footer-cities";
import { CITY_PAGES } from "@/data/city-pages";
import { fieldCityPlace } from "@/data/field-city-landers";

const ROOT = resolve(__dirname, "../..");
const LOCALES = ["en", "en-GB", "es", "de", "fr", "pt", "nl", "hi", "tl"];

afterEach(() => {
  cleanup();
  document.getElementById(FOOTER_CITY_DATA_ID)?.remove();
});

const city = (i: number, total = 1000) => ({ to: CITY_PAGES[i].path, label: fieldCityPlace(CITY_PAGES[i].metro), total });

describe("the footer's city row, as a list", () => {
  it("is the indexed cities given, the most openings first, each once, at most FOOTER_CITY_MAX", () => {
    expect(FOOTER_CITY_MAX).toBe(15);
    const many = CITY_PAGES.map((_, i) => city(i, 1000 + i));
    const row = footerCityLinks(many);
    expect(row).toHaveLength(FOOTER_CITY_MAX);
    expect(row[0]).toEqual({ to: CITY_PAGES[CITY_PAGES.length - 1].path, label: fieldCityPlace(CITY_PAGES[CITY_PAGES.length - 1].metro) });
    // A tie keeps the order given; a repeat is dropped; nothing but a city page path is kept.
    expect(footerCityLinks([city(1), city(0), city(1), { to: "/jobs/remote", label: "Remote", total: 9 }, { to: "/jobs/in/x", label: "<b>", total: 9 }])).toEqual([
      { to: CITY_PAGES[1].path, label: fieldCityPlace(CITY_PAGES[1].metro) },
      { to: CITY_PAGES[0].path, label: fieldCityPlace(CITY_PAGES[0].metro) },
    ]);
    expect(footerCityLinks([])).toEqual([]);
  });

  it("round-trips through the head script, cannot close it, and reads nothing from a bad one", () => {
    expect(footerCitiesScript([])).toBe("");
    const row = footerCityLinks([city(0), city(2)]);
    const script = footerCitiesScript(row);
    expect(script).toMatch(new RegExp(`^<script type="application/json" id="${FOOTER_CITY_DATA_ID}">`));
    const text = /<script[^>]*>([\s\S]*)<\/script>$/.exec(script)![1];
    expect(parseFooterCities(text)).toEqual(row);
    expect(footerCitiesScript([{ to: "/jobs/in/a-b", label: "</script><b>" }])).not.toContain("</script><b>");
    for (const bad of [null, "", "not json", "{}", '[{"to":"https://evil.test/x","label":"X"}]', '[{"to":"/jobs/in/a","label":""}]']) expect(parseFooterCities(bad), String(bad)).toEqual([]);
    const tooMany = JSON.stringify(CITY_PAGES.map((c) => ({ to: c.path, label: c.metro.city })));
    expect(parseFooterCities(tooMany)).toHaveLength(FOOTER_CITY_MAX);
  });

  it("names its row in nine languages, the words the city pages already use", () => {
    for (const l of LOCALES) {
      const loc = JSON.parse(readFileSync(resolve(ROOT, `src/i18n/locales/${l}.json`), "utf8"));
      expect(typeof loc.footer.jobsByCity, l).toBe("string");
      expect(loc.footer.jobsByCity.trim(), l).not.toBe("");
      expect(loc.footer.jobsByCity, l).toBe(loc.jobsPage.cityPage.byCity);
    }
  });
});

describe("the app's footer renders the baked row, and only it", () => {
  const withBaked = (row: ReturnType<typeof footerCityLinks>) => {
    const holder = document.createElement("div");
    holder.innerHTML = footerCitiesScript(row);
    document.head.appendChild(holder.firstElementChild!);
  };

  it("links exactly the cities the bake printed, in its order", () => {
    const row = footerCityLinks([city(0, 5000), city(3, 9000), city(7, 100)]);
    withBaked(row);
    const { container } = render(<MemoryRouter><Footer /></MemoryRouter>);
    const nav = container.querySelector('nav[aria-label="Jobs by city"]');
    expect(nav).not.toBeNull();
    const links = [...nav!.querySelectorAll("a")].map((a) => ({ to: a.getAttribute("href"), label: a.textContent }));
    expect(links).toEqual(row);
    expect(links[0].to).toBe(CITY_PAGES[3].path);
  });

  it("shows no row when the page carries no baked list (a development server, no indexed city)", () => {
    const { container } = render(<MemoryRouter><Footer /></MemoryRouter>);
    expect(container.querySelector('nav[aria-label="Jobs by city"]')).toBeNull();
    expect(container.querySelector('a[href^="/jobs/in/"]')).toBeNull();
    // The rest of the footer is unchanged.
    expect(container.querySelector('nav[aria-label="Jobs by type"] a[href="/jobs/remote"]')).not.toBeNull();
  });
});

// ---- The real bake, with a stand-in network that refuses once and counts what follows ----

/**
 * The board answers every read empty (200 "{}") until the first read of the
 * kind `refuse`, which it answers 429; from then on it answers every read
 * 429, as the real board does for one address. A read is "AFTER" when it is
 * made once that 429 has been delivered (a microtask after it): the reads
 * already in flight beside it, sent in the same tick, are not.
 */
const mockSource = (refuse: string) => `
let refused = false;
let delivered = false;
const kindOf = (b) => {
  if (!b) return "other";
  if (b.action === "detail") return "posting";
  if (b.includeFacets === true && b.limit === 1 && !b.location) return "facets";
  if (b.category && b.location) return "fieldcity";
  if (b.location) return "city";
  if (b.country === "US") return "hub";
  if (Array.isArray(b.companies)) return "openings";
  return "posting";
};
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (!u.includes("/functions/v1/job-board")) return new Response("no", { status: 404 });
  let b = null; try { b = JSON.parse(opts.body || "null"); } catch {}
  const kind = kindOf(b);
  process.stderr.write("[mock] " + (delivered ? "AFTER" : "CALL") + " " + kind + "\\n");
  if (refused || kind === ${JSON.stringify(refuse)}) {
    if (!refused) { refused = true; queueMicrotask(() => { delivered = true; }); }
    return new Response("{}", { status: 429 });
  }
  return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
};
`;

const bakeRefusing = (refuse: string) => {
  const out = mkdtempSync(join(tmpdir(), `bake-429-${refuse}-`));
  try {
    mkdirSync(join(out, "dist"), { recursive: true });
    copyFileSync(join(ROOT, "index.html"), join(out, "dist", "index.html"));
    const mock = join(out, "mock-fetch.mjs");
    writeFileSync(mock, mockSource(refuse));
    const r = spawnSync("node", ["--import", mock, join(ROOT, "scripts/prerender-seo.mjs")], {
      cwd: ROOT,
      env: { ...process.env, PRERENDER_OUT: out, PRERENDER_OFFLINE: "", PRERENDER_LEDGER_IN: join(ROOT, "public/prerender-ledger.json"), VITE_SUPABASE_URL: "https://board.test", VITE_SUPABASE_PUBLISHABLE_KEY: "k" },
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    expect(r.status, r.stderr.slice(-2000)).toBe(0);
    const count = (what: string, kind?: string) => [...r.stderr.matchAll(new RegExp(`^\\[mock\\] ${what} (\\w+)$`, "gm"))].filter((m) => !kind || m[1] === kind).length;
    return { log: `${r.stdout}\n${r.stderr}`, count };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
};

describe("the real bake, with a board that refuses the field x city reads (round 17's case)", () => {
  it("asks nothing after that 429: no employer listing, no posting, no demand hub; and each block says who refused", () => {
    const { log, count } = bakeRefusing("fieldcity");
    // The blocks before it were asked (the facets read, the city reads), so the stand-in saw the bake.
    expect(count("CALL", "facets")).toBe(1);
    expect(count("CALL", "city")).toBeGreaterThan(0);
    expect(count("CALL", "fieldcity")).toBeGreaterThan(0);
    // Round 17's bake made ~680 posting reads here.
    expect({ after: count("AFTER"), openings: count("AFTER", "openings"), posting: count("AFTER", "posting"), hub: count("AFTER", "hub"), fieldcity: count("AFTER", "fieldcity") })
      .toEqual({ after: 0, openings: 0, posting: 0, hub: 0, fieldcity: 0 });
    expect(log).toMatch(/field x city pages: [\s\S]*the board refused with 429 and the rest were not asked/);
    expect(log).toMatch(/employer listings: the board refused the field x city reads with 429 earlier in this bake, so \d+ of \d+ listing read\(s\) were not asked/);
    expect(log).toMatch(/posting pages: the board refused the field x city reads with 429 earlier in this bake, so [1-9]\d* posting read\(s\) were not asked/);
    expect(log).toMatch(/demand hubs: [\s\S]*the board refused the field x city reads with 429 earlier in this bake, so none was asked/);
  }, 300_000);
});

describe("the real bake, with a board that refuses the posting block's first read", () => {
  it("asks nothing after that 429, the posting block's own reads and the demand hubs alike, and names the read refused", () => {
    const { log, count } = bakeRefusing("posting");
    expect(count("CALL", "posting")).toBeGreaterThan(0);
    expect(count("CALL", "openings")).toBeGreaterThan(0);
    expect({ after: count("AFTER"), posting: count("AFTER", "posting"), hub: count("AFTER", "hub") }).toEqual({ after: 0, posting: 0, hub: 0 });
    // The posting block's own warning is said once, not once a read in flight.
    expect(log.match(/job-board refused a \w+ read with 429 \(board budget\)/g)).toHaveLength(1);
    expect(log).toMatch(/posting pages: the board refused the posting reads with 429, so [1-9]\d* posting read\(s\) were not asked/);
    expect(log).toMatch(/demand hubs: [\s\S]*the board refused the posting reads with 429 earlier in this bake, so none was asked/);
  }, 300_000);
});

describe("the bake's source: every board read after the first marks a 429, and every block heeds it", () => {
  const bake = readFileSync(join(ROOT, "scripts/prerender-seo.mjs"), "utf8");
  it("each job-board fetch is followed by its mark, and each block asks nothing once one is marked", () => {
    const fetches = [...bake.matchAll(/await fetch\(`\$\{(\w+)\}\/functions\/v1\/job-board`/g)];
    // Round 19 added the town page reads: seven; round 20 the city x hub page reads: eight.
    expect(fetches.length).toBe(8);
    for (const f of fetches) expect(bake.slice(f.index!, f.index! + 1400), f[1]).toMatch(/noteBoardStatus\((?:fr|r)\.status, "/);
    expect(bake).toMatch(/if \(refused \|\| boardRefusal\.by \|\| !fieldCityBudget\.take\(\)\) \{ unread\+\+; return; \}/);
    expect(bake).toMatch(/if \(boardRefusal\.by\) \{ openingsUnread\+\+; openingsNotAsked\+\+; return; \}\s*if \(!openingsBudget\.take\(\)\)/);
    expect(bake).toMatch(/const boardCall = async \(body\) => \{\s*if \(boardRefusal\.by\) \{ postingNotAsked\+\+; return \{ status: 0, body: null, refused: "board" \}; \}\s*if \(!boardBudget\.take\(\)\)/);
    expect(bake).toMatch(/if \(refused \|\| boardRefusal\.by \|\| !demandHubBudget\.take\(\)\) \{ unread\+\+; continue; \}/);
    expect(bake).toMatch(/if \(refused \|\| boardRefusal\.by \|\| !townPageBudget\.take\(\)\) return null;/);
    expect(bake).toMatch(/if \(refusedP \|\| boardRefusal\.by \|\| !cityHubBudget\.take\(\)\) return null;/);
    // The city block now reads above the shell, before any page is written: the footer's row needs its verdict.
    expect(bake.indexOf("const cityPageRun = await")).toBeLessThan(bake.indexOf("const shell = (contentHtml, lang) => {"));
    expect(bake.indexOf("const FOOTER_CITIES = ")).toBeLessThan(bake.indexOf("const write = (page) => {"));
  });
});
