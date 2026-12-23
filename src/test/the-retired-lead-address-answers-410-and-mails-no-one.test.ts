// @vitest-environment node
/**
 * THE RETIRED LEAD ADDRESS ANSWERS 410 AND MAILS NO ONE (the bug sweep of
 * 2026-11-18, REG-03; the reconcile's lane scan-server).
 *
 * WHAT WAS WRONG. save-lead's only caller, the free report's weekly-tips box,
 * went on 2026-11-12 (S14X-101, the owner's answer 'remove'), and from that
 * day nothing the function received was stored. It still answered anyone: a
 * POST with any well-formed address was counted against the database, cost a
 * country lookup on the quota the free scanner shares, and mailed the owner a
 * lead alert for a lead kept nowhere, through the mail key purchase receipts
 * share. Only strangers and scripts could reach it.
 *
 * WHAT HOLDS NOW, running the shipped handler with its network and its
 * database faked:
 *   - the preflight still answers 200 with the CORS headers the browser cache
 *     reads and a build of 2026-11-21 or later, so a deploy can be told from a
 *     stale one;
 *   - every other request (a lead, the verifier's empty body, a filled
 *     honeypot, a body that is not JSON, a GET) answers 410 with the CORS
 *     headers, and calls nothing: no mail, no lookup, no database.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";

const db = new FakeDb();
const fetched: string[] = [];
const rpcs: string[] = [];
const tables: string[] = [];
let clients = 0;
const pending: Promise<unknown>[] = [];
let handler: EdgeHandler;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  const env: Record<string, string> = {
    SUPABASE_URL: "https://harness.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc", RESEND_API_KEY: "re_x", IPINFO_API_KEY: "ipinfo_x",
  };
  g.Deno = { env: { get: (k: string) => env[k] } };
  g.EdgeRuntime = { waitUntil: (p: Promise<unknown>) => { pending.push(p); } };
  g.__retiredLeadDb = db;
  g.__retiredLeadClient = () => { clients++; return db; };
  // Every database call is recorded, a function the fake does not know included.
  const rpc = db.rpc.bind(db);
  db.rpc = ((name: string, args?: Record<string, unknown>) => { rpcs.push(name); return rpc(name, args); }) as typeof db.rpc;
  const from = db.from.bind(db);
  db.from = ((table: string) => { tables.push(table); return from(table); }) as typeof db.from;
  g.fetch = async (url: string) => {
    fetched.push(String(url));
    return new Response(JSON.stringify({ country: "US" }), { status: 200 });
  };
  handler = await loadEdgeHandler("save-lead", {
    "https://deno.land/std@0.168.0/http/server.ts": "export function serve(h) { globalThis.__edgeHandler = h; }",
    "https://esm.sh/@supabase/supabase-js@2": "export const createClient = () => globalThis.__retiredLeadClient();",
  });
}, 60_000);

beforeEach(() => {
  fetched.length = 0; rpcs.length = 0; tables.length = 0; pending.length = 0; clients = 0;
  db.tables = {}; db.writes = [];
  db.rpcs = {
    check_rate_limit: () => ({ data: true, error: null }),
    mail_door_take: () => ({ data: true, error: null }),
    save_free_scan_lead: () => ({ data: null, error: null }),
  };
});

const call = async (method: string, body?: string, headers: Record<string, string> = {}) => {
  const res = await handler(new Request("https://harness.supabase.co/functions/v1/save-lead", {
    method, headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9", ...headers }, body,
  }));
  while (pending.length) await pending.shift();
  return res;
};

/** Nothing left the function: no request out, no database call, no write. */
const touchedNothing = (what: string) => {
  expect(fetched, `${what}: the function reached the network (a mail or a lookup)`).toEqual([]);
  expect(clients, `${what}: the function made a database client`).toBe(0);
  expect(rpcs, `${what}: the function called a database function`).toEqual([]);
  expect(tables, `${what}: the function read or wrote a table`).toEqual([]);
  expect(db.writes, `${what}: the function wrote`).toEqual([]);
};

describe("the preflight still answers", () => {
  it("200, with the browser's cache headers and a build of 2026-11-21 or later", async () => {
    const res = await call("OPTIONS");
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-max-age")).toBe("7200");
    const build = res.headers.get("x-fn-build") ?? "";
    const m = /^save-lead\.(\d{4}-\d{2}-\d{2})\.(\d+)$/.exec(build);
    expect(m, `x-fn-build = ${build}`).toBeTruthy();
    expect(m![1] >= "2026-11-21", `x-fn-build = ${build}: the build before the retirement`).toBe(true);
    touchedNothing("the preflight");
  });
});

describe("every other request is answered 410 and calls nothing", () => {
  const lead = JSON.stringify({ email: "jane.doe@corp-example.com", industry: "technology", atsScore: 61 });
  const cases: Array<[string, string, string | undefined, Record<string, string>?]> = [
    ["a lead with a good address", "POST", lead],
    ["the verifier's empty body", "POST", "{}"],
    ["a filled honeypot", "POST", JSON.stringify({ email: "a@corp.example.com", honeypot: "x" })],
    ["a body that is not JSON", "POST", "{not json"],
    ["a link posted as the industry, a forged first hop and a country header", "POST",
      JSON.stringify({ email: "lead@example.com", industry: '<a href="https://evil.example/login">Re-verify</a>', atsScore: 55 }),
      { "x-forwarded-for": "6.6.6.6, 203.0.113.9", "cf-ipcountry": "RU" }],
    ["a GET", "GET", undefined],
  ];
  for (const [what, method, body, headers] of cases) {
    it(what, async () => {
      const res = await call(method, body, headers);
      expect(res.status, what).toBe(410);
      expect(res.headers.get("access-control-allow-origin"), "a browser could not read the answer").toBe("*");
      expect(res.headers.get("x-fn-build") ?? "").toMatch(/^save-lead\./);
      expect(await res.json()).toEqual({ error: "retired" });
      touchedNothing(what);
    });
  }

  it("a proxy pool repeating one address from thirty networks is answered 410 thirty times and mails no one", async () => {
    for (let i = 0; i < 30; i++) {
      expect((await call("POST", JSON.stringify({ email: "a@corp.example.com" }), { "cf-connecting-ip": `198.51.${i}.7` })).status).toBe(410);
    }
    touchedNothing("thirty posts");
  });
});
