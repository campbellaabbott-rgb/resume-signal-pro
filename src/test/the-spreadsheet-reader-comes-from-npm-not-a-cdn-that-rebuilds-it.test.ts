/**
 * esm.sh rebuilt xlsx@0.18.5 and served two different files from its caches, so
 * the lock's checksum refused whichever one a CI run was handed (2026-12-21,
 * main at 202512db7). A version on npm never changes; the reader comes from there.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(__dirname, "../../supabase/functions", p), "utf8");

describe("the Texas spreadsheet reader", () => {
  it("loads xlsx from npm, where a version's contents cannot change", () => {
    for (const f of ["layoff-filings/tx-xlsx.ts", "layoff-filings/warn_test.ts"]) {
      expect(read(f), f).toMatch(/from "npm:xlsx@0\.18\.5"/);
      expect(read(f), f).not.toMatch(/esm\.sh\/xlsx/);
    }
    const lock = JSON.parse(read("deno.lock")) as { npm: Record<string, { integrity: string }>; remote?: Record<string, string> };
    expect(lock.npm["xlsx@0.18.5"].integrity).toMatch(/^sha512-/);
    expect(Object.keys(lock.remote ?? {}).filter((u) => u.includes("/xlsx@"))).toEqual([]);
  });
});
