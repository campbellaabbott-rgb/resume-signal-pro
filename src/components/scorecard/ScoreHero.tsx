import { useEffect, useState } from "react";
import { 
  Sparkles, RefreshCw, Loader2, Zap, HelpCircle, X,
  Briefcase, TrendingUp, AlertTriangle, CheckCircle2, FileCheck, Target, Award
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";
import { postTrackEvent } from "@/lib/track-transport";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { bandTone, scoreBand, scoreTone } from "@/lib/score-bands";
import { scanIndustryLabel } from "@/config/scan-industries";

interface ScoreHeroProps {
  candidateName?: string | null;
  currentRole?: string;
  industry: string;
  atsScoreEstimate: number;
  experienceLevel: { level: string; yearsEstimate: string };
  formatGrade: string;
  redFlagsCount: number;
  keywordsCount: number;
  quickWinsCount: number;
  quantificationScore?: number;
  bulletImpactScore?: number;
  isCached?: boolean;
  onForceReanalyze?: () => void;
  isLoading?: boolean;
  eliteSignalsCount?: number;
  projectedScore?: number;
}

const getExperienceLevelKey = (level: string) => {
  if (level === "entry") return "entry";
  if (level === "mid") return "mid";
  if (level === "senior") return "senior";
  return "executive";
};


// SVG radial gauge component
function RadialGauge({ score, size = 140, strokeWidth = 10 }: { score: number; size?: number; strokeWidth?: number }) {
  const [animatedScore, setAnimatedScore] = useState(0);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  // Show 270 degrees of arc (3/4 circle)
  const arcLength = circumference * 0.75;
  const offset = arcLength - (arcLength * animatedScore) / 100;

  // Eased count-up: the number climbs with the arc, and the color transitions
  // red → amber → green as it passes each band, landing on the final verdict.
  useEffect(() => {
    const duration = 1200;
    const start = performance.now();
    let raf: number;
    const tick = (now: number) => {
      const p = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3); // ease-out cubic
      setAnimatedScore(Math.round(score * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [score]);

  // One set of bands for the whole report (src/lib/score-bands.ts, S13-019):
  // the scanner's own rubric, 85/70/50. Colour follows the ANIMATED value so
  // it visibly shifts bands during the climb; the label and the data
  // attributes name where the final score lands.
  const getColor = () => `hsl(var(--${scoreTone(animatedScore)}))`;

  const { t } = useTranslation();
  const band = scoreBand(score);
  const label = {
    excellent: t("scoreHero.gauge.excellent"),
    good: t("scoreHero.gauge.good"),
    fair: t("scoreHero.gauge.needsImprovement"),
    weak: t("scoreHero.gauge.poor"),
  }[band];

  return (
    <div
      className="relative flex items-center justify-center"
      style={{ width: size, height: size }}
      data-score-band={band}
      data-score-tone={bandTone(band)}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="transform rotate-[135deg]"
      >
        {/* Background arc */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="hsl(var(--muted))"
          strokeWidth={strokeWidth}
          strokeDasharray={`${arcLength} ${circumference}`}
          strokeLinecap="round"
        />
        {/* Score arc */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={getColor()}
          strokeWidth={strokeWidth}
          strokeDasharray={`${arcLength} ${circumference}`}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-1000 ease-out"
          // The glow is the band's own token at 45%: a hex alpha appended to an
          // hsl() string was invalid CSS, so the arc never glowed.
          style={{ filter: `drop-shadow(0 0 8px hsl(var(--${scoreTone(animatedScore)}) / 0.45))` }}
        />
      </svg>
      {/* Center text */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className="text-3xl font-bold tabular-nums transition-colors duration-500"
          style={{ color: getColor() }}
        >
          {animatedScore}
        </span>
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider mt-0.5">
          {label}
        </span>
      </div>
    </div>
  );
}

// Mini stat pill
function StatPill({ 
  icon: Icon, 
  label, 
  value, 
  status 
}: { 
  icon: typeof Award; 
  label: string; 
  value: string; 
  status: "success" | "warning" | "destructive" | "muted";
}) {
  const statusColors = {
    success: "text-success",
    warning: "text-warning",
    destructive: "text-destructive",
    muted: "text-muted-foreground",
  };

  return (
    <div className="flex flex-col items-center gap-1 min-w-0">
      <div className={cn("flex items-center gap-1", statusColors[status])}>
        <Icon className="w-3.5 h-3.5 shrink-0" />
        <span className="text-sm font-semibold tabular-nums">{value}</span>
      </div>
      <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider truncate">
        {label}
      </span>
    </div>
  );
}

export function ScoreHero({
  candidateName,
  currentRole,
  industry,
  atsScoreEstimate,
  experienceLevel,
  formatGrade,
  redFlagsCount,
  keywordsCount,
  quickWinsCount,
  quantificationScore,
  bulletImpactScore,
  isCached,
  onForceReanalyze,
  isLoading,
  eliteSignalsCount = 0,
  projectedScore,
}: ScoreHeroProps) {
  const { t } = useTranslation();

  const gradeStatus = (grade: string): "success" | "warning" | "destructive" => {
    if (grade === "A" || grade === "B") return "success";
    if (grade === "C") return "warning";
    return "destructive";
  };

  const firstName = candidateName?.split(" ")[0];
  // The industry in the words the report's "We read this as" select and the
  // industry card use, in the reader's language (S13-018): the hero used to
  // title-case the raw id, so an HR résumé read "Hr" here and "HR" there.
  const displayIndustry = scanIndustryLabel(industry, t);

  return (
    <div className="mb-6">
      {/* Cached notice */}
      {isCached && onForceReanalyze && (
        <div className="flex items-center justify-center gap-3 px-4 py-2 mb-4 rounded-lg border border-border bg-card/50">
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Zap className="w-3.5 h-3.5 text-primary" />
            <span>{t("scoreHero.showingSaved")}</span>
          </div>
          <div className="h-3.5 w-px bg-border" />
          <button
            onClick={() => {
              postTrackEvent({
                testName: 'cache_reanalyze',
                variant: 'button_click',
                eventType: 'conversion',
                metadata: { source: 'score_hero' }
              });
              onForceReanalyze();
            }}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:text-primary/80 transition-colors"
          >
            {isLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {t("scoreHero.reanalyze")}
          </button>
        </div>
      )}

      {/* Main hero card */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-surface">
        {/* Top row: badge */}
        <div className="flex items-center justify-between mb-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-success/10 text-success text-xs font-semibold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            {t("scoreHero.analysisComplete")}
          </div>
          {eliteSignalsCount > 0 && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-warning/10 text-warning text-xs font-semibold">
              <Award className="w-3.5 h-3.5" />
              {t("scoreHero.eliteSignal", { count: eliteSignalsCount })}
            </div>
          )}
        </div>

        {/* Center: Gauge + info. Below sm the gauge stacks above the info
            block: side by side, a 140 px gauge left a phone ~100 px for the
            role chip, and "Registered Nurse" widened the page (S13-023). */}
        <div data-hero-row className="flex flex-col items-center gap-4 sm:flex-row sm:gap-8">
          {/* Radial gauge */}
          <div className="shrink-0">
            <RadialGauge score={atsScoreEstimate} />
          </div>

          {/* Info block */}
          <div data-hero-info className="w-full min-w-0 sm:flex-1">
            <h3 className="text-lg sm:text-xl font-bold text-foreground mb-1 truncate">
              {firstName
                ? t("scoreHero.greeting", { name: firstName })
                : t("scoreHero.defaultTitle")
              }
            </h3>
            {/* What the score reads, not what a screen will do with it: the
                line under the greeting used to predict an ATS outcome from
                three score thresholds with no data behind them (the review of
                2026-10-27). */}
            <p className="text-sm font-medium mb-2 text-muted-foreground">{t("scoreHero.basis")}</p>
            {currentRole && (
              // Capped at its container, with the role (never the label)
              // truncating: a long title ends in an ellipsis inside the card.
              <div data-current-role-chip className="flex w-fit max-w-full min-w-0 items-center gap-1.5 px-2.5 py-1 mb-2 rounded-lg bg-primary/10 border border-primary/20 text-xs font-medium text-primary">
                <Briefcase className="w-3 h-3 shrink-0" />
                <span className="shrink-0 text-muted-foreground">{t("scoreHero.currentRole")}</span>
                <span data-current-role className="min-w-0 truncate font-semibold" title={currentRole}>{currentRole}</span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground mb-3">
              <span data-hero-industry className="text-foreground/80">{displayIndustry}</span>
              <span className="text-border">•</span>
              <span>{t(`scoreHero.experienceLevel.${getExperienceLevelKey(experienceLevel.level)}`)}</span>
            </div>

            {/* Quick status row */}
            <div className="flex items-center gap-3 text-xs flex-wrap">
              {redFlagsCount > 0 ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-destructive/10 text-destructive font-medium">
                  <AlertTriangle className="w-3 h-3" />
                  {t("scoreHero.issue", { count: redFlagsCount })}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success/10 text-success font-medium">
                  <CheckCircle2 className="w-3 h-3" />
                  {t("scoreHero.noRedFlags")}
                </span>
              )}
              {quickWinsCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                  <TrendingUp className="w-3 h-3" />
                  {t("scoreHero.quickFix", { count: quickWinsCount })}
                </span>
              )}
            </div>

            {/* Projected score — shows potential after fixing quick wins */}
            {projectedScore && projectedScore > atsScoreEstimate && (
              <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-success/10 border border-success/20 text-xs font-medium text-success">
                <TrendingUp className="w-3.5 h-3.5" />
                {/* In the reader's language (S13-122), with the simulator's basis. */}
                <span data-hero-projection title={t("freeResults.scoreSimulator.basis")}>
                  {t("scoreHero.projection.lead")} <span className="font-bold text-sm">{projectedScore}</span>
                  <span className="text-success/70 ml-0.5">{t("scoreHero.projection.gain", { count: projectedScore - atsScoreEstimate })}</span>
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Bottom stats strip */}
        <div className="mt-5 pt-5 border-t border-border">
          <div className="grid grid-cols-4 sm:grid-cols-5 gap-4">
            <StatPill
              icon={FileCheck}
              label={t("scoreHero.stats.format")}
              value={formatGrade}
              status={gradeStatus(formatGrade)}
            />
            <StatPill
              icon={Target}
              label={t("scoreHero.stats.keywords")}
              value={`${keywordsCount}`}
              status={keywordsCount > 6 ? "destructive" : keywordsCount > 3 ? "warning" : "success"}
            />
            <StatPill
              icon={TrendingUp}
              label={t("scoreHero.stats.metrics")}
              value={quantificationScore !== undefined ? `${quantificationScore}%` : "—"}
              status={
                quantificationScore === undefined ? "muted"
                : quantificationScore >= 60 ? "success"
                : quantificationScore >= 40 ? "warning"
                : "destructive"
              }
            />
            <StatPill
              icon={Briefcase}
              label={t("scoreHero.stats.impact")}
              value={bulletImpactScore !== undefined ? `${bulletImpactScore}%` : "—"}
              status={
                bulletImpactScore === undefined ? "muted"
                : bulletImpactScore >= 60 ? "success"
                : bulletImpactScore >= 40 ? "warning"
                : "destructive"
              }
            />
            {/* 5th stat only on sm+ */}
            <div className="hidden sm:flex">
              <StatPill
                icon={AlertTriangle}
                label={t("scoreHero.stats.flags")}
                value={`${redFlagsCount}`}
                status={redFlagsCount === 0 ? "success" : redFlagsCount <= 2 ? "warning" : "destructive"}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
