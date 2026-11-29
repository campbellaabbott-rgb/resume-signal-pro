/**
 * NO TWO MIGRATIONS SHARE A STAMP (S10-173).
 *
 * A migration is ordered, recorded and named by the 14-digit stamp its file
 * name starts with: the staged runner records it under that stamp, the
 * deploy ledger matches applied files by it, and every afterMigrations rule
 * in docs/deploy-ledger.json names one. Two files under one stamp are one
 * entry to all of them, so one of the two can be counted as applied while it
 * never ran, or run in an order nobody chose. Nothing enforced it: a few
 * migrations' own tests check their own stamp, and deploy-ledger --overlap
 * compares files and functions, not stamps. Parallel lanes that each take a
 * placeholder stamp are exactly how a second one would arrive.
 *
 * One duplicate is already on main and stays, by name: 20260705120000 is the
 * stamp of both application_resume_version and fix_correction_logging, both
 * applied in July. The allowlist holds exactly that stamp and fails the day
 * it no longer needs to.
 */
import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

const MIGRATIONS = resolve(__dirname, "../../supabase/migrations");

/** Stamps that may name more than one file, each with the files it names. Only shrinks. */
const SHARED_STAMPS: Readonly<Record<string, readonly string[]>> = {
  "20260705120000": ["20260705120000_application_resume_version.sql", "20260705120000_fix_correction_logging.sql"],
};

/** Every stamp that names more than one .sql file, with the files. Pure. */
function sharedStamps(files: readonly string[]): Map<string, string[]> {
  const by = new Map<string, string[]>();
  for (const f of files.filter((x) => x.endsWith(".sql"))) {
    const stamp = f.slice(0, 14);
    by.set(stamp, [...(by.get(stamp) ?? []), f].sort());
  }
  return new Map([...by].filter(([, fs]) => fs.length > 1));
}

describe("no two migrations share a stamp", () => {
  const files = readdirSync(MIGRATIONS);

  it("names every migration by a 14-digit stamp and an underscore", () => {
    const sql = files.filter((f) => f.endsWith(".sql"));
    expect(sql.length, "no migration was read: the folder moved").toBeGreaterThan(500);
    expect(sql.filter((f) => !/^\d{14}_/.test(f)), "a migration whose name does not start with its stamp").toEqual([]);
  });

  it("finds a shared stamp, so the check below can fail", () => {
    const fixture = ["20261121100000_a.sql", "20261121100000_b.sql", "20261121100001_c.sql", "20261121100000_notes.md"];
    expect([...sharedStamps(fixture)]).toEqual([["20261121100000", ["20261121100000_a.sql", "20261121100000_b.sql"]]]);
  });

  it("gives no stamp to two files but the one already on main", () => {
    const shared = Object.fromEntries(sharedStamps(files));
    const unexpected = Object.entries(shared).filter(([stamp]) => !(stamp in SHARED_STAMPS));
    expect(unexpected, "two migrations share a stamp: give the newer one its own (the integrator assigns final stamps)").toEqual([]);
    // The allowlist is exact, and goes when the duplicate does.
    for (const [stamp, names] of Object.entries(SHARED_STAMPS)) {
      expect(shared[stamp], `${stamp} no longer names two files: take it off SHARED_STAMPS`).toEqual([...names].sort());
    }
  });
});
