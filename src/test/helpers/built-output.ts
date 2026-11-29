/**
 * WHEN A GUARD ON BUILT OUTPUT MAY SKIP.
 *
 * A handful of suites read dist/ -- the sitemap, the prerendered pages, the
 * preload hints -- and dist/ exists only after `npm run build`. Locally they
 * skip without it, which is right: a developer running one test file has not
 * built. But CI ran vitest BEFORE its build, so on every run until 2026-10-10
 * they skipped there too, and the soft-404 sitemap guards had never executed
 * anywhere. A skip is not a pass, and a gate that skips every time is no gate.
 *
 * So the CI job that builds first sets RB_REQUIRE_DIST=1, and under it a
 * missing dist/ is NOT a reason to skip: the suite runs and fails on the
 * absent file, by name. Every suite that reads dist/ skips through this
 * helper, and the `built-output` job in .github/workflows/ci.yml selects its
 * suites by that skip call, so a new dist/ guard joins the job by using it.
 *
 * A STALE dist/ IS NOT THIS CHECKOUT'S BUILD (S10-172). A dist/ left by an
 * earlier build was judged as if it were this one: the pre-push hook runs
 * the whole suite, so a push was passed or failed on pages built from other
 * code. When nobody required the build, a dist/index.html older than the
 * newest of its inputs (src/ less its tests, the prerender scripts,
 * index.html, vite.config.ts) is a skip too, and the reason is printed.
 * public/ is not counted: the bake itself rewrites public/sitemap.xml and
 * public/llms.txt after it writes dist/index.html, so every fresh build
 * would read as stale. Under RB_REQUIRE_DIST=1 nothing here skips: CI builds
 * first.
 */
import { readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

export const DIST_REQUIRED = process.env.RB_REQUIRE_DIST === "1";

const ROOT = resolve(__dirname, "../../..");

/** The newest file a build reads under `dir`: no tests, nothing under a test folder. */
function newestUnder(dir: string, keep: (name: string) => boolean = () => true, deep = true): { file: string; mtimeMs: number } | null {
  let best: { file: string; mtimeMs: number } | null = null;
  const walk = (d: string) => {
    let entries: import("node:fs").Dirent[];
    try { entries = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) {
        if (!deep || e.name === "test" || e.name === "__tests__" || e.name === "node_modules") continue;
        walk(p);
      } else if (e.isFile() && keep(e.name) && !/\.test\.[cm]?[jt]sx?$/.test(e.name)) {
        let m: number;
        try { m = statSync(p).mtimeMs; } catch { continue; }
        if (!best || m > best.mtimeMs) best = { file: p, mtimeMs: m };
      }
    }
  };
  walk(dir);
  return best;
}

/**
 * Is `root`'s dist/ older than what it was built from? Null when there is no
 * dist/index.html to judge (absence is skipWithoutDist's other half), else
 * the newest input that postdates the build, or false when none does.
 */
export function staleDist(root: string = ROOT): string | false | null {
  const built = join(root, "dist", "index.html");
  let builtAt: number;
  try { builtAt = statSync(built).mtimeMs; } catch { return null; }
  const inputs = [
    newestUnder(join(root, "src")),
    newestUnder(join(root, "scripts"), (n) => n.startsWith("prerender"), false),
    ...["index.html", "vite.config.ts"].map((f) => {
      try { return { file: join(root, f), mtimeMs: statSync(join(root, f)).mtimeMs }; } catch { return null; }
    }),
  ].filter((x): x is { file: string; mtimeMs: number } => x !== null);
  const newest = inputs.reduce<{ file: string; mtimeMs: number } | null>((a, b) => (!a || b.mtimeMs > a.mtimeMs ? b : a), null);
  return newest && newest.mtimeMs > builtAt ? newest.file.slice(root.length + 1) : false;
}

/** This checkout's dist/ is older than its inputs: read once per test file, and said. */
export const DIST_STALE: boolean = (() => {
  const s = staleDist();
  if (s && !DIST_REQUIRED) {
    console.warn(`[built-output] SKIPPED the dist/ guards: dist/index.html is older than ${s}, so it is not this checkout's build. Run npm run build, or set RB_REQUIRE_DIST=1 to judge it anyway.`);
  }
  return Boolean(s);
})();

/**
 * For `describe.skipIf(...)` / `it.skipIf(...)`: skip when the output is absent
 * or older than its inputs, AND nobody required it.
 */
export function skipWithoutDist(present: boolean, required: boolean = DIST_REQUIRED, stale: boolean = DIST_STALE): boolean {
  return !required && (!present || stale);
}
