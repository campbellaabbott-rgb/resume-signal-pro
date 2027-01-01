#!/usr/bin/env node
// THE PUSH HOOK'S TESTS: the ones a push can break, not all 1,968 files
// (owner, 2026-12-20). CI runs the whole suite on six runners in about ten
// minutes, and nothing merges before CI is green, so the hook's job is a
// fast first read on this laptop rather than the full net: the full suite
// here took about 45 minutes a push and held the machine's one suite slot.
//
// Which tests: every changed test file, every test file whose text names a
// changed file (most guards here read source with readFileSync, which no
// import graph sees), and `vitest related` for the import graph. A change to
// what every test stands on (the test config, the helpers, the installs)
// runs the whole suite, and so does PUSH_FULL_SUITE=1.
//
// Input: PUSH_CHANGED, the changed paths one per line, or "ALL".
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const TEST = /\.test\.(ts|tsx)$/;

/** Paths whose change can move any test: the whole suite runs. */
export const RUNS_EVERYTHING = [
  /^package(-lock)?\.json$/, /^bun\.lockb?$/, /^vite\.config\./, /^vitest\.config\./, /^tsconfig/,
  /^src\/test\/(helpers|setup)/, /^src\/test\/[^/]*setup[^/]*\.(ts|tsx)$/, /^scripts\/push-tests\.mjs$/,
];

/** The strings a test would carry if it read or imported this path. */
export function namesOf(path) {
  const noExt = path.replace(/\.[^./]+$/, "");
  const parts = noExt.split("/");
  const out = new Set([path, noExt]);
  if (parts.length >= 2) out.add(parts.slice(-2).join("/"));
  return [...out];
}

/** Pure: which test files to run for these changed paths, or "ALL". */
export function pick(changed, tests, read) {
  if (changed === "ALL") return "ALL";
  const paths = changed.filter(Boolean);
  if (paths.some((p) => RUNS_EVERYTHING.some((re) => re.test(p)))) return "ALL";
  const picked = new Set(paths.filter((p) => TEST.test(p) && tests.includes(p)));
  const names = paths.filter((p) => !TEST.test(p)).flatMap(namesOf);
  if (names.length) {
    for (const t of tests) {
      if (picked.has(t)) continue;
      const text = read(t);
      if (names.some((n) => text.includes(n))) picked.add(t);
    }
  }
  return [...picked].sort();
}

/**
 * The changed files handed to `vitest related`, the import graph. Data and
 * translations are left out (2026-12-20): src/data/changelog.ts alone pulled
 * 503 of 1,968 files into a changelog push, about twenty minutes and a load
 * that timed out an unrelated test, because every page imports them. The
 * tests that judge those files read them by path, and the name match above
 * still picks those.
 */
export function relatedSources(changed, isFile = () => true) {
  return changed.filter((p) => !TEST.test(p) && /\.(ts|tsx|mjs|js)$/.test(p) && !/^src\/(data|i18n)\//.test(p) && isFile(p));
}

function walk(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (TEST.test(e.name)) out.push(relative(ROOT, p).split(sep).join("/"));
  }
  return out;
}

function vitest(args) {
  console.log(`[push-tests] npx vitest ${args.length > 6 ? `${args.slice(0, 6).join(" ")} … (${args.length} args)` : args.join(" ")}`);
  return spawnSync("npx", ["vitest", ...args], { cwd: ROOT, stdio: "inherit" }).status ?? 1;
}

function main() {
  const raw = process.env.PUSH_FULL_SUITE === "1" ? "ALL" : (process.env.PUSH_CHANGED ?? "ALL");
  const changed = raw.trim() === "ALL" ? "ALL" : raw.split("\n").map((s) => s.trim()).filter(Boolean);
  const tests = walk(join(ROOT, "src"));
  const chosen = pick(changed, tests, (t) => { try { return readFileSync(join(ROOT, t), "utf8"); } catch { return ""; } });
  if (chosen === "ALL") {
    console.log("[push-tests] the whole suite: this push changes what every test stands on (or PUSH_FULL_SUITE=1 / no scope)");
    process.exit(vitest(["run"]));
  }
  const sources = relatedSources(changed, (p) => existsSync(join(ROOT, p)) && statSync(join(ROOT, p)).isFile());
  console.log(`[push-tests] ${changed.length} changed path(s): ${chosen.length} test file(s) name or are one of them; ${sources.length} source file(s) for vitest related`);
  let status = 0;
  // Never `vitest run` with no files: that is the whole suite.
  if (chosen.length) status = vitest(["run", ...chosen]) || status;
  if (sources.length) status = vitest(["related", "--run", "--passWithNoTests", ...sources]) || status;
  if (!chosen.length && !sources.length) console.log("[push-tests] ✓ no test reads or imports what this push changed (CI still runs the whole suite)");
  process.exit(status);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
