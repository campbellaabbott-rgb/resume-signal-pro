/**
 * The offline test bake's clock follows the ledger's own posting dates, so a
 * production build that rewrites the checkout's ledger (builtAt = today, every
 * posting entry unchanged) does not move it. CI's "guards on the offline build"
 * step runs after `npm run build`; on 2026-12-19 builtAt alone put the clock
 * past every carried posting's keep window there, and the route-hint bake found
 * no posting page.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ledgerBuiltAt, ledgerDate } from "./helpers/bake-clock";

const LEDGER = JSON.parse(readFileSync(resolve(__dirname, "../../public/prerender-ledger.json"), "utf8"));

describe("the bake clock", () => {
  it("reads the same date from the committed ledger and from the ledger a build rewrote", () => {
    const rewritten = { ...LEDGER, builtAt: "2026-12-19" };
    expect(ledgerDate(rewritten)).toBe(ledgerDate(LEDGER));
    expect(ledgerBuiltAt()).toBe(ledgerDate(LEDGER));
  });

  it("is the latest posting's since, and builtAt only when no posting carries one", () => {
    expect(ledgerDate({ builtAt: "2026-12-19", postings: { a: { since: "2026-10-11" }, b: { since: "2026-10-18" } } })).toBe("2026-10-18T00:00:00.000Z");
    expect(ledgerDate({ builtAt: "2026-10-18", postings: {} })).toBe("2026-10-18T00:00:00.000Z");
    expect(() => ledgerDate({ postings: { a: { since: "x" } } })).toThrow();
  });
});
