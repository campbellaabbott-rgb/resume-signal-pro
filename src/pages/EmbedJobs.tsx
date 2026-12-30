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
 * so such a board pages within itself instead of linking "see all". It asks
 * for a wider page than it shows and takes turns between employers, so one
 * employer's busy day cannot fill it, and it reads the next page before the
 * rows in hand thin out to fewer employers than it last showed. A list id we
 * do not hold (or an empty one) fails closed: no rows and one line saying so,
 * never the general board. Each control puts focus where its answer lands, and
 * one polite live region says how many more jobs came.
 *
 * It tells its frame how tall it is (WIDGET_HEIGHT_MESSAGE, with the id the
 * script gave it), so the frame never scrolls inside the host page. noindex:
 * the same rows are the board's own pages.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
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
  EMBED_PATH, WIDGET_BOARD_TIMEOUT_MS, WIDGET_HEIGHT_MESSAGE, interleaveByEmployer, widgetObservedBody, parseWidgetParams, rowEmployerKey, widgetAlertsHref, widgetBoardHref, widgetList, widgetListBody, widgetPostingHref,
  WIDGET_LIST_ROWS_MAX, widgetPoweredByHref, widgetUtmSource,
} from "@/lib/job-widget";
import { listHasToken } from "@/lib/second-chance-list";
import { embedLang } from "@/i18n/embed-langs";

type Row = ListingJob;
type Load =
  | { state: "loading" } | { state: "error" } | { state: "unknown" }
  | { state: "done"; rows: Row[]; total: number | null; canMore?: boolean; more?: "loading" | "error" };

/** Where focus goes once an answer lands: the first row from an index, or the heading. */
type FocusTo = { row: number } | "heading" | null;

/**
 * Where a list board's paging stands: rows fetched but not yet shown, every id
 * already seen (newest-first pages can repeat a row as new ones arrive), the
 * offset to ask next, and whether the board said there is nothing after it.
 */
interface Paging {
  pool: Row[]; seen: Set<string>; next: number; exhausted: boolean; shown: number;
  /** How many employers the last step showed: the rows in hand must not thin out below it. */
  lastEmployers: number;
  /** Steps in a row that brought nothing new (pages of repeats only). */
  dry: number;
}

/** The most pages one step may read: two to keep it full and mixed, a third only while a page of repeats leaves it short. */
const LIST_FETCHES_PER_STEP = 3;
const LIST_FETCHES_FOR_VARIETY = 2;
/** After this many steps in a row with nothing new, the board stops offering more. */
const LIST_DRY_STEPS = 2;

/** Whether "Show more" has anything to give: rows in hand, or a board that has not said it ended. */
const canMore = (p: Paging) => p.shown < LIST_ROWS_MAX && p.dry < LIST_DRY_STEPS && (p.pool.length > 0 || !p.exhausted);

/** How many employers some rows come from. */
const employersIn = (rows: readonly Row[]) => new Set(rows.map((r, i) => rowEmployerKey(r) || `row:${i}`)).size;

/** How far a list board pages within itself. */
const LIST_ROWS_MAX = WIDGET_LIST_ROWS_MAX;
/** Stands in for the list's name in its notice, so the name can be a link. */
const LIST_MARK = "%%LIST%%";

/** The site's nine languages, as an address may name them. */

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
  const root = useRef<HTMLElement>(null);
  const list = widgetList(cfg);
  // A board whose list we do not hold names neither its host nor a list: only the owner's own tag, if any.
  const utm = cfg.listUnknown ? (cfg.source || "widget") : widgetUtmSource(cfg, cfg.host);
  const asked = useMemo(() => (anywhere ? { ...cfg, location: "" } : cfg), [cfg, anywhere]);
  // Each new search is a new generation: a page still loading for an older one never lands in this one.
  const gen = useRef(0);
  const paging = useRef<Paging | null>(null);
  const focusTo = useRef<FocusTo | "end" | "retry">(null);
  const announceEmpty = useRef(false);
  // The one polite live region's words: how many more jobs came, or that none did.
  // The same words twice in a row are not read again, so every other message carries a no-break space.
  const [said, setSaidRaw] = useState("");
  const saidCount = useRef(0);
  const setSaid = useCallback((words: string) => { saidCount.current += 1; setSaidRaw(saidCount.current % 2 ? words : `${words}\u00a0`); }, []);
  const headingId = `${useId()}-heading`;

  // The site's own palette is dark by default (index.css: ":root, [data-theme=dark]"), so a board asked
  // for light must say so on the whole document, or the frame's page background stays dark around it.
  const theme = cfg.theme === "dark" ? "dark" : "light";
  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute("data-theme", theme);
    html.style.colorScheme = theme;
  }, [theme]);

  useEffect(() => {
    // The same map src/i18n/index.ts reads at init (src/i18n/embed-langs.ts), so this is usually a no-op; nothing is stored.
    const lng = embedLang(cfg.lang);
    if (lng && i18n.language !== lng) void i18n.changeLanguage(lng);
  }, [cfg.lang, i18n]);

  /** One page of a list board, from `offset`: its usable rows, the offset after it, and whether it was the last. */
  const readPage = useCallback(async (offset: number) => {
    const body: Record<string, unknown> = { ...widgetListBody(asked), offset };
    const { data, error } = await invokeJobBoard({ body, timeout: WIDGET_BOARD_TIMEOUT_MS }, { body: widgetObservedBody(asked, body) });
    const d = (data ?? null) as { jobs?: unknown; nextOffset?: unknown; hasMore?: unknown } | null;
    if (error || !d || !Array.isArray(d.jobs)) throw new Error("board");
    const jobs = d.jobs as Row[];
    // The board's own next offset counts the raw rows it read (grouping can serve fewer); else what came back.
    // (Its nextCursor is not used: the board does not page sort=newest by cursor.)
    const nextOffset = Number(d.nextOffset);
    const next = Number.isFinite(nextOffset) && nextOffset > offset ? nextOffset : offset + jobs.length;
    const exhausted = jobs.length === 0 || (typeof d.hasMore === "boolean" ? !d.hasMore : jobs.length < Number(body.limit));
    return { rows: jobs.filter((r) => r && typeof r.id === "string"), next, exhausted };
  }, [asked]);

  /**
   * Reads until a list board has a step of rows to show, then takes them in turns by employer. It reads on
   * while the rows in hand are fewer than two steps or come from fewer employers than the last step showed
   * (one busy employer's later pages would otherwise leave only its own rows), at most two pages for that;
   * a third only while a page of repeats leaves it short of one step. The board saying it ended stops it.
   * A read that fails with a step already in hand shows that step; without one, the step fails (Retry).
   */
  const fill = useCallback(async (p: Paging): Promise<Row[]> => {
    const thin = () => p.pool.length < 2 * cfg.limit || employersIn(p.pool) < Math.max(2, p.lastEmployers);
    for (let i = 0; i < LIST_FETCHES_PER_STEP && !p.exhausted; i++) {
      if (p.pool.length >= cfg.limit && !(i < LIST_FETCHES_FOR_VARIETY && thin())) break;
      let page: Awaited<ReturnType<typeof readPage>>;
      try { page = await readPage(p.next); } catch (e) {
        // A read only for variety that fails leaves the step it already has; one it needed fails the step.
        if (p.pool.length >= cfg.limit) break;
        throw e;
      }
      p.next = page.next;
      p.exhausted = page.exhausted;
      for (const r of page.rows) if (!p.seen.has(r.id)) { p.seen.add(r.id); p.pool.push(r); }
    }
    const step = interleaveByEmployer(p.pool).slice(0, Math.min(cfg.limit, LIST_ROWS_MAX - p.shown));
    const taken = new Set(step.map((r) => r.id));
    p.pool = p.pool.filter((r) => !taken.has(r.id));
    p.shown += step.length;
    p.dry = step.length ? 0 : p.dry + 1;
    if (step.length) p.lastEmployers = employersIn(step);
    return step;
  }, [cfg.limit, readPage]);

  useEffect(() => {
    const mine = ++gen.current;
    paging.current = null;
    if (cfg.listUnknown) { setLoad({ state: "unknown" }); return; }
    setLoad({ state: "loading" });
    if (list) {
      const p: Paging = { pool: [], seen: new Set(), next: 0, exhausted: false, shown: 0, lastEmployers: 0, dry: 0 };
      paging.current = p;
      fill(p)
        .then((rows) => { if (gen.current === mine) setLoad({ state: "done", rows, total: null, canMore: canMore(p) }); })
        .catch(() => { if (gen.current === mine) setLoad({ state: "error" }); });
      return;
    }
    const body = widgetListBody(asked);
    // A board that has not answered in 15 seconds is an error (and, on a list board, Try again).
    invokeJobBoard({ body, timeout: WIDGET_BOARD_TIMEOUT_MS }, { body: widgetObservedBody(asked, body) })
      .then(({ data, error }) => {
        if (gen.current !== mine) return;
        const jobs = (data as { jobs?: unknown } | null)?.jobs;
        if (error || !Array.isArray(jobs)) { setLoad({ state: "error" }); return; }
        const total = Number((data as { total?: unknown }).total);
        setLoad({ state: "done", rows: (jobs as Row[]).filter((r) => r && typeof r.id === "string").slice(0, cfg.limit), total: Number.isFinite(total) ? total : null });
      })
      .catch(() => { if (gen.current === mine) setLoad({ state: "error" }); });
  }, [asked, attempt, cfg.listUnknown, cfg.limit, list, fill]);

  // A list board's next rows, added under the rows it has. A search changed meanwhile drops the answer.
  // While it reads, the button stays (aria-disabled, so focus stays on it) and a second press does nothing.
  const showMore = () => {
    const p = paging.current;
    if (!p || load.state !== "done" || load.more === "loading") return;
    const mine = gen.current;
    const from = load.rows.length;
    setLoad({ ...load, more: "loading" });
    fill(p)
      .then((next) => {
        if (gen.current !== mine) return;
        focusTo.current = next.length ? { row: from } : canMore(p) ? null : "end";
        setSaid(next.length ? t("jobWidget.list.moreCount", "{{count}} more jobs", { count: next.length }) : t("jobWidget.list.none", "No jobs found"));
        setLoad((l) => (l.state === "done" ? { ...l, rows: [...l.rows, ...next], more: undefined, canMore: canMore(p) } : l));
      })
      .catch(() => { if (gen.current === mine) setLoad((l) => (l.state === "done" ? { ...l, more: "error" } : l)); });
  };

  // Where focus lands once an answer is drawn: the first new row, the heading, or the end line.
  useEffect(() => {
    const to = focusTo.current;
    if (!to || load.state === "loading" || (load.state === "done" && load.more === "loading")) return;
    focusTo.current = null;
    const el = root.current;
    if (!el) return;
    if (to === "end") { (el.querySelector("[data-embed-end]") as HTMLElement | null)?.focus(); return; }
    if (to === "retry") {
      const target = (load.state === "error" ? el.querySelector("[data-embed-retry]") : null) as HTMLElement | null;
      if (target) { target.focus(); return; }
    }
    const links = el.querySelectorAll<HTMLElement>("[data-embed-row]");
    const at = typeof to === "object" ? to.row : 0;
    if (to !== "heading" && links[at]) { links[at].focus(); return; }
    if (load.state === "error") { (el.querySelector("[data-embed-retry]") as HTMLElement | null)?.focus(); return; }
    document.getElementById(headingId)?.focus();
  }, [load, headingId]);

  // A control whose own button goes away (place on or off, Retry) asks for focus here, and says so if none came.
  const after = (to: Exclude<FocusTo, null> | "retry") => {
    focusTo.current = to;
    announceEmpty.current = true;
  };
  useEffect(() => {
    if (!announceEmpty.current || load.state === "loading") return;
    announceEmpty.current = false;
    if (load.state === "done" && load.rows.length === 0) setSaid(t("jobWidget.list.none", "No jobs found"));
  }, [load, t, setSaid]);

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
        : cfg.listUnknown
          ? t("jobWidget.list.headingUnknown", "Jobs")
          : t("jobWidget.embed.headingAll", "Latest jobs"));
  const where = [asked.location, cfg.remote ? t("jobWidget.embed.remote", "Remote") : ""].filter(Boolean).join(" · ");
  const seeAll = widgetBoardHref(cfg, cfg.host);
  const checked = (() => {
    if (!list) return "";
    try { return new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${list.checked}T00:00:00Z`)); } catch { return list.checked; }
  })();
  const basis = list ? t("jobWidget.list.basis", "Member of the {{list}}, an employer-level commitment. Not a statement about this job.", { list: list.name }) : "";
  const notice = list
    ? t("jobWidget.list.notice", "Employers listed here are members of the {{list}}, whose members commit to expanding job opportunities for people with criminal records. This is about the company, not any one job: a background check may still apply, and US federal law bars banks and insurers from employing people with certain convictions unless a regulator consents. List checked {{date}}.", { list: LIST_MARK, date: checked }).split(LIST_MARK)
    : [];
  const tagLabel = list ? t("jobWidget.list.tag", "{{list}} member", { list: list.name }) : "";
  const tagNote = list ? t("jobWidget.list.tagNote", "Jobs tagged “{{tag}}” are at member employers: an employer-level commitment, not a statement about the job.", { tag: tagLabel }) : "";
  const more = load.state === "done" && !!list && !!load.canMore;
  // A list board that has shown what it will show says so: the cap, or the board's end.
  const ended = load.state === "done" && !!list && load.rows.length > 0 && !load.canMore;
  const capped = ended && load.state === "done" && load.rows.length >= LIST_ROWS_MAX;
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
      {/* index.html's "Skip to main content" link lands here (it names #main-content on every page). */}
      <main ref={root} id="main-content" tabIndex={-1} aria-labelledby={headingId} className="p-3 sm:p-4 focus:outline-none" data-embed-board="">
        {/* The place wraps under the heading on a narrow frame rather than losing its end ("Los Angeles, CA"). */}
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h1 id={headingId} tabIndex={-1} className="text-base font-semibold leading-tight focus:outline-none">{heading}</h1>
          {where && <span className="min-w-0 break-words text-xs text-muted-foreground" data-embed-where="">{where}</span>}
        </div>
        <p className="sr-only" aria-live="polite" aria-atomic="true" data-embed-live="">{said}</p>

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
              {" "}
              <span data-embed-tag-note="">{tagNote}</span>
            </span>
          </p>
        )}

        {list && anywhere && cfg.location && (
          <p className="mb-3 text-xs text-muted-foreground" data-embed-back="">
            <button type="button" onClick={() => { after("heading"); setAnywhere(false); document.getElementById(headingId)?.focus(); }} className="text-primary underline underline-offset-2">
              {t("jobWidget.list.back", "Back to jobs in {{place}}", { place: cfg.location })}
            </button>
          </p>
        )}

        {load.state === "unknown" && (
          <p className="text-sm text-muted-foreground" data-embed-list-unknown="">
            {t("jobWidget.list.unknown", "This board names an employer list we don't recognize, so it shows no jobs.")}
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
            {list || cfg.listUnknown ? (
              <button type="button" onClick={() => { after("retry"); setAttempt((n) => n + 1); }} className="text-primary underline underline-offset-2" data-embed-retry="">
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
              <button type="button" onClick={() => { after("heading"); setAnywhere(true); document.getElementById(headingId)?.focus(); }} className="text-primary underline underline-offset-2" data-embed-anywhere="">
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
                  <a href={widgetPostingHref(r.id, utm)} target="_blank" rel="noopener" data-embed-row="" className="group block px-3 py-2.5 hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none">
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
                        {tagLabel}
                      </span>
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
        )}

        {ended && (
          <p tabIndex={-1} className="mt-3 text-xs text-muted-foreground focus:outline-none" data-embed-end={capped ? "cap" : "all"}>
            {capped
              ? t("jobWidget.list.endCap", "That's the newest {{max}} jobs. Add role words to narrow it.", { max: LIST_ROWS_MAX })
              : t("jobWidget.list.endAll", "That's every job we have for this search.")}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          {list || cfg.listUnknown ? (
            // The board's own page and the alerts page cannot carry the whole list, so a list board pages here.
            more ? (
              <button type="button" onClick={showMore} aria-disabled={load.state === "done" && load.more === "loading" ? true : undefined} className="font-medium text-primary underline-offset-2 hover:underline aria-disabled:opacity-60" data-embed-more="">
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
      </main>
    </div>
  );
}
