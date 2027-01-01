/**
 * OUTCOMES CHECKED AGAINST THEIR OWN TABLES (analytics round 6).
 *
 * The "outcomes" view (analytics_outcomes_reconcile) puts each outcome the
 * dashboard shows beside a recount from that outcome's own table: sign-ups
 * against auth.users, purchases and Pro upgrades against the payment webhook's
 * log, apply clicks against the board's click table, tracker rows, alerts and
 * saved searches against theirs. Each row: the dashboard's number, the table's,
 * the difference (dashboard − table, always shown, 0 included) and what each
 * side counts.
 *
 *   card    a card's number recounted from its own table: a difference means the
 *           reader's answer is not what the table holds, said in red, unless the
 *           card's list is capped (list_cap) and short of the table, which is
 *           said as that. It checks the server's answer, not how the page draws
 *           it (the page's own day totals are checked in the Overview).
 *   events  what visitors' browsers recorded against the server's own rows: a
 *           difference is expected and the two bases say why.
 *
 * Its states never look alike: loading, failed (its message, Try again), not
 * on the server yet, an answer with no row, and the rows, each of which can
 * itself be "no table" or "failed".
 */
import { fmt, num, obj, rows, timeIn, type Row } from "./api";
import { Empty, Failed, Loading, Panel, Unavailable } from "./ui";

export interface ViewState { state: "loading" | "ok" | "failed" | "unavailable" | "idle"; data: unknown; error: string | null; reload: () => void }

export interface OutcomeLine {
  key: string; label: string; kind: "card" | "events";
  status: "match" | "differ" | "no_source" | "failed";
  dashboard: number | null; source: number | null; diff: number | null;
  error: string | null; dashboardBasis: string | null; sourceBasis: string | null; notes: string[];
  /** A card whose list holds at most list_cap rows, short of its table: a cap, not a reader fault. */
  capped: boolean;
}

const NOTE_LABELS: Record<string, string> = {
  events: "events",
  events_without_member: "events with no member",
  accounts_with_an_event: "accounts with a sign_up event",
  accounts_without_an_event: "accounts with no sign_up event",
  test_mode_left_out: "test-mode sessions left out",
  refunded_or_disputed_later: "refunded or disputed since",
  one_time: "one-time purchases",
  test_session_rows: "rows for Stripe test sessions",
  test_sessions: "Stripe test sessions",
  shown_in_funnel_table: "in the Funnel events list",
  list_cap: "rows the table lists at most",
  jobs_saved_card: "Jobs saved card",
  job_saved: "job_saved",
  applied_marked: "marked Applied as saved",
};

const STATUSES = ["match", "differ", "no_source", "failed"] as const;
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** The server's rows as the panel shows them; the difference is recomputed here and a disagreement with the server's is a row of its own kind. */
export function outcomeLines(data: unknown): OutcomeLine[] {
  return rows(obj(data).outcomes).map((r: Row) => {
    const dashboard = numOrNull(r.dashboard_n), source = numOrNull(r.source_n);
    const status = (STATUSES as readonly string[]).includes(String(r.status)) ? (String(r.status) as OutcomeLine["status"]) : "failed";
    const diff = dashboard !== null && source !== null ? dashboard - source : null;
    const serverDiff = numOrNull(r.diff);
    const basis = obj(r.basis), extra = obj(r.extra);
    const notes = Object.entries(extra).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${NOTE_LABELS[k] ?? k.replace(/_/g, " ")}: ${fmt(v)}`);
    // The status follows the numbers shown, never only the server's word for them.
    const shown: OutcomeLine["status"] = status === "failed" || status === "no_source" ? status : diff === null ? "failed" : diff === 0 ? "match" : "differ";
    const disagree = serverDiff !== null && diff !== null && serverDiff !== diff;
    return {
      key: String(r.key ?? ""), label: String(r.label ?? r.key ?? ""), kind: r.kind === "card" ? "card" : "events",
      status: shown, dashboard, source, diff,
      error: disagree ? `the server's difference (${fmt(serverDiff)}) is not dashboard − table` : status === "failed" ? String(r.error ?? "could not be read") : shown === "failed" ? "a number is missing" : null,
      dashboardBasis: typeof basis.dashboard === "string" ? basis.dashboard : null,
      sourceBasis: typeof basis.source === "string" ? basis.source : null,
      notes,
      capped: r.kind === "card" && numOrNull(extra.list_cap) !== null && shown === "differ" && diff !== null && diff < 0,
    };
  });
}

export function signed(n: number | null): string {
  if (n === null) return "—";
  return n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : "0";
}

/** The difference as a share of the table's count, when there is one to divide by. */
export function diffShare(l: OutcomeLine): string | null {
  if (l.diff === null || l.source === null || l.source === 0 || l.diff === 0) return null;
  const p = (l.diff / l.source) * 100;
  return `${p > 0 ? "+" : "−"}${fmt(Math.abs(p), 1)}%`;
}

const STATUS_TEXT: Record<OutcomeLine["status"], string> = { match: "equal", differ: "differ", no_source: "no table", failed: "failed" };

function StatusCell({ l }: { l: OutcomeLine }) {
  const tone = l.status === "match" ? "text-success" : l.status === "differ" ? (l.kind === "card" && !l.capped ? "text-destructive font-semibold" : "text-warning") : l.status === "failed" ? "text-destructive" : "text-muted-foreground";
  return (
    <span className={tone} data-outcome-status={l.status}>
      {STATUS_TEXT[l.status]}{l.status === "differ" && l.kind === "card" ? (l.capped ? " (the card's list is capped)" : " (a reader fault)") : ""}
      {l.error ? <span className="block text-xs text-muted-foreground break-words" data-outcome-error>{l.error}</span> : null}
    </span>
  );
}

export function OutcomesCheck({ v, tz }: { v: ViewState; tz: string }) {
  const d = obj(v.data);
  // This view is fetched on its own: its time is its own answer's, never the page's.
  const at = v.state === "ok" && d.as_of && !Number.isNaN(Date.parse(String(d.as_of))) ? new Date(String(d.as_of)) : null;
  const lines = v.state === "ok" ? outcomeLines(v.data) : [];
  const count = (s: OutcomeLine["status"], kind?: OutcomeLine["kind"]) => lines.filter((l) => l.status === s && (!kind || l.kind === kind)).length;
  const faults = lines.filter((l) => l.kind === "card" && l.status === "differ" && !l.capped);
  const cardFaults = faults.length;
  const notApplied = v.state === "failed" && /analytics_outcomes_reconcile/.test(v.error ?? "") && /could not find the function|does not exist|PGRST202/i.test(v.error ?? "");
  return (
    <Panel id="outcomes-check" title="Outcomes checked against their own tables" at={at}
      definition="Each outcome the dashboard shows, beside a recount from its own table: the dashboard's number (from its own readers, no filters, Humans only), the table's, and the difference, dashboard − table, always shown. A card row recounts a card's number from its own table: a difference means the reader's answer is not what the table holds (or, said as that, the card's list is capped). It checks the server's answer, not how the page draws it. An events row is what visitors' browsers recorded against the server's own rows: the two bases say why they can differ."
      basis={["filters don't apply", "events: Humans only", "counts only"]}>
      {v.state === "loading" || v.state === "idle" ? <Loading rows={3} /> : v.state === "unavailable" ? (
        <Unavailable view="outcomes" text="Not available yet: the server does not offer the outcomes check (analytics-dashboard 2026-12-30.1 or later). This panel fills in by itself once it does." />
      ) : notApplied ? (
        <Unavailable view="outcomes" text="Not available yet: the database does not hold analytics_outcomes_reconcile (migration 20261230160000 not applied)." />
      ) : v.state === "failed" ? <Failed error={v.error ?? "failed"} onRetry={v.reload} /> : lines.length === 0 ? (
        <Empty text="The server checked no outcome for this range." />
      ) : (
        <>
          <p className="text-sm text-foreground mb-2" role="status" data-outcomes-summary>
            {fmt(lines.length)} checked · <span className="text-success">{fmt(count("match"))} equal</span> · {fmt(count("differ"))} differ
            {cardFaults ? <span className="text-destructive font-semibold"> ({fmt(cardFaults)} on a card)</span> : null}
            {lines.some((l) => l.capped) ? <span> ({fmt(lines.filter((l) => l.capped).length)} a capped list)</span> : null}
            {count("no_source") ? <> · {fmt(count("no_source"))} with no table to recount</> : null}
            {count("failed") ? <span className="text-destructive"> · {fmt(count("failed"))} failed</span> : null}
            {d.as_of ? <span className="text-xs text-muted-foreground"> · checked {timeIn(d.as_of, tz, false)}</span> : null}
          </p>
          {cardFaults ? (
            <div role="alert" className="rounded-lg border border-destructive bg-destructive/10 p-2 text-xs text-foreground mb-2" data-outcomes-fault>
              A card's number is not what its own table holds: {faults.map((l) => `${l.label} (${signed(l.diff)})`).join(", ")}.
            </div>
          ) : null}
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-xs" data-outcomes-table>
              <caption className="sr-only">Each outcome: the dashboard's number, its own table's number, the difference, the status and what each side counts</caption>
              <thead className="bg-muted">
                <tr>
                  <th scope="col" className="px-2 py-1.5 text-left font-medium text-muted-foreground">Outcome</th>
                  <th scope="col" className="px-2 py-1.5 text-right font-medium text-muted-foreground">Dashboard</th>
                  <th scope="col" className="px-2 py-1.5 text-right font-medium text-muted-foreground">Own table</th>
                  <th scope="col" className="px-2 py-1.5 text-right font-medium text-muted-foreground">Difference</th>
                  <th scope="col" className="px-2 py-1.5 text-left font-medium text-muted-foreground">Status</th>
                  <th scope="col" className="px-2 py-1.5 text-left font-medium text-muted-foreground">What each side counts</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.key} className="border-t border-border align-top" data-outcome={l.key} data-outcome-kind={l.kind}>
                    <th scope="row" className="px-2 py-1 text-left font-medium text-foreground">
                      {l.label}<span className="block text-xs font-normal text-muted-foreground">{l.kind === "card" ? "card, recounted" : "events against rows"}</span>
                    </th>
                    <td className="px-2 py-1 text-right tabular-nums text-foreground" data-outcome-n="dashboard">{l.dashboard === null ? "—" : fmt(l.dashboard)}</td>
                    <td className="px-2 py-1 text-right tabular-nums text-foreground" data-outcome-n="source">{l.source === null ? (l.status === "no_source" ? "no table" : "—") : fmt(l.source)}</td>
                    <td className={`px-2 py-1 text-right tabular-nums ${l.diff ? "font-semibold text-foreground" : "text-muted-foreground"}`} data-outcome-n="diff">
                      {signed(l.diff)}{diffShare(l) ? <span className="block text-xs font-normal text-muted-foreground">{diffShare(l)} of the table</span> : null}
                    </td>
                    <td className="px-2 py-1"><StatusCell l={l} /></td>
                    <td className="px-2 py-1 text-muted-foreground min-w-[16rem]">
                      {l.dashboardBasis ? <span className="block"><span className="text-foreground">Dashboard:</span> {l.dashboardBasis}</span> : null}
                      {l.sourceBasis ? <span className="block"><span className="text-foreground">Table:</span> {l.sourceBasis}</span> : null}
                      {l.notes.length ? <span className="block" data-outcome-notes>{l.notes.join(" · ")}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground mt-2">Range {d.from ? timeIn(d.from, tz, false) : "—"} to {d.to ? timeIn(d.to, tz, false) : "—"}. Counts only: no address, account or payment detail is read out.{num(obj(d.summary).checked) !== lines.length && d.summary ? ` The server counted ${fmt(obj(d.summary).checked)} rows; ${fmt(lines.length)} are shown.` : ""}</p>
        </>
      )}
    </Panel>
  );
}
