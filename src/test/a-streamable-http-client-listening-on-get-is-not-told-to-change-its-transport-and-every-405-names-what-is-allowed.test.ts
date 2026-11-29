// @vitest-environment node
/**
 * A STREAMABLE HTTP CLIENT LISTENING ON GET IS NOT TOLD TO CHANGE ITS
 * TRANSPORT, AND EVERY 405 NAMES WHAT IS ALLOWED (lane fix/1122-connector-r2,
 * L3).
 *
 * The Streamable HTTP transport lets a client open a listening stream with a
 * GET; a server with none answers 405. Round 1 told every event-stream GET to
 * "set the transport type to http, not sse", which is wrong for a client that
 * already speaks Streamable HTTP and names its protocol or session. And no
 * 405 carried Allow (RFC 9110 requires it).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { bootKeylessMcp } from "./helpers/keyless-mcp";
import type { EdgeHandler } from "./helpers/edge-harness";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const URL_ = "https://harness.supabase.co/functions/v1/agent-mcp";
const SSE_SENTENCE = "This server speaks Streamable HTTP only: set the transport type to http, not sse, and POST to this same address.";
const NO_STREAM = "This server opens no event stream on GET: send each message as a POST to this address.";
const NOT_A_WEB_PAGE = /This is an MCP server for AI agents, not a web page\./;
let handler: EdgeHandler;
beforeAll(async () => {
  await bootKeylessMcp();
  handler = (globalThis as Record<string, unknown>).__edgeHandler as EdgeHandler;
}, 120_000);
const send = async (method: string, headers: Record<string, string>, body?: string) => {
  const res = await handler(new Request(URL_, { method, headers: { "x-forwarded-for": "203.0.113.7", ...headers }, ...(body !== undefined ? { body } : {}) }));
  return { status: res.status, allow: res.headers.get("allow"), text: await res.text() };
};

describe("a GET asking for an event stream", () => {
  it("with MCP-Protocol-Version: 405, Allow POST, OPTIONS, and no transport sentence", async () => {
    const r = await send("GET", { accept: "text/event-stream", "mcp-protocol-version": "2025-06-18" });
    expect(r.status).toBe(405);
    expect(r.allow).toBe("POST, OPTIONS");
    expect(r.text).toContain(NO_STREAM);
    expect(r.text).not.toContain("not sse");
  });
  it("with only Mcp-Session-Id: the same", async () => {
    const r = await send("GET", { accept: "text/event-stream", "mcp-session-id": "abc-123" });
    expect(r.status).toBe(405);
    expect(r.allow).toBe("POST, OPTIONS");
    expect(r.text).toContain(NO_STREAM);
    expect(r.text).not.toContain("not sse");
  });
  it("with neither, an old sse client is still told the transport, now with Allow", async () => {
    const r = await send("GET", { accept: "text/event-stream" });
    expect(r.status).toBe(405);
    expect(r.allow).toBe("POST, OPTIONS");
    expect(r.text).toContain(SSE_SENTENCE);
  });
});

describe("every other 405 carries Allow, and nothing else does", () => {
  it("a plain browser GET and a PUT answer the web-page sentence with Allow", async () => {
    for (const [method, headers] of [["GET", { accept: "text/html" }], ["PUT", { "content-type": "application/json" }]] as const) {
      const r = await send(method, headers, method === "PUT" ? "{}" : undefined);
      expect(r.status, method).toBe(405);
      expect(r.allow, method).toBe("POST, OPTIONS");
      expect(r.text, method).toMatch(NOT_A_WEB_PAGE);
    }
  });
  it("a 200, a 400 and a 415 carry no Allow", async () => {
    const json = { "content-type": "application/json", accept: "application/json, text/event-stream" };
    const ok = await send("POST", json, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }));
    expect(ok.status).toBe(200);
    expect(ok.allow).toBeNull();
    const bad = await send("POST", json, "not json");
    expect(bad.status).toBe(400);
    expect(bad.allow).toBeNull();
    const type = await send("POST", { "content-type": "text/plain" }, "{}");
    expect(type.status).toBe(415);
    expect(type.allow).toBeNull();
  });
});
