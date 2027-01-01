// THE POSTING PAGE'S OPENING ANSWER, FOR A PERSON (SEO + GEO round 52).
//
// The baked posting page opens on these sentences for crawlers and AI readers
// (data-posting-answer); this prints them for a person, in their language,
// from the row the page already holds: where the posting stands (no longer
// listed, or the board's last read of the employer's feed), its work mode as
// the page may state it (postingRemoteBasis, SEO-003), the hiring system it is
// listed on, and the employer's count on the board when the page has one.
import { useTranslation } from "react-i18next";
import { count as fmtCount, date as fmtDate } from "@/lib/format";
import { ALL_BOARD_SOURCES } from "@/config/ats-vendors";
import { postingRemoteBasis, type PostingRow } from "@/components/jobs/posting-page";
import { ANSWER_EN, renderAnswer, type AnswerKey } from "@/lib/answers/company-answer";
import { postingAnswer } from "@/lib/answers/posting-answer";

/** The named hiring system of a row, from its own source key; null when the board names none. */
export function postingSystemLabel(source: string | null | undefined): string | null {
  if (!source) return null;
  return ALL_BOARD_SOURCES.find((v) => v.key === source)?.label ?? null;
}

export function PostingAnswer({ job, employerOpen = null, employerCountedOn = null }: {
  job: PostingRow;
  employerOpen?: number | null;
  employerCountedOn?: string | null;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const parts = postingAnswer({
    missingSince: job.missingSince ?? null,
    recheckedAt: job.recheckedAt ?? null,
    workMode: job.workMode ?? null,
    remoteShown: postingRemoteBasis(job) !== null,
    system: postingSystemLabel(job.source),
    source: job.source ?? null,
    agency: job.agency ?? null,
    employerOpen, employerCountedOn,
  });
  if (!parts.length) return null;
  const text = renderAnswer(parts, {
    template: (key: AnswerKey) => t(`boardUi.answer.${key}`, ANSWER_EN[key]),
    num: (n) => fmtCount(n, { lng: lang }),
    day: (d) => fmtDate(d, { lng: lang }),
  });
  return <p className="text-sm text-muted-foreground" data-posting-answer="">{text}</p>;
}
