/**
 * THE FREE REPORT AS A MARKDOWN FILE (accounts round 5, the round's new
 * feature). The report on screen, as a file the reader keeps: the score, what
 * to fix first, the fix plan, the quick wins, the keywords, the weak phrases
 * and the rewrites, in the reader's language, built on the device from the
 * report the page already holds. No server call, nothing stored.
 *
 * Plain Markdown, so it opens in any editor and can be handed to Claude or
 * ChatGPT to work through the fixes. A fix plan's points are the difference
 * between its projected scores, so they add up even where the projection is
 * clamped near 100 (audit M15). Every list is capped, with a count of the
 * rest, so a huge report is still a readable file. Pure.
 */

type Translate = (key: string, options?: Record<string, unknown>) => string;

export interface ReportForMarkdown {
  candidateName?: string | null;
  atsScoreEstimate?: number | null;
  scoreBand?: { low: number; high: number } | null;
  projectedScore?: number | null;
  formatGrade?: string | null;
  formatIssue?: string | null;
  topStrength?: { title?: string; description?: string } | null;
  redFlags?: Array<{ issue?: string; impact?: string; severity?: string }> | null;
  fixRoadmap?: { steps?: Array<{ order?: number; step?: string; minutes?: number; scoreImpact?: number; projectedScoreAfter?: number }>; totalMinutes?: number } | null;
  quickWins?: Array<{ fix?: string; timeEstimate?: string; impact?: string }> | null;
  keywords?: Array<{ keyword?: string; reason?: string }> | null;
  weakPhrases?: Array<{ phrase?: string; suggestion?: string }> | null;
  sampleRewrite?: { before?: string; after?: string } | null;
  additionalRewrites?: Array<{ before?: string; after?: string }> | null;
  sectionCheck?: { missingSections?: string[] } | null;
  reportMeta?: { reportId?: string; generatedAt?: string } | null;
  partialResults?: boolean | null;
}

/** The most items any one list prints; the rest are counted. */
export const MARKDOWN_LIST_CAP = 50;

/** One line of text: no line breaks, no runs of spaces, trimmed. */
const line = (v: unknown): string => String(v ?? "").replace(/\s+/g, " ").trim();
const finite = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function capped<T>(items: T[] | null | undefined, t: Translate, render: (item: T, i: number) => string | null): string[] {
  const kept = (items ?? []).map(render).filter((s): s is string => !!s);
  if (kept.length <= MARKDOWN_LIST_CAP) return kept;
  return [...kept.slice(0, MARKDOWN_LIST_CAP), `- ${t("freeScanPage.download.md.more", { count: kept.length - MARKDOWN_LIST_CAP })}`];
}

export function reportMarkdown(
  report: ReportForMarkdown,
  t: Translate,
  opts: { language: string; siteUrl?: string; now?: Date },
): string {
  const out: string[] = [];
  let sections = 0;
  const section = (heading: string, body: string[]) => {
    if (body.length === 0) return;
    sections += 1;
    out.push("", `## ${heading}`, "", ...body);
  };
  const generated = report.reportMeta?.generatedAt ? new Date(report.reportMeta.generatedAt) : (opts.now ?? new Date());
  const date = Number.isNaN(generated.getTime()) ? "" : generated.toLocaleDateString(opts.language);

  out.push(`# ${t("freeScanPage.download.md.title")}`);
  const sub = [line(report.candidateName), date].filter(Boolean).join(" · ");
  if (sub) out.push("", sub);
  if (report.partialResults) out.push("", `> ${t("freeScanPage.download.md.partial")}`);

  const score = finite(report.atsScoreEstimate);
  const scoreLines: string[] = [];
  if (score !== null) {
    const band = report.scoreBand && finite(report.scoreBand.low) !== null && finite(report.scoreBand.high) !== null
      ? ` ${t("freeScanPage.download.md.band", { low: report.scoreBand.low, high: report.scoreBand.high })}`
      : "";
    scoreLines.push(`- ${t("freeScanPage.download.md.score", { score })}${band}`);
    const projected = finite(report.projectedScore);
    if (projected !== null && projected > score) scoreLines.push(`- ${t("freeScanPage.download.md.projected", { score: projected })}`);
  }
  if (line(report.formatGrade)) {
    const issue = line(report.formatIssue);
    scoreLines.push(`- ${t("freeScanPage.download.md.format", { grade: line(report.formatGrade) })}${issue ? ` — ${issue}` : ""}`);
  }
  section(t("freeScanPage.download.md.scoreHeading"), scoreLines);

  if (report.topStrength && line(report.topStrength.title)) {
    const d = line(report.topStrength.description);
    section(t("freeScanPage.download.md.strength"), [`**${line(report.topStrength.title)}**${d ? ` — ${d}` : ""}`]);
  }

  section(t("freeScanPage.download.md.fixFirst"), capped(report.redFlags, t, (f) => {
    const issue = line(f.issue);
    if (!issue) return null;
    const impact = line(f.impact);
    return `- **${issue}**${impact ? ` — ${impact}` : ""}`;
  }));

  // The fix plan: each step's points are what its projection added to the
  // one before it, never below 0.
  {
    const steps = (report.fixRoadmap?.steps ?? []).filter((s) => line(s.step));
    let previous = score;
    const rows = capped(steps, t, (s, i) => {
      const after = finite(s.projectedScoreAfter);
      const points = after !== null && previous !== null ? Math.max(0, Math.round(after - previous)) : finite(s.scoreImpact);
      if (after !== null) previous = Math.max(previous ?? after, after);
      const minutes = finite(s.minutes);
      const bits = [
        minutes !== null ? t("freeScanPage.download.md.minutes", { minutes }) : "",
        points !== null && points > 0 ? t("freeScanPage.download.md.points", { points }) : "",
        after !== null ? t("freeScanPage.download.md.after", { score: after }) : "",
      ].filter(Boolean).join(", ");
      return `${finite(s.order) ?? i + 1}. ${line(s.step)}${bits ? ` (${bits})` : ""}`;
    });
    const total = finite(report.fixRoadmap?.totalMinutes);
    section(total !== null ? t("freeScanPage.download.md.planMinutes", { minutes: total }) : t("freeScanPage.download.md.plan"), rows);
  }

  section(t("freeScanPage.download.md.quickWins"), capped(report.quickWins, t, (w) => {
    const fix = line(w.fix);
    if (!fix) return null;
    const time = line(w.timeEstimate);
    return `- ${fix}${time ? ` (${time})` : ""}`;
  }));

  section(t("freeScanPage.download.md.keywords"), capped(report.keywords, t, (k) => {
    const kw = line(k.keyword);
    if (!kw) return null;
    const reason = line(k.reason);
    return `- **${kw}**${reason ? ` — ${reason}` : ""}`;
  }));

  section(t("freeScanPage.download.md.weakPhrases"), capped(report.weakPhrases, t, (p) => {
    const phrase = line(p.phrase);
    if (!phrase) return null;
    const s = line(p.suggestion);
    return `- "${phrase}"${s ? ` → ${s}` : ""}`;
  }));

  {
    const seen = new Set<string>();
    const rewrites = [report.sampleRewrite, ...(report.additionalRewrites ?? [])].filter((r): r is { before?: string; after?: string } => {
      if (!r || !line(r.after)) return false;
      const key = line(r.after);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    section(t("freeScanPage.download.md.rewrites"), capped(rewrites, t, (r) => {
      const before = line(r.before);
      return [
        before ? `- ${t("freeScanPage.download.md.before")}: ${before}` : null,
        `${before ? "  " : "- "}${t("freeScanPage.download.md.afterLabel")}: ${line(r.after)}`,
      ].filter(Boolean).join("\n");
    }));
  }

  section(t("freeScanPage.download.md.missing"), capped(report.sectionCheck?.missingSections, t, (s) => (line(s) ? `- ${line(s)}` : null)));

  if (sections === 0) out.push("", t("freeScanPage.download.md.empty"));

  out.push("", "---", "", t("freeScanPage.download.md.footer", { site: opts.siteUrl ?? "https://resumebooster.work" }));
  if (report.reportMeta?.reportId) out.push("", t("freeScanPage.download.md.reportId", { id: line(report.reportMeta.reportId) }));
  return `${out.join("\n")}\n`;
}

/** The file's name: the report's date, never the person's name. */
export function reportMarkdownFileName(now: Date = new Date()): string {
  const d = Number.isNaN(now.getTime()) ? new Date() : now;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `resume-report-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.md`;
}
