/**
 * WHERE VISITORS COME FROM AND WHAT THEY DO (get-found round 41).
 *
 * The "get_found" view (analytics_get_found, migration 20261231040000) over
 * its own window, the last 7 or the last 28 days to the moment it was asked
 * (never the page's range, so the weekly report and this panel can be read
 * side by side). The unit is a visit, counted once:
 *
 *   by where it came from   search engines, AI assistants, social, partner
 *                           sites (job-widget links), shared links, email,
 *                           paid, other sites, direct, and the referring hosts
 *   by the page it landed on  home, the board, postings, company, field,
 *                           field × city, city, hubs, studies, alert pages
 *   per row                 visits, people, then the visits in which a search,
 *                           an alert sign-up, a confirmed alert, a share, an
 *                           apply click and an account sign-up happened
 *
 * Round 42 (migration 20261231050000): a landing-page row opens its top
 * landing paths (by_path: up to 15, most visits first, then one row for the
 * rest), counted on the same visits, so a family's paths add up to its row.
 * A path is a page, never a person: no query string, every posting
 * /jobs/posting/:id, every company /jobs/company/:company.
 *
 * Round 43 (migration 20261231060000, analytics-dashboard 2026-12-31.2): a
 * second panel, "This week against the week before" (the get_found_week view):
 * the 7 days to the moment it was asked against the 7 before them, per source
 * group and per landing family, on the same visit-once basis; the change is a
 * count, with a percent only when the week before had at least 20 (min_base);
 * and the referring hosts new this week (host only, none of the 28 days before
 * this week came from it).
 *
 * Beside them: what no visit of the window owns (unattributed), and the
 * alerts table's own count, which holds every sign-up whether or not the
 * browser recorded it. Every row the server knows is shown, zeros included:
 * a 0 is a count, "not available" is a view or a migration that is not live.
 */
import { useState } from "react";
import { fmt, obj, pct, rows, timeIn, type Query, type Row } from "./api";
import { DataTable, Empty, Failed, Loading, Panel, StatValue, Unavailable, type Column } from "./ui";

export interface ViewState { state: "loading" | "ok" | "failed" | "unavailable" | "idle"; data: unknown; error: string | null; reload: () => void }

/** The two windows the panel and the weekly report read. */
export const GET_FOUND_WINDOWS = [7, 28] as const;
export type GetFoundWindow = (typeof GET_FOUND_WINDOWS)[number];

/** The window's query: the last `days` days to `toMs`, with the page's filters (bots left out unless the page says otherwise). */
export function getFoundQuery(q: Query, days: GetFoundWindow, toMs: number): Query {
  return { from: new Date(toMs - days * 86_400_000).toISOString(), to: new Date(toMs).toISOString(), filter: q.filter };
}

const STAGES: Array<{ key: string; label: string; def: string }> = [
  { key: "searched", label: "Searched", def: "visits with a board search the visitor ran" },
  { key: "alert_signups", label: "Alert sign-ups", def: "visits in which the server accepted a job-alert sign-up" },
  { key: "alert_confirmed", label: "Confirmed", def: "of those, visits whose sign-up a confirmation in the same browser followed" },
  { key: "shared", label: "Shared", def: "visits with a Copy link, Share or Email it; whatever page it was made on; a share is recorded on postings, and on other pages once their share control records" },
  { key: "applied", label: "Apply clicks", def: "visits with a click out to an employer's application" },
  { key: "signed_up", label: "Account sign-ups", def: "visits with an account sign-up" },
];

const stageCols = (): Column[] => [
  { key: "visits", label: "Visits", numeric: true },
  { key: "people", label: "People", numeric: true },
  ...STAGES.map((s) => ({ key: s.key, label: s.label, numeric: true })),
  { key: "signup_rate", label: "Sign-ups ÷ visits", numeric: true, render: (r: Row) => pct(r.alert_signups, r.visits) },
  { key: "confirm_rate", label: "Confirmed ÷ sign-ups", numeric: true, render: (r: Row) => pct(r.alert_confirmed, r.alert_signups) },
];

export function notApplied(error: string | null): boolean {
  return /analytics_get_found/.test(error ?? "") && /could not find the function|does not exist|PGRST202/i.test(error ?? "");
}

/** A by_path row's page as the owner reads it: the rest row says how many pages it folds. */
export function pathLabel(r: Row): string {
  if (r.rest === true) return `${fmt(r.paths)} other ${r.paths === 1 ? "page" : "pages"}`;
  return typeof r.path === "string" && r.path ? r.path : "(not recorded)";
}

/** One family's rows of by_path, in the server's order (most visits first, the rest last). */
export function pathsOf(byPath: unknown, family: string): Row[] {
  return rows(byPath).filter((r) => r.family === family);
}

export function GetFound({ v, days, onDays, tz, q }: { v: ViewState; days: GetFoundWindow; onDays: (d: GetFoundWindow) => void; tz: string; q: Query }) {
  const [open, setOpen] = useState<string | null>(null);
  const d = obj(v.data);
  const hasPaths = Array.isArray(d.by_path);
  const perFamily = typeof d.paths_per_family === "number" ? d.paths_per_family : 15;
  const pathCounts = obj(d.path_counts);
  const totals = obj(d.totals);
  const range = obj(d.range);
  const at = v.state === "ok" && d.as_of && !Number.isNaN(Date.parse(String(d.as_of))) ? new Date(String(d.as_of)) : null;
  const hosts = rows(d.by_host);
  const hostCount = typeof d.hosts === "number" ? d.hosts : hosts.length;
  const un = obj(d.unattributed);
  const alerts = obj(d.alerts_table);
  const families = rows(d.by_family);
  const familyLabel = Object.fromEntries(families.map((f) => [String(f.key), String(f.label ?? f.key)]));
  const visits = typeof totals.visits === "number" ? totals.visits : null;
  const picker = (
    <div role="group" aria-label="Window" className="inline-flex rounded-md border border-border overflow-hidden" data-gf-window>
      {GET_FOUND_WINDOWS.map((n) => (
        <button key={n} type="button" aria-pressed={days === n} onClick={() => onDays(n)}
          className={`h-7 px-2 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${days === n ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted"}`}>
          {n} days
        </button>
      ))}
    </div>
  );
  return (
    <Panel id="get-found" title="Where visitors come from and what they do" at={at} actions={picker}
      definition={`Each visit counted once, under where it came from and the page it landed on (its first session_start in the window; a visit begun earlier belongs to its own window). Per row: visits, people (a member, else a browser; one person can make several visits), then the visits in which each step happened: ${STAGES.map((s) => `${s.label.toLowerCase()} (${s.def})`).join("; ")}. A confirmation goes to the latest sign-up before it in the same browser, so it is never counted twice. The dashboard's filters apply; bots are left out unless Humans only is off.`}
      basis={["own window: last 7 or 28 days", "a visit counted once", q.filter.humans_only === false ? "bots included" : "Humans only"]}>
      {v.state === "loading" || v.state === "idle" ? <Loading rows={4} /> : v.state === "unavailable" ? (
        <Unavailable view="get_found" text="Not available yet: the server does not offer this view (analytics-dashboard 2026-12-31.1 or later). This panel fills in by itself once it does." />
      ) : notApplied(v.error) ? (
        <Unavailable view="get_found" text="Not available yet: the database does not hold analytics_get_found (migration 20261231040000 not applied)." />
      ) : v.state === "failed" ? <Failed error={v.error ?? "failed"} onRetry={v.reload} /> : (
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground" data-gf-range>
            {timeIn(range.from, tz, false)} to {timeIn(range.to, tz, false)}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2" data-gf-totals>
            {[{ key: "visits", label: "Visits" }, { key: "people", label: "People" }, ...STAGES].map((s) => (
              <div key={s.key} className="rounded-lg border border-border p-2" data-gf-total={s.key}>
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <StatValue value={typeof totals[s.key] === "number" ? (totals[s.key] as number) : null} state={typeof totals[s.key] === "number" ? "ok" : "absent"} className="text-lg" />
              </div>
            ))}
          </div>
          {visits === 0 ? <Empty text="No visit began in this window: every visit row below is 0." /> : null}
          {d.segmented === true ? <p className="text-xs text-muted-foreground" data-gf-segmented>The dashboard's filters are read on each visit's first page: a confirmation made from the mail, or a step after a reload, stays with its visit.</p> : null}
          {obj(d.shares_recorded).page_share === false ? <p className="text-xs text-muted-foreground" data-gf-shares-note>Shared counts shares made on postings only: no other page recorded a share in this window (their share control is not recording yet), in every row alike.</p> : null}
          <section aria-label="By where they came from">
            <h4 className="text-xs font-semibold text-foreground mb-1">By where they came from</h4>
            <DataTable name="get_found_by_group" data={rows(d.by_group)} filterable={false}
              columns={[{ key: "label", label: "Source" }, ...stageCols()]} caption="Visits by where they came from, and what each did" />
          </section>
          <section aria-label="By the page they landed on">
            <h4 className="text-xs font-semibold text-foreground mb-1">By the page they landed on</h4>
            <DataTable name="get_found_by_family" data={families} filterable={false}
              columns={[{
                key: "label", label: "Landing page",
                render: (r: Row) => hasPaths && typeof r.visits === "number" && r.visits > 0 ? (
                  <button type="button" aria-expanded={open === String(r.key)} data-gf-family-open={String(r.key)}
                    onClick={() => setOpen(open === String(r.key) ? null : String(r.key))}
                    className="text-left underline decoration-dotted underline-offset-2 hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {String(r.label ?? r.key)}
                  </button>
                ) : String(r.label ?? r.key),
              }, ...stageCols()]} caption="Visits by the kind of page they landed on, and what each did" />
            {hasPaths ? (
              open && families.some((f) => String(f.key) === open) ? (
                <div className="mt-2 rounded-lg border border-border p-2" data-gf-paths={open}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <h5 className="text-xs font-semibold text-foreground">
                      Top landing pages: {familyLabel[open] ?? open}{" "}
                      <span className="font-normal text-muted-foreground" data-gf-paths-count>
                        ({typeof pathCounts[open] === "number" && (pathCounts[open] as number) > perFamily ? `the ${fmt(perFamily)} with the most visits of ${fmt(pathCounts[open])}, then the rest as one row` : (() => { const n = typeof pathCounts[open] === "number" ? (pathCounts[open] as number) : pathsOf(d.by_path, open).length; return `${fmt(n)} ${n === 1 ? "path" : "paths"}`; })()}; the rows add up to the family's row; a posting is /jobs/posting/:id, a company /jobs/company/:company; no query string is kept)
                      </span>
                    </h5>
                    <button type="button" onClick={() => setOpen(null)} className="text-xs text-muted-foreground hover:text-foreground" data-gf-paths-close>Close</button>
                  </div>
                  {pathsOf(d.by_path, open).length ? (
                    <DataTable name={`get_found_paths_${open}`} data={pathsOf(d.by_path, open)} filterable={false}
                      columns={[{ key: "path", label: "Landing path", render: pathLabel }, ...stageCols()]} caption={`Top landing paths of ${familyLabel[open] ?? open}`} />
                  ) : <Empty text="No visit landed on this kind of page in this window." />}
                </div>
              ) : <p className="text-xs text-muted-foreground mt-1" data-gf-paths-hint>Choose a landing page with visits to see its top landing paths.</p>
            ) : (
              <p className="text-xs text-muted-foreground mt-1" data-gf-paths-off>Per-page rows are not available yet: the database does not list landing paths (migration 20261231050000 not applied).</p>
            )}
          </section>
          <section aria-label="Referring sites">
            <h4 className="text-xs font-semibold text-foreground mb-1">
              Referring sites <span className="font-normal text-muted-foreground" data-gf-hosts>({hosts.length < hostCount ? `the ${fmt(hosts.length)} with the most visits of ${fmt(hostCount)}` : `${fmt(hostCount)}`}; a partner site is named by its widget's tag, (none) is no referrer)</span>
            </h4>
            {hosts.length ? (
              <DataTable name="get_found_by_host" data={hosts}
                columns={[{ key: "group_label", label: "Source" }, { key: "host", label: "Host" }, { key: "visits", label: "Visits", numeric: true }, { key: "people", label: "People", numeric: true },
                  { key: "alert_signups", label: "Alert sign-ups", numeric: true }, { key: "alert_confirmed", label: "Confirmed", numeric: true }, { key: "shared", label: "Shared", numeric: true }, { key: "applied", label: "Apply clicks", numeric: true }]} />
            ) : <Empty text="No visit in this window had a referring site or a widget tag." />}
          </section>
          <div className="grid md:grid-cols-2 gap-3">
            <section aria-label="Not in a visit of this window" className="rounded-lg border border-border p-2 text-xs" data-gf-unattributed>
              <h4 className="font-semibold text-foreground mb-1">Not in a visit of this window</h4>
              <p className="text-muted-foreground mb-1">Events, not visits: steps recorded in the window whose visit began before it, or that carry no visit id; and confirmations no sign-up in the window could be joined to (another browser, an earlier sign-up, or a visitor recorded without a stored id). The filters are read on each event's own row. Counted apart, never added to a row above.</p>
              <ul className="space-y-0.5">
                {[["searched", "Searches"], ["alert_signups", "Alert sign-ups"], ["shared", "Shares"], ["applied", "Apply clicks"], ["signed_up", "Account sign-ups"], ["confirmations", "Confirmations not joined"], ["confirmations_joined", "Confirmations joined to a sign-up above"]].map(([k, label]) => (
                  <li key={k} data-gf-un={k}>{label}: <span className="tabular-nums text-foreground">{fmt(un[k])}</span></li>
                ))}
              </ul>
            </section>
            <section aria-label="The alerts table's own count" className="rounded-lg border border-border p-2 text-xs" data-gf-alerts-table>
              <h4 className="font-semibold text-foreground mb-1">The alerts table's own count</h4>
              {alerts.available === true ? (
                <>
                  <p className="text-muted-foreground mb-1">job_alerts rows the site wrote in the window, whether or not the browser recorded the sign-up, by the page each was made on (the latest, when one address asked again for the same search, which keeps its first date), not always the page the visit landed on. The dashboard's filters do not apply. A browser can record a sign-up the server answered without writing a row (a daily cap, a suppressed address).</p>
                  <p data-gf-alerts-totals>Created <span className="tabular-nums text-foreground">{fmt(alerts.created)}</span>, of them confirmed since <span className="tabular-nums text-foreground">{fmt(alerts.created_then_confirmed)}</span> ({pct(alerts.created_then_confirmed, alerts.created)}); confirmed in the window <span className="tabular-nums text-foreground">{fmt(alerts.confirmed_in_range)}</span>{typeof alerts.agent_created === "number" ? <>; made through an assistant's connector, apart: <span className="tabular-nums text-foreground">{fmt(alerts.agent_created)}</span></> : null}</p>
                  {rows(alerts.by_page_family).length ? (
                    <ul className="mt-1 space-y-0.5" data-gf-alerts-pages>
                      {rows(alerts.by_page_family).map((r) => (
                        <li key={String(r.family)}>{familyLabel[String(r.family)] ?? String(r.family)}: {fmt(r.created)} created, {fmt(r.created_then_confirmed)} confirmed</li>
                      ))}
                    </ul>
                  ) : null}
                </>
              ) : <p className="text-muted-foreground" data-gf-alerts-off>Not read: {String(alerts.reason ?? "the server did not say")}.</p>}
            </section>
          </div>
          {rows(d.alert_surfaces).length ? (
            <p className="text-xs text-muted-foreground" data-gf-surfaces>
              Alert sign-ups by the box they came from (visits, all of the window's): {rows(d.alert_surfaces).map((r) => `${String(r.surface)} ${fmt(r.visits)}`).join(" · ")}
            </p>
          ) : null}
        </div>
      )}
    </Panel>
  );
}

// ── Round 43: this week against the week before ─────────────────────────────

/** The week panel's query: the 7 days to `toMs` (the server reads only its end), with the page's filters. */
export function getFoundWeekQuery(q: Query, toMs: number): Query {
  return { from: new Date(toMs - 7 * 86_400_000).toISOString(), to: new Date(toMs).toISOString(), filter: q.filter };
}

/**
 * One compared number as the owner reads it: the change as a count, and a
 * percent only when the server gave one (it gives none on a base under
 * min_base). "+3", "−12 (−8.5%)", "0".
 */
export function changeLabel(c: unknown): string {
  const x = obj(c);
  if (typeof x.change !== "number") return "—";
  const sign = x.change > 0 ? "+" : x.change < 0 ? "−" : "";
  const count = `${sign}${fmt(Math.abs(x.change))}`;
  if (typeof x.pct !== "number") return count;
  return `${count} (${x.pct > 0 ? "+" : x.pct < 0 ? "−" : ""}${fmt(Math.abs(x.pct), 1)}%)`;
}

const WEEK_STAGES: Array<{ key: string; label: string }> = [
  { key: "visits", label: "Visits" }, { key: "alert_signups", label: "Alert sign-ups" }, { key: "applied", label: "Apply clicks" },
];

/** A compared row flattened for the table: per stage, this week, the week before and the change. */
export function weekRow(r: Row): Row {
  const out: Row = { key: r.key, label: r.label ?? r.key };
  for (const s of WEEK_STAGES) {
    const c = obj(r[s.key]);
    out[`${s.key}_this`] = typeof c.this === "number" ? c.this : null;
    out[`${s.key}_prev`] = typeof c.prev === "number" ? c.prev : null;
    out[`${s.key}_change`] = changeLabel(c);
  }
  return out;
}

const weekCols = (first: string): Column[] => [
  { key: "label", label: first },
  ...WEEK_STAGES.flatMap((s) => [
    { key: `${s.key}_this`, label: `${s.label}, this week`, numeric: true },
    { key: `${s.key}_prev`, label: "the week before", numeric: true },
    { key: `${s.key}_change`, label: "change", numeric: true, render: (r: Row) => String(r[`${s.key}_change`] ?? "—") },
  ]),
];

export function weekNotApplied(error: string | null): boolean {
  return /analytics_get_found_week/.test(error ?? "") && /could not find the function|does not exist|PGRST202/i.test(error ?? "");
}

export function GetFoundWeek({ v, tz }: { v: ViewState; tz: string }) {
  const d = obj(v.data);
  const tw = obj(d.this_week);
  const wb = obj(d.week_before);
  const totals = obj(d.totals);
  const min = typeof d.min_base === "number" ? d.min_base : 20;
  const hosts = rows(d.new_hosts);
  const hostCount = typeof d.new_hosts_count === "number" ? d.new_hosts_count : null;
  const hostRows = typeof d.new_host_rows === "number" ? d.new_host_rows : hosts.length;
  const at = v.state === "ok" && d.as_of && !Number.isNaN(Date.parse(String(d.as_of))) ? new Date(String(d.as_of)) : null;
  return (
    <Panel id="get-found-week" title="This week against the week before" at={at}
      definition={`The last 7 days to the moment it was asked against the 7 before them, each read exactly as the panel above reads a window: a visit counted once, in the window its first page falls in (the two windows touch and never overlap), with the dashboard's filters. The change is a count; a percent is given only when the week before had at least ${fmt(min)}, never on a smaller base. A sign-up late in this week may be confirmed after it ends. New referring sites: the referrer's host only (never a page or a query), for this week's visits from a host no visit of the 28 days before this week came from.`}
      basis={["this 7 days vs the 7 before", "a visit counted once", `a percent only on a base of ${fmt(min)}+`]}>
      {v.state === "loading" || v.state === "idle" ? <Loading rows={3} /> : v.state === "unavailable" ? (
        <Unavailable view="get_found_week" text="Not available yet: the server does not offer this view (analytics-dashboard 2026-12-31.2 or later). This panel fills in by itself once it does." />
      ) : weekNotApplied(v.error) ? (
        <Unavailable view="get_found_week" text="Not available yet: the database does not hold analytics_get_found_week (migration 20261231060000 not applied)." />
      ) : v.state === "failed" ? <Failed error={v.error ?? "failed"} onRetry={v.reload} /> : (
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground" data-gfw-range>
            This week {timeIn(tw.from, tz, false)} to {timeIn(tw.to, tz, false)}; the week before {timeIn(wb.from, tz, false)} to {timeIn(wb.to, tz, false)}
          </p>
          <ul className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs" data-gfw-totals>
            {[{ key: "visits", label: "Visits" }, { key: "people", label: "People" }, { key: "alert_signups", label: "Alert sign-ups" }, { key: "applied", label: "Apply clicks" }].map((s) => {
              const c = obj(totals[s.key]);
              return (
                <li key={s.key} className="rounded-lg border border-border p-2" data-gfw-total={s.key}>
                  <p className="text-muted-foreground">{s.label}</p>
                  <p className="tabular-nums text-foreground">{fmt(c.this)} <span className="text-muted-foreground">vs {fmt(c.prev)}</span> · {changeLabel(c)}</p>
                </li>
              );
            })}
          </ul>
          <section aria-label="This week by where they came from">
            <h4 className="text-xs font-semibold text-foreground mb-1">By where they came from</h4>
            <DataTable name="get_found_week_by_group" data={rows(d.by_group).map(weekRow)} filterable={false} columns={weekCols("Source")}
              caption="Visits, alert sign-ups and apply clicks by where they came from, this week against the week before" />
          </section>
          <section aria-label="This week by the page they landed on">
            <h4 className="text-xs font-semibold text-foreground mb-1">By the page they landed on</h4>
            <DataTable name="get_found_week_by_family" data={rows(d.by_family).map(weekRow)} filterable={false} columns={weekCols("Landing page")}
              caption="Visits, alert sign-ups and apply clicks by the kind of page they landed on, this week against the week before" />
          </section>
          <section aria-label="New referring sites this week">
            <h4 className="text-xs font-semibold text-foreground mb-1">
              New referring sites this week{" "}
              <span className="font-normal text-muted-foreground" data-gfw-hosts>
                ({hostCount === null ? "—" : `${fmt(hostCount)} ${hostCount === 1 ? "host" : "hosts"}`}{hosts.length < hostRows ? `; the ${fmt(hosts.length)} rows with the most visits of ${fmt(hostRows)}` : ""}; host only; none of the 28 days before this week came from it)
              </span>
            </h4>
            {hosts.length ? (
              <DataTable name="get_found_week_new_hosts" data={hosts} filterable={false}
                columns={[{ key: "host", label: "Host" }, { key: "group_label", label: "Source" }, { key: "visits", label: "Visits this week", numeric: true }]} />
            ) : <Empty text="No referring site this week is new: every one was seen in the 28 days before." />}
          </section>
        </div>
      )}
    </Panel>
  );
}
