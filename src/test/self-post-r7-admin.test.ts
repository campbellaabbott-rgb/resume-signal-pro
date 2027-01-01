// @vitest-environment node
/**
 * THE OWNER'S QUEUE DECIDES WHAT THE OWNER DECIDES, AND ONLY WITH THE OWNER'S
 * KEY (self-post round R7; design ~/.config/resumebooster/self-post-1231/
 * design.md §5, §4.1, §7.3).
 *
 * The self-post handler runs against PGlite holding R1's migrations, R7's
 * one-step decide (20261231100000) on Supabase's default grants, AS
 * service_role, so R1's triggers judge every write the owner's actions make.
 * The harness is the R2 test's (self-post-function.test.ts), with our own
 * functions (job-board's sync, notify-owner) answered and recorded. Covered:
 *   - every admin action is 401 without the key and with a wrong one, and no
 *     self-post row is read first;
 *   - a flagged submission notes the owner (kind, what waits, rule codes; no
 *     poster text) and waits: nothing approves it but admin-decide;
 *   - approve puts the revision read live (one transaction), syncs the board,
 *     mails the poster; a decision on a revision that moved is 409;
 *   - reject needs a reason, mails it with the contest line, and a rejected
 *     edit leaves the live revision live;
 *   - every change writes an owner event signed with the key's fingerprint;
 *   - remove, suspend / restore, ban / unban, the employer edits, reports
 *     dismissed and upheld, the rules, the re-check and the audit;
 *   - the decide function refuses an inconsistent next state, and neither
 *     anon nor a signed-in user may execute it;
 *   - the decision mail's reasons are the poster dashboard's, in 9 locales.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite, types } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { SUPABASE_DEFAULTS } from "./helpers/supabase-defaults";
import { makeHandler } from "../../supabase/functions/self-post/core/handler";
import type { Db, Filter, Row, SelectOpts } from "../../supabase/functions/self-post/core/db";
import { DbError } from "../../supabase/functions/self-post/core/db";
import type { Deps } from "../../supabase/functions/self-post/core/ctx";
import { ADMIN_ACTIONS, fieldDiff } from "../../supabase/functions/self-post/core/admin";
import { DECISION_COPY, DECISION_REASONS, decisionMail } from "../../supabase/functions/self-post/core/admin-mail";
import { DECISION_REASONS as CLIENT_REASONS } from "@/lib/self-post/admin-api";
import { REASON_LABELS } from "@/components/self-post/labels";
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

const calls: Array<{ fn: string; body: Row }> = [];
const deps: Deps = {
  db,
  now: () => new Date(clock),
  env: (k) => ({ SELF_POST_SECRET: "test-secret", ADMIN_API_KEY: "owner-key-for-tests", SUPABASE_URL: "https://sb.test", SUPABASE_SERVICE_ROLE_KEY: "srk-test" } as Record<string, string>)[k],
  fetch: async (u, init) => {
    fetched.push(u);
    // Our own functions (job-board's sync, notify-owner's note): recorded with their bodies, always 200.
    if (u.startsWith("https://sb.test/functions/v1/")) {
      calls.push({ fn: u.slice("https://sb.test/functions/v1/".length), body: JSON.parse(String((init as RequestInit | undefined)?.body ?? "null")) });
      return new Response("{}", { status: 200 });
    }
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
  userEmail: async (id: string) => Object.values(USERS).find((x) => x.id === id)?.email ?? null,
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

const KEY = "owner-key-for-tests";
const FP = createHash("sha256").update(KEY).digest("hex").slice(0, 8);
const owner = (action: string, body: Record<string, unknown> = {}) => call(action, body, { headers: { "x-admin-key": KEY } });
const asRoot = async <T = Row>(sql: string, p: unknown[] = []) => {
  await pg.exec("RESET ROLE");
  try { return (await pg.query<T>(sql, p)).rows; } finally { await pg.exec("SET ROLE service_role"); }
};
const mailsTo = async (to: string, label: string) =>
  (await pg.query<{ payload: Row }>("SELECT payload FROM public.test_queue WHERE payload->>'to' = $1 AND payload->>'label' = $2 ORDER BY id", [to, label])).rows.map((r) => r.payload);
const ownerEvents = async (postId: string) =>
  (await pg.query<Row>("SELECT actor, action, owner_key_fp, reason_code, from_status, to_status FROM public.self_post_events WHERE post_id = $1 AND actor = 'owner' ORDER BY id", [postId])).rows;

let n = 0;
/** A role at acme-robotics.com, submitted: the automatic checks send an uncarried employer's first posts to the owner. */
async function waitingRole(title?: string): Promise<string> {
  const fields = { ...ROLE_FIELDS, benefitsLine: "Quarterly offsite review", title: title ?? `Backend Engineer ${["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel", "India", "Juliet", "Kilo", "Lima"][n++]}` };
  const d = await call("draft-save", { kind: "role", domain: "acme-robotics.com", fields, locale: "en" }, { as: "jo" });
  expect(d.status, JSON.stringify(d.json)).toBe(200);
  const s = await call("submit", { postId: d.json.postId, fields, locale: "en" }, { as: "jo" });
  expect(s.json.outcome, JSON.stringify(s.json)).toBe("waiting_review");
  return d.json.postId;
}
const revOf = async (id: string) => (await q1<Row>("SELECT pending_rev, live_rev, status FROM public.self_posts WHERE id = $1", [id]));

beforeAll(async () => {
  await pg.exec(SUPABASE_DEFAULTS);
  await pg.exec(STAND_INS);
  await pg.exec(file("20261208100000"));
  await pg.exec(file("20261231080000"));
  await pg.exec(file("20261231081000"));
  await pg.exec(file("20261231100000"));
  await pg.exec("SET ROLE service_role");
  USERS.jo = { id: "00000000-0000-4000-8000-0000000000b1", email: "jo@gmail.com" };
  USERS.sam = { id: "00000000-0000-4000-8000-0000000000b3", email: "sam.t@fastmail.com" };
  DNS["jobs.acme-robotics.com"] = ["93.184.216.34"];
  DNS["acme-robotics.com"] = ["93.184.216.34"];
  DNS["rdap.org"] = ["93.184.216.35"];
  PAGES["https://jobs.acme-robotics.com/apply/123"] = { body: `<html><body><h1>Senior Backend Engineer</h1><p>${ROLE_FIELDS.description}</p><form><input name="name"><input name="email"><input type="file" name="resume"></form></body></html>` };
  PAGES["https://acme-robotics.com/"] = { body: "<html><title>Acme Robotics</title><body>Acme Robotics builds robots.</body></html>" };
  PAGES["https://rdap.org/domain/acme-robotics.com"] = { type: "application/json", body: JSON.stringify({ events: [{ eventAction: "registration", eventDate: "2009-04-01T00:00:00Z" }] }) };
  await setFlags(true, true);
  // The owner's own flag rule, so every waitingRole() is sent to review whatever else the checks think.
  await asRoot("INSERT INTO public.self_post_rules (kind, value, effect, added_by) VALUES ('phrase', 'quarterly offsite review', 'flag', 'owner:seed')");
  expect((await call("accept-terms", { termsVersion: TERMS_VERSION, locale: "en" }, { as: "jo" })).status).toBe(200);
  expect((await call("verify-request", { purpose: "domain", email: "jo@acme-robotics.com", displayName: "Acme Robotics", isAgency: false, locale: "en" }, { as: "jo" })).status).toBe(200);
  const code = await lastCode("jo@acme-robotics.com");
  expect((await call("verify-confirm", { purpose: "domain", domain: "acme-robotics.com", code }, { as: "jo" })).status).toBe(200);
});

beforeEach(() => { clock += 10 * 60_000; });

// ── the door ─────────────────────────────────────────────────────────────────

describe("the owner's key is the only way in", () => {
  it.each([...ADMIN_ACTIONS])("%s is 401 without the key and with a wrong one, before any self-post row is read", async (action) => {
    const before = db.log.length;
    expect((await call(action, { tab: "waiting", postId: "00000000-0000-4000-8000-000000000000" })).status).toBe(401);
    expect((await call(action, { tab: "waiting" }, { headers: { "x-admin-key": "guess" } })).status).toBe(401);
    // a signed-in poster's session is not the owner's key
    expect((await call(action, { tab: "waiting" }, { as: "jo" })).status).toBe(401);
    expect(db.log.slice(before).filter((l) => /self_post(s|_revisions|_events|_rules|_reports|_employers|_posters|_domains)\b/.test(l)), "rows read before the key was checked").toEqual([]);
  });
});

// ── waiting → the owner's decision ───────────────────────────────────────────

let approvedId = "";

describe("a flagged role waits for the owner", () => {
  it("notes the owner without the poster's text, and nothing but the owner moves it", async () => {
    const mark = calls.length;
    const id = await waitingRole();
    const notes = calls.slice(mark).filter((c) => c.fn === "notify-owner");
    expect(notes).toHaveLength(1);
    expect(notes[0].body).toMatchObject({ type: "self_post_waiting", kind: "role", pending: "submit" });
    expect(Array.isArray(notes[0].body.rules) && notes[0].body.rules.every((r: string) => /^[A-Za-z][A-Za-z0-9]{0,9}$/.test(r))).toBe(true);
    expect(JSON.stringify(notes[0].body)).not.toContain("acme");
    const list = await owner("admin-list", { tab: "waiting" });
    expect(list.status).toBe(200);
    const item = list.json.items.find((i: Row) => i.post.id === id);
    expect(item.pending.fields.title).toMatch(/^Backend Engineer/);
    expect(item.pending.fields._meta, "internal metadata in the queue item").toBeUndefined();
    expect(item.employer).toMatchObject({ domain: "acme-robotics.com", displayName: "Acme Robotics", isAgency: false });
    expect(item.poster).toMatchObject({ workEmail: "jo@acme-robotics.com", accountEmail: "jo@gmail.com", claimStatus: "verified" });
    expect(list.json.counts.waiting).toBeGreaterThanOrEqual(1);
    expect((await revOf(id)).status).toBe("waiting_review");
    approvedId = id;
  });

  it("approve needs the revision the owner read: a stale rev is 409 and writes nothing", async () => {
    const p = await revOf(approvedId);
    const r = await owner("admin-decide", { postId: approvedId, rev: p.pending_rev + 1, decision: "approve" });
    expect(r.status).toBe(409);
    expect(r.json.code).toBe("changed");
    expect(await revOf(approvedId)).toEqual(p);
    expect(await ownerEvents(approvedId)).toEqual([]);
  });

  it("approve puts that revision live in one step, tells the board, mails the poster and signs the event", async () => {
    const p = await revOf(approvedId);
    const mark = calls.length;
    const r = await owner("admin-decide", { postId: approvedId, rev: p.pending_rev, decision: "approve" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ status: "live", liveRev: p.pending_rev, mailed: true });
    const after = await q1<Row>("SELECT status, live_rev, pending_rev, posted_at, expires_at FROM public.self_posts WHERE id = $1", [approvedId]);
    expect(after).toMatchObject({ status: "live", live_rev: p.pending_rev, pending_rev: null });
    expect(Date.parse(after.expires_at) - Date.parse(after.posted_at)).toBe(30 * 86_400_000);
    const rev = await q1<Row>("SELECT decision, decided_by FROM public.self_post_revisions WHERE post_id = $1 AND rev = $2", [approvedId, p.pending_rev]);
    expect(rev).toEqual({ decision: "approved", decided_by: `owner:${FP}` });
    expect(calls.slice(mark).filter((c) => c.fn === "job-board").map((c) => c.body.ids)).toEqual([[approvedId]]);
    expect((await mailsTo("jo@acme-robotics.com", "self-post-approved")).length).toBe(1);
    expect(await ownerEvents(approvedId)).toEqual([{ actor: "owner", action: "approve", owner_key_fp: FP, reason_code: null, from_status: "waiting_review", to_status: "live" }]);
    // twice is a 409, not a second decision
    expect((await owner("admin-decide", { postId: approvedId, rev: p.pending_rev, decision: "approve" })).status).toBe(409);
  });

  it("reject needs a reason, then mails it with the person and contest lines", async () => {
    const id = await waitingRole();
    const p = await revOf(id);
    expect((await owner("admin-decide", { postId: id, rev: p.pending_rev, decision: "reject" })).status).toBe(400);
    expect((await owner("admin-decide", { postId: id, rev: p.pending_rev, decision: "reject", reason: "vibes" })).status).toBe(400);
    const r = await owner("admin-decide", { postId: id, rev: p.pending_rev, decision: "reject", reason: "fees", note: "The form asks for a $20 deposit." });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.status).toBe("rejected");
    const [m] = (await mailsTo("jo@acme-robotics.com", "self-post-reject")).slice(-1);
    expect(m.text).toContain("Applicants were asked to pay something.");
    expect(m.text).toContain("The form asks for a $20 deposit.");
    expect(m.text).toContain("A person at Resume Booster made this decision.");
    expect(m.text).toContain("reply to this email");
    const ev = await ownerEvents(id);
    expect(ev).toEqual([{ actor: "owner", action: "reject", owner_key_fp: FP, reason_code: "fees", from_status: "waiting_review", to_status: "rejected" }]);
  });

  it("a rejected edit leaves the live revision on the board", async () => {
    // a live post's edit that the owner's own flag rule sends to review
    expect((await owner("admin-rules", { op: "add", kind: "phrase", value: "unlimited pto bonanza", effect: "flag" })).status).toBe(200);
    const live = await revOf(approvedId);
    const fields = { ...ROLE_FIELDS, title: "Backend Engineer Alpha", benefitsLine: "Unlimited PTO bonanza" };
    await asRoot("UPDATE public.self_post_rules SET removed_at = now() WHERE added_by = 'owner:seed'");
    const s = await call("submit", { postId: approvedId, fields }, { as: "jo" });
    expect(s.json.outcome, JSON.stringify(s.json)).toBe("waiting_review");
    const p = await revOf(approvedId);
    expect(p).toMatchObject({ status: "live", live_rev: live.live_rev });
    const list = await owner("admin-list", { tab: "waiting" });
    const item = list.json.items.find((i: Row) => i.post.id === approvedId);
    expect(item.post.pendingKind).toBe("edit");
    expect(item.diff).toContain("benefitsLine");
    const r = await owner("admin-decide", { postId: approvedId, rev: p.pending_rev, decision: "reject", reason: "misleading_pay" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await revOf(approvedId)).toEqual({ status: "live", live_rev: live.live_rev, pending_rev: null });
    expect((await mailsTo("jo@acme-robotics.com", "self-post-reject-edit")).length).toBe(1);
    expect((await ownerEvents(approvedId)).map((e) => e.action)).toContain("reject_edit");
    await asRoot("UPDATE public.self_post_rules SET removed_at = NULL WHERE added_by = 'owner:seed'");
  });

  it("the owner cannot approve for a poster on hold", async () => {
    const id = await waitingRole();
    await asRoot("UPDATE public.self_post_posters SET status = 'suspended', suspended_reason = 'test' WHERE user_id = $1", [USERS.jo.id]);
    const p = await revOf(id);
    const r = await owner("admin-decide", { postId: id, rev: p.pending_rev, decision: "approve" });
    expect(r.status).toBe(409);
    expect(r.json.code).toBe("poster_suspended");
    await asRoot("UPDATE public.self_post_posters SET status = 'active', suspended_reason = NULL WHERE user_id = $1", [USERS.jo.id]);
    expect((await owner("admin-decide", { postId: id, rev: p.pending_rev, decision: "approve" })).status).toBe(200);
  });
});

// ── the decide function on its own ───────────────────────────────────────────

describe("self_post_owner_decide", () => {
  it("is the service role's only: anon and signed-in users cannot execute it, and it is not SECURITY DEFINER", async () => {
    const r = await asRoot<Row>(`SELECT p.prosecdef, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authed,
      has_function_privilege('service_role', p.oid, 'EXECUTE') AS svc FROM pg_proc p WHERE p.proname = 'self_post_owner_decide'`);
    expect(r).toEqual([{ prosecdef: false, anon: false, authed: false, svc: true }]);
  });
  it("refuses an approval whose next state is not live at that revision, and a next state that keeps it pending", async () => {
    const id = await waitingRole();
    const p = await q1<Row>("SELECT status, live_rev, pending_rev, renewals FROM public.self_posts WHERE id = $1", [id]);
    const expectNow = { status: p.status, live_rev: p.live_rev, pending_rev: p.pending_rev, renewals: p.renewals };
    const bad = async (next: Row, decision = "approved") => {
      try {
        await db.rpc("self_post_owner_decide", { p_post_id: id, p_rev: p.pending_rev, p_decision: decision, p_decided_by: "owner:test", p_reason: null, p_expect: expectNow, p_next: next });
        return "accepted";
      } catch (e) { return (e as DbError).code; }
    };
    expect(await bad({ status: "waiting_review", live_rev: null, pending_rev: null })).not.toBe("accepted");
    expect(await bad({ status: "live", live_rev: p.pending_rev, pending_rev: p.pending_rev })).not.toBe("accepted");
    expect(await bad({ status: "rejected", live_rev: 7, pending_rev: null }, "rejected")).not.toBe("accepted");
    expect(await bad({ status: "live", live_rev: p.pending_rev, pending_rev: null }, "maybe")).not.toBe("accepted");
    expect(await revOf(id)).toMatchObject({ status: "waiting_review", pending_rev: p.pending_rev });
    const undecided = await q1<Row>("SELECT decision FROM public.self_post_revisions WHERE post_id = $1 AND rev = $2", [id, p.pending_rev]);
    expect(undecided.decision).toBeNull();
    // a stale expectation answers NULL (the function's 409), not an error
    const stale = await db.rpc("self_post_owner_decide", { p_post_id: id, p_rev: p.pending_rev, p_decision: "rejected", p_decided_by: "owner:test", p_reason: "fees",
      p_expect: { ...expectNow, renewals: 9 }, p_next: { status: "rejected", live_rev: null, pending_rev: null } });
    expect(stale).toBeNull();
  });
  it("missing (functions deploy before migrations): the owner is told to try again, nothing is half-decided", async () => {
    const id = await waitingRole();
    const p = await revOf(id);
    const noRpc: Deps = { ...deps, db: { ...db, rpc: async (name, args) => {
      if (name === "self_post_owner_decide") throw new DbError("PGRST202", "Could not find the function");
      return db.rpc(name, args);
    } } };
    const res = await makeHandler(noRpc)(new Request("http://x/self-post", { method: "POST", headers: { "content-type": "application/json", "x-admin-key": KEY }, body: JSON.stringify({ action: "admin-decide", postId: id, rev: p.pending_rev, decision: "approve" }) }));
    expect(res.status).toBe(503);
    expect(await revOf(id)).toEqual(p);
  });
});

// ── remove, suspend, ban, employer, reports ──────────────────────────────────

describe("the owner's other moves", () => {
  it("remove takes a live post down with a reason, mailed", async () => {
    const id = await waitingRole();
    expect((await owner("admin-decide", { postId: id, rev: (await revOf(id)).pending_rev, decision: "approve" })).status).toBe(200);
    expect((await owner("admin-remove", { postId: id })).status).toBe(400);
    const r = await owner("admin-remove", { postId: id, reason: "not_real" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await q1<Row>("SELECT status, removed_reason FROM public.self_posts WHERE id = $1", [id])).toEqual({ status: "removed", removed_reason: "not_real" });
    expect((await mailsTo("jo@acme-robotics.com", "self-post-removed")).at(-1)!.text).toContain("We couldn't confirm the job is real.");
    expect((await ownerEvents(id)).at(-1)).toMatchObject({ action: "remove", owner_key_fp: FP, reason_code: "not_real", to_status: "removed" });
    expect((await owner("admin-remove", { postId: id, reason: "not_real" })).status, "removed twice").toBe(409);
  });

  it("a report dismissed keeps the post; upheld removes it", async () => {
    const id = await waitingRole();
    expect((await owner("admin-decide", { postId: id, rev: (await revOf(id)).pending_rev, decision: "approve" })).status).toBe(200);
    await asRoot("INSERT INTO public.self_post_reports (post_id, reason, reporter_network) VALUES ($1, 'scam', '198.51.100.0/24'), ($1, 'wrong_pay', '198.51.100.0/24')", [id]);
    const rep = await owner("admin-list", { tab: "reported" });
    expect(rep.json.items.find((i: Row) => i.post.id === id).reports).toHaveLength(2);
    const d = await owner("admin-report", { postId: id, verdict: "dismiss" });
    expect(d.json).toMatchObject({ status: "live", reportsHandled: 2 });
    await asRoot("INSERT INTO public.self_post_reports (post_id, reason, reporter_network) VALUES ($1, 'scam', '198.51.100.0/24')", [id]);
    expect((await owner("admin-report", { postId: id, verdict: "uphold" })).status, "uphold without a reason").toBe(400);
    const u = await owner("admin-report", { postId: id, verdict: "uphold", reason: "fees" });
    expect(u.json).toMatchObject({ status: "removed", reportsHandled: 1, mailed: true });
    const st = (await pg.query<Row>("SELECT status FROM public.self_post_reports WHERE post_id = $1 ORDER BY created_at", [id])).rows.map((r) => r.status);
    expect(st.sort()).toEqual(["dismissed", "dismissed", "upheld"]);
  });

  it("suspend takes the poster's live posts off; restore lifts the hold and a dismiss brings each back", async () => {
    const id = await waitingRole();
    expect((await owner("admin-decide", { postId: id, rev: (await revOf(id)).pending_rev, decision: "approve" })).status).toBe(200);
    const s = await owner("admin-suspend", { userId: USERS.jo.id, reason: "not_authorised" });
    expect(s.status, JSON.stringify(s.json)).toBe(200);
    expect(s.json.postsSuspended).toContain(id);
    expect((await revOf(id)).status).toBe("suspended");
    expect((await q1<Row>("SELECT status FROM public.self_post_posters WHERE user_id = $1", [USERS.jo.id])).status).toBe("suspended");
    expect((await mailsTo("jo@acme-robotics.com", "self-post-suspended")).length).toBe(1);
    // the poster cannot submit while suspended
    expect((await owner("admin-report", { postId: id, verdict: "dismiss" })).json.code, "back on the board while the poster is on hold").toBe("poster_suspended");
    expect((await owner("admin-suspend", { userId: USERS.jo.id, restore: true })).json.status).toBe("active");
    expect((await revOf(id)).status, "restore alone re-lists nothing").toBe("suspended");
    const d = await owner("admin-report", { postId: id, verdict: "dismiss" });
    expect(d.json.status).toBe("live");
    const acts = (await pg.query<Row>("SELECT action FROM public.self_post_events WHERE actor = 'owner' AND user_id = $1 ORDER BY id", [USERS.jo.id])).rows.map((r) => r.action);
    expect(acts).toEqual(expect.arrayContaining(["poster_suspend", "poster_restore"]));
  });

  it("the employer edits: agency on by the owner, a name, hold; each an owner event", async () => {
    const r = await owner("admin-employer", { domain: "acme-robotics.com", isAgency: true, displayName: "Acme Robotics Inc." });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await q1<Row>("SELECT is_agency, agency_basis, display_name FROM public.self_post_employers WHERE domain = 'acme-robotics.com'")).toEqual({ is_agency: true, agency_basis: "owner", display_name: "Acme Robotics Inc." });
    expect((await owner("admin-employer", { domain: "acme-robotics.com", status: "banned" })).status, "a ban is admin-ban's").toBe(400);
    expect((await owner("admin-employer", { domain: "rb-test.invalid", status: "held" })).status).toBe(400);
    await owner("admin-employer", { domain: "acme-robotics.com", isAgency: false, displayName: "Acme Robotics" });
    const ev = await q1<Row>("SELECT owner_key_fp, note FROM public.self_post_events WHERE action = 'employer_edit' ORDER BY id LIMIT 1");
    expect(ev.owner_key_fp).toBe(FP);
    expect(ev.note).toContain("agency on");
  });

  it("the people tab lists the employer and its posters", async () => {
    const r = await owner("admin-list", { tab: "people", q: "acme" });
    expect(r.json.employers.map((e: Row) => e.domain)).toContain("acme-robotics.com");
    expect(r.json.employers.find((e: Row) => e.domain === "acme-robotics.com").posters[0]).toMatchObject({ workEmail: "jo@acme-robotics.com", status: "verified" });
  });
});

// ── rules, re-check, ban, audit ──────────────────────────────────────────────

describe("rules, the re-check and a ban", () => {
  it("a rule is validated, signed, listed and removed", async () => {
    expect((await owner("admin-rules", { op: "add", kind: "regex", value: "x", effect: "flag" })).status).toBe(400);
    expect((await owner("admin-rules", { op: "add", kind: "host", value: "not a host", effect: "refuse" })).status).toBe(400);
    const a = await owner("admin-rules", { op: "add", kind: "host", value: "Evil-Forms.example", effect: "refuse" });
    expect(a.json.rule).toMatchObject({ kind: "host", value: "evil-forms.example", effect: "refuse", added_by: `owner:${FP}` });
    expect((await owner("admin-rules", { op: "list" })).json.rules.map((r: Row) => r.id)).toContain(a.json.rule.id);
    const rm = await owner("admin-rules", { op: "remove", id: a.json.rule.id });
    expect(rm.json.rule.removed_at).toBeTruthy();
    expect((await owner("admin-rules", { op: "remove", id: a.json.rule.id })).status, "removed twice").toBe(404);
  });

  it("the re-check takes a live post the rules now refuse off the board as suspended, and pages", async () => {
    const live = (await pg.query<Row>("SELECT id FROM public.self_posts WHERE status = 'live' ORDER BY id")).rows.map((r) => r.id);
    expect(live.length).toBeGreaterThan(0);
    const rule = await owner("admin-rules", { op: "add", kind: "phrase", value: "friendly team", effect: "refuse" });
    const seen: string[] = [];
    let after: string | null = null, suspended: string[] = [];
    for (let i = 0; i < 20; i++) {
      const r = await owner("admin-recheck", { limit: 1, ...(after ? { after } : {}) });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      seen.push(...(r.json.checked ? [r.json.next ?? "end"] : []));
      suspended = suspended.concat(r.json.suspended.map((s: Row) => s.postId));
      after = r.json.next;
      if (!after) break;
    }
    expect(suspended.sort()).toEqual(live.sort());
    for (const id of live) expect((await revOf(id)).status).toBe("suspended");
    expect((await pg.query("SELECT 1 FROM public.self_post_events WHERE action = 'recheck' AND owner_key_fp = $1", [FP])).rows.length).toBeGreaterThan(0);
    await owner("admin-rules", { op: "remove", id: rule.json.rule.id });
  });

  it("a ban removes every live, waiting and suspended post of the domain, adds the refuse rule, mails once per author; unban lifts it", async () => {
    const waiting = await waitingRole();
    const before = (await pg.query<Row>("SELECT id FROM public.self_posts WHERE domain = 'acme-robotics.com' AND status IN ('live', 'waiting_review', 'suspended')")).rows.map((r) => r.id);
    expect(before).toContain(waiting);
    expect((await owner("admin-ban", { domain: "acme-robotics.com" })).status, "a ban without a reason").toBe(400);
    expect((await owner("admin-ban", { domain: "rb-test.invalid", reason: "other" })).status).toBe(400);
    const r = await owner("admin-ban", { domain: "acme-robotics.com", reason: "not_authorised", note: "The employer wrote to us." });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.removed.sort()).toEqual(before.sort());
    expect(r.json.mailed).toBe(1);
    expect((await pg.query<Row>("SELECT count(*)::int AS n FROM public.self_posts WHERE domain = 'acme-robotics.com' AND status IN ('live', 'waiting_review', 'suspended')")).rows[0].n).toBe(0);
    expect(await q1<Row>("SELECT kind, effect, added_by FROM public.self_post_rules WHERE value = 'acme-robotics.com' AND removed_at IS NULL")).toEqual({ kind: "domain", effect: "refuse", added_by: `owner:${FP}` });
    expect((await q1<Row>("SELECT status FROM public.self_post_employers WHERE domain = 'acme-robotics.com'")).status).toBe("banned");
    expect((await mailsTo("jo@acme-robotics.com", "self-post-banned")).at(-1)!.text).toContain("acme-robotics.com");
    // nothing of a banned domain can be approved or re-listed
    const un = await owner("admin-ban", { domain: "acme-robotics.com", unban: true });
    expect(un.json.status).toBe("active");
    expect(await q1("SELECT 1 FROM public.self_post_rules WHERE value = 'acme-robotics.com' AND removed_at IS NULL")).toBeUndefined();
    expect((await revOf(waiting)).status, "an unban brings nothing back").toBe("removed");
  });

  it("the audit trail filters by post and by actor, newest first, and pages", async () => {
    const a = await owner("admin-audit", { postId: approvedId });
    expect(a.status).toBe(200);
    expect(a.json.events.length).toBeGreaterThan(1);
    expect(a.json.events.every((e: Row) => e.post_id === approvedId)).toBe(true);
    const ids = a.json.events.map((e: Row) => Number(e.id));
    expect([...ids].sort((x, y) => y - x)).toEqual(ids);
    const o = await owner("admin-audit", { actor: "owner", limit: 2 });
    expect(o.json.events).toHaveLength(2);
    expect(o.json.events.every((e: Row) => e.actor === "owner" && e.owner_key_fp === FP)).toBe(true);
    const older = await owner("admin-audit", { actor: "owner", limit: 2, before: o.json.next });
    expect(Number(older.json.events[0].id)).toBeLessThan(Number(o.json.next));
    expect((await owner("admin-audit", { actor: "anyone" })).status).toBe(400);
  });
});

// ── the pure parts ───────────────────────────────────────────────────────────

describe("the mail and the diff", () => {
  it("the decision reasons are the poster dashboard's and the owner page's", () => {
    expect([...DECISION_REASONS].sort()).toEqual(Object.keys(REASON_LABELS).sort());
    expect([...CLIENT_REASONS]).toEqual([...DECISION_REASONS]);
  });
  it.each(Object.keys(DECISION_COPY))("%s: every reason but 'other' says what the poster's dashboard says", (loc) => {
    const shard = JSON.parse(readFileSync(resolve(ROOT, `src/i18n/shards/self-post/${loc}.json`), "utf8")).selfPost.reasons as Record<string, string>;
    const copy = (DECISION_COPY as Record<string, { reasons: Record<string, string> }>)[loc].reasons;
    for (const r of DECISION_REASONS) {
      expect(copy[r], `${loc} ${r}`).toBeTruthy();
      if (r !== "other") expect(copy[r], `${loc} ${r}`).toBe(shard[r]);
    }
  });
  it("covers 9 locales, and escapes the poster's title in the html", () => {
    expect(Object.keys(DECISION_COPY).sort()).toEqual(["de", "en", "en-GB", "es", "fr", "hi", "nl", "pt", "tl"]);
    const m = decisionMail("en", "reject", { title: "<img src=x onerror=alert(1)>", reason: "fees" }, { html: "", text: "" });
    expect(m.html).not.toContain("<img");
    expect(m.subject).not.toMatch(/[\r\n]/);
  });
  it("fieldDiff names the changed fields only", () => {
    expect(fieldDiff({ fields: { a: 1, b: "x" }, pay: { min: 1 } }, { fields: { a: 1, b: "y", c: true }, pay: { min: 1 } }).sort()).toEqual(["b", "c"]);
    expect(fieldDiff(null, { fields: {} })).toEqual([]);
  });
});
