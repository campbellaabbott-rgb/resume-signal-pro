// @vitest-environment node
/**
 * THE self-post FUNCTION DOES WHAT THE PAGES ASK AND NOTHING THEY SHOULD NOT
 * (self-post round R2; design ~/.config/resumebooster/self-post-1231/design.md).
 *
 * The function's own handler (core/handler.ts) runs against PGlite holding R1's
 * migrations on Supabase's default grants, AS service_role, so R1's triggers
 * and CHECKs judge every write the code makes, as they will live. Network,
 * DNS, MX, clock and the auth server are fakes the test controls. Covered:
 *   - the door: status always answers; 401 before the switch; closed → 403
 *     self_post_closed before any row is read; a connector token is refused;
 *   - proving a work address: free/vendor/subdomain/no-MX refused, the code
 *     is mailed on the drained queue, wrong codes count, five end it, it is
 *     single-use, a resend waits 60 s, the hourly per-address limit holds;
 *   - a role from draft to submit: pay written to the four columns, a refusal
 *     keeps the draft, EU work refused (G1), an apply page on a private address
 *     never fetched (SSRF), a stranger cannot read or close the post;
 *   - an individual: projects only, code to the account's own address, a live
 *     project re-listed in rb_projects exactly as R1 wants it;
 *   - the owner's test path is rb~test only and never live;
 *   - the copies the function carries match their originals.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite, types } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";
import { makeHandler } from "../../supabase/functions/self-post/core/handler";
import type { Db, Filter, Row, SelectOpts } from "../../supabase/functions/self-post/core/db";
import { DbError } from "../../supabase/functions/self-post/core/db";
import type { Deps } from "../../supabase/functions/self-post/core/ctx";
import { fetchChain } from "../../supabase/functions/self-post/core/fetch-chain";
import { relistProject } from "../../supabase/functions/self-post/core/posts";
import { googleWorkspaceProof, judgeWorkAddress, underPrivateSuffix } from "../../supabase/functions/self-post/core/verify";
import * as CONFIG from "../../supabase/functions/self-post/core/config";
import * as FORM from "@/lib/self-post/form";
import { TERMS_VERSION } from "@/config/terms";

vi.setConfig({ hookTimeout: 120_000, testTimeout: 60_000 });

const ROOT = resolve(__dirname, "../..");
const DIR = resolve(ROOT, "supabase/migrations");
const file = (stamp: string) => readFileSync(resolve(DIR, readdirSync(DIR).find((f) => f.startsWith(`${stamp}_`))!), "utf8");

/** The live tables and functions self-post touches outside R1, as small stand-ins. */
const STAND_INS = `
  CREATE TABLE public.job_board_closures (
    event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, posting_id text NOT NULL, source text NOT NULL,
    company_token text NOT NULL, company text NOT NULL DEFAULT '', title text NOT NULL DEFAULT '', closed_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.job_board_meta (k text PRIMARY KEY, v jsonb, updated_at timestamptz DEFAULT now());
  CREATE TABLE public.job_board_postings (
    id text PRIMARY KEY, source text NOT NULL, company_token text NOT NULL, company text NOT NULL, title text NOT NULL,
    apply_url text, country text, agency boolean NOT NULL DEFAULT false);
  CREATE TABLE public.email_send_log (id bigint GENERATED ALWAYS AS IDENTITY, message_id text, template_name text,
    recipient_email text, status text, error_message text, created_at timestamptz DEFAULT now());
  CREATE TABLE public.test_queue (id bigint GENERATED ALWAYS AS IDENTITY, queue_name text, payload jsonb);
  CREATE TABLE public.test_doors (door text, bucket text, n integer, PRIMARY KEY (door, bucket));
  CREATE FUNCTION public.mail_door_take(p_door text, p_bucket text, p_max integer, p_window_minutes integer) RETURNS boolean
    LANGUAGE plpgsql AS $$ DECLARE v integer; BEGIN
      INSERT INTO public.test_doors VALUES (p_door, p_bucket, 1) ON CONFLICT (door, bucket) DO UPDATE SET n = test_doors.n + 1 RETURNING n INTO v;
      RETURN v <= p_max; END $$;
  CREATE FUNCTION public.mail_door_give(p_door text, p_bucket text, p_window_minutes integer) RETURNS void
    LANGUAGE sql AS $$ UPDATE public.test_doors SET n = greatest(n - 1, 0) WHERE door = p_door AND bucket = p_bucket $$;
  CREATE FUNCTION public.enqueue_email(queue_name text, payload jsonb) RETURNS bigint
    LANGUAGE sql AS $$ INSERT INTO public.test_queue (queue_name, payload) VALUES (queue_name, payload) RETURNING id $$;
  GRANT ALL ON public.job_board_meta, public.job_board_postings, public.email_send_log, public.test_queue, public.test_doors TO service_role;
  CREATE INDEX ON public.job_board_postings USING gin (to_tsvector('simple', company));
`;

const pg = new PGlite({
  parsers: {
    [types.TIMESTAMPTZ]: (v: string) => new Date(v).toISOString(),
    [types.TIMESTAMP]: (v: string) => new Date(v).toISOString(),
    [types.DATE]: (v: string) => v,
    [types.NUMERIC]: (v: string) => Number(v),
    [types.INT8]: (v: string) => Number(v),
  },
});

const colTypes = new Map<string, Map<string, string>>();
async function typesOf(table: string): Promise<Map<string, string>> {
  if (!colTypes.has(table)) {
    const r = await pg.query<{ column_name: string; udt_name: string }>(
      "SELECT column_name, udt_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1", [table]);
    colTypes.set(table, new Map(r.rows.map((x) => [x.column_name, x.udt_name])));
  }
  return colTypes.get(table)!;
}
const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`bad identifier ${s}`);
  return `"${s}"`;
};
function val(t: string | undefined, v: unknown, params: unknown[]): string {
  if (v !== null && v !== undefined && (t === "jsonb" || t === "json")) { params.push(JSON.stringify(v)); return `$${params.length}::jsonb`; }
  params.push(v === undefined ? null : v);
  return `$${params.length}`;
}
function where(filters: Filter[], ty: Map<string, string>, params: unknown[]): string {
  if (!filters.length) return "";
  return " WHERE " + filters.map(([c, op, v]) => {
    const col = ident(c);
    switch (op) {
      case "eq": return `${col} = ${val(ty.get(c), v, params)}`;
      case "neq": return `${col} <> ${val(ty.get(c), v, params)}`;
      case "gt": return `${col} > ${val(ty.get(c), v, params)}`;
      case "gte": return `${col} >= ${val(ty.get(c), v, params)}`;
      case "lt": return `${col} < ${val(ty.get(c), v, params)}`;
      case "lte": return `${col} <= ${val(ty.get(c), v, params)}`;
      case "is": return v === null ? `${col} IS NULL` : `${col} IS ${v ? "TRUE" : "FALSE"}`;
      case "ilike": params.push(v); return `${col} ILIKE $${params.length}`;
      case "in": params.push((v as unknown[]).map(String)); return `${col}::text = ANY($${params.length}::text[])`;
      case "fts": params.push(String(v)); return `to_tsvector('simple', ${col}) @@ plainto_tsquery('simple', $${params.length})`;
    }
  }).join(" AND ");
}
async function run<T>(sql: string, params: unknown[]): Promise<T[]> {
  try {
    return (await pg.query<T>(sql, params)).rows;
  } catch (e) {
    const err = e as { code?: string; message?: string };
    throw new DbError(String(err.code ?? "db"), String(err.message ?? e));
  }
}
const cols = (s: string) => (s.trim() === "*" ? "*" : s.split(",").map((c) => ident(c.trim())).join(", "));

/** PGlite as the function's Db, every statement as service_role. */
const db: Db & { log: string[] } = {
  log: [],
  async select<T = Row>(table: string, c: string, filters: Filter[], opts?: SelectOpts) {
    const ty = await typesOf(table), params: unknown[] = [];
    let sql = `SELECT ${cols(c)} FROM public.${ident(table)}${where(filters, ty, params)}`;
    if (opts?.order) sql += ` ORDER BY ${ident(opts.order.col)} ${opts.order.asc === false ? "DESC" : "ASC"}`;
    if (opts?.limit) sql += ` LIMIT ${Number(opts.limit)}`;
    db.log.push(`select ${table}`);
    return await run<T>(sql, params);
  },
  async insert<T = Row>(table: string, row: Row, opts?: { ignoreConflictOn?: string }) {
    const ty = await typesOf(table), params: unknown[] = [];
    const keys = Object.keys(row);
    const sql = `INSERT INTO public.${ident(table)} (${keys.map(ident).join(", ")}) VALUES (${keys.map((k) => val(ty.get(k), row[k], params)).join(", ")})` +
      (opts?.ignoreConflictOn ? ` ON CONFLICT (${ident(opts.ignoreConflictOn)}) DO NOTHING` : "") + " RETURNING *";
    db.log.push(`insert ${table}`);
    return ((await run<T>(sql, params))[0] ?? null) as T | null;
  },
  async update<T = Row>(table: string, patch: Row, filters: Filter[]) {
    const ty = await typesOf(table), params: unknown[] = [];
    const sets = Object.keys(patch).map((k) => `${ident(k)} = ${val(ty.get(k), patch[k], params)}`).join(", ");
    db.log.push(`update ${table}`);
    return await run<T>(`UPDATE public.${ident(table)} SET ${sets}${where(filters, ty, params)} RETURNING *`, params);
  },
  async upsert<T = Row>(table: string, row: Row, onConflict: string) {
    const ty = await typesOf(table), params: unknown[] = [];
    const keys = Object.keys(row);
    const sql = `INSERT INTO public.${ident(table)} (${keys.map(ident).join(", ")}) VALUES (${keys.map((k) => val(ty.get(k), row[k], params)).join(", ")})` +
      ` ON CONFLICT (${ident(onConflict)}) DO UPDATE SET ${keys.filter((k) => k !== onConflict).map((k) => `${ident(k)} = EXCLUDED.${ident(k)}`).join(", ")} RETURNING *`;
    db.log.push(`upsert ${table}`);
    return ((await run<T>(sql, params))[0] ?? null) as T | null;
  },
  async delete(table: string, filters: Filter[]) {
    const ty = await typesOf(table), params: unknown[] = [];
    return (await run(`DELETE FROM public.${ident(table)}${where(filters, ty, params)} RETURNING 1`, params)).length;
  },
  async rpc<T = unknown>(name: string, args: Record<string, unknown>) {
    const params: unknown[] = [];
    const a = Object.entries(args).map(([k, v]) => {
      params.push(v !== null && typeof v === "object" ? JSON.stringify(v) : v);
      return `${ident(k)} => $${params.length}${typeof v === "object" && v !== null ? "::jsonb" : ""}`;
    }).join(", ");
    db.log.push(`rpc ${name}`);
    return (await run<{ r: T }>(`SELECT public.${ident(name)}(${a}) AS r`, params))[0]?.r as T;
  },
};

// ── the fakes ────────────────────────────────────────────────────────────────

// The database dates rows with now() and refuses a posted_at in its future, so the fake clock starts at the real one and only moves forward.
let clock = Date.now() - 6 * 3_600_000;
const DNS: Record<string, string[]> = {};
const MX: Record<string, "some" | "none" | "unknown"> = {};
const PAGES: Record<string, { status?: number; body?: string; location?: string; type?: string }> = {};
const fetched: string[] = [];
const USERS: Record<string, { id: string; email: string; identities?: unknown[] }> = {};

const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwtFor = (id: string, extra: Record<string, unknown> = {}) =>
  `${b64u({ alg: "HS256" })}.${b64u({ sub: id, role: "authenticated", aud: "authenticated", amr: [{ method: "password", timestamp: 1 }], ...extra })}.sig`;

const deps: Deps = {
  db,
  now: () => new Date(clock),
  env: (k) => ({ SELF_POST_SECRET: "test-secret", ADMIN_API_KEY: "owner-key-for-tests", SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" } as Record<string, string>)[k],
  fetch: async (u) => {
    fetched.push(u);
    const p = PAGES[u];
    if (!p) return new Response("not found", { status: 404 });
    return new Response(p.body ?? "", { status: p.status ?? 200, headers: { "content-type": p.type ?? "text/html", ...(p.location ? { location: p.location } : {}) } });
  },
  resolve: async (host) => {
    const a = DNS[host];
    if (!a) throw new Error("NXDOMAIN");
    return a;
  },
  mx: async (d) => MX[d] ?? "some",
  auth: {
    getUser: async (jwt: string) => {
      const sub = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()).sub;
      const u = Object.values(USERS).find((x) => x.id === sub);
      return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: "no" } };
    },
  },
};
const handler = makeHandler(deps);

async function call(action: string, body: Record<string, unknown> = {}, opts: { as?: string; jwt?: string; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.7", ...(opts.headers ?? {}) };
  const jwt = opts.jwt ?? (opts.as ? jwtFor(USERS[opts.as].id) : undefined);
  if (jwt) headers.authorization = `Bearer ${jwt}`;
  const res = await handler(new Request("http://x/self-post", { method: "POST", headers, body: JSON.stringify({ action, ...body }) }));
  return { status: res.status, json: (await res.json()) as Row };
}

const q1 = async <T = Row>(sql: string, p: unknown[] = []) => (await pg.query<T>(sql, p)).rows[0];
const lastCode = async (to: string) => {
  const r = await q1<{ payload: Row }>("SELECT payload FROM public.test_queue WHERE payload->>'to' = $1 ORDER BY id DESC LIMIT 1", [to]);
  return /\b(\d{6})\b/.exec(String(r?.payload?.text ?? ""))?.[1] ?? null;
};
const setFlags = async (open: boolean, projects: boolean) => {
  await pg.query("INSERT INTO public.job_board_meta (k, v) VALUES ('self_post_open', $1::jsonb), ('self_post_projects_open', $2::jsonb) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v",
    [JSON.stringify(open), JSON.stringify(projects)]);
};

const ROLE_FIELDS = {
  title: "Senior Backend Engineer",
  description: "You will build and run the services that match candidates to open roles. We use TypeScript and Postgres on a small, friendly team. You will own features end to end, from design to on-call, and work closely with product. We offer a learning budget and flexible hours. ".repeat(2),
  workMode: "onsite", country: "US", city: "Austin", regionCode: "TX",
  employmentType: "full_time",
  pay: { min: 140000, max: 170000, currency: "USD", period: "year" },
  apply: { url: "https://jobs.acme-robotics.com/apply/123" },
  existingVacancy: true, aiScreening: false, expiryDays: 30,
};

beforeAll(async () => {
  await pg.exec(SUPABASE_DEFAULTS);
  await pg.exec(STAND_INS);
  await pg.exec(file("20261208100000"));
  await pg.exec(file("20261231080000"));
  await pg.exec(file("20261231081000"));
  await pg.exec("SET ROLE service_role");
  USERS.jo = { id: "00000000-0000-4000-8000-0000000000a1", email: "jo@gmail.com" };
  USERS.kim = { id: "00000000-0000-4000-8000-0000000000a2", email: "kim@example.org" };
  USERS.sam = { id: "00000000-0000-4000-8000-0000000000a3", email: "sam.t@fastmail.com" };
  DNS["jobs.acme-robotics.com"] = ["93.184.216.34"];
  DNS["acme-robotics.com"] = ["93.184.216.34"];
  DNS["rdap.org"] = ["93.184.216.35"];
  PAGES["https://jobs.acme-robotics.com/apply/123"] = { body: `<html><body><h1>Senior Backend Engineer</h1><p>${ROLE_FIELDS.description}</p><form><input name="name"><input name="email"><input type="file" name="resume"></form></body></html>` };
  PAGES["https://acme-robotics.com/"] = { body: "<html><title>Acme Robotics</title><body>Acme Robotics builds robots.</body></html>" };
  PAGES["https://rdap.org/domain/acme-robotics.com"] = { type: "application/json", body: JSON.stringify({ events: [{ eventAction: "registration", eventDate: "2009-04-01T00:00:00Z" }] }) };
});

beforeEach(() => { clock += 10 * 60_000; });

// ── the door ─────────────────────────────────────────────────────────────────

describe("the door", () => {
  it("status answers closed while the switch is off, without a session", async () => {
    const r = await call("status");
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ open: false, projectsOpen: false, termsVersion: TERMS_VERSION });
  });
  it("an unknown action is 400 and a missing session is 401 before the switch is read", async () => {
    expect((await call("delete-everything", {}, { as: "jo" })).status).toBe(400);
    const before = db.log.length;
    const r = await call("me");
    expect(r.status).toBe(401);
    expect(db.log.slice(before).filter((l) => l.includes("self_post")), "a signed-out call read self-post rows").toEqual([]);
  });
  it("closed, a signed-in poster gets 403 self_post_closed and no self-post row is read", async () => {
    const before = db.log.length;
    const r = await call("me", {}, { as: "jo" });
    expect(r).toEqual({ status: 403, json: { code: "self_post_closed" } });
    expect(db.log.slice(before).filter((l) => l.includes("self_post"))).toEqual([]);
  });
  it("a connector token is refused even when open", async () => {
    await setFlags(true, false);
    const r = await call("me", {}, { jwt: jwtFor(USERS.jo.id, { client_id: "some-app" }) });
    expect(r.status).toBe(401);
  });
  it("the owner's actions need the owner's key", async () => {
    expect((await call("admin-test-submit", { fields: ROLE_FIELDS })).status).toBe(401);
    expect((await call("admin-test-submit", { fields: ROLE_FIELDS }, { headers: { "x-admin-key": "guess" } })).status).toBe(401);
  });
});

// ── proving a work address ───────────────────────────────────────────────────

describe("a work address", () => {
  it("is judged before any mail: free, vendor, subdomain, private suffix, bad shape", () => {
    expect(judgeWorkAddress("jo@gmail.com")).toEqual({ ok: false, code: "free_mail" });
    expect(judgeWorkAddress("jo@mailinator.com")).toEqual({ ok: false, code: "disposable_mail" });
    expect(judgeWorkAddress("x@alumni.stanford.edu")).toEqual({ ok: false, code: "mail_host_not_registrable" });
    expect(judgeWorkAddress("x@resumebooster.work")).toEqual({ ok: false, code: "own_domain" });
    expect(judgeWorkAddress("x@acme.myshopify.com").ok).toBe(false);
    expect(judgeWorkAddress("not an email")).toEqual({ ok: false, code: "bad_email" });
    expect(judgeWorkAddress("Jo@Acme-Robotics.com")).toMatchObject({ ok: true, domain: "acme-robotics.com", email: "jo@acme-robotics.com" });
    expect(underPrivateSuffix("acme.co.uk")).toBe(false);
  });

  it("refuses before the terms are ticked, then a domain without MX", async () => {
    expect((await call("verify-request", { purpose: "domain", email: "jo@acme-robotics.com", displayName: "Acme Robotics", isAgency: false, locale: "en" }, { as: "jo" })).json.code).toBe("terms_required");
    expect((await call("accept-terms", { termsVersion: "2020-01-01" }, { as: "jo" })).json.code).toBe("terms_required");
    const t = await call("accept-terms", { termsVersion: TERMS_VERSION, locale: "en" }, { as: "jo" });
    expect(t.status).toBe(200);
    expect(t.json.poster).toMatchObject({ termsAccepted: true, termsVersion: TERMS_VERSION });
    MX["nomail-example.com"] = "none";
    expect((await call("verify-request", { purpose: "domain", email: "jo@nomail-example.com", displayName: "No Mail", isAgency: false, locale: "en" }, { as: "jo" })).json.code).toBe("no_mx");
    MX["flaky-example.com"] = "unknown";
    expect((await call("verify-request", { purpose: "domain", email: "jo@flaky-example.com", displayName: "Flaky", isAgency: false, locale: "en" }, { as: "jo" })).status).toBe(503);
  });

  it("mails a code on the drained queue, counts wrong tries, and the right code verifies once", async () => {
    const ask = () => call("verify-request", { purpose: "domain", email: "jo@acme-robotics.com", displayName: "Acme Robotics", isAgency: false, locale: "en" }, { as: "jo" });
    const r = await ask();
    expect(r.json).toMatchObject({ sent: true, domain: "acme-robotics.com", resendAfterSec: 60, codeExpiresInMin: 30 });
    const q = await q1<{ queue_name: string; payload: Row }>("SELECT queue_name, payload FROM public.test_queue ORDER BY id DESC LIMIT 1");
    expect(q.queue_name).toBe("auth_emails");
    expect(q.payload.to).toBe("jo@acme-robotics.com");
    const code = await lastCode("jo@acme-robotics.com");
    expect(code).toMatch(/^\d{6}$/);
    const stored = await q1<{ code_hash: string; status: string }>("SELECT code_hash, status FROM public.self_post_domains WHERE domain = 'acme-robotics.com'");
    expect(stored.code_hash).not.toContain(code!);
    expect(stored.status).toBe("pending");
    // a resend inside 60 s waits
    expect((await ask()).json.code).toBe("resend_too_soon");
    const wrong = code === "000000" ? "111111" : "000000";
    const w = await call("verify-confirm", { purpose: "domain", domain: "acme-robotics.com", code: wrong }, { as: "jo" });
    expect(w.json).toMatchObject({ code: "code_wrong", triesLeft: 4 });
    // another account cannot confirm jo's code
    await call("accept-terms", { termsVersion: TERMS_VERSION }, { as: "kim" });
    expect((await call("verify-confirm", { purpose: "domain", domain: "acme-robotics.com", code }, { as: "kim" })).json.code).toBe("code_expired");
    const ok = await call("verify-confirm", { purpose: "domain", domain: "acme-robotics.com", code }, { as: "jo" });
    expect(ok.status).toBe(200);
    expect(ok.json.domain).toMatchObject({ domain: "acme-robotics.com", status: "verified", displayName: "Acme Robotics", isAgency: false, workEmailMasked: expect.stringContaining("@acme-robotics.com") });
    const again = await call("verify-confirm", { purpose: "domain", domain: "acme-robotics.com", code }, { as: "jo" });
    expect(again.json.code, "a code worked twice").toBe("code_expired");
    const e = await q1<Row>("SELECT token, display_name, rdap_created FROM public.self_post_employers WHERE domain = 'acme-robotics.com'");
    expect(e).toMatchObject({ token: "rb~acme--robotics-com", display_name: "Acme Robotics", rdap_created: "2009-04-01" });
  });

  it("five wrong codes end the code", async () => {
    const ask = () => call("verify-request", { purpose: "domain", email: "kim@kim-widgets.com", displayName: "Kim Widgets", isAgency: false, locale: "en" }, { as: "kim" });
    expect((await ask()).status).toBe(200);
    const code = await lastCode("kim@kim-widgets.com");
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) expect((await call("verify-confirm", { purpose: "domain", domain: "kim-widgets.com", code: wrong }, { as: "kim" })).json.code).toBe("code_wrong");
    expect((await call("verify-confirm", { purpose: "domain", domain: "kim-widgets.com", code: wrong }, { as: "kim" })).json.code).toBe("code_tries");
    expect((await call("verify-confirm", { purpose: "domain", domain: "kim-widgets.com", code }, { as: "kim" })).json.code, "the right code after five wrong ones").toBe("code_tries");
  });

  it("parallel guesses cannot beat the five tries: each guess is counted before it is compared", async () => {
    expect((await call("verify-request", { purpose: "domain", email: "kim@kim-tools.com", displayName: "Kim Tools", isAgency: false, locale: "en" }, { as: "kim" })).status).toBe(200);
    const code = (await lastCode("kim@kim-tools.com"))!;
    const wrong = Array.from({ length: 12 }, (_, i) => String((Number(code) + 1 + i) % 1_000_000).padStart(6, "0"));
    const answers = await Promise.all(wrong.map((c) => call("verify-confirm", { purpose: "domain", domain: "kim-tools.com", code: c }, { as: "kim" })));
    expect(answers.filter((a) => a.json.code === "code_wrong").length).toBeLessThanOrEqual(5);
    expect((await call("verify-confirm", { purpose: "domain", domain: "kim-tools.com", code }, { as: "kim" })).json.code).toBe("code_tries");
  });

  it("the Workspace shortcut needs this session's own Google sign-in, read from the parsed amr", () => {
    const now = Math.floor(clock / 1000);
    const google = (lastSignIn: number) => ({ id: "u", email: null, identities: [{ provider: "google", last_sign_in_at: new Date(lastSignIn * 1000).toISOString(), identity_data: { email: "jo@acme.com", email_verified: true, custom_claims: { hd: "acme.com" } } }] });
    const oauth = jwtFor("u", { iat: now, amr: [{ method: "oauth", timestamp: now }] });
    const password = jwtFor("u", { iat: now, amr: [{ method: "password", timestamp: now }], user_metadata: { x: { method: "oauth" } } });
    expect(googleWorkspaceProof(google(now - 5), oauth, "jo@acme.com", "acme.com")).toBe(true);
    expect(googleWorkspaceProof(google(now - 5), password, "jo@acme.com", "acme.com"), "a planted metadata string").toBe(false);
    expect(googleWorkspaceProof(google(now - 400 * 86_400), oauth, "jo@acme.com", "acme.com"), "a Google identity from long ago").toBe(false);
    expect(googleWorkspaceProof(google(now - 5), oauth, "jo@acme.com", "other.com")).toBe(false);
  });

  it("three codes an hour to one address, then rate_limited", async () => {
    const ask = () => call("verify-request", { purpose: "domain", email: "kim@kim-widgets.com", displayName: "Kim Widgets", isAgency: false, locale: "en" }, { as: "kim" });
    // one was sent in the test above; two more pass, the fourth is refused (the limiter has no clock in the stand-in)
    clock += 2 * 60_000; expect((await ask()).status).toBe(200);
    clock += 2 * 60_000; expect((await ask()).status).toBe(200);
    clock += 2 * 60_000; expect((await ask()).json.code).toBe("rate_limited");
  });
});

// ── a role ───────────────────────────────────────────────────────────────────

let postId = "";

describe("a role, from draft to the board", () => {
  it("a draft at a domain the account has not proved is refused; an individual cannot post a role", async () => {
    expect((await call("draft-save", { kind: "role", domain: "kim-widgets.com", fields: {} }, { as: "jo" })).status).toBe(404);
    expect((await call("draft-save", { kind: "role", fields: {} }, { as: "jo" })).json.code).toBe("individual_role");
  });

  it("saves a draft, refuses a submit with no pay and keeps the draft", async () => {
    const d = await call("draft-save", { kind: "role", domain: "acme-robotics.com", fields: { ...ROLE_FIELDS, pay: undefined }, locale: "en" }, { as: "jo" });
    expect(d.status).toBe(200);
    postId = d.json.postId;
    const s = await call("submit", { postId, fields: { ...ROLE_FIELDS, pay: undefined }, locale: "en" }, { as: "jo" });
    expect(s.status).toBe(200);
    expect(s.json.outcome).toBe("refused");
    expect(s.json.refusals.map((x: Row) => x.rule)).toContain("P1");
    const p = await q1<Row>("SELECT status, live_rev FROM public.self_posts WHERE id = $1", [postId]);
    expect(p).toEqual({ status: "draft", live_rev: null });
    const rev = await q1<Row>("SELECT outcome, pay_min FROM public.self_post_revisions WHERE post_id = $1", [postId]);
    expect(rev).toEqual({ outcome: "refused", pay_min: null });
  });

  it("refuses EU work (G1)", async () => {
    const s = await call("submit", { postId, fields: { ...ROLE_FIELDS, country: "DE", city: "Berlin", regionCode: undefined, pay: { min: 70000, max: 90000, currency: "EUR", period: "year" } } }, { as: "jo" });
    expect(s.json.outcome).toBe("refused");
    expect(s.json.refusals.map((x: Row) => x.rule)).toContain("G1");
  });

  it("never fetches an apply page on a private address", async () => {
    DNS["internal.acme-robotics.com"] = ["10.0.0.5"];
    const before = fetched.length;
    const s = await call("submit", { postId, fields: { ...ROLE_FIELDS, apply: { url: "https://internal.acme-robotics.com/apply" } } }, { as: "jo" });
    expect(fetched.slice(before).filter((u) => u.includes("internal.")), "fetched a private address").toEqual([]);
    expect(["refused", "waiting_review"]).toContain(s.json.outcome);
    expect(s.json.outcome, "an unread apply page went live").not.toBe("live");
  });

  it("a stranger can neither read nor close it", async () => {
    expect((await call("get-post", { postId }, { as: "kim" })).status).toBe(404);
    expect((await call("close", { postId, reason: "filled" }, { as: "kim" })).status).toBe(404);
    expect((await call("my-posts", {}, { as: "kim" })).json.posts.map((p: Row) => p.id)).not.toContain(postId);
  });

  it("a full submit writes pay into the four columns and the post moves by the checks' verdict", async () => {
    const s = await call("submit", { postId, fields: ROLE_FIELDS, locale: "en" }, { as: "jo" });
    expect(s.status).toBe(200);
    const p = await q1<Row>("SELECT status, live_rev, pending_rev, expires_at, posted_at FROM public.self_posts WHERE id = $1", [postId]);
    const rev = await q1<Row>("SELECT rev, outcome, pay_min, pay_max, pay_currency, pay_period, fields FROM public.self_post_revisions WHERE post_id = $1 ORDER BY rev DESC LIMIT 1", [postId]);
    expect(rev).toMatchObject({ pay_min: 140000, pay_max: 170000, pay_currency: "USD", pay_period: "year" });
    expect(rev.fields.title).toBe(ROLE_FIELDS.title);
    if (s.json.outcome === "live") {
      expect(p).toMatchObject({ status: "live", live_rev: rev.rev, pending_rev: null });
      expect(s.json.post.publicPath).toMatch(/^\/jobs\/posting\/rb\/rb~acme--robotics-com\/[0-9a-z]{10}$/);
    } else {
      expect(s.json.outcome).toBe("waiting_review");
      expect(rev.outcome).toBe("flagged");
      expect(p).toMatchObject({ status: "waiting_review", pending_rev: rev.rev, live_rev: null });
      expect(s.json.post.publicPath).toBeNull();
    }
    const mine = await call("my-posts", {}, { as: "jo" });
    expect(mine.json.posts[0]).toMatchObject({ id: postId, title: ROLE_FIELDS.title, kind: "role", posterKind: "company", byMe: true });
    const g = await call("get-post", { postId }, { as: "jo" });
    expect(g.json.fields.pay).toMatchObject({ min: 140000, currency: "USD" });
    expect(g.json.fields._meta, "internal metadata leaked to the form").toBeUndefined();
  });

  it("renew outside the window says not_in_window; withdraw then close follow the state machine", async () => {
    const st = (await q1<Row>("SELECT status FROM public.self_posts WHERE id = $1", [postId])).status;
    if (st === "live") expect((await call("renew", { postId }, { as: "jo" })).json.code).toBe("not_in_window");
    if (st === "waiting_review") {
      const w = await call("withdraw", { postId }, { as: "jo" });
      expect(w.json.post.status).toBe("draft");
    }
    expect((await call("close", { postId, reason: "nope" }, { as: "jo" })).status).toBe(400);
  });

  it("a lapsed proof stops a submit", async () => {
    await pg.exec("RESET ROLE");
    await pg.query("UPDATE public.self_post_domains SET verified_at = now() - interval '400 days' WHERE domain = 'acme-robotics.com'");
    await pg.exec("SET ROLE service_role");
    const s = await call("submit", { postId, fields: ROLE_FIELDS }, { as: "jo" });
    expect(s.json.code).toBe("proof_lapsed");
    await pg.exec("RESET ROLE");
    await pg.query("UPDATE public.self_post_domains SET verified_at = $1 WHERE domain = 'acme-robotics.com'", [new Date(clock).toISOString()]);
    await pg.exec("SET ROLE service_role");
  });
});

describe("a carried employer's role goes live at once", () => {
  it("live, edited clean in place, then closed", async () => {
    await pg.exec("RESET ROLE");
    await pg.query("UPDATE public.self_post_employers SET carried_tokens = ARRAY['acme-robotics'] WHERE domain = 'acme-robotics.com'");
    await pg.query("INSERT INTO public.job_board_postings (id, source, company_token, company, title, apply_url, country) VALUES ('greenhouse:acme-robotics:1', 'greenhouse', 'acme-robotics', 'Acme Robotics', 'Robot Technician', 'https://jobs.acme-robotics.com/apply/9', 'US')");
    await pg.exec("SET ROLE service_role");
    const errs = vi.spyOn(console, "error");
    const fields = { ...ROLE_FIELDS, title: "Staff Platform Engineer" };
    const d = await call("draft-save", { kind: "role", domain: "acme-robotics.com", fields }, { as: "jo" });
    const s = await call("submit", { postId: d.json.postId, fields, locale: "en" }, { as: "jo" });
    const flags = (await q1<Row>("SELECT checks FROM public.self_post_revisions WHERE post_id = $1 ORDER BY rev DESC LIMIT 1", [d.json.postId])).checks.filter((c: Row) => c.outcome !== "pass").map((c: Row) => c.rule);
    expect(s.json.outcome, `flags: ${flags.join(",")} ${JSON.stringify(s.json)} ${JSON.stringify(errs.mock.calls)}`).toBe("live");
    expect(s.json.post.publicPath).toMatch(/^\/jobs\/posting\/rb\/rb~acme--robotics-com\/[0-9a-z]{10}$/);
    const live = await q1<Row>("SELECT status, live_rev, first_seen, posted_at, expires_at FROM public.self_posts WHERE id = $1", [d.json.postId]);
    expect(live.status).toBe("live");
    expect(Date.parse(live.expires_at) - Date.parse(live.posted_at)).toBe(30 * 86_400_000);
    const mails = await q1<{ n: number }>("SELECT count(*)::int AS n FROM public.test_queue WHERE payload->>'label' = 'self-post-live'");
    expect(mails.n).toBe(1);
    const e = await call("submit", { postId: d.json.postId, fields: { ...fields, benefitsLine: "Health, dental and 401(k) match" } }, { as: "jo" });
    expect(e.json.outcome).toBe("live");
    const after = await q1<Row>("SELECT live_rev, posted_at FROM public.self_posts WHERE id = $1", [d.json.postId]);
    expect(after.live_rev).toBe(live.live_rev + 1);
    expect(after.posted_at, "an edit re-dated the post").toBe(live.posted_at);
    const c = await call("close", { postId: d.json.postId, reason: "filled" }, { as: "jo" });
    expect(c.json.post).toMatchObject({ status: "closed", closeReason: "filled", publicPath: null });
    expect((await call("close", { postId: d.json.postId, reason: "filled" }, { as: "jo" })).status, "closed twice").toBe(409);
  });
});

describe("a move races nothing", () => {
  it("a submit that lands after the owner suspended the post writes nothing and answers 409", async () => {
    const fields = { ...ROLE_FIELDS, title: "Field Robotics Engineer" };
    const d = await call("draft-save", { kind: "role", domain: "acme-robotics.com", fields }, { as: "jo" });
    expect((await call("submit", { postId: d.json.postId, fields }, { as: "jo" })).json.outcome).toBe("live");
    // The owner suspends it while the next edit is being checked.
    const racing: Deps = { ...deps, db: { ...db, update: async (t, patch, f) => {
      if (t === "self_posts" && "status" in patch) {
        await pg.exec("RESET ROLE");
        await pg.query("UPDATE public.self_posts SET status = 'suspended' WHERE id = $1", [d.json.postId]);
        await pg.exec("SET ROLE service_role");
      }
      return db.update(t, patch, f);
    } } };
    const res = await makeHandler(racing)(new Request("http://x/self-post", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${jwtFor(USERS.jo.id)}` }, body: JSON.stringify({ action: "submit", postId: d.json.postId, fields: { ...fields, benefitsLine: "Dental" } }) }));
    expect(res.status).toBe(409);
    expect((await q1<Row>("SELECT status FROM public.self_posts WHERE id = $1", [d.json.postId])).status).toBe("suspended");
  });

  it("a colleague can see a post but neither its author's draft nor a withdraw", async () => {
    // kim proves acme-robotics.com too
    expect((await call("verify-request", { purpose: "domain", email: "kim@acme-robotics.com", displayName: "Acme Robotics", isAgency: false, locale: "en" }, { as: "kim" })).status).toBe(200);
    const code = await lastCode("kim@acme-robotics.com");
    expect((await call("verify-confirm", { purpose: "domain", domain: "acme-robotics.com", code }, { as: "kim" })).status).toBe(200);
    const theirs = (await call("my-posts", {}, { as: "kim" })).json.posts.filter((p: Row) => !p.byMe && p.domain === "acme-robotics.com");
    expect(theirs.length).toBeGreaterThan(0);
    const one = theirs[0];
    expect((await call("get-post", { postId: one.id }, { as: "kim" })).status).toBe(200);
    expect((await call("draft-save", { postId: one.id, fields: {} }, { as: "kim" })).status).toBe(403);
    expect((await call("withdraw", { postId: one.id }, { as: "kim" })).status).toBe(403);
  });
});

// ── an individual ────────────────────────────────────────────────────────────

let projectId = "";

describe("an individual's project", () => {
  const PROJECT = {
    title: "Build a RAG search over our support docs",
    description: "We have about 400 support articles and want a retrieval-augmented chat that answers customer questions with citations. You will set up the index, the retrieval and an evaluation set, and hand over a small deployable service with a README. ".repeat(2),
    workMode: "remote", applicantCountries: ["US", "CA", "GB"],
    budget: { type: "fixed", min: 1500, max: 2500, currency: "USD" },
    duration: "1_4w", hoursPerWeek: 10,
    apply: { url: "https://forms.example-proj.com/rag" },
    expiryDays: 30,
    project: { workType: "rag_search", skills: ["python", "rag"], freeTags: ["pgvector"] },
  };

  it("is closed while the projects switch is off", async () => {
    await call("accept-terms", { termsVersion: TERMS_VERSION }, { as: "sam" });
    expect((await call("verify-request", { purpose: "individual", displayName: "Sam T.", locale: "en" }, { as: "sam" })).json.code).toBe("projects_closed");
  });

  it("proves the account's own address and posts a project", async () => {
    await setFlags(true, true);
    const r = await call("verify-request", { purpose: "individual", displayName: "Sam T.", profileUrl: "https://github.com/samt", locale: "en" }, { as: "sam" });
    expect(r.json).toMatchObject({ sent: true, emailMasked: expect.stringContaining("@fastmail.com") });
    const code = await lastCode("sam.t@fastmail.com");
    const ok = await call("verify-confirm", { purpose: "individual", code }, { as: "sam" });
    expect(ok.status).toBe(200);
    expect(ok.json.individual).toMatchObject({ displayName: "Sam T.", profileUrl: "https://github.com/samt", liveProjects: 0 });
    const poster = await q1<Row>("SELECT individual_token FROM public.self_post_posters WHERE user_id = $1", [USERS.sam.id]);
    expect(poster.individual_token).toMatch(/^rb~u-[0-9a-z]{8}$/);

    DNS["forms.example-proj.com"] = ["93.184.216.36"];
    PAGES["https://forms.example-proj.com/rag"] = { body: `<html><body><h1>${PROJECT.title}</h1><p>${PROJECT.description}</p><form><input name="email"><textarea name="pitch"></textarea></form></body></html>` };
    const d = await call("draft-save", { kind: "project", fields: PROJECT }, { as: "sam" });
    expect(d.status).toBe(200);
    const s = await call("submit", { postId: d.json.postId, fields: PROJECT }, { as: "sam" });
    expect(s.status).toBe(200);
    expect(["live", "waiting_review"]).toContain(s.json.outcome);
    const listed = await q1<Row>("SELECT * FROM public.rb_projects WHERE id = $1", [d.json.postId]);
    if (s.json.outcome === "live") {
      expect(listed).toMatchObject({ token: poster.individual_token, display_name: "Sam T.", profile_url: "https://github.com/samt", work_kind: "ai", work_type: "rag_search", duration: "1_to_4_weeks", budget_min: 1500, budget_max: 2500, budget_period: "fixed", respond_by: "url" });
      expect(listed.skills).toEqual(["python", "rag", "pgvector"]);
      expect(s.json.post.publicPath).toMatch(/^\/projects\/rb~u-[0-9a-z]{8}\/[0-9a-z]{10}$/);
    } else {
      expect(listed, "a waiting project was listed").toBeUndefined();
    }
    projectId = d.json.postId;
  });

  it("once approved (R7's one transaction, simulated here), the listing R2 writes is one R1's trigger accepts", async () => {
    await pg.exec("RESET ROLE");
    await pg.query(`DO $$ DECLARE r integer; BEGIN
      SELECT pending_rev INTO r FROM public.self_posts WHERE id = '${projectId}';
      IF r IS NULL THEN RETURN; END IF;
      UPDATE public.self_post_revisions SET decision = 'approved', decided_by = 'owner:test', decided_at = now(), decision_reason = 'ok' WHERE post_id = '${projectId}' AND rev = r;
      UPDATE public.self_posts SET status = 'live', live_rev = r, pending_rev = NULL, posted_at = now(), first_posted_at = now(), first_seen = now(), expires_at = now() + interval '30 days' WHERE id = '${projectId}';
    END $$`);
    await pg.exec("SET ROLE service_role");
    expect(await relistProject(deps, projectId)).toBe(true);
    const listed = await q1<Row>("SELECT * FROM public.rb_projects WHERE id = $1", [projectId]);
    expect(listed).toMatchObject({ display_name: "Sam T.", profile_url: "https://github.com/samt", work_kind: "ai", work_type: "rag_search", duration: "1_to_4_weeks", budget_min: 1500, budget_max: 2500, budget_currency: "USD", budget_period: "fixed", respond_by: "url", respond_url: "https://forms.example-proj.com/rag", country: null });
    expect(listed.skills).toEqual(["python", "rag", "pgvector"]);
    const mine = await call("my-posts", {}, { as: "sam" });
    expect(mine.json.posts.find((p: Row) => p.id === projectId).publicPath).toMatch(/^\/projects\/rb~u-[0-9a-z]{8}\/[0-9a-z]{10}$/);
    // closing it takes it off the projects board (R1 drops the row; nothing re-lists a closed post)
    const c = await call("close", { postId: projectId, reason: "filled" }, { as: "sam" });
    expect(c.json.post).toMatchObject({ status: "closed", closeReason: "filled", publicPath: null });
    expect(await q1("SELECT 1 FROM public.rb_projects WHERE id = $1", [projectId])).toBeUndefined();
  });
});

// ── the owner's test path ────────────────────────────────────────────────────

describe("the owner's smoke test", () => {
  it("runs every rule under rb~test and never makes the post live", async () => {
    await setFlags(false, false);
    const r = await call("admin-test-submit", { fields: ROLE_FIELDS, fetchApply: false }, { headers: { "x-admin-key": "owner-key-for-tests" } });
    expect(r.status).toBe(200);
    expect(Array.isArray(r.json.results)).toBe(true);
    const p = await q1<Row>("SELECT status, domain FROM public.self_posts WHERE id = $1", [r.json.postId]);
    expect(p).toEqual({ status: "test", domain: "rb-test.invalid" });
    await setFlags(true, false);
    expect((await call("my-posts", {}, { as: "jo" })).json.posts.map((x: Row) => x.id)).not.toContain(r.json.postId);
  });
});

// ── the fence, on its own ────────────────────────────────────────────────────

describe("the apply-page fetch", () => {
  const d = { fetch: deps.fetch, resolve: deps.resolve };
  it("refuses plain http, IP literals, a redirect into a private address and a name that resolves privately", async () => {
    expect((await fetchChain("http://jobs.acme-robotics.com/x", d, "ua")).ok).toBe(false);
    expect((await fetchChain("https://93.184.216.34/x", d, "ua")).ok).toBe(false);
    DNS["redir.example-proj.com"] = ["93.184.216.36"];
    DNS["meta.internal-proj.com"] = ["169.254.169.254"];
    PAGES["https://redir.example-proj.com/go"] = { status: 302, location: "https://meta.internal-proj.com/latest" };
    const before = fetched.length;
    const r = await fetchChain("https://redir.example-proj.com/go", d, "ua");
    expect(r.ok).toBe(false);
    expect(r.error).toBe("blocked_address");
    expect(fetched.slice(before)).toEqual(["https://redir.example-proj.com/go"]);
  });
});

// ── the copies ───────────────────────────────────────────────────────────────

describe("what the function carries matches its originals", () => {
  const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
  it.each([
    ["supabase/functions/self-post/core/domain-proof.ts", "supabase/functions/company-claim/domain-proof.ts"],
    ["supabase/functions/self-post/core/public-suffix-list.ts", "supabase/functions/company-claim/public-suffix-list.ts"],
    ["supabase/functions/self-post/core/net-guard.ts", "supabase/functions/fetch-job-posting/net-guard.ts"],
  ])("%s is byte-identical to %s", (copy, original) => {
    expect(read(copy)).toBe(read(original));
  });
  it("the terms version and the project vocabulary are the pages' own", () => {
    expect(CONFIG.SELF_POST_TERMS_VERSION).toBe(TERMS_VERSION);
    expect([...CONFIG.AI_WORK_TYPES]).toEqual([...FORM.AI_WORK_TYPES]);
    expect([...CONFIG.OTHER_WORK_TYPES]).toEqual([...FORM.OTHER_WORK_TYPES]);
    expect([...CONFIG.PROJECT_SKILLS]).toEqual([...FORM.PROJECT_SKILLS]);
    expect([CONFIG.SKILLS_MAX, CONFIG.FREE_TAGS_MAX, CONFIG.FREE_TAG_MAX_LEN]).toEqual([FORM.SKILLS_MAX, FORM.FREE_TAGS_MAX, FORM.FREE_TAG_MAX_LEN]);
  });
  it("the agency name screen is scripts/tag-agencies.mjs's", () => {
    const want = /const AGENCY_NAME = (\/.*\/i);/.exec(read("scripts/tag-agencies.mjs"))![1];
    expect(read("supabase/functions/self-post/core/verify.ts")).toContain(`const AGENCY_NAME = ${want};`);
  });
});
