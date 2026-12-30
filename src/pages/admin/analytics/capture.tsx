/**
 * CAPTURE HEALTH (analytics round 2): is the site recording everything?
 *
 *   Loss       sent against stored. Every batch a page sends says how many
 *              event ids it carries; the writer tallies what it was sent,
 *              kept, refused and dropped, per hour (analytics_capture).
 *              loss % = lost / sent, with every part of both shown, and the
 *              panel checks lost = sent − stored itself.
 *   Refused    batches track-event refused before the writer, by reason:
 *              "for good" (the page drops them: a loss) or "sent again" (the
 *              minute limit, a failed write: the page retries, not a loss).
 *   Lag        how long events took to arrive, and the newest arrival.
 *   Census     the build's count of interactive elements that record nothing
 *              (src/test/analytics-v2-data/census.ts, which fails the build
 *              on any): census.json, written by that test.
 *
 * Every number in one of four states that never look alike: a number (0
 * included), "no data" (the server sent nothing for it), "failed" (its
 * message) and loading.
 */
import { fmt, num, obj, partOf, rows, span, timeIn, ago, type Row } from "./api";
import { BasisChips, DataTable, Panel, StatValue, States } from "./ui";
import census from "./census.json";

export interface CensusFile {
  generated: string; files: number; elements: number; silent: number; by_kind: Record<string, number>;
  allowed: number; allowlist: Array<{ file: string; kind?: string; tag?: string; reason: string }>; valued: number; valued_files: string[]; spread: number;
}
export const CENSUS = census as CensusFile;

export const REASONS: Record<string, string> = {
  too_large: "body over 64 KB",
  not_json: "not JSON",
  bad_shape: "not an object",
  bad_ctx: "no valid context",
  no_events: "no events",
  too_many: "over 50 events",
  no_valid_event: "no valid event",
  minute_limit: "one address's minute limit",
  write_failed: "the database write failed",
};

export interface CaptureNumbers {
  sent: number; stored: number; lost: number; lossPct: number | null;
  /** lost as the server sent it, against sent − stored. */
  consistent: boolean;
  parts: Array<{ key: string; label: string; n: number }>;
  declaredShare: number | null;
}

/** The panel's numbers from the server's answer, each recomputed where it can be. */
export function captureNumbers(c: Row): CaptureNumbers {
  const sent = num(c.sent_total), stored = num(c.stored), lost = num(c.lost);
  const by = obj(c.lost_by);
  const a = obj(c.arrived);
  const parts = [
    { key: "invalid", label: "dropped by validation", n: num(by.invalid) },
    { key: "refused", label: "in batches refused for good", n: num(by.refused) },
    { key: "queue_dropped", label: "pushed out of a full queue unsent", n: num(by.queue_dropped) },
    { key: "sent_gap", label: "declared but not in the batch", n: num(by.sent_gap) },
  ];
  const partsSum = parts.reduce((s, p) => s + p.n, 0);
  return {
    sent, stored, lost,
    lossPct: c.loss_pct === null || c.loss_pct === undefined ? null : num(c.loss_pct),
    consistent: lost === sent - stored && lost === partsSum,
    parts,
    declaredShare: num(a.batches) > 0 ? num(a.declared_batches) / num(a.batches) : null,
  };
}

function Stat({ label, value, state, error, loading, sub, digits, testid }: {
  label: string; value: number | null | undefined; state: "ok" | "failed" | "absent"; error?: string; loading?: boolean; sub?: React.ReactNode; digits?: number; testid: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-3 min-w-0" data-capture={testid}>
      <span className="text-xs text-muted-foreground block truncate">{label}</span>
      <div className="mt-0.5"><StatValue value={value} state={state} error={error} loading={loading} digits={digits} className="text-xl" /></div>
      {sub && state === "ok" && !loading ? <span className="text-xs text-muted-foreground block">{sub}</span> : null}
    </div>
  );
}

export function CaptureHealth({ all, loading, at, tz, now }: { all: Row | null; loading: boolean; at: Date | null; tz: string; now: () => number }) {
  const part = partOf(all, "capture");
  const fresh = partOf(all, "freshness");
  const c = part.state === "ok" ? obj(part.data) : {};
  const f = fresh.state === "ok" ? obj(fresh.data) : {};
  const st = part.state;
  const err = part.state === "failed" ? part.error : undefined;
  const n = st === "ok" ? captureNumbers(c) : null;
  const refused = rows(c.refused);
  const lag = obj(c.lag);
  const roll = obj(f.rollup);
  const asOf = f.as_of ? Date.parse(String(f.as_of)) : now();
  const nothingSent = n !== null && n.sent === 0;
  return (
    <Panel id="capture-health" title="Capture health" at={at}
      definition="Is the site recording everything? Sent against stored: every batch a page sends says how many event ids it holds, and the writer tallies what it was sent, kept and refused, per hour. Loss % = lost ÷ sent, where sent = the pages' own counts (less events the hour cap refused, which the page sends again) + events in batches refused for good + events a full queue pushed out unsent, and lost = sent − stored."
      basis={["every caller of track-event", "robots included", "filters don't apply", "whole hours"]}>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3" data-capture-tiles>
        <Stat testid="loss" label="Loss" value={nothingSent ? null : n?.lossPct} digits={3} state={nothingSent ? "absent" : st} error={err} loading={loading}
          sub={n ? <>{fmt(n.lost)} lost of {fmt(n.sent)} sent{n.consistent ? null : <span className="text-destructive" data-capture-check="differ"> · parts do not add up</span>}</> : null} />
        <Stat testid="stored" label="Stored" value={n?.stored} state={st} error={err} loading={loading} sub={n ? <>{fmt(obj(c.arrived).recorded)} new · {fmt(obj(c.arrived).duplicate)} sent again</> : null} />
        <Stat testid="refused" label="Batches refused for good" value={st === "ok" ? num(obj(c.refused_final).batches) : null} state={st} error={err} loading={loading}
          sub={st === "ok" ? <>{fmt(obj(c.refused_final).events)} events · {fmt(obj(c.refused_retried).batches)} more sent again</> : null} />
        <Stat testid="silent" label="Silent elements (census)" value={CENSUS.silent} state="ok"
          sub={<>of {fmt(CENSUS.elements)} interactive elements in {fmt(CENSUS.files)} files, {CENSUS.generated}</>} />
      </div>
      {nothingSent && !loading ? <p className="mt-2 text-sm text-muted-foreground" data-capture-state="nothing-sent">No batch reached the writer in these hours: loss is not judged on nothing.</p> : null}

      <div className="grid lg:grid-cols-3 gap-4 mt-4">
        <div className="min-w-0">
          <h4 className="text-xs font-semibold text-foreground mb-1">Where the lost events went</h4>
          <States loading={loading} error={err ?? null} empty={st !== "ok"} emptyText="The server sent no capture tally (its function may be older than this page).">
            <ul className="text-xs space-y-0.5" data-capture-parts>
              {n?.parts.map((p) => <li key={p.key} className="flex justify-between gap-2"><span className="text-muted-foreground">{p.label}</span><span className="tabular-nums text-foreground" data-part={p.key}>{fmt(p.n)}</span></li>)}
            </ul>
            <p className="text-xs text-muted-foreground mt-2" data-capture-basis>
              {fmt(c.hours)} hour(s) of the writer's tally{c.first_hour ? `, ${timeIn(c.first_hour, tz, false)} to ${timeIn(c.last_hour, tz, false)}` : ""}.
              {" "}{n?.declaredShare === null || n?.declaredShare === undefined ? "No batch arrived." : `${fmt(n.declaredShare * 100, 1)}% of batches declared their count (pages older than this round count as what arrived).`}
              {" "}Pages report {fmt(obj(c.client).send_refused_events)} refused events of their own and {fmt(obj(c.client).retries)} send retries.
            </p>
          </States>
        </div>
        <div className="min-w-0">
          <h4 className="text-xs font-semibold text-foreground mb-1">Refused batches by reason</h4>
          <States loading={loading} error={err ?? null} empty={st !== "ok" || refused.length === 0} emptyText={st === "ok" ? "No batch was refused in these hours." : "No data."}>
            <DataTable name="capture_refused" data={refused} filterable={false} columns={[
              { key: "reason", label: "Reason", render: (r) => REASONS[String(r.reason)] ?? String(r.reason) },
              { key: "final", label: "Kind", render: (r) => (r.final ? <span className="text-destructive">lost</span> : <span className="text-muted-foreground">sent again</span>) },
              { key: "batches", label: "Batches", numeric: true }, { key: "events", label: "Events", numeric: true },
            ]} />
          </States>
        </div>
        <div className="min-w-0">
          <h4 className="text-xs font-semibold text-foreground mb-1">Freshness and lag</h4>
          <States loading={loading} error={err ?? null} empty={st !== "ok"} emptyText="No data.">
            <dl className="text-xs grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5" data-capture-lag>
              <dt className="text-muted-foreground">Arrival, median</dt><dd className="tabular-nums text-foreground" data-lag="median">{lag.median_s === null || lag.median_s === undefined ? "—" : `${fmt(lag.median_s, 1)} s`}</dd>
              <dt className="text-muted-foreground">Arrival, 90th pct</dt><dd className="tabular-nums text-foreground" data-lag="p90">{lag.p90_s === null || lag.p90_s === undefined ? "—" : `${fmt(lag.p90_s, 1)} s`}</dd>
              <dt className="text-muted-foreground">Arrived over 1 h late</dt><dd className="tabular-nums text-foreground" data-lag="late">{fmt(lag.late_1h)} of {fmt(lag.events)}</dd>
              <dt className="text-muted-foreground">Newest arrival</dt><dd className="text-foreground" data-lag="last">{c.last_received_at ? `${timeIn(c.last_received_at, tz, false)} (${ago(c.last_received_at, asOf)})` : "never"}</dd>
              <dt className="text-muted-foreground">Rollup</dt><dd className="text-foreground" data-lag="rollup">{fresh.state === "failed" ? <span className="text-destructive">failed</span> : fresh.state === "absent" ? "no data" : roll.last_rolled_at ? `${span(roll.lag_s)} behind, ${fmt(roll.stale_days)} day(s) to rebuild` : "never ran"}</dd>
              <dt className="text-muted-foreground">Status</dt><dd className={f.status === "ok" ? "text-success" : "text-destructive"} data-lag="status">{fresh.state === "ok" ? String(f.status ?? "—") : fresh.state === "failed" ? "failed" : "no data"}</dd>
            </dl>
          </States>
        </div>
      </div>

      <details className="mt-4" data-census>
        <summary className="text-xs text-muted-foreground cursor-pointer">The capture census: {fmt(CENSUS.silent)} silent, {fmt(CENSUS.allowed)} allowed by {fmt(CENSUS.allowlist.length)} written exceptions, {fmt(CENSUS.valued)} boxes whose typed value is recorded</summary>
        <div className="mt-2 space-y-2 text-xs">
          <BasisChips basis={[`as of ${CENSUS.generated}`, "source scan of src/", "the build fails on a silent element"]} />
          <p className="text-muted-foreground">Silent = a click handler autocapture cannot see, an icon-only control with no name, a search box whose words are not recorded, or a box that records a person's own record. By kind: {Object.entries(CENSUS.by_kind).map(([k, v]) => `${k.replace("_", " ")} ${v}`).join(", ")}.</p>
          <ul className="space-y-0.5" data-census-allowlist>
            {CENSUS.allowlist.map((a) => <li key={`${a.file}${a.kind ?? ""}${a.tag ?? ""}`}><span className="font-mono text-foreground">{a.file}</span>{a.kind ? ` (${a.kind}${a.tag ? `, <${a.tag}>` : ""})` : ""}: <span className="text-muted-foreground">{a.reason}</span></li>)}
          </ul>
          <p className="text-muted-foreground" data-census-valued>Typed values recorded only in: {CENSUS.valued_files.map((f) => f.replace(/^src\//, "")).join(", ")}.</p>
        </div>
      </details>
    </Panel>
  );
}
