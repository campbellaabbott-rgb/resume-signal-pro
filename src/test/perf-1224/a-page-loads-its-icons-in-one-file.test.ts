// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ENTRY_CHUNK, ICON_CHUNK, REEXPORTED_CHUNK, chunkGroupFor, entryStaticGraph, manualChunksFor, moduleStatements } from "../../../vite.config";
import { ROUTE_PRELOAD_CAP, preloadCapFor, preloadClosure, spaRoutePreloadHtml } from "../../../scripts/prerender-preload.mjs";

/**
 * A FIRST VISIT TO /jobs ASKED FOR ABOUT A HUNDRED FILES AND NAMED TWELVE
 * (load-time round, 2026-12-24).
 *
 * Measured live: ~110 JS chunks were all requested together about 1.2 s into
 * the visit, after the entry had run, and each queued for ~2.4 s. A build of
 * the same day held 84 lucide icon chunks (38 KB in all, 300-600 bytes each),
 * about 30 of them in /jobs's static closure. The icons only pages draw now
 * ship as one chunk, an icon the entry draws stays in the entry, and every
 * route chunk names its whole static closure for preload.
 */
const ROOT = resolve(__dirname, "../../..");
const BARREL = `${ROOT}/node_modules/lucide-react/dist/esm/lucide-react.js`;
const icon = (f: string) => `${ROOT}/node_modules/lucide-react/dist/esm/icons/${f}`;

describe("the icons only pages draw ship in one chunk", () => {
  it("reads a module's imports, side-effect imports, re-exports and local re-exports", () => {
    const st = moduleStatements(`import D, { a, b as c } from "x";\nimport * as ns from './y.js';\nimport "./z.css";\nexport { default as Bell, default as BellIcon } from './icons/bell.js';\nexport * from './all.js';\nexport { ns as icons };\nuse(c);`);
    expect(st.imports).toEqual([
      { spec: "x", bindings: [{ local: "a", imported: "a" }, { local: "c", imported: "b" }, { local: "D", imported: "default" }] },
      { spec: "./y.js", bindings: [{ local: "ns", imported: "*" }] },
    ]);
    expect(st.sideEffects).toEqual(["./z.css"]);
    expect(st.reexports).toEqual([{ spec: "./icons/bell.js", pairs: [{ imported: "default", exported: "Bell" }, { imported: "default", exported: "BellIcon" }] }]);
    expect(st.stars).toEqual([{ spec: "./all.js", as: null }]);
    expect(st.localExports).toEqual([{ local: "ns", exported: "icons" }]);
    expect(st.body.trim()).toBe("use(c);");
  });

  it("the real lucide-react index re-exports each icon from its own file", () => {
    const st = moduleStatements(readFileSync(BARREL, "utf8"));
    const bell = st.reexports.find((r) => r.spec === "./icons/bell.js");
    expect(bell?.pairs.map((p) => p.exported)).toEqual(expect.arrayContaining(["Bell", "BellIcon", "LucideBell"]));
    expect(st.reexports.length).toBeGreaterThan(1000);
  });

  // A small module graph: the entry imports App, which draws Bell through the
  // package index and reads useTranslation through react-i18next's; a lazy
  // page draws Bell and Clock and renders Trans. Both indexes only re-export.
  const I18N = `${ROOT}/node_modules/react-i18next/dist/es/index.js`;
  const TRANS = `${ROOT}/node_modules/react-i18next/dist/es/Trans.js`;
  const USE_T = `${ROOT}/node_modules/react-i18next/dist/es/useTranslation.js`;
  const graph: Record<string, { isEntry?: boolean; importedIds: string[]; code: string }> = {
    "/src/index.html": { isEntry: true, importedIds: ["/src/main.tsx"], code: `import "/src/main.tsx";` },
    "/src/main.tsx": { importedIds: ["/src/App.tsx"], code: `import App from "./App";\nrender(App);` },
    "/src/App.tsx": { importedIds: [BARREL, I18N], code: `import { Bell } from "lucide-react";\nimport { useTranslation } from "react-i18next";\nexport default () => jsx(Bell, { t: useTranslation() });\nconst Jobs = lazy(() => import("./Jobs"));` },
    "/src/Jobs.tsx": { importedIds: [BARREL, I18N], code: `import { Bell, Clock } from "lucide-react";\nimport { Trans } from "react-i18next";\njsx(Bell); jsx(Clock); jsx(Trans);` },
    [BARREL]: { importedIds: [icon("bell.js"), icon("clock.js"), icon("index.js")], code: `import * as index from './icons/index.js';\nexport { index as icons };\nexport { default as Bell } from './icons/bell.js';\nexport { default as Clock, default as ClockIcon } from './icons/clock.js';` },
    [icon("index.js")]: { importedIds: [icon("bell.js"), icon("clock.js")], code: `export { default as Bell } from './bell.js';\nexport { default as Clock } from './clock.js';` },
    [icon("bell.js")]: { importedIds: [], code: `const Bell = createLucideIcon("Bell", []);\nexport { Bell as default };` },
    [icon("clock.js")]: { importedIds: [], code: `const Clock = createLucideIcon("Clock", []);\nexport { Clock as default };` },
    [I18N]: { importedIds: [TRANS, USE_T], code: `export { Trans } from './Trans.js';\nexport { useTranslation } from './useTranslation.js';\nexport const date = () => '';` },
    [TRANS]: { importedIds: [], code: `export function Trans() {}` },
    [USE_T]: { importedIds: [], code: `export function useTranslation() {}` },
  };
  const info = (id: string) => (graph[id] ? { id, isEntry: !!graph[id].isEntry, importedIds: graph[id].importedIds, code: graph[id].code } : null);

  it("follows a package index only to the files of the names the entry takes from it", () => {
    const g = entryStaticGraph(Object.keys(graph), info);
    expect(g.icons).toEqual(new Set(["bell.js"]));
    for (const id of ["/src/index.html", "/src/main.tsx", "/src/App.tsx", BARREL, icon("bell.js"), I18N, USE_T]) expect(g.modules.has(id), id).toBe(true);
    // Only the lazy page draws Clock and renders Trans; nobody asks for `icons`.
    for (const id of [icon("clock.js"), TRANS, "/src/Jobs.tsx"]) expect(g.modules.has(id), id).toBe(false);
    // icons/index.js is reached for no name: it stays with the entry and brings no icon.
    expect(chunkGroupFor(icon("index.js"), g.icons)).toBeUndefined();
  });

  it("an import of a module it cannot tell is followed whole", () => {
    const g2 = { ...graph, "/src/App.tsx": { importedIds: [BARREL], code: `import { Bell } from "somewhere-else";\njsx(Bell);` } };
    const info2 = (id: string) => (g2[id] ? { id, isEntry: !!g2[id].isEntry, importedIds: g2[id].importedIds, code: g2[id].code } : null);
    const g = entryStaticGraph(Object.keys(g2), info2);
    expect(g.icons).toEqual(new Set(["bell.js", "clock.js"]));
  });

  it("an icon the entry draws stays with the entry; one only a lazy page draws goes to the shared chunk", () => {
    const { icons } = entryStaticGraph(Object.keys(graph), info);
    expect(chunkGroupFor(icon("bell.js"), icons)).toBeUndefined();
    expect(chunkGroupFor(icon("clock.js"), icons)).toBe(ICON_CHUNK);
    expect(chunkGroupFor("/src/Jobs.tsx", icons)).toBeUndefined();
    expect(chunkGroupFor("\0rb-en:ns:jobsPage", icons)).toBeUndefined();
  });

  it("the build's manualChunks keeps everything the entry loads statically in the entry's own chunk, so the icon chunk takes nothing out of it", () => {
    // Rollup moves a manual chunk's unassigned static dependencies into it:
    // unassigned, the entry's React and lucide's createLucideIcon followed the
    // icons out of the entry, and the entry imported the icon chunk.
    expect(ENTRY_CHUNK).toBe("index");
    const chunks = manualChunksFor();
    const meta = { getModuleIds: () => Object.keys(graph)[Symbol.iterator](), getModuleInfo: info };
    expect(chunks(icon("clock.js"), meta)).toBe(ICON_CHUNK);
    for (const id of ["/src/main.tsx", "/src/App.tsx", BARREL, icon("bell.js"), USE_T]) expect(chunks(id, meta), id).toBe(ENTRY_CHUNK);
    // A lazy page stays where Rollup puts it.
    expect(chunks("/src/Jobs.tsx", meta)).toBeUndefined();
    // What react-i18next's index re-exports and only a lazy page takes gets a
    // chunk of its own: left unassigned, Rollup moves it into the entry with
    // the index (build of 2026-12-24: Trans, 9 KB, rode the entry).
    expect(REEXPORTED_CHUNK).toMatch(/^[a-z]/);
    expect(chunks(TRANS, meta)).toBe(REEXPORTED_CHUNK);
  });

  it("the shared chunk's file name starts with a letter (static hosts do not serve a leading underscore)", () => {
    expect(ICON_CHUNK).toMatch(/^[a-z]/);
    const vite = readFileSync(resolve(ROOT, "vite.config.ts"), "utf8");
    expect(vite).toMatch(/manualChunks: manualChunksFor\(\)/);
    // No size-based merging: it cut /jobs from 61 files to 52 for 20 KB gzip
    // more code on it, and 25 KB more on the account page (build of 2026-12-24).
    expect(vite).not.toMatch(/experimentalMinChunkSize:/);
  });
});

describe("every baked route names its whole static closure", () => {
  it("a route chunk's cap covers a closure of 70 files; a page with no route chunk keeps twelve", () => {
    expect(ROUTE_PRELOAD_CAP).toBeGreaterThanOrEqual(70);
    for (const p of ["Jobs", "JobPosting", "HomePage", "PricingPage", "Index", "Account", "Auth"]) expect(preloadCapFor(p)).toBe(ROUTE_PRELOAD_CAP);
    expect(preloadCapFor(null)).toBe(12);
  });

  it("the account and sign-in pages, which the bake never writes, preload their own chunks at their own address only", () => {
    const html = spaRoutePreloadHtml([{ paths: ["/account"], files: ["Account-a1.js", "card-b2.js"] }, { paths: ["/auth"], files: ["Auth-c3.js"] }]);
    const body = /<script data-spa-preload="1">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    expect(body).toContain(`fetchPriority="low"`);
    const run = (pathname: string) => {
      const added: string[] = [];
      const document = { createElement: () => ({}) as Record<string, string>, head: { appendChild: (l: Record<string, string>) => added.push(l.href) } };
      new Function("location", "document", body)({ pathname }, document);
      return added;
    };
    expect(run("/account")).toEqual(["/assets/Account-a1.js", "/assets/card-b2.js"]);
    expect(run("/account/")).toEqual(["/assets/Account-a1.js", "/assets/card-b2.js"]);
    expect(run("/auth")).toEqual(["/assets/Auth-c3.js"]);
    expect(run("/")).toEqual([]);
    expect(run("/pricing")).toEqual([]);
  });

  it("never names the entry or a chunk the entry imports statically (the build's own tags ask for those)", () => {
    const chunks: Record<string, string> = { "index-e.js": `import"./core-c.js";`, "core-c.js": "", "Jobs-j.js": `import"./core-c.js";import"./card-k.js";import"./index-e.js";`, "card-k.js": "" };
    const readChunk = (f: string) => chunks[f] ?? "";
    expect(preloadClosure("Jobs-j.js", { readChunk, entry: "index-e.js", cap: 96 })).toEqual(["Jobs-j.js", "card-k.js"]);
  });

  it("writes nothing for no route, and never a name a quote could break", () => {
    expect(spaRoutePreloadHtml([])).toBe("");
    expect(spaRoutePreloadHtml([{ paths: ["/account"], files: [] }])).toBe("");
    expect(spaRoutePreloadHtml([{ paths: ["/account"], files: ['x".js', "ok-1.js"] }])).not.toContain('x"');
  });

  it("the bake appends it to the root file only", () => {
    const seo = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    expect(seo).toMatch(/fallbackPreloadHtml\(files, \{ always: FOOTER_CHUNK \? \[FOOTER_CHUNK\] : \[\], scanner \}\) \+ spaRoutePreloadHtml\(spaRoutes\)/);
    expect(seo).toMatch(/\["Account", \["\/account"\]\], \["Auth", \["\/auth"\]\]/);
  });
});
