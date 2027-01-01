// @vitest-environment node
/**
 * A FLAGGED SELF-POST NEVER DEAD-ENDS UNSEEN (self-post R7; design §5, §8):
 * scan-heartbeat's self_post_queue_age fails when anything has waited in the
 * owner's queue for more than 48 hours, dated by the pending revision (not
 * the post row, which a draft save moves), and it is wired hourly with a skip,
 * never a pass, when the tables cannot be read.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SELF_POST_QUEUE_MAX_HOURS, selfPostQueueCheck } from "../../supabase/functions/scan-heartbeat/self-post-queue";

const NOW = Date.parse("2026-12-31T12:00:00Z");
const h = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

describe("self_post_queue_age", () => {
  it("passes with nothing waiting, and with everything younger than 48 h", () => {
    expect(selfPostQueueCheck([], [], NOW)).toMatchObject({ passed: true, waiting: 0 });
    const v = selfPostQueueCheck([{ id: "a", pending_rev: 2 }], [{ post_id: "a", rev: 2, created_at: h(47) }, { post_id: "a", rev: 1, created_at: h(400) }], NOW);
    expect(v).toMatchObject({ passed: true, waiting: 1, oldestHours: 47 });
  });
  it("fails past 48 h, dated by the pending revision, and says where to decide", () => {
    const v = selfPostQueueCheck([{ id: "a", pending_rev: 1 }, { id: "b", pending_rev: 3 }], [{ post_id: "a", rev: 1, created_at: h(49) }, { post_id: "b", rev: 3, created_at: h(2) }], NOW);
    expect(v.passed).toBe(false);
    expect(v.error).toContain("1 self-posted item(s)");
    expect(v.error).toContain("/admin/self-posts");
    expect(SELF_POST_QUEUE_MAX_HOURS).toBe(48);
  });
  it("a pending revision it cannot date fails loud", () => {
    expect(selfPostQueueCheck([{ id: "a", pending_rev: 5 }], [], NOW).passed).toBe(false);
  });
  it("is wired hourly into the heartbeat, degrades it, and skips (never passes) when the tables cannot be read", () => {
    const code = readFileSync(resolve(__dirname, "../../supabase/functions/scan-heartbeat/index.ts"), "utf8");
    const at = code.indexOf("SELF-POST QUEUE AGE");
    expect(at).toBeGreaterThan(0);
    const block = code.slice(at, code.indexOf("VENDOR SCHEMA DRIFT", at));
    expect(block).toContain("if (!fullRun) skip('self_post_queue_age'");
    expect(block).toMatch(/waitingR\.error\) skip\('self_post_queue_age'/);
    expect(block).toMatch(/revR\.error\) skip\('self_post_queue_age'/);
    expect(block).toContain("overallStatus = 'degraded'");
    expect(code).toContain("'x-fn-build': 'scan-heartbeat.2026-12-31.1'");
    expect(code).toMatch(/const BUILD_VERSION = "2026-12-31\.1"/);
  });
});

describe("notify-owner's self-post note", () => {
  const code = readFileSync(resolve(__dirname, "../../supabase/functions/notify-owner/index.ts"), "utf8");
  it("takes only a kind, what waits and rule codes, on its own daily door of 20", () => {
    expect(code).toContain('body.type === "self_post_waiting"');
    expect(code).toContain("const MAX_SELF_POST_PER_DAY = 20;");
    expect(code).toMatch(/p_door: "notify-owner-self-post"[\s\S]{0,200}p_window_minutes: 1440/);
    expect(code).toContain('const FN_BUILD = "notify-owner.2026-12-31.1";');
    const branch = code.slice(code.indexOf('body.type === "self_post_waiting"'), code.indexOf("if (!kind) return json"));
    expect(branch).not.toMatch(/body\.(title|domain|email|fields|description)/);
  });
});
