/**
 * FREE JOB ALERTS FOR THE ROLES YOU WANT (owner, 2026-12-12: "a free job alerts
 * feature where people can sign up for free job alerts for the roles they want
 * and we send them email notifications once we add roles like they identified").
 *
 * The alert box (JobAlertSignup) sat under a search a reader had already run.
 * This page is the front door: name the role, optionally a place or remote,
 * leave an address. It posts the same job-alerts subscribe as the box (one
 * confirmation mail, double opt-in, nothing sent before it is pressed), so the
 * alert is the board's own search for those words and the mail arrives on any
 * day the board adds matching roles (20261212100000), never an empty one.
 *
 * After a sign-up the reader can add another role at once; the address stays.
 * Counted as the box is counted, surface "page" (job_board alert_*_page).
 */
import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BellRing, Check, Loader2, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SEO } from "@/components/seo/SEO";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { ALERT_EMAIL, trackJobAlert, type JobAlertParams } from "@/components/jobs/JobAlertSignup";
import { BOARD_CATEGORY_SLUGS, type BoardCategorySlug } from "@/lib/job-board-categories";
import { BOARD_CATEGORY_LABELS } from "@/lib/board-category-labels";

type State = "idle" | "sending" | "sent" | "needRole" | "invalid" | "error";

/** What the alert watches: the role's words, the field, the place as typed, remote as the board's work mode. */
export function rolesAlertParams(role: string, place: string, remote: boolean, field: BoardCategorySlug | null = null): JobAlertParams {
  const p: JobAlertParams = {};
  const q = role.trim().replace(/\s+/g, " ").slice(0, 80);
  if (q) p.q = q;
  if (field) p.category = field;
  const where = place.trim().replace(/\s+/g, " ").slice(0, 80);
  if (where) p.location = where;
  if (remote) p.workMode = "remote";
  return p;
}

/**
 * A link can fill the form in (owner, 2026-12-14: "people can ... get job
 * alerts super easy"): the widget's "get these jobs by email" line, an
 * assistant, or anyone sharing an alert sends /job-alerts?q=&location=&remote=1&field=,
 * so the reader only leaves an address. Read once, never trusted: text is
 * trimmed and cut, a field must be one of the board's own.
 */
export interface AlertPrefill { role: string; place: string; remote: boolean; field: BoardCategorySlug | null }
export function alertPrefill(search: string): AlertPrefill {
  const sp = new URLSearchParams(search);
  const text = (k: string) => (sp.get(k) ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  const f = (sp.get("field") ?? sp.get("category") ?? "").trim().toLowerCase();
  const mode = (sp.get("mode") ?? sp.get("workMode") ?? "").toLowerCase();
  return {
    role: text("q") || text("role"),
    place: text("location"),
    remote: ["1", "true", "yes"].includes((sp.get("remote") ?? "").toLowerCase()) || mode === "remote",
    field: (BOARD_CATEGORY_SLUGS as readonly string[]).includes(f) ? (f as BoardCategorySlug) : null,
  };
}

/** The board link for the same search, so a reader can see today's matches. */
export function rolesBoardPath(p: JobAlertParams): string {
  const qs = new URLSearchParams();
  if (p.q) qs.set("q", p.q);
  if (p.location) qs.set("location", p.location);
  if (p.category) qs.set("category", p.category);
  if (p.workMode) qs.set("mode", p.workMode);
  return `/jobs?${qs.toString()}`;
}

export default function JobAlertsPage() {
  const { t, i18n } = useTranslation();
  const id = useId();
  const { search } = useLocation();
  const [prefill] = useState<AlertPrefill>(() => alertPrefill(search));
  const [role, setRole] = useState(prefill.role);
  const [place, setPlace] = useState(prefill.place);
  const [remote, setRemote] = useState(prefill.remote);
  const [area, setArea] = useState<BoardCategorySlug | null>(prefill.field);
  const emailRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<State>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [lastParams, setLastParams] = useState<JobAlertParams | null>(null);
  useEffect(() => { trackJobAlert("shown", "page"); }, []);
  // Arrived with the search filled in: the address is the only thing left to type.
  useEffect(() => { if (prefill.role || prefill.field) emailRef.current?.focus({ preventScroll: true }); }, [prefill]);
  const fieldName = (f: string) => t(`jobsPage.categories.${f}`, BOARD_CATEGORY_LABELS[f as BoardCategorySlug] ?? f);

  const label = (p: JobAlertParams): string =>
    !p.q
      ? p.category ? t("jobAlerts.labelField", "{{field}} jobs", { field: fieldName(p.category) }) : t("jobAlerts.labelAll", "jobs")
      : p.workMode === "remote"
      ? t("jobAlerts.labelRemote", "remote “{{q}}” jobs", { q: p.q })
      : p.location
        ? t("jobAlerts.labelSearchIn", "“{{q}}” jobs in {{place}}", { q: p.q, place: p.location })
        : t("jobAlerts.labelSearch", "“{{q}}” jobs", { q: p.q });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!role.trim() && !area) { setState("needRole"); return; }
    const address = email.trim();
    if (!ALERT_EMAIL.test(address)) { setState("invalid"); return; }
    const params = rolesAlertParams(role, place, remote, area);
    setState("sending");
    setMessage(null);
    trackJobAlert("submit", "page");
    try {
      const { data, error } = await supabase.functions.invoke("job-alerts", {
        body: { action: "subscribe", email: address, params, label: label(params), page: "/job-alerts", locale: i18n.language },
      });
      if (!error && (data as { ok?: boolean } | null)?.ok === true) {
        setLastParams(params);
        setState("sent");
        trackJobAlert("sent", "page");
        return;
      }
      const status = (error as { context?: { status?: number } } | null)?.context?.status;
      setState(status === 400 ? "invalid" : "error");
      trackJobAlert("failed", "page");
      if (status === 429) setMessage(t("jobAlerts.tooMany", "Too many sign-ups from this network. Try again later."));
    } catch {
      setState("error");
      trackJobAlert("failed", "page");
    }
  };

  const another = () => { setRole(""); setPlace(""); setRemote(false); setArea(null); setState("idle"); };
  const field = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40";

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title={t("jobAlerts.page.metaTitle", "Free job alerts by email | Resume Booster")}
        description={t("jobAlerts.page.metaDescription", "Tell us the role you want and where. We email you new openings from companies' own job boards on any day some appear. Free, no account.")}
        path="/job-alerts"
        noIndex
      />
      <Header />
      <main className="mx-auto max-w-xl px-4 py-10">
        <div className="mb-6 flex items-start gap-3">
          <div className="mt-1 rounded-full bg-primary/10 p-2"><BellRing className="h-5 w-5 text-primary" aria-hidden /></div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">{t("jobAlerts.page.title", "Free job alerts for the roles you want")}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("jobAlerts.page.lede", "Tell us the role and the place. On any day companies post new matching jobs on their own job boards, we email them to you. Free, no account, one click to stop.")}
            </p>
          </div>
        </div>

        {state === "sent" && lastParams ? (
          <div role="status" className="rounded-2xl border border-primary/30 bg-primary/5 p-5" data-job-alerts-sent="">
            <p className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Check className="h-4 w-4 text-success" aria-hidden />
              {t("jobAlerts.check", "Check your inbox: we sent a link to turn the alert on.")}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">{label(lastParams)}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={another} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-semibold text-foreground hover:bg-muted">
                <Plus className="h-4 w-4" aria-hidden />
                {t("jobAlerts.page.another", "Add another role")}
              </button>
              <Link to={rolesBoardPath(lastParams)} className="inline-flex items-center rounded-lg px-3 py-2 text-sm font-semibold text-primary underline-offset-2 hover:underline">
                {t("jobAlerts.page.seeNow", "See matching jobs now")}
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-4 rounded-2xl border border-border bg-card p-5">
            <div>
              <label htmlFor={`${id}-role`} className="mb-1 block text-sm font-medium text-foreground">{t("jobAlerts.page.roleLabel", "Role you want")}</label>
              {area && (
                <p className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-alert-field={area}>
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">{fieldName(area)}</span>
                  <button type="button" onClick={() => setArea(null)} className="underline underline-offset-2 hover:text-foreground">
                    {t("jobAlerts.page.anyField", "Any field")}
                  </button>
                </p>
              )}
              <input id={`${id}-role`} type="text" value={role} maxLength={80} autoComplete="organization-title"
                onChange={(e) => { setRole(e.target.value); if (state === "needRole") setState("idle"); }}
                placeholder={t("jobAlerts.page.rolePlaceholder", "e.g. registered nurse")}
                aria-invalid={state === "needRole"} className={field} />
            </div>
            <div>
              <label htmlFor={`${id}-place`} className="mb-1 block text-sm font-medium text-foreground">{t("jobAlerts.page.placeLabel", "Place (optional)")}</label>
              <input id={`${id}-place`} type="text" data-track-value value={place} maxLength={80}
                onChange={(e) => setPlace(e.target.value)}
                placeholder={t("jobAlerts.page.placePlaceholder", "e.g. Austin, TX")} className={field} />
            </div>
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input type="checkbox" checked={remote} onChange={(e) => setRemote(e.target.checked)} className="h-4 w-4 rounded border-border" />
              {t("jobAlerts.page.remote", "Remote jobs only")}
            </label>
            <div>
              <label htmlFor={`${id}-email`} className="mb-1 block text-sm font-medium text-foreground">{t("jobAlerts.emailLabel", "Email address")}</label>
              <input ref={emailRef} id={`${id}-email`} type="email" inputMode="email" autoComplete="email" value={email}
                onChange={(e) => { setEmail(e.target.value); if (state === "invalid") setState("idle"); }}
                placeholder={t("jobAlerts.placeholder", "you@example.com")}
                aria-invalid={state === "invalid"} className={field} />
            </div>
            <button type="submit" disabled={state === "sending"}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
              {state === "sending" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {t("jobAlerts.submit", "Email me new jobs")}
            </button>
            {state === "needRole" && <p role="alert" className="text-sm text-destructive">{t("jobAlerts.page.needRole", "Enter the role you want.")}</p>}
            {state === "invalid" && <p role="alert" className="text-sm text-destructive">{t("jobAlerts.invalid", "Enter a valid email address.")}</p>}
            {state === "error" && <p role="alert" className="text-sm text-destructive">{message ?? t("jobAlerts.error", "Something went wrong. Try again in a minute.")}</p>}
          </form>
        )}

        <p className="mt-4 text-xs text-muted-foreground">
          {t("jobAlerts.page.how", "How it works: we send one email to confirm. After that, an email arrives only on days with new matches, never one with nothing in it.")}{" "}
          {t("jobAlerts.privacyNote", "We use your address only for these alerts.")}{" "}
          <Link to="/privacy#job-alerts" className="underline underline-offset-2 hover:text-foreground">{t("jobAlerts.privacyLink", "Privacy")}</Link>
        </p>
      </main>
      <Footer />
    </div>
  );
}
