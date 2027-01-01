// @vitest-environment node
/**
 * A KEYLESS ANSWER NAMES THE KEY AND THE ADDRESS SOURCE THAT COUNTED IT (lane
 * fix/1122-connector-r2, CTR-1). The file keeps the spec's claimed name; what
 * ships is the half below: the keyless buckets name the secret that keyed
 * them, once per isolate.
 *
 * The allowance buckets are keyed by a secret the table never sees, so a
 * reading that two workers counted one caller twice could not be told from a
 * reading that two callers shared one address. secretKeyId names the secret
 * (six hex of its hash, never the secret, never per address or day) and the
 * isolate logs it once with which secret it was (MCP_BUCKET_SECRET or the
 * service-role key). Who pays is unchanged: the bucket values are main's.
 *
 * The spec's other half (keyId and addressSource inside the unkeyed block of
 * every keyless answer) is held: those bytes take the slim keyless page over
 * the 8 KB guard another claim holds, so it is a hand-in, not built here.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";
import { bucketHash, connectionOf, lookupBucket, secretKeyId, utcDay } from "../../supabase/functions/agent-mcp/allowance";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const HARNESS_SECRET = "service-role:service_harness";

describe("secretKeyId, pure", () => {
  it("is six hex, stable for one secret, different across secrets, and never a bucket hash", async () => {
    const a = await secretKeyId("secret-one");
    expect(a).toMatch(/^[0-9a-f]{6}$/);
    expect(await secretKeyId("secret-one")).toBe(a);
    expect(await secretKeyId("secret-two")).not.toBe(a);
    const day = utcDay();
    for (const v of ["mcp-anon-key-id", "203.0.113.7", connectionOf("203.0.113.7")]) {
      const h = await bucketHash("secret-one", day, v);
      expect(h.startsWith(a)).toBe(false);
      expect(h).not.toBe(a);
    }
  });
  it("refuses an empty secret, as bucketHash does", async () => {
    await expect(secretKeyId("")).rejects.toThrow();
  });
});

describe("through the shipped handler", () => {
  let m: KeylessMcp;
  beforeAll(async () => { m = await bootKeylessMcp(); }, 120_000);
  beforeEach(() => { m.rpcs.length = 0; });
  const answerOf = async (headers: Record<string, string>) => {
    const r = await m.rpc("tools/call", { name: "search_jobs", arguments: { query: "nurse" } }, headers);
    const res = r.result as { isError?: boolean; content: Array<{ text: string }> };
    expect(res.isError, res.content[0].text.slice(0, 300)).not.toBe(true);
    return res.content[0].text;
  };

  it("the bucket the meter is asked about is main's for the same inputs", async () => {
    await answerOf({ "x-forwarded-for": "203.0.113.7" });
    const check = m.rpcs.find((r) => r.name === "mcp_anon_check_v2");
    const want = lookupBucket(null, "", await bucketHash(HARNESS_SECRET, utcDay(), connectionOf("203.0.113.7")));
    expect(check?.args.p_bucket).toBe(want.bucket);
    expect(check?.args.p_global_bucket).toBe(want.share);
  });
  it("a keyless answer never carries the caller's address or the secret", async () => {
    const text = await answerOf({ "cf-connecting-ip": "203.0.113.9" });
    expect(text).not.toContain("203.0.113.9");
    expect(text).not.toContain("service_harness");
  });
});

describe("the source line", () => {
  let spy: ReturnType<typeof vi.spyOn>;
  afterEach(() => spy?.mockRestore());
  it("is logged once per isolate, names the secret's source and key id, and never the secret", async () => {
    const m = await bootKeylessMcp();
    spy = vi.spyOn(console, "log").mockImplementation(() => {});
    for (const address of ["203.0.113.7", "198.51.100.44"]) {
      await m.rpc("tools/call", { name: "search_jobs", arguments: { query: "nurse" } }, { "x-forwarded-for": address });
    }
    const lines = spy.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("keyless buckets keyed by"));
    expect(lines).toEqual([`[AGENT-MCP] keyless buckets keyed by service-role keyId=${await secretKeyId(HARNESS_SECRET)}`]);
    expect(lines.join("\n")).not.toContain("service_harness");
    expect(lines.join("\n")).not.toContain("203.0.113.7");
  }, 120_000);
});
