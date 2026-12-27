/**
 * SEEDED RANDOM ACTIVITY, SHAPED THE WAY TRACK-EVENT HANDS IT TO analytics_ingest.
 *
 * Browsers and members, signed-out and signed-in (a sign-in mid-session,
 * a sign-out later, one member on two devices), robots, cookieless tabs in
 * Europe that later say yes (Accept moves the tab's rows) or never do (a new
 * tab id every visit), sessions that start either side of midnight in New
 * York, Berlin and UTC across the US clock change, events at the very same
 * millisecond, searches with no results, later pages of one search, and
 * batches that arrive twice and out of order.
 */
import type { Row } from "./oracle";

export function prng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)],
    chance: (p: number) => next() < p,
  };
}

const hex = (n: number, len: number) => n.toString(16).padStart(len, "0");
let uid = 0;
/** Distinct, well-formed, and in a known order. */
export const mkId = (kind: number) => `${hex(kind, 8)}-${hex((++uid) & 0xffff, 4)}-4${hex(uid >> 16 & 0xfff, 3)}-8000-${hex(uid, 12)}`;

/** Session starts: around midnight in New York (04:xx-05:xx UTC), Berlin (22:xx-23:xx UTC), UTC itself, and mid-day. */
const START_TIMES = ["03:58", "04:01", "04:30", "04:59", "05:00", "05:30", "12:00", "15:45", "21:59", "22:30", "23:00", "23:55", "00:05"];
const GAPS_S = [0, 0, 0.5, 1, 3, 8, 25, 70, 200, 700, 2000];
const DAYS = ["2026-03-01", "2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05", "2026-03-06", "2026-03-07", "2026-03-08", "2026-03-09", "2026-03-10", "2026-03-11", "2026-03-12", "2026-03-13", "2026-03-14", "2026-03-15"];
const ROUTES = ["/", "/jobs", "/jobs", "/jobs/x", "/pricing", "/companies/acme", "/jobs/remote"];
const QS = ["nurse", "driver", "data analyst", "remote", "zzzz no such job", ""];
const SOURCES = ["organic", "direct", "social", "email", "ai", "referral", null] as const;
const EU = new Set(["DE", "FR", "GB"]);

export interface Generated { batches: Row[][]; users: string[] }

export function generate(seed: number): Generated {
  const r = prng(seed);
  const batches: Row[][] = [];
  const users: string[] = [];
  const nVisitors = r.int(10, 16);
  const shared: Array<{ user: string }> = [];
  for (let vi = 0; vi < nVisitors; vi++) {
    const country = r.pick(["US", "US", "CA", "IN", "DE", "FR", "GB", null] as const);
    const bot = r.chance(0.1);
    const device = bot ? "bot" : r.pick(["desktop", "mobile", "tablet"] as const);
    const eu = country !== null && EU.has(country);
    // A second device of an earlier member: signed in from its first event.
    const twin = !bot && shared.length > 0 && r.chance(0.15) ? r.pick(shared).user : null;
    const member = twin ?? (!bot && r.chance(0.45) ? mkId(9) : null);
    if (member && !twin) { users.push(member); shared.push({ user: member }); }
    const nSessions = r.int(1, 4);
    const signInAt = member && !twin ? { s: r.int(0, nSessions - 1), k: r.int(0, 6) } : null;
    const signOutSession = signInAt && r.chance(0.2) ? signInAt.s + 1 : null;
    const willAccept = eu && r.chance(0.5) ? { s: r.int(0, nSessions - 1), k: r.int(1, 5) } : null;
    let stored = eu ? null : mkId(1); // a stored id, from the first view outside Europe
    let signedIn = !!twin;
    const browser = r.pick(["Chrome", "Safari", "Firefox"]);
    let day = r.int(0, DAYS.length - 3);
    for (let si = 0; si < nSessions; si++) {
      day = Math.min(DAYS.length - 1, day + r.int(0, 4));
      const session = mkId(4);
      const source = r.pick(SOURCES);
      let tab = stored ?? mkId(5); // cookieless: a new in-memory id for this tab
      let consent: Row["consent"] = stored ? (eu ? "granted" : "automatic") : "cookieless";
      if (signOutSession === si) signedIn = false;
      let t = Date.parse(`${DAYS[day]}T${r.pick(START_TIMES)}:00.000Z`) + r.int(0, 59) * 1000;
      const nEvents = r.int(1, 14);
      let seq = 0;
      let lastSearch: { id: string; q: string; results: number } | null = null;
      const sessionRows: Row[] = [];
      const row = (name: string, extra: Partial<Row> = {}): Row => ({
        event_id: mkId(2), at: new Date(t).toISOString(), name, route: r.pick(ROUTES), element: null, target_kind: null, target_id: null,
        search_id: null, position: null, props: {}, visitor_id: tab, user_id: signedIn ? member : null, session_id: session, seq: ++seq,
        source_class: source, referrer: source === "referral" ? "https://example.org/list" : null, utm_source: source === "email" ? "newsletter" : null,
        utm_medium: null, utm_campaign: source === "email" ? r.pick(["dec", "jan"]) : null, country, language: consent === "cookieless" ? null : "en-US",
        timezone: consent === "cookieless" ? null : "America/New_York", device, browser, os: r.pick(["macOS", "Windows", "iOS"]), screen: null,
        is_bot: bot, bot_reason: bot ? "ua" : null, consent, ...extra,
      });
      sessionRows.push(row("session_start", { props: { touch: { source_class: source } } }));
      for (let k = 0; k < nEvents; k++) {
        t += Math.round(r.pick(GAPS_S) * 1000);
        if (signInAt && signInAt.s === si && signInAt.k === k && !signedIn) {
          signedIn = true;
          sessionRows.push(row(r.chance(0.6) ? "sign_up" : "sign_in", { route: "/auth" }));
          continue;
        }
        if (willAccept && willAccept.s === si && willAccept.k === k && !stored) {
          stored = mkId(1);
          const from = tab;
          tab = stored;
          consent = "granted";
          sessionRows.push(row("consent_granted", { props: { from_visitor: from } }));
          continue;
        }
        const roll = r.next();
        if (roll < 0.22) sessionRows.push(row("page_view"));
        else if (roll < 0.38) {
          const more = lastSearch && r.chance(0.25);
          const kind = r.pick(["search", "search", "search", "browse", "listing"]);
          const q = more ? lastSearch!.q : kind === "search" ? r.pick(QS) : "";
          const results = more ? r.pick([0, 5]) : r.pick([0, 0, 3, 20]);
          const id = more ? lastSearch!.id : mkId(3);
          if (!more) lastSearch = { id, q, results };
          sessionRows.push(row("board_search", { route: "/jobs", search_id: id, target_kind: "search", target_id: id,
            props: { q, location: r.pick(["", "Boston", "remote"]), kind, results, offset: more ? 20 : r.pick([0, 0, undefined]), total: results * 2 } }));
        } else if (roll < 0.46) sessionRows.push(row("result_click", { search_id: lastSearch?.id ?? null, position: r.int(1, 30), target_kind: "job", target_id: `job-${r.int(1, 9)}` }));
        else if (roll < 0.5) sessionRows.push(row("job_detail_view", { target_kind: "job", target_id: `job-${r.int(1, 9)}` }));
        else if (roll < 0.54) sessionRows.push(row(r.pick(["check_fit_scored", "check_fit_started"]), { search_id: lastSearch?.id ?? null }));
        else if (roll < 0.57) sessionRows.push(row("job_saved", { search_id: lastSearch?.id ?? null }));
        else if (roll < 0.61) sessionRows.push(row("apply_click", { search_id: lastSearch?.id ?? null, target_id: `job-${r.int(1, 9)}` }));
        else if (roll < 0.69) sessionRows.push(row("click", { element: r.pick(["button:Save", "link:Jobs", "button:Apply"]) }));
        else if (roll < 0.71) sessionRows.push(row(r.pick(["rage_click", "dead_click"]), { element: r.pick(["button:Save", "div:card"]) }));
        else if (roll < 0.73) sessionRows.push(row("error", { props: { message: r.pick(["boom", "x is undefined"]) } }));
        else if (roll < 0.75) sessionRows.push(row(r.pick(["fetch_failed", "slow_fetch"]), { props: { fn: r.pick(["job-board", "check-fit"]), status: r.pick([500, 502, 0]) } }));
        else if (roll < 0.79) sessionRows.push(row("web_vital", { props: { metric: r.pick(["LCP", "CLS"]), value: r.int(1, 40000) / 10 } }));
        else if (roll < 0.83) sessionRows.push(row(r.pick(["scroll_depth", "tab_hidden", "hover"]), { props: { pct: 50 } }));
        else if (roll < 0.86) sessionRows.push(row(r.pick(["filter_set", "search_suggestion", "filter_removed"]), { element: r.pick(["remote", "salary", "nurse jobs"]) }));
        else if (roll < 0.88) sessionRows.push(row("page_leave"));
        else sessionRows.push(row("page_view", { route: "/jobs" }));
      }
      // Batches: a run of the session's rows under one basis and visitor, as the client sends them.
      let i = 0;
      while (i < sessionRows.length) {
        const first = sessionRows[i];
        const b: Row[] = [];
        const size = r.int(1, 8);
        while (i < sessionRows.length && b.length < size && sessionRows[i].visitor_id === first.visitor_id && sessionRows[i].consent === first.consent) b.push(sessionRows[i++]);
        // The batch carries the member the request's token names: its last event's.
        const u = b[b.length - 1].user_id;
        batches.push(b.map((e) => ({ ...e, user_id: u })));
      }
    }
  }
  // Resends and a shuffled arrival order.
  const resent = batches.filter(() => r.chance(0.15)).map((b) => b.map((e) => ({ ...e, props: { ...e.props } })));
  const all = [...batches, ...resent];
  for (let i = all.length - 1; i > 0; i--) {
    if (!r.chance(0.35)) continue;
    const j = r.int(Math.max(0, i - 6), i);
    [all[i], all[j]] = [all[j], all[i]];
  }
  return { batches: all, users };
}
