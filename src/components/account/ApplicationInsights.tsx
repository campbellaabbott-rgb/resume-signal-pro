/**
 * APPLICATION INSIGHTS, OVER THE TRACKER (account, 2026-12-19).
 *
 * Four figures from the person's own rows (applied this month, replies, reply
 * rate, median days to a reply), what got replies by where the job came from
 * and by role, and one plain next step when the numbers say something. The
 * arithmetic and its floors are lib/application-insights; nothing here reads
 * another account or prints a benchmark.
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BarChart3, Lightbulb, Loader2 } from "lucide-react";
import { count as fmtCount } from "@/lib/format";
import {
  computeInsights, MEDIAN_MIN_REPLIES, RATE_MIN_APPLICATIONS,
  type InsightRow, type NextStep, type Source,
} from "@/lib/application-insights";

export interface ApplicationInsightsProps {
  rows: ReadonlyArray<InsightRow>;
  /** The tracker's first read has not landed. */
  loading?: boolean;
  /** The tracker could not be read (the page says so above). */
  failed?: boolean;
  now?: Date;
}

export function ApplicationInsights({ rows, loading, failed, now }: ApplicationInsightsProps) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const n = (x: number) => fmtCount(x, { lng });

  const shell = (body: ReactNode) => (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 mb-6" data-testid="application-insights" aria-labelledby="insights-title">
      <div className="flex items-center gap-2 mb-3">
        <BarChart3 className="w-4 h-4 text-primary" />
        <h2 id="insights-title" className="font-semibold text-foreground text-sm">{t("accountView.insightsTitle", "What your applications are telling you")}</h2>
      </div>
      {body}
    </section>
  );

  if (failed) return null;
  if (loading) {
    return shell(
      <p className="flex items-center gap-2 text-xs text-muted-foreground" data-insights-state="loading">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        {t("accountView.insightsLoading", "Reading your applications…")}
      </p>,
    );
  }

  const ins = computeInsights(rows, now);
  if (ins.applications === 0) {
    return shell(
      <p className="text-xs text-muted-foreground" data-insights-state="empty">
        {t("accountView.insightsEmpty", "When you apply, mark the job Applied here, and move it on when they reply. This panel then shows your reply rate, how long replies take and which jobs answer.")}
      </p>,
    );
  }

  const sourceName = (s: Source) =>
    s === "board" ? t("accountView.insightsSourceBoard", "Jobs from our board")
      : s === "service" ? t("accountView.insightsSourceService", "Sent by the apply agent")
        : t("accountView.insightsSourceManual", "Jobs you added yourself");

  const tiles: Array<{ key: string; value: string; label: string; note?: string }> = [
    { key: "month", value: n(ins.appliedThisMonth), label: t("accountView.insightsMonth", "Applied this month") },
    { key: "replies", value: n(ins.replies), label: t("accountView.insightsReplies", { count: ins.applications, n: n(ins.applications), defaultValue: ins.applications === 1 ? "Replies of {{n}} application" : "Replies of {{n}} applications" }) },
    {
      key: "rate",
      value: ins.replyRate !== null ? `${ins.replyRate}%` : "–",
      label: t("accountView.insightsRate", "Reply rate"),
      note: ins.replyRate === null ? t("accountView.insightsRateNeed", "Shown from {{min}} applications", { min: RATE_MIN_APPLICATIONS }) : undefined,
    },
    {
      key: "median",
      value: ins.medianDaysToReply !== null ? t("accountView.insightsDays", { count: ins.medianDaysToReply, d: n(ins.medianDaysToReply), defaultValue: ins.medianDaysToReply === 1 ? "{{d}} day" : "{{d}} days" }) : "–",
      label: t("accountView.insightsMedian", "Typical wait for a reply"),
      note: ins.medianDaysToReply === null
        ? t("accountView.insightsMedianNeed", "Shown from {{min}} dated replies", { min: MEDIAN_MIN_REPLIES })
        : t("accountView.insightsMedianBasis", "Median over {{n}} replies, from the day you applied to the day you moved the row", { n: n(ins.datedReplies) }),
    },
  ];

  return shell(
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3" data-insights-state="ready">
        {tiles.map((x) => (
          <div key={x.key} className="rounded-xl border border-border bg-background px-3 py-2" data-insight={x.key}>
            <p className="text-lg font-bold text-foreground tabular-nums">{x.value}</p>
            <p className="text-xs text-muted-foreground">{x.label}</p>
            {x.note && <p className="text-xs text-muted-foreground mt-0.5">{x.note}</p>}
          </div>
        ))}
      </div>
      {(ins.replies > 0 && (ins.bySource.length > 1 || ins.repliedRoles.length > 0)) && (
        <div className="mb-3" data-testid="insights-what-worked">
          <p className="text-xs font-semibold text-foreground mb-1">{t("accountView.insightsWorked", "What got replies")}</p>
          <ul className="space-y-0.5 text-xs text-muted-foreground">
            {ins.bySource.length > 1 && ins.bySource.map((s) => (
              <li key={s.source} data-insight-source={s.source}>
                {t("accountView.insightsTally", "{{what}}: {{r}} of {{a}} replied", { what: sourceName(s.source), r: n(s.replies), a: n(s.applied) })}
              </li>
            ))}
            {ins.repliedRoles.map((r) => (
              <li key={r.role} data-insight-role="">
                {t("accountView.insightsTally", "{{what}}: {{r}} of {{a}} replied", { what: r.role, r: n(r.replies), a: n(r.applied) })}
              </li>
            ))}
          </ul>
        </div>
      )}
      {ins.next && <NextStepLine step={ins.next} n={n} />}
    </>,
  );
}

function NextStepLine({ step, n }: { step: NextStep; n: (x: number) => string }) {
  const { t } = useTranslation();
  let text = "";
  let link: { to: string; label: string } | null = null;
  switch (step.kind) {
    case "noReplies":
      text = t("accountView.insightsNextNoReplies", "No replies after {{n}} applications. Before sending more, run the fit check on your top 3 saved jobs and add the missing terms your experience supports.", { n: n(step.n) });
      link = { to: "#pipeline", label: t("accountView.insightsGoTracker", "Go to your tracker") };
      break;
    case "lowRate":
      text = t("accountView.insightsNextLowRate", "{{pct}}% of your {{n}} applications got a reply. Check each posting's fit before you send, and tailor your résumé to the terms it asks for.", { pct: step.pct, n: n(step.n) });
      link = { to: "#jobs-for-you", label: t("accountView.insightsGoMatches", "See jobs that fit your résumé") };
      break;
    case "sourceEdge": {
      const v = { ar: n(step.a.replies), aa: n(step.a.applied), br: n(step.b.replies), ba: n(step.b.applied) };
      text = step.better === "board"
        ? t("accountView.insightsNextSourceBoard", "Jobs you found on our board got replies more often ({{ar}} of {{aa}}) than jobs you added yourself ({{br}} of {{ba}}). Look there first.", v)
        : t("accountView.insightsNextSourceManual", "Jobs you added yourself got replies more often ({{ar}} of {{aa}}) than jobs from our board ({{br}} of {{ba}}). Keep using the places that answer you.", v);
      if (step.better === "board") link = { to: "#jobs-for-you", label: t("accountView.insightsGoMatches", "See jobs that fit your résumé") };
      break;
    }
    case "roleEdge":
      text = t("accountView.insightsNextRole", "{{role}} roles answer you most often ({{r}} of {{a}} replied). Look for more of them.", { role: step.role, r: n(step.tally.replies), a: n(step.tally.applied) });
      link = { to: `/jobs?q=${encodeURIComponent(step.role)}`, label: t("accountView.insightsSearchRole", "Search the board") };
      break;
    case "nothingThisMonth":
      text = t("accountView.insightsNextNothing", "Nothing sent this month yet. Start with the jobs matched to your résumé.");
      link = { to: "#jobs-for-you", label: t("accountView.insightsGoMatches", "See jobs that fit your résumé") };
      break;
    case "keepLogging":
      text = t("accountView.insightsNextKeep", { count: step.need, n: n(step.need), defaultValue: step.need === 1 ? "Log {{n}} more application and the reply rate appears. Move each one on when they answer, rejections included." : "Log {{n}} more applications and the reply rate appears. Move each one on when they answer, rejections included." });
      break;
  }
  return (
    <div className="flex items-start gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3 py-2" data-testid="insights-next" data-next={step.kind}>
      <Lightbulb className="w-4 h-4 text-primary shrink-0 mt-0.5" />
      <p className="text-xs text-foreground">
        {text}
        {link && (
          <>
            {" "}
            {link.to.startsWith("#")
              ? <a href={link.to} className="font-semibold text-primary hover:underline">{link.label}</a>
              : <Link to={link.to} className="font-semibold text-primary hover:underline">{link.label}</Link>}
          </>
        )}
      </p>
    </div>
  );
}
