/**
 * THE POSTER PAGES' SHARED PIECES (round R5): the page frame, the "opens
 * soon" state, a labeled field with its error tied to the control, the
 * status chip and the step bar. Design tokens only (design-no-raw-palette).
 */
import { useId, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Clock, Hourglass, LogIn, XCircle } from "lucide-react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { PostStatus } from "@/lib/self-post/api";

export function PageFrame({ eyebrow, title, lead, actions, children, narrow = false }: {
  eyebrow?: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  narrow?: boolean;
}) {
  return (
    <>
      <Header />
      <main id="main-content" className="min-h-screen pt-20 pb-24" data-self-post-page="">
        <div className="relative border-b border-border bg-card edge-glow">
          <div className={cn("container py-10 md:py-14", narrow ? "max-w-3xl" : "max-w-5xl")}>
            {eyebrow ? <p className="type-eyebrow">{eyebrow}</p> : null}
            <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0 max-w-3xl">
                <h1 className="text-3xl font-semibold tracking-tight text-foreground md:text-4xl md:leading-[1.1]">{title}</h1>
                {lead ? <p className="mt-3 max-w-2xl text-base text-muted-foreground md:text-lg">{lead}</p> : null}
              </div>
              {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
            </div>
          </div>
        </div>
        <div className={cn("container pt-8 md:pt-10", narrow ? "max-w-3xl" : "max-w-5xl")}>{children}</div>
      </main>
      <Footer />
    </>
  );
}

/** The honest state while posting is not open: no form, no call, and where to look meanwhile. */
export function OpensSoon() {
  const { t } = useTranslation();
  return (
    <section role="status" aria-labelledby="sp-opens-soon" className="rounded-2xl border border-primary/30 bg-card p-6 shadow-surface md:p-8" data-self-post-opens-soon="">
      <div aria-hidden="true" className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-primary/25 bg-primary-tint text-primary">
        <Clock className="h-5 w-5" />
      </div>
      <h2 id="sp-opens-soon" className="text-xl font-semibold tracking-tight text-foreground">
        {t("selfPost.soon.title", "Posting opens soon")}
      </h2>
      <p className="mt-2 max-w-reading text-sm text-muted-foreground">
        {t("selfPost.soon.body", "Employers, recruiters and project owners will be able to post here for free. We are finishing the checks that keep every post honest before we open it.")}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button asChild variant="secondary"><Link to="/jobs">{t("selfPost.soon.browse", "Browse open jobs")}</Link></Button>
        <Button asChild variant="ghost"><Link to="/companies">{t("selfPost.soon.companies", "See companies hiring")}</Link></Button>
      </div>
    </section>
  );
}

export function SignInCard() {
  const { t } = useTranslation();
  const here = typeof window === "undefined" ? "/employer" : window.location.pathname + window.location.search;
  return (
    <section aria-labelledby="sp-sign-in" className="rounded-2xl border border-border bg-card p-6 shadow-surface md:p-8" data-self-post-sign-in="">
      <div aria-hidden="true" className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-primary/25 bg-primary-tint text-primary">
        <LogIn className="h-5 w-5" />
      </div>
      <h2 id="sp-sign-in" className="text-xl font-semibold tracking-tight text-foreground">{t("selfPost.signIn.title", "Sign in to post")}</h2>
      <p className="mt-2 max-w-reading text-sm text-muted-foreground">
        {t("selfPost.signIn.body", "Posting is free. You need an account so you can edit, renew and close your posts later. Next, you confirm an email address at the employer's own domain.")}
      </p>
      <Button asChild className="mt-5"><Link to={`/auth?next=${encodeURIComponent(here)}`}>{t("selfPost.signIn.cta", "Sign in or create an account")}</Link></Button>
    </section>
  );
}

export function LoadingBlock({ rows = 3 }: { rows?: number }) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-live="polite" className="space-y-3" data-self-post-loading="">
      <span className="sr-only">{t("selfPost.loading", "Loading…")}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden="true" className="rounded-xl border border-border bg-card p-5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="mt-3 h-3 w-2/3" />
        </div>
      ))}
    </div>
  );
}

/**
 * One labeled control. The label names it, the hint and the error are tied
 * to it with aria-describedby, and aria-invalid marks it, so a screen reader
 * hears the problem on focus. `children` gets the ids to put on the control.
 */
export function Field({ id, label, hint, error, required, optionalLabel, children, className }: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  optionalLabel?: boolean;
  children: (a: { id: string; "aria-describedby"?: string; "aria-invalid"?: true; "aria-required"?: true }) => ReactNode;
  className?: string;
}) {
  const { t } = useTranslation();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("space-y-1.5", className)} data-field={id}>
      <label htmlFor={id} className="block text-sm font-medium text-foreground">
        {label}
        {required ? <span aria-hidden="true" className="ml-0.5 text-destructive">*</span> : null}
        {optionalLabel ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">{t("selfPost.form.optional", "(optional)")}</span> : null}
      </label>
      {children({ id, ...(describedBy ? { "aria-describedby": describedBy } : {}), ...(error ? { "aria-invalid": true as const } : {}), ...(required ? { "aria-required": true as const } : {}) })}
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 text-sm text-destructive" data-field-error="">
          <XCircle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
      {hint ? <p id={hintId} className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** A group of radios or checkboxes with one legend, one error. */
export function FieldGroup({ id, legend, hint, error, required, children, className }: {
  id: string;
  legend: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <fieldset id={id} tabIndex={-1} aria-describedby={[errorId, hintId].filter(Boolean).join(" ") || undefined} aria-invalid={error ? true : undefined} className={cn("space-y-2 focus:outline-none", className)} data-field={id}>
      <legend className="text-sm font-medium text-foreground">
        {legend}
        {required ? <span aria-hidden="true" className="ml-0.5 text-destructive">*</span> : null}
      </legend>
      {hint ? <p id={hintId} className="text-xs text-muted-foreground">{hint}</p> : null}
      {children}
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 text-sm text-destructive" data-field-error="">
          <XCircle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </fieldset>
  );
}

/** The select every form control on these pages uses: the field's own look, native for phones and screen readers. */
export const selectClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 text-base text-foreground shadow-highlight transition-[border-color,box-shadow] duration-fast hover:border-muted-foreground focus-visible:border-primary focus-visible:shadow-focus-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 aria-[invalid=true]:border-destructive md:text-sm coarse:min-h-11";

/** A card section of the form, with a numbered heading. */
export function FormSection({ id, title, description, children }: { id: string; title: ReactNode; description?: ReactNode; children: ReactNode }) {
  const headingId = `${id}-heading`;
  return (
    <section aria-labelledby={headingId} className="rounded-2xl border border-border bg-card p-5 shadow-surface md:p-6" data-form-section={id}>
      <h2 id={headingId} className="text-lg font-semibold tracking-tight text-foreground">{title}</h2>
      {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      <div className="mt-5 space-y-5">{children}</div>
    </section>
  );
}

export function StatusChip({ status, pending }: { status: PostStatus; pending?: boolean }) {
  const { t } = useTranslation();
  const label: Record<PostStatus, string> = {
    draft: t("selfPost.status.draft", "Draft"),
    waiting_review: t("selfPost.status.waiting_review", "Waiting for review"),
    live: t("selfPost.status.live", "Live"),
    rejected: t("selfPost.status.rejected", "Not approved"),
    closed: t("selfPost.status.closed", "Closed"),
    expired: t("selfPost.status.expired", "Expired"),
    removed: t("selfPost.status.removed", "Removed"),
    suspended: t("selfPost.status.suspended", "Paused for review"),
  };
  const variant = status === "live" ? "live" : status === "waiting_review" || status === "suspended" ? "caution" : status === "rejected" || status === "removed" ? "danger" : "neutral";
  const icon = status === "live" ? <Check /> : status === "waiting_review" || status === "suspended" ? <Hourglass /> : status === "rejected" || status === "removed" ? <XCircle /> : null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Chip variant={variant} icon={icon} data-post-status={status}>{label[status]}</Chip>
      {pending ? <Chip variant="caution" icon={<Hourglass />}>{t("selfPost.status.editWaiting", "Change waiting for review")}</Chip> : null}
    </span>
  );
}

/** The step bar: where the poster is, as an ordered list a screen reader can follow. */
export function Steps({ steps, current }: { steps: string[]; current: number }) {
  const { t } = useTranslation();
  const uid = useId();
  return (
    <nav aria-label={t("selfPost.steps.label", "Steps")} className="mb-6" data-self-post-steps="">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
        {steps.map((s, i) => {
          const done = i < current;
          const here = i === current;
          return (
            <li key={`${uid}-${i}`} className="flex items-center gap-2" aria-current={here ? "step" : undefined}>
              <span
                aria-hidden="true"
                className={cn(
                  "inline-flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold tabular-nums",
                  done ? "border-success/40 bg-success-tint text-success" : here ? "border-primary bg-primary text-primary-foreground" : "border-border-strong bg-card text-muted-foreground",
                )}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className={cn(here ? "font-semibold text-foreground" : "text-muted-foreground")}>
                <span className="sr-only">{done ? t("selfPost.steps.srDone", "Done:") : here ? t("selfPost.steps.srCurrent", "Current step:") : t("selfPost.steps.srTodo", "Next:")} </span>
                {s}
              </span>
              {i < steps.length - 1 ? <span aria-hidden="true" className="mx-1 hidden h-px w-6 bg-border-strong sm:inline-block" /> : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
