/**
 * THE COMPARE TRAY AND TABLE (round 11; the rules are compare-model.ts).
 *
 * A reader marks two or three companies with each tile's Compare toggle. A
 * bar at the foot of the screen names them (each removable) and opens the
 * comparison: a table, one column per company, one row per fact. A row
 * prints only if some company has the fact; a company without it shows a
 * blank cell, never a 0 or a dash that could read as a value.
 *
 * EACH CELL SAYS WHAT IT COUNTS AND WHEN, under its value, in its own
 * column's time: the open-role count's time, the facts read's time, or the
 * daily count's days. Two columns read at different times say so.
 *
 * ACCESSIBLE BY CONSTRUCTION: the bar is a labelled region whose count is a
 * polite live region, so adding or removing a company is heard; the table
 * has a caption, column headers (the companies) and row headers (the facts);
 * the dialog's title and description name it; Remove buttons name their
 * company. The table scrolls sideways on a phone with the facts column held.
 *
 * A CELL STILL BEING READ SAYS SO (round 12, review L2 of round 11): a
 * company whose facts are in flight shows a bar the height of a figure and
 * its basis, and "Still reading" to a screen reader, and the table is
 * aria-busy until every column has answered. A blank cell keeps its one
 * meaning: no reading.
 *
 * A COMPANY KEPT FOR LATER (round 13, r12 review L4): one that arrived from
 * its own page while the comparison was full waits in the bar as "Add
 * <name>" once a place frees, with its own "Don't add" beside it.
 */
import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ArrowRight, GitCompareArrows, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ago as fmtAgo, count as fmtCount, date as fmtDate, money as fmtMoney, percent as fmtPercent } from "@/lib/format";
import { tPlural } from "@/lib/company/plural";
import { COMPARE_MAX, COMPARE_MIN, compareCellPending, compareColumn, compareKey, compareRowsShown, type CompareCell, type CompareRowId, type CompareSubject } from "./compare-model";
import { CompanyLogo } from "./CompanyLogo";
import { FollowCompany } from "./FollowCompany";
import { TREND_SPAN_DAYS, rolesHref } from "./directory-model";
import { clickAttrs } from "./RoleLinks";
import { spokenArrow } from "./TileInsights";

/** The daily count's clock time (02:30 UTC, the snapshot cron), in the reader's own digits. */
function snapshotTime(lang: string): string {
  try {
    return new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" }).format(Date.UTC(2000, 0, 1, 2, 30));
  } catch {
    return "02:30";
  }
}

/** A row's heading; each a literal key, so the shard test sees every one called. */
export function compareRowLabel(t: TFunction, id: CompareRowId, lang: string): string {
  const days = (d: number) => fmtCount(d, { lng: lang });
  switch (id) {
    case "open": return t("companyProfile.directory.compareRowOpen", "Open roles on our board");
    case "field": return t("companyProfile.directory.compareRowField", "Most often posts for");
    case "remote": return t("companyProfile.directory.compareRowRemote", "Remote roles");
    case "pay": return t("companyProfile.directory.compareRowPay", "Roles stating pay");
    case "week": return t("companyProfile.directory.compareRowWeek", "Posted in the last {{days}} days", { days: days(7) });
    case "payRange": return t("companyProfile.directory.compareRowPayRange", "Posted pay, a year");
    case "entry": return t("companyProfile.directory.compareRowEntry", "Early-career roles");
    case "newest": return t("companyProfile.directory.compareRowNewest", "Newest role posted");
    case "places": return t("companyProfile.directory.compareRowPlaces", "Most roles in");
    case "trend": return t("companyProfile.directory.compareRowTrend", "Our daily count, {{days}} days", { days: days(TREND_SPAN_DAYS) });
  }
}

/** A cell's value and its basis line, both in the reader's language. */
export function compareCellText(t: TFunction, c: CompareCell, lang: string): { value: string; basis: string; spoken?: string } {
  const n = (x: number) => fmtCount(x, { lng: lang });
  const read = (k: { n: number; at: string }) =>
    t("companyProfile.directory.compareBasisRead", "Of its {{n}} newest dated open roles, read {{ago}}", { n: n(k.n), ago: fmtAgo(k.at, { lng: lang }) });
  switch (c.kind) {
    case "open":
      return { value: n(c.n), basis: t("companyProfile.directory.compareBasisCounted", "Counted {{ago}}", { ago: fmtAgo(c.at, { lng: lang }) }) };
    case "share":
      return { value: fmtPercent(c.k / c.n, { lng: lang }), basis: read(c) };
    case "field":
      return {
        value: t("companyProfile.directory.compareFieldValue", "{{field}} ({{pct}})", { field: t(`jobsPage.categories.${c.field}`, c.field), pct: fmtPercent(c.k / c.n, { lng: lang }) }),
        basis: read(c),
      };
    case "week":
      return {
        value: fmtCount(c.k, { lng: lang, floor: c.floor }),
        // A pooled floor is one board's: only that board's every read role was this new.
        basis: c.floor && c.pooled
          ? t("companyProfile.directory.compareBasisWeekFloorGroup", "At least this many: on one of its boards every role read was this new. Read {{ago}}", { ago: fmtAgo(c.at, { lng: lang }) })
          : c.floor
          ? t("companyProfile.directory.compareBasisWeekFloor", "At least this many: every role read was this new. Read {{ago}}", { ago: fmtAgo(c.at, { lng: lang }) })
          : read(c),
      };
    case "payRange":
      return {
        value: c.lo === c.hi
          ? fmtMoney(c.lo, c.currency, { lng: lang, compact: true })
          : t("companyProfile.directory.compareRange", "{{lo}}–{{hi}}", { lo: fmtMoney(c.lo, c.currency, { lng: lang, compact: true }), hi: fmtMoney(c.hi, c.currency, { lng: lang, compact: true }) }),
        basis: t("companyProfile.directory.compareBasisPay", "Medians of {{k}} roles stating pay in {{currency}}, read {{ago}}. Not an offer", { k: n(c.k), currency: c.currency, ago: fmtAgo(c.at, { lng: lang }) }),
      };
    case "entry":
      return { value: n(c.k), basis: t("companyProfile.directory.compareBasisEntry", "Our reading of {{n}} newest dated open roles, read {{ago}}; can undercount", { n: n(c.n), ago: fmtAgo(c.at, { lng: lang }) }) };
    case "newest":
      return { value: fmtAgo(c.on, { lng: lang }), basis: t("companyProfile.directory.compareBasisNewest", "The date the employer states, read {{ago}}", { ago: fmtAgo(c.at, { lng: lang }) }) };
    case "places":
      return { value: c.places.join(" · "), basis: read(c) };
    case "trend": {
      const opts = { from: n(c.from), to: n(c.to), change: n(c.change) };
      const value = c.direction === "up"
        ? t("companyProfile.directory.compareTrendUp", "{{from}} → {{to}}, up {{change}}", opts)
        : c.direction === "down"
        ? t("companyProfile.directory.compareTrendDown", "{{from}} → {{to}}, down {{change}}", opts)
        : t("companyProfile.directory.compareTrendFlat", "{{from}} → {{to}}, no change", opts);
      return {
        value,
        // Read as words, never "right arrow" (round 16).
        spoken: spokenArrow(value, t),
        basis: t("companyProfile.directory.compareBasisTrend", "Roles we listed, {{start}} to {{end}} ({{time}} UTC)", { start: fmtDate(c.start, { lng: lang }), end: fmtDate(c.end, { lng: lang }), time: snapshotTime(lang) }),
      };
    }
  }
}

export function CompareTray({ subjects, onRemove, onClear, kept = null, onAddKept, onDropKept }: {
  subjects: CompareSubject[];
  onRemove: (token: string) => void;
  onClear: () => void;
  /** A company waiting for a free place, offered only while one is free. */
  kept?: { token: string; name: string } | null;
  onAddKept?: () => void;
  onDropKept?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const [open, setOpen] = useState(false);
  const id = useId();
  const count = subjects.length;
  const ready = count >= COMPARE_MIN;
  // The dialog closes by itself when fewer than two companies are left in it.
  const shown = open && ready;
  // FOCUS IS NEVER DROPPED (review M6): a removed chip hands focus to the next chip's
  // Remove button, else the previous one, else Compare; emptying the tray hands it back
  // to the company's own toggle on its tile.
  const focusSoon = (sel: string) => setTimeout(() => document.querySelector<HTMLElement>(sel)?.focus(), 0);
  const remove = (token: string) => {
    const keys = subjects.map((x) => compareKey(x.row));
    const at = keys.indexOf(token);
    const next = keys[at + 1] ?? keys[at - 1];
    onRemove(token);
    focusSoon(next ? `[data-compare-chip="${CSS.escape(next)}"] button` : `[data-compare-toggle="${CSS.escape(token)}"]`);
  };
  const clear = () => {
    const first = subjects[0] ? compareKey(subjects[0].row) : null;
    onClear();
    if (first) focusSoon(`[data-compare-toggle="${CSS.escape(first)}"]`);
  };
  if (count === 0 && !kept) return null;
  const cols = subjects.map(compareColumn);
  const rows = compareRowsShown(cols, subjects);
  const busy = subjects.some((s, i) => rows.some((rid) => compareCellPending(s, cols[i], rid)));
  return (
    <>
      <section
        aria-labelledby={`${id}-h`}
        className="fixed inset-x-4 bottom-4 z-40 mx-auto max-w-3xl rounded-2xl border border-border-strong bg-card/95 p-3 shadow-overlay backdrop-blur supports-[backdrop-filter]:bg-card/80 max-sm:inset-x-3 max-sm:bottom-24 sm:right-24 sm:p-3.5 lg:right-4"
        style={{ marginBottom: "var(--consent-banner-h, 0px)" }}
        data-compare-tray=""
      >
        <h2 id={`${id}-h`} className="sr-only">{t("companyProfile.directory.compareTrayTitle", "Companies to compare")}</h2>
        {/* A phone: the count and the buttons on one line, the chosen names scrolling under them.
            Wider: one line, the names between. */}
        <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          <p className="order-1 mr-1 shrink-0 text-sm font-medium text-foreground" aria-live="polite" data-compare-count="">
            {tPlural(t, "companyProfile.directory.compareCount", count, { n: fmtCount(count, { lng: lang }), max: fmtCount(COMPARE_MAX, { lng: lang }) }, "{{n}} of {{max}} chosen", "{{n}} of {{max}} chosen")}
          </p>
          <ul className="order-3 flex w-full gap-1.5 overflow-x-auto sm:order-2 sm:w-auto sm:min-w-0 sm:flex-1" role="list">
            {subjects.map((s) => (
              <li key={compareKey(s.row)} className="inline-flex max-w-[12rem] shrink-0 items-center gap-1 rounded-full border border-border bg-muted py-0.5 pl-2.5 pr-0.5 text-sm text-foreground" data-compare-chip={s.row.token}>
                <span className="truncate">{s.row.name}</span>
                <button
                  type="button"
                  onClick={() => remove(compareKey(s.row))}
                  aria-label={t("companyProfile.directory.compareRemove", "Remove {{company}} from the comparison", { company: s.row.name })}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:h-8 coarse:w-8"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
            {kept ? (
              <li className="inline-flex max-w-[14rem] shrink-0 items-center gap-0.5 rounded-full border border-dashed border-primary/60 py-0.5 pl-1 pr-0.5 text-sm text-foreground" data-compare-kept={kept.token}>
                <button
                  type="button"
                  onClick={() => { onAddKept?.(); focusSoon(`[data-compare-chip="${CSS.escape(kept.token)}"] button`); }}
                  className="inline-flex min-w-0 items-center gap-1 rounded-full px-1.5 text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-8"
                  data-compare-kept-add=""
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{t("companyProfile.directory.compareAddKept", "Add {{company}}", { company: kept.name })}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { onDropKept?.(); focusSoon(count > 0 ? "[data-compare-open]" : `[data-compare-toggle="${CSS.escape(kept.token)}"], [data-directory-search] input`); }}
                  aria-label={t("companyProfile.directory.compareDropKept", "Don't add {{company}}", { company: kept.name })}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:h-8 coarse:w-8"
                  data-compare-kept-drop=""
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ) : null}
          </ul>
          <div className="order-2 ml-auto flex shrink-0 items-center gap-1.5 sm:order-3">
            <Button type="button" variant="ghost" size="sm" onClick={clear} data-compare-clear="">
              {t("companyProfile.directory.compareClear", "Clear")}
            </Button>
            {/* aria-disabled, not disabled: the button keeps focus and its hint is still read. */}
            <Button
              type="button"
              size="sm"
              aria-disabled={!ready}
              aria-describedby={ready ? undefined : `${id}-hint`}
              onClick={() => { if (ready) setOpen(true); }}
              className="gap-1.5 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
              data-compare-open=""
            >
              <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
              {t("companyProfile.directory.compareOpen", "Compare")}
            </Button>
          </div>
        </div>
        {ready ? null : (
          <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted-foreground" data-compare-hint="">
            {t("companyProfile.directory.compareHint", "Choose one more company to compare.")}
          </p>
        )}
      </section>
      <Dialog open={shown} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-4xl grid-rows-[auto_1fr] overflow-hidden p-0" data-compare-dialog="">
          <div className="border-b border-border px-5 pb-4 pt-5 pr-14">
            <DialogTitle>{t("companyProfile.directory.compareTitle", "Compare companies")}</DialogTitle>
            <DialogDescription className="mt-1">
              {t("companyProfile.directory.compareLede", "What each company's open roles on our board say, side by side. Under each figure: what it counts and when. A blank cell means we have no reading for it; nothing here is a ranking.")}
            </DialogDescription>
          </div>
          <div className="overflow-auto px-5 pb-5">
            <table className="w-full min-w-[34rem] border-separate border-spacing-0 text-sm" aria-busy={busy || undefined} data-compare-table="">
              <caption className="sr-only">{t("companyProfile.directory.compareTitle", "Compare companies")}</caption>
              <thead>
                <tr>
                  {/* The companies stay in view while the facts scroll under them. */}
                  <td className="sticky left-0 top-0 z-30 w-28 bg-card sm:w-40" />
                  {subjects.map((s) => (
                    <th key={compareKey(s.row)} scope="col" className="sticky top-0 z-20 border-b border-border bg-card px-3 pb-3 pt-4 text-left align-top font-normal" data-compare-col={s.row.token}>
                      <div className="flex items-center gap-2.5">
                        <CompanyLogo name={s.row.name} tokens={s.row.scope} size="sm" />
                        <span className="line-clamp-2 min-w-0 font-semibold text-foreground">{s.row.name}</span>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((rid) => (
                  <tr key={rid} data-compare-row={rid}>
                    <th scope="row" className="sticky left-0 z-10 w-28 border-b border-border bg-card py-3 pr-3 text-left align-top text-xs font-medium uppercase tracking-wide text-muted-foreground sm:w-40">
                      {compareRowLabel(t, rid, lang)}
                    </th>
                    {cols.map((c, i) => {
                      const cell = c[rid];
                      const text = cell ? compareCellText(t, cell, lang) : null;
                      const pending = !text && compareCellPending(subjects[i], c, rid);
                      return (
                        <td key={compareKey(subjects[i].row)} className="border-b border-border px-3 py-3 align-top" data-compare-cell={rid} data-compare-pending={pending ? "" : undefined}>
                          {text ? (
                            <>
                              <span className={`block text-foreground ${rid === "open" ? "text-xl font-semibold tabular-nums" : "font-medium"}`}>
                                {text.spoken ? <><span aria-hidden="true">{text.value}</span><span className="sr-only">{text.spoken}</span></> : text.value}
                              </span>
                              <span className="mt-0.5 block text-xs text-subtle-foreground" data-compare-basis="">{text.basis}</span>
                            </>
                          ) : pending ? (
                            <>
                              <span aria-hidden="true" className={`block rounded bg-muted animate-pulse motion-reduce:animate-none ${rid === "open" ? "h-7 w-16" : "h-5 w-24"}`} />
                              <span aria-hidden="true" className="mt-1.5 block h-3 w-32 max-w-full rounded bg-muted animate-pulse motion-reduce:animate-none" />
                              <span className="sr-only">{t("companyProfile.directory.compareCellLoading", "Still reading")}</span>
                            </>
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr>
                  <td className="sticky left-0 z-10 bg-card" />
                  {subjects.map((s) => (
                    <td key={compareKey(s.row)} className="px-3 pt-4 align-top">
                      <div className="flex flex-col items-start gap-2">
                        <Link
                          to={s.row.href ?? rolesHref(s.row.scope)}
                          className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11"
                          {...clickAttrs(s.row.token, "roles", "compare")}
                        >
                          {t("companyProfile.directory.seeRoles", "See open roles")}
                          <span className="sr-only"> {t("companyProfile.directory.railLinkContext", "({{company}})", { company: s.row.name })}</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                        <FollowCompany row={s.row} variant="text" />
                      </div>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
