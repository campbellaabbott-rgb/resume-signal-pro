import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Download, Share2, Wrench, ArrowRight, Scale, Globe } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { fixLabel } from "@/lib/fix-labels";
import { PROJECTION_CEILING } from "../../supabase/functions/free-keyword-scan/score-projection";
import { SHARE_SITE } from "./ShareableScoreCard";
import { scoreTone, TONE_HEX } from "@/lib/score-bands";
import { scanIndustryLabel } from "@/config/scan-industries";
import { nativeHeadingSections } from "@/lib/ats-parse-simulator";

/* ============================================================
 * New free-report insight cards:
 *  - ScoreSimulatorCard: interactive before/after — check fixes, watch the score move
 *  - AtsVendorChecksCard: how Workday/Greenhouse/Lever/iCIMS handle THIS resume
 *  - WeakestBulletsCard: 3 worst bullets, graded, rewritten where the scan could ground a rewrite
 *  - CareerBridgeCard: transferable-skills map for career changers
 *  - ScoreAuditCard: "why this score" — every point accounted for
 *  - ShareScoreCard: downloadable branded score-card image
 * ============================================================ */

// ---------- Score simulator ----------

/**
 * The simulator reads the scanner's projection rule (score-projection.ts,
 * S13-058): the score the boxes project is never below the score it started
 * from and never above PROJECTION_CEILING, and the gain it prints is the
 * gain the bar shows. It used to cap the projection at the ceiling but print
 * the boxes' whole sum, so a 90 with three fixes read "Projected: 95 (+16
 * points)", and a score already above the ceiling projected DOWN to it. Its
 * words come from the reader's locale, the fix steps from their code
 * (S13-122).
 */
export function ScoreSimulatorCard({
  atsScore,
  fixes,
}: {
  atsScore: number;
  fixes: Array<{ label: string; impact: number; code?: unknown; params?: unknown }>;
}) {
  const { t } = useTranslation();
  const [checked, setChecked] = useState<boolean[]>(() => fixes.map(() => false));
  if (!fixes.length) return null;

  const checkedSum = fixes.reduce((sum, f, i) => sum + (checked[i] ? f.impact : 0), 0);
  const anyChecked = checked.some(Boolean);
  const projected = Math.max(atsScore, Math.min(PROJECTION_CEILING, atsScore + checkedSum));
  const gain = projected - atsScore;
  const pct = (n: number) => `${Math.min(100, Math.max(0, n))}%`;

  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-2 mb-1">
        <Wrench className="w-4 h-4 text-primary" />
        <h3 className="font-semibold text-foreground">{t("freeResults.scoreSimulator.title")}</h3>
      </div>
      <p className="text-xs text-muted-foreground mb-4">
        {t("freeResults.scoreSimulator.intro")} {t("freeResults.scoreSimulator.basis")}
      </p>

      <div className="relative h-8 rounded-full bg-muted overflow-hidden mb-1" role="img" aria-label={t("freeResults.scoreSimulator.aria", { score: atsScore, projected })}>
        <div className="absolute inset-y-0 left-0 bg-primary/25 transition-all duration-500" style={{ width: pct(projected) }} />
        <div className="absolute inset-y-0 left-0 bg-primary transition-all duration-300" style={{ width: pct(atsScore) }} />
        <span className="absolute inset-y-0 flex items-center text-[11px] font-bold text-primary-foreground" style={{ left: `calc(${pct(atsScore)} - 28px)` }}>{atsScore}</span>
        {gain > 0 && (
          <span className="absolute inset-y-0 flex items-center text-[11px] font-bold text-primary" style={{ left: `calc(${pct(projected)} + 6px)` }}>
            → {projected}
          </span>
        )}
      </div>
      <p data-simulator-projection className="text-xs text-muted-foreground mb-4">
        {gain > 0
          ? <>{t("freeResults.scoreSimulator.projectedLabel")} <span className="font-semibold text-foreground">{projected}</span> {t("freeResults.scoreSimulator.gain", { count: gain })}</>
          : anyChecked
            ? (atsScore >= PROJECTION_CEILING
              ? t("freeResults.scoreSimulator.noGainCeiling", { ceiling: PROJECTION_CEILING })
              : t("freeResults.scoreSimulator.noGain"))
            : t("freeResults.scoreSimulator.current")}
      </p>

      <div className="space-y-2">
        {fixes.map((f, i) => (
          <label key={i} className={`flex items-start gap-2.5 rounded-lg border p-2.5 cursor-pointer transition-colors ${checked[i] ? "border-primary/40 bg-primary/5" : "border-border hover:border-primary/25"}`}>
            <input
              type="checkbox"
              checked={checked[i]}
              onChange={() => setChecked(prev => prev.map((c, j) => j === i ? !c : c))}
              className="mt-0.5 accent-[hsl(var(--primary))]"
            />
            <span className="text-xs text-foreground flex-1">{fixLabel(t, f)}</span>
            <span className="text-xs font-semibold text-primary shrink-0">+{f.impact}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

// ---------- ATS vendor-specific parse checks ----------

/**
 * "unknown" is a vendor whose verdict depends on the layout when nobody
 * checked the layout (S13-036): only a PDF upload reports multiColumnDetected;
 * pasted text and Word files leave it undefined, and "not checked" must never
 * read as "single column". hasTables, when a parser reports it, is a layout
 * risk like columns.
 */
export type VendorStatus = "pass" | "warn" | "fail" | "unknown";
export interface VendorFinding { vendor: string; status: VendorStatus; noteKey: string }

/** Static, well-documented vendor parsing behaviors applied to THIS resume's features. */
export function computeVendorChecks(input: {
  resumeText: string;
  multiColumnDetected?: boolean;
  hasTables?: boolean;
}): VendorFinding[] {
  const { resumeText, multiColumnDetected, hasTables } = input;
  const text = resumeText || "";
  const layoutKnown = typeof multiColumnDetected === "boolean" || typeof hasTables === "boolean";
  const layoutRisk = multiColumnDetected === true || hasTables === true;
  // Feature detection on the raw text
  const hasTabRuns = /\t{2,}|(?: {6,}\S+){2,}/m.test(text);
  const hasSpecialBullets = /[✦✧➤➣◆◇►▶✓☑]/.test(text);
  // A heading in the résumé's own language is a standard header (SCAN-03):
  // the parse simulator's tables, so "Berufserfahrung" and "Ausbildung" are
  // not called creative.
  const native = nativeHeadingSections(text);
  const nonStandardHeaders = !(/(experience|employment|work history)/i.test(text) || native.has("experience"))
    || !(/(education|academic)/i.test(text) || native.has("education"));
  const longLines = text.split("\n").filter(l => l.length > 220).length > 3;

  const NOTE = "reportInsights.vendor.note.";
  const verdict = (vendor: string, key: string, fail: boolean, warn: boolean, dependsOnLayout: boolean): VendorFinding => {
    const status: VendorStatus = fail ? "fail" : warn ? "warn" : dependsOnLayout && !layoutKnown ? "unknown" : "pass";
    return { vendor, status, noteKey: `${NOTE}${key}.${status}` };
  };

  return [
    verdict("Workday", "workday", layoutRisk, hasTabRuns || hasSpecialBullets, true),
    verdict("Greenhouse", "greenhouse", false, layoutRisk || longLines, true),
    verdict("Lever", "lever", false, hasSpecialBullets || nonStandardHeaders, false),
    verdict("iCIMS", "icims", layoutRisk && hasTabRuns, layoutRisk || hasTabRuns, true),
  ];
}

export function AtsVendorChecksCard(props: { resumeText: string; multiColumnDetected?: boolean; hasTables?: boolean }) {
  const { t } = useTranslation();
  const findings = useMemo(() => computeVendorChecks(props), [props.resumeText, props.multiColumnDetected, props.hasTables]);
  if (!props.resumeText) return null;
  const icon = { pass: "✅", warn: "⚠️", fail: "🚫", unknown: "❔" } as const;
  const box = {
    fail: "border-destructive/30 bg-destructive/5",
    warn: "border-warning/30 bg-warning/5",
    pass: "border-border bg-background/40",
    unknown: "border-dashed border-border bg-muted/20",
  } as const;
  const anyUnknown = findings.some(f => f.status === "unknown");

  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h3 className="font-semibold text-foreground mb-1">{t("reportInsights.vendor.title")}</h3>
      <p className="text-xs text-muted-foreground mb-4">
        {t("reportInsights.vendor.subtitle")}
      </p>
      {anyUnknown && (
        <p data-vendor-unchecked-note className="text-xs text-muted-foreground mb-3 rounded-lg border border-dashed border-border px-3 py-2">
          {t("reportInsights.vendor.uncheckedNote")}
        </p>
      )}
      <div className="grid sm:grid-cols-2 gap-2.5">
        {findings.map(f => (
          <div key={f.vendor} data-vendor-status={f.status} className={`rounded-xl border p-3 ${box[f.status]}`}>
            <p className="text-xs font-semibold text-foreground mb-1">
              <span aria-hidden="true">{icon[f.status]}</span> {f.vendor}
              <span className="sr-only"> — {t(`reportInsights.vendor.status.${f.status}`)}</span>
            </p>
            <p className="text-[11px] text-muted-foreground leading-relaxed">{t(f.noteKey)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- Weakest bullets ----------

/**
 * The rewrite WeakestBulletsCard shows under its green arrow: any non-empty
 * text, [brackets] and all, since both prompts ask for brackets around the
 * numbers the candidate fills in. The findings index counts by this, so its
 * summary says what the card shows; the builder hand-off applies only what
 * isUsableRewrite passes, so it never applies a placeholder.
 */
export function shownRewrite(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

export function WeakestBulletsCard({
  bullets,
}: {
  /** rewrite is null when the scan could not ground one; rewriteTemplate is
   *  then shown as guidance, never as the rewrite (S13-038). */
  bullets: Array<{ original: string; grade: string; issues: string[]; rewrite: string | null; rewriteTemplate?: string | null; rewriteTemplateCode?: string | null }>;
}) {
  const { t } = useTranslation();
  if (!bullets?.length) return null;
  const gradeColor = (g: string) =>
    /a/i.test(g) ? "text-success" : /b/i.test(g) ? "text-primary" : /c/i.test(g) ? "text-warning" : "text-destructive";

  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h3 className="font-semibold text-foreground mb-1">{t("freeResults.weakestBullets.title")}</h3>
      <p className="text-xs text-muted-foreground mb-4">{t("freeResults.weakestBullets.subtitle")}</p>
      <div className="space-y-3">
        {bullets.map((b, i) => {
          const rewrite = shownRewrite(b.rewrite);
          // The scanner's own guidance says itself in the reader's language
          // from its code (S13-122); an older response keeps its English.
          const template = rewrite ? null
            : b.rewriteTemplateCode === "verbAndNumber" ? t("freeResults.weakestBullets.template.verbAndNumber")
            : shownRewrite(b.rewriteTemplate);
          return (
            <div key={i} className="rounded-xl border border-border p-3.5">
              <div className="flex items-start gap-3 mb-2">
                <span className={`text-2xl font-black shrink-0 ${gradeColor(b.grade)}`}>{String(b.grade ?? "").toUpperCase().slice(0, 2)}</span>
                <p className="text-xs text-muted-foreground italic line-through decoration-destructive/40 flex-1 min-w-0 break-words">"{b.original}"</p>
              </div>
              {b.issues?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {b.issues.slice(0, 3).map((iss, j) => (
                    <span key={j} className="px-2 py-0.5 rounded-full bg-destructive/10 text-destructive text-[10px] font-medium">{iss}</span>
                  ))}
                </div>
              )}
              {rewrite ? (
                <div className="flex items-start gap-2 rounded-lg bg-success/5 border border-success/20 p-2.5">
                  <ArrowRight className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" />
                  <p data-bullet-rewrite className="text-xs text-foreground min-w-0 break-words">{rewrite}</p>
                </div>
              ) : template ? (
                <div className="rounded-lg bg-muted/40 border border-border p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">{t("freeResults.weakestBullets.howToFix")}</p>
                  <p data-bullet-rewrite-template className="text-xs text-muted-foreground min-w-0 break-words">{template}</p>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Career-change bridge ----------

export function CareerBridgeCard({
  bridge,
}: {
  bridge: { fromField: string; toField: string; carryOver: string[]; needsReframing: Array<{ current: string; reframed: string }>; gapToClose: string };
}) {
  if (!bridge) return null;
  return (
    <div className="rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/5 to-transparent p-5 sm:p-6">
      <h3 className="font-semibold text-foreground mb-1">
        Your bridge: {bridge.fromField} → {bridge.toField}
      </h3>
      <p className="text-xs text-muted-foreground mb-4">
        What already transfers from {bridge.fromField} to {bridge.toField}, and what to reword in the new field's language.
      </p>

      <p className="text-xs font-semibold text-foreground mb-1.5">✅ Carries over as-is</p>
      <ul className="space-y-1 mb-4">
        {bridge.carryOver.slice(0, 6).map((c, i) => (
          <li key={i} className="text-xs text-muted-foreground flex items-start gap-1.5">
            <span className="text-success shrink-0">•</span>{c}
          </li>
        ))}
      </ul>

      {bridge.needsReframing?.length > 0 && (
        <>
          <p className="text-xs font-semibold text-foreground mb-1.5">🔁 Reword for {bridge.toField}</p>
          <div className="space-y-2 mb-4">
            {bridge.needsReframing.slice(0, 3).map((r, i) => (
              <div key={i} className="rounded-lg border border-border p-2.5 text-xs">
                <p className="text-muted-foreground line-through decoration-muted-foreground/40 mb-1">{r.current}</p>
                <p className="text-foreground font-medium">{r.reframed}</p>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="rounded-lg bg-warning/5 border border-warning/25 p-3">
        <p className="text-xs text-foreground"><span className="font-semibold">Biggest gap to close:</span> {bridge.gapToClose}</p>
      </div>
    </div>
  );
}

// ---------- Diagnostic header (specimen block) ----------

export function DiagnosticHeader({
  meta,
  candidateName,
}: {
  meta: { reportId: string; engineVersion: string; generatedAt: string; industry: string; industryConfidence: string; benchmarkSource: string };
  candidateName?: string;
}) {
  // In the reader's language (RC-OI-29, S14X-057): the industry by its label,
  // never its id with spaces, and the confidence word translated.
  const { t, i18n } = useTranslation();
  const confidence = ["high", "medium", "low"].includes(meta.industryConfidence)
    ? t("freeResults.confidencePercent", { confidence: t(`freeScanPage.confidence.${meta.industryConfidence}`) })
    : "";
  const industry = scanIndustryLabel(meta.industry, t);
  const fields: Array<[string, string]> = [
    [t("freeScanPage.diagnostic.report"), `#${meta.reportId}`],
    [t("freeScanPage.diagnostic.date"), new Date(meta.generatedAt).toLocaleDateString(i18n.language, { year: "numeric", month: "short", day: "numeric" })],
    [t("freeScanPage.diagnostic.subject"), candidateName || t("freeScanPage.diagnostic.candidate")],
    [t("freeScanPage.diagnostic.industry"), confidence ? `${industry} (${confidence})` : industry],
    [t("freeScanPage.diagnostic.benchmarks"), meta.benchmarkSource === "measured" ? t("freeScanPage.diagnostic.benchmarksMeasured") : t("freeScanPage.diagnostic.benchmarksEstimated")],
    [t("freeScanPage.diagnostic.engine"), meta.engineVersion],
  ];
  return (
    <div className="rounded-2xl border border-border bg-card/80 px-5 py-4 mb-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="text-[11px] uppercase tracking-widest text-muted-foreground font-semibold">{t("freeScanPage.diagnostic.title")}</p>
        <span className="text-[10px] px-2 py-0.5 rounded-full border border-border text-muted-foreground font-mono">#{meta.reportId}</span>
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-1.5">
        {fields.map(([k, v]) => (
          <div key={k} className="flex items-baseline gap-1.5 min-w-0">
            <dt className="text-[10px] uppercase tracking-wide text-muted-foreground shrink-0">{k}</dt>
            <dd className="text-xs text-foreground truncate">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[10px] text-muted-foreground mt-3 pt-2 border-t border-border/60">
        {t("freeScanPage.diagnostic.footer")}
      </p>
    </div>
  );
}

// ---------- Findings index ----------

export interface Finding {
  /** "unchecked": a check that could not be run here; never counted as a pass. */
  severity: "critical" | "warning" | "pass" | "unchecked";
  label: string;
}

export function FindingsIndex({ findings }: { findings: Finding[] }) {
  const { t } = useTranslation();
  if (!findings.length) return null;
  const critical = findings.filter(f => f.severity === "critical");
  const warning = findings.filter(f => f.severity === "warning");
  const passed = findings.filter(f => f.severity === "pass");
  const unchecked = findings.filter(f => f.severity === "unchecked");
  const dot = { critical: "bg-destructive", warning: "bg-warning", unchecked: "bg-muted-foreground/50", pass: "bg-success" } as const;
  return (
    <div className="rounded-2xl border border-border bg-card p-5 mb-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="font-semibold text-foreground text-sm">{t("reportInsights.findings.title")}</h3>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span data-findings-critical className="text-destructive font-semibold">{t("reportInsights.findings.critical", { count: critical.length })}</span>
          <span data-findings-warning className="text-warning font-semibold">{t("reportInsights.findings.warning", { count: warning.length })}</span>
          <span data-findings-passed className="text-success font-semibold">{t("reportInsights.findings.passed", { count: passed.length })}</span>
          {unchecked.length > 0 && (
            <span data-findings-unchecked className="text-muted-foreground font-semibold">{t("reportInsights.findings.unchecked", { count: unchecked.length })}</span>
          )}
        </div>
      </div>
      <div className="space-y-1.5">
        {[...critical, ...warning, ...unchecked].slice(0, 7).map((f, i) => (
          <div key={i} className="flex items-start gap-2 text-xs">
            <span className={`mt-1 w-1.5 h-1.5 rounded-full shrink-0 ${dot[f.severity]}`} />
            <span className={f.severity === "unchecked" ? "text-muted-foreground" : "text-foreground"}>{f.label}</span>
          </div>
        ))}
        {critical.length + warning.length + unchecked.length === 0 && (
          <p className="text-xs text-muted-foreground">{t("reportInsights.findings.noCritical")}</p>
        )}
      </div>
      <p className="text-[10px] text-muted-foreground mt-3">{t("reportInsights.findings.footer")}</p>
    </div>
  );
}

// ---------- Country resume standards ----------

export interface CountryStandardsData {
  iso: string;
  country: string;
  confidence: "high" | "medium";
  docTerm: string;
  paper: string;
  lengthNote: string;
  photoNorm: "expected" | "common" | "optional" | "discouraged" | "never";
  photoAdvice: string;
  personalDataNote: string;
  conventions: string[];
  structuredFormNote?: string;
  splitMarketNote?: string;
  advisories: Array<{ severity: "critical" | "warning" | "info"; check: string; message: string }>;
}

const flagEmoji = (iso: string) =>
  iso.length === 2 ? String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : "";

// Local norms for the scanner's geo-resolved country — photo rules,
// personal-data expectations, and market boilerplate checks (RODO, Italian
// privacy consent, Gulf visa status, references). Medium-confidence markets
// are labeled as directional. The card cites no source a reader cannot open
// (ORPH-06): the study the data was transcribed from is not published. Photo
// advice is always advisory: text extraction can't see images, and the card
// says so.
export function CountryStandardsCard({ data }: { data: CountryStandardsData }) {
  const sevStyle = {
    critical: "border-destructive/40 bg-destructive/5",
    warning: "border-warning/40 bg-warning/5",
    info: "border-border bg-card/60",
  } as const;
  const sevDot = { critical: "text-destructive", warning: "text-warning", info: "text-muted-foreground" } as const;

  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-2 mb-1 flex-wrap">
        <Globe className="w-4 h-4 text-primary" />
        <h3 className="font-semibold text-foreground text-sm">
          {flagEmoji(data.iso)} Local standards: {data.country}
        </h3>
        {data.confidence === "medium" && (
          <span className="text-[10px] px-2 py-0.5 rounded-full border border-border text-muted-foreground">directional — fewer sources for this market</span>
        )}
      </div>
      <p className="text-xs text-muted-foreground mb-3">
        {data.docTerm} · {data.paper} · {data.lengthNote}.
      </p>

      {data.structuredFormNote && (
        <div className="rounded-xl border border-warning/40 bg-warning/5 p-3 mb-2.5">
          <p className="text-xs text-foreground">{data.structuredFormNote}</p>
        </div>
      )}

      <div className="space-y-2 mb-3">
        {data.advisories.map((a) => (
          <div key={a.check} className={`rounded-xl border p-3 ${sevStyle[a.severity]}`}>
            <p className="text-xs text-foreground">
              <span className={`font-semibold ${sevDot[a.severity]}`}>{a.severity === "critical" ? "● " : a.severity === "warning" ? "● " : "○ "}</span>
              {a.message}
            </p>
          </div>
        ))}
      </div>

      <p className="text-xs text-muted-foreground mb-1"><span className="font-semibold text-foreground">Personal data here:</span> {data.personalDataNote}</p>
      {data.conventions.length > 0 && (
        <ul className="mt-1.5 space-y-1">
          {data.conventions.map((c) => (
            <li key={c} className="text-xs text-muted-foreground flex items-start gap-1.5"><span className="text-primary mt-0.5">•</span><span>{c}</span></li>
          ))}
        </ul>
      )}
      {data.splitMarketNote && (
        <p className="text-[11px] text-muted-foreground mt-2.5 border-t border-border/50 pt-2">{data.splitMarketNote}</p>
      )}
    </div>
  );
}

// ---------- Industry-specific checks ----------

export function IndustryChecksCard({
  checks,
}: {
  checks: { industry: string; items: Array<{ label: string; present: boolean; note: string }> };
}) {
  if (!checks?.items?.length) return null;
  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h3 className="font-semibold text-foreground mb-1">
        What {checks.industry.replace(/_/g, ' ')} screeners look for
      </h3>
      <p className="text-xs text-muted-foreground mb-4">
        Field-specific checks beyond keywords — these are pass/fail signals in your industry.{' '}
        <a href={`/industries/${checks.industry}`} className="text-primary hover:underline">
          See everything screeners expect in {checks.industry.replace(/_/g, ' ')} →
        </a>
      </p>
      <div className="space-y-2.5">
        {checks.items.map((item) => (
          <div key={item.label} className={`rounded-xl border p-3 ${item.present ? 'border-border bg-background/40' : 'border-warning/30 bg-warning/5'}`}>
            <p className="text-xs font-semibold text-foreground mb-0.5">
              {item.present ? '✅' : '⚠️'} {item.label}
            </p>
            <p className="text-[11px] text-muted-foreground leading-relaxed">{item.note}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- Freelance / project-career guidance ----------

export function FreelanceGuidanceCard({
  guidance,
}: {
  guidance: { positioning: string; projectsAsExperience: Array<{ project: string; presentAs: string }>; employerTransition?: string };
}) {
  if (!guidance?.projectsAsExperience?.length) return null;
  return (
    <div className="rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/5 to-transparent p-5 sm:p-6">
      <h3 className="font-semibold text-foreground mb-1">💼 Your freelance work, positioned like a career</h3>
      <p className="text-xs text-muted-foreground mb-4">
        ATS parsers and recruiters misread scattered gigs. Here's how to present yours as one coherent track — using your actual projects.
      </p>

      <div className="rounded-lg bg-background/50 border border-border p-3 mb-4">
        <p className="text-xs font-semibold text-foreground mb-1">Position it as</p>
        <p className="text-xs text-muted-foreground">{guidance.positioning}</p>
      </div>

      <p className="text-xs font-semibold text-foreground mb-2">Turn projects into experience bullets</p>
      <div className="space-y-2 mb-4">
        {guidance.projectsAsExperience.slice(0, 4).map((p, i) => (
          <div key={i} className="rounded-lg border border-border p-2.5 text-xs">
            <p className="text-muted-foreground mb-1">📁 {p.project}</p>
            <p className="text-foreground font-medium flex items-start gap-1.5">
              <ArrowRight className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" />
              <span>{p.presentAs}</span>
            </p>
          </div>
        ))}
      </div>

      {guidance.employerTransition && guidance.employerTransition.trim().length > 0 && (
        <div className="rounded-lg bg-warning/5 border border-warning/25 p-3">
          <p className="text-xs text-foreground">
            <span className="font-semibold">Moving to employment or a new field?</span> {guidance.employerTransition}
          </p>
        </div>
      )}

      {/* No product card here (S12-039): the free report offers exactly two
          upgrades, the Full Analysis and Pro (owner decision 2026-10-08).
          Freelance Boost is no longer sold (owner decision 2026-10-17). */}
    </div>
  );
}

// ---------- Score audit trail ----------

export function ScoreAuditCard({
  audit,
}: {
  audit: { total: number; items: Array<{ label: string; earned: number; possible: number; detail: string }> };
}) {
  const [open, setOpen] = useState(false);
  if (!audit?.items?.length) return null;

  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between gap-2 text-left" aria-expanded={open}>
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-primary" />
          <h3 className="font-semibold text-foreground">Why {audit.total}? Every point, accounted for</h3>
        </div>
        <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-4 space-y-3">
          {audit.items.map((item, i) => (
            <div key={i}>
              <div className="flex items-baseline justify-between mb-1">
                <p className="text-xs font-medium text-foreground">{item.label}</p>
                <p className="text-xs font-semibold text-foreground">{item.earned}<span className="text-muted-foreground font-normal">/{item.possible}</span></p>
              </div>
              <div className="h-1.5 rounded-full bg-muted overflow-hidden mb-1">
                <div className={`h-full rounded-full ${item.earned / item.possible >= 0.7 ? "bg-success" : item.earned / item.possible >= 0.45 ? "bg-warning" : "bg-destructive"}`} style={{ width: `${Math.min(100, (item.earned / item.possible) * 100)}%` }} />
              </div>
              <p className="text-[11px] text-muted-foreground">{item.detail}</p>
            </div>
          ))}
          <p className="text-[10px] text-muted-foreground pt-1 border-t border-border">
            Component points are derived from the same sub-scores shown in the breakdown above and sum to your total.
          </p>
        </div>
      )}
    </div>
  );
}

// ---------- Shareable score card ----------

export function ShareScoreCard({
  atsScore,
  industry,
  previousScore,
}: {
  atsScore: number;
  industry: string;
  /** When the same candidate scanned before, the card becomes a before/after
   *  ("58 → 74") — measured improvement is what people actually share. */
  previousScore?: number;
}) {
  const isDelta = typeof previousScore === "number" && previousScore !== atsScore;
  const { toast } = useToast();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const draw = (): HTMLCanvasElement | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const W = 1200, H = 630;
    canvas.width = W; canvas.height = H;

    // Background
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#0b1220");
    bg.addColorStop(1, "#101c33");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Accent ring with score
    const cx = 300, cy = H / 2, r = 170;
    ctx.lineWidth = 26;
    ctx.strokeStyle = "#1f2c47";
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    // The report's one set of bands (src/lib/score-bands.ts, S13-019).
    const scoreColor = TONE_HEX[scoreTone(atsScore)];
    ctx.strokeStyle = scoreColor;
    ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * atsScore) / 100); ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 120px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(atsScore), cx, cy - 12);
    ctx.font = "600 30px system-ui, sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("ATS SCORE", cx, cy + 70);

    // Right side text
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 52px system-ui, sans-serif";
    if (isDelta) {
      ctx.fillText("I fixed my resume.", 560, 180);
      const delta = atsScore - (previousScore as number);
      ctx.font = "bold 84px system-ui, sans-serif";
      ctx.fillStyle = "#64748b";
      ctx.fillText(String(previousScore), 560, 300);
      const beforeW = ctx.measureText(String(previousScore)).width;
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(" → ", 560 + beforeW, 300);
      const arrowW = ctx.measureText(" → ").width;
      ctx.fillStyle = scoreColor;
      ctx.fillText(String(atsScore), 560 + beforeW + arrowW, 300);
      ctx.font = "600 34px system-ui, sans-serif";
      ctx.fillStyle = delta > 0 ? "#34d399" : "#f87171";
      ctx.fillText(`${delta > 0 ? "+" : ""}${delta} points — same rubric both times`, 560, 370);
    } else {
      ctx.fillText("My resume, scanned.", 560, 200);
      ctx.font = "400 34px system-ui, sans-serif";
      ctx.fillStyle = "#cbd5e1";
      ctx.fillText(`Industry: ${industry.replace(/_/g, " ")}`, 560, 280);
    }
    ctx.fillStyle = scoreColor;
    ctx.font = "600 30px system-ui, sans-serif";
    // The scanner's own address: since the switch-over the bare domain is the
    // job search (the review of 2026-10-27).
    ctx.fillText(`Get your free scan → ${SHARE_SITE}`, 560, 470);

    return canvas;
  };

  const download = () => {
    const canvas = draw();
    if (!canvas) return;
    const a = document.createElement("a");
    a.download = `resume-score-${atsScore}.png`;
    a.href = canvas.toDataURL("image/png");
    a.click();
    toast({ title: "Score card saved", description: "Share it anywhere — the scan link is on the image." });
  };

  // Native share sheet (mobile: one tap to WhatsApp/Instagram/X). Falls back
  // to download where the Web Share API can't share files.
  const share = () => {
    const canvas = draw();
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return download();
      const file = new File([blob], `resume-score-${atsScore}.png`, { type: "image/png" });
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      if (nav.share && nav.canShare?.({ files: [file] })) {
        nav.share({
          files: [file],
          title: "My resume score",
          text: isDelta
            ? `Took my resume from ${previousScore} to ${atsScore} — free scan at ${SHARE_SITE}`
            : `My resume scored ${atsScore}/100 — free scan at ${SHARE_SITE}`,
        }).catch(() => { /* user cancelled the share sheet */ });
      } else {
        download();
      }
    }, "image/png");
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center gap-3">
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
      <div className="flex-1">
        <div className="flex items-center gap-2 mb-1">
          <Share2 className="w-4 h-4 text-primary" />
          <h3 className="font-semibold text-foreground text-sm">{isDelta ? "Share your before/after" : "Share your score"}</h3>
        </div>
        <p className="text-xs text-muted-foreground">
          {isDelta
            ? `A clean ${previousScore} → ${atsScore} card — no resume content on it, just the improvement.`
            : "A clean score card image — no resume content on it, just the number."}
        </p>
      </div>
      <div className="flex gap-2 shrink-0">
        <button onClick={share} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors">
          <Share2 className="w-3.5 h-3.5" />
          Share
        </button>
        <button onClick={download} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border text-foreground text-xs font-semibold hover:border-primary/50 transition-colors">
          <Download className="w-3.5 h-3.5" />
          PNG
        </button>
      </div>
    </div>
  );
}
