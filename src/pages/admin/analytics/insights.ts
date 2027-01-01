/**
 * "WHAT CHANGED", WRITTEN FROM THE NUMBERS (no AI call). Pure, so a test
 * holds every sentence to the fixture that produced it.
 */
import { fmt, num, obj, partOf, rows, type PartState, type Row } from "./api";
import { fillDays } from "./series";
import { zoneDays, type Range } from "./range";

export type PartStatus = "ok" | "failed" | "absent";

export interface Kpi {
  key: string; label: string;
  /** null when its part failed or was not sent: shown as "failed" or "no data", never as 0. */
  value: number | null;
  /** null when there is nothing to compare with (compare off, failed, not comparable). */
  previous: number | null;
  series: number[];
  /** The days the sparkline is laid on: the owner's zone, UTC (the source groups by UTC day), or none. */
  seriesBasis: "zone" | "utc" | null;
  /** R6-02: the zone the server counted the days in, when the server names one (sign-ups: the owner's, whatever zone the page shows). */
  seriesZone?: string;
  good: "up" | "down"; definition: string;
  /** The "all" part the number comes from, and its state. */
  part: string; state: PartStatus; error?: string;
  /** Whether the global filters narrow this number ("filtered") or the source cannot be filtered. */
  filtered: boolean;
  /** "all time" for a number that ignores the range. */
  scope: "range" | "all time";
  compare: "ok" | "failed" | "absent" | "off" | "n/a"; compareError?: string;
}

export function delta(value: number | null, previous: number | null): number | null {
  if (value === null || previous === null || previous === 0) return null;
  return (value - previous) / previous;
}

const trackerCount = (existing: Row, statuses: string[]) =>
  rows(existing.tracker).filter((r) => statuses.includes(String(r.status))).reduce((a, r) => a + num(r.rows), 0);

/** One definition per number; the tooltip shows it and docs/user-analytics-definitions.md repeats it. */
export const DEFINITIONS: Record<string, string> = {
  visitors: "Distinct people with any event in the range: a signed-in member counts once across devices, else one browser. Bot-flagged rows excluded when Humans only is on. The sparkline is distinct people per day, so its days do not add up to the total. From analytics_events.",
  members: "Distinct signed-in members with any event in the range. From analytics_events.user_id.",
  sessions: "Distinct visits (session ids) with any event in the range. From analytics_events.",
  page_views: "page_view events in the range. From analytics_events.",
  sign_ups: "Accounts created in the range (auth.users.created_at). The global filters do not apply: an account row has no source, country or device. Sparkline days are the owner's (America/New_York), as the server counts them; an older server's are UTC.",
  searches: "Job board searches people ran on the site: a board_search event whose kind is search (typed words, a place or a filter; first page and Load more each count). Board loads with nothing chosen (browse) and lists other pages fill by themselves (listing: similar jobs, more at this employer) are left out unless All searches is on. Company-name suggestions while typing are never board searches. From analytics_events.",
  fits: "Check fits that returned a score (check_fit_scored).",
  saves: "Jobs saved to the tracker (job_saved).",
  applies: "Clicks out to an employer's application (apply_click).",
  interviews: "Tracker rows now at Interviewing or Offer, all time (user_applications.status). Ignores the range and the filters.",
  mcp: "Connector calls in the range, every outcome (mcp_calls_daily, whole UTC days the range touches). The global filters do not apply.",
  errors: "Front-end errors and failed calls to our functions seen in visitors' browsers (error, fetch_failed events). From analytics_events, filtered like every event.",
  server_errors: "Errors our edge functions logged (error_telemetry). The global filters do not apply.",
};

export interface Previous { overview?: unknown; existing?: unknown; errors?: Record<string, string>; off?: boolean }

/**
 * The KPI tiles. `prev` is the like-for-like comparison period
 * (range.ts comparisonRange) the page reads itself; without it the "all"
 * answer's own previous/previous_existing parts are used.
 */
/**
 * `days.tz` and `days.range` (R6-02, review M-3): a series the server counts in
 * another zone than the page's (sign-ups: the owner's days) is laid on that
 * zone's own days of the range, never on the page zone's list.
 */
export function kpisOf(all: Row, prev?: Previous, days?: { zone?: string[]; utc?: string[]; tz?: string; range?: Range }): Kpi[] {
  const ov = partOf(all, "overview"), ex = partOf(all, "existing"), ag = partOf(all, "agents");
  const o = ov.state === "ok" ? obj(ov.data) : null;
  const e = ex.state === "ok" ? obj(ex.data) : null;
  const a = ag.state === "ok" ? obj(ag.data) : null;
  const pv = prev ? (prev.errors?.overview ? { state: "failed" as const, error: prev.errors.overview } : prev.overview ? { state: "ok" as const, data: prev.overview } : { state: "absent" as const }) : partOf(all, "previous");
  const pe = prev ? (prev.errors?.existing ? { state: "failed" as const, error: prev.errors.existing } : prev.existing ? { state: "ok" as const, data: prev.existing } : { state: "absent" as const }) : partOf(all, "previous_existing");
  const p = pv.state === "ok" ? obj(pv.data) : null;
  const pex = pe.state === "ok" ? obj(pe.data) : null;
  const fillZone = (data: Row[], key: string) => (days?.zone ? fillDays(data, days.zone, [key]).rows : data).map((d) => num(d[key]));
  const fillIn = (tz: string, data: Row[], key: string) =>
    days?.range && days.tz && days.tz !== tz ? fillDays(data, zoneDays(days.range, tz), [key]).rows.map((d) => num(d[key])) : fillZone(data, key);
  const fillUtc = (data: Row[], key: string) => (days?.utc ? fillDays(data, days.utc, [key]).rows : data).map((d) => num(d[key]));
  const daily = o ? rows(o.daily) : [];
  const field = (src: Row | null, k: string): number | null => (src && src[k] !== undefined && src[k] !== null ? num(src[k]) : null);
  const st = (s: PartState): { state: PartStatus; error?: string } => (s.state === "failed" ? { state: "failed", error: s.error } : { state: s.state });
  const cmp = (s: PartState): Pick<Kpi, "compare" | "compareError"> =>
    prev?.off ? { compare: "off" } : s.state === "failed" ? { compare: "failed", compareError: s.error } : { compare: s.state };

  const fromOverview = (key: string, label: string, k: string, good: "up" | "down" = "up", seriesKey: string | null = k): Kpi => ({
    key, label, value: field(o, k), previous: field(p, k), series: seriesKey ? fillZone(daily, seriesKey) : [], seriesBasis: seriesKey ? "zone" : null,
    good, definition: DEFINITIONS[key], part: "overview", ...st(ov), filtered: true, scope: "range", ...cmp(pv),
  });
  const signUps = e ? obj(e.sign_ups) : null;
  // R6-02: v2 counts sign-ups per owner's day and says so (sign_ups.tz); v1 counted UTC days and named no zone.
  const signUpZone = signUps && typeof signUps.tz === "string" ? signUps.tz : null;
  const prevSignUps = pex ? obj(pex.sign_ups) : null;
  const serverErrors = e && Array.isArray(e.server_errors) ? rows(e.server_errors).reduce((acc, r) => acc + num(r.n), 0) : null;
  const prevServerErrors = pex && Array.isArray(pex.server_errors) ? rows(pex.server_errors).reduce((acc, r) => acc + num(r.n), 0) : null;
  const mcpDaily = a && Array.isArray(a.mcp_daily) ? rows(a.mcp_daily) : null;
  return [
    fromOverview("visitors", "Visitors", "actors"),
    fromOverview("members", "Signed-in members", "members"),
    fromOverview("sessions", "Visits", "sessions", "up", null),
    fromOverview("page_views", "Page views", "page_views"),
    fromOverview("searches", "Searches", "searches"),
    fromOverview("fits", "Check fits", "fits"),
    fromOverview("saves", "Jobs saved", "saves"),
    fromOverview("applies", "Apply clicks", "applies"),
    { key: "sign_ups", label: "Sign-ups", value: signUps && signUps.in_range !== undefined ? num(signUps.in_range) : null, previous: prevSignUps && prevSignUps.in_range !== undefined ? num(prevSignUps.in_range) : null,
      series: signUps ? (signUpZone ? fillIn(signUpZone, rows(signUps.daily), "n") : fillUtc(rows(signUps.daily), "n")) : [], seriesBasis: signUpZone ? "zone" : "utc",
      ...(signUpZone ? { seriesZone: signUpZone } : {}), good: "up", definition: DEFINITIONS.sign_ups, part: "existing", ...st(ex), filtered: false, scope: "range", ...cmp(pe) },
    { key: "interviews", label: "Interviews + offers", value: e && Array.isArray(e.tracker) ? trackerCount(e, ["interviewing", "offer"]) : null, previous: null, series: [], seriesBasis: null,
      good: "up", definition: DEFINITIONS.interviews, part: "existing", ...st(ex), filtered: false, scope: "all time", compare: "n/a" },
    { key: "mcp", label: "MCP calls", value: mcpDaily ? mcpDaily.reduce((acc, d) => acc + num(d.calls), 0) : null, previous: null, series: mcpDaily ? fillUtc(mcpDaily, "calls") : [], seriesBasis: "utc",
      good: "up", definition: DEFINITIONS.mcp, part: "agents", ...st(ag), filtered: false, scope: "range", compare: "n/a" },
    fromOverview("errors", "Front-end errors", "errors", "down"),
    { key: "server_errors", label: "Server errors", value: serverErrors, previous: prevServerErrors, series: [], seriesBasis: null, good: "down", definition: DEFINITIONS.server_errors,
      part: "existing", ...st(ex), filtered: false, scope: "range", ...cmp(pe) },
  ];
}

export interface Callout { tone: "good" | "bad" | "info"; text: string }

export function calloutsOf(all: Row, prev?: Previous): Callout[] {
  const out: Callout[] = [];
  for (const k of kpisOf(all, prev)) {
    const d = delta(k.value, k.previous);
    if (k.value === null) continue;
    if (d === null || Math.abs(d) < 0.2 || Math.abs(k.value - (k.previous ?? 0)) < 5) continue;
    const rose = d > 0;
    const good = (rose && k.good === "up") || (!rose && k.good === "down");
    out.push({ tone: good ? "good" : "bad", text: `${k.label} ${rose ? "rose" : "fell"} ${Math.abs(Math.round(d * 100))}% (${fmt(k.value)} against ${fmt(k.previous)} the period before).` });
  }
  const board = obj(obj(all.searches).board);
  const zero = rows(board.zero_terms).filter((r) => String(r.q ?? "").trim());
  if (zero.length) {
    const top = zero.slice(0, 3).map((r) => `“${String(r.q)}”${r.location ? ` in ${String(r.location)}` : ""} (${fmt(r.n)})`).join(", ");
    out.push({ tone: "bad", text: `Searches that found no job: ${top}.` });
  }
  const demand = rows(obj(all.insights).demand);
  if (demand.length) {
    const d = demand[0];
    out.push({ tone: "info", text: `Most under-supplied search: “${String(d.q)}”: ${fmt(d.searches)} searches for a median of ${fmt(d.supply)} matching jobs.` });
  }
  const funnel = rows(all.funnel);
  let worst: { from: string; to: string; keep: number } | null = null;
  for (let i = 1; i < funnel.length; i++) {
    const a = num(funnel[i - 1].actors), b = num(funnel[i].actors);
    if (a <= 0) continue;
    const keep = b / a;
    if (!worst || keep < worst.keep) worst = { from: String(funnel[i - 1].step), to: String(funnel[i].step), keep };
  }
  if (worst) out.push({ tone: worst.keep < 0.2 ? "bad" : "info", text: `Biggest funnel drop: ${worst.from} → ${worst.to} keeps ${Math.round(worst.keep * 100)}% of people.` });
  // Share of the range's distinct visitors (overview.actors), the same base as
  // the Visitors tile: a person who came twice from two sources is in both
  // rows, so the rows' sum is not a head count and is never the denominator.
  const sources = rows(all.sources).filter((r) => r.key !== "(none)");
  const visitors = num(obj(all.overview).actors);
  if (sources.length && visitors > 0) out.push({ tone: "info", text: `Most visitors came from ${String(sources[0].key)}: ${fmt(sources[0].actors)} of ${fmt(visitors)} visitors (${Math.round((num(sources[0].actors) / visitors) * 100)}%) had a visit from it.` });
  const countries = rows(all.countries).filter((r) => r.key !== "(none)");
  if (countries.length) out.push({ tone: "info", text: `Top country: ${String(countries[0].key)} with ${fmt(countries[0].actors)} visitors.` });
  const errs = rows(obj(all.health).errors);
  if (errs.length && num(errs[0].n) >= 5) out.push({ tone: "bad", text: `Most frequent front-end error: “${String(errs[0].message).slice(0, 80)}” on ${String(errs[0].route ?? "?")} (${fmt(errs[0].n)} times, ${fmt(errs[0].actors)} people).` });
  const rage = rows(all.frustration).find((r) => r.kind === "rage_click");
  if (rage) out.push({ tone: "bad", text: `Rage clicks on ${String(rage.element)} at ${String(rage.route)} (${fmt(rage.events)}).` });
  const quality = obj(all.quality);
  for (const s of rows(quality.silent)) out.push({ tone: "bad", text: `${String(s.source)} has been silent since ${String(s.last_at ?? "never")}.` });
  return out;
}
