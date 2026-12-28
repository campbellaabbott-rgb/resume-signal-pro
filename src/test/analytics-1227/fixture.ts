/**
 * A FIXED WEEK AND A HALF OF ACTIVITY, AND EVERY KPI COMPUTED FROM IT IN
 * PLAIN JS. The days run over the US clock change (2026-03-08) and put
 * events either side of midnight in New York and Berlin, so a day boundary
 * in the wrong zone, or a DST hour, moves a count.
 */
import { addDays, dayIn } from "@/pages/admin/analytics/range";

export interface Ev {
  event_id: string; at: string; name: string; route: string | null; element: string | null; target_kind: string | null; target_id: string | null;
  search_id: string | null; position: number | null; props: Record<string, unknown>; visitor_id: string | null; user_id: string | null; session_id: string | null;
  seq: number | null; source_class: string | null; referrer: string | null; utm_source: null; utm_medium: null; utm_campaign: null; country: string | null;
  language: null; timezone: null; device: string | null; browser: string | null; os: null; screen: null; is_bot: boolean; bot_reason: string | null; consent: string;
}

const hex = (n: number, len: number) => n.toString(16).padStart(len, "0");
export const uuidOf = (kind: number, n: number) => `${hex(kind, 8)}-0000-4000-8000-${hex(n, 12)}`;

interface Person { visitor: string; user: string | null; country: string; device: string; source: string; bot: boolean }
export const PEOPLE: Person[] = [
  { visitor: uuidOf(1, 1), user: uuidOf(9, 1), country: "US", device: "desktop", source: "organic", bot: false },
  { visitor: uuidOf(1, 2), user: null, country: "US", device: "mobile", source: "direct", bot: false },
  { visitor: uuidOf(1, 3), user: uuidOf(9, 3), country: "DE", device: "desktop", source: "ai", bot: false },
  { visitor: uuidOf(1, 4), user: null, country: "GB", device: "tablet", source: "social", bot: false },
  { visitor: uuidOf(1, 5), user: null, country: "US", device: "bot", source: "direct", bot: true },
  { visitor: uuidOf(1, 6), user: null, country: "IN", device: "mobile", source: "email", bot: false },
  // A second browser of member 1: one person across two devices.
  { visitor: uuidOf(1, 7), user: uuidOf(9, 1), country: "US", device: "mobile", source: "email", bot: false },
];

/** Times chosen to sit near midnight in New York (04:xx-05:xx UTC) and Berlin (22:xx-23:xx UTC), across the clock change. */
const HOURS = ["03:30", "04:30", "05:30", "12:00", "22:30", "23:30"];
const NAMES: Array<[string, Record<string, unknown>]> = [
  ["page_view", {}],
  ["board_search", { q: "nurse", kind: "search", results: 3, total: 40 }],
  ["board_search", { kind: "browse", results: 20 }],
  ["board_search", { q: "", kind: "listing", results: 5 }],
  ["result_click", {}],
  ["check_fit_scored", { pct: 70 }],
  ["job_saved", {}],
  ["apply_click", {}],
  ["error", { message: "boom" }],
  ["fetch_failed", { fn: "job-board", status: 500 }],
  ["click", {}],
  ["sign_up", {}],
];

export function buildFixture(): Ev[] {
  const out: Ev[] = [];
  let n = 0;
  const start = "2026-03-02";
  for (let d = 0; d < 11; d++) {
    const day = addDays(start, d);
    PEOPLE.forEach((p, pi) => {
      // Not everyone every day: a person appears on days where (d + pi) % 3 != 0.
      if ((d + pi) % 3 === 0) return;
      HOURS.forEach((h, hi) => {
        if ((d + pi + hi) % 2 === 0) return;
        const [name, props] = NAMES[(d * 7 + pi * 3 + hi) % NAMES.length];
        n++;
        out.push({
          event_id: uuidOf(2, n), at: `${day}T${h}:00.000Z`, name, route: name === "page_view" ? "/jobs" : "/jobs/x", element: name === "click" ? "button:Save" : null,
          target_kind: null, target_id: null, search_id: name === "board_search" ? uuidOf(3, n) : null, position: null, props,
          visitor_id: p.visitor, user_id: p.user, session_id: uuidOf(4, pi * 100 + d), seq: n, source_class: p.source, referrer: null,
          utm_source: null, utm_medium: null, utm_campaign: null, country: p.country, language: null, timezone: null, device: p.device,
          browser: "Chrome", os: null, screen: null, is_bot: p.bot, bot_reason: p.bot ? "ua" : null, consent: p.country === "DE" || p.country === "GB" ? "cookieless" : "automatic",
        });
      });
    });
  }
  return out;
}

export interface Filter { source?: string; country?: string; device?: string; signed_in?: "yes" | "no"; humans_only?: boolean; tz?: string; all_searches?: boolean }

export function inScope(e: Ev, from: string, to: string, f: Filter): boolean {
  const t = Date.parse(e.at);
  if (t < Date.parse(from) || t >= Date.parse(to)) return false;
  if (f.source && e.source_class !== f.source) return false;
  if (f.country && e.country !== f.country.toUpperCase()) return false;
  if (f.device && e.device !== f.device) return false;
  if (f.signed_in && (f.signed_in === "yes") !== (e.user_id !== null)) return false;
  if (f.humans_only !== false && e.is_bot) return false;
  return true;
}

const isSearch = (e: Ev, f: Filter) => e.name === "board_search" && (f.all_searches === true || String(e.props.kind ?? "search") === "search");
const actor = (e: Ev) => (e.user_id ? `u:${e.user_id}` : e.visitor_id ? `v:${e.visitor_id}` : null);
const distinct = (xs: Array<string | null>) => new Set(xs.filter((x): x is string => x !== null)).size;

/** Every overview number, from the fixture, the definition in insights.ts DEFINITIONS. */
export function expectedOverview(all: Ev[], from: string, to: string, f: Filter) {
  const s = all.filter((e) => inScope(e, from, to, f));
  const tz = f.tz ?? "America/New_York";
  const count = (p: (e: Ev) => boolean) => s.filter(p).length;
  const byDay = new Map<string, Ev[]>();
  for (const e of s) {
    const d = dayIn(tz, Date.parse(e.at));
    byDay.set(d, [...(byDay.get(d) ?? []), e]);
  }
  return {
    events: s.length,
    visitors: distinct(s.map((e) => e.visitor_id)),
    members: distinct(s.map((e) => e.user_id)),
    actors: distinct(s.map(actor)),
    sessions: distinct(s.map((e) => e.session_id)),
    page_views: count((e) => e.name === "page_view"),
    searches: count((e) => isSearch(e, f)),
    clicks: count((e) => e.name === "click"),
    errors: count((e) => e.name === "error" || e.name === "fetch_failed"),
    sign_ups: count((e) => e.name === "sign_up"),
    fits: count((e) => e.name === "check_fit_scored"),
    saves: count((e) => e.name === "job_saved"),
    applies: count((e) => e.name === "apply_click"),
    daily: [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, es]) => ({
      day,
      events: es.length,
      actors: distinct(es.map(actor)),
      searches: es.filter((e) => isSearch(e, f)).length,
      applies: es.filter((e) => e.name === "apply_click").length,
    })),
  };
}
