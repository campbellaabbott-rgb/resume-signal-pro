/**
 * A DOWNLOADED REPORT NAMES THE PRODUCT THE BUYER PAID (2026-12-22).
 *
 * The Career Snapshot and Graduate Game Plan PDFs printed "ResumeFixer" in
 * their footers, a name the product has not carried for months: a buyer of
 * Resume Booster got a document signed by something else. Both footers now
 * say Resume Booster, and no text drawn into either PDF names ResumeFixer.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const drawn: string[] = [];
vi.mock("jspdf", () => {
  class FakePdf {
    internal = { pageSize: { getWidth: () => 210, getHeight: () => 297 } };
    splitTextToSize(text: string) { return [text]; }
    text(t: string | string[]) { drawn.push(...(Array.isArray(t) ? t : [t])); }
    save() {}
  }
  const noop = () => undefined;
  const proxied = new Proxy(FakePdf, {
    construct(target, args) {
      const pdf = new target(...(args as []));
      return new Proxy(pdf, { get: (o, k) => (k in o ? (o as never)[k] : noop) });
    },
  });
  return { default: proxied, jsPDF: proxied };
});

import { exportCareerSnapshotPDF, exportGraduateGamePlanPDF } from "@/lib/pdf-export";

const snapshot = {
  careerSignalScore: {
    overall: "Strong",
    performanceSignal: { score: "Strong", summary: "Shipped." },
    trajectorySignal: { score: "Growth", summary: "Steady." },
    credibilitySignal: { score: "High", summary: "Long tenures." },
    seniorityAlignment: { currentLevel: "Senior", targetFit: "Aligned", summary: "Fits." },
  },
  recruiterPerception: { summary: "A strong senior engineer." },
  topStrengths: [{ strength: "Payments", evidence: "Migrated payments." }],
  careerRisks: [{ risk: "No reports", recruiterQuestion: "Led?", mitigation: "Mentoring." }],
  positioningGuidance: { idealPositioning: "Senior IC.", rolesToTarget: ["Staff"], rolesToAvoid: ["Manager"], companyStages: ["Series B"], storyFraming: "Multiplier." },
  priorityFixes: [{ fix: "Add mentoring", impact: "High", timeEstimate: "15 minutes" }],
};
const WEEK = { focus: "Focus", tasks: ["Task"] };
const plan = {
  resumeReadinessGate: { verdict: "Ready to Apply", confidence: "High", summary: "Ready.", quickFixes: [] },
  roleTargetingMap: { summary: "Junior.", priorityRoles: [{ title: "Junior Engineer", whyFit: "CS." }], rolesToAvoid: [] },
  applicationStrategy: { weeklyTarget: "15", whereToApply: [{ channel: "Career pages", priority: "High", tip: "Early." }], whatToAvoid: [], keyInsight: "Referrals." },
  networkingPlaybook: { approach: "Alumni.", outreachScript: { scenario: "Cold", script: "Hi" }, linkedInTips: [] },
  interviewReadiness: { summary: "STAR.", storiesToPrepare: [], whyThisRole: "Mission.", projectTalkingPoints: [] },
  thirtyDayPlan: { week1: WEEK, week2: WEEK, week3: WEEK, week4: WEEK },
};

beforeEach(() => { drawn.length = 0; });

describe("a downloaded report's footer", () => {
  it("the Career Snapshot is signed Resume Booster", () => {
    expect(exportCareerSnapshotPDF(snapshot as never, { print: () => {} })).toEqual({ method: "pdf" });
    expect(drawn).toContain("Resume Booster Career Snapshot");
    expect(drawn.join("\n")).not.toMatch(/ResumeFixer/i);
  });

  it("the Graduate Game Plan is signed Resume Booster", () => {
    expect(exportGraduateGamePlanPDF(plan as never, { print: () => {} })).toEqual({ method: "pdf" });
    expect(drawn).toContain("Resume Booster Graduate Game Plan");
    expect(drawn.join("\n")).not.toMatch(/ResumeFixer/i);
  });
});
