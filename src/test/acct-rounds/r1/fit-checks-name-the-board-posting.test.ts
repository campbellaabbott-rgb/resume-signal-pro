/**
 * THE TRACKER'S FIT COUNTS THE POSTING'S STATED MINIMUM YEARS (acct round 1,
 * T13 + tools-audit #5). application-fit reads min_years only when the board
 * posting id is sent; the account's own fit calls never sent it, so the
 * tracker could say "fit 24%" where the board badge said Stretch.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const bodies: unknown[] = [];
vi.mock("@/integrations/supabase/client", () => {
  const chain: Record<string, unknown> = {};
  for (const k of ["update", "eq", "select"]) chain[k] = () => chain;
  (chain as { then: unknown }).then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [{ id: "r" }], error: null }).then(ok);
  return {
    supabase: {
      from: () => chain,
      functions: { invoke: async (_fn: string, o: { body: unknown }) => { bodies.push(o.body); return { data: { success: true, data: { pct: 12, missing: [] } }, error: null }; } },
    },
  };
});
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: async () => ({ data: { description: "d".repeat(300) } }) }));

import { enrichTrackedJob, fitTrackedRow } from "@/lib/account-job-actions";

const CV = "c".repeat(300);
beforeEach(() => { bodies.length = 0; });

describe("the board posting id goes with the fit check", () => {
  it("on a board save", async () => {
    await enrichTrackedJob("u1", "greenhouse:acme:1", CV);
    expect(bodies[0]).toMatchObject({ jobId: "greenhouse:acme:1" });
  });
  it("on a row added by its link, when the link is a board posting", async () => {
    await fitTrackedRow("row-1", "p".repeat(300), CV, "greenhouse:acme:2");
    expect(bodies[0]).toMatchObject({ jobId: "greenhouse:acme:2" });
  });
  it("and none for a pasted posting", async () => {
    await fitTrackedRow("row-1", "p".repeat(300), CV, null);
    expect(bodies[0]).not.toHaveProperty("jobId");
  });
});
