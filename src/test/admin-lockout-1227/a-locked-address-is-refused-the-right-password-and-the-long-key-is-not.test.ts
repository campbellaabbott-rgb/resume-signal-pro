// @vitest-environment node
/**
 * THE ADMIN LOCKOUT, THROUGH A SHIPPED HANDLER (fix/1227-admin-lockout).
 *
 * admin-ops (the door every dashboard panel uses) is bundled as shipped, with
 * its PostgREST call to admin_key_attempt answered by the migration's own
 * function on pglite. So a wrong try here is counted by the real SQL.
 *
 * Holds:
 *   - the 5th wrong try from one address is refused 429 with the plain message;
 *   - the right password is refused 429 while the address is locked;
 *   - ADMIN_API_KEY never asks the counter, so a cron's own success never
 *     locks it, and it still opens a locked address;
 *   - the lock ends after its 15 minutes;
 *   - the counter is sent a sha-256 hash of the address, never the address;
 *   - counter down: the password is refused (fails closed, 503), a wrong value
 *     is still a 401, the long key still opens;
 *   - with no password set, nothing is counted.
 */
import { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb, loadEdgeHandler, type EdgeHandler } from "../helpers/edge-harness";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

const STUBS: Record<string, string> = {
  "https://deno.land/std@0.168.0/http/server.ts": "export function serve(h) { globalThis.__edgeHandler = h; }",
  "https://esm.sh/@supabase/supabase-js@2": "export function createClient() { return globalThis.__lockDb; }",
};

const PASSWORD = "harness-short-pw";
const LONG_KEY = "harness-long-admin-key-0123456789abcdef";
const env: Record<string, string> = {};

let ops: EdgeHandler;
let pg: PGlite;
let counterDown = false;
let sent: Array<Record<string, unknown>> = [];

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec("CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS; GRANT USAGE ON SCHEMA public TO service_role;");
  await pg.exec(readFileSync(resolve(__dirname, "../../../supabase/migrations/20261227120000_admin_key_lockout.sql"), "utf8"));
  const g = globalThis as Record<string, unknown>;
  g.Deno = { env: { get: (k: string) => env[k] } };
  ops = await loadEdgeHandler("admin-ops", STUBS);
}, 120_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  await pg?.close();
});

beforeEach(async () => {
  Object.assign(env, {
    SUPABASE_URL: "https://harness.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service_harness",
    ADMIN_API_KEY: LONG_KEY,
    ADMIN_DASHBOARD_PASSWORD: PASSWORD,
  });
  counterDown = false;
  sent = [];
  await pg.exec("DELETE FROM public.admin_key_attempts;");
  const db = new FakeDb();
  db.rpcs.get_delivery_health = () => ({ data: [{ total_orders: 1 }], error: null });
  (globalThis as Record<string, unknown>).__lockDb = db;
  vi.stubGlobal("fetch", async (url: unknown, init?: RequestInit) => {
    if (!String(url).endsWith("/rest/v1/rpc/admin_key_attempt")) return new Response("{}", { status: 404 });
    if (counterDown) return new Response('{"message":"down"}', { status: 503 });
    const body = JSON.parse(String(init?.body)) as { p_address_hash: string; p_ok: boolean };
    sent.push(body);
    await pg.exec("SET ROLE service_role");
    try {
      const r = await pg.query<{ locked: boolean }>("SELECT public.admin_key_attempt($1, $2) AS locked", [body.p_address_hash, body.p_ok]);
      return new Response(JSON.stringify(r.rows[0].locked));
    } finally {
      await pg.exec("RESET ROLE");
    }
  });
});

async function ask(key: string | null, ip = "203.0.113.9"): Promise<{ status: number; error?: string }> {
  const headers: Record<string, string> = { "content-type": "application/json", "cf-connecting-ip": ip };
  if (key !== null) headers["x-admin-key"] = key;
  const res = await ops(new Request("https://harness.supabase.co/functions/v1/admin-ops", {
    method: "POST",
    headers,
    body: JSON.stringify({ fn: "get_delivery_health", args: {} }),
  }));
  const body = (await res.json()) as { error?: string };
  return { status: res.status, error: body.error };
}

const LOCKED = "Too many wrong tries. Try again in 15 minutes.";

describe("the lockout at the door", () => {
  it("the 5th wrong try is refused 429 with the plain message, and the right password is refused while locked", async () => {
    for (let i = 1; i <= 4; i++) expect((await ask(`wrong-${i}`)).status, `try ${i}`).toBe(401);
    expect(await ask("wrong-5")).toEqual({ status: 429, error: LOCKED });
    expect(await ask(PASSWORD)).toEqual({ status: 429, error: LOCKED });
  });

  it("another address still gets in with the password", async () => {
    for (let i = 0; i < 5; i++) await ask("wrong");
    expect((await ask(PASSWORD, "198.51.100.7")).status).toBe(200);
  });

  it("the long key never asks the counter, so its own successes never lock it, and it opens a locked address", async () => {
    for (let i = 0; i < 20; i++) expect((await ask(LONG_KEY)).status).toBe(200);
    expect(sent).toEqual([]);
    for (let i = 0; i < 5; i++) await ask("wrong");
    expect((await ask(PASSWORD)).status).toBe(429);
    expect((await ask(LONG_KEY)).status).toBe(200);
  });

  it("the lock ends after 15 minutes and the password opens again", async () => {
    for (let i = 0; i < 5; i++) await ask("wrong");
    expect((await ask(PASSWORD)).status).toBe(429);
    await pg.exec("UPDATE public.admin_key_attempts SET locked_until = now() - interval '1 second'");
    expect((await ask(PASSWORD)).status).toBe(200);
  });

  it("the counter is sent a prefixed sha-256 hash of the address, never the address", async () => {
    await ask("wrong", "203.0.113.9");
    const want = createHash("sha256").update("rb-admin-lockout:203.0.113.9").digest("hex");
    expect(sent).toEqual([{ p_address_hash: want, p_ok: false }]);
    expect(JSON.stringify(sent)).not.toContain("203.0.113.9");
    const rows = await pg.query<{ address_hash: string }>("SELECT address_hash FROM public.admin_key_attempts");
    expect(rows.rows).toEqual([{ address_hash: want }]);
  });

  it("a forged first x-forwarded-for hop does not pick a fresh bucket: the platform's address is the key", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await ops(new Request("https://harness.supabase.co/functions/v1/admin-ops", {
        method: "POST",
        headers: { "content-type": "application/json", "x-admin-key": "wrong", "x-forwarded-for": `10.0.0.${i}, 192.0.2.1` },
        body: JSON.stringify({ fn: "get_delivery_health", args: {} }),
      }));
      await res.text();
    }
    const res = await ops(new Request("https://harness.supabase.co/functions/v1/admin-ops", {
      method: "POST",
      headers: { "content-type": "application/json", "x-admin-key": PASSWORD, "x-forwarded-for": "10.0.0.99, 192.0.2.1" },
      body: JSON.stringify({ fn: "get_delivery_health", args: {} }),
    }));
    expect(res.status).toBe(429);
  });

  it("no key and a platform bearer token are not counted as guesses", async () => {
    expect((await ask(null)).status).toBe(401);
    expect((await ask("eyJhbGciOiJIUzI1NiJ9.e30.sig")).status).toBe(401);
    expect(sent).toEqual([]);
  });

  it("counter down: the password fails closed (503), a wrong value is a 401, the long key opens", async () => {
    counterDown = true;
    const pw = await ask(PASSWORD);
    expect(pw.status).toBe(503);
    expect((await ask("wrong")).status).toBe(401);
    expect((await ask(LONG_KEY)).status).toBe(200);
  });

  it("with no password set nothing is counted: the long key opens and a wrong value is a 401", async () => {
    env.ADMIN_DASHBOARD_PASSWORD = "";
    for (let i = 0; i < 6; i++) expect((await ask("wrong")).status).toBe(401);
    expect((await ask(LONG_KEY)).status).toBe(200);
    expect(sent).toEqual([]);
  });
});
