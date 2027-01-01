/**
 * WHERE A VERIFY SECTION READS IN THE RUN (scripts/verify-deploy.d/README.md).
 *
 * verify-deploy.sh sources its sections in name order, and a section meant
 * to read after the others does so by its rung: the count of z's after its
 * "99" (a 99zzz- section is one rung below a 99zzzz- one). A test that pinned
 * its own section as the LAST name held only until the next round added its
 * section a rung higher, and then went red although nothing it judged had
 * changed: round 2 (lane fix/1122-connector-r2) turned round 1's test red
 * that way. What a section's test can keep is this: every other section on
 * its rung or below sorts before it, and every section on a higher rung sorts
 * after it, in byte order, under en-US collation and with the dash ignored.
 */

/** The count of z's after a section name's "99"; -1 for a name off the 99 ladder. */
export const rungOf = (name: string): number => /^99(z*)-/.exec(name)?.[1].length ?? -1;

const byBytes = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const ORDERS: ReadonlyArray<readonly [string, (a: string, b: string) => number]> = [
  ["byte order", byBytes],
  ["en-US collation", (a, b) => a.localeCompare(b, "en-US")],
  ["byte order with the dash ignored", (a, b) => byBytes(a.replace(/-/g, ""), b.replace(/-/g, ""))],
];

/**
 * Every way `name` is out of place among `names`: another section on its rung
 * or below that sorts after it, or one on a higher rung that sorts before it,
 * in any of the three orders. Empty when it is in place.
 */
export function outOfPlace(names: readonly string[], name: string): string[] {
  if (!names.includes(name)) return [`${name} is not among the sections`];
  const own = rungOf(name);
  const bad: string[] = [];
  for (const [how, cmp] of ORDERS) {
    for (const other of names) {
      if (other === name) continue;
      const higher = rungOf(other) > own;
      const after = cmp(other, name) > 0;
      if (higher !== after) bad.push(`${other} (rung ${rungOf(other)}) sorts ${after ? "after" : "before"} ${name} (rung ${own}) in ${how}`);
    }
  }
  return bad;
}
