// @vitest-environment node
/**
 * EVERY DEFINER NAMES ITS SEARCH PATH, AND A TRIGGER IS NOBODY'S RPC (full
 * debug D8, 2027-01-01; D8-03 and D8-04, migration 20270101121000).
 *
 * D8-03: the five mail-queue wrappers (enqueue_email, read_email_batch,
 * delete_email, move_to_dlq, enqueue_email_delayed) were the only SECURITY
 * DEFINER functions in the lane with no SET search_path. Run in pglite from
 * Supabase's default grants: the wrappers exactly as the lane last defines
 * them, over a stand-in pgmq, then the fix. After it each carries the pinned
 * path and still hands its queue call through unchanged (no mail is held).
 * The stand-in pgmq names everything with its schema, so it cannot show a
 * real pgmq that resolved names through the caller's path; the real wrappers
 * already ran under PostgREST's public, extensions with no pgmq on it, which
 * the pinned path contains.
 *
 * D8-04: agent_searches_cap(), a definer trigger function, was never revoked.
 * Read from the migration replay (function-acl.ts), which applies every file's
 * CREATE, DROP, GRANT and REVOKE in order from Supabase's defaults.
 *
 * Without 20270101121000 the fix is not found, nothing is applied, and the
 * "after" cases fail.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { SUPABASE_DEFAULTS } from "../helpers/supabase-defaults";
import { migrationReplay, anonCan, authenticatedCan } from "../helpers/function-acl";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const DIR = resolve(__dirname, "../../../supabase/migrations");
const FILES = readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
const read = (f: string) => readFileSync(resolve(DIR, f), "utf8");
const FIX = FILES.find((f) => f.includes("_every_definer_names_its_search_path_and_a_trigger_is_nobodys_rpc"));
const MAIL = ["enqueue_email", "read_email_batch", "delete_email", "move_to_dlq", "enqueue_email_delayed"];

/** The last CREATE [OR REPLACE] FUNCTION public.<fn>( ... $$; in the lane, as written. */
function lastDefinition(fn: string): string {
  const re = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${fn}\\s*\\([\\s\\S]*?\\$\\$;`, "g");
  let found = "";
  for (const f of FILES) for (const m of read(f).matchAll(re)) found = m[0];
  if (!found) throw new Error(`no definition of ${fn}`);
  return found;
}

const PGMQ = `
  CREATE SCHEMA pgmq;
  CREATE TABLE pgmq.log (q text, payload jsonb, delay integer, op text);
  CREATE FUNCTION pgmq.send(q text, m jsonb) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO pgmq.log VALUES (q, m, 0, 'send') RETURNING 41 $$;
  CREATE FUNCTION pgmq.send(q text, m jsonb, d integer) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO pgmq.log VALUES (q, m, d, 'send') RETURNING 42 $$;
  CREATE FUNCTION pgmq.read(q text, vt integer, n integer) RETURNS TABLE (msg_id bigint, read_ct integer, enqueued_at timestamptz, vt timestamptz, message jsonb)
    LANGUAGE sql AS $$ SELECT 7::bigint, 1, now(), now(), '{"to":"x"}'::jsonb $$;
  CREATE FUNCTION pgmq.delete(q text, id bigint) RETURNS boolean LANGUAGE sql AS $$ INSERT INTO pgmq.log VALUES (q, NULL, NULL, 'delete') RETURNING true $$;
  CREATE FUNCTION pgmq.create(q text) RETURNS void LANGUAGE sql AS $$ SELECT $$;
`;

let pg: PGlite;
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(SUPABASE_DEFAULTS);
  await pg.exec(PGMQ);
  for (const fn of MAIL) await pg.exec(lastDefinition(fn));
  await pg.exec(lastDefinition("agent_searches_cap"));
  if (FIX) {
    await pg.exec(read(FIX));
    await pg.exec(read(FIX));
  }
}, 180_000);
afterAll(async () => { try { await pg.close(); } catch { /* best effort */ } });

const config = async (fn: string) =>
  (await pg.query<{ cfg: string[] | null; def: boolean }>(
    `SELECT p.proconfig AS cfg, p.prosecdef AS def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = $1`, [fn])).rows;

describe("D8-03: the mail-queue definers", () => {
  it("the fix is in the lane", () => {
    expect(FIX, "20270101121000 is missing").toBeTruthy();
  });

  for (const fn of MAIL) {
    it(`${fn} is a definer with search_path pinned to public, extensions, pg_temp`, async () => {
      const rows = await config(fn);
      expect(rows.length).toBe(1);
      expect(rows[0].def).toBe(true);
      expect(rows[0].cfg ?? []).toContain("search_path=public, extensions, pg_temp");
    });
  }

  it("still hands every queue call through unchanged", async () => {
    await pg.exec(`SET ROLE service_role`);
    try {
      expect((await pg.query<{ v: number }>(`SELECT public.enqueue_email('auth_emails', '{"a":1}') AS v`)).rows[0].v).toBe(41);
      expect((await pg.query<{ v: number }>(`SELECT public.enqueue_email_delayed('auth_emails', '{"a":2}', 30) AS v`)).rows[0].v).toBe(42);
      expect((await pg.query<{ msg_id: number }>(`SELECT * FROM public.read_email_batch('auth_emails', 10, 30)`)).rows[0].msg_id).toBe(7);
      expect((await pg.query<{ v: boolean }>(`SELECT public.delete_email('auth_emails', 7) AS v`)).rows[0].v).toBe(true);
      expect((await pg.query<{ v: number }>(`SELECT public.move_to_dlq('auth_emails', 'auth_emails_dlq', 7, '{"a":3}') AS v`)).rows[0].v).toBe(41);
    } finally {
      await pg.exec(`RESET ROLE`);
    }
  });

  it("stays closed to anon and authenticated at the end of the migration replay", () => {
    const replay = migrationReplay();
    for (const sig of ["public.enqueue_email(text,jsonb)", "public.read_email_batch(text,integer,integer)",
      "public.delete_email(text,bigint)", "public.move_to_dlq(text,text,bigint,jsonb)", "public.enqueue_email_delayed(text,jsonb,integer)"]) {
      const f = replay.fns.get(sig);
      expect(f, `the replay lost ${sig}`).toBeTruthy();
      expect(anonCan(f!) || authenticatedCan(f!), sig).toBe(false);
    }
  });
});

describe("D8-04: agent_searches_cap()", () => {
  it("is closed to the client roles in pglite after the fix", async () => {
    for (const role of ["anon", "authenticated"]) {
      const ok = (await pg.query<{ ok: boolean }>(
        `SELECT has_function_privilege('${role}', 'public.agent_searches_cap()', 'EXECUTE') AS ok`)).rows[0].ok;
      expect(ok, role).toBe(false);
    }
  });

  it("is closed to the client roles at the end of the migration replay", () => {
    const f = migrationReplay().fns.get("public.agent_searches_cap()");
    expect(f, "the replay lost agent_searches_cap").toBeTruthy();
    expect(anonCan(f!)).toBe(false);
    expect(authenticatedCan(f!)).toBe(false);
  });
});
