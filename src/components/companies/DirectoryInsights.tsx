/**
 * WHAT THE BOARDS SAY: three short ranked lists over the employers read so
 * far (the well-known tiles and the directory rows on screen), each line a
 * link into that employer's open roles on our board.
 *
 *   Most remote-friendly   share of the newest dated open roles marked remote
 *   Most often state pay   share of those roles stating any pay
 *   Growing this week      get_company_growth's "grew", with its rate
 *
 * A share ranks only over at least INSIGHT_MIN_READ roles read; a list with
 * nothing to rank is not drawn. "Fills fast" is not here: the fill curve is
 * one expensive read per employer, so it lives in each card's "More about".
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { count as fmtCount, percent as fmtPercent } from "@/lib/format";
import { INSIGHT_MIN_READ, insightRows, rolesHref, type InsightKind, type RowView } from "./directory-model";
import { clickAttrs } from "./RoleLinks";

export function DirectoryInsights({ views, growthDays }: { views: RowView[]; growthDays: number }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const lists: Array<{ kind: InsightKind; title: string; value: (v: number) => string }> = [
    { kind: "remote", title: t("companyProfile.directory.insightRemote", "Most remote-friendly"), value: (v) => t("companyProfile.directory.insightRemoteValue", "{{pct}} remote", { pct: fmtPercent(v, { lng: lang }) }) },
    { kind: "pay", title: t("companyProfile.directory.insightPay", "Most often state pay"), value: (v) => t("companyProfile.directory.insightPayValue", "pay on {{pct}}", { pct: fmtPercent(v, { lng: lang }) }) },
    { kind: "growing", title: t("companyProfile.directory.insightGrowing", "Growing this week"), value: (v) => t("companyProfile.directory.insightGrowingValue", "up {{pct}}", { pct: fmtPercent(v, { lng: lang }) }) },
  ];
  // A "top" list of one or two employers ranks nothing: it prints from three.
  const ranked = lists.map((l) => ({ ...l, rows: insightRows(views, l.kind) })).filter((l) => l.rows.length >= 3);
  if (ranked.length === 0) return null;
  const hasShare = ranked.some((l) => l.kind !== "growing");
  const hasGrowth = ranked.some((l) => l.kind === "growing");
  return (
    <section aria-labelledby="directory-insights" className="mb-14" data-directory-insights="">
      <h2 id="directory-insights" className="mb-4 text-2xl font-semibold tracking-tight text-foreground">
        {t("companyProfile.directory.insightsTitle", "What the boards say")}
      </h2>
      <div className="grid gap-3 md:grid-cols-3">
        {ranked.map((l) => (
          <div key={l.kind} className="rounded-xl border border-border bg-card p-5 shadow-xs" data-directory-insight={l.kind}>
            <h3 className="text-sm font-semibold text-foreground">{l.title}</h3>
            <ol className="mt-2 space-y-1.5 text-sm">
              {l.rows.map(({ view, value }) => (
                <li key={view.row.token} className="flex items-baseline justify-between gap-2">
                  <Link
                    to={view.row.href ?? rolesHref(view.row.scope)}
                    className="min-w-0 truncate text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary coarse:inline-flex coarse:min-h-11 coarse:items-center"
                    {...clickAttrs(view.row.token, "roles", "insight")}
                  >
                    {view.row.name}
                  </Link>
                  <span className="shrink-0 text-meta text-muted-foreground">{l.value(value)}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-subtle-foreground" data-directory-insights-basis="">
        {hasShare ? t("companyProfile.directory.insightBasis", "Among the employers read so far, each share from at least {{min}} of its newest dated open roles.", { min: fmtCount(INSIGHT_MIN_READ, { lng: lang }) }) : null}
        {hasShare && hasGrowth ? " " : null}
        {hasGrowth ? t("companyProfile.directory.insightGrowingBasis", "From our daily count of each board's roles, {{days}} days apart.", { days: fmtCount(growthDays, { lng: lang }) }) : null}
      </p>
    </section>
  );
}
