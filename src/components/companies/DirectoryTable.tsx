/**
 * THE DIRECTORY AS A TABLE: the same companies as the cards, one row each,
 * for comparing them side by side: open roles, the remote share and the
 * share stating pay among its newest dated open roles, and how many of those
 * were posted in the last week, and (once the reader answers it) the share
 * we read as early-career.
 *
 * Each column header is a button that sorts by it (again to reverse); the
 * header carries aria-sort, so a screen reader hears the order. A share
 * prints only from at least TILE_MIN_READ roles read, as on the tiles; a
 * figure nobody answered prints a dash, never a 0. On a phone the table
 * scrolls sideways inside a focusable, labelled region.
 *
 * COMPARE FROM THE TABLE (round 12): each row ends with the same Compare
 * toggle the cards carry (TileActions' CompareToggle), in a column of its
 * own headed "Compare" for a screen reader, so the view built for comparing
 * can feed the comparison; outside the page's CompareProvider the column is
 * not drawn.
 */
import { useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { count as fmtCount, percent as fmtPercent } from "@/lib/format";
import { useCompanyProfileLink } from "@/lib/seo/lander-manifest";
import { TILE_MIN_READ, hasEntryRoles, rolesHref, type BoardFacts, type DirectoryRow, type DirectorySort } from "./directory-model";
import { tPlural } from "@/lib/company/plural";
import { CompanyLogo } from "./CompanyLogo";
import { clickAttrs } from "./RoleLinks";
import { CompareContext, CompareToggle } from "./TileActions";

export interface TableRow { row: DirectoryRow; facts: BoardFacts | null | undefined }
type Col = "name" | "open" | "remote" | "pay" | "entry" | "week";
type Dir = "asc" | "desc";

const WEEK_DAYS = 7;

function shareOf(k: number | null | undefined, f: BoardFacts | null | undefined): number | null {
  if (!f || f.read < TILE_MIN_READ || k === null || k === undefined) return null;
  return k / f.read;
}

function valueOf(r: TableRow, col: Col): number | string | null {
  const f = r.facts && r.facts.read > 0 && !r.row.collided ? r.facts : null;
  switch (col) {
    case "name": return r.row.name;
    case "open": return r.row.open;
    case "remote": return shareOf(f?.remote, f);
    case "pay": return shareOf(f?.pay, f);
    // Zero prints a dash, as on the tile: the classifier can only undercount.
    case "entry": return f && hasEntryRoles(f) ? shareOf(f.entry, f) : null;
    case "week": return f?.posted7d ?? null;
  }
}

/** The column the page's own Sort control orders by, and which way. */
function pageColumn(s: DirectorySort): { col: Col; dir: Dir } | null {
  switch (s) {
    case "open": return { col: "open", dir: "desc" };
    case "name": return { col: "name", dir: "asc" };
    case "remote": return { col: "remote", dir: "desc" };
    case "pay": return { col: "pay", dir: "desc" };
    case "entry": return { col: "entry", dir: "desc" };
    default: return null;
  }
}

export function DirectoryTable({ rows, pageSort, factsReady, entryReady = false }: {
  rows: TableRow[];
  /** The page's Sort control: the rows arrive in its order, and its column says so. */
  pageSort: DirectorySort;
  /** The facts reader answered: without it the share and week columns would be all dashes, so they are left out. */
  factsReady: boolean;
  /** Some board answered an early-career count: the column is shown. */
  entryReady?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const profile = useCompanyProfileLink();
  // The Compare toggles get a column of their own, outside the row header,
  // so a screen reader's row name stays the company's (review L3).
  const comparing = useContext(CompareContext) !== null;
  // No column pressed: the page's own order (its sort control).
  const [sort, setSort] = useState<{ col: Col; dir: Dir } | null>(null);
  // A COLUMN SORT NEVER OUTLIVES ITS CONTEXT: a change of the page's Sort, or
  // of which companies are listed, hands the order back to the page.
  const members = rows.map((r) => r.row.token).sort().join("\n");
  useEffect(() => { setSort(null); }, [pageSort, members]);
  const shownSort = sort ?? pageColumn(pageSort);

  const sorted = sort
    ? [...rows].sort((a, b) => {
        const x = valueOf(a, sort.col);
        const y = valueOf(b, sort.col);
        // A figure nobody answered sorts last whichever way.
        if (x === null && y === null) return 0;
        if (x === null) return 1;
        if (y === null) return -1;
        const c = typeof x === "string" ? x.localeCompare(String(y), lang) : (x as number) - (y as number);
        return sort.dir === "asc" ? c : -c;
      })
    : rows;

  const press = (col: Col) =>
    setSort((s) => {
      const cur = s ?? pageColumn(pageSort);
      return cur && cur.col === col ? { col, dir: cur.dir === "asc" ? "desc" : "asc" } : { col, dir: col === "name" ? "asc" : "desc" };
    });

  const cols: Array<[Col, string]> = [
    ["name", t("companyProfile.directory.colCompany", "Company")],
    ["open", t("companyProfile.directory.colOpen", "Open roles")],
    ...(factsReady
      ? ([
          ["remote", t("companyProfile.directory.colRemote", "Remote")],
          ["pay", t("companyProfile.directory.colPay", "Pay stated")],
          ...(entryReady ? ([["entry", t("companyProfile.directory.colEntry", "Early-career")]] as Array<[Col, string]>) : []),
          ["week", t("companyProfile.directory.colWeek", "New in {{days}} days", { days: fmtCount(WEEK_DAYS, { lng: lang }) })],
        ] as Array<[Col, string]>)
      : []),
  ];
  const caption = t("companyProfile.directory.tableCaption", "The largest company boards, compared by what their newest open roles say");
  const dash = <span className="text-subtle-foreground">—</span>;

  return (
    <div
      className="overflow-x-auto rounded-xl border border-border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      role="region"
      aria-label={caption}
      tabIndex={0}
      data-directory-table=""
    >
      <table className={`w-full border-collapse text-sm ${factsReady ? (entryReady ? "min-w-[46rem]" : "min-w-[40rem]") : ""}`}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border bg-muted text-left">
            {cols.map(([col, label]) => {
              const on = shownSort?.col === col;
              const Icon = !on ? ArrowUpDown : shownSort!.dir === "asc" ? ArrowUp : ArrowDown;
              return (
                <th
                  key={col}
                  scope="col"
                  aria-sort={on ? (shownSort!.dir === "asc" ? "ascending" : "descending") : "none"}
                  className={`px-3 py-2 font-medium text-muted-foreground ${col === "name" ? "" : "text-right"}`}
                  data-table-col={col}
                >
                  <button
                    type="button"
                    onClick={() => press(col)}
                    className={`inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11 ${on ? "text-foreground" : ""}`}
                  >
                    {label}
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="sr-only">{t("companyProfile.directory.sortColumn", "Sort by {{column}}", { column: label })}</span>
                  </button>
                </th>
              );
            })}
            {comparing ? <th scope="col" className="w-10 px-1 py-2" data-table-col="compare"><span className="sr-only">{t("companyProfile.directory.compareOpen", "Compare")}</span></th> : null}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const page = profile(r.row.token);
            const remote = valueOf(r, "remote") as number | null;
            const pay = valueOf(r, "pay") as number | null;
            const entry = valueOf(r, "entry") as number | null;
            const f = r.facts && r.facts.read > 0 && !r.row.collided ? r.facts : null;
            const week = f?.posted7d ?? null;
            return (
              <tr key={r.row.token} className="border-b border-border last:border-b-0 hover:bg-accent" data-table-row={r.row.token}>
                <th scope="row" className="px-3 py-2 text-left font-medium">
                  <span className="flex items-center gap-2.5">
                    <CompanyLogo name={r.row.name} tokens={r.row.scope} size="sm" />
                    <Link to={page.href} rel={page.rel} className="min-w-0 truncate text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" {...clickAttrs(r.row.token, "profile", "all")}>
                      {r.row.name}
                    </Link>
                  </span>
                </th>
                <td className="px-3 py-2 text-right tabular-nums" data-table-cell="open">
                  {r.row.open !== null ? (
                    <Link
                      to={r.row.href ?? rolesHref(r.row.scope)}
                      aria-label={tPlural(t, "companyProfile.directory.seeOpenLabel", r.row.open, { n: fmtCount(r.row.open, { lng: lang }), company: r.row.name }, "See {{n}} open role at {{company}}", "See {{n}} open roles at {{company}}")}
                      data-directory-roles=""
                      className="font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" {...clickAttrs(r.row.token, "roles", "all")}>
                      {fmtCount(r.row.open, { lng: lang })}
                    </Link>
                  ) : dash}
                </td>
                {factsReady ? <td className="px-3 py-2 text-right tabular-nums" data-table-cell="remote">{remote !== null ? fmtPercent(remote, { lng: lang }) : dash}</td> : null}
                {factsReady ? <td className="px-3 py-2 text-right tabular-nums" data-table-cell="pay">{pay !== null ? fmtPercent(pay, { lng: lang }) : dash}</td> : null}
                {factsReady && entryReady ? <td className="px-3 py-2 text-right tabular-nums" data-table-cell="entry">{entry !== null ? fmtPercent(entry, { lng: lang }) : dash}</td> : null}
                {factsReady ? (
                  <td className="px-3 py-2 text-right tabular-nums" data-table-cell="week">
                    {week !== null ? fmtCount(week, { lng: lang, floor: f?.posted7dCapped }) : dash}
                  </td>
                ) : null}
                {comparing ? <td className="w-10 px-1 py-2 text-center" data-table-cell="compare"><CompareToggle row={r.row} /></td> : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
