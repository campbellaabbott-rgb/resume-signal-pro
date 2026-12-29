/**
 * DRILL-DOWN: EVERYTHING THE DASHBOARD ALREADY HOLDS ABOUT ONE PAGE OR ONE
 * SEARCH TERM, IN ONE PLACE. Opened from any row (drill=route:/jobs or
 * drill=term:nurse in the address, so it can be shared); a source, country or
 * device becomes a global filter instead (the server filters by those). The
 * rows are the "all" answer's own, picked out unchanged: no number here is
 * computed anew, so each equals the row it came from.
 */
import { X } from "lucide-react";
import { fmt, num, obj, rows, timeIn, type Row } from "./api";
import { DataTable, Empty, Panel, useDrill, type Column } from "./ui";
import { BASIS, drillTo, routeOfElement } from "./sections";

export type DrillTarget = { kind: "route"; value: string } | { kind: "term"; value: string };

export function parseDrill(v: string | null | undefined): DrillTarget | null {
  const m = /^(route|term):(.{1,300})$/s.exec(v ?? "");
  return m ? { kind: m[1] as "route" | "term", value: m[2] } : null;
}

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** The rows of the "all" answer that are about one route. */
export function routeRows(all: Row, route: string) {
  const health = obj(all.health), paths = obj(all.paths);
  return {
    views: rows(all.routes).filter((r) => r.key === route),
    landings: rows(all.landings).filter((r) => r.key === route),
    elements: rows(all.elements).filter((r) => routeOfElement(r.key) === route),
    frustration: rows(all.frustration).filter((r) => r.route === route),
    into: rows(paths.moves).filter((r) => r.to === route),
    outOf: rows(paths.moves).filter((r) => r.from === route),
    exits: rows(paths.exits).filter((r) => r.route === route),
    vitals: rows(health.vitals).filter((r) => r.route === route),
    errors: rows(health.errors).filter((r) => r.route === route),
    failures: rows(health.fetch_failures).filter((r) => r.route === route),
    checkouts: rows(obj(all.existing).checkout_starts).filter((r) => r.origin_path === route),
  };
}

/** The rows of the "all" answer that are about one search term (lower-cased, trimmed, as the server groups). */
export function termRows(all: Row, term: string) {
  const t = norm(term);
  const s = obj(all.searches), site = obj(s.site), board = obj(s.board);
  return {
    site: rows(site.terms).filter((r) => norm(r.q) === t),
    board: rows(board.top_terms).filter((r) => norm(r.q) === t),
    zero: rows(board.zero_terms).filter((r) => norm(r.q) === t),
    agents: rows(board.agent_terms).filter((r) => norm(r.q) === t),
    demand: rows(obj(all.insights).demand).filter((r) => norm(r.q) === t),
    misses: rows(obj(all.existing).board_misses).filter((r) => norm(r.q) === t),
  };
}

function Block({ title, data, columns, basis }: { title: string; data: Row[]; columns: Column[]; basis?: string[] }) {
  if (!data.length) return null;
  return (
    <div className="space-y-1 min-w-0">
      <h4 className="text-xs font-medium text-muted-foreground">{title}{basis?.length ? ` · ${basis.join(" · ")}` : ""}</h4>
      <DataTable name={`drill_${title.toLowerCase().replace(/[^a-z]+/g, "_")}`} data={data} columns={columns} filterable={false} limit={20} />
    </div>
  );
}

const n = (key: string, label: string): Column => ({ key, label, numeric: true });

export function DrillPanel({ all, target, tz, loading }: { all: Row | null; target: DrillTarget; tz: string; loading: boolean }) {
  const drill = useDrill();
  const close = (
    <button type="button" onClick={() => drill({ drill: null })} className="inline-flex items-center gap-1 text-xs text-primary hover:underline" aria-label="Close drill-down (Esc)">
      <X className="w-3.5 h-3.5" aria-hidden /> Close
    </button>
  );
  const title = target.kind === "route" ? `Page ${target.value}` : `Search term “${target.value}”`;
  if (loading || !all) return <Panel title={title} actions={close}><Empty text="Loading…" /></Panel>;
  if (target.kind === "route") {
    const r = routeRows(all, target.value);
    const any = Object.values(r).some((x) => x.length);
    return (
      <Panel title={title} actions={close} definition="Every row the dashboard already holds about this page in the range and filters, picked out of its own table unchanged." id="drill">
        <div data-drill-panel="route" className="space-y-3">
          {r.views.length ? (
            <p className="text-sm text-foreground" data-drill-headline>
              <span className="font-semibold tabular-nums">{fmt(r.views[0].events)}</span> page views by <span className="font-semibold tabular-nums">{fmt(r.views[0].actors)}</span> people
              {r.landings.length ? <> · first page of a visit for {fmt(r.landings[0].actors)} people</> : null}
              {r.exits.length ? <> · {fmt(r.exits[0].n)} visits ended here</> : null}.
            </p>
          ) : null}
          {!any ? <Empty text="Nothing about this page in the loaded tables (each holds its top rows only)." /> : null}
          <div className="grid lg:grid-cols-2 gap-3">
            <Block title="Came from" data={r.into} columns={[{ key: "from", label: "Previous page", drill: (x) => drillTo.route(x.from) }, n("n", "Moves")]} />
            <Block title="Went next" data={r.outOf} columns={[{ key: "to", label: "Next page", drill: (x) => drillTo.route(x.to) }, n("n", "Moves")]} />
            <Block title="Clicked here" data={r.elements} columns={[{ key: "key", label: "Element", render: (x) => String(x.key).split(" · ").slice(1).join(" · ") || "—" }, n("actors", "People"), n("events", "Clicks")]} />
            <Block title="Rage and dead clicks" data={r.frustration} columns={[{ key: "kind", label: "Kind" }, { key: "element", label: "Element" }, n("events", "Clicks"), n("actors", "People")]} />
            <Block title="Speed (p75)" data={r.vitals} columns={[{ key: "metric", label: "Metric" }, n("n", "Samples"), { key: "p75", label: "p75", numeric: true, render: (x) => fmt(x.p75, String(x.metric) === "CLS" ? 3 : 0) }]} />
            <Block title="Front-end errors" data={r.errors} columns={[{ key: "message", label: "Message" }, n("n", "Times"), n("actors", "People"), { key: "last_at", label: "Last", render: (x) => timeIn(x.last_at, tz, false) }]} />
            <Block title="Failed and slow calls" data={r.failures} columns={[{ key: "fn", label: "Function" }, { key: "status", label: "Status" }, n("n", "Times")]} />
            <Block title="Checkouts started from here" basis={[BASIS.unfiltered]} data={r.checkouts} columns={[{ key: "product_type", label: "Product" }, n("starts", "Starts"), n("visitors", "Visitors")]} />
          </div>
        </div>
      </Panel>
    );
  }
  const t = termRows(all, target.value);
  const any = Object.values(t).some((x) => x.length);
  const site = t.site[0];
  return (
    <Panel title={title} actions={close} definition="Every row the dashboard already holds about this term, picked out of its own table unchanged. Site rows follow the filters; board rows are people (the site, MCP, API), never our own checks." id="drill">
      <div data-drill-panel="term" className="space-y-3">
        {site ? (
          <p className="text-sm text-foreground" data-drill-headline>
            <span className="font-semibold tabular-nums">{fmt(site.searches)}</span> searches on the site · {fmt(site.clicks)} opens · {fmt(site.fits)} Check fits · {fmt(site.saves)} saves · {fmt(site.applies)} apply clicks
            {num(site.zero) ? <> · {fmt(site.zero)} found nothing</> : null}.
          </p>
        ) : null}
        {!any ? <Empty text="Nothing about this term in the loaded tables (each holds its top rows only)." /> : null}
        <div className="grid lg:grid-cols-2 gap-3">
          <Block title="On the board, people" basis={[BASIS.people]} data={t.board} columns={[{ key: "q", label: "Term" }, n("n", "Searches"), n("zero", "No results")]} />
          <Block title="Found nothing" basis={[BASIS.people]} data={t.zero} columns={[{ key: "location", label: "Place" }, n("n", "Searches")]} />
          <Block title="Demand against supply" basis={[BASIS.people]} data={t.demand} columns={[n("searches", "Searches"), n("supply", "Median jobs"), { key: "demand_per_job", label: "Demand per job", numeric: true, render: (x) => fmt(x.demand_per_job, 2) }]} />
          <Block title="Agents" data={t.agents} columns={[{ key: "caller", label: "Caller" }, { key: "location", label: "Place" }, n("n", "Searches")]} />
          <Block title="The board's miss log" basis={[BASIS.unfiltered]} data={t.misses} columns={[{ key: "location", label: "Place" }, { key: "src", label: "Source" }, n("n", "Searches"), n("people", "People"), n("unmatched", "May include our checks")]} />
        </div>
      </div>
    </Panel>
  );
}
