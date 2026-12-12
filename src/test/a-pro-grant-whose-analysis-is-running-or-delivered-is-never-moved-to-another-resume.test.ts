// @vitest-environment node
/**
 * A PRO GRANT WHOSE ANALYSIS IS RUNNING OR DELIVERED IS NEVER MOVED TO
 * ANOTHER RÉSUMÉ (MONEY-1118-01, the bug sweep of 2026-11-18).
 *
 * WHAT WAS WRONG. S14X-079 made a member's second press hand back the newest
 * unopened grant of the day, moved to the résumé of the new press, so a
 * reload or a second tab did not use one of the day's ten. "Unopened" was
 * read from consumed_at alone, and analyze-resume writes consumed_at only
 * after the analysis is delivered (and a failed stamp leaves it empty). So a
 * member who pressed Full Analysis for résumé A, and then for résumé B while
 * A's analysis was still being made, was handed A's grant pointed at B: B's
 * success page waited on A's run and was served A's analysis. The same
 * happened after delivery while the stamp was missing.
 *
 * NOW. create-checkout reads analysis_run_leases (a live lease on pro_<id>)
 * and purchased_content (a redemption of pro_<id>) for the day's open grants
 * and hands back only an idle one; when none is idle it mints, and the day's
 * cap still bounds the mint. An idle grant is still handed back, so S14X-079
 * keeps its point.
 *
 * Run against the shipped handler with only its network faked
 * (w4b-checkout-harness). The fake's order() keeps the table's own order, so
 * a test that needs "newest first" lays the rows out in that order itself.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { EdgeHandler } from "./helpers/edge-harness";
import { freshWorld, installDeno, loadCheckouts, post, type W4bWorld } from "./helpers/w4b-checkout-harness";

const MEMBER = { id: "00000000-0000-4000-8000-0000000118a1", email: "member@example.com" };
const DAY = 86_400_000;
const PERIOD_END = new Date(Date.now() + 20 * DAY).toISOString();
const RESUME_A = "00000000-0000-4000-8000-0000000000b1";
const RESUME_B = "00000000-0000-4000-8000-0000000000b2";
const RESUME_C = "00000000-0000-4000-8000-0000000000b3";
const OTHER_GRANT = "00000000-0000-4000-8000-0000000000c9";
let h: Record<string, EdgeHandler>;
let world: W4bWorld;

beforeAll(async () => {
  installDeno();
  h = await loadCheckouts(["create-checkout"]);
}, 240_000);
beforeEach(() => {
  world = freshWorld({ "jwt-member": MEMBER });
  world.db.rpcs.pro_entitlement_rows = (a) => ({
    data: a.p_user_id === MEMBER.id ? [{ tier: "pro", status: "active", current_period_end: PERIOD_END, bound: true }] : [],
    error: null,
  });
});

const press = async (tempSessionId: string) => {
  const res = await post(h["create-checkout"], "create-checkout", { currency: "usd", tempSessionId }, { bearer: "jwt-member" });
  return { status: res.status, body: await res.json() as { sessionId?: string; proIncluded?: boolean; fairUse?: boolean } };
};
const grants = () => world.db.rows("pro_grants");
const grantOf = (sessionId: string | undefined) => grants().find((g) => `pro_${g.id}` === sessionId);
const liveLease = (sessionId: string) =>
  world.db.rows("analysis_run_leases").push({ session_id: sessionId, holder: "run-1", expires_at: new Date(Date.now() + 5 * 60_000).toISOString() });
const lapsedLease = (sessionId: string) =>
  world.db.rows("analysis_run_leases").push({ session_id: sessionId, holder: "run-0", expires_at: new Date(Date.now() - 60_000).toISOString() });
const redeemed = (sessionId: string) =>
  world.db.rows("purchased_content").push({ stripe_session_id: sessionId, product_type: "full_analysis", generated_content: { shareId: "share-a" } });

describe("a grant whose analysis has begun keeps its résumé", () => {
  it("a run holding a live lease: the second résumé is minted a grant of its own, and the running one still names the first", async () => {
    const a = await press(RESUME_A);
    expect(a.body.proIncluded).toBe(true);
    liveLease(a.body.sessionId!);
    const b = await press(RESUME_B);
    expect(b.status).toBe(200);
    expect(b.body.proIncluded).toBe(true);
    expect(b.body.sessionId).not.toBe(a.body.sessionId);
    expect(grants()).toHaveLength(2);
    expect(grantOf(a.body.sessionId)?.resume_session_id).toBe(RESUME_A);
    expect(grantOf(b.body.sessionId)?.resume_session_id).toBe(RESUME_B);
    expect(world.stripe.created).toEqual([]);
  });

  it("an analysis delivered while consumed_at is still empty: the second résumé is minted a grant of its own", async () => {
    const a = await press(RESUME_A);
    redeemed(a.body.sessionId!);
    expect(grantOf(a.body.sessionId)?.consumed_at).toBeNull();
    const b = await press(RESUME_B);
    expect(b.status).toBe(200);
    expect(b.body.sessionId).not.toBe(a.body.sessionId);
    expect(grants()).toHaveLength(2);
    expect(grantOf(a.body.sessionId)?.resume_session_id).toBe(RESUME_A);
    expect(grantOf(b.body.sessionId)?.resume_session_id).toBe(RESUME_B);
    expect(world.stripe.created).toEqual([]);
  });

  it("a busy newest grant does not cost the day an idle older one: the idle one is handed back and the busy one is untouched", async () => {
    // Laid out newest first, as the query's order asks of the database.
    const busy = { id: "00000000-0000-4000-8000-0000000000d2", user_id: MEMBER.id, product_type: "full_analysis", consumed_at: null, revoked_at: null,
      created_at: new Date(Date.now() - 60_000).toISOString(), resume_session_id: RESUME_B };
    const idle = { id: "00000000-0000-4000-8000-0000000000d1", user_id: MEMBER.id, product_type: "full_analysis", consumed_at: null, revoked_at: null,
      created_at: new Date(Date.now() - 3_600_000).toISOString(), resume_session_id: RESUME_A };
    world.db.tables.pro_grants = [busy, idle];
    liveLease(`pro_${busy.id}`);
    const c = await press(RESUME_C);
    expect(c.status).toBe(200);
    expect(c.body.sessionId).toBe(`pro_${idle.id}`);
    expect(grants()).toHaveLength(2);
    expect(busy.resume_session_id).toBe(RESUME_B);
    expect(idle.resume_session_id).toBe(RESUME_C);
  });

  it("a run whose state cannot be read is not taken as idle: the press mints", async () => {
    for (const table of ["analysis_run_leases", "purchased_content"]) {
      world.db.tables.pro_grants = [];
      const a = await press(RESUME_A);
      world.db.faults.push({ table, op: "select", error: { code: "57014", message: "canceling statement due to statement timeout" } });
      const b = await press(RESUME_B);
      expect(b.status, table).toBe(200);
      expect(b.body.sessionId, table).not.toBe(a.body.sessionId);
      expect(grantOf(a.body.sessionId)?.resume_session_id, table).toBe(RESUME_A);
    }
  });

  it("a busy grant at the day's cap ends in the fair-use answer, never a charge and never the busy grant", async () => {
    const a = await press(RESUME_A);
    liveLease(a.body.sessionId!);
    world.db.faults.push({ table: "pro_grants", op: "insert", error: { code: "P0001", message: "pro_grant_cap: daily" } });
    const b = await press(RESUME_B);
    expect(b.status).toBe(429);
    expect(b.body.fairUse).toBe(true);
    expect(b.body.sessionId).toBeUndefined();
    expect(grantOf(a.body.sessionId)?.resume_session_id).toBe(RESUME_A);
    expect(world.stripe.created).toEqual([]);
  });
});

describe("an idle grant is still handed back (S14X-079 keeps its teeth)", () => {
  it("a lapsed lease, and a lease or a delivery of another session, leave the open grant idle: the second press gets it, carrying the new résumé", async () => {
    const a = await press(RESUME_A);
    lapsedLease(a.body.sessionId!);
    liveLease(`pro_${OTHER_GRANT}`);
    redeemed(`pro_${OTHER_GRANT}`);
    const b = await press(RESUME_B);
    expect(b.status).toBe(200);
    expect(b.body.sessionId).toBe(a.body.sessionId);
    expect(grants()).toHaveLength(1);
    expect(grants()[0].resume_session_id).toBe(RESUME_B);
    expect(world.stripe.created).toEqual([]);
  });
});
