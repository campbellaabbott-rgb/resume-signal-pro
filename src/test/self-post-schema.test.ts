// @vitest-environment node
/**
 * SELF-POSTED ROLES AND PROJECTS: THE SCHEMA HOLDS WHAT THE DESIGN PROMISES
 * (self-post round R1; design ~/.config/resumebooster/self-post-1231/design.md
 * §3.1, §4.1, §11, §12).
 *
 * Started from Supabase's default grants (helpers/supabase-defaults.ts), so a
 * missing REVOKE shows as an open table here, as it would live. Both migrations
 * are applied twice (each must be safe to run again). Then:
 *   - anon and authenticated can read and write none of the eight record
 *     tables, call none of the trigger functions, and may only SELECT
 *     rb_projects (never write it);
 *   - the audit trail refuses UPDATE, DELETE and TRUNCATE, for the service role
 *     (no grant) and for the table's owner (the trigger);
 *   - a submitted revision always carries a sane pay range or budget, a post is
 *     a role or a project, an individual posts only projects, an expiry is at
 *     most 30 days and renewals at most 2, and a live revision is clean or
 *     owner-approved;
 *   - rb_projects carries only public columns, only live projects, drops a
 *     project the moment it stops being live, and shows a client only
 *     unexpired rows;
 *   - job_alerts.kind and job_board_closures.closure_kind take only their kinds;
 *   - the self-check refuses the file with one REVOKE taken out (the control
 *     that proves it can fail).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";

vi.setConfig({ hookTimeout: 120_000, testTimeout: 60_000 });

const DIR = resolve(__dirname, "../../supabase/migrations");
const file = (stamp: string) => readFileSync(resolve(DIR, readdirSync(DIR).find((f) => f.startsWith(`${stamp}_`))!), "utf8");
const TABLES_SQL = file("20261231080000");
const KINDS_SQL = file("20261231081000");
const ALERTS_SQL = file("20261208100000");

const CLOSED = [
  "self_post_posters", "self_post_employers", "self_post_domains", "self_posts",
  "self_post_revisions", "self_post_events", "self_post_reports", "self_post_rules",
];
const FUNCTIONS = [
  "self_post_events_dated_now", "self_post_posters_unlist_when_gone",
  "self_post_events_stay_as_written", "self_posts_keep_their_shape", "self_post_revisions_keep_what_was_checked",
  "self_post_employers_label_their_posts", "rb_projects_list_only_live_projects", "self_posts_unlist_a_project",
];

/** job_board_closures as it stands live (the columns this file touches), on the defaults. */
const STAND_INS = `
  CREATE TABLE public.job_board_closures (
    event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    posting_id text NOT NULL, source text NOT NULL, company_token text NOT NULL,
    company text NOT NULL DEFAULT '', title text NOT NULL DEFAULT '',
    closed_at timestamptz NOT NULL DEFAULT now()
  );
  ALTER TABLE public.job_board_closures ENABLE ROW LEVEL SECURITY;
  INSERT INTO public.job_board_closures (posting_id, source, company_token) VALUES ('greenhouse:acme:1', 'greenhouse', 'acme');
`;

async function fresh(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SUPABASE_DEFAULTS);
  await db.exec(STAND_INS);
  await db.exec(ALERTS_SQL);
  return db;
}

/** The error code a statement raises as `role`, or "ok". */
async function as(db: PGlite, role: string, sql: string): Promise<string> {
  return (await asWhy(db, role, sql)).code;
}
/** The error code and message a statement raises as `role` ("ok" and "" when it runs). */
async function asWhy(db: PGlite, role: string, sql: string): Promise<{ code: string; message: string }> {
  await db.exec(`SET ROLE ${role}`);
  try {
    await db.exec(sql);
    return { code: "ok", message: "" };
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return { code: String(err.code ?? e), message: String(err.message ?? e) };
  } finally {
    await db.exec("RESET ROLE");
  }
}
const asService = (db: PGlite, sql: string) => as(db, "service_role", sql);

const P1 = "00000000-0000-4000-8000-000000000001";
const P2 = "00000000-0000-4000-8000-000000000002";
const USER = "00000000-0000-4000-8000-0000000000aa";
const STRANGER = "00000000-0000-4000-8000-0000000000cc";
const SOLO = "00000000-0000-4000-8000-0000000000bb";
const TERMS = "2026-12-31";

let db: PGlite;

const seed = `
  INSERT INTO public.self_post_employers (domain, token, display_name, is_agency) VALUES ('acme.com', 'rb~acme-com', 'Acme Robotics', false);
  INSERT INTO public.self_post_domains (user_id, domain, work_email, status, verified_at, verified_by)
    VALUES ('${USER}', 'acme.com', 'jo@acme.com', 'verified', now(), 'code');
  INSERT INTO public.self_post_posters (user_id, terms_version, terms_accepted_at) VALUES ('${USER}', '${TERMS}', now());
  INSERT INTO public.self_post_posters (user_id, terms_version, terms_accepted_at) VALUES ('${STRANGER}', '${TERMS}', now());
  INSERT INTO public.self_post_posters (user_id, terms_version, terms_accepted_at, individual_token, individual_name)
    VALUES ('${SOLO}', '${TERMS}', now(), 'rb~u-k3m9q2zx', 'Sam T.');
`;

/** A post row's columns, with the given overrides. */
function postSql(o: Record<string, string>): string {
  const row: Record<string, string> = {
    id: `'${P1}'`, key: "'0123456789'", kind: "'role'", poster_kind: "'company'", domain: "'acme.com'",
    author_user_id: `'${USER}'`, terms_version: `'${TERMS}'`, ...o,
  };
  return `INSERT INTO public.self_posts (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).join(", ")})`;
}
function revSql(o: Record<string, string>): string {
  const row: Record<string, string> = {
    post_id: `'${P1}'`, kind: "'role'", rev: "1", fields: "'{}'", outcome: "'clean'",
    pay_min: "80000", pay_max: "100000", pay_currency: "'USD'", pay_period: "'year'", ...o,
  };
  return `INSERT INTO public.self_post_revisions (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).join(", ")})`;
}

beforeAll(async () => {
  db = await fresh();
  for (let i = 0; i < 2; i++) {
    await db.exec(TABLES_SQL);
    await db.exec(KINDS_SQL);
  }
});

describe("client roles", () => {
  it("anon and authenticated can neither read nor write any record table", async () => {
    for (const role of ["anon", "authenticated"]) {
      for (const t of CLOSED) {
        expect(await as(db, role, `SELECT 1 FROM public.${t} LIMIT 1`), `${role} SELECT ${t}`).toBe("42501");
        expect(await as(db, role, `DELETE FROM public.${t}`), `${role} DELETE ${t}`).toBe("42501");
        const col = t === "self_post_rules" ? "added_at" : "created_at";
        expect(await as(db, role, `UPDATE public.${t} SET ${col} = now()`), `${role} UPDATE ${t}`).toBe("42501");
      }
      expect(await as(db, role, `INSERT INTO public.self_post_posters (user_id, terms_version, terms_accepted_at) VALUES ('${P2}', 'x', now())`)).toBe("42501");
      expect(await as(db, role, `INSERT INTO public.self_post_events (actor, action) VALUES ('poster', 'x')`)).toBe("42501");
      expect(await as(db, role, `INSERT INTO public.self_post_rules (kind, value, effect) VALUES ('phrase', 'x', 'flag')`)).toBe("42501");
      expect(await as(db, role, `SELECT nextval('public.self_post_events_id_seq')`)).toBe("42501");
    }
  });

  it("rb_projects is readable by clients and writable only by the service role", async () => {
    for (const role of ["anon", "authenticated"]) {
      expect(await as(db, role, "SELECT * FROM public.rb_projects")).toBe("ok");
      expect(await as(db, role, "DELETE FROM public.rb_projects")).toBe("42501");
      expect(await as(db, role, "UPDATE public.rb_projects SET title = 'x'")).toBe("42501");
      expect(await as(db, role, `INSERT INTO public.rb_projects (id) VALUES ('${P2}')`)).toBe("42501");
    }
    expect(await asService(db, "SELECT * FROM public.rb_projects")).toBe("ok");
    for (const t of [...CLOSED, "rb_projects"]) {
      expect(await asService(db, `TRUNCATE public.${t}`), `service_role TRUNCATE ${t}`).toBe("42501");
    }
    expect((await asWhy(db, "service_role", "DELETE FROM public.self_post_revisions")).message).toMatch(/permission denied/);
  });

  it("no client role or PUBLIC may call a self-post function", async () => {
    const { rows } = await db.query<{ proname: string; anon: boolean; auth: boolean; svc: boolean; pub: boolean; def: boolean; cfg: string[] | null }>(
      `SELECT p.proname,
              has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
              has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth,
              has_function_privilege('service_role', p.oid, 'EXECUTE') AS svc,
              EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0) AS pub,
              p.prosecdef AS def, p.proconfig AS cfg
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = ANY($1)`, [FUNCTIONS]);
    expect(rows.map((r) => r.proname).sort()).toEqual([...FUNCTIONS].sort());
    for (const r of rows) {
      expect([r.anon, r.auth, r.pub], r.proname).toEqual([false, false, false]);
      expect(r.svc, r.proname).toBe(true);
      expect(r.def, `${r.proname} runs as its caller`).toBe(false);
      expect((r.cfg ?? []).some((c) => c.startsWith("search_path=")), r.proname).toBe(true);
    }
  });

  it("no self-post table references auth.users or anything outside its own set", async () => {
    const { rows } = await db.query<{ conrelid: string; confrelid: string }>(
      `SELECT conrelid::regclass::text, confrelid::regclass::text FROM pg_constraint
        WHERE contype = 'f' AND conrelid::regclass::text = ANY($1)`, [[...CLOSED, "rb_projects"]]);
    expect(rows.length, "the set's own keys are read").toBeGreaterThan(3);
    for (const r of rows) expect([...CLOSED, "rb_projects"], `${r.conrelid} → ${r.confrelid}`).toContain(r.confrelid);
  });
});

describe("the audit trail", () => {
  it("takes an insert from the service role, dated by the database, and refuses every change after", async () => {
    expect(await asService(db, `INSERT INTO public.self_post_events (actor, action, owner_key_fp, created_at) VALUES ('owner', 'approve', 'deadbeef', '2020-01-01')`)).toBe("ok");
    const { rows: dated } = await db.query<{ old: boolean }>("SELECT created_at < now() - interval '1 day' AS old FROM public.self_post_events");
    expect(dated[0].old, "a writer cannot back-date an event").toBe(false);
    // The service role holds no such privilege: refused before any trigger runs.
    for (const sql of ["UPDATE public.self_post_events SET note = 'x'", "DELETE FROM public.self_post_events", "TRUNCATE public.self_post_events"]) {
      expect((await asWhy(db, "service_role", sql)).message, sql).toMatch(/permission denied/);
    }
    // The owner of the table holds every privilege: the trigger still refuses.
    await expect(db.exec("UPDATE public.self_post_events SET note = 'x'")).rejects.toThrow(/append-only/);
    await expect(db.exec("DELETE FROM public.self_post_events")).rejects.toThrow(/append-only/);
    await expect(db.exec("TRUNCATE public.self_post_events")).rejects.toThrow(/append-only/);
    const { rows } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.self_post_events");
    expect(rows[0].n).toBe(1);
  });
});

const LIVE_NOW = "status = 'live', posted_at = now(), first_posted_at = now(), first_seen = now(), expires_at = now() + interval '30 days'";

describe("constraints", () => {
  beforeAll(async () => {
    expect(await asService(db, seed)).toBe("ok");
    expect(await asService(db, postSql({}))).toBe("ok");
  });

  it("a post is a role or a project, by a company, an agency or an individual", async () => {
    expect(await asService(db, postSql({ id: `'${P2}'`, key: "'abcdefghjk'", kind: "'gig'" }))).toBe("23514");
    expect(await asService(db, postSql({ id: `'${P2}'`, key: "'abcdefghjk'", poster_kind: "'person'" }))).toBe("23514");
    expect(await asService(db, postSql({ id: `'${P2}'`, key: "'abcdefghjk'", status: "'published'" }))).toBe("23514");
    expect(await asService(db, postSql({ id: `'${P2}'`, key: "'ABCDEFGHJK'" })), "a key is lower-case Crockford").toBe("23514");
  });

  it("an individual posts projects only, and never under a domain", async () => {
    const solo = { id: `'${P2}'`, key: "'abcdefghjk'", poster_kind: "'individual'", domain: "NULL", author_user_id: `'${SOLO}'` };
    expect(await asService(db, postSql({ ...solo, kind: "'role'" }))).toBe("23514");
    expect(await asService(db, postSql({ ...solo, kind: "'project'", domain: "'acme.com'" }))).toBe("23514");
    expect(await asService(db, postSql({ ...solo, kind: "'project'", poster_kind: "'company'" })), "a company post needs its domain").toBe("23514");
    expect(await asService(db, postSql({ ...solo, kind: "'project'", author_user_id: `'${STRANGER}'` })), "an account with no individual token").toBe("23514");
    expect(await asService(db, postSql({ ...solo, kind: "'project'" }))).toBe("ok");
    await db.exec(`DELETE FROM public.self_posts WHERE id = '${P2}'`);
  });

  it("a company post is made by an account with a verified claim, and goes live only while one exists", async () => {
    const r = await asWhy(db, "service_role", postSql({ id: `'${P2}'`, key: "'abcdefghjk'", author_user_id: `'${STRANGER}'` }));
    expect(r.code).toBe("23514");
    expect(r.message).toMatch(/no verified claim/);
    // The owner's test employer is made by the admin path, under no claim.
    expect(await asService(db, `INSERT INTO public.self_post_employers (domain, token, display_name, is_agency) VALUES ('rb-test.invalid', 'rb~test', 'Test employer', false)`)).toBe("ok");
    expect(await asService(db, postSql({ id: `'${P2}'`, key: "'abcdefghjk'", author_user_id: `'${STRANGER}'`, domain: "'rb-test.invalid'", status: "'test'" }))).toBe("ok");
    await db.exec(`DELETE FROM public.self_posts WHERE id = '${P2}'`);
    // With the only claim revoked, the post cannot go live.
    expect(await asService(db, revSql({ rev: "1" }))).toBe("ok");
    await db.exec(`UPDATE public.self_post_domains SET status = 'revoked' WHERE user_id = '${USER}'`);
    const live = await asWhy(db, "service_role", `UPDATE public.self_posts SET ${LIVE_NOW}, live_rev = 1 WHERE id = '${P1}'`);
    expect(live.message).toMatch(/no account holds a verified claim/);
    await db.exec(`UPDATE public.self_post_domains SET status = 'verified' WHERE user_id = '${USER}'`);
  });

  it("a post keeps its author, kind and key, and an individual's post never becomes a company's", async () => {
    const P7 = "00000000-0000-4000-8000-000000000008";
    expect(await asService(db, postSql({ id: `'${P7}'`, key: "'7777777777'", kind: "'project'", poster_kind: "'individual'", domain: "NULL", author_user_id: `'${SOLO}'` }))).toBe("ok");
    const go = (x: string) => asService(db, `UPDATE public.self_posts SET ${x} WHERE id = '${P7}'`);
    expect(await go(`author_user_id = '${USER}'`)).toBe("23514");
    expect(await go("key = '8888888888'")).toBe("23514");
    expect(await go("kind = 'role', poster_kind = 'company', domain = 'acme.com'")).toBe("23514");
    expect(await go("poster_kind = 'company', domain = 'acme.com'"), "individual to company").toBe("23514");
  });

  it("the owner's test employer never goes live", async () => {
    const P8 = "00000000-0000-4000-8000-000000000009";
    expect(await asService(db, postSql({ id: `'${P8}'`, key: "'9999999999'", author_user_id: `'${STRANGER}'`, domain: "'rb-test.invalid'", status: "'test'" }))).toBe("ok");
    expect(await asService(db, revSql({ post_id: `'${P8}'` }))).toBe("ok");
    const r = await asWhy(db, "service_role", `UPDATE public.self_posts SET ${LIVE_NOW}, live_rev = 1 WHERE id = '${P8}'`);
    expect(r.message).toMatch(/never goes live/);
  });

  it("a submitted revision always states a sane pay range", async () => {
    const cases: [Record<string, string>, string][] = [
      [{ pay_min: "NULL", pay_max: "NULL", pay_currency: "NULL", pay_period: "NULL" }, "clean without pay"],
      [{ outcome: "'flagged'", pay_min: "NULL", pay_max: "NULL", pay_currency: "NULL", pay_period: "NULL" }, "flagged without pay"],
      [{ pay_max: "NULL" }, "no max"],
      [{ pay_currency: "NULL" }, "no currency"],
      [{ pay_period: "NULL" }, "no period"],
      [{ pay_min: "0" }, "min of zero"],
      [{ pay_min: "-5" }, "negative min"],
      [{ pay_min: "120000" }, "min above max"],
      [{ pay_min: "'NaN'", pay_max: "'NaN'" }, "NaN"],
      [{ pay_min: "1", pay_max: "'NaN'" }, "NaN max"],
      [{ pay_max: "'Infinity'" }, "infinite max"],
      [{ pay_min: "'-Infinity'" }, "minus infinity"],
      [{ pay_max: "2000000000" }, "absurd max"],
      [{ pay_currency: "'usd'" }, "lower-case currency"],
      [{ pay_currency: "'DOLLARS'" }, "not a currency code"],
      [{ pay_period: "'fixed'" }, "a fixed budget on a role"],
      [{ pay_period: "'fortnight'" }, "unknown period"],
    ];
    for (const [o, why] of cases) expect(await asService(db, revSql({ rev: "9", ...o })), why).toBe("23514");
    expect(await asService(db, revSql({ rev: "2", outcome: "'refused'", pay_min: "NULL", pay_max: "NULL", pay_currency: "NULL", pay_period: "NULL" })),
      "a refused revision may lack pay (P1 refused it)").toBe("ok");
    expect(await asService(db, revSql({ rev: "3" }))).toBe("ok");
    expect(await asService(db, revSql({ rev: "4", kind: "'project'", pay_period: "'fixed'" })), "a revision is of its post's kind").toBe("23503");
  });

  it("a revision, once checked, is never rewritten or deleted, and is decided once", async () => {
    const at = (rev: number) => `WHERE post_id = '${P1}' AND rev = ${rev}`;
    expect(await asService(db, `UPDATE public.self_post_revisions SET pay_max = 999999 ${at(3)}`)).toBe("42501");
    expect(await asService(db, `UPDATE public.self_post_revisions SET fields = '{"title":"x"}' ${at(3)}`)).toBe("42501");
    expect(await asService(db, `UPDATE public.self_post_revisions SET outcome = 'flagged' ${at(2)}`)).toBe("42501");
    await expect(db.exec(`DELETE FROM public.self_post_revisions ${at(2)}`), "not even by the owner").rejects.toThrow(/is kept/);
    await expect(db.exec("TRUNCATE public.self_post_revisions CASCADE")).rejects.toThrow(/is kept/);
    expect(await asService(db, revSql({ rev: "4", outcome: "'flagged'" }))).toBe("ok");
    expect(await asService(db, `UPDATE public.self_post_revisions SET decision = 'approved', decided_at = now(), decided_by = 'deadbeef' ${at(3)}`)).toBe("23514");
    expect(await asService(db, `UPDATE public.self_post_revisions SET decision = 'rejected', decided_at = now(), decided_by = 'deadbeef' ${at(4)}`)).toBe("ok");
    expect(await asService(db, `UPDATE public.self_post_revisions SET decision = 'approved' ${at(4)}`)).toBe("42501");
    expect(await asService(db, `UPDATE public.self_post_revisions SET decision_reason = 'changed my mind' ${at(4)}`), "a decision's reason is kept").toBe("42501");
    expect(await asService(db, revSql({ rev: "6", outcome: "'flagged'" }))).toBe("ok");
    expect(await asService(db, `UPDATE public.self_post_revisions SET decision = 'approved', decided_at = now() ${at(6)}`), "a decision is signed").toBe("23514");
    // delete-account's one permitted change: fields redacted once.
    expect(await asService(db, `UPDATE public.self_post_revisions SET fields = '{}', anonymised_at = now() ${at(3)}`)).toBe("ok");
    expect(await asService(db, `UPDATE public.self_post_revisions SET fields = '{"title":"back"}' ${at(3)}`), "and only once").toBe("42501");
    expect(await asService(db, `UPDATE public.self_post_revisions SET anonymised_at = NULL ${at(3)}`)).toBe("42501");
  });

  it("only a clean or approved revision goes live, and a flagged one waits", async () => {
    const go = (s: string) => asService(db, `UPDATE public.self_posts SET ${s} WHERE id = '${P1}'`);
    expect(await go(`${LIVE_NOW}, live_rev = 2`), "refused rev").toBe("23514");
    expect(await go(`${LIVE_NOW}, live_rev = 4`), "rejected rev").toBe("23514");
    expect(await go(`${LIVE_NOW}, live_rev = 9`), "no such rev").toBe("23514");
    expect(await go(LIVE_NOW), "live with no revision").toBe("23514");
    expect(await go("status = 'waiting_review'"), "waiting with nothing pending").toBe("23514");
    expect(await go("status = 'waiting_review', pending_rev = 3"), "a clean rev never waits").toBe("23514");
    expect(await asService(db, revSql({ rev: "5", outcome: "'flagged'" }))).toBe("ok");
    expect(await go("status = 'waiting_review', pending_rev = 5")).toBe("ok");
    expect(await go(`${LIVE_NOW}, live_rev = 3, pending_rev = NULL`)).toBe("ok");
    expect(await go("status = 'closed', pending_rev = 5"), "pending only on live or waiting").toBe("23514");
    expect(await go("status = 'closed'")).toBe("ok");
  });

  it("an expiry is at most 30 days after posting, and a post renews at most twice", async () => {
    const P5 = "00000000-0000-4000-8000-000000000005";
    expect(await asService(db, postSql({ id: `'${P5}'`, key: "'5555555555'" }))).toBe("ok");
    expect(await asService(db, revSql({ post_id: `'${P5}'` }))).toBe("ok");
    const go = (s: string) => asService(db, `UPDATE public.self_posts SET ${s} WHERE id = '${P5}'`);
    const dates = (posted: string, expires: string) =>
      `status = 'live', live_rev = 1, posted_at = now() - interval '${posted}', first_posted_at = now() - interval '80 days', first_seen = now() - interval '80 days', expires_at = now() + interval '${expires}'`;
    expect(await go(dates("80 days", "-49 days 23 hours")), "31 days").toBe("23514");
    expect(await go(dates("80 days", "-81 days")), "before posting").toBe("23514");
    expect(await go(dates("80 days", "-50 days"))).toBe("ok");
    expect(await go("posted_at = now() - interval '45 days', expires_at = now() - interval '15 days'"), "posted again without a renewal").toBe("23514");
    expect(await go("posted_at = now() - interval '45 days', expires_at = now() - interval '15 days', renewals = 1")).toBe("ok");
    expect(await go("renewals = 0"), "renewals never go down").toBe("23514");
    expect(await go("posted_at = now() - interval '8 days', expires_at = now() + interval '22 days', renewals = 2")).toBe("ok");
    expect(await go("renewals = 3")).toBe("23514");
    expect(await go("first_seen = now()"), "first_seen is kept").toBe("23514");
    expect(await go("posted_at = now() + interval '1 day', expires_at = now() + interval '20 days', renewals = 2"), "posted in the future").toBe("23514");
    expect(await go("posted_at = NULL")).toBe("23514");
    // Two renewals reach at most 30 + 2 x 37 days past the first go-live.
    const P6 = "00000000-0000-4000-8000-000000000006";
    expect(await asService(db, postSql({ id: `'${P6}'`, key: "'6666666666'" }))).toBe("ok");
    expect(await asService(db, revSql({ post_id: `'${P6}'` }))).toBe("ok");
    expect(await asService(db, `UPDATE public.self_posts SET status = 'live', live_rev = 1, posted_at = now() - interval '1 day',
      first_posted_at = now() - interval '10 days', first_seen = now() - interval '10 days', expires_at = now() + interval '25 days' WHERE id = '${P6}'`),
      "a counter of 0 cannot carry a renewed expiry").toBe("23514");
  });

  it("an employer's agency label follows onto its posts", async () => {
    expect(await asService(db, `UPDATE public.self_post_employers SET is_agency = true, agency_basis = 'owner' WHERE domain = 'acme.com'`)).toBe("ok");
    let { rows } = await db.query<{ poster_kind: string }>(`SELECT poster_kind FROM public.self_posts WHERE id = '${P1}'`);
    expect(rows[0].poster_kind).toBe("agency");
    expect(await asService(db, `UPDATE public.self_posts SET poster_kind = 'company' WHERE id = '${P1}'`)).toBe("ok");
    ({ rows } = await db.query<{ poster_kind: string }>(`SELECT poster_kind FROM public.self_posts WHERE id = '${P1}'`));
    expect(rows[0].poster_kind, "a post cannot shed its employer's agency label").toBe("agency");
    expect(await asService(db, `UPDATE public.self_post_employers SET is_agency = false, agency_basis = 'declared' WHERE domain = 'acme.com'`)).toBe("ok");
  });

  it("a work address must be at exactly the domain it proves", async () => {
    const claim = (email: string, domain: string) => asService(db,
      `INSERT INTO public.self_post_domains (user_id, domain, work_email) VALUES ('${P2}', '${domain}', '${email}')`);
    expect(await claim("jo@alumni.stanford.edu", "stanford.edu")).toBe("23514");
    expect(await claim("jo@acme.com.evil.io", "acme.com")).toBe("23514");
    expect(await claim("Jo@acme.com", "acme.com")).toBe("23514");
    expect(await claim("jo@acme.com", "acme.com")).toBe("ok");
    expect(await asService(db, `UPDATE public.self_post_domains SET status = 'verified' WHERE user_id = '${P2}'`), "verified says when and how").toBe("23514");
    expect(await asService(db, `UPDATE public.self_post_domains SET status = 'verified', verified_at = now(), verified_by = 'link' WHERE user_id = '${P2}'`), "no click-to-verify link").toBe("23514");
    expect(await asService(db, `UPDATE public.self_post_domains SET status = 'verified', verified_at = now(), verified_by = 'code' WHERE user_id = '${P2}'`)).toBe("ok");
  });

  it("an employer token never carries a dot and never takes an individual's shape", async () => {
    const emp = (domain: string, token: string) => asService(db,
      `INSERT INTO public.self_post_employers (domain, token, display_name, is_agency) VALUES ('${domain}', '${token}', 'X', false)`);
    expect(await emp("acme.co.uk", "rb~acme.co.uk")).toBe("23514");
    expect(await emp("u.abcdefgh", "rb~u-abcdefgh")).toBe("23514");
    expect(await emp("Acme.io", "rb~acme-io")).toBe("23514");
    expect(await emp("acme.co.uk", "rb~acme-co-uk")).toBe("ok");
  });
});

describe("rb_projects", () => {
  const PJ = "00000000-0000-4000-8000-000000000003";
  const RL = "00000000-0000-4000-8000-000000000004";
  const PC = "00000000-0000-4000-8000-000000000007";
  const TITLE = "Build a RAG search over our docs";
  const DESC = "Index 2,000 PDFs and ship a search page.";
  const FIELDS = `'${JSON.stringify({ title: TITLE, description: DESC })}'`;
  const live = "status = 'live', posted_at = now() - interval '20 days', first_posted_at = now() - interval '20 days', first_seen = now() - interval '20 days', expires_at = now() + interval '9 days', live_rev = 1";
  // The post's own dates (each statement has its own now()).
  const of = (col: string, plus = "", id = PJ) => `(SELECT ${col}${plus} FROM public.self_posts WHERE id = '${id}')`;
  const projectRow = (o: Record<string, string> = {}, id = PJ) => {
    const row: Record<string, string> = {
      id: `'${id}'`, key: "'pjpjpjpjpj'", token: "'rb~u-k3m9q2zx'", poster_kind: "'individual'", display_name: "'Sam T.'",
      title: `'${TITLE}'`, description: `'${DESC}'`,
      work_kind: "'ai'", work_type: "'rag_search'", skills: "ARRAY['rag','python']",
      budget_min: "2000", budget_max: "3000", budget_currency: "'USD'", budget_period: "'fixed'",
      duration: "'1_to_4_weeks'", work_mode: "'remote'", respond_by: "'url'", respond_url: "'https://example.org/apply'",
      posted_at: of("posted_at", "", id), first_posted_at: of("first_posted_at", "", id), expires_at: of("expires_at", "", id), ...o,
    };
    return `INSERT INTO public.rb_projects (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).join(", ")})`;
  };
  const listed = async () => (await db.query<{ key: string }>("SELECT key FROM public.rb_projects ORDER BY key")).rows.map((r) => r.key);

  beforeAll(async () => {
    expect(await asService(db, postSql({ id: `'${PJ}'`, key: "'pjpjpjpjpj'", kind: "'project'", poster_kind: "'individual'", domain: "NULL", author_user_id: `'${SOLO}'` }))).toBe("ok");
    expect(await asService(db, revSql({ post_id: `'${PJ}'`, kind: "'project'", fields: FIELDS, pay_min: "2000", pay_max: "3000", pay_period: "'fixed'" }))).toBe("ok");
    expect(await asService(db, postSql({ id: `'${RL}'`, key: "'rmrmrmrmrm'" }))).toBe("ok");
    expect(await asService(db, revSql({ post_id: `'${RL}'` }))).toBe("ok");
    expect(await asService(db, `UPDATE public.self_posts SET ${live} WHERE id = '${RL}'`)).toBe("ok");
  });

  it("carries only public columns", async () => {
    const { rows } = await db.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'rb_projects' ORDER BY ordinal_position");
    expect(rows.map((r) => r.column_name).sort()).toEqual([
      "budget_bonus", "budget_currency", "budget_max", "budget_min", "budget_note", "budget_period", "city", "country",
      "description", "display_name", "domain", "duration", "expires_at", "first_posted_at", "hours_per_week", "id", "key",
      "posted_at", "poster_kind", "profile_url", "renewals", "respond_by", "respond_url", "skills", "start_date", "timezone_overlap",
      "title", "token", "updated_at", "work_kind", "work_mode", "work_type",
    ]);
  });

  it("refuses a project that is not live, a role, and a row that is not its post's", async () => {
    expect(await asService(db, projectRow()), "a draft project").toBe("23514");
    expect(await asService(db, `UPDATE public.self_posts SET ${live} WHERE id = '${PJ}'`)).toBe("ok");
    expect(await asService(db, projectRow({ id: `'${RL}'`, key: "'rmrmrmrmrm'" })), "a role").toBe("23514");
    const bad: [Record<string, string>, string][] = [
      [{ token: "'rb~u-zzzzzzzz'" }, "another poster's token"],
      [{ display_name: "'Somebody Else'" }, "another name"],
      [{ profile_url: "'https://example.org/me'" }, "a profile link the poster never gave"],
      [{ expires_at: of("expires_at", " + interval '1 second'") }, "past its post's expiry"],
      [{ posted_at: of("posted_at", " + interval '1 second'") }, "another posting date"],
      [{ budget_max: "3500" }, "a budget that is not the live revision's"],
      [{ budget_currency: "'EUR'" }, "a currency that is not the live revision's"],
      [{ title: "'Something else entirely'" }, "a title that is not the live revision's"],
      [{ budget_min: "4000" }, "min above max"],
      [{ budget_period: "'year'" }, "a yearly budget"],
      [{ work_type: "'web'" }, "an AI kind with an other type"],
      [{ respond_by: "'email'" }, "email with a url"],
      [{ respond_url: "'javascript:alert(1)'" }, "a script url"],
    ];
    for (const [o, why] of bad) expect(await asService(db, projectRow(o)), why).toBe("23514");
    expect(await asService(db, projectRow())).toBe("ok");
  });

  it("refuses an update that makes a listed row stop matching its post", async () => {
    const set = (s: string) => asService(db, `UPDATE public.rb_projects SET ${s} WHERE id = '${PJ}'`);
    expect(await set("token = 'rb~u-zzzzzzzz'")).toBe("23514");
    expect(await set("budget_min = 1000")).toBe("23514");
    expect(await set(`expires_at = ${of("expires_at", " + interval '1 day'")}`)).toBe("23514");
    expect(await set("key = 'rmrmrmrmrm'")).toBe("23514");
    expect(await set("skills = ARRAY['rag','python','llm']")).toBe("ok");
  });

  it("shows a client only unexpired rows", async () => {
    const read = async (role: string) => {
      await db.exec(`SET ROLE ${role}`);
      try { return await listed(); } finally { await db.exec("RESET ROLE"); }
    };
    expect(await read("anon")).toEqual(["pjpjpjpjpj"]);
    expect(await asService(db, `UPDATE public.rb_projects SET expires_at = now() - interval '1 minute' WHERE id = '${PJ}'`)).toBe("ok");
    expect(await read("anon")).toEqual([]);
    expect(await read("authenticated")).toEqual([]);
    expect(await read("service_role")).toEqual(["pjpjpjpjpj"]);
  });

  it("drops a project whose expiry is shortened, whose poster is suspended, or that stops being live", async () => {
    expect(await asService(db, `UPDATE public.self_posts SET expires_at = expires_at - interval '1 day' WHERE id = '${PJ}'`)).toBe("ok");
    expect(await listed()).toEqual([]);
    expect(await asService(db, projectRow())).toBe("ok");
    expect(await asService(db, `UPDATE public.self_post_posters SET status = 'suspended' WHERE user_id = '${SOLO}'`)).toBe("ok");
    expect(await listed()).toEqual([]);
    expect(await asService(db, projectRow()), "a suspended individual cannot be listed").toBe("23514");
    expect(await asService(db, `UPDATE public.self_post_posters SET status = 'active' WHERE user_id = '${SOLO}'`)).toBe("ok");
    expect(await asService(db, projectRow())).toBe("ok");
    expect(await asService(db, `UPDATE public.self_posts SET status = 'expired' WHERE id = '${PJ}'`)).toBe("ok");
    expect(await listed()).toEqual([]);
    expect(await asService(db, projectRow()), "an expired project cannot come back").toBe("23514");
  });

  it("a company project carries its employer's name and follows its agency label, as the service role", async () => {
    expect(await asService(db, postSql({ id: `'${PC}'`, key: "'pcpcpcpcpc'", kind: "'project'" }))).toBe("ok");
    expect(await asService(db, revSql({ post_id: `'${PC}'`, kind: "'project'", fields: FIELDS, pay_min: "2000", pay_max: "3000", pay_period: "'fixed'" }))).toBe("ok");
    expect(await asService(db, `UPDATE public.self_posts SET ${live} WHERE id = '${PC}'`)).toBe("ok");
    const company = { key: "'pcpcpcpcpc'", token: "'rb~acme-com'", poster_kind: "'company'", domain: "'acme.com'", display_name: "'Acme Robotics'" };
    expect(await asService(db, projectRow({ ...company, display_name: "'Google'" }, PC)), "a name not the employer's").toBe("23514");
    expect(await asService(db, projectRow(company, PC))).toBe("ok");
    expect(await asService(db, `UPDATE public.self_post_employers SET is_agency = true, agency_basis = 'name_screen' WHERE domain = 'acme.com'`)).toBe("ok");
    expect(await listed(), "a relabelled employer's project is unlisted").toEqual([]);
    expect(await asService(db, projectRow(company, PC)), "and cannot come back under the old label").toBe("23514");
    expect(await asService(db, projectRow({ ...company, poster_kind: "'agency'" }, PC))).toBe("ok");
    expect(await asService(db, `UPDATE public.self_post_employers SET display_name = 'Acme Robotics Ltd' WHERE domain = 'acme.com'`)).toBe("ok");
    expect(await listed(), "a renamed employer's project is unlisted").toEqual([]);
    expect(await asService(db, projectRow({ ...company, poster_kind: "'agency'", display_name: "'Acme Robotics Ltd'" }, PC))).toBe("ok");
  });

  it("unlists a project given a new live revision, and lists it again only from that revision", async () => {
    const NEW_FIELDS = `'${JSON.stringify({ title: "A bigger RAG search", description: DESC })}'`;
    expect(await asService(db, revSql({ post_id: `'${PC}'`, rev: "2", kind: "'project'", fields: NEW_FIELDS, pay_min: "2500", pay_max: "4000", pay_period: "'fixed'" }))).toBe("ok");
    expect(await asService(db, `UPDATE public.self_posts SET live_rev = 2 WHERE id = '${PC}'`)).toBe("ok");
    expect(await listed()).toEqual([]);
    const company = { key: "'pcpcpcpcpc'", token: "'rb~acme-com'", poster_kind: "'agency'", domain: "'acme.com'", display_name: "'Acme Robotics Ltd'" };
    expect(await asService(db, projectRow(company, PC)), "the old revision's budget and title").toBe("23514");
    expect(await asService(db, projectRow({ ...company, title: "'A bigger RAG search'", budget_min: "2500", budget_max: "4000" }, PC))).toBe("ok");
  });

  it("unlists a banned employer's projects, and a banned employer's post cannot renew", async () => {
    expect(await asService(db, `UPDATE public.self_post_employers SET status = 'banned', banned_reason = 'test' WHERE domain = 'acme.com'`)).toBe("ok");
    expect(await listed()).toEqual([]);
    const r = await asWhy(db, "service_role", `UPDATE public.self_posts SET renewals = renewals + 1, posted_at = now(), expires_at = now() + interval '30 days' WHERE id = '${PC}'`);
    expect(r.message).toMatch(/is banned/);
    expect(await asService(db, `UPDATE public.self_post_employers SET status = 'active', banned_reason = NULL WHERE domain = 'acme.com'`)).toBe("ok");
  });

  it("unlists an individual whose poster row is deleted", async () => {
    expect(await asService(db, `UPDATE public.self_posts SET status = 'live', posted_at = now() - interval '1 day', expires_at = now() + interval '20 days', renewals = 1 WHERE id = '${PJ}'`)).toBe("ok");
    expect(await asService(db, projectRow({ renewals: "1" }))).toBe("ok");
    expect(await listed()).toEqual(["pjpjpjpjpj"]);
    await db.exec(`DELETE FROM public.self_post_posters WHERE user_id = '${SOLO}'`);
    expect(await listed()).toEqual([]);
  });
});

describe("the kinds on existing tables", () => {
  it("job_alerts.kind is job by default, project when asked, nothing else", async () => {
    const add = (email: string, kind?: string) => asService(db,
      `INSERT INTO public.job_alerts (email, alert_key, label${kind ? ", kind" : ""}) VALUES ('${email}', 'k', 'L'${kind ? `, '${kind}'` : ""})`);
    expect(await add("a@example.com")).toBe("ok");
    expect(await add("b@example.com", "project")).toBe("ok");
    expect(await add("c@example.com", "gig")).toBe("23514");
    const { rows } = await db.query<{ email: string; kind: string }>("SELECT email, kind FROM public.job_alerts ORDER BY email");
    expect(rows).toEqual([{ email: "a@example.com", kind: "job" }, { email: "b@example.com", kind: "project" }]);
  });

  it("a closure kind is a self-post kind on a self-post row only", async () => {
    const close = (source: string, kind: string) => asService(db,
      `INSERT INTO public.job_board_closures (posting_id, source, company_token, closure_kind) VALUES ('${source}:t:1', '${source}', 't', ${kind})`);
    expect(await close("rb", "'rb_expired'")).toBe("ok");
    expect(await close("rb", "'expired'")).toBe("23514");
    expect(await close("greenhouse", "'rb_filled'")).toBe("23514");
    expect(await close("greenhouse", "NULL")).toBe("ok");
  });
});

describe("the self-checks can fail", () => {
  it("refuse the tables file with one REVOKE taken out", async () => {
    const line = "REVOKE ALL ON TABLE public.self_post_domains FROM PUBLIC, anon, authenticated;";
    expect(TABLES_SQL).toContain(line);
    const d = await fresh();
    await expect(d.exec(TABLES_SQL.replace(line, ""))).rejects.toThrow(/end state: anon holds SELECT on public.self_post_domains/);
  });

  it("refuse the tables file with the policy widened to writes", async () => {
    const d = await fresh();
    const widened = TABLES_SQL.replace("GRANT SELECT ON TABLE public.rb_projects TO anon, authenticated;",
      "GRANT SELECT, INSERT ON TABLE public.rb_projects TO anon, authenticated;");
    expect(widened).not.toBe(TABLES_SQL);
    await expect(d.exec(widened)).rejects.toThrow(/end state: anon holds INSERT on public.rb_projects/);
  });

  it("refuse the tables file with the audit trail's delete granted back", async () => {
    const d = await fresh();
    const opened = TABLES_SQL.replace("GRANT SELECT, INSERT ON TABLE public.self_post_events TO service_role;",
      "GRANT SELECT, INSERT, DELETE ON TABLE public.self_post_events TO service_role;");
    expect(opened).not.toBe(TABLES_SQL);
    await expect(d.exec(opened)).rejects.toThrow(/service role holds DELETE on the append-only/);
  });

  it("refuse the kinds file when job_alerts has been opened to anon", async () => {
    const d = await fresh();
    await d.exec("GRANT SELECT ON TABLE public.job_alerts TO anon");
    await expect(d.exec(KINDS_SQL)).rejects.toThrow(/end state: anon holds SELECT on job_alerts/);
  });
});
