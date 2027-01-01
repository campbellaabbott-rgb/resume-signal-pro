// Upcoming interviews, stitched into one glance. Interview dates already live
// on tracker rows; this surfaces the next ones at the top of the account with
// a jump to the full row (where prep and the apply kit live). Renders nothing
// without upcoming dates.
//
// AND WHAT HAPPENED AFTER THE ONES ALREADY SAT. An interview goes quiet and the
// candidate has nothing at all to go on — that silence is the worst part of a
// job hunt and it is the one place this platform holds an observation nobody
// else can make. `job_board_closures` records the day the exact posting came
// down, `get_application_lifecycle` already joins it to the tracker row, and
// Account.tsx already fetches it. Placing it against the interview date costs
// one pure function and no query.
//
// EACH UPCOMING ONE IS ONE TAP FROM ITS PREP AND ITS CALENDAR (2026-12-24).
// "Prep sheet" opens the Applications view at that row's prep panel, already
// open (#prep-<id>, lib/account-views). "Add to calendar" saves an .ics made
// here from the row's own date, role and company (lib/interview-calendar);
// the Google Calendar link carries only those three. Nothing is sent by us.
//
// It reports the POSTING, never the outcome. A takedown is consistent with
// somebody else being hired and with the req being cancelled; see
// interviewAttribution for the four things this must not imply.

import type { MouseEvent } from "react";
import { CalendarClock, CalendarPlus, GraduationCap, History } from "lucide-react";
import { useTranslation } from "react-i18next";
import { OPEN_PREP_EVENT, notesLine, prepAnchorId } from "@/lib/account-views";
import { downloadInterviewIcs, googleCalendarUrl } from "@/lib/interview-calendar";
import { interviewLabel, interviewSortMs } from "@/lib/interview-time";
import {
  INTERVIEW_OFF, calendarDaysUntil, interviewSignals, isUpcomingInterview,
  type InterviewSignal, type TrackedApplication,
} from "@/lib/interviewAttribution";

interface AppRow extends TrackedApplication {
  id: string;
  company: string;
  role?: string | null;
  interview_at?: string | null;
  /** The member's own notes on the row (U10): the recruiter's name is what matters on the day. */
  notes?: string | null;
}

/**
 * `shownAbove`: rows whose interview the page already names in Do next, so one interview is not announced twice in a row.
 * `onPage`: the rows the tracker list holds. The prep sheet lives on the row, so its link shows only for those
 * (review of accounts round 3: a row past the loaded pages linked to nothing). Absent: every row is on the page.
 */
export function InterviewsHub({ applications, shownAbove, onPage }: { applications: AppRow[]; shownAbove?: ReadonlySet<string>; onPage?: ReadonlySet<string> }) {
  const { t, i18n } = useTranslation();
  const upcoming = applications
    .filter((a) => isUpcomingInterview(a.interview_at) && !INTERVIEW_OFF.has(a.status ?? "") && !shownAbove?.has(a.id))
    .sort((a, b) => interviewSortMs(a.interview_at) - interviewSortMs(b.interview_at))
    .slice(0, 4);

  // Past interviews with something measured to say. `not-observed` is dropped
  // from the LIST while staying in the model: a row whose only content is "we
  // do not know" is noise here, and the tracker row itself already says it.
  const past = interviewSignals(applications).filter((s) => s.kind !== "not-observed").slice(0, 3);

  if (upcoming.length === 0 && past.length === 0) return null;

  const dayLabel = (iso: string) => {
    const d = calendarDaysUntil(iso);
    if (d <= 0) return t("accountPage.ivhToday", "Today");
    if (d === 1) return t("accountPage.ivhTomorrow", "Tomorrow");
    return t("accountPage.ivhInDays", "In {{n}} days", { n: d });
  };

  /** The event title, in the reader's language, from what the person typed. */
  const summaryOf = (a: AppRow) => (a.role?.trim()
    ? t("accountTools.ivCalSummary", "Interview: {{role}} at {{company}}", { role: a.role.trim(), company: a.company })
    : t("accountTools.ivCalSummaryNoRole", "Interview at {{company}}", { company: a.company }));

  // The prep panel listens for this when its view is already mounted; the
  // link's own #prep-<id> opens the view and the panel when it is not.
  const openPrep = (id: string) => () => {
    window.dispatchEvent(new CustomEvent(OPEN_PREP_EVENT, { detail: id }));
  };

  const addToCalendar = (a: AppRow) => (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    downloadInterviewIcs({ id: a.id, company: a.company, role: a.role, interview_at: a.interview_at! }, summaryOf(a));
  };

  /**
   * Every string here describes the posting and nothing else.
   *
   * "Came down" is not "you got it" and not "they moved on" — both readings are
   * available to the candidate and neither is ours to make for them. What is
   * ours is the fact, and the fact is genuinely useful: a req that came down
   * eleven days after an interview and has not reappeared is an employer who
   * has stopped looking, which is worth knowing while waiting.
   */
  const signalLine = (s: InterviewSignal): { text: string; tone: string } => {
    switch (s.kind) {
      case "closed-after":
        return {
          tone: "text-success",
          text: t("accountView.ivhClosedAfter", {
            count: s.days, d: s.days,
            defaultValue: s.days === 0 ? "This posting came down the day of your interview, and hasn't gone back up." : s.days === 1 ? "This posting came down {{d}} day after your interview, and hasn't gone back up." : "This posting came down {{d}} days after your interview, and hasn't gone back up.",
          }),
        };
      case "relisted-after":
        return {
          tone: "text-warning",
          text: t("accountView.ivhRelistedAfter",
            "This posting came down after your interview — but the same role has since gone back up.",
            { d: s.days }),
        };
      case "still-open":
        return {
          tone: "text-muted-foreground",
          text: t("accountView.ivhStillOpen", {
            count: s.days, d: s.days,
            defaultValue: s.days === 1 ? "Still live on the company's own feed, {{d}} day after your interview." : "Still live on the company's own feed, {{d}} days after your interview.",
          }),
        };
      case "closed-before":
        return {
          tone: "text-muted-foreground",
          text: t("accountView.ivhClosedBefore",
            "We recorded this posting coming down before the interview date you saved — worth checking the date.",
          ),
        };
      default:
        return { tone: "text-muted-foreground", text: "" };
    }
  };

  return (
    <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5 mb-6">
      {upcoming.length > 0 && (
        <>
          <div className="flex items-center gap-2 mb-2">
            <CalendarClock className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-foreground text-sm">
              {t("accountPage.ivhTitle", "Upcoming interviews")}
            </h2>
          </div>
          <ul className="space-y-2">
            {upcoming.map((a) => {
              const google = googleCalendarUrl({ id: a.id, company: a.company, role: a.role, interview_at: a.interview_at! }, summaryOf(a));
              return (
                <li key={a.id} className="text-[13px]" data-interview-row={a.id}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-foreground min-w-0 truncate">
                      {a.company}{a.role ? <span className="text-muted-foreground"> · {a.role}</span> : null}
                    </span>
                    <span className="shrink-0 text-[11px] font-semibold text-primary">
                      {dayLabel(a.interview_at!)} · {interviewLabel(a.interview_at, i18n.language)}
                    </span>
                  </div>
                  {notesLine(a.notes) && (
                    <p className="mt-0.5 text-[12px] text-muted-foreground break-words" data-interview-notes>
                      <span className="font-medium">{t("accountView.ivhNotes", "Your notes:")}</span> {notesLine(a.notes)}
                    </p>
                  )}
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                    {/* The prep panel renders only at Interviewing. */}
                    {a.status === "interviewing" && (!onPage || onPage.has(a.id)) && (
                      <a
                        href={`#${prepAnchorId(a.id)}`}
                        onClick={openPrep(a.id)}
                        aria-label={t("accountTools.ivCalPrepFor", "Open the interview prep sheet for {{company}}", { company: a.company })}
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                        data-interview-prep-link
                      >
                        <GraduationCap className="w-3 h-3" aria-hidden="true" />
                        {t("accountTools.ivCalPrep", "Prep sheet")}
                      </a>
                    )}
                    {google && (
                      <>
                        <button
                          type="button"
                          onClick={addToCalendar(a)}
                          title={t("accountTools.ivCalAddHint", "Saves a calendar file made on this device. Nothing is sent to us or anyone else.")}
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                          data-interview-ics
                        >
                          <CalendarPlus className="w-3 h-3" aria-hidden="true" />
                          {t("accountTools.ivCalAdd", "Add to calendar")}
                        </button>
                        <a
                          href={google}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={t("accountTools.ivCalGoogleHint", "Opens Google Calendar with only the role, the company and the date filled in.")}
                          className="text-muted-foreground hover:text-primary hover:underline"
                          data-interview-google
                        >
                          {t("accountTools.ivCalGoogle", "Google Calendar")}
                        </a>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {past.length > 0 && (
        <div className={upcoming.length > 0 ? "mt-4 border-t border-primary/20 pt-3" : ""}>
          <div className="flex items-center gap-2 mb-2">
            <History className="w-4 h-4 text-primary" />
            <h2 className="font-semibold text-foreground text-sm">
              {t("accountView.ivhSinceTitle", "Since your interview")}
            </h2>
          </div>
          <ul className="space-y-2">
            {past.map((s) => {
              const line = signalLine(s);
              return (
                <li key={s.application.id} className="text-[13px]">
                  <span className="text-foreground">
                    {s.application.company}
                    {s.application.role ? <span className="text-muted-foreground"> · {s.application.role}</span> : null}
                  </span>
                  <p className={`text-[12px] leading-snug ${line.tone}`}>{line.text}</p>
                </li>
              );
            })}
          </ul>
          {/* The provenance, in one sentence, because the claim is unusual
              enough that a reader is entitled to ask how we could possibly
              know — and because it states the limit at the same time. */}
          <p className="text-[11px] text-muted-foreground mt-2">
            {t("accountView.ivhSinceProvenance",
              "From our own daily record of this exact posting on the company's careers feed. A posting coming down means the ad was withdrawn — it doesn't tell us who was hired.")}
          </p>
        </div>
      )}

      <a href="#pipeline" className="inline-block mt-2.5 text-[12px] text-primary hover:underline">
        {t("accountPage.ivhOpen", "Open the tracker for prep and details ↓")}
      </a>
    </div>
  );
}
