/**
 * THE FREE REPORT RENDERS EMPTY, WITH ONE OF EACH, AND HUGE; AND IT DOWNLOADS
 * AS MARKDOWN (accounts round 5: the report's render check and the round's
 * new feature).
 *
 * The report is mounted with fixture data at three sizes: nothing but a score,
 * one item in every list, and hundreds in every list. Each renders without a
 * crash and shows its score.
 *
 * "Download as Markdown" builds the file on the device from the report the
 * page holds (no server call): every heading is in the reader's language in
 * all nine; an empty report is still a readable file; a huge one caps each
 * list with a count of the rest; a fix plan's points are the differences
 * between its projections, so they add up near 100 (audit M15); and the
 * buttons say what happened, including a copy the browser refused.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET } from "./helpers/mount-budget";

vi.mock("@/integrations/supabase/client", () => {
  const chain: Record<string, unknown> = {};
  const q = () => chain;
  Object.assign(chain, {
    select: q, eq: q, in: q, order: q, limit: q, gte: q, lte: q, insert: q, upsert: q, update: q,
    maybeSingle: async () => ({ data: null, error: null }),
    single: async () => ({ data: null, error: null }),
    then: (r: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(r),
  });
  return {
    supabase: {
      from: () => chain,
      rpc: vi.fn(async () => ({ data: null, error: null })),
      functions: { invoke: vi.fn(async () => ({ data: null, error: null })) },
      auth: {
        getSession: async () => ({ data: { session: null } }),
        getUser: async () => ({ data: { user: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
    },
  };
});
const copyText = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/agent-handoff", async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), copyText }));
Element.prototype.scrollIntoView = vi.fn();
if (!(globalThis as { IntersectionObserver?: unknown }).IntersectionObserver) {
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
    observe() {} unobserve() {} disconnect() {} takeRecords() { return []; }
  };
}

import i18n from "@/i18n";
import { FreeKeywordResults } from "@/components/FreeKeywordResults";
import { DownloadReportButton } from "@/components/DownloadReportButton";
import { reportMarkdown, reportMarkdownFileName, MARKDOWN_LIST_CAP, type ReportForMarkdown } from "@/lib/report-markdown";
import { LOCALE_FILES, readLocale } from "./helpers/locale-strings";
import { supabase } from "@/integrations/supabase/client";

vi.setConfig(MOUNT_TEST_BUDGET);
afterEach(() => cleanup());

const BASE = {
  industry: "general", formatGrade: "B", formatIssue: "ok", resumeLength: "good" as never,
  sectionCheck: { hasContact: true, hasSummary: true, hasExperience: true, hasEducation: true, hasSkills: true, missingSections: [] } as never,
  onGetFullAnalysis: vi.fn(),
};
const n = (count: number) => Array.from({ length: count }, (_, i) => i);
const ONE = {
  redFlags: [{ issue: "No numbers in your bullets", impact: "Recruiters skim for results", severity: "critical" as const }],
  keywords: [{ keyword: "Kubernetes", reason: "In 8 of 10 postings" }],
  quickWins: [{ fix: "Add a summary", timeEstimate: "5 min", impact: "high" as const, scoreImpact: 4 }],
  weakPhrases: [{ phrase: "Responsible for", suggestion: "Led" }],
  sampleRewrite: { before: "Responsible for pipelines", after: "Built pipelines moving 2B rows a day", improvement: "numbers" },
  fixRoadmap: { steps: [{ order: 1, step: "Quantify three bullets", minutes: 15, scoreImpact: 6, projectedScoreAfter: 64 }], totalMinutes: 15, finalProjectedScore: 64 },
};
const HUGE = {
  redFlags: n(120).map((i) => ({ issue: `Issue ${i}`, impact: `Impact ${i}`, severity: (i % 2 ? "moderate" : "critical") as "moderate" | "critical" })),
  keywords: n(400).map((i) => ({ keyword: `skill${i}`, reason: `Reason ${i}` })),
  quickWins: n(80).map((i) => ({ fix: `Fix ${i}`, timeEstimate: "5 min", impact: "medium" as const, scoreImpact: 1 })),
  weakPhrases: n(90).map((i) => ({ phrase: `weak ${i}`, suggestion: `strong ${i}` })),
  additionalRewrites: n(70).map((i) => ({ before: `Before ${i}`, after: `After ${i}`, improvement: "x" })),
  fixRoadmap: { steps: n(60).map((i) => ({ order: i + 1, step: `Step ${i}`, minutes: 5, scoreImpact: 8, projectedScoreAfter: Math.min(95, 60 + (i + 1) * 8) })), totalMinutes: 300, finalProjectedScore: 95 },
};

describe("the report renders at every size", () => {
  it.each([
    ["empty", { redFlags: [], keywords: [] }, 41],
    ["one of each", ONE, 58],
    ["huge", HUGE, 73],
  ])("%s", (_name, data, score) => {
    const { container } = render(
      <MemoryRouter>
        <FreeKeywordResults {...BASE} redFlags={[]} keywords={[]} {...(data as Record<string, unknown>)} atsScoreEstimate={score} />
      </MemoryRouter>,
    );
    expect(container.textContent).toContain(String(score));
    expect(container.textContent?.length ?? 0).toBeGreaterThan(200);
  });
});

describe("the report as Markdown", () => {
  beforeAll(() => {
    for (const file of LOCALE_FILES) {
      const lng = file.replace(/\.json$/, "");
      i18n.addResourceBundle(lng, "translation", readLocale(file), true, true);
    }
  });
  const tEn = i18n.getFixedT("en");
  const md = (r: ReportForMarkdown, t = tEn, language = "en") => reportMarkdown(r, t, { language, siteUrl: "https://example.test", now: new Date("2026-12-30T12:00:00Z") });

  it("an empty report is a readable file that says it found nothing", () => {
    const out = md({});
    expect(out).toContain(`# ${tEn("freeScanPage.download.md.title")}`);
    expect(out).toContain(tEn("freeScanPage.download.md.empty"));
    expect(out).toContain("https://example.test");
    expect(out).not.toContain("undefined");
    expect(out).not.toContain("null");
  });

  it("one of each: every section, once", () => {
    const out = md({ ...ONE, atsScoreEstimate: 58, scoreBand: { low: 52, high: 63 }, projectedScore: 64, formatGrade: "B", topStrength: { title: "Clear titles", description: "Each role is named" }, sectionCheck: { missingSections: ["Summary"] } });
    for (const k of ["scoreHeading", "strength", "fixFirst", "quickWins", "keywords", "weakPhrases", "rewrites", "missing"]) {
      expect(out.split(`## ${tEn(`freeScanPage.download.md.${k}`)}`).length - 1, k).toBe(1);
    }
    expect(out).toContain(tEn("freeScanPage.download.md.score", { score: 58 }));
    expect(out).toContain("**Kubernetes** — In 8 of 10 postings");
    expect(out).toContain("Built pipelines moving 2B rows a day");
    expect(out).toContain(tEn("freeScanPage.download.md.points", { points: 6 }));
  });

  it("a huge report caps each list and counts the rest", () => {
    const out = md({ ...HUGE, atsScoreEstimate: 60 });
    expect(out).toContain("skill49");
    expect(out).not.toContain("skill50");
    expect(out).toContain(tEn("freeScanPage.download.md.more", { count: 400 - MARKDOWN_LIST_CAP }));
    expect(out).toContain(tEn("freeScanPage.download.md.more", { count: 120 - MARKDOWN_LIST_CAP }));
    expect(out.length).toBeLessThan(60_000);
  });

  it("a fix plan's points add up to its projection, never past the clamp (audit M15)", () => {
    const out = md({ atsScoreEstimate: 88, fixRoadmap: { steps: [
      { order: 1, step: "A", minutes: 5, scoreImpact: 8, projectedScoreAfter: 95 },
      { order: 2, step: "B", minutes: 5, scoreImpact: 8, projectedScoreAfter: 95 },
    ] } });
    const a = out.split("\n").find((l) => l.startsWith("1. A"))!;
    const b = out.split("\n").find((l) => l.startsWith("2. B"))!;
    expect(a).toContain(tEn("freeScanPage.download.md.points", { points: 7 }));
    expect(b).not.toContain("+8");
    expect(b).not.toMatch(/\+\d/);
  });

  it.each(LOCALE_FILES)("%s: every heading is a translated string, no raw key", (file) => {
    const lng = file.replace(/\.json$/, "");
    const t = i18n.getFixedT(lng);
    const out = md({ ...ONE, atsScoreEstimate: 58, formatGrade: "B", partialResults: true, reportMeta: { reportId: "r1", generatedAt: "2026-12-30T12:00:00Z" } }, t, lng);
    expect(out).not.toMatch(/freeScanPage\./);
    expect(out).not.toMatch(/\{\{/);
    if (!lng.startsWith("en")) expect(out).not.toContain(tEn("freeScanPage.download.md.fixFirst"));
  });

  it("the file is named by the date, never the person", () => {
    expect(reportMarkdownFileName(new Date(2026, 11, 3))).toBe("resume-report-2026-12-03.md");
  });

  it("seeker copy names only Claude and ChatGPT among AI products", () => {
    for (const file of LOCALE_FILES) {
      const b = readLocale(file) as { freeScanPage: { download: Record<string, unknown> } };
      const text = JSON.stringify(b.freeScanPage.download);
      expect(text, file).toMatch(/Claude/);
      expect(text, file).not.toMatch(/Gemini|Copilot|Perplexity|Grok|Llama|Mistral/);
    }
  });
});

describe("the download and copy buttons", () => {
  it("download builds the file on the device, says where it went, and calls no server", async () => {
    const created: Blob[] = [];
    const urlApi = URL as unknown as { createObjectURL: (b: Blob) => string; revokeObjectURL: (u: string) => void };
    const origCreate = urlApi.createObjectURL; const origRevoke = urlApi.revokeObjectURL;
    urlApi.createObjectURL = (b: Blob) => { created.push(b); return "blob:x"; };
    urlApi.revokeObjectURL = () => {};
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      render(<DownloadReportButton report={{ ...ONE, atsScoreEstimate: 58 }} />);
      fireEvent.click(screen.getByRole("button", { name: i18n.t("freeScanPage.download.button") }));
      expect(created).toHaveLength(1);
      expect(created[0].type).toContain("text/markdown");
      expect(await created[0].text()).toContain("Kubernetes");
      expect(click).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("status").textContent).toContain(".md");
      expect(supabase.functions.invoke).not.toHaveBeenCalled();
      expect(supabase.rpc).not.toHaveBeenCalled();
    } finally {
      click.mockRestore();
      urlApi.createObjectURL = origCreate; urlApi.revokeObjectURL = origRevoke;
    }
  });

  it("a copy the browser refused says so, never 'Copied'", async () => {
    copyText.mockResolvedValueOnce(false);
    render(<DownloadReportButton report={{ atsScoreEstimate: 58 }} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("freeScanPage.download.copy") })); });
    expect(screen.getByRole("status").textContent).toBe(i18n.t("freeScanPage.download.copyFailed"));
    copyText.mockResolvedValueOnce(true);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: i18n.t("freeScanPage.download.copy") })); });
    expect(screen.getByRole("status").textContent).toBe(i18n.t("freeScanPage.download.copied"));
  });
});
