// @vitest-environment node
/**
 * THE CONNECTOR'S SHARED-BOARD LIST AND THE BUILD THAT SHIPS IT MOVE TOGETHER (board .104 review, 2026-11-19).
 *
 * WHAT HAPPENED. agent-mcp gives no employer facts for a board name two hiring systems carry, from a copy of
 * src/lib/board-collisions.ts kept byte-identical in its own folder
 * (the-connector-refuses-the-same-shared-board-names-as-the-site.test.ts). Board .104 retires workable:afg, so
 * the regenerated list drops the afg row and the copy follows: the connector should now answer
 * employer_hiring_record and employer_growth for Afg, as the site does. But a copy that is right in the repo
 * is the old one in production until agent-mcp is redeployed, and the deploy ledger lists a function for
 * redeploy only when its build string moves; a live stamp whose own folder changed is its MUST BUMP refusal
 * (scripts/deploy-ledger.mjs changedSinceStamp, exit 2). The .104 lane changed the copy under the build
 * agent-mcp already carried, and nothing in the suite said so: the ledger would have said it on deploy day.
 *
 * THE PROPERTY. Pinned as the catalogue copy pins layoff-filings' build (S8-124,
 * a-copy-of-the-catalogue-drifts-the-day-the-catalogue-moves.test.ts), but as a floor, so a later agent-mcp
 * build needs no edit here: PIN holds the list's hash and the first agent-mcp build stamped with that list in
 * the tree. agent-mcp must carry that build or a later one. A build declared while the list still held afg
 * (2026-11-18.1 on the .104 lane's base, 2026-11-18.2 on main, 2026-11-19.1 on api4/od16-federal's branch)
 * can never be that first build: none of them can tell a deploy of this list from what is live.
 *
 * WHO WRITES THE STAMP. Not the .104 lane: agent-mcp/index.ts is held by api4/od16-federal in the claims
 * register, and that lane merges only after .104 has deployed and verified, so it cannot carry .104's stamp
 * either. The commit that merges board .104 does both halves: it stamps agent-mcp above every build the
 * function has carried (2026-11-19.2, or live + 1 if that is later; not 2026-11-19.1, which od16's branch
 * already declares on other code) and writes that build in PIN.from. api4/od16-federal then takes live + 1 at
 * its own merge, as its reservation says. Until then PIN.from is null and the second case below FAILS, on
 * purpose: it is the merge step, written where the push gate reads it.
 *
 * When the list moves again (every census merge regenerates it), bump agent-mcp's FN_BUILD in the same merge
 * and write the new hash in PIN.list and that build in PIN.from.
 */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildAtLeast, buildOf } from "../../scripts/deploy-ledger.mjs";

const ROOT = resolve(__dirname, "../..");
const COPY = "supabase/functions/agent-mcp/board-collisions.ts";
type Pin = { list: string; from: string | null };
/** The list agent-mcp carries (sha256, first 16) and the first build stamped with it: null until the merge that ships the list writes one. */
const PIN: Pin = { list: "999269d16a267ee7", from: "agent-mcp.2026-12-12.1" };
/** Declared while the list still held afg. */
const BEFORE_THE_LIST_MOVED = ["agent-mcp.2026-11-18.1", "agent-mcp.2026-11-18.2", "agent-mcp.2026-11-19.1"];
const STEP = "stamp agent-mcp above every build it has carried (agent-mcp.2026-11-19.2, or live + 1 if that is later) in the commit that merges this list, and write that build in PIN.from";

/** null when `build` may ship the list hashed `list`; otherwise what to do. */
function unstamped(list: string, build: string | null, pin: Pin = PIN): string | null {
  if (list !== pin.list) {
    return `${COPY} changed (${list}, pinned ${pin.list}): bump agent-mcp's FN_BUILD in the same merge, and write the new hash in PIN.list and that build in PIN.from`;
  }
  if (!pin.from) {
    return `no agent-mcp build has been stamped for the shared-board list ${pin.list}: it ships under ${build ?? "no readable build"}, declared on the list before it, so the deploy ledger answers MUST BUMP; ${STEP}`;
  }
  if (BEFORE_THE_LIST_MOVED.includes(pin.from)) return `PIN.from ${pin.from} was declared while the list still held afg; ${STEP}`;
  if (!build || !buildAtLeast(build, pin.from)) {
    return `agent-mcp carries ${build ?? "no readable build"}, below ${pin.from}, the first build stamped for the shared-board list ${pin.list}: it must carry that build or a later one`;
  }
  return null;
}

const listHash = () => createHash("sha256").update(readFileSync(resolve(ROOT, COPY))).digest("hex").slice(0, 16);

describe("the connector's shared-board list and the build that ships it move together", () => {
  it("the list agent-mcp carries is the pinned one: board .104's, without the afg row", () => {
    expect(listHash()).toBe(PIN.list);
    expect(readFileSync(resolve(ROOT, COPY), "utf8")).not.toMatch(/\["afg",/);
  });

  it("agent-mcp carries a build stamped for this list (fails on grow/104-board until the commit that merges board .104 stamps agent-mcp and writes PIN.from)", () => {
    const build = buildOf("agent-mcp", readFileSync(resolve(ROOT, "supabase/functions/agent-mcp/index.ts"), "utf8"));
    expect(unstamped(listHash(), build)).toBeNull();
  });

  it("TEETH: no stamp recorded, a stamp from before the list moved, a build below the stamp and a list that moved again are each refused", () => {
    const pin = (from: string | null): Pin => ({ list: PIN.list, from });
    expect(unstamped(PIN.list, "agent-mcp.2026-11-18.2", pin(null))).toMatch(/no agent-mcp build has been stamped .* ships under agent-mcp\.2026-11-18\.2.*MUST BUMP; stamp agent-mcp above every build/);
    expect(unstamped(PIN.list, "agent-mcp.2026-11-25.4", pin(null)), "a later build on main does not stamp the list by itself").toMatch(/no agent-mcp build has been stamped/);
    for (const b of BEFORE_THE_LIST_MOVED) expect(unstamped(PIN.list, b, pin(b)), b).toMatch(/was declared while the list still held afg/);
    const stamped = pin("agent-mcp.2026-11-19.2");
    for (const b of ["agent-mcp.2026-11-19.1", "agent-mcp.2026-11-18.2", "public-api.2026-11-20.1"]) expect(unstamped(PIN.list, b, stamped), b).toMatch(/below agent-mcp\.2026-11-19\.2/);
    expect(unstamped(PIN.list, null, stamped)).toMatch(/no readable build, below/);
    for (const b of ["agent-mcp.2026-11-19.2", "agent-mcp.2026-11-19.10", "agent-mcp.2026-11-20.1"]) expect(unstamped(PIN.list, b, stamped), b).toBeNull();
    expect(unstamped("0123456789abcdef", "agent-mcp.2026-11-20.1", stamped)).toMatch(/changed \(0123456789abcdef, pinned 999269d16a267ee7\): bump agent-mcp's FN_BUILD/);
  });
});
