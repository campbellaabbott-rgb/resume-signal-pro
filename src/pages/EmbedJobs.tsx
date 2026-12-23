/**
 * THE BOARD INSIDE SOMEONE ELSE'S PAGE (/embed/jobs, src/lib/job-widget.ts).
 *
 * public/embed.js frames this page once per <div class="resumebooster-jobs">.
 * It reads its settings from the address (clamped there, never trusted), asks
 * the board for the newest matching roles, and draws them as a short list with
 * no header, footer or help button: the host site is the page. Every link opens
 * a new tab here, tagged with the host site, so the host page stays open.
 *
 * It tells its frame how tall it is (WIDGET_HEIGHT_MESSAGE, with the id the
 * script gave it), so the frame never scrolls inside the host page. noindex:
 * the same rows are the board's own pages.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowUpRight, BellRing, Briefcase, MapPin } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { BOARD_CATEGORY_LABELS } from "@/lib/board-category-labels";
import { listingAge, readerTimeZone } from "@/lib/listing/age";
import { listingEmployer } from "@/lib/listing/employer";
import { displayLocation } from "@/lib/listing/location";
import type { ListingJob } from "@/lib/listing/types";
import {
  EMBED_PATH, WIDGET_HEIGHT_MESSAGE, WIDGET_ORIGIN, parseWidgetParams, widgetAlertsHref, widgetBoardHref, widgetListBody, widgetPostingHref,
} from "@/lib/job-widget";

type Row = ListingJob;
type Load = { state: "loading" } | { state: "error" } | { state: "done"; rows: Row[]; total: number | null };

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
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const lng = LANGS[cfg.lang];
    if (lng && i18n.language !== lng) void i18n.changeLanguage(lng);
  }, [cfg.lang, i18n]);

  useEffect(() => {
    let live = true;
    invokeJobBoard({ body: widgetListBody(cfg) })
      .then(({ data, error }) => {
        if (!live) return;
        const jobs = (data as { jobs?: unknown } | null)?.jobs;
        if (error || !Array.isArray(jobs)) { setLoad({ state: "error" }); return; }
        const total = Number((data as { total?: unknown }).total);
        setLoad({ state: "done", rows: (jobs as Row[]).filter((r) => r && typeof r.id === "string").slice(0, cfg.limit), total: Number.isFinite(total) ? total : null });
      })
      .catch(() => { if (live) setLoad({ state: "error" }); });
    return () => { live = false; };
  }, [cfg]);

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
    || (cfg.q
      ? t("jobWidget.embed.headingRole", "{{q}} jobs", { q: cfg.q })
      : cfg.field
        ? t("jobWidget.embed.headingField", "{{field}} jobs", { field: fieldLabel })
        : t("jobWidget.embed.headingAll", "Latest jobs"));
  const where = [cfg.location, cfg.remote ? t("jobWidget.embed.remote", "Remote") : ""].filter(Boolean).join(" · ");
  const seeAll = widgetBoardHref(cfg, cfg.host);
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
    <div data-theme={cfg.theme === "dark" ? "dark" : undefined} className="bg-background text-foreground">
      <SEO title={t("jobWidget.embed.metaTitle", "Jobs from Resume Booster")} description={t("jobWidget.embed.metaDescription", "Live jobs from employers' own career pages.")} path={EMBED_PATH} noIndex />
      <div ref={root} className="p-3 sm:p-4" data-embed-board="">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h1 className="text-base font-semibold leading-tight">{heading}</h1>
          {where && <span className="truncate text-xs text-muted-foreground">{where}</span>}
        </div>

        {load.state === "loading" && (
          <ul className="space-y-2" aria-busy="true" aria-label={t("jobWidget.embed.loading", "Loading jobs")}>
            {[0, 1, 2].map((i) => <li key={i} className="h-14 animate-pulse rounded-md bg-muted" />)}
          </ul>
        )}

        {load.state === "error" && (
          <p className="text-sm text-muted-foreground">
            {t("jobWidget.embed.error", "These jobs could not load just now.")}{" "}
            <a href={seeAll} target="_blank" rel="noopener" className="text-primary underline underline-offset-2">
              {t("jobWidget.embed.errorLink", "See them on Resume Booster")}
            </a>
          </p>
        )}

        {load.state === "done" && load.rows.length === 0 && (
          <p className="text-sm text-muted-foreground" data-embed-empty="">
            {t("jobWidget.embed.empty", "No open roles match right now. New ones arrive every day.")}
          </p>
        )}

        {load.state === "done" && load.rows.length > 0 && (
          <ul className="divide-y divide-border rounded-md border border-border">
            {load.rows.map((r) => {
              const place = placeOf(r);
              const date = fmt(r);
              const company = listingEmployer(r);
              return (
                <li key={r.id}>
                  <a href={widgetPostingHref(r.id, cfg.host)} target="_blank" rel="noopener" className="group block px-3 py-2.5 hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none">
                    <span className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium leading-snug group-hover:text-primary">{r.title || t("jobWidget.embed.untitled", "Untitled role")}</span>
                      <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      {company && <span className="inline-flex items-center gap-1"><Briefcase className="h-3 w-3" aria-hidden />{company}</span>}
                      {place && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" aria-hidden />{place}</span>}
                      {date && <span>{t("jobWidget.embed.posted", "Posted {{date}}", { date })}</span>}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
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
          <a href={`${WIDGET_ORIGIN}/job-board-widget?utm_source=${encodeURIComponent(cfg.host || "widget")}&utm_medium=widget&utm_campaign=powered_by`} target="_blank" rel="noopener" className="text-muted-foreground hover:underline">
            {t("jobWidget.embed.poweredBy", "Job board by Resume Booster")}
          </a>
        </div>
      </div>
    </div>
  );
}
