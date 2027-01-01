// WHEN A PAGE'S HEADLINE TOTAL IS NOT THE BOARD'S COUNT, SAY SO (SEO + GEO
// round 52). The Ghost Job Index and the Entry-Level Index print open roles
// from the stats cache; the homepage and /jobs print the board's own count.
// The baked pages add readingsNote's sentence when the two readings differ;
// this prints the same sentence for a person, against the board's live count
// (useBoardTotals, the count the homepage prints) and the moment it arrived.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useBoardTotals } from "@/hooks/use-board-totals";
import { count as fmtCount } from "@/lib/format";
import { ANSWER_EN, renderAnswer, type AnswerKey } from "@/lib/answers/company-answer";
import { readingsNote } from "@/lib/answers/headline-reading";

export function ReadingsNote({ open, at }: { open: number | null | undefined; at: string | null | undefined }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const board = useBoardTotals();
  // The board's count is dated the moment this page first held it.
  const [boardAt] = useState(() => new Date().toISOString());
  const part = readingsNote({ source: "this page", open, at }, board ? { source: "board count", open: board.jobs, at: boardAt } : null);
  if (!part) return null;
  const text = renderAnswer([part], {
    template: (key: AnswerKey) => t(`boardUi.answer.${key}`, ANSWER_EN[key]),
    num: (n) => fmtCount(n, { lng: lang }),
  });
  return <p className="text-xs text-muted-foreground" data-readings-note="">{text}</p>;
}
