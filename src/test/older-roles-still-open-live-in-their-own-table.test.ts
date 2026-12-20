// @vitest-environment node
/**
 * OLDER ROLES STILL OPEN LIVE IN THEIR OWN TABLE (job-board 2026-09-09.112, lane longopen-1219).
 *
 * Owner 2026-12-19: "Ok add everything else except those [Workday/Oracle]" -- the older-roles lever. A role the
 * employer dated 31-90 days ago that its own Greenhouse, Workable, Ashby, Teamtailor or Personio board still
 * lists is kept in job_board_long_open, never in job_board_postings, so no count, lifecycle, closure-log,
 * fill-curve, S(30), ghost-index, sitemap or search reader can see it. This file holds that wall:
 *
 *   1. only the table's own migration and job-board/long-open.ts name the table;
 *   2. the writer admits only the five CLEAR vendors, only dated 31-90 days, never a talent pool or pipeline ad
 *      (a corpus of real titles, src/test/fixtures/long-open-kind.json);
 *   3. a whole read deletes the rows it did not list, a windowed read deletes none, and past 90 days goes;
 *   4. the reader serves a board only when it was read in the last three days, and nothing when switched off;
 *   5. the table is closed to anon and authenticated from Supabase's default grants, and its CHECK refuses
 *      every other vendor and an undated row;
 *   6. the surfaces ask for it only on an explicit opt-in: the employer page's own list, /v1's
 *      include_long_open, the MCP's includeLongOpen.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import {
  LONG_OPEN_TABLE, LONG_OPEN_VENDORS, isPoolPosting, longOpenOn, longOpenRow, readLongOpen, syncLongOpen, type LongRow,
} from "../../supabase/functions/job-board/long-open";
import kind from "./fixtures/long-open-kind.json";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const ROOT = resolve(__dirname, "../..");
const MIGRATION = "20261219210000_older_roles_still_open.sql";
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const walk = (dir: string): string[] =>
  readdirSync(join(ROOT, dir)).flatMap((n) => {
    const p = `${dir}/${n}`;
    return statSync(join(ROOT, p)).isDirectory() ? walk(p) : [p];
  });
const DAY = 86_400_000;
const NOW = Date.parse("2026-12-19T12:00:00Z");
const CUTOFF = NOW - 30 * DAY;
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
const job = (over: Record<string, unknown> = {}) => ({
  id: "greenhouse:acme:1", source: "greenhouse", token: "acme", company: "Acme", title: "Registered Nurse", location: "Chicago, IL",
  remote: false, workMode: "onsite", department: "Nursing", postedAt: null, category: "healthcare", salary: null, applyUrl: "https://boards.greenhouse.io/acme/jobs/1",
  ...over,
}) as never;

describe("1. nothing but the table's own migration and long-open.ts names the table", () => {
  it("no other migration reads or writes job_board_long_open", () => {
    const naming = readdirSync(join(ROOT, "supabase/migrations")).filter((f) => read(`supabase/migrations/${f}`).includes(LONG_OPEN_TABLE));
    expect(naming).toEqual([MIGRATION]);
  });
  it("in supabase/functions only job-board/long-open.ts names it; /v1 and the MCP reach it through the long-open action", () => {
    const naming = walk("supabase/functions").filter((f) => /\.(ts|sql)$/.test(f) && read(f).includes(LONG_OPEN_TABLE));
    expect(naming).toEqual(["supabase/functions/job-board/long-open.ts"]);
  });
  it("the board's postings writer never receives an older row: it is collected before the `continue` that keeps it out of rowsById", () => {
    const src = read("supabase/functions/job-board/index.ts");
    // The row is collected on the line before the one-line aged-out `continue` (that line's spelling is pinned by the XR-1 guard).
    const at = src.indexOf("const lo = loOn && isDatedBefore(posted, freshCutoffMs)");
    expect(at).toBeGreaterThan(-1);
    const end = src.indexOf("if (isDatedBefore(posted, freshCutoffMs)) { agedOutIds.add(j.id); continue; }", at);
    expect(end).toBeGreaterThan(at);
    const block = src.slice(at, end);
    expect(block).toMatch(/longRows\.push\(lo\)/);
    expect(block).not.toMatch(/rowsById/);
    // A windowed read only adds: the sync reuses the closure prune's own flag (`const truncatedFetch = r.windowed === true;`), spelled once.
    expect(src).toMatch(/waitUntil\(syncLongOpen\(client, s\.source, s\.token, longRows, !truncatedFetch && r\.jobs\.length > 0, loNow\)/);
    expect(src.indexOf("const truncatedFetch = r.windowed === true;")).toBeLessThan(src.indexOf("waitUntil(syncLongOpen("));
  });
});

describe("2. the writer: five CLEAR vendors, the employer's own date 31-90 days, roles only", () => {
  it("the vendor set is the five, and the table's CHECK is the same five", () => {
    expect([...LONG_OPEN_VENDORS].sort()).toEqual(["ashby", "greenhouse", "personio", "teamtailor", "workable"]);
    const check = read(`supabase/migrations/${MIGRATION}`).match(/CHECK \(source IN \(([^)]*)\)\)/)![1];
    expect(check.split(",").map((s) => s.trim().replace(/'/g, "")).sort()).toEqual([...LONG_OPEN_VENDORS].sort());
    for (const v of ["workday", "oracle", "bamboohr", "smartrecruiters", "ukg", "breezy", "adp", "icims", "lever"]) expect(LONG_OPEN_VENDORS.has(v)).toBe(false);
  });
  it("dated 31-90 days ago -> a row; 30 or fewer, past 90, or undated -> none", () => {
    const at = (d: number | null) => longOpenRow(job(), d === null ? null : iso(d), CUTOFF, NOW, null, false);
    expect(at(29)).toBeNull();
    expect(at(31)?.posted_at).toBe(iso(31));
    expect(at(60)).not.toBeNull();
    expect(at(89.9)).not.toBeNull();
    expect(at(91)).toBeNull();
    expect(at(null)).toBeNull();
  });
  it("a Workday, Oracle or SmartRecruiters role is never a row, however dated", () => {
    for (const source of ["workday", "oracle", "smartrecruiters", "bamboohr", "ukg"]) {
      expect(longOpenRow(job({ source, id: `${source}:acme:1` }), iso(45), CUTOFF, NOW, null, false)).toBeNull();
    }
  });
  it("a description is cut to 1,500 characters (the table's CHECK) and the agency label rides along", () => {
    const r = longOpenRow(job(), iso(45), CUTOFF, NOW, "x".repeat(4000), true)!;
    expect((r.description as string).length).toBe(1500);
    expect(r.agency).toBe(true);
  });
  it(`posting_kind: every real pool title in the corpus is refused and every real role (${kind.realRoles.length}) admitted`, () => {
    expect(kind.realPool.length + kind.realRoles.length).toBeGreaterThanOrEqual(300);
    for (const t of kind.realPool) expect(isPoolPosting(t), t).toBe(true);
    for (const t of kind.realRoles) expect(isPoolPosting(t), t).toBe(false);
  });
  it("posting_kind: the hand-written near misses and other-language pool ads", () => {
    for (const t of kind.hardPool) expect(isPoolPosting(t), t).toBe(true);
    for (const t of kind.hardRoles) expect(isPoolPosting(t), t).toBe(false);
    expect(longOpenRow(job({ title: "General Talent Network" }), iso(45), CUTOFF, NOW, null, false)).toBeNull();
  });
});

/** A recording stand-in for the supabase-js chain the two functions use. */
function fakeClient(tables: Record<string, Array<Record<string, unknown>>>) {
  const calls: Array<{ table: string; op: string; arg?: unknown; filters: Array<[string, string, unknown]> }> = [];
  const from = (table: string) => {
    const filters: Array<[string, string, unknown]> = [];
    let op = "select"; let arg: unknown;
    const rows = () => (tables[table] ?? []).filter((r) => filters.every(([k, c, v]) =>
      c === "eq" ? r[k] === v : c === "in" ? (v as unknown[]).includes(r[k]) : c === "lt" ? String(r[k]) < String(v) : c === "gte" ? String(r[k]) >= String(v) : true));
    const q: Record<string, unknown> = {
      select: () => q, eq: (k: string, v: unknown) => (filters.push([k, "eq", v]), q), in: (k: string, v: unknown) => (filters.push([k, "in", v]), q),
      lt: (k: string, v: unknown) => (filters.push([k, "lt", v]), q), gte: (k: string, v: unknown) => (filters.push([k, "gte", v]), q),
      order: () => q, limit: () => q,
      upsert: (a: unknown) => { op = "upsert"; arg = a; return q; },
      delete: () => { op = "delete"; return q; },
      then: (res: (v: unknown) => void) => {
        calls.push({ table, op, arg, filters });
        if (op === "upsert") { tables[table] = [...(tables[table] ?? []), ...(arg as Array<Record<string, unknown>>)]; return res({ error: null }); }
        if (op === "delete") { const gone = new Set(rows()); tables[table] = (tables[table] ?? []).filter((r) => !gone.has(r)); return res({ error: null }); }
        return res({ data: rows(), error: null });
      },
    };
    return q;
  };
  return { client: { from } as never, calls, tables };
}

const row = (id: string, daysAgo: number): LongRow => ({ id, source: "greenhouse", company_token: "acme", title: "Nurse", posted_at: iso(daysAgo) });

describe("3. one board read's sync", () => {
  it("a whole read inserts the new rows and deletes the board's rows it did not list", async () => {
    const f = fakeClient({ [LONG_OPEN_TABLE]: [row("greenhouse:acme:old", 50), row("greenhouse:acme:kept", 40)] });
    await syncLongOpen(f.client, "greenhouse", "acme", [row("greenhouse:acme:kept", 40), row("greenhouse:acme:new", 35)], true, NOW);
    expect(f.tables[LONG_OPEN_TABLE].map((r) => r.id).sort()).toEqual(["greenhouse:acme:kept", "greenhouse:acme:new"]);
    const ups = f.calls.filter((c) => c.op === "upsert");
    expect(ups.map((c) => (c.arg as LongRow[]).map((r) => r.id))).toEqual([["greenhouse:acme:new"]]);
    expect(f.calls.every((c) => c.table === LONG_OPEN_TABLE)).toBe(true);
  });
  it("a windowed (partial) read only adds: it cannot tell a row gone from a row outside its window", async () => {
    const f = fakeClient({ [LONG_OPEN_TABLE]: [row("greenhouse:acme:old", 50)] });
    await syncLongOpen(f.client, "greenhouse", "acme", [row("greenhouse:acme:new", 35)], false, NOW);
    expect(f.tables[LONG_OPEN_TABLE].map((r) => r.id).sort()).toEqual(["greenhouse:acme:new", "greenhouse:acme:old"]);
  });
  it("a row past 90 days is deleted at the board's next read, whole or not", async () => {
    const f = fakeClient({ [LONG_OPEN_TABLE]: [row("greenhouse:acme:stale", 95)] });
    await syncLongOpen(f.client, "greenhouse", "acme", [], false, NOW);
    expect(f.tables[LONG_OPEN_TABLE]).toEqual([]);
  });
  it("a vendor outside the five writes and reads nothing", async () => {
    const f = fakeClient({});
    await syncLongOpen(f.client, "workday", "acme", [row("workday:acme:1", 40)], true, NOW);
    expect(f.calls).toEqual([]);
  });
});

describe("4. the reader", () => {
  const tables = () => ({
    job_board_verifications: [{ company_token: "acme", verified_at: iso(1) }, { company_token: "stale", verified_at: iso(5) }],
    [LONG_OPEN_TABLE]: [
      { ...row("greenhouse:acme:1", 45), company: "Acme", apply_url: "https://x" },
      { ...row("greenhouse:stale:1", 45), company_token: "stale" },
    ],
  });
  it("serves a board read in the last three days, each row with its age, checkedAt and olderRole; a board read five days ago shows none", async () => {
    const f = fakeClient(tables());
    const out = await readLongOpen(f.client, ["acme", "stale"], () => true, 50, NOW);
    expect(out.rows.map((r) => r.id)).toEqual(["greenhouse:acme:1"]);
    expect(out.rows[0]).toMatchObject({ ageDays: 45, olderRole: true, checkedAt: iso(1), token: "acme" });
    expect(Object.keys(out.checkedAt)).toEqual(["acme"]);
    expect(out.basis).toMatch(/31 to 90 days/);
    expect(out.basis).toMatch(/Not part of the job search/);
  });
  it("an employer the catalogue does not carry on a CLEAR vendor is not read at all", async () => {
    const f = fakeClient(tables());
    const out = await readLongOpen(f.client, ["acme"], () => false, 50, NOW);
    expect(out.rows).toEqual([]);
    expect(f.calls).toEqual([]);
  });
  it("the switch is on in this build", () => {
    expect(longOpenOn()).toBe(true);
    expect(read("supabase/functions/job-board/long-open.ts")).toMatch(/export const LONG_OPEN_SWITCH = true;/);
  });
});

describe("5. the table, from Supabase's default grants", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = new PGlite();
    await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;");
    await db.exec("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;");
    await db.exec(read(`supabase/migrations/${MIGRATION}`));
  });
  afterAll(async () => { await db?.close(); });
  it("anon and authenticated hold no privilege; service_role reads and writes; RLS is on", async () => {
    for (const role of ["anon", "authenticated"]) for (const p of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
      const r = await db.query<{ ok: boolean }>(`SELECT has_table_privilege('${role}', 'public.job_board_long_open', '${p}') AS ok`);
      expect(r.rows[0].ok, `${role} ${p}`).toBe(false);
    }
    const s = await db.query<{ ok: boolean }>("SELECT has_table_privilege('service_role', 'public.job_board_long_open', 'INSERT') AS ok");
    expect(s.rows[0].ok).toBe(true);
    const rls = await db.query<{ r: boolean }>("SELECT relrowsecurity AS r FROM pg_class WHERE relname = 'job_board_long_open'");
    expect(rls.rows[0].r).toBe(true);
  });
  it("the CHECK refuses a Workday row and an undated row, and admits a Greenhouse one", async () => {
    await expect(db.exec("INSERT INTO public.job_board_long_open (id, source, company_token, title, posted_at) VALUES ('workday:a:1', 'workday', 'a', 'x', now())")).rejects.toThrow();
    await expect(db.exec("INSERT INTO public.job_board_long_open (id, source, company_token, title) VALUES ('greenhouse:a:2', 'greenhouse', 'a', 'x')")).rejects.toThrow();
    await db.exec("INSERT INTO public.job_board_long_open (id, source, company_token, title, posted_at) VALUES ('greenhouse:a:3', 'greenhouse', 'a', 'x', now() - interval '40 days')");
  });
  it("the migration says how to turn it off", () => {
    expect(read(`supabase/migrations/${MIGRATION}`)).toMatch(/TRUNCATE public\.job_board_long_open;/);
  });
});

describe("6. every surface asks only on an explicit opt-in", () => {
  it("the long-open action is budgeted like list", () => {
    expect(read("supabase/functions/job-board/anon-budget.ts")).toMatch(/"long-open"/);
  });
  it("/v1 asks the board for older roles only under include_long_open", () => {
    const src = read("supabase/functions/public-api/index.ts");
    const asks = [...src.matchAll(/action: "long-open"/g)].length;
    expect(asks).toBe(1);
    const at = src.indexOf('action: "long-open"');
    expect(src.slice(Math.max(0, at - 1500), at)).toMatch(/include_long_open/);
  });
  it("the MCP asks only under includeLongOpen", () => {
    const src = read("supabase/functions/agent-mcp/index.ts");
    expect([...src.matchAll(/action: "long-open"/g)].length).toBe(1);
    const at = src.indexOf('action: "long-open"');
    expect(src.slice(Math.max(0, at - 1200), at)).toMatch(/includeLongOpen/);
  });
  it("the site asks only from the employer page's own older-roles list", () => {
    const asking = walk("src").filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes("/test/") && /["']long-open["']/.test(read(f)));
    // invoke-job-board.ts only names it in the pass door's counted list, which mirrors the edge's BUDGETED_ACTIONS; it asks for nothing.
    expect(asking.sort()).toEqual(["src/components/jobs/OlderRolesStillOpen.tsx", "src/lib/invoke-job-board.ts"]);
  });
});

describe("7. the MCP's search_jobs: longOpen only on includeLongOpen, beside jobs, never in it", () => {
  let m: Awaited<ReturnType<typeof import("./helpers/keyless-mcp").bootKeylessMcp>>;
  const OLD = "greenhouse:acme:900";
  beforeAll(async () => {
    const { bootKeylessMcp } = await import("./helpers/keyless-mcp");
    m = await bootKeylessMcp();
    m.board = (body) => {
      if (body.action === "long-open") {
        return new Response(JSON.stringify({
          rows: [{ id: OLD, source: "greenhouse", token: "acme", title: "Nurse", postedAt: iso(45), ageDays: 45, applyUrl: "https://x", description: "long text", olderRole: true }],
          checkedAt: { acme: iso(1) }, basis: "Roles the employer dated 31 to 90 days ago",
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ jobs: [{ id: "greenhouse:acme:1", title: "Nurse", company: "Acme", token: "acme", companyToken: "acme" }], total: 1, hasMore: false }), { status: 200 });
    };
  });
  it("without includeLongOpen the board is never asked and no longOpen is answered", async () => {
    const before = m.boardCalls.length;
    const o = JSON.parse((await m.call({ query: "nurse", companies: "acme" }, { name: "search_jobs" })).text);
    expect(o.longOpen).toBeUndefined();
    expect(m.boardCalls.slice(before).some((b) => b.action === "long-open")).toBe(false);
  });
  it("with it and companies: a separate longOpen block, no description, and jobs holds no older role", async () => {
    const o = JSON.parse((await m.call({ query: "nurse", companies: "acme", includeLongOpen: true }, { name: "search_jobs" })).text);
    expect(o.longOpen.rows.map((r: { id: string }) => r.id)).toEqual([OLD]);
    expect(o.longOpen.rows[0].description).toBeUndefined();
    expect(o.longOpen.rows[0].ageDays).toBe(45);
    expect((o.jobs as Array<{ id: string }>).map((j) => j.id)).not.toContain(OLD);
    expect(m.boardCalls.find((b) => b.action === "long-open")?.tokens).toEqual(["acme"]);
  });
});
