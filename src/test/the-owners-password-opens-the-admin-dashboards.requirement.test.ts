// @vitest-environment node
/**
 * THE OWNER'S PASSWORD OPENS THE ADMIN DASHBOARDS.
 *
 * WHAT WAS ASKED. The owner set one password for the internal dashboards and
 * asked that it be the thing that opens them, with the key the dashboards had
 * always asked for still working. The password lives on the server as the
 * ADMIN_DASHBOARD_PASSWORD secret; nothing about it ships in the site's code.
 *
 * WHAT THIS HOLDS, against the shipped handlers with only their network faked
 * (helpers/edge-harness):
 *   - the owner's password opens the operations reader, and the reader runs;
 *   - the key the dashboards always asked for still opens it;
 *   - a value that is neither is refused and runs nothing;
 *   - the owner's password opens the error reader, a wrong value does not;
 *   - a password that was never set locks its own door instead of opening it.
 *
 * The password path asks the admin lockout's counter (admin_key_attempt, fix
 * 1227); its PostgREST call is answered "not locked" here. The lockout itself
 * is held in src/test/admin-lockout-1227/.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const STUBS: Record<string, string> = {
  "https://deno.land/std@0.168.0/http/server.ts": "export function serve(h) { globalThis.__edgeHandler = h; }",
  "https://esm.sh/@supabase/supabase-js@2":
    "export function createClient(url, key) { globalThis.__opsClients.push(key); return globalThis.__opsDb; }",
};

const OWNER_PASSWORD = "the-owner-s-own-password-0123456789";
const LEGACY_KEY = "admin-key-harness-0123456789";

const env: Record<string, string> = {
  SUPABASE_URL: "https://harness.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service_harness",
  SUPABASE_ANON_KEY: "anon_harness",
  ADMIN_API_KEY: LEGACY_KEY,
  ADMIN_DASHBOARD_PASSWORD: OWNER_PASSWORD,
};

let ops: EdgeHandler;
let telemetry: EdgeHandler;
let db: FakeDb;
let calls: Array<{ fn: string; args: Record<string, unknown> }>;
let clients: string[];

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  g.Deno = { env: { get: (k: string) => env[k] } };
  g.__opsDb = new FakeDb();
  g.__opsClients = [];
  ops = await loadEdgeHandler("admin-ops", STUBS);
  telemetry = await loadEdgeHandler("get-error-telemetry", STUBS);
}, 120_000);

beforeEach(() => {
  env.ADMIN_API_KEY = LEGACY_KEY;
  env.ADMIN_DASHBOARD_PASSWORD = OWNER_PASSWORD;
  calls = [];
  clients = [];
  db = new FakeDb();
  db.rpcs.get_delivery_health = (args) => {
    calls.push({ fn: "get_delivery_health", args });
    return { data: [{ total_orders: 3 }], error: null };
  };
  const g = globalThis as Record<string, unknown>;
  g.__opsDb = db;
  g.__opsClients = clients;
  vi.stubGlobal("fetch", async (url: unknown) =>
    String(url).endsWith("/rest/v1/rpc/admin_key_attempt") ? new Response("false") : new Response("{}", { status: 404 }));
});

afterAll(() => {
  vi.unstubAllGlobals();
});

async function askOps(body: unknown, headers: Record<string, string> = {}): Promise<number> {
  const res = await ops(new Request("https://harness.supabase.co/functions/v1/admin-ops", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  }));
  return res.status;
}

async function askTelemetry(body: unknown, headers: Record<string, string> = {}): Promise<number> {
  const res = await telemetry(new Request("https://harness.supabase.co/functions/v1/get-error-telemetry", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  }));
  return res.status;
}

describe("The owner's password opens the admin dashboards", () => {
  it("the owner's password opens the operations reader and the reader runs", async () => {
    expect(await askOps({ fn: "get_delivery_health", args: { p_hours_back: 24 } }, { "x-admin-key": OWNER_PASSWORD })).toBe(200);
    expect(calls).toEqual([{ fn: "get_delivery_health", args: { p_hours_back: 24 } }]);
  });

  it("the key the dashboards always asked for still opens the operations reader", async () => {
    expect(await askOps({ fn: "get_delivery_health", args: { p_hours_back: 24 } }, { "x-admin-key": LEGACY_KEY })).toBe(200);
    expect(calls).toEqual([{ fn: "get_delivery_health", args: { p_hours_back: 24 } }]);
  });

  it("a value that is neither the password nor the key is refused and runs nothing", async () => {
    for (const headers of [{}, { "x-admin-key": "wrong" }, { "x-admin-key": `${OWNER_PASSWORD}x` }, { "x-admin-key": OWNER_PASSWORD.slice(0, -1) }]) {
      expect(await askOps({ fn: "get_delivery_health", args: {} }, headers)).toBe(401);
    }
    expect(calls).toEqual([]);
  });

  it("the owner's password opens the error reader and a wrong value does not", async () => {
    const body = { startDate: "2026-12-01", endDate: "2026-12-27" };
    expect(await askTelemetry(body, { "x-admin-key": OWNER_PASSWORD })).not.toBe(401);
    expect(await askTelemetry(body, { "x-admin-key": "wrong" })).toBe(401);
  });

  it("a password that was never set locks its own door instead of opening it", async () => {
    env.ADMIN_DASHBOARD_PASSWORD = "";
    expect(await askOps({ fn: "get_delivery_health", args: {} }, { "x-admin-key": "" })).toBe(401);
    expect(await askOps({ fn: "get_delivery_health", args: {} })).toBe(401);
    expect(calls).toEqual([]);
  });
});
