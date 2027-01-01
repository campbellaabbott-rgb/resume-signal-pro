// @vitest-environment node
//
// Node, not jsdom: the handler half bundles job-board with esbuild.
/**
 * A SEARCH DOES NOT RE-READ THE BOARD'S HEADLINE ROW ON EVERY CALL.
 *
 * Load-time round 2026-12-08: the live list answer spent 135–343 ms reading
 * job_board_meta k='refresh_head' before it searched (phaseMs.meta_read). The
 * row moves once per refresh pass, so the isolate holds it for HEAD_HOLD_MS
 * (meta-cache.ts). Each request gets its own copy, and the hold ends on time
 * or when this isolate writes the row.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bootBoardHandler } from "./helpers/board-handler";
import { HEAD_HOLD_MS, dropHead, heldHead, holdHead } from "../../supabase/functions/job-board/meta-cache";

const row = () => ({ v: { companiesCount: 3, companiesFacet: [{ token: "a", open: 1 }, { token: "b", open: 5 }] }, updated_at: "2026-12-08T00:00:00Z" });

describe("the held headline row", () => {
  it("is served inside the hold and not after it", () => {
    dropHead();
    holdHead(row(), 1_000);
    expect(heldHead(1_000 + HEAD_HOLD_MS - 1)?.v.companiesCount).toBe(3);
    expect(heldHead(1_000 + HEAD_HOLD_MS)).toBeNull();
    expect(heldHead(999)).toBeNull(); // a clock that moved back never serves it
  });

  it("hands each request its own copy, so one request's sort never reaches the next", () => {
    dropHead();
    holdHead(row(), 5_000);
    const first = heldHead(5_001)!;
    (first.v.companiesFacet as Array<{ open: number }>).sort((a, b) => b.open - a.open).pop();
    const second = heldHead(5_002)!;
    expect((second.v.companiesFacet as unknown[]).length).toBe(2);
    expect((second.v.companiesFacet as Array<{ token: string }>)[0].token).toBe("a");
  });

  it("ends when this isolate writes the row", () => {
    holdHead(row(), Date.now());
    dropHead();
    expect(heldHead()).toBeNull();
    const src = readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8");
    expect(src).toMatch(/k: "refresh_head", v: vHead[^\n]*\n\s*dropHead\(\);/);
  });
});

describe("two searches in a row", () => {
  it("read the headline row once", async () => {
    dropHead();
    const b = await bootBoardHandler();
    const heads = () => b.db.queries.filter((q) => q.table === "job_board_meta" && q.calls.some(([m, a]) => m === "eq" && a[1] === "refresh_head")).length;
    await b.post({ action: "list", limit: 5 });
    const afterFirst = heads();
    await b.post({ action: "list", limit: 5 });
    expect(afterFirst).toBeGreaterThanOrEqual(1);
    expect(heads()).toBe(afterFirst);
  });
});
