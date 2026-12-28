/**
 * "WHAT CHANGED", WRITTEN FROM THE NUMBERS (no AI call). Pure, so a test
 * holds every sentence to the fixture that produced it.
 */
import { fmt, num, obj, rows, type Row } from "./api";

export interface Kpi { key: string; label: string; value: number; previous: number | null; series: number[]; good: "up" | "down"; definition: string }

export function delta(value: number, previous: number | null): number | null {
  if (previous === null || previous === 0) return null;
  return (value - previous) / previous;
}

const trackerCount = (existing: Row, statuses: string[]) =>
  rows(existing.tracker).filter((r) => statuses.includes(String(r.status))).reduce((a, r) => a + num(r.rows), 0);

/** One definition per number; the tooltip shows it and docs/user-analytics-definitions.md repeats it. */
export const DEFINITIONS: Record<string, string> = {
  visitors: "Distinct people with any event in the range: a signed-in member counts once across devices, else one browser. Bot-flagged rows excluded when Humans only is on. From analytics_events.",
  members: "Distinct signed-in members with any event in the range. From analytics_events.user_id.",
  sign_ups: "Accounts created in the range (auth.users.created_at).",
  searches: "Job board searches people ran on the site: a board_search event whose kind is search (typed words, a place or a filter; first page and Load more each count). Board loads with nothing chosen (browse) and lists other pages fill by themselves (listing: similar jobs, more at this employer) are left out unless All searches is on. Company-name suggestions while typing are never board searches. From analytics_events.",
  fits: "Check fits that returned a score (check_fit_scored).",
  saves: "Jobs saved to the tracker (job_saved).",
  applies: "Clicks out to an employer's application (apply_click).",
  interviews: "Tracker rows now at Interviewing or Offer, all time (user_applications.status).",
  mcp: "Connector calls in the range, every outcome (mcp_calls_daily).",
  errors: "Front-end errors and failed calls to our functions (error, fetch_failed) plus server errors (error_telemetry).",
};

export function kpisOf(all: Row): Kpi[] {
  const o = obj(all.overview), p = all.previous ? obj(all.previous) : null;
  const ex = obj(all.existing), pex = all.previous_existing ? obj(all.previous_existing) : null;
  const daily = rows(o.daily);
  const series = (k: string) => daily.map((d) => num(d[k]));
  const mcpDaily = rows(obj(all.agents).mcp_daily);
  const signUps = obj(ex.sign_ups);
  const prevSignUps = pex ? obj(pex.sign_ups) : null;
  const serverErrors = rows(ex.server_errors).reduce((a, r) => a + num(r.n), 0);
  const prevServerErrors = pex ? rows(pex.server_errors).reduce((a, r) => a + num(r.n), 0) : 0;
  const k = (key: string, label: string, value: number, previous: number | null, s: number[], good: "up" | "down" = "up"): Kpi =>
    ({ key, label, value, previous, series: s, good, definition: DEFINITIONS[key] });
  return [
    k("visitors", "Visitors", num(o.actors), p ? num(p.actors) : null, series("actors")),
    k("members", "Signed-in members", num(o.members), p ? num(p.members) : null, series("members")),
    k("sign_ups", "Sign-ups", num(signUps.in_range), prevSignUps ? num(prevSignUps.in_range) : null, rows(signUps.daily).map((d) => num(d.n))),
    k("searches", "Searches", num(o.searches), p ? num(p.searches) : null, series("searches")),
    k("fits", "Check fits", num(o.fits), p ? num(p.fits) : null, series("fits")),
    k("saves", "Jobs saved", num(o.saves), p ? num(p.saves) : null, series("saves")),
    k("applies", "Apply clicks", num(o.applies), p ? num(p.applies) : null, series("applies")),
    k("interviews", "Interviews + offers", trackerCount(ex, ["interviewing", "offer"]), null, []),
    k("mcp", "MCP calls", mcpDaily.reduce((a, d) => a + num(d.calls), 0), null, mcpDaily.map((d) => num(d.calls))),
    k("errors", "Errors", num(o.errors) + serverErrors, p ? num(p.errors) + prevServerErrors : null, series("errors"), "down"),
  ];
}

export interface Callout { tone: "good" | "bad" | "info"; text: string }

export function calloutsOf(all: Row): Callout[] {
  const out: Callout[] = [];
  for (const k of kpisOf(all)) {
    const d = delta(k.value, k.previous);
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
  const sources = rows(all.sources).filter((r) => r.key !== "(none)");
  const totalSrc = sources.reduce((a, r) => a + num(r.actors), 0);
  if (sources.length && totalSrc > 0) out.push({ tone: "info", text: `Most visitors came from ${String(sources[0].key)} (${Math.round((num(sources[0].actors) / totalSrc) * 100)}%).` });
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
