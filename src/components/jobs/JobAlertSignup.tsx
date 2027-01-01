import { useEffect, useId, useState, type ElementType, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BellRing, Check, Link2, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getVisitorId, postTrackEvent } from "@/lib/track-transport";

/**
 * GET NEW JOBS BY EMAIL, NO ACCOUNT (owner, 2026-12-06: "a really good plg
 * motion").
 *
 * A person who lands on /jobs, a field page or a company page from search had
 * no way to hear about new openings without making an account, and the board
 * re-reads employers' feeds all day. This box takes an address for the view
 * they are on; the job-alerts function mails one confirmation link (double
 * opt-in) and then the new openings on any day some appear (20261212100000). Signed-in readers keep their
 * saved searches and company watches instead, so the page shows them neither.
 */
export interface JobAlertParams {
  q?: string;
  category?: string;
  companies?: string[];
  country?: string;
  workMode?: string;
  location?: string;
  // Every other filter the board can send (job-alerts/alert.ts), kept only
  // while JOB_ALERT_ALL_FILTERS_ON (accounts-tools round 4).
  includeUncategorised?: boolean;
  experience?: string;
  employmentType?: string;
  salaryFloor?: number;
  maxAgeDays?: number;
  salaryCeiling?: number;
  payBasis?: string;
  hasStatedPay?: boolean;
  includeUnstatedPay?: boolean;
  maxYears?: number;
  department?: string;
  vendor?: string;
  excludeAgencies?: boolean;
}

type State = "idle" | "sending" | "sent" | "invalid" | "error";

/**
 * WHERE THE BOX IS, so the funnel can say which door works (2026-12-08). The
 * board's own pages (/jobs, a field page, a company page) or the free scan
 * report, under the openings that matched the résumé just scanned; or the
 * job alerts page itself (/job-alerts, 2026-12-12), where a reader names the
 * role they want without searching first; or a posting's own page, set to
 * that posting's role and place (PostingAlert, 2026-12-12).
 */
// "dialog": the board's own dialog, opened by a signed-out Save search,
// "Alert me" or Watch (growth round 4), counted apart from the foot-of-page box.
export type JobAlertSurface = "board" | "scan" | "page" | "posting" | "dialog";

/**
 * THE ALERT FUNNEL IS COUNTED, or a box nobody fills in looks the same as one
 * everybody does. Each step is a job_board view, a lower-case word the
 * writer's list already admits (track-ab-event allowlist.ts), so it needs no
 * function deploy, and like every event it leaves only for a visitor who
 * allowed analytics. The address is never in it.
 */
export type JobAlertStep = "shown" | "submit" | "sent" | "failed" | "confirmed";
export const jobAlertVariant = (step: JobAlertStep, surface?: JobAlertSurface): string =>
  step === "confirmed" ? "alert_confirmed" : `alert_${step}_${surface ?? "board"}`;
export function trackJobAlert(step: JobAlertStep, surface?: JobAlertSurface): void {
  postTrackEvent({ testName: "job_board", variant: jobAlertVariant(step, surface), eventType: "view", visitorId: getVisitorId() });
}

export const ALERT_EMAIL = /^[^@\s<>,;"']+@[^@\s<>,;"']+\.[^@\s<>,;"'.]{2,}$/;

/**
 * In a dialog (`inDialog`) the heading and lede render as the dialog's own
 * Title and Description (`Heading`, `Description`), so the dialog is named and
 * described once, by them, with no second heading; the card drops its own
 * border and glow inside the dialog's. `note` is said under the lede, inside
 * the description, before the address is asked for.
 */
export function JobAlertSignup({ params, label, page, className, surface = "board", countShown = true, inDialog, note }: {
  params: JobAlertParams; label: string; page: string; className?: string; surface?: JobAlertSurface; countShown?: boolean;
  inDialog?: { Heading: ElementType; Description: ElementType }; note?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const inputId = useId();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<State>("idle");
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => { if (countShown) trackJobAlert("shown", surface); }, [surface, countShown]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const address = email.trim();
    if (!ALERT_EMAIL.test(address)) { setState("invalid"); setMessage(null); return; }
    setState("sending");
    setMessage(null);
    trackJobAlert("submit", surface);
    try {
      const { data, error } = await supabase.functions.invoke("job-alerts", {
        body: { action: "subscribe", email: address, params, label, page, locale: i18n.language },
      });
      if (!error && (data as { ok?: boolean } | null)?.ok === true) { setState("sent"); trackJobAlert("sent", surface); return; }
      const status = (error as { context?: { status?: number } } | null)?.context?.status;
      setState(status === 400 ? "invalid" : "error");
      trackJobAlert("failed", surface);
      if (status === 429) setMessage(t("jobAlerts.tooMany", "Too many sign-ups from this network. Try again later."));
    } catch {
      setState("error");
      trackJobAlert("failed", surface);
    }
  };

  const Heading: ElementType = inDialog?.Heading ?? "h2";
  const Description: ElementType = inDialog?.Description ?? "p";
  return (
    <section data-job-alert-signup="" aria-labelledby={inDialog ? undefined : `${inputId}-h`} className={`${inDialog ? "p-5" : "surface-featured rounded-xl border border-primary/40 bg-card p-5 shadow-glow"} ${className ?? ""}`}>
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-lg border border-primary/25 bg-primary-tint p-2 shadow-highlight"><BellRing className="h-4 w-4 text-primary" aria-hidden /></div>
        <div className="min-w-0 flex-1">
          <Heading {...(inDialog ? {} : { id: `${inputId}-h` })} className="text-base font-semibold text-foreground">
            {t("jobAlerts.heading", "Get new {{label}} by email", { label })}
          </Heading>
          <Description className="mt-1 text-sm text-muted-foreground">
            {t("jobAlerts.lede", "On any day new matches appear on companies' own job boards. No account, and one click to stop.")}
            {note && <span data-alert-note="" className="mt-2 block text-foreground">{note}</span>}
          </Description>
          {state === "sent" ? (
            <div role="status" className="mt-3 text-sm" data-alert-sent="">
              <p className="flex items-center gap-2 font-medium text-foreground">
                <Check className="h-4 w-4 text-success" aria-hidden />
                {t("jobAlerts.check", "Check your inbox: we sent a link to turn the alert on.")}
              </p>
              {/* WHICH ADDRESS, AND A WAY TO FIX IT (accounts-tools round 4, L7): a
                  typo (gmial.com) was stuck with no mail ever coming. */}
              <p className="mt-1 text-muted-foreground" data-alert-sent-to="">
                {t("jobAlerts.sentTo", "Sent to {{email}}.", { email: email.trim() })}{" "}
                <button
                  type="button"
                  onClick={() => { setState("idle"); setMessage(null); requestAnimationFrame(() => document.getElementById(inputId)?.focus()); }}
                  className="font-semibold text-primary underline underline-offset-2 hover:decoration-primary"
                  data-alert-wrong-address=""
                >
                  {t("jobAlerts.wrongAddress", "Wrong address?")}
                </button>
              </p>
              {/* AN ALERT ALREADY ON SENDS NOTHING NEW (audit M9). The answer is the
                  same whatever the address's state, so it cannot be used to learn
                  who gets which alert, and no mail is sent; a reader who asked
                  again for an alert they already had waited for a mail that never
                  came. So this is said to everyone. */}
              <p className="mt-1 text-muted-foreground" data-alert-already-on="">
                {t("jobAlerts.alreadyOn", "If this address already gets this alert, no new email is sent: the alert keeps coming as before.")}
              </p>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-3 flex flex-col gap-2 sm:flex-row" noValidate>
              <label htmlFor={inputId} className="sr-only">{t("jobAlerts.emailLabel", "Email address")}</label>
              <input
                id={inputId}
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => { setEmail(e.target.value); if (state === "invalid") setState("idle"); }}
                placeholder={t("jobAlerts.placeholder", "you@example.com")}
                aria-invalid={state === "invalid"}
                className="min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-highlight transition-[border-color,box-shadow] duration-fast placeholder:text-muted-foreground hover:border-muted-foreground focus:outline-none focus:border-primary focus:shadow-focus-glow focus:ring-2 focus:ring-ring"
              />
              <button
                type="submit"
                disabled={state === "sending"}
                className="btn-primary inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-[color,background-color,box-shadow] duration-fast hover:bg-primary-hover disabled:opacity-60"
              >
                {state === "sending" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                {t("jobAlerts.submit", "Email me new jobs")}
              </button>
            </form>
          )}
          {state === "invalid" && <p role="alert" className="mt-2 text-sm text-destructive">{t("jobAlerts.invalid", "Enter a valid email address.")}</p>}
          {state === "error" && <p role="alert" className="mt-2 text-sm text-destructive">{message ?? t("jobAlerts.error", "Something went wrong. Try again in a minute.")}</p>}
          <p className="mt-2 text-xs text-muted-foreground">
            {t("jobAlerts.privacyNote", "We use your address only for these alerts.")}{" "}
            <Link to="/privacy#job-alerts" className="underline underline-offset-2 hover:text-foreground">{t("jobAlerts.privacyLink", "Privacy")}</Link>
          </p>
        </div>
      </div>
    </section>
  );
}

/**
 * SHARE THIS SEARCH (owner, 2026-12-08: "continue with our plg motion"). The
 * board's address already is the search (Jobs.tsx writes every filter into
 * it), so sharing is copying it, tagged utm_source=share&utm_medium=search_link
 * so a visit it brings is counted as one (that arrival is the measure; the
 * click itself sends nothing, keeping the per-visitor event budget for the
 * board's milestones). Only the address is copied: never the page's state, a
 * posting the reader opened, or anything about them.
 */
export function shareSearchUrl(href: string): string {
  const u = new URL(href);
  for (const k of ["job", "save", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) u.searchParams.delete(k);
  u.searchParams.set("utm_source", "share");
  u.searchParams.set("utm_medium", "search_link");
  u.hash = "";
  return u.toString();
}

export function ShareSearchLink({ className }: { className?: string }) {
  const { t } = useTranslation();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const [url, setUrl] = useState("");
  const copy = async () => {
    const link = shareSearchUrl(window.location.href);
    setUrl(link);
    const { copyText } = await import("@/lib/agent-handoff");
    setState((await copyText(link)) ? "copied" : "failed");
  };
  return (
    <p className={`text-sm ${className ?? ""}`} data-share-search="">
      <button type="button" onClick={() => void copy()} className="link inline-flex items-center gap-1.5">
        <Link2 aria-hidden="true" className="h-3.5 w-3.5" />
        {t("jobAlerts.shareSearch", "Copy a link to this search")}
      </button>
      <span role="status" className="ml-2 text-muted-foreground">
        {state === "copied" ? t("jobAlerts.shareCopied", "Link copied: anyone can open this search") : state === "failed" ? t("jobAlerts.shareFailed", "Couldn't copy the link") : ""}
      </span>
      {/* A browser that refuses the clipboard still gets the link, selected, to copy by hand. */}
      {state === "failed" && url && (
        <input
          readOnly
          value={url}
          aria-label={t("jobAlerts.shareSearch", "Copy a link to this search")}
          onFocus={(e) => e.currentTarget.select()}
          autoFocus
          className="mt-2 block w-full max-w-xl rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground"
          data-share-search-url=""
        />
      )}
    </p>
  );
}
