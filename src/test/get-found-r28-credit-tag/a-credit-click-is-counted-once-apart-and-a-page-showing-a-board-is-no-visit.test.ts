/**
 * GET FOUND ROUND 28: A CREDIT CLICK IS COUNTED ONCE, APART; A PAGE SHOWING A
 * BOARD IS NO VISIT (migration 20261231070000, on round 41 + 42).
 *
 * On a fresh Supabase-shaped database (SUPABASE_DEFAULTS), rounds 41 and 42
 * applied, the fixture's visits are read by round 42's reader, then round 28
 * is applied twice and the same visits must read the same (plus the new
 * keys). Then pages showing a board (frame session_starts on /embed/jobs) are
 * added: they must change no visit count and be counted under embeds.
 *
 * The fixture, by hand:
 *   credit, general board   lands /jobs from partner.example (utm_* in the
 *                           columns), signs up for an alert; a reload sends
 *                           session_start again (one visit)
 *   credit, second-chance   lands /jobs/second-chance, utm_source=partner-sc,
 *                           no referrer (noreferrer), tags in the touch only;
 *                           clicks apply
 *   builder preview click   credit tags + utm_content=builder_preview
 *   board link              utm_medium=widget, utm_campaign=job_board_widget
 *   organic                 /jobs from a search engine, searches
 *   credit begun before the range (its reload inside is not a visit)
 *   frames (added later)    a.example x2 (one searches), b.example x1, one
 *                           with no referrer (a quiet board), a preview link
 *                           opened from claude.ai (no partner page), one bot frame
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { freshDb, one, plain, sqlOf } from "../analytics-v2-data/db";

const R41 = "20261231040000_where_visitors_come_from_and_what_they_do.sql";
const R42 = "20261231050000_each_landing_family_lists_its_top_landing_paths.sql";
const R28 = "20261231070000_a_partner_credit_click_and_a_page_showing_a_board_are_counted_apart.sql";
const FROM = "2026-12-01T00:00:00Z";
const TO = "2026-12-08T00:00:00Z";
const at = (h: number) => new Date(Date.parse(FROM) + h * 3_600_000).toISOString();
let n = 0;
const uid = () => `00000000-0000-4000-8000-${(++n).toString(16).padStart(12, "0")}`;
let sn = 0;
const sid = () => `00000000-0000-4000-9000-${(++sn).toString(16).padStart(12, "0")}`;
let vn = 0;
const vid = () => `00000000-0000-4000-a000-${(++vn).toString(16).padStart(12, "0")}`;

interface Row {
  h: number; name: string; s: string; v: string; route: string | null; cls?: string | null; bot?: boolean; props?: Record<string, unknown>;
  ref?: string | null; us?: string | null; um?: string | null; uc?: string | null;
}
interface Opts { cls?: string; ref?: string | null; tags?: Record<string, string>; inColumns?: boolean; bot?: boolean; at?: number }
let h = 1;
function visit(out: Row[], route: string, steps: string[] = [], o: Opts = {}): string {
  const s = sid();
  const v = vid();
  const t = o.at ?? (h += 0.5);
  const tags = o.tags ?? {};
  const touch = { landing: route, referrer: o.ref ?? null, source_class: o.cls ?? null, ...tags };
  const cols = o.inColumns ? { ref: o.ref ?? null, us: tags.utm_source ?? null, um: tags.utm_medium ?? null, uc: tags.utm_campaign ?? null } : {};
  out.push({ h: t, name: "session_start", s, v, route, cls: o.cls ?? null, bot: o.bot, props: { touch }, ...cols });
  steps.forEach((name, i) => out.push({ h: t + (i + 1) * 0.01, name, s, v, route, cls: o.cls ?? null, bot: o.bot, ...cols,
    props: name === "board_search" ? { kind: "search", q: "rn" } : {} }));
  return s;
}

const CREDIT = { utm_source: "widget", utm_medium: "widget", utm_campaign: "credit" };
const VISITS: Row[] = [];
const early = visit(VISITS, "/jobs", [], { cls: "referral", ref: "https://partner.example/", tags: CREDIT, inColumns: true, at: -0.5 });
VISITS.push({ h: 0.2, name: "session_start", s: early, v: vid(), route: "/jobs", cls: "referral", ref: "https://partner.example/", us: "widget", um: "widget", uc: "credit", props: {} });
const general = visit(VISITS, "/jobs", ["funnel:job_board.alert_sent_board"], { cls: "referral", ref: "https://www.partner.example/", tags: CREDIT, inColumns: true });
VISITS.push({ h: h + 0.1, name: "session_start", s: general, v: vid(), route: "/jobs", cls: "referral", ref: "https://www.partner.example/", us: "widget", um: "widget", uc: "credit", props: {} });
visit(VISITS, "/jobs/second-chance", ["apply_click"], { cls: "direct", tags: { utm_source: "partner-sc", utm_medium: "widget", utm_campaign: "credit" } });
visit(VISITS, "/jobs", [], { cls: "direct", tags: { ...CREDIT, utm_content: "builder_preview" }, inColumns: true });
visit(VISITS, "/jobs", [], { cls: "referral", ref: "https://partner.example/", tags: { utm_source: "partner.example", utm_medium: "widget", utm_campaign: "job_board_widget" }, inColumns: true });
visit(VISITS, "/jobs", ["board_search"], { cls: "organic", ref: "https://www.google.com/" });

const FRAMES: Row[] = [];
visit(FRAMES, "/embed/jobs", ["board_search"], { cls: "referral", ref: "https://a.example/", inColumns: true });
visit(FRAMES, "/embed/jobs/", [], { cls: "referral", ref: "https://a.example/", inColumns: true });
visit(FRAMES, "/Embed/jobs?host=b.example", [], { cls: "referral", ref: "https://b.example/" });
visit(FRAMES, "/embed/jobs", [], { cls: "direct" });
// The connector's preview link opened from an assistant: no partner page (review M1).
visit(FRAMES, "/embed/jobs", [], { cls: "ai", ref: "https://claude.ai/", inColumns: true });
visit(FRAMES, "/embed/jobs", [], { cls: "referral", ref: "https://c.example/", inColumns: true, bot: true });

let db: PGlite;
let seq = 0;
async function insert(rows: Row[]) {
  for (const e of rows) {
    await db.query(
      `INSERT INTO public.analytics_events (event_id, at, name, route, props, visitor_id, session_id, seq, source_class, is_bot, referrer, utm_source, utm_medium, utm_campaign)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [uid(), at(e.h), e.name, e.route, JSON.stringify(e.props ?? {}), e.v, e.s, ++seq, e.cls ?? null, e.bot ?? false, e.ref ?? null, e.us ?? null, e.um ?? null, e.uc ?? null],
    );
  }
}
const G = (filter: Record<string, unknown> = {}) =>
  one<Record<string, any>>(db, "SELECT public.analytics_get_found($1::timestamptz, $2::timestamptz, $3::jsonb, 50) AS x", [FROM, TO, JSON.stringify(filter)]);
const strip = (r: Record<string, any>) => {
  const { as_of: _a, basis: _b, partner_credit: _p, embeds: _e, ...rest } = r;
  return rest;
};

let before: Record<string, any>;
let after: Record<string, any>;
let withFrames: Record<string, any>;
beforeAll(async () => {
  db = await freshDb();
  await db.exec(sqlOf(R41));
  await db.exec(sqlOf(R42));
  await insert(VISITS);
  before = await G();
  await db.exec(sqlOf(R28));
  await db.exec(sqlOf(R28));
  after = await G();
  await insert(FRAMES);
  withFrames = await G();
}, 120_000);
afterAll(async () => { await db?.close(); });

describe("who can call it and how it is written", () => {
  it("the service role only, one argument list, SECURITY DEFINER", async () => {
    const r = plain((await db.query<{ anon: boolean; auth: boolean; svc: boolean; def: boolean }>(`
      SELECT has_function_privilege('anon', p.oid, 'EXECUTE') AS anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth,
             has_function_privilege('service_role', p.oid, 'EXECUTE') AS svc, p.prosecdef AS def
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'analytics_get_found'`)).rows);
    expect(r).toEqual([{ anon: false, auth: false, svc: true, def: true }]);
  });

  it("starts with the lovable reviewed line, only replaces, revokes by name, and splices one ledger entry after round 43 (which follows round 42)", () => {
    const sql = sqlOf(R28);
    expect(sql.split("\n")[0]).toMatch(/^-- lovable-cron-fallback-reviewed: \S/);
    expect(sql).not.toMatch(/cron\.schedule/);
    expect(sql).not.toMatch(/^\s*(DROP|ALTER|CREATE TABLE|CREATE INDEX|INSERT|UPDATE|DELETE)\b/im);
    expect(sql.match(/^CREATE (?!OR REPLACE)/gm)).toBeNull();
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.analytics_get_found(timestamp with time zone, timestamp with time zone, jsonb, integer) FROM PUBLIC, anon, authenticated;");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.analytics_get_found(timestamp with time zone, timestamp with time zone, jsonb, integer) TO service_role;");
    expect(sql).toMatch(/DO \$check\$[\s\S]*end state/);
    const text = readFileSync(resolve(__dirname, "../../../docs/deploy-ledger.json"), "utf8");
    const ledger = JSON.parse(text);
    expect(ledger.migrationOrder["20261231070000"].afterMigrations).toEqual(["20261231060000"]);
    expect(text.match(/"20261231070000": \{/g)).toHaveLength(1);
  });

  it("keeps round 42's body: the same visits read the same, plus the new keys", () => {
    expect(strip(after)).toEqual(strip(before));
    expect(after).toHaveProperty("partner_credit");
    expect(after).toHaveProperty("embeds");
  });
});

describe("the credit line's clicks", () => {
  it("are the visits tagged utm_campaign=credit, once each, inside the partner group", () => {
    const pc = withFrames.partner_credit;
    const partner = withFrames.by_group.find((g: any) => g.key === "partner");
    // general (reloaded once: still one visit) + second-chance; the early one began before the range.
    expect(pc.visits).toBe(2);
    expect(pc.people).toBe(2);
    expect(pc.alert_signups).toBe(1);
    expect(pc.applied).toBe(1);
    expect(pc.searched).toBe(0);
    // A subset of the partner row, never added to it: 2 credit + 1 preview + 1 board link.
    expect(partner.visits).toBe(4);
    expect(pc.partner_visits).toBe(partner.visits);
    expect(pc.board_link_visits).toBe(1);
    expect(pc.builder_preview_clicks).toBe(1);
    expect(pc.visits + pc.board_link_visits + pc.builder_preview_clicks).toBe(partner.visits);
    expect(withFrames.totals.visits).toBe(withFrames.by_group.reduce((a: number, g: any) => a + g.visits, 0));
  });

  it("are named by the link's source, never a host; the referring host only where the browser sent one", () => {
    const pc = withFrames.partner_credit;
    expect(pc.by_source).toEqual([
      { source: "partner-sc", visits: 1, alert_signups: 0, applied: 1 },
      { source: "widget", visits: 1, alert_signups: 1, applied: 0 },
    ]);
    expect(pc.by_referring_host).toEqual([{ host: "(none)", visits: 1 }, { host: "partner.example", visits: 1 }]);
  });

  it("follow the dashboard's filters, read on the visit's first row", async () => {
    expect((await G({ source: "organic" })).partner_credit.visits).toBe(0);
    expect((await G({ source: "direct" })).partner_credit.visits).toBe(1);
  });
});

describe("pages showing a board", () => {
  it("change no visit count", () => {
    expect(strip(withFrames)).toEqual(strip(after));
    expect(withFrames.by_path.some((p: any) => String(p.path).includes("embed"))).toBe(false);
    expect(withFrames.unattributed.searched).toBe(after.unattributed.searched);
  });

  it("are counted as frame loads with the partner sites that showed one", () => {
    expect(withFrames.embeds).toEqual({
      frame_loads: 5, browsers: 5, searches_in_frames: 1, partner_hosts: 2, no_referrer_loads: 1, not_partner_loads: 1,
      by_host: [{ host: "a.example", frame_loads: 2 }, { host: "(no referrer)", frame_loads: 1 }, { host: "(not a partner page)", frame_loads: 1 }, { host: "b.example", frame_loads: 1 }],
    });
    expect(after.embeds.frame_loads).toBe(0);
  });

  it("count bots only when Humans only is off", async () => {
    const all = await G({ humans_only: false });
    expect(all.embeds.frame_loads).toBe(6);
    expect(all.embeds.partner_hosts).toBe(3);
  });

  it("the basis says what each new key counts", () => {
    expect(withFrames.basis.partner_credit).toMatch(/utm_campaign=credit/);
    expect(withFrames.basis.embeds).toMatch(/not a visit/);
  });
});
