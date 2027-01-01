/**
 * WHAT A TILE'S OPEN ROLES SAY, each figure with its basis one tap away.
 *
 * Read from the board's newest dated open roles (at most DIRECTORY_READ_MAX,
 * get_company_directory_facts): the remote share, the share stating pay,
 * how many were posted in the last 7 days, the most common places, the
 * posted-pay range, the early-career count (round 8) and the newest role's
 * date. Every figure prints only
 * when its reader answered and its base is big enough (TILE_MIN_READ roles
 * for a share or a place, PAY_RANGE_MIN_N for a pay range); nothing prints
 * as 0 for want of an answer. A board name two hiring systems share prints
 * none of it.
 *
 * THE BASIS. Each figure is a button that opens a tooltip naming what was
 * counted, over how many roles, and when; the same sentence is the
 * button's accessible description, so a screen reader hears it too.
 *
 * EARLY-CAREER (hasEntryRoles): "Early-career: K of its N newest roles",
 * printed only when K > 0 over at least TILE_MIN_READ roles read, with a
 * link to the same board's roles filtered to the entry band (/jobs
 * ?experience=entry), the band the reader counts. The basis says it is our
 * classification (stated years, else title words, else the ATS level) and
 * that it can undercount; it is never a grade of the employer.
 *
 * THE 30-DAY TREND (round 9, `trend`): the open roles our board served on
 * seven days five apart (get_company_directory_facts trend_n), drawn as a
 * small line and stated as "Our daily count: A → B in the 30 days to
 * <day>, up/down N" or "no change", dated because the tile's big figure is
 * counted at another moment. The sentence wraps rather than truncate. The direction is the two ends' numbers in words, never a
 * grade; the line's picture is decoration beside that sentence, and its
 * accessible name lists every day and count. The reader answers nothing for
 * a short, gappy or windowed series, and then nothing prints: never a flat
 * line for want of data. It is passed apart from `facts` because a board
 * with no dated roles read still has a served count.
 */
import { useId, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ago as fmtAgo, count as fmtCount, date as fmtDate, money as fmtMoney, percent as fmtPercent } from "@/lib/format";
import {
  DIRECTORY_READ_MAX, PAY_RANGE_MIN_N, TILE_MIN_READ, TREND_SPAN_DAYS, TREND_STEP_DAYS, hasEntryRoles, shareOf, trendChange, trendDays,
  type BoardFacts, type BoardTrend,
} from "./directory-model";

const SPARK_W = 56;
const SPARK_H = 16;
/** The trend's picture: one line in the text colour, scaled to its own range; `label` names every point. */
function Sparkline({ counts, label }: { counts: number[]; label: string }) {
  const lo = Math.min(...counts);
  const hi = Math.max(...counts);
  const pad = 2;
  const y = (v: number) => (hi === lo ? SPARK_H / 2 : pad + (1 - (v - lo) / (hi - lo)) * (SPARK_H - 2 * pad));
  const x = (i: number) => pad + (i * (SPARK_W - 2 * pad)) / (counts.length - 1);
  const pts = counts.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const last = counts.length - 1;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
      width={SPARK_W}
      height={SPARK_H}
      className="inline-block shrink-0 align-middle text-foreground"
      data-tile-sparkline=""
    >
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={x(last)} cy={y(counts[last])} r={1.75} fill="currentColor" />
    </svg>
  );
}

/**
 * A SENTENCE WITH AN ARROW, AS A SCREEN READER SAYS IT (round 16; round 9 LOW):
 * "120 → 140" was read "120 right arrow 140". The arrow stays on screen; the
 * spoken form swaps it for the reader's own word ("to", "bis", "à", ...).
 */
export function spokenArrow(text: string, t: TFunction): string {
  return text.includes("\u2192") ? text.replace(/\s*\u2192\s*/gu, ` ${t("companyProfile.directory.arrowSpoken", "to")} `) : text;
}

function Basis({ children, basis, className, title, spoken }: { children: ReactNode; basis: string; className?: string; title?: string; spoken?: string }) {
  const id = useId();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-describedby={id}
          aria-label={spoken}
          title={title}
          className={`rounded-sm text-left underline decoration-dotted decoration-border-strong underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11 ${className ?? ""}`}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs">{basis}</TooltipContent>
      <span id={id} className="sr-only">{basis}</span>
    </Tooltip>
  );
}

export interface EntryLink {
  /** The board's roles in the entry band: rolesHref(scope, { experience: "entry" }). */
  href: string;
  /** The company's name, for the link's accessible name. */
  company: string;
  /** Click attributes (clickAttrs) the page's analytics read. */
  attrs?: Record<string, string>;
}

/** The daily count's clock time (02:30 UTC, the snapshot cron), in the reader's own digits. */
function snapshotTime(lang: string): string {
  try {
    return new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" }).format(Date.UTC(2000, 0, 1, 2, 30));
  } catch {
    return "02:30";
  }
}

/** The trend's sentence, its basis and its picture's label, or null when there is no series. */
function trendLine(trend: BoardTrend | null | undefined, t: ReturnType<typeof useTranslation>["t"], lang: string) {
  if (!trend) return null;
  const { from, to, change, direction } = trendChange(trend);
  const days = trendDays(trend);
  // The end day is in the sentence: the tile's big figure is counted now, this one at 02:30 UTC that day.
  const opts = { from: fmtCount(from, { lng: lang }), to: fmtCount(to, { lng: lang }), change: fmtCount(change, { lng: lang }), days: fmtCount(TREND_SPAN_DAYS, { lng: lang }), end: fmtDate(days[days.length - 1], { lng: lang }) };
  const text = direction === "up"
    ? t("companyProfile.directory.lineTrendUp", "Our daily count: {{from}} → {{to}} in the {{days}} days to {{end}}, up {{change}}", opts)
    : direction === "down"
    ? t("companyProfile.directory.lineTrendDown", "Our daily count: {{from}} → {{to}} in the {{days}} days to {{end}}, down {{change}}", opts)
    : t("companyProfile.directory.lineTrendFlat", "Our daily count: {{from}} → {{to}} in the {{days}} days to {{end}}, no change", opts);
  const points = days.map((d, i) => t("companyProfile.directory.trendPoint", "{{day}}: {{n}}", { day: fmtDate(d, { lng: lang }), n: fmtCount(trend.counts[i], { lng: lang }) })).join(", ");
  return {
    key: "trend",
    text,
    spoken: spokenArrow(text, t),
    basis: t("companyProfile.directory.lineTrendBasis", "Open roles our board listed for it in our daily count (taken at {{time}} UTC), on {{start}} and every {{step}} days after it up to {{end}}. Our count of the roles we list, not the employer's own total and not a measure of hiring.", { time: snapshotTime(lang), start: fmtDate(days[0], { lng: lang }), end: fmtDate(days[days.length - 1], { lng: lang }), step: fmtCount(TREND_STEP_DAYS, { lng: lang }) }),
    label: t("companyProfile.directory.trendChartLabel", "Open roles over {{days}} days: {{points}}", { days: opts.days, points }),
    counts: trend.counts,
  };
}

export function TileInsights({ facts, stats = true, entryLink = null, trend = null }: { facts: BoardFacts | null; stats?: boolean; entryLink?: EntryLink | null; trend?: BoardTrend | null }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const trendRow = trendLine(trend, t, lang);
  if (!facts || facts.read <= 0) {
    return trendRow ? (
      <TooltipProvider delayDuration={150}>
        <div className="relative z-10 mt-3" data-tile-insights="">
          <ul className="mt-2 space-y-1 text-meta text-muted-foreground">
            <TrendItem row={trendRow} />
          </ul>
        </div>
      </TooltipProvider>
    ) : null;
  }
  const n = fmtCount(facts.read, { lng: lang });
  const ago = facts.readAt ? fmtAgo(facts.readAt, { lng: lang }) : "";
  const enough = facts.read >= TILE_MIN_READ;
  const remote = enough ? shareOf(facts.remote, facts.read) : null;
  const pay = enough ? shareOf(facts.pay, facts.read) : null;
  const week = facts.posted7d;
  const places = enough ? facts.places.slice(0, 2) : [];
  const range = facts.payRange && facts.payRange.n >= PAY_RANGE_MIN_N ? facts.payRange : null;
  const entry = hasEntryRoles(facts) ? facts.entry : null;

  const cells = stats
    ? [
        remote !== null ? {
          key: "remote",
          value: fmtPercent(remote, { lng: lang }),
          label: t("companyProfile.directory.statRemote", "remote"),
          basis: t("companyProfile.directory.statRemoteBasis", "Share of its {{n}} newest dated open roles whose work mode is remote, read {{ago}}.", { n, ago }),
        } : null,
        pay !== null ? {
          key: "pay",
          value: fmtPercent(pay, { lng: lang }),
          label: t("companyProfile.directory.statPay", "state pay"),
          basis: t("companyProfile.directory.statPayBasis", "Share of its {{n}} newest dated open roles that state pay, read {{ago}}.", { n, ago }),
        } : null,
        week !== null ? {
          key: "week",
          value: fmtCount(week, { lng: lang, floor: facts.posted7dCapped }),
          label: t("companyProfile.directory.statWeek", "posted in {{days}} days", { days: fmtCount(7, { lng: lang }) }),
          basis: facts.posted7dCapped && facts.pooled
            ? t("companyProfile.directory.statWeekCappedGroupBasis", "On at least one of its boards, every one of the {{max}} newest open roles we read was posted in the last {{days}} days, so across its boards the week holds at least {{n}}. Read {{ago}}.", { max: fmtCount(DIRECTORY_READ_MAX, { lng: lang }), days: fmtCount(7, { lng: lang }), n: fmtCount(week, { lng: lang }), ago })
            : facts.posted7dCapped
            ? t("companyProfile.directory.statWeekCappedBasis", "Every one of the {{max}} newest open roles we read was posted in the last {{days}} days, so the week holds at least that many. Read {{ago}}.", { max: fmtCount(DIRECTORY_READ_MAX, { lng: lang }), days: fmtCount(7, { lng: lang }), ago })
            : t("companyProfile.directory.statWeekBasis", "Open roles whose stated posting date is in the last {{days}} days, among its {{n}} newest dated open roles, read {{ago}}.", { n, days: fmtCount(7, { lng: lang }), ago }),
        } : null,
      ].filter((c): c is { key: string; value: string; label: string; basis: string } => !!c)
    : [];
  const lines = [
    places.length > 0 ? {
      key: "places",
      text: t("companyProfile.directory.linePlaces", "Most roles in {{places}}", { places: places.map((p) => p.place).join(" · ") }),
      basis: t("companyProfile.directory.linePlacesBasis", "The most common stated locations among its {{n}} newest dated open roles, read {{ago}}. Roles that name no place (remote, multiple locations) are left out.", { n, ago }),
    } : null,
    range ? {
      key: "pay",
      text: range.lo === range.hi
        ? t("companyProfile.directory.linePayOne", "Posted pay about {{lo}} a year", { lo: fmtMoney(range.lo, range.currency, { lng: lang, compact: true }) })
        : t("companyProfile.directory.linePay", "Posted pay {{lo}}–{{hi}} a year", { lo: fmtMoney(range.lo, range.currency, { lng: lang, compact: true }), hi: fmtMoney(range.hi, range.currency, { lng: lang, compact: true }) }),
      basis: t("companyProfile.directory.linePayBasis", "The median stated annual minimum and the median stated annual maximum of {{k}} roles stating pay in {{currency}}, among its {{n}} newest dated open roles, read {{ago}}. Not an offer and not a typical salary.", { k: fmtCount(range.n, { lng: lang }), currency: range.currency, n, ago }),
    } : null,
    entry !== null ? {
      key: "entry",
      text: t("companyProfile.directory.lineEntry", "Early-career: {{k}} of its {{n}} newest roles", { k: fmtCount(entry, { lng: lang }), n }),
      basis: t("companyProfile.directory.lineEntryBasis", "Roles we read as early-career among its {{n}} newest dated open roles, read {{ago}}: a requirement of at most {{years}} years stated in the posting; failing that, intern, trainee, apprentice, junior, graduate or entry-level in the title, or the level the employer's hiring system gives. Our classification; a role that says none of these is not counted, so there may be more. The link opens all of its open early-career roles, which can be more than counted here.", { n, ago, years: fmtCount(2, { lng: lang }) }),
    } : null,
    facts.newestAt ? {
      key: "newest",
      text: t("companyProfile.directory.lineNewest", "Newest role posted {{ago}}", { ago: fmtAgo(facts.newestAt, { lng: lang }) }),
      basis: t("companyProfile.directory.lineNewestBasis", "The newest posting date the employer states among its open roles, read {{ago}}.", { ago }),
    } : null,
  ].filter((l): l is { key: string; text: string; basis: string } => !!l);
  if (cells.length === 0 && lines.length === 0 && !trendRow) return null;

  return (
    <TooltipProvider delayDuration={150}>
      <div className="relative z-10 mt-3" data-tile-insights="">
        {cells.length > 0 ? (
          <ul className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-muted px-2.5 py-2">
            {cells.map((c) => (
              <li key={c.key} className="min-w-0" data-tile-stat={c.key}>
                <Basis basis={c.basis} className="block w-full">
                  <span className="block text-sm font-semibold tabular-nums text-foreground">{c.value}</span>{" "}
                  {/* Two lines, never cut: "posted in 7 d…" hid what the figure counts (round 11). */}
                  <span className="line-clamp-2 block text-xs leading-tight text-muted-foreground">{c.label}</span>
                </Basis>
              </li>
            ))}
          </ul>
        ) : null}
        {lines.length > 0 || trendRow ? (
          <ul className="mt-2 space-y-1 text-meta text-muted-foreground">
            {trendRow ? <TrendItem row={trendRow} /> : null}
            {lines.map((l) => (
              l.key === "entry" && entryLink ? (
                <li key={l.key} className="flex min-w-0 flex-wrap items-baseline gap-x-2" data-tile-line={l.key}>
                  <Basis basis={l.basis} className="min-w-0 whitespace-normal">{l.text}</Basis>
                  <Link
                    to={entryLink.href}
                    className="shrink-0 rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11"
                    data-tile-entry-link=""
                    {...(entryLink.attrs ?? {})}
                  >
                    {t("companyProfile.directory.entryLink", "See them")}
                    {/* The visible words lead the accessible name (WCAG 2.5.3); the company follows for screen readers. */}
                    <span className="sr-only"> {t("companyProfile.directory.entryLinkContext", "(early-career roles at {{company}})", { company: entryLink.company })}</span>
                  </Link>
                </li>
              ) : (
                // A LINE WITH A FIGURE WRAPS, NEVER CUTS (round 11): a clipped "$220K a yea" or
                // "18 hr, 52 min" can state a wrong number. Only the places list, which has no
                // figure, is held to two lines, with a visible ellipsis and the whole list on hover.
                <li key={l.key} className="min-w-0" data-tile-line={l.key}>
                  <Basis basis={l.basis} className={l.key === "places" ? "line-clamp-2 block max-w-full" : "whitespace-normal"} title={l.key === "places" ? l.text : undefined}>{l.text}</Basis>
                </li>
              )
            ))}
          </ul>
        ) : null}
      </div>
    </TooltipProvider>
  );
}

function TrendItem({ row }: { row: NonNullable<ReturnType<typeof trendLine>> }) {
  return (
    // Wraps, never truncates: a clipped "120 → 1…" would state a wrong number.
    <li className="flex min-w-0 items-start gap-2" data-tile-line="trend">
      <span className="mt-0.5 shrink-0"><Sparkline counts={row.counts} label={row.label} /></span>
      <Basis basis={row.basis} spoken={row.spoken} className="min-w-0 whitespace-normal">{row.text}</Basis>
    </li>
  );
}
