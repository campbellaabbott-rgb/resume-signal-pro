import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { execSync } from "child_process";
import { existsSync, readdirSync, readFileSync } from "fs";
import { componentTagger } from "lovable-tagger";
import { codeOf } from "./src/test/helpers/strip-comments";

// After every production build, render the ~260 data-driven SEO routes to
// static HTML in dist/ (crawlers that don't run JS — Bing, DuckDuckGo, AI
// crawlers — otherwise see empty pages). Lives in the vite config, not an npm
// postbuild hook, so it runs no matter how the build is invoked (Lovable's
// pipeline included). The script never throws: a prerender failure logs and
// ships SPA-only pages rather than blocking a publish.
const prerenderSeo = (): Plugin => ({
  name: "prerender-seo",
  apply: "build",
  closeBundle() {
    execSync("node scripts/prerender-seo.mjs", { stdio: "inherit" });
    // Each baked page then carries the CSS rules its own markup uses and loads
    // the stylesheet without blocking its first paint (2026-12-08,
    // scripts/inline-critical-css.mjs). Never blocks a publish either.
    try {
      execSync("node scripts/inline-critical-css.mjs", { stdio: "inherit" });
    } catch {
      console.error("[critical-css] skipped: the baked pages wait for the stylesheet as before");
    }
    // Each index page gets a facts.json read from its own baked figures, and
    // every baked page's JSON-LD is judged against its visible text (SEO + GEO
    // round 54, scripts/machine-facts.mjs). Before llms-facts, which links the
    // facts files it finds. Never blocks a publish either.
    try {
      execSync("node scripts/machine-facts.mjs", { stdio: "inherit" });
    } catch {
      console.error("[machine-facts] skipped: no facts files this build, and the JSON-LD was not judged");
    }
    // The fact files an answer engine quotes (llms.txt, llms-full.txt) carry
    // one board count, a Key facts block read from their own sentences, and
    // are judged against the baked pages (scripts/llms-facts.mjs, Get found
    // round 9). Never blocks a publish either.
    try {
      execSync("node scripts/llms-facts.mjs", { stdio: "inherit" });
    } catch {
      console.error("[llms-facts] skipped: the fact files ship as the bake wrote them");
    }
    // The bake is gated on being run as a script; a gate that did not open
    // exits 0 with an SPA-only dist and every prerendered page gone. That is
    // not blocked here (the never-block policy above stands) but it is never
    // silent: a known prerendered page must exist when the bake ran.
    if (!existsSync(path.resolve(__dirname, "dist/pricing/index.html"))) {
      console.error("[prerender-seo] POST-CONDITION FAILED: dist/pricing/index.html was not written — the bake did not run; this dist is SPA-only");
    }
  },
});

// ---- The site says which commit it serves (S11-124) ----
//
// Every production build writes dist/build.json, served at /build.json:
// {"sha": the commit it was built from, "source": where that was read}. The
// deploy ledger reads it, so its message says FRONTEND LIVE at that commit
// or PUBLISH, where it used to say "publish again only if the site does not
// serve this commit", which nobody could check: the frontend could run ahead
// of the functions it calls, or behind them, unseen. The commit comes from
// git when the build has a checkout, else from the build host's environment;
// with neither the file says so ("sha": null) rather than guess, and never
// blocks a publish (the bake's never-block policy above).
const COMMIT_ENV = ["GITHUB_SHA", "COMMIT_REF", "VERCEL_GIT_COMMIT_SHA", "CF_PAGES_COMMIT_SHA", "SOURCE_VERSION", "COMMIT_SHA"];
export function commitOf(
  env: Record<string, string | undefined> = process.env,
  gitHead: () => string = () => execSync("git rev-parse HEAD", { cwd: __dirname, stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" }),
): { sha: string | null; source: string } {
  const hex = (v: unknown) => (typeof v === "string" && /^[0-9a-f]{7,64}$/i.test(v.trim()) ? v.trim().toLowerCase() : null);
  try {
    const sha = hex(gitHead());
    if (sha) return { sha, source: "git" };
  } catch { /* no checkout here: the host's environment, below */ }
  for (const k of COMMIT_ENV) {
    const sha = hex(env[k]);
    if (sha) return { sha, source: `env:${k}` };
  }
  return { sha: null, source: "none: no git checkout and no commit in the build environment" };
}
export const buildStamp = (read: () => { sha: string | null; source: string } = () => commitOf()): Plugin => ({
  name: "rb-build-stamp",
  apply: "build",
  generateBundle() {
    let stamp: { sha: string | null; source: string };
    try { stamp = read(); } catch (e) { stamp = { sha: null, source: `none: ${String((e as Error)?.message ?? e).slice(0, 80)}` }; }
    this.emitFile({ type: "asset", fileName: "build.json", source: `${JSON.stringify(stamp)}\n` });
  },
});

// ---- The English strings travel with the code that reads them (SEO-040) ----
//
// The entry chunk carried the whole English locale, every page's strings, to
// every page: 302 KB of the entry's 945 KB, about 96 KB of its 293 KB gzip
// (build of 2026-10-18). The other eight languages already load as a whole
// file on demand; English is the fallback and the default, so it rode the
// entry.
//
// The file is not split. src/i18n/locales/en.json stays one file, the file
// the bake reads at build time (the crawler copy lives there, see the
// prerender-reads-main-locale rule), and the file every test reads. What
// changes is how the BUILT app receives it: each top-level key of en.json
// becomes its own small module, and every source module that names a key
// under that namespace (a quoted string starting "<namespace>." or equal to
// "<namespace>", which covers t("jobsPage.x"), t(`jobsPage.x.${y}`), keyPrefix
// and key tables) imports that namespace's module first. Rollup then places
// each namespace beside the code that reads it: the entry keeps what the
// entry's own modules name, and a page's strings arrive with the page's chunk,
// registered before any of its modules run, so nothing renders a bare key.
//
// Before i18next initialises (modules the entry evaluates ahead of
// src/i18n/index.ts), a namespace is collected in the registry, which
// src/i18n/index.ts reads as its English bundle. After, it is merged straight
// into the live store. Development and tests import the whole file as before.
//
// A key no module names in a string (one built wholly from runtime data) is
// the one thing this cannot see coming. For that, the registry sets i18next's
// parseMissingKeyHandler before init (init keeps options set on the instance):
// a missing key whose namespace is an en.json namespace this page has not
// loaded fetches the whole English file once, in its own chunk, and re-renders
// (the languageChanged event, as loadChangelogStrings does). Until then the
// call shows what it showed before, its default or its key. A key that is
// missing from a loaded namespace, or that belongs to the auth strings or a
// shard, loads nothing.
const EN_LOCALE_FILE = path.resolve(__dirname, "src/i18n/locales/en.json");
const SRC_DIR = path.resolve(__dirname, "src") + path.sep;
const SHARDS_DIR = path.resolve(__dirname, "src/i18n/shards");
export const EN_REGISTRY_ID = "\0rb-en:registry";
export const EN_CORE_ID = "\0rb-en:core";
export const EN_ALL_ID = "\0rb-en:all";
export const EN_NAMESPACE_ID = "\0rb-en:ns:";
export const EN_SHARD_EMPTY_ID = "\0rb-en:shard-empty:";
export const EN_PART_ID = "\0rb-en:part:";

// ---- A namespace's one part, for code that names only that part (first-visit round, 2026-12-19) ----
//
// The footer labels its seventeen field links with the board's own filter
// names, jobsPage.categories.* (src/lib/site-links.ts, held there by
// every-field-page-is-in-the-footer.test.ts). Naming them brought the whole
// jobsPage namespace, 78 KB (20 KB brotli) of the board's strings, to every
// page that renders the footer, the homepage's first paint included. A module
// whose every mention of a namespace below is under one of its listed parts
// imports that part alone, in a chunk of its own (rb-en_part_<ns>_<part>);
// any other mention still brings the whole namespace. A part does not count as
// its namespace having loaded, so a key outside it that no module foresaw
// still fetches the whole English file (registryModule).
export const EN_PARTS: Readonly<Record<string, readonly string[]>> = { jobsPage: ["categories"] };

// ---- The English shards travel the same way (the bug round's review, 2026-11-16) ----
//
// The bug round gave twelve lanes a shard each (src/i18n/shards, see
// src/i18n/merge-shards.ts), and src/i18n/index.ts globbed every English one
// into the entry: about 17 KB gzip of strings for the account page, the
// affiliate page, the scanner, the board and the rest, carried to every page,
// and the entry went over SEO-040's 220 KB budget (239,740 B gzip). Each
// shard writes under one root key of its own, so a shard root is a namespace
// like any of en.json's: in the built app the glob's import of a deferred
// shard reads as an empty bundle, and the module that names the root imports
// the root's strings first. Each deferred shard's strings ship as a chunk of
// their own, rb-en_ns_<root>-<hash>.js, named in the dependency list of every
// chunk that loads them. Development and tests glob every shard as before.
//
// Kept in the glob: the homepage's and the pricing page's (their own modules,
// src/i18n/home-strings.ts and pricing-strings.ts, already load them with
// those pages) and the site shell's, which the entry renders itself (the
// crash screen and the route titles); a chunk of its own would import the
// registry from the entry that imports it.
export const EN_SHARDS_IN_THE_ENTRY: ReadonlySet<string> = new Set(["home", "pricing", "site-shell"]);

/** The English shards that load with the code naming them: their directory, their file and their one root key. */
export function deferredEnglishShards(shardsDir = SHARDS_DIR): Array<{ dir: string; file: string; root: string; strings: unknown }> {
  if (!existsSync(shardsDir)) return [];
  return readdirSync(shardsDir).sort().flatMap((dir) => {
    const file = path.join(shardsDir, dir, "en.json");
    if (EN_SHARDS_IN_THE_ENTRY.has(dir) || !existsSync(file)) return [];
    const bundle = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    const roots = Object.keys(bundle);
    if (roots.length !== 1) throw new Error(`src/i18n/shards/${dir}/en.json writes ${roots.length} top-level keys; a shard writes exactly one`);
    return [{ dir, file, root: roots[0], strings: bundle[roots[0]] }];
  });
}

/** The chunk a deferred shard's English strings ship in, or undefined for every other module. */
export function shardChunkFor(id: string, roots: ReadonlySet<string>): string | undefined {
  if (!id.startsWith(EN_NAMESPACE_ID)) return undefined;
  const ns = id.slice(EN_NAMESPACE_ID.length);
  return roots.has(ns) ? `rb-en_ns_${ns}` : undefined;
}
/** Above this size a namespace ships as JSON.parse of a string, which V8 parses faster than an object literal. */
const JSON_PARSE_ABOVE = 10 * 1024;

/** The namespaces of `names` that `code` names in a quoted string: "ns.…", 'ns.…', `ns.…` or exactly "ns". */
export function namespacesNamedIn(code: string, names: ReadonlySet<string>): string[] {
  const found = new Set<string>();
  for (const m of code.matchAll(/(["'`])([A-Za-z_$][\w$-]*)(?=\.|\1)/g)) {
    if (names.has(m[2])) found.add(m[2]);
  }
  return [...found].sort();
}

/**
 * What `code` names of the English strings: a whole namespace ("ns") or, when
 * every mention of a namespace in `parts` is under one listed part, that part
 * ("ns:part"). Read the code with its comments gone.
 */
export function englishNamedIn(code: string, names: ReadonlySet<string>, parts: Readonly<Record<string, readonly string[]>> = EN_PARTS): string[] {
  const whole = new Set<string>();
  const some = new Set<string>();
  for (const m of code.matchAll(/(["'`])([A-Za-z_$][\w$-]*)(?=\.|\1)/g)) {
    const ns = m[2];
    if (!names.has(ns)) continue;
    const rest = code.slice((m.index ?? 0) + m[0].length);
    const part = (parts[ns] ?? []).find((p) => rest.startsWith(`.${p}.`) || rest.startsWith(`.${p}${m[1]}`));
    if (part) some.add(`${ns}:${part}`);
    else whole.add(ns);
  }
  return [...whole, ...[...some].filter((p) => !whole.has(p.split(":")[0]))].sort();
}

/** The module source that registers one part of one namespace, without counting the namespace as loaded. */
export function namespacePartModule(ns: string, part: string, strings: unknown): string {
  const json = JSON.stringify({ [ns]: { [part]: strings } });
  const data = json.length > JSON_PARSE_ABOVE ? `JSON.parse(${JSON.stringify(json)})` : json;
  return `import { addEnglishPart } from ${JSON.stringify(EN_REGISTRY_ID)};\naddEnglishPart(${data});\n`;
}

/** The module source that registers a part of the English strings (one namespace, or all of them). */
export function namespaceModule(part: Record<string, unknown>): string {
  const json = JSON.stringify(part);
  const data = json.length > JSON_PARSE_ABOVE ? `JSON.parse(${JSON.stringify(json)})` : json;
  return `import { addEnglish } from ${JSON.stringify(EN_REGISTRY_ID)};\naddEnglish(${data});\n`;
}

/** The registry module: collects namespaces, feeds the live store, and loads every namespace on a miss it did not foresee. */
export function registryModule(names: readonly string[]): string {
  return [
    `import i18n from "i18next";`,
    `export const EN = {};`,
    `const WHOLE = new Set();`,
    `export function addEnglish(part) {`,
    `  for (const ns of Object.keys(part)) WHOLE.add(ns);`,
    `  Object.assign(EN, part);`,
    `  if (i18n.store) i18n.addResourceBundle("en", "translation", part, true, true);`,
    `}`,
    `export function addEnglishPart(part) {`,
    `  for (const ns of Object.keys(part)) if (!WHOLE.has(ns)) EN[ns] = Object.assign({}, EN[ns], part[ns]);`,
    `  if (i18n.store) i18n.addResourceBundle("en", "translation", part, true, true);`,
    `}`,
    `const NAMES = new Set(${JSON.stringify([...names])});`,
    `let everything = null;`,
    `const loadEverything = () => {`,
    `  everything = everything || import(${JSON.stringify(EN_ALL_ID)}).then(() => i18n.emit("languageChanged", i18n.language), () => {});`,
    `};`,
    `const previous = i18n.options.parseMissingKeyHandler;`,
    `i18n.options.parseMissingKeyHandler = (key, defaultValue, options) => {`,
    `  const ns = String(key).split(".")[0];`,
    `  if (NAMES.has(ns) && !WHOLE.has(ns)) loadEverything();`,
    `  if (typeof previous === "function") return previous(key, defaultValue, options);`,
    `  return defaultValue === undefined ? key : defaultValue;`,
    `};`,
  ].join("\n");
}

export const enNamespaces = (localeFile = EN_LOCALE_FILE, srcDir = SRC_DIR, shardsDir = SHARDS_DIR): Plugin => {
  let en: Record<string, unknown> = {};
  let names = new Set<string>();
  let shardRoots = new Set<string>();
  let shardFiles = new Map<string, string>();
  const i18nDir = path.join(srcDir, "i18n") + path.sep;
  return {
    name: "rb-en-namespaces",
    apply: "build",
    // Ahead of vite's own resolver, which would otherwise resolve the file first.
    enforce: "pre",
    buildStart() {
      en = JSON.parse(readFileSync(localeFile, "utf8"));
      const shards = deferredEnglishShards(shardsDir);
      for (const s of shards) {
        if (s.root in en) this.error(`shard ${s.dir} writes under "${s.root}", which en.json already holds`);
        en[s.root] = s.strings;
        this.addWatchFile(s.file);
      }
      // en.json's namespaces first, in its order, then the shard roots.
      names = new Set(Object.keys(en));
      shardRoots = new Set(shards.map((s) => s.root));
      shardFiles = new Map(shards.map((s) => [s.file, s.dir]));
      this.addWatchFile(localeFile);
    },
    resolveId(source, importer) {
      if (source === EN_REGISTRY_ID || source === EN_CORE_ID || source === EN_ALL_ID || source.startsWith(EN_NAMESPACE_ID) || source.startsWith(EN_PART_ID) || source.startsWith(EN_SHARD_EMPTY_ID)) return source;
      // The entry's glob of a deferred English shard: its strings arrive with
      // the code that names its root, so the glob reads an empty bundle.
      if (importer && /\.json$/.test(source) && /[\\/]src[\\/]i18n[\\/]index\.ts$/.test(importer)) {
        const bare = source.split("?")[0];
        const file = bare.startsWith("/") && !existsSync(bare) ? path.join(srcDir, "..", bare) : path.resolve(path.dirname(importer), bare);
        const dir = shardFiles.get(file);
        if (dir) return EN_SHARD_EMPTY_ID + dir;
      }
      // Only the app's i18n module receives the registry in place of the file.
      if (importer && /\.json$/.test(source) && path.resolve(path.dirname(importer), source) === localeFile && /[\\/]src[\\/]i18n[\\/]index\.ts$/.test(importer)) {
        return EN_CORE_ID;
      }
      return null;
    },
    load(id) {
      if (id === EN_REGISTRY_ID) return registryModule([...names]);
      if (id === EN_CORE_ID) return `import { EN } from ${JSON.stringify(EN_REGISTRY_ID)};\nexport default EN;\n`;
      if (id === EN_ALL_ID) return namespaceModule(en);
      if (id.startsWith(EN_SHARD_EMPTY_ID)) return "export default {};\n";
      if (id.startsWith(EN_PART_ID)) {
        const [ns, part] = id.slice(EN_PART_ID.length).split(":");
        const strings = (en[ns] as Record<string, unknown> | undefined)?.[part];
        if (!names.has(ns) || strings === undefined) this.error(`en.json has no part "${ns}.${part}"`);
        return namespacePartModule(ns, part, strings);
      }
      if (id.startsWith(EN_NAMESPACE_ID)) {
        const ns = id.slice(EN_NAMESPACE_ID.length);
        if (!names.has(ns)) this.error(`en.json has no namespace "${ns}"`);
        return namespaceModule({ [ns]: en[ns] });
      }
      return null;
    },
    transform(code, id) {
      if (!id.startsWith(srcDir) || !/\.[cm]?[jt]sx?$/.test(id)) return null;
      // src/i18n names every shard root as data (merge-shards.ts's table);
      // only the code that renders a root's strings brings them.
      const inI18n = id.startsWith(i18nDir);
      // Read with its comments gone (first-visit round, 2026-12-19): a word in
      // a comment renders nothing, yet merge-shards.ts's note naming the
      // account page's namespace put those 20 KB of strings in the entry, and
      // button.tsx's note on its variants put the old hero section's there.
      const used = englishNamedIn(codeOf(code), names).filter((ns) => !(inI18n && shardRoots.has(ns.split(":")[0])));
      if (used.length === 0) return null;
      const imports = used.map((ns) => `import ${JSON.stringify((ns.includes(":") ? EN_PART_ID : EN_NAMESPACE_ID) + ns)};`).join("");
      return { code: imports + code, map: null };
    },
  };
};

// ---- The icons a page loads arrive as one file, not thirty (load-time round, 2026-12-24) ----
//
// Rollup gives every module that a different set of lazy pages shares a chunk
// of its own, and each lucide-react icon is a module of its own: a build of
// 2026-12-24 shipped 84 icon chunks of 300-600 bytes each (38 KB in all), and
// a first visit to /jobs fetched about 30 of them, every one a request queued
// behind the others on a phone. Every icon no module of the entry imports
// statically now ships in one shared chunk, rb-icons, which a page that draws
// any of them loads once and then has cached for every other page. An icon
// the entry itself draws stays where Rollup puts it (the entry), so the entry
// never grows by an icon only a page draws. The chunk's name starts with a
// letter (the underscore rule, chunkFileNames below).
export const ICON_CHUNK = "rb-icons";
// One icon's own file; icons/index.js, which re-exports them all, is not one.
const LUCIDE_ICON = /[\\/]node_modules[\\/]lucide-react[\\/]dist[\\/]esm[\\/]icons[\\/](?!index\.js$)[^\\/]+\.js$/;

type ChunkModuleInfo = { id: string; isEntry: boolean; importedIds: readonly string[]; code: string | null } | null;
type Wanted = Set<string> | "all";

/** One module's import and export statements, read from its code (comments gone). */
export function moduleStatements(code: string) {
  const imports: Array<{ spec: string; bindings: Array<{ local: string; imported: string }> }> = [];
  const sideEffects: string[] = [];
  const reexports: Array<{ spec: string; pairs: Array<{ imported: string; exported: string }> }> = [];
  const stars: Array<{ spec: string; as: string | null }> = [];
  const localExports: Array<{ local: string; exported: string }> = [];
  const pairList = (list: string) => list.split(",").map((x) => x.trim().replace(/^type\s+/, "")).filter(Boolean).map((x) => {
    const [a, b] = x.split(/\s+as\s+/).map((y) => y.trim().replace(/^["']|["']$/g, ""));
    return { a, b: b ?? a };
  });
  for (const m of code.matchAll(/\bimport\s+(?!type\s)([\w$*{][^'";]*?)\s+from\s*(['"])([^'"]+)\2/g)) {
    const clause = m[1].trim();
    const bindings: Array<{ local: string; imported: string }> = [];
    const ns = /\*\s*as\s+([\w$]+)/.exec(clause);
    if (ns) bindings.push({ local: ns[1], imported: "*" });
    const named = /\{([^}]*)\}/.exec(clause);
    if (named) for (const { a, b } of pairList(named[1])) bindings.push({ local: b, imported: a });
    const def = /^([\w$]+)\s*(?:,|$)/.exec(clause);
    if (def) bindings.push({ local: def[1], imported: "default" });
    imports.push({ spec: m[3], bindings });
  }
  for (const m of code.matchAll(/\bimport\s*(['"])([^'"]+)\1/g)) sideEffects.push(m[2]);
  for (const m of code.matchAll(/\bexport\s*\{([^}]*)\}\s*from\s*(['"])([^'"]+)\2/g)) {
    reexports.push({ spec: m[3], pairs: pairList(m[1]).map(({ a, b }) => ({ imported: a, exported: b })) });
  }
  for (const m of code.matchAll(/\bexport\s*\*\s*(?:as\s+([\w$]+)\s*)?from\s*(['"])([^'"]+)\2/g)) stars.push({ spec: m[3], as: m[1] ?? null });
  for (const m of code.matchAll(/\bexport\s*\{([^}]*)\}(?!\s*from)/g)) {
    for (const { a, b } of pairList(m[1])) localExports.push({ local: a, exported: b });
  }
  // The code with every statement above taken out: what a local name must
  // appear in to count as used by the module's own code.
  const body = code
    .replace(/\bimport\s+(?!type\s)[\w$*{][^'";]*?\s+from\s*(['"])[^'"]+\1;?/g, "")
    .replace(/\bimport\s*(['"])[^'"]+\1;?/g, "")
    .replace(/\bexport\s*\{[^}]*\}\s*(?:from\s*(['"])[^'"]+\1)?;?/g, "")
    .replace(/\bexport\s*\*\s*(?:as\s+[\w$]+\s*)?from\s*(['"])[^'"]+\1;?/g, "");
  return { imports, sideEffects, reexports, stars, localExports, body };
}

/** The module among `deps` that `spec`, written in `from`, names; null when none can be told. */
export function depFor(spec: string, from: string, deps: readonly string[], srcDir = SRC_DIR): string | null {
  const bare = (id: string) => id.split("?")[0];
  if (deps.includes(spec)) return spec;
  let base: string | null = null;
  if (spec.startsWith(".")) base = path.resolve(path.dirname(bare(from)), spec);
  else if (spec.startsWith("@/")) base = path.join(srcDir, spec.slice(2));
  if (base) {
    const hit = deps.find((d) => { const b = bare(d); return b === base || b.startsWith(`${base}.`) || b.startsWith(`${base}${path.sep}index.`); });
    return hit ?? null;
  }
  if (/^[\w@]/.test(spec) && !spec.startsWith("\0")) {
    const hits = deps.filter((d) => d.includes(`${path.sep}node_modules${path.sep}${spec}${path.sep}`) || d.includes(`/node_modules/${spec}/`));
    return hits.length === 1 ? hits[0] : null;
  }
  return null;
}

/**
 * What the entry loads through static imports, as Rollup will include it: the
 * entry's modules, following an import only for the names it takes.
 *
 * A package's index that only re-exports (lucide-react's, which re-exports all
 * 1,500 icons; react-i18next's, which re-exports Trans) leads only to the files
 * of the names a module imports from it. Followed whole, it made every icon
 * and the Trans component look like the entry's, and pinning them there
 * moved 7 KB of code only lazy pages run into the entry (build of
 * 2026-12-24). An import whose module cannot be told is followed whole.
 */
export function entryStaticGraph(ids: Iterable<string>, info: (id: string) => ChunkModuleInfo): { modules: Set<string>; icons: Set<string>; reexportedOnly: Set<string> } {
  const wanted = new Map<string, Wanted>();
  const queue: string[] = [];
  const want = (id: string, names: Wanted) => {
    const had = wanted.get(id);
    if (had === "all") return;
    if (names === "all") { wanted.set(id, "all"); queue.push(id); return; }
    const next = new Set(had ?? []);
    const before = had ? had.size : -1;
    for (const n of names) next.add(n);
    if (next.size !== before) { wanted.set(id, next); queue.push(id); }
  };
  for (const id of ids) if (info(id)?.isEntry) want(id, "all");
  const parsed = new Map<string, ReturnType<typeof moduleStatements>>();
  while (queue.length) {
    const id = queue.pop()!;
    const m = info(id);
    if (!m) continue;
    const names = wanted.get(id)!;
    const has = (n: string) => names === "all" || names.has(n);
    let st = parsed.get(id);
    if (!st) { st = moduleStatements(codeOf(m.code ?? "")); parsed.set(id, st); }
    const deps = m.importedIds;
    const told = new Set<string>();
    const localOf = new Map<string, { dep: string; imported: string }>();
    for (const imp of st.imports) {
      const dep = depFor(imp.spec, id, deps);
      if (!dep) continue;
      told.add(dep);
      const used: Wanted = new Set();
      for (const b of imp.bindings) {
        localOf.set(b.local, { dep, imported: b.imported });
        if (new RegExp(`(?<![\\w$.])${b.local.replace(/\$/g, "\\$")}(?![\\w$])`).test(st.body)) {
          if (b.imported === "*") { want(dep, "all"); continue; }
          used.add(b.imported);
        }
      }
      if (imp.bindings.length === 0) want(dep, new Set());
      else want(dep, used);
    }
    for (const spec of st.sideEffects) { const dep = depFor(spec, id, deps); if (dep) { told.add(dep); want(dep, new Set()); } }
    for (const re of st.reexports) {
      const dep = depFor(re.spec, id, deps);
      if (!dep) continue;
      told.add(dep);
      // A re-export nobody asked for brings nothing.
      const take = new Set(re.pairs.filter((p) => has(p.exported)).map((p) => p.imported));
      if (take.size) want(dep, take);
    }
    for (const star of st.stars) {
      const dep = depFor(star.spec, id, deps);
      if (!dep) continue;
      told.add(dep);
      if (star.as) { if (has(star.as)) want(dep, "all"); }
      else if (names === "all" || names.size) want(dep, names);
    }
    for (const ex of st.localExports) {
      const from = localOf.get(ex.local);
      if (from && has(ex.exported)) want(from.dep, from.imported === "*" ? "all" : new Set([from.imported]));
    }
    for (const dep of deps) if (!told.has(dep)) want(dep, "all");
  }
  const modules = new Set(wanted.keys());
  const icons = new Set([...modules].filter((id) => LUCIDE_ICON.test(id)).map((id) => id.split(/[\\/]/).pop()!));
  // What the entry's modules import without taking anything from it: the
  // rest of a package index's re-exports (react-i18next's Trans and the
  // components it renders, today). Not the entry's, but Rollup would move
  // each into the entry's chunk with the index that names it, so each is
  // given a chunk (manualChunksFor).
  const reexportedOnly = new Set<string>();
  const seen = new Set<string>();
  const all = [...modules];
  while (all.length) {
    const id = all.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    if (!modules.has(id)) reexportedOnly.add(id);
    for (const dep of info(id)?.importedIds ?? []) if (!seen.has(dep)) all.push(dep);
  }
  return { modules, icons, reexportedOnly };
}

/** The chunk for what a package index re-exports that only lazy pages take (react-i18next's Trans). */
export const REEXPORTED_CHUNK = "rb-reexported";

/** The manual chunk for an icon: the shared icon chunk for one only lazy pages draw, else none. */
export function chunkGroupFor(id: string, entryIcons: ReadonlySet<string>): string | undefined {
  if (!LUCIDE_ICON.test(id)) return undefined;
  return entryIcons.has(id.split(/[\\/]/).pop()!) ? undefined : ICON_CHUNK;
}

/**
 * THE ENTRY IS NAMED A MANUAL CHUNK OF ITS OWN, SO NOTHING LEAVES IT.
 *
 * Rollup moves every static dependency of a manual chunk's module into that
 * chunk unless the dependency is in a manual chunk already. The icons depend
 * on lucide's createLucideIcon and on React, so a lone rb-icons chunk took
 * React out of the entry and the entry imported the icon chunk (88 KB) on
 * every page: measured, the entry and its static imports grew from 207 to
 * 220 KB gzip. Every module the entry loads statically is therefore assigned
 * the entry's own name, ENTRY_CHUNK: the chunk that holds the entry module is
 * the entry chunk, and it holds exactly what the entry chunk held before, in
 * the same order, under the same file name (assets/index-[hash].js).
 */
export const ENTRY_CHUNK = "index";

/** Rollup's manualChunks, reading the entry's static graph once per build. */
export function manualChunksFor() {
  let graph: ReturnType<typeof entryStaticGraph> | null = null;
  return (id: string, meta: { getModuleIds: () => IterableIterator<string>; getModuleInfo: (id: string) => ChunkModuleInfo }) => {
    graph ??= entryStaticGraph(meta.getModuleIds(), meta.getModuleInfo);
    if (graph.modules.has(id)) return ENTRY_CHUNK;
    const icons = chunkGroupFor(id, graph.icons);
    if (icons) return icons;
    // Pinned or not, Rollup would pull it in with the index that names it.
    if (graph.reexportedOnly.has(id)) return REEXPORTED_CHUNK;
    return undefined;
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    // PORT lets the preview harness assign a free port (multiple sessions run
    // dev servers against this repo); default stays 8080 for humans.
    port: Number(process.env.PORT) || 8080,
  },
  plugins: [react(), mode === "development" && componentTagger(), enNamespaces(), buildStamp(), prerenderSeo()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    // A web font is always its own file (B12): index.html's faces name
    // src/assets/fonts, and the two under Vite's 4 KB inlining line would
    // otherwise ride every baked page's head as base64. As files they get a
    // hashed /assets/ address and the year-long immutable cache.
    assetsInlineLimit: (file: string) => (/\.woff2$/i.test(file) ? false : undefined),
    rollupOptions: {
      output: {
        // Vite's own pattern, except that a chunk named after a virtual module
        // (the namespace chunks above, whose ids start with a NUL that Rollup
        // turns into "_") does not ship as a file whose name starts with an
        // underscore: some static hosts treat those as private and do not
        // serve them, and a page whose strings 404 cannot load.
        chunkFileNames: (chunk) => `assets/${chunk.name.replace(/^_+/, "")}-[hash].js`,
        // The icons only pages draw, in one chunk (ICON_CHUNK above).
        manualChunks: manualChunksFor(),
      },
    },
  },
}));
