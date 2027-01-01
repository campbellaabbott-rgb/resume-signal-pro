// @vitest-environment node
/**
 * A REVOKED KEY IS TOLD IT IS REVOKED, WHATEVER ITS MINUTE (full debug D8,
 * 2027-01-01; D6-08, migration 20270101120000).
 *
 * api_key_check counted the minute bucket before it read revoked_at, so a
 * revoked key calling past its per-minute limit was answered 'rate_limited'
 * (429, Retry-After 60: wait and try again) instead of 'revoked' (403: mint a
 * new key), and every refused call wrote an api_rate row.
 *
 * Run, not read: the WINNING definition (the last migration that defines
 * api_key_check) applied twice to pglite from Supabase's default grants.
 * Without 20270101120000 the winner is 20261103110000 and the revoked cases
 * below fail; the rate, quota and allowed cases are the guards that the move
 * changed nothing else.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { SUPABASE_DEFAULTS } from "../helpers/supabase-defaults";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const DIR = resolve(__dirname, "../../../supabase/migrations");
const read = (f: string) => readFileSync(resolve(DIR, f), "utf8");
const DEFINES = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort()
  .filter((f) => /CREATE (OR REPLACE )?FUNCTION public\.api_key_check\(/.test(read(f)));
const WINNING = DEFINES[DEFINES.length - 1];

const TABLES = `
  CREATE TABLE public.api_keys (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key_hash text NOT NULL UNIQUE,
    tier text NOT NULL DEFAULT 'free', rate_per_min integer NOT NULL DEFAULT 2, daily_quota integer NOT NULL DEFAULT 3,
    revoked_at timestamptz, user_id uuid, last_used_at timestamptz);
  CREATE TABLE public.api_rate (key_id uuid NOT NULL, minute timestamptz NOT NULL, calls integer NOT NULL DEFAULT 0, PRIMARY KEY (key_id, minute));
  CREATE TABLE public.api_quota (key_id uuid NOT NULL, day date NOT NULL, calls integer NOT NULL DEFAULT 0, PRIMARY KEY (key_id, day));
  CREATE TABLE public.api_usage (key_id uuid NOT NULL, day date NOT NULL, endpoint text NOT NULL, calls integer NOT NULL DEFAULT 0,
    PRIMARY KEY (key_id, day, endpoint));
  CREATE TABLE public.agent_passes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
    session_hours integer NOT NULL DEFAULT 6, applications_total integer NOT NULL DEFAULT 10, applications_used integer NOT NULL DEFAULT 0,
    rate_per_min integer NOT NULL DEFAULT 60, daily_quota integer NOT NULL DEFAULT 5000,
    shelf_expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
    activated_at timestamptz, expires_at timestamptz, closed_at timestamptz, close_reason text);
`;

const USER = "00000000-0000-4000-8000-0000000000d8";
let pg: PGlite;

type Row = { is_allowed: boolean; deny_reason: string; key_tier: string; rate_limit: number; rate_used: number; quota_used: number };
const call = async (endpoint = "/v1/jobs") =>
  (await pg.query<Row>(`SELECT * FROM public.api_key_check('hash-d8', $1)`, [endpoint])).rows[0];
const count = async (table: string) =>
  Number((await pg.query<{ n: number }>(`SELECT coalesce(sum(calls), 0)::int AS n FROM public.${table}`)).rows[0].n);

async function key(revoked: boolean, withPass = false) {
  await pg.exec(`
    DELETE FROM public.api_rate; DELETE FROM public.api_quota; DELETE FROM public.api_usage;
    DELETE FROM public.agent_passes; DELETE FROM public.api_keys;
    INSERT INTO public.api_keys (key_hash, user_id, revoked_at)
      VALUES ('hash-d8', '${USER}', ${revoked ? "now() - interval '1 day'" : "NULL"});
    ${withPass ? `INSERT INTO public.agent_passes (user_id, shelf_expires_at) VALUES ('${USER}', now() - interval '1 minute');` : ""}`);
}

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(SUPABASE_DEFAULTS);
  await pg.exec(TABLES);
  await pg.exec(read(WINNING));
  await pg.exec(read(WINNING));
}, 180_000);
afterAll(async () => { try { await pg.close(); } catch { /* best effort */ } });

describe(`the winning api_key_check (${WINNING})`, () => {
  describe("a revoked key", () => {
    beforeEach(() => key(true));

    it("is answered 'revoked' on every call, including past its per-minute limit of 2", async () => {
      const reasons: string[] = [];
      for (let i = 0; i < 6; i++) reasons.push((await call()).deny_reason);
      expect(reasons).toEqual(Array(6).fill("revoked"));
    });

    it("writes no minute, day or usage row", async () => {
      for (let i = 0; i < 4; i++) await call();
      expect(await count("api_rate")).toBe(0);
      expect(await count("api_quota")).toBe(0);
      expect(await count("api_usage")).toBe(0);
    });

    it("states its own per-minute pair with nothing used, and quota_used 0", async () => {
      const r = await call();
      expect(r).toMatchObject({ is_allowed: false, deny_reason: "revoked", key_tier: "free", rate_limit: 2, rate_used: 0, quota_used: 0 });
    });

    it("on /mcp/ does not close its user's run-out pass (a revoked key writes nothing)", async () => {
      await key(true, true);
      expect((await call("/mcp/search_jobs")).deny_reason).toBe("revoked");
      const p = (await pg.query<{ closed_at: string | null }>(`SELECT closed_at FROM public.agent_passes`)).rows[0];
      expect(p.closed_at).toBeNull();
    });
  });

  describe("a live key (unchanged)", () => {
    beforeEach(() => key(false));

    it("is allowed twice, then refused 'rate_limited' in the same minute", async () => {
      const reasons: string[] = [];
      for (let i = 0; i < 4; i++) { const r = await call(); reasons.push(r.is_allowed ? "ok" : r.deny_reason); }
      expect(reasons).toEqual(["ok", "ok", "rate_limited", "rate_limited"]);
      expect(await count("api_rate")).toBe(4);
    });

    it("is refused 'quota_exceeded' past its day once the minute has room", async () => {
      await pg.exec(`UPDATE public.api_keys SET rate_per_min = 100`);
      const reasons: string[] = [];
      for (let i = 0; i < 5; i++) { const r = await call(); reasons.push(r.is_allowed ? "ok" : r.deny_reason); }
      expect(reasons).toEqual(["ok", "ok", "ok", "quota_exceeded", "quota_exceeded"]);
      expect(await count("api_usage")).toBe(3);
    });

    it("an unknown key is still 'unknown_key'", async () => {
      const r = (await pg.query<Row>(`SELECT * FROM public.api_key_check('no-such-hash', '/v1/jobs')`)).rows[0];
      expect(r.deny_reason).toBe("unknown_key");
    });
  });

  it("is closed to anon and authenticated, open to service_role", async () => {
    const can = async (role: string) =>
      (await pg.query<{ ok: boolean }>(`SELECT has_function_privilege('${role}', 'public.api_key_check(text,text)', 'EXECUTE') AS ok`)).rows[0].ok;
    expect(await can("anon")).toBe(false);
    expect(await can("authenticated")).toBe(false);
    expect(await can("service_role")).toBe(true);
  });
});
