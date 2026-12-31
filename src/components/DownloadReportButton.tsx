/**
 * "Download as Markdown" and "Copy as text" for the free report (accounts
 * round 5's new feature). The file is built on the device from the report on
 * screen (src/lib/report-markdown.ts): no server call. What happened is said
 * in a live region, and a copy that the browser refused says so instead of
 * claiming it worked (audit M11's rule).
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, Copy } from "lucide-react";
import { reportMarkdown, reportMarkdownFileName, type ReportForMarkdown } from "@/lib/report-markdown";
import { copyText } from "@/lib/agent-handoff";

type Said = { tone: "ok" | "error"; text: string } | null;

export function DownloadReportButton({ report }: { report: ReportForMarkdown }) {
  const { t, i18n } = useTranslation();
  const [said, setSaid] = useState<Said>(null);

  const build = () => reportMarkdown(report, t, {
    language: i18n.language || "en",
    siteUrl: typeof window !== "undefined" ? window.location.origin : undefined,
  });

  const download = () => {
    const name = reportMarkdownFileName(report.reportMeta?.generatedAt ? new Date(report.reportMeta.generatedAt) : new Date());
    try {
      const blob = new Blob([build()], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSaid({ tone: "ok", text: t("freeScanPage.download.saved", { name }) });
    } catch {
      setSaid({ tone: "error", text: t("freeScanPage.download.failed") });
    }
  };

  const copy = async () => {
    const ok = await copyText(build());
    setSaid(ok ? { tone: "ok", text: t("freeScanPage.download.copied") } : { tone: "error", text: t("freeScanPage.download.copyFailed") });
  };

  return (
    <div data-report-download className="flex flex-wrap items-center gap-2 text-xs">
      <button
        type="button"
        onClick={download}
        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-secondary/60 font-medium text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        {t("freeScanPage.download.button")}
      </button>
      <button
        type="button"
        onClick={() => void copy()}
        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-border bg-card hover:bg-secondary/60 font-medium text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
        {t("freeScanPage.download.copy")}
      </button>
      <span className="text-muted-foreground">{t("freeScanPage.download.hint")}</span>
      <p role="status" aria-live="polite" className={`w-full ${said?.tone === "error" ? "text-destructive" : "text-muted-foreground"}`}>
        {said?.text ?? ""}
      </p>
    </div>
  );
}
