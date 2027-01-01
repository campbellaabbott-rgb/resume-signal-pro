/**
 * THE PREVIEW: the post as seekers will read it (design §6.1, §12.4).
 *
 * PLAIN TEXT ONLY. Everything the poster typed is rendered as React text:
 * paragraphs split on blank lines, lines starting "- " as list items, and no
 * link is ever an anchor here (description links become clickable on the
 * board only after the server's link checks, review M9). There is no
 * dangerouslySetInnerHTML in this file, and a test holds that.
 */
import { useTranslation } from "react-i18next";
import { BadgeCheck, Briefcase, CalendarClock, ExternalLink, Mail, MapPin, Timer, UserRound, Wallet } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import type { PostDraft } from "@/lib/self-post/form";
import { DURATION_LABELS, EMPLOYMENT_LABELS, SKILL_LABELS } from "@/components/self-post/labels";
import type { PosterKind } from "@/lib/self-post/api";

export interface PreviewPoster {
  kind: PosterKind;
  displayName: string;
  domain?: string;
}

/** Paragraphs and "- " bullet runs, as plain strings. Exported for the test. */
export function textBlocks(description: string): Array<{ type: "p"; text: string } | { type: "ul"; items: string[] }> {
  const out: Array<{ type: "p"; text: string } | { type: "ul"; items: string[] }> = [];
  for (const para of description.replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const lines = para.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim());
    let buf: string[] = [];
    let items: string[] = [];
    const flushP = () => { if (buf.length) { out.push({ type: "p", text: buf.join(" ") }); buf = []; } };
    const flushUl = () => { if (items.length) { out.push({ type: "ul", items }); items = []; } };
    for (const l of lines) {
      const m = l.match(/^\s*[-•*]\s+(.*)$/);
      if (m) { flushP(); items.push(m[1]); } else { flushUl(); buf.push(l.trim()); }
    }
    flushP();
    flushUl();
  }
  return out;
}

function hostOf(url: string): string | null {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return null; }
}

export function formatAmount(n: number, currency: string, lng: string): string {
  try {
    return new Intl.NumberFormat(lng, { style: "currency", currency, currencyDisplay: "code", maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
  } catch {
    return `${currency} ${n}`;
  }
}

export function PostPreview({ draft, poster, parsed }: {
  draft: PostDraft;
  poster: PreviewPoster;
  /** Parsed amounts (the form's own parse): min/max for pay or budget. */
  parsed: { min?: number; max?: number };
}) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language || "en";
  const role = draft.kind === "role";
  const currency = role ? draft.payCurrency : draft.budgetCurrency;
  const hasMoney = typeof parsed.min === "number" && Number.isFinite(parsed.min) && !!currency;
  const range = hasMoney
    ? parsed.max !== undefined && parsed.max !== parsed.min && Number.isFinite(parsed.max)
      ? `${formatAmount(parsed.min!, currency, lng)}–${formatAmount(parsed.max!, currency, lng)}`
      : formatAmount(parsed.min!, currency, lng)
    : null;
  const per = role
    ? draft.payPeriod ? t(`selfPost.preview.per.${draft.payPeriod}`, { hour: "an hour", day: "a day", week: "a week", month: "a month", year: "a year" }[draft.payPeriod]) : ""
    : draft.budgetType === "rate" && draft.budgetPer ? t(`selfPost.preview.per.${draft.budgetPer}`, draft.budgetPer === "hour" ? "an hour" : "a day") : draft.budgetType === "fixed" ? t("selfPost.preview.fixed", "fixed budget") : "";

  const place = draft.workMode === "remote"
    ? t("selfPost.preview.remote", "Remote") + (draft.applicantCountries.length ? ` · ${draft.applicantCountries.map((c) => regionName(c, lng)).join(", ")}` : "")
    : [draft.city.trim(), draft.regionCode, draft.country ? regionName(draft.country, lng) : ""].filter(Boolean).join(", ")
      + (draft.workMode === "hybrid" ? ` · ${t("selfPost.preview.hybrid", "Hybrid")}` : "");
  const applyHost = draft.applyBy === "url" ? hostOf(draft.applyUrl.trim()) : null;
  const blocks = textBlocks(draft.description);

  return (
    <article aria-labelledby="sp-preview-title" className="rounded-2xl border border-border bg-card p-5 shadow-surface md:p-7" data-self-post-preview="">
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {poster.kind === "individual" ? (
          <>
            <span>{t("selfPost.preview.byIndividual", "Posted on Resume Booster by {{name}}", { name: poster.displayName })}</span>
            <Chip variant="outline" icon={<UserRound />}>{t("selfPost.preview.individual", "Individual")}</Chip>
          </>
        ) : (
          <>
            <span>{poster.kind === "agency"
              ? t("selfPost.preview.byAgency", "Posted by {{name}}, a recruiting agency, for a client", { name: poster.displayName })
              : t("selfPost.preview.by", "Posted on Resume Booster by {{name}}", { name: poster.displayName })}</span>
            {poster.domain ? <Chip variant="live" icon={<BadgeCheck />} title={t("selfPost.preview.chipTitle", "The person who posted this confirmed an email address at {{domain}}.", { domain: poster.domain })}>{poster.domain}</Chip> : null}
            {poster.kind === "agency" ? <Chip variant="agency">{t("selfPost.preview.agency", "Agency")}</Chip> : null}
          </>
        )}
      </p>
      <h2 id="sp-preview-title" className="mt-3 break-words text-2xl font-semibold tracking-tight text-foreground">
        {draft.title.trim() || <span className="text-muted-foreground">{t("selfPost.preview.noTitle", "Your title")}</span>}
      </h2>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-foreground">
        {range ? <li className="flex items-center gap-1.5 font-medium"><Wallet aria-hidden="true" className="h-4 w-4 text-success" />{range}{per ? ` ${per}` : ""}{role && draft.plusCommission ? ` · ${t("selfPost.preview.plusCommission", "plus commission or bonus")}` : ""}{!role && draft.deliveryBonus ? ` · ${t("selfPost.preview.plusBonus", "plus a bonus on delivery")}` : ""}</li> : null}
        {place ? <li className="flex items-center gap-1.5"><MapPin aria-hidden="true" className="h-4 w-4 text-muted-foreground" />{place}</li> : null}
        {role && draft.employmentType ? <li className="flex items-center gap-1.5"><Briefcase aria-hidden="true" className="h-4 w-4 text-muted-foreground" />{t(`selfPost.form.employment.${draft.employmentType}`, EMPLOYMENT_LABELS[draft.employmentType])}</li> : null}
        {!role && draft.duration ? <li className="flex items-center gap-1.5"><Timer aria-hidden="true" className="h-4 w-4 text-muted-foreground" />{t(`selfPost.form.duration.${draft.duration}`, DURATION_LABELS[draft.duration])}</li> : null}
        <li className="flex items-center gap-1.5 text-muted-foreground"><CalendarClock aria-hidden="true" className="h-4 w-4" />{t("selfPost.preview.closes", "Listed for {{days}} days after it goes live", { days: draft.expiryDays })}</li>
      </ul>
      {role && draft.payNote.trim() ? <p className="mt-2 text-sm text-muted-foreground">{draft.payNote.trim()}</p> : null}
      {!role && draft.budgetNote.trim() ? <p className="mt-2 text-sm text-muted-foreground">{draft.budgetNote.trim()}</p> : null}
      {role && draft.benefitsLine.trim() ? <p className="mt-2 text-sm text-muted-foreground"><span className="font-medium text-foreground">{t("selfPost.preview.benefits", "Benefits and other pay:")}</span> {draft.benefitsLine.trim()}</p> : null}
      {!role && (draft.skills.length || draft.freeTags.length) ? (
        <ul className="mt-4 flex flex-wrap gap-1.5" aria-label={t("selfPost.form.skillsLegend", "Skills")}>
          {draft.skills.map((s) => <li key={s}><Chip variant="neutral">{t(`selfPost.skills.${s}`, SKILL_LABELS[s])}</Chip></li>)}
          {draft.freeTags.filter((x) => x.trim()).map((s) => <li key={`f-${s}`}><Chip variant="outline">{s.trim()}</Chip></li>)}
        </ul>
      ) : null}
      <div className="mt-6 space-y-3 border-t border-border pt-5 text-sm leading-relaxed text-foreground" data-preview-description="">
        {blocks.length ? blocks.map((b, i) => b.type === "p"
          ? <p key={i} className="break-words">{b.text}</p>
          : <ul key={i} className="list-disc space-y-1 pl-5">{b.items.map((it, j) => <li key={j} className="break-words">{it}</li>)}</ul>)
          : <p className="text-muted-foreground">{t("selfPost.preview.noDescription", "Your description appears here.")}</p>}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-border pt-5">
        <span aria-disabled="true" className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" data-preview-apply="">
          {draft.applyBy === "email"
            ? <><Mail aria-hidden="true" className="h-4 w-4" />{role ? t("selfPost.preview.applyEmail", "Apply by email") : t("selfPost.preview.respondEmail", "Respond by email")}</>
            : <>{applyHost ? t("selfPost.preview.applyOn", "Apply on {{host}}", { host: applyHost }) : t("selfPost.preview.apply", "Apply")}<ExternalLink aria-hidden="true" className="h-4 w-4" /></>}
        </span>
        <span className="text-xs text-muted-foreground">{t("selfPost.preview.applyNote", "The button works once the post is live.")}</span>
      </div>
    </article>
  );
}

function regionName(code: string, lng: string): string {
  try {
    return new Intl.DisplayNames([lng], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
export { regionName };
