// The page a job-alert confirmation link opens (owner, 2026-12-06: "a really
// good plg motion"; src/components/jobs/JobAlertSignup.tsx).
//
// DOUBLE OPT-IN, as the market pulse's (MarketPulseConfirm.tsx): the box on a
// board page only asks, the job-alerts function mails a single-use link, and
// the alert turns on when -- and only when -- its owner presses the button
// here. A button, not the page load: mail scanners open links on their own.
// The id and token ride in the URL FRAGMENT, which index.html's first script
// moves into this tab's storage before any analytics can read the address.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BellRing, Check, Loader2 } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { supabase } from "@/integrations/supabase/client";
import { trackJobAlert } from "@/components/jobs/JobAlertSignup";
import { forgetConfirmFragment } from "@/lib/confirm-link";
import { stashedFragment, takeStashed } from "@/lib/auth-fragment";

type State = "ready" | "confirming" | "done" | "invalid" | "error" | "missing";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The alert a confirmation fragment names, or null when it names none. */
export function jobAlertFromHash(hash: string): { id: string; token: string } | null {
  const p = new URLSearchParams(String(hash ?? "").replace(/^#/, ""));
  const id = p.get("id") ?? "";
  const token = p.get("token") ?? "";
  return UUID.test(id) && /^[0-9a-f]{48}$/.test(token) ? { id, token } : null;
}

/** Only our own board's address is followed from the function's answer. */
const ownBoard = (u: unknown): string | null => {
  if (typeof u !== "string") return null;
  const m = /^https:\/\/resumebooster\.work(\/jobs(?:[/?][^\s]*)?)$/.exec(u);
  return m ? m[1] : null;
};

export default function JobAlertConfirm() {
  const { t } = useTranslation();
  const [target] = useState(() => (typeof window === "undefined" ? null : jobAlertFromHash(stashedFragment(window.location.hash, "/alerts/confirm"))));
  const [state, setState] = useState<State>(target ? "ready" : "missing");
  const [label, setLabel] = useState<string | null>(null);
  const [board, setBoard] = useState<string | null>(null);

  useEffect(() => {
    if (state === "done" || state === "invalid") { forgetConfirmFragment(); takeStashed("fragment"); }
  }, [state]);

  const confirm = async () => {
    if (!target) return;
    setState("confirming");
    try {
      const { data, error } = await supabase.functions.invoke("job-alerts", { body: { action: "confirm", ...target } });
      const answer = data as { confirmed?: boolean; label?: unknown; url?: unknown } | null;
      if (!error && answer?.confirmed) {
        setLabel(typeof answer.label === "string" ? answer.label : null);
        setBoard(ownBoard(answer.url));
        setState("done");
        trackJobAlert("confirmed");
        return;
      }
      const status = (error as { context?: { status?: number } } | null)?.context?.status;
      setState(status === 400 ? "invalid" : "error");
    } catch {
      setState("error");
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <SEO
        title={t("jobAlerts.confirm.metaTitle", "Confirm your job alert | Resume Booster")}
        description={t("jobAlerts.confirm.metaDescription", "Turn on the job alert you asked for.")}
        path="/alerts/confirm"
        noIndex
      />
      <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 text-center">
        <div className="mx-auto w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
          {state === "done" ? <Check className="w-6 h-6 text-success" /> : <BellRing className="w-6 h-6 text-primary" />}
        </div>
        <h1 className="text-xl font-semibold text-foreground mb-2">{t("jobAlerts.confirm.title", "Turn on your job alert")}</h1>

        {(state === "ready" || state === "confirming" || state === "error") && (
          <>
            <p className="text-sm text-muted-foreground mb-5">
              {t("jobAlerts.confirm.lede", "Press the button and we'll email you new openings on any day some appear. You can stop it from any of those emails.")}
            </p>
            <button
              type="button"
              onClick={confirm}
              disabled={state === "confirming"}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 disabled:opacity-60 transition-colors"
            >
              {state === "confirming" && <Loader2 className="w-4 h-4 animate-spin" />}
              {t("jobAlerts.confirm.button", "Turn on my alert")}
            </button>
          </>
        )}

        {state === "done" && (
          <>
            <p role="status" className="text-sm text-muted-foreground mb-5">
              {label
                ? t("jobAlerts.confirm.doneNamed", "You're set. On any day new openings for {{label}} appear, we'll email them to you.", { label })
                : t("jobAlerts.confirm.done", "You're set. On any day new openings appear, we'll email them to you.")}
            </p>
            <Link to={board ?? "/jobs"} className="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90">
              {t("jobAlerts.confirm.seeJobs", "See the jobs now")}
            </Link>
            {/* ANOTHER ROLE (2026-12-12): the moment an alert turns on is when a
                reader knows it works; the alerts page keeps no email, so this
                is one link, not a second form. */}
            <p className="mt-3">
              <Link to="/job-alerts" data-alert-another="" className="text-sm text-primary underline underline-offset-2">
                {t("jobAlerts.page.another", "Add another role")}
              </Link>
            </p>
            <p className="mt-4 text-sm text-muted-foreground">
              {t("jobAlerts.confirm.scanTip", "Before you apply, check your resume against a posting with the free scan.")}{" "}
              <Link to="/resume-checker" className="text-primary underline underline-offset-2">{t("jobAlerts.confirm.scanLink", "Scan my resume")}</Link>
            </p>
          </>
        )}

        {state === "invalid" && (
          <>
            <p role="alert" className="text-sm text-muted-foreground">{t("jobAlerts.confirm.invalid", "This link is not valid or was already used. Sign up again from any jobs page.")}</p>
            <Link to="/job-alerts" className="mt-3 inline-block text-sm text-primary underline underline-offset-2">{t("jobAlerts.nav", "Job alerts")}</Link>
          </>
        )}
        {state === "error" && <p role="alert" className="text-sm text-destructive mt-3">{t("jobAlerts.confirm.error", "Something went wrong. Try again in a minute.")}</p>}
        {state === "missing" && <p className="text-sm text-muted-foreground">{t("jobAlerts.confirm.missing", "Open the link from your confirmation email to turn on your alert.")}</p>}
      </div>
    </div>
  );
}
