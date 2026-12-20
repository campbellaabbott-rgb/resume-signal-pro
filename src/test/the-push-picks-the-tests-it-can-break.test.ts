// @vitest-environment node
/**
 * GUARDS scripts/push-tests.mjs, the push hook's test choice (2026-12-20).
 * CI runs the whole suite; the hook runs what a push can break. The shape this
 * catches: a selector that misses the guards which READ a file (most tests
 * here use readFileSync, which no import graph sees), or one that hands
 * vitest no file at all, which runs the whole suite.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { namesOf, pick, relatedSources } from "../../scripts/push-tests.mjs";

const TESTS = ["src/test/a.test.ts", "src/test/b.test.tsx", "src/test/c.test.ts"];
const TEXT: Record<string, string> = {
  "src/test/a.test.ts": `const SRC = readFileSync(resolve(root, "supabase/functions/job-board/filters.ts"), "utf8");`,
  "src/test/b.test.tsx": `import { reachCompare } from "@/lib/card-place";`,
  "src/test/c.test.ts": `expect(1).toBe(1);`,
};
const read = (t: string) => TEXT[t] ?? "";

describe("the push hook runs the tests a push can break", () => {
  it("a guard that reads a changed file by path is picked, though it imports nothing", () => {
    expect(pick(["supabase/functions/job-board/filters.ts"], TESTS, read)).toEqual(["src/test/a.test.ts"]);
  });
  it("an aliased import names the file by its last two segments", () => {
    expect(namesOf("src/lib/card-place.ts")).toContain("lib/card-place");
    expect(pick(["src/lib/card-place.ts"], TESTS, read)).toEqual(["src/test/b.test.tsx"]);
  });
  it("a changed test file runs itself", () => {
    expect(pick(["src/test/c.test.ts"], TESTS, read)).toEqual(["src/test/c.test.ts"]);
  });
  it("a docs-only push picks no test (and the script then hands vitest nothing)", () => {
    expect(pick(["docs/notes.md"], TESTS, read)).toEqual([]);
  });
  it("what every test stands on runs the whole suite", () => {
    for (const p of ["package.json", "vitest.config.ts", "vite.config.ts", "tsconfig.app.json", "src/test/helpers/bake-clock.ts", "scripts/push-tests.mjs", "bun.lock"]) {
      expect(pick([p], TESTS, read), p).toBe("ALL");
    }
    expect(pick("ALL", TESTS, read)).toBe("ALL");
  });
  it("data and translations reach vitest related by name only, not through every page that imports them", () => {
    expect(relatedSources(["src/data/changelog.ts", "src/i18n/changelog/de.json", "src/lib/card-place.ts", "src/test/c.test.ts", "docs/a.md", "package.json"]))
      .toEqual(["src/lib/card-place.ts"]);
  });
  it("the hook ignores a deno.lock that a test run rewrote, and nothing else", () => {
    const hook = readFileSync(resolve(__dirname, "../../scripts/hooks/pre-push"), "utf8");
    expect(hook).toContain("git status --porcelain --untracked-files=no 2>/dev/null | grep -vE '[ /]deno\\.lock$' || true)");
  });
  it("the script never runs `vitest run` with an empty list (that is the whole suite)", () => {
    const src = readFileSync(resolve(__dirname, "../../scripts/push-tests.mjs"), "utf8");
    expect(src).toMatch(/if \(chosen\.length\) status = vitest\(\["run", \.\.\.chosen\]\)/);
  });
  it("the hook calls it, and keeps PUSH_FULL_SUITE=1 for the whole suite", () => {
    const hook = readFileSync(resolve(__dirname, "../../scripts/hooks/pre-push"), "utf8");
    expect(hook).toMatch(/node scripts\/push-tests\.mjs/);
    expect(readFileSync(resolve(__dirname, "../../scripts/push-tests.mjs"), "utf8")).toMatch(/PUSH_FULL_SUITE === "1"/);
  });
});

describe("CI runs the whole suite, split six ways, behind one check", () => {
  const ci = readFileSync(resolve(__dirname, "../../.github/workflows/ci.yml"), "utf8");
  it("six shards, none cancelling another, each the plain suite with --shard", () => {
    expect(ci).toMatch(/shard: \[1, 2, 3, 4, 5, 6\]/);
    expect(ci).toMatch(/fail-fast: false/);
    expect(ci).toMatch(/npx vitest run --shard=\$\{\{ matrix\.shard \}\}\/6/);
  });
  it("vitest-all fails unless every shard succeeded", () => {
    expect(ci).toMatch(/vitest-all:\n    needs: vitest\n    if: \$\{\{ always\(\) \}\}/);
    expect(ci).toMatch(/\[ "\$RESULT" = "success" \] \|\| \{/);
  });
  it("only a pull request's older run is cancelled, never main's", () => {
    expect(ci).toMatch(/cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/);
  });
});
