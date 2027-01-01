// WHEN A PAGE'S HEADLINE TOTAL IS NOT THE BOARD'S COUNT, SAY SO (SEO + GEO
// round 52). The Ghost Job Index and the Entry-Level Index print open roles
// from the stats cache; the homepage and /jobs print the board's own count.
// The baked pages add readingsNote's sentence when the two readings differ;
// this prints the same sentence for a person, against the board's live count
// (the light list call useBoardTotals makes, the count the homepage prints)
// and the moment it arrived. The call is its own and never throws into the
// page: a failed or odd answer prints no note, and the page stands as it was.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { count as fmtCount } from "@/lib/format";
import { ANSWER_EN, renderAnswer, type AnswerKey } from "@/lib/answers/company-answer";
import { readingsNote } from "@/lib/answers/headline-reading";

export function ReadingsNote({ open, at }: { open: number | null | undefined; at: string | null | undefined }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const [board, setBoard] = useState<{ open: number; at: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    Promise.resolve()
      .then(() => invokeJobBoard({ body: { action: "list", limit: 1, includeFacets: false } }))
      .then((res) => {
        const total = (res as { data?: { total?: unknown } } | undefined)?.data?.total;
        // Zero is a failed read, not a count (use-board-totals.ts).
        if (!cancelled && typeof total === "number" && Number.isFinite(total) && total > 0) setBoard({ open: total, at: new Date().toISOString() });
      })
      .catch(() => { /* no note */ });
    return () => { cancelled = true; };
  }, []);
  const part = readingsNote({ source: "this page", open, at }, board ? { source: "board count", ...board } : null);
  if (!part) return null;
  const text = renderAnswer([part], {
    template: (key: AnswerKey) => t(`boardUi.answer.${key}`, ANSWER_EN[key]),
    num: (n) => fmtCount(n, { lng: lang }),
  });
  return <p className="text-xs text-muted-foreground" data-readings-note="">{text}</p>;
}
