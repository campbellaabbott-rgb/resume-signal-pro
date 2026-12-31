// @vitest-environment node
/**
 * A DELETED ACCOUNT'S SELF-POSTING IS ANONYMISED, NEVER DELETED (self-post R2;
 * r1.md: delete-account closes live posts and clears the addresses; revisions
 * and events are the audit trail and R1's triggers refuse their DELETE).
 *
 * delete-account/self-post-anonymise.ts runs on a supabase-js-shaped client
 * over PGlite holding R1's migrations, as service_role, so R1's triggers judge
 * the one redaction they allow. Then: the posts are closed and still there,
 * every address is gone, revisions are redacted once, an event says so, a
 * second run changes nothing, and a database without the self-post tables
 * (the function deployed before the migration) is no reason to refuse a delete.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite, types } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";
import { anonymiseSelfPosting, redactFields } from "../../supabase/functions/delete-account/self-post-anonymise";

vi.setConfig({ hookTimeout: 120_000, testTimeout: 60_000 });

const DIR = resolve(__dirname, "../../supabase/migrations");
const file = (stamp: string) => readFileSync(resolve(DIR, readdirSync(DIR).find((f) => f.startsWith(`${stamp}_`))!), "utf8");
const parsers = { [types.TIMESTAMPTZ]: (v: string) => new Date(v).toISOString(), [types.NUMERIC]: (v: string) => Number(v), [types.INT8]: (v: string) => Number(v) };

type R = Record<string, unknown>;

/**
 * The slice of supabase-js the module uses, over PGlite. Filters are kept as
 * closures and rendered at execution, so an UPDATE's SET parameters come first.
 */
function sb(pg: PGlite) {
  const id = (s: string) => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(s); return `"${s}"`; };
  return {
    from(table: string) {
      let kind: "select" | "update" | "insert" = "select";
      let cols = "*", patch: R = {}, row: R = {}, limit = 0;
      const filters: Array<(p: (v: unknown) => string) => string> = [];
      const q = {
        select(c = "*") { if (kind === "select") cols = c; return q; },
        update(x: R) { kind = "update"; patch = x; return q; },
        insert(x: R) { kind = "insert"; row = x; return q; },
        eq(c: string, v: unknown) { filters.push((p) => `${id(c)}::text = ${p(String(v))}`); return q; },
        in(c: string, v: unknown[]) { filters.push((p) => `${id(c)}::text = ANY(${p(v.map(String))}::text[])`); return q; },
        is(c: string, _v: null) { filters.push(() => `${id(c)} IS NULL`); return q; },
        limit(n: number) { limit = n; return q; },
        async exec() {
          const params: unknown[] = [];
          const p = (v: unknown) => { params.push(v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v); return `$${params.length}`; };
          let sql: string;
          if (kind === "update") {
            const sets = Object.entries(patch).map(([k, v]) => `${id(k)} = ${p(v)}${k === "fields" ? "::jsonb" : ""}`).join(", ");
            const w = filters.length ? ` WHERE ${filters.map((f) => f(p)).join(" AND ")}` : "";
            sql = `UPDATE public.${id(table)} SET ${sets}${w} RETURNING *`;
          } else if (kind === "insert") {
            const ks = Object.keys(row);
            sql = `INSERT INTO public.${id(table)} (${ks.map(id).join(", ")}) VALUES (${ks.map((k) => p(row[k])).join(", ")}) RETURNING *`;
          } else {
            const w = filters.length ? ` WHERE ${filters.map((f) => f(p)).join(" AND ")}` : "";
            sql = `SELECT ${cols === "*" ? "*" : cols.split(",").map((c) => id(c.trim())).join(", ")} FROM public.${id(table)}${w}${limit ? ` LIMIT ${limit}` : ""}`;
          }
          try {
            return { data: (await pg.query(sql, params)).rows, error: null };
          } catch (e) {
            const err = e as { code?: string; message?: string };
            return { data: null, error: { code: err.code, message: err.message } };
          }
        },
        then(ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) { return q.exec().then(ok, bad); },
      };
      return q;
    },
  };
}

const USER = "00000000-0000-4000-8000-0000000000d1";
const OTHER = "00000000-0000-4000-8000-0000000000d2";
const POST = "00000000-0000-4000-8000-0000000000e1";
const DRAFT = "00000000-0000-4000-8000-0000000000e2";
const THEIRS = "00000000-0000-4000-8000-0000000000e3";

const SEED = `
  INSERT INTO public.self_post_employers (domain, token, display_name, is_agency) VALUES ('acme.com', 'rb~acme-com', 'Acme', false);
  INSERT INTO public.self_post_posters (user_id, terms_version, terms_accepted_at, locale) VALUES ('${USER}', '2026-12-31', now(), 'en'), ('${OTHER}', '2026-12-31', now(), NULL);
  INSERT INTO public.self_post_domains (user_id, domain, work_email, status, verified_at, verified_by) VALUES
    ('${USER}', 'acme.com', 'jo@acme.com', 'verified', now(), 'code'), ('${OTHER}', 'acme.com', 'kim@acme.com', 'verified', now(), 'code');
  INSERT INTO public.self_posts (id, key, kind, poster_kind, domain, author_user_id, terms_version) VALUES
    ('${POST}', '0123456789', 'role', 'company', 'acme.com', '${USER}', '2026-12-31'),
    ('${DRAFT}', '0123456788', 'role', 'company', 'acme.com', '${USER}', '2026-12-31'),
    ('${THEIRS}', '0123456787', 'role', 'company', 'acme.com', '${OTHER}', '2026-12-31');
  UPDATE public.self_posts SET draft = '{"title":"Draft","apply":{"email":"jo@acme.com"}}' WHERE id = '${DRAFT}';
  INSERT INTO public.self_post_revisions (post_id, kind, rev, fields, outcome, pay_min, pay_max, pay_currency, pay_period, submitted_by, submitted_as) VALUES
    ('${POST}', 'role', 1, '{"title":"Engineer","description":"Build things.","apply":{"email":"jo@acme.com"},"reviewRequest":{"rules":["M1"],"note":"call me on 555"}}', 'clean', 1, 2, 'USD', 'year', '${USER}', 'poster'),
    ('${THEIRS}', 'role', 1, '{"title":"Other","description":"Theirs.","apply":{"email":"kim@acme.com"}}', 'clean', 1, 2, 'USD', 'year', '${OTHER}', 'poster'),
    ('${THEIRS}', 'role', 2, '{"title":"Other","description":"Edited by jo.","apply":{"email":"jo@acme.com"}}', 'clean', 1, 2, 'USD', 'year', '${USER}', 'colleague');
  UPDATE public.self_posts SET status = 'live', live_rev = 1, posted_at = now(), first_posted_at = now(), first_seen = now(), expires_at = now() + interval '30 days' WHERE id IN ('${POST}', '${THEIRS}');
  INSERT INTO public.self_post_reports (post_id, reason, reporter_user_id, reporter_network, reporter_email) VALUES ('${THEIRS}', 'scam', '${USER}', 'net', 'jo@acme.com');
`;

let pg: PGlite;

beforeAll(async () => {
  pg = new PGlite({ parsers });
  await pg.exec(SUPABASE_DEFAULTS);
  await pg.exec(`CREATE TABLE public.job_board_closures (event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, posting_id text NOT NULL, source text NOT NULL, company_token text NOT NULL, company text NOT NULL DEFAULT '', title text NOT NULL DEFAULT '', closed_at timestamptz NOT NULL DEFAULT now());`);
  await pg.exec(file("20261208100000"));
  await pg.exec(file("20261231080000"));
  await pg.exec(file("20261231081000"));
  await pg.exec(SEED);
  await pg.exec("SET ROLE service_role");
});

const one = async (sql: string, p: unknown[] = []) => (await pg.query<R>(sql, p)).rows[0];
const count = async (t: string) => Number((await one(`SELECT count(*)::int AS n FROM public.${t}`))!.n);

describe("a deleted account's self-posting", () => {
  it("is closed and anonymised, and nothing is deleted", async () => {
    const before = { posts: await count("self_posts"), revs: await count("self_post_revisions"), claims: await count("self_post_domains"), reports: await count("self_post_reports") };
    const fetches: string[] = [];
    const r = await anonymiseSelfPosting(sb(pg), USER, { env: () => undefined, fetch: (async (u: string) => { fetches.push(u); return new Response(""); }) as typeof fetch });
    expect(r).toEqual({ ok: true, postsClosed: 1 });
    expect({ posts: await count("self_posts"), revs: await count("self_post_revisions"), claims: await count("self_post_domains"), reports: await count("self_post_reports") }).toEqual(before);

    expect(await one("SELECT status, close_reason, closed_at IS NOT NULL AS closed FROM public.self_posts WHERE id = $1", [POST])).toEqual({ status: "closed", close_reason: "no_longer", closed: true });
    expect(await one("SELECT status, draft FROM public.self_posts WHERE id = $1", [DRAFT])).toEqual({ status: "draft", draft: {} });
    expect((await one("SELECT status FROM public.self_posts WHERE id = $1", [THEIRS]))!.status, "a colleague's post was closed").toBe("live");

    expect(await one("SELECT anonymised_at IS NOT NULL AS a, locale FROM public.self_post_posters WHERE user_id = $1", [USER])).toEqual({ a: true, locale: null });
    expect(await one("SELECT work_email, status, anonymised_at IS NOT NULL AS a FROM public.self_post_domains WHERE user_id = $1", [USER])).toEqual({ work_email: null, status: "revoked", a: true });
    expect((await one("SELECT work_email FROM public.self_post_domains WHERE user_id = $1", [OTHER]))!.work_email).toBe("kim@acme.com");
    expect((await one("SELECT reporter_email FROM public.self_post_reports WHERE reporter_user_id = $1", [USER]))!.reporter_email).toBeNull();

    const mine = await one("SELECT fields, anonymised_at IS NOT NULL AS a FROM public.self_post_revisions WHERE post_id = $1 AND rev = 1", [POST]);
    expect(mine).toEqual({ fields: { title: "Engineer", description: "Build things.", apply: {} }, a: true });
    const edited = await one("SELECT fields, anonymised_at IS NOT NULL AS a FROM public.self_post_revisions WHERE post_id = $1 AND rev = 2", [THEIRS]);
    expect(edited, "the revision jo submitted on a colleague's post").toMatchObject({ a: true, fields: { apply: {} } });
    expect((await one("SELECT fields FROM public.self_post_revisions WHERE post_id = $1 AND rev = 1", [THEIRS]))!.fields).toMatchObject({ apply: { email: "kim@acme.com" } });

    expect((await one("SELECT count(*)::int AS n FROM public.self_post_events WHERE user_id = $1 AND action = 'account_anonymised'", [USER]))!.n).toBe(1);
    expect(fetches, "no board call without the service environment").toEqual([]);
  });

  it("a second run changes nothing and still succeeds", async () => {
    const r = await anonymiseSelfPosting(sb(pg), USER, { env: () => undefined });
    expect(r).toEqual({ ok: true, postsClosed: 0 });
  });

  it("a database without the self-post tables is nothing to anonymise", async () => {
    const bare = new PGlite();
    await bare.exec(SUPABASE_DEFAULTS);
    expect(await anonymiseSelfPosting(sb(bare), USER, { env: () => undefined })).toEqual({ ok: true, postsClosed: 0 });
  });

  it("any other failure stops the delete", async () => {
    const broken = { from: () => { throw new Error("connection reset"); } };
    expect((await anonymiseSelfPosting(broken, USER, { env: () => undefined })).ok).toBe(false);
  });

  it("redacts only what names a person", () => {
    expect(redactFields({ title: "T", apply: { url: "https://x.com", email: "a@b.com" }, reviewRequest: { note: "n" } })).toEqual({ title: "T", apply: { url: "https://x.com" } });
    expect(redactFields(null)).toEqual({});
  });
});
