import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * The clock an offline test bake runs on: the day after the committed
 * public/prerender-ledger.json was built.
 *
 * An offline bake reads that committed ledger (no live one is fetched), and a
 * posting it carries keeps a real page for POSTING_STUB_KEEP_DAYS from the
 * ledger's dates; past that it bakes as a "No longer a page on this site"
 * stub. A test bake on the wall clock therefore broke on its own once the
 * ledger aged: built 2026-10-18, every carried posting turned into a stub on
 * 2026-12-17 and the route-hint tests found no posting page. Pinning the bake's
 * Date to the ledger's own date keeps the input and the clock in step, so the
 * same commit bakes the same pages on any day.
 */
export function ledgerBuiltAt(root = resolve(__dirname, "../../..")): string {
  return ledgerDate(JSON.parse(readFileSync(resolve(root, "public/prerender-ledger.json"), "utf8")));
}

/**
 * The ledger's own date: the latest day its posting entries were carried
 * ("since"), else its builtAt. A production build rewrites the checkout's
 * public/prerender-ledger.json with builtAt set to the wall clock and every
 * posting entry unchanged (CI's "guards on the offline build" step runs after
 * `npm run build`), so builtAt alone moved the test clock past every carried
 * posting's keep window there while the same test passed before the build.
 * The postings' own dates are the same before and after.
 */
export function ledgerDate(ledger: { builtAt?: unknown; postings?: Record<string, { since?: unknown }> }): string {
  let latest = NaN;
  for (const e of Object.values(ledger.postings ?? {})) {
    const t = Date.parse(String(e?.since ?? ""));
    if (Number.isFinite(t) && !(t <= latest)) latest = t;
  }
  if (!Number.isFinite(latest)) latest = Date.parse(String(ledger.builtAt ?? ""));
  if (!Number.isFinite(latest)) throw new Error("public/prerender-ledger.json has no readable posting date or builtAt");
  return new Date(latest).toISOString();
}

/** NODE_OPTIONS for a child `node scripts/prerender-seo.mjs` whose Date reads one day after the ledger was built. */
export function bakeClockEnv(root?: string, existing = process.env.NODE_OPTIONS ?? ""): { NODE_OPTIONS: string } {
  const now = Date.parse(ledgerBuiltAt(root)) + 86_400_000;
  const src = `const R=Date,o=${now}-R.now();globalThis.Date=class extends R{constructor(...a){a.length?super(...a):super(R.now()+o)}static now(){return R.now()+o}};`;
  const flag = `--import=data:text/javascript,${encodeURIComponent(src)}`;
  return { NODE_OPTIONS: `${existing} ${flag}`.trim() };
}

/**
 * Run fn (a child bake) with the checkout's public/prerender-ledger.json set to
 * the COMMITTED one, then put back whatever was there. A production build
 * rewrites that file in place (CI's "guards on the offline build" step runs
 * after `npm run build`): on 2026-12-19 the rewrite turned 991 of 1,494
 * carried postings into tombstones, an offline bake reads the checkout's file,
 * and the route-hint bake then wrote no posting page. The bake has no switch
 * for its ledger input, so the test restores the input itself; when the file
 * already matches the commit (every machine before a build) nothing is touched.
 */
export function withCommittedLedger<T>(fn: () => T, root = resolve(__dirname, "../../..")): T {
  const file = resolve(root, "public/prerender-ledger.json");
  let committed: string | null = null;
  try { committed = execFileSync("git", ["show", "HEAD:public/prerender-ledger.json"], { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }); } catch { committed = null; }
  const current = readFileSync(file, "utf8");
  if (committed === null || committed === current) return fn();
  writeFileSync(file, committed);
  try { return fn(); } finally { writeFileSync(file, current); }
}
