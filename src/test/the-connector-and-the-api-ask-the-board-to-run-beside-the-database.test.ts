// @vitest-environment node
/**
 * THE CONNECTOR AND THE API ASK THE BOARD TO RUN BESIDE THE DATABASE (lane
 * fix/1122-connector-r2, b1 and b2).
 *
 * A function called with no region runs where its caller runs, so a US
 * caller's board read ran in us-east-1 and every database read crossed the
 * Atlantic. Both callers now send x-region (eu-west-1, the database's region,
 * unless BOARD_REGION says otherwise), read once more without it when the
 * gateway answered for a pinned read, and the connector says where the board
 * ran. Every board here is a stub: no live call.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { bootKeylessMcp, type KeylessMcp } from "./helpers/keyless-mcp";
import { ALLOWED, RecordingDb, callApi, loadPublicApi, useDb, type Fetched } from "./helpers/public-api-harness";
import type { EdgeHandler } from "./helpers/edge-harness";
import { BOARD_REGIONS, boardRegionHeader, gatewayAnswered, pinnedRead } from "../../supabase/functions/agent-mcp/board-region";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const FN = resolve(__dirname, "../../supabase/functions");
const OK = () => new Response(JSON.stringify({ jobs: [{ id: "greenhouse:acme:1", source: "greenhouse", title: "Nurse" }], total: 1, hasMore: false }), { status: 200 });

describe("the setting, pure", () => {
  it("unset asks for eu-west-1; a listed region is sent lower-cased; off and auto send none", () => {
    expect(boardRegionHeader(undefined)).toEqual({ "x-region": "eu-west-1" });
    expect(boardRegionHeader("")).toEqual({ "x-region": "eu-west-1" });
    expect(boardRegionHeader("us-east-1")).toEqual({ "x-region": "us-east-1" });
    expect(boardRegionHeader("EU-WEST-2")).toEqual({ "x-region": "eu-west-2" });
    expect(boardRegionHeader("off")).toEqual({});
    expect(boardRegionHeader("auto")).toEqual({});
    expect(BOARD_REGIONS).toContain("eu-west-1");
  });
  it("a region the platform does not list sends none and is logged once", () => {
    const lines: string[] = [];
    expect(boardRegionHeader("mars-1", (l) => lines.push(l))).toEqual({});
    expect(boardRegionHeader("mars-1", (l) => lines.push(l))).toEqual({});
    expect(lines.length).toBe(1);
    expect(lines[0]).toMatch(/mars-1/);
  });
});

describe("the one retry, pure", () => {
  const reply = (status: number, region?: string) => new Response("{}", { status, headers: region ? { "x-sb-edge-region": region } : {} });
  const run = async (answers: Array<() => Response>) => {
    const sent: Array<Record<string, string>> = [];
    let i = 0;
    const res = await pinnedRead({ "x-region": "eu-west-1" }, async (h) => { sent.push(h); return answers[Math.min(i++, answers.length - 1)](); });
    return { res, sent };
  };
  it("a pinned fetch that throws is read once more with no header", async () => {
    const { res, sent } = await run([() => { throw new TypeError("fetch failed"); }, () => reply(200, "us-east-1")]);
    expect(res.status).toBe(200);
    expect(sent).toEqual([{ "x-region": "eu-west-1" }, {}]);
  });
  it("a pinned 503 or 502 with no x-sb-edge-region is read once more with no header", async () => {
    for (const s of [503, 502]) {
      const { res, sent } = await run([() => reply(s), () => reply(200)]);
      expect(res.status).toBe(200);
      expect(sent).toEqual([{ "x-region": "eu-west-1" }, {}]);
    }
  });
  it("a 504, and a 503 the board itself answered, are never read again", async () => {
    for (const [s, region] of [[504, undefined], [503, "eu-west-1"], [500, undefined]] as const) {
      const { res, sent } = await run([() => reply(s, region), () => reply(200)]);
      expect(res.status).toBe(s);
      expect(sent.length).toBe(1);
    }
    expect(gatewayAnswered(reply(503))).toBe(true);
    expect(gatewayAnswered(reply(503, "eu-west-1"))).toBe(false);
  });
  it("at most one extra read, and none once the caller gave up", async () => {
    const sent: unknown[] = [];
    await expect(pinnedRead({ "x-region": "eu-west-1" }, async (h) => { sent.push(h); throw new TypeError("down"); })).rejects.toThrow("down");
    expect(sent.length).toBe(2);
    const quiet: unknown[] = [];
    await expect(pinnedRead({ "x-region": "eu-west-1" }, async (h) => { quiet.push(h); throw new TypeError("aborted"); }, () => true)).rejects.toThrow();
    expect(quiet.length).toBe(1);
  });
  it("with no region it is one plain read", async () => {
    const sent: unknown[] = [];
    await pinnedRead({}, async (h) => { sent.push(h); return reply(503); });
    expect(sent).toEqual([{}]);
  });
});

describe("the connector", () => {
  let m: KeylessMcp;
  let handler: EdgeHandler;
  let setting: string | undefined;
  let sent: Array<Record<string, string>>;
  let reply: (n: number, h: Record<string, string>) => Response;
  beforeAll(async () => {
    m = await bootKeylessMcp();
    const g = globalThis as Record<string, unknown>;
    handler = g.__edgeHandler as EdgeHandler;
    const inner = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/functions/v1/job-board")) {
        const h = { ...(init?.headers as Record<string, string>) };
        sent.push(h);
        m.boardCalls.push(JSON.parse(String(init?.body ?? "{}")));
        return reply(sent.length, h);
      }
      return inner(url, init);
    }) as typeof fetch;
    const env = (g.Deno as { env: { get: (k: string) => string | undefined } }).env;
    const get = env.get;
    env.get = (k: string) => (k === "BOARD_REGION" ? setting : get(k));
  }, 120_000);
  beforeEach(() => {
    sent = [];
    setting = undefined;
    reply = () => OK();
    delete m.answers.api_key_check;
  });
  const post = async (headers: Record<string, string> = {}) => {
    const res = await handler(new Request("https://harness.supabase.co/functions/v1/agent-mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "x-forwarded-for": "203.0.113.7", ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_jobs", arguments: { query: "nurse" } } }),
    }));
    const body = await res.json() as { result: { isError?: boolean; content: Array<{ text: string }> } };
    return { res, isError: body.result.isError === true, text: body.result.content[0].text };
  };

  it("with no setting every board read asks for eu-west-1", async () => {
    const r = await post();
    expect(r.isError).toBe(false);
    expect(sent.length).toBe(1);
    expect(sent[0]["x-region"]).toBe("eu-west-1");
  });
  it("with us-east-1 it asks for us-east-1", async () => {
    setting = "us-east-1";
    await post();
    expect(sent[0]["x-region"]).toBe("us-east-1");
  });
  it("with off, auto or mars-1 it asks for none, and mars-1 is logged once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      for (const s of ["off", "auto", "mars-1", "mars-1"]) {
        setting = s;
        sent = [];
        await post();
        expect(sent[0], s).not.toHaveProperty("x-region");
      }
      expect(warn.mock.calls.filter((c) => String(c[0]).includes("mars-1")).length).toBe(1);
    } finally {
      warn.mockRestore();
    }
  });
  it("a pinned read the gateway answered 503 is read once more without the header, and the search answers", async () => {
    reply = (n) => (n === 1 ? new Response("upstream", { status: 503 }) : OK());
    const r = await post();
    expect(r.isError).toBe(false);
    expect(sent.map((h) => h["x-region"] ?? null)).toEqual(["eu-west-1", null]);
  });
  it("a pinned fetch that throws is read once more without the header", async () => {
    reply = (n) => { if (n === 1) throw new TypeError("fetch failed"); return OK(); };
    const r = await post();
    expect(r.isError).toBe(false);
    expect(sent.map((h) => h["x-region"] ?? null)).toEqual(["eu-west-1", null]);
  });
  it("a 504, and a 503 the board answered with its region, are never read again", async () => {
    reply = () => new Response("{}", { status: 504 });
    expect((await post()).isError).toBe(true);
    expect(sent.length).toBe(1);
    sent = [];
    reply = () => new Response("{}", { status: 503, headers: { "x-sb-edge-region": "eu-west-1" } });
    expect((await post()).isError).toBe(true);
    expect(sent.length).toBe(1);
  });
  it("the answer says where the board ran, and a later call whose board says nothing carries no region", async () => {
    reply = () => new Response(OK().body, { status: 200, headers: { "x-sb-edge-region": "eu-west-1" } });
    const one = await post();
    expect(one.res.headers.get("x-rb-board-region")).toBe("eu-west-1");
    reply = () => OK();
    const two = await post();
    expect(two.res.headers.get("x-rb-board-region")).toBeNull();
  });
  it("a keyed call's region is its own: the shared keyed context holds none afterwards", async () => {
    m.answers.api_key_check = { data: { is_allowed: true, deny_reason: "", api_key_id: "key-1", key_tier: "free", rate_limit: 60, rate_used: 1, quota_limit: 1000, quota_used: 1 }, error: null };
    const KEY = { authorization: "Bearer rb_live_harness_key" };
    reply = () => new Response(OK().body, { status: 200, headers: { "x-sb-edge-region": "us-east-1" } });
    const one = await post(KEY);
    expect(one.isError, one.text.slice(0, 200)).toBe(false);
    expect(one.res.headers.get("x-rb-board-region")).toBe("us-east-1");
    reply = () => OK();
    const two = await post(KEY);
    expect(two.res.headers.get("x-rb-board-region")).toBeNull();
    const src = readFileSync(resolve(FN, "agent-mcp/index.ts"), "utf8");
    expect(src).toMatch(/const KEYED_CTX: Ctx = \{ edition: "other", noLog: false, keyless: false \};/);
  });
});

describe("the API", () => {
  let handler: EdgeHandler;
  let fetched: Fetched[];
  let apiGlobals: { Deno: unknown; fetch: unknown };
  let setting: string | undefined;
  beforeAll(async () => {
    ({ handler, fetched } = await loadPublicApi((f) =>
      f.url.endsWith("/functions/v1/job-board") ? OK() : new Response("{}", { status: 404 })));
    const g = globalThis as Record<string, unknown>;
    const env = (g.Deno as { env: { get: (k: string) => string | undefined } }).env;
    const get = env.get;
    env.get = (k: string) => (k === "BOARD_REGION" ? setting : get(k));
    apiGlobals = { Deno: g.Deno, fetch: g.fetch };
  }, 120_000);
  beforeEach(() => {
    Object.assign(globalThis as Record<string, unknown>, apiGlobals);
    fetched.length = 0;
    setting = undefined;
    const db = new RecordingDb();
    db.rpcs.api_key_check = () => ({ data: { ...ALLOWED, key_tier: "builder" }, error: null });
    db.rpcs.v1_withheld_company_tokens = () => ({ data: [], error: null });
    useDb(db);
  });
  afterEach(() => { setting = undefined; });
  const boardHeaders = () => fetched.filter((f) => f.url.endsWith("/functions/v1/job-board")).map((f) => f.headers);

  it("public-api's board() asks for eu-west-1 with no setting", async () => {
    const r = await callApi(handler, "/v1/jobs?engine=ranked&q=nurse");
    expect(r.status, JSON.stringify(r.body).slice(0, 200)).toBe(200);
    expect(boardHeaders()[0]["x-region"]).toBe("eu-west-1");
  });
  it("and none with off", async () => {
    setting = "off";
    await callApi(handler, "/v1/jobs?engine=ranked&q=nurse");
    expect(boardHeaders()[0]).not.toHaveProperty("x-region");
  });
  it("the two board-region.ts copies are one file", () => {
    expect(readFileSync(resolve(FN, "public-api/board-region.ts"), "utf8")).toBe(readFileSync(resolve(FN, "agent-mcp/board-region.ts"), "utf8"));
  });
});
