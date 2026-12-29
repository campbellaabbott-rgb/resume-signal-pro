/**
 * THE BOARD INSIDE SOMEONE ELSE'S PAGE (/embed/jobs, src/lib/job-widget.ts).
 *
 * public/embed.js frames this page once per <div class="resumebooster-jobs">.
 * It reads its settings from the address (clamped there, never trusted), asks
 * the board for the newest matching roles, and draws them as a short list with
 * no header, footer or help button: the host site is the page. Every link opens
 * a new tab here, tagged with the host site, so the host page stays open.
 *
 * A board limited to a named employer list (data-list, src/lib/second-chance-list.ts)
 * asks for those employers' boards only, always shows what the list is, who
 * publishes it and when we read it, and that it speaks about the company, not
 * any one job. Its links carry an opaque tag, never the host's name. The
 * board's own page cannot carry the whole list (it takes a dozen employers),
 * so such a board pages within itself instead of linking "see all".
 *
 * It tells its frame how tall it is (WIDGET_HEIGHT_MESSAGE, with the id the
 * script gave it), so the frame never scrolls inside the host page. noindex:
 * the same rows are the board's own pages.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowUpRight, BadgeCheck, BellRing, Briefcase, Info, MapPin } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { BOARD_CATEGORY_LABELS } from "@/lib/board-category-labels";
import { listingAge, readerTimeZone } from "@/lib/listing/age";
import { listingEmployer } from "@/lib/listing/employer";
import { displayLocation } from "@/lib/listing/location";
import type { ListingJob } from "@/lib/listing/types";
import {
  EMBED_PATH, WIDGET_HEIGHT_MESSAGE, parseWidgetParams, widgetAlertsHref, widgetBoardHref, widgetList, widgetListBody, widgetPostingHref,
  widgetPoweredByHref, widgetUtmSource,
} from "@/lib/job-widget";
import { listHasToken } from "@/lib/second-chance-list";

type Row = ListingJob;
type Load = { state: "loading" } | { state: "error" } | { state: "done"; rows: Row[]; total: number | null; more?: "loading" | "error" };

/** How far a list board pages within itself. */
const LIST_ROWS_MAX = 100;
/** Stands in for the list's name in its notice, so the name can be a link. */
const LIST_MARK = "%%LIST%%";

/** The site's nine languages, as an address may name them. */
const LANGS: Record<string, string> = { en: "en", "en-gb": "en-GB", de: "de", es: "es", fr: "fr", hi: "hi", nl: "nl", pt: "pt", tl: "tl" };

/** The frame id embed.js passes, so a page with several boards sizes the right one. */
export function frameId(sp: URLSearchParams): string {
  const v = sp.get("wid") ?? "";
  return /^[a-z0-9-]{1,40}$/i.test(v) ? v : "";
}

export default function EmbedJobs() {
  const { t, i18n } = useTranslation();
  const sp = useMemo(() => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search), []);
  const cfg = useMemo(() => parseWidgetParams(sp), [sp]);
  const wid = useMemo(() => frameId(sp), [sp]);
  const [load, setLoad] = useState<Load>({ state: "loading" });
  // "Show these jobs anywhere": the same board without its place, after an empty answer.
  const [anywhere, setAnywhere] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = widgetList(cfg);
  const utm = widgetUtmSource(cfg, cfg.host);
  const asked = useMemo(() => (anywhere ? { ...cfg, location: "" } : cfg), [cfg, anywhere]);

  // The site's own palette is dark by default (index.css: ":root, [data-theme=dark]"), so a board asked
  // for light must say so on the whole document, or the frame's page background stays dark around it.
  const theme = cfg.theme === "dark" ? "dark" : "light";
  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute("data-theme", theme);
    html.style.colorScheme = theme;
  }, [theme]);

  useEffect(() => {
    const lng = LANGS[cfg.lang];
    if (lng && i18n.language !== lng) void i18n.changeLanguage(lng);
  }, [cfg.lang, i18n]);

  useEffect(() => {
    let live = true;
    setLoad({ state: "loading" });
    invokeJobBoard({ body: widgetListBody(asked) })
      .then(({ data, error }) => {
        if (!live) return;
        const jobs = (data as { jobs?: unknown } | null)?.jobs;
        if (error || !Array.isArray(jobs)) { setLoad({ state: "error" }); return; }
        const total = Number((data as { total?: unknown }).total);
        setLoad({ state: "done", rows: (jobs as Row[]).filter((r) => r && typeof r.id === "string").slice(0, cfg.limit), total: Number.isFinite(total) ? total : null });
      })
      .catch(() => { if (live) setLoad({ state: "error" }); });
    return () => { live = false; };
  }, [asked, attempt]);

  // A list board's next page, added under the rows it has.
  const showMore = () => {
    if (load.state !== "done" || load.more === "loading") return;
    const have = load.rows;
    setLoad({ ...load, more: "loading" });
    invokeJobBoard({ body: { ...widgetListBody(asked), offset: have.length } })
      .then(({ data, error }) => {
        const jobs = (data as { jobs?: unknown } | null)?.jobs;
        if (error || !Array.isArray(jobs)) { setLoad((l) => (l.state === "done" ? { ...l, more: "error" } : l)); return; }
        const seen = new Set(have.map((r) => r.id));
        const next = (jobs as Row[]).filter((r) => r && typeof r.id === "string" && !seen.has(r.id));
        setLoad((l) => (l.state === "done" ? { ...l, rows: [...have, ...next].slice(0, LIST_ROWS_MAX), more: undefined, total: next.length ? l.total : have.length } : l));
      })
      .catch(() => setLoad((l) => (l.state === "done" ? { ...l, more: "error" } : l)));
  };

  // Tell the frame our height whenever it changes.
  useEffect(() => {
    const el = root.current;
    if (!el || typeof window === "undefined" || window.parent === window) return;
    const send = () => window.parent.postMessage({ type: WIDGET_HEIGHT_MESSAGE, id: wid, height: Math.ceil(el.getBoundingClientRect().height) }, "*");
    send();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(send);
    ro.observe(el);
    return () => ro.disconnect();
  }, [wid, load]);

  const fieldLabel = cfg.field ? t(`jobsPage.categories.${cfg.field}`, BOARD_CATEGORY_LABELS[cfg.field]) : "";
  const heading = cfg.title
    || (list && !cfg.q && !cfg.field
      ? t("jobWidget.list.heading", "Jobs at {{list}} members", { list: list.name })
      : cfg.q
      ? t("jobWidget.embed.headingRole", "{{q}} jobs", { q: cfg.q })
      : cfg.field
        ? t("jobWidget.embed.headingField", "{{field}} jobs", { field: fieldLabel })
        : t("jobWidget.embed.headingAll", "Latest jobs"));
  const where = [asked.location, cfg.remote ? t("jobWidget.embed.remote", "Remote") : ""].filter(Boolean).join(" · ");
  const seeAll = widgetBoardHref(cfg, cfg.host);
  const checked = (() => {
    if (!list) return "";
    try { return new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${list.checked}T00:00:00Z`)); } catch { return list.checked; }
  })();
  const basis = list ? t("jobWidget.list.basis", "Member of the {{list}}, an employer-level commitment. Not a statement about this job.", { list: list.name }) : "";
  const notice = list
    ? t("jobWidget.list.notice", "Employers listed here are members of the {{list}}, whose members commit to expanding job opportunities for people with criminal records. This is about the company, not any one job: a background check may still apply, and some roles have legal limits. List checked {{date}}.", { list: LIST_MARK, date: checked }).split(LIST_MARK)
    : [];
  const more = load.state === "done" && list && load.total !== null && load.total > load.rows.length && load.rows.length < LIST_ROWS_MAX;
  // THE LISTING RULES FOR A DATE (src/lib/listing/age.ts), as on our own cards:
  // a date-only stamp is the employer's calendar day and is not shifted into
  // the reader's zone (it read a day early everywhere west of London), and a
  // system that moves its dates gets no "Posted".
  const fmt = (r: Row) => {
    const age = listingAge(r, new Date(), readerTimeZone());
    if (age.kind !== "dated") return "";
    try { return new Intl.DateTimeFormat(i18n.language, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${age.day}T00:00:00Z`)); } catch { return ""; }
  };
  // The place as our cards print it, with "Remote" said once.
  const placeOf = (r: Row) => {
    const loc = displayLocation(r.location).text;
    const remote = r.workMode === "remote" || r.remote ? t("jobWidget.embed.remote", "Remote") : "";
    const said = !!loc && (/^remote$/i.test(loc) || loc.toLowerCase() === remote.toLowerCase());
    return [remote && said ? "" : loc, remote].filter(Boolean).join(" · ");
  };

  return (
    <div data-theme={theme} className="bg-background text-foreground">
      <SEO title={t("jobWidget.embed.metaTitle", "Jobs from Resume Booster")} description={t("jobWidget.embed.metaDescription", "Live jobs from employers' own career pages.")} path={EMBED_PATH} noIndex />
      <div ref={root} className="p-3 sm:p-4" data-embed-board="">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h1 className="text-base font-semibold leading-tight">{heading}</h1>
          {where && <span className="truncate text-xs text-muted-foreground">{where}</span>}
        </div>

        {list && (
          <p className="mb-3 flex gap-2 rounded-md border border-border bg-muted/50 p-2.5 text-xs leading-relaxed text-muted-foreground" data-embed-list-notice={list.id}>
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              {notice.map((part, i) => (
                <span key={i}>
                  {i > 0 && (
                    <a href={list.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-2">{list.name}</a>
                  )}
                  {part}
                </span>
              ))}
            </span>
          </p>
        )}

        {load.state === "loading" && (
          <ul className="space-y-2" aria-busy="true" aria-label={t("jobWidget.embed.loading", "Loading jobs")}>
            {[0, 1, 2].map((i) => <li key={i} className="h-14 animate-pulse rounded-md bg-muted" />)}
          </ul>
        )}

        {load.state === "error" && (
          <p className="text-sm text-muted-foreground">
            {t("jobWidget.embed.error", "These jobs could not load just now.")}{" "}
            {list ? (
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className="text-primary underline underline-offset-2" data-embed-retry="">
                {t("jobWidget.list.retry", "Try again")}
              </button>
            ) : (
              <a href={seeAll} target="_blank" rel="noopener" className="text-primary underline underline-offset-2">
                {t("jobWidget.embed.errorLink", "See them on Resume Booster")}
              </a>
            )}
          </p>
        )}

        {load.state === "done" && load.rows.length === 0 && (
          list && asked.location ? (
            <p className="text-sm text-muted-foreground" data-embed-empty="">
              {t("jobWidget.list.emptyPlace", "None of these employers has an open role matching {{place}} right now.", { place: asked.location })}{" "}
              <button type="button" onClick={() => setAnywhere(true)} className="text-primary underline underline-offset-2" data-embed-anywhere="">
                {t("jobWidget.list.anywhere", "Show their jobs in every place")}
              </button>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground" data-embed-empty="">
              {t("jobWidget.embed.empty", "No open roles match right now. New ones arrive every day.")}
            </p>
          )
        )}

        {load.state === "done" && load.rows.length > 0 && (
          <ul className="divide-y divide-border rounded-md border border-border">
            {load.rows.map((r) => {
              const place = placeOf(r);
              const date = fmt(r);
              const company = listingEmployer(r);
              return (
                <li key={r.id}>
                  <a href={widgetPostingHref(r.id, utm)} target="_blank" rel="noopener" className="group block px-3 py-2.5 hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none">
                    <span className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium leading-snug group-hover:text-primary">{r.title || t("jobWidget.embed.untitled", "Untitled role")}</span>
                      <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      {company && <span className="inline-flex items-center gap-1"><Briefcase className="h-3 w-3" aria-hidden />{company}</span>}
                      {place && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" aria-hidden />{place}</span>}
                      {date && <span>{t("jobWidget.embed.posted", "Posted {{date}}", { date })}</span>}
                    </span>
                    {list && listHasToken(list, r.token) && (
                      <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-border px-1.5 py-px text-[10px] text-muted-foreground" title={basis} data-embed-list-tag="">
                        <BadgeCheck className="h-3 w-3" aria-hidden />
                        {t("jobWidget.list.tag", "{{list}} member", { list: list.name })}
                        <span className="sr-only">. {basis}</span>
                      </span>
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          {list ? (
            // The board's own page and the alerts page cannot carry the whole list, so a list board pages here.
            more ? (
              <button type="button" onClick={showMore} disabled={load.state === "done" && load.more === "loading"} className="font-medium text-primary underline-offset-2 hover:underline disabled:opacity-60" data-embed-more="">
                {load.state === "done" && load.more === "error"
                  ? t("jobWidget.list.moreError", "More jobs could not load. Try again")
                  : t("jobWidget.list.more", "Show more jobs")}
              </button>
            ) : <span />
          ) : (
            <>
              <a href={seeAll} target="_blank" rel="noopener" className="font-medium text-primary underline-offset-2 hover:underline" data-embed-see-all="">
                {load.state === "done" && load.total !== null && load.total > load.rows.length
                  ? t("jobWidget.embed.seeAllCount", "See all {{formattedCount}} jobs", { formattedCount: load.total.toLocaleString(i18n.language) })
                  : t("jobWidget.embed.seeAll", "See more jobs")}
                {" →"}
              </a>
              <a href={widgetAlertsHref(cfg, cfg.host)} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline" data-embed-alerts="">
                <BellRing className="h-3 w-3" aria-hidden />
                {t("jobWidget.embed.alerts", "Get these jobs by email")}
              </a>
            </>
          )}
          <a href={widgetPoweredByHref(utm)} target="_blank" rel="noopener" className="text-muted-foreground hover:underline">
            {t("jobWidget.embed.poweredBy", "Job board by Resume Booster")}
          </a>
        </div>
      </div>
    </div>
  );
}
