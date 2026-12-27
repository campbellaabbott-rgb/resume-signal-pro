// @vitest-environment node
/**
 * THE ADMIN LOCKOUT'S COUNTER, RUN (fix/1227-admin-lockout).
 *
 * The owner said yes to: 5 wrong tries from one address, then that address is
 * refused for 15 minutes, even with the right password. Migration
 * 20261227120000_admin_key_lockout.sql runs here on pglite, on Supabase's
 * default grants (anon and authenticated get everything unless a migration
 * takes it back), applied twice as a re-run on the live database would.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const MIGRATION = readFileSync(
  resolve(__dirname, "../../../supabase/migrations/20261227120000_admin_key_lockout.sql"),
  "utf8",
);
const A = "a".repeat(64);
const B = "b".repeat(64);

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
  `);
  await db.exec(MIGRATION);
  await db.exec(MIGRATION);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  await db.exec("RESET ROLE; DELETE FROM public.admin_key_attempts;");
});

async function attempt(hash: string, ok: boolean, role = "service_role"): Promise<boolean> {
  await db.exec(`SET ROLE ${role}`);
  try {
    const r = await db.query<{ locked: boolean }>("SELECT public.admin_key_attempt($1, $2) AS locked", [hash, ok]);
    return r.rows[0].locked;
  } finally {
    await db.exec("RESET ROLE");
  }
}

describe("the counter", () => {
  it("four wrong tries pass through, the fifth locks the address", async () => {
    for (let i = 1; i <= 4; i++) expect(await attempt(A, false), `try ${i}`).toBe(false);
    expect(await attempt(A, false), "try 5").toBe(true);
    expect(await attempt(A, false), "a try while locked").toBe(true);
  });

  it("the right password is refused while the address is locked", async () => {
    for (let i = 0; i < 5; i++) await attempt(A, false);
    expect(await attempt(A, true)).toBe(true);
  });

  it("another address is not locked by the first one's tries", async () => {
    for (let i = 0; i < 5; i++) await attempt(A, false);
    expect(await attempt(B, false)).toBe(false);
    expect(await attempt(B, true)).toBe(false);
  });

  it("the right password before the fifth try clears the count", async () => {
    for (let i = 0; i < 4; i++) await attempt(A, false);
    expect(await attempt(A, true)).toBe(false);
    for (let i = 0; i < 4; i++) expect(await attempt(A, false)).toBe(false);
  });

  it("the lock ends after 15 minutes: the right password opens again and the count starts over", async () => {
    for (let i = 0; i < 5; i++) await attempt(A, false);
    const r = await db.query<{ mins: number }>(
      "SELECT round(extract(epoch FROM locked_until - now()) / 60)::int AS mins FROM public.admin_key_attempts WHERE address_hash = $1",
      [A],
    );
    expect(r.rows[0].mins).toBe(15);
    await db.query("UPDATE public.admin_key_attempts SET locked_until = now() - interval '1 second' WHERE address_hash = $1", [A]);
    expect(await attempt(A, false), "a wrong try after the lock is the first of a new count").toBe(false);
    await db.query("UPDATE public.admin_key_attempts SET locked_until = NULL, window_start = now() - interval '1 hour', failures = 4 WHERE address_hash = $1", [A]);
    expect(await attempt(A, false), "four old failures outside the 15-minute window do not count").toBe(false);
    expect(await attempt(A, true)).toBe(false);
  });

  it("rows a day past their window and lock age out on the next call", async () => {
    await db.query(
      "INSERT INTO public.admin_key_attempts (address_hash, window_start, failures, locked_until) VALUES ($1, now() - interval '3 days', 5, now() - interval '2 days')",
      [B],
    );
    await attempt(A, false);
    const left = await db.query<{ address_hash: string }>("SELECT address_hash FROM public.admin_key_attempts");
    expect(left.rows.map((x) => x.address_hash)).toEqual([A]);
  });

  it("only a sha-256 hex hash is taken, never a raw address", async () => {
    await expect(attempt("203.0.113.9", false)).rejects.toThrow(/not an address hash/);
    await expect(db.query("INSERT INTO public.admin_key_attempts (address_hash) VALUES ('203.0.113.9')")).rejects.toThrow();
  });
});

describe("the doors", () => {
  it("anon and authenticated can neither call the counter nor read or write its table", async () => {
    for (const role of ["anon", "authenticated"]) {
      await expect(attempt(A, false, role), `${role} called the counter`).rejects.toThrow(/permission denied/);
      await db.exec(`SET ROLE ${role}`);
      await expect(db.query("SELECT * FROM public.admin_key_attempts"), `${role} read the table`).rejects.toThrow(/permission denied/);
      await expect(db.query(`INSERT INTO public.admin_key_attempts (address_hash) VALUES ('${A}')`)).rejects.toThrow(/permission denied/);
      await db.exec("RESET ROLE");
    }
  });

  it("the table keeps row level security on, and the function is a definer with a fixed search_path", async () => {
    const rls = await db.query<{ relrowsecurity: boolean }>("SELECT relrowsecurity FROM pg_class WHERE oid = 'public.admin_key_attempts'::regclass");
    expect(rls.rows[0].relrowsecurity).toBe(true);
    const fn = await db.query<{ prosecdef: boolean; proconfig: string[] }>(
      "SELECT prosecdef, proconfig FROM pg_proc WHERE oid = 'public.admin_key_attempt(text, boolean)'::regprocedure",
    );
    expect(fn.rows[0].prosecdef).toBe(true);
    expect(fn.rows[0].proconfig.join(",")).toMatch(/search_path=public, pg_temp/);
  });
});
