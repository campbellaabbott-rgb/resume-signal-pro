/**
 * THE POST FORM (design §2.3 roles, §12.2 projects; round R5).
 *
 * Sections in the order a poster thinks: the basics, where, the pay (or the
 * budget), the description, how to apply, how long it stays up. Every check
 * that can run in the browser is R3's own rule (src/lib/self-post/form.ts);
 * an error shows once the field is left or the poster tries to continue,
 * is tied to its control (aria-describedby + aria-invalid), and the summary
 * at the top lists every problem as a link that moves focus to its field.
 */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Info, Lightbulb, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FormSection, selectClass } from "@/components/self-post/ui";
import { regionName } from "@/components/self-post/PostPreview";
import {
  AI_WORK_TYPES, CURRENCIES, DURATIONS, EMPLOYMENT_TYPES, EXPIRY_DAYS, FREE_TAGS_MAX, FREE_TAG_MAX_LEN, LIMITS, OTHER_WORK_TYPES, PAY_NOTE_MAX, BENEFITS_MAX,
  PAY_PERIODS, POSTABLE_COUNTRIES, PROJECT_SKILLS, REGIONS, SKILLS_MAX, WORK_MODES, currencyFor, fieldId, looksLikeContractJob, payLawRow, toPostFields, withHttps,
  type FieldError, type FieldName, type PostDraft, type ProjectSkill,
} from "@/lib/self-post/form";
import { DURATION_LABELS, EMPLOYMENT_LABELS, ERROR_LABELS, PERIOD_LABELS, SKILL_LABELS, WORK_MODE_LABELS, WORK_TYPE_LABELS } from "@/components/self-post/labels";
import { cn } from "@/lib/utils";

export interface PostFormProps {
  draft: PostDraft;
  onChange: (next: PostDraft) => void;
  errors: FieldError[];
  /** Show every error now (the poster tried to continue). */
  showAll: boolean;
  /** Set by the page after a failed continue: the summary takes focus. */
  summaryRef: React.RefObject<HTMLDivElement>;
  /** Individuals post projects only; the role choice is never offered to them. */
  posterKind: "company" | "agency" | "individual";
  /** Switch to a role from the contract nudge (company/agency only). */
  onSwitchToRole?: () => void;
}

export function PostForm({ draft, onChange, errors, showAll, summaryRef, posterKind, onSwitchToRole }: PostFormProps) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language || "en";
  const [touched, setTouched] = useState<Set<FieldName>>(new Set());
  const [tagInput, setTagInput] = useState("");
  const tagRef = useRef<HTMLInputElement>(null);
  const role = draft.kind === "role";

  const set = <K extends keyof PostDraft>(k: K, v: PostDraft[K]) => onChange({ ...draft, [k]: v });
  const touch = (f: FieldName) => setTouched((s) => (s.has(f) ? s : new Set(s).add(f)));
  const errorText = (e: FieldError) => t(`selfPost.errors.${e.code}`, { ...(e.params ?? {}), defaultValue: ERROR_LABELS[e.code] ?? ERROR_LABELS.rule });
  const err = (f: FieldName): string | null => {
    const e = errors.find((x) => x.field === f);
    return e && (showAll || touched.has(f)) ? errorText(e) : null;
  };
  const visible = showAll ? errors : [];

  const countryOptions = useMemo(() => POSTABLE_COUNTRIES.map((c) => [c, regionName(c, lng)] as const).sort((a, b) => a[1].localeCompare(b[1], lng)), [lng]);
  const regions = REGIONS[draft.country.toUpperCase()];
  const law = role && (draft.workMode === "onsite" || draft.workMode === "hybrid") ? payLawRow(draft.country, draft.regionCode) : undefined;
  const usRemote = role && draft.workMode === "remote" && draft.applicantCountries.includes("US");
  const descLimit = role ? LIMITS.description.role : LIMITS.description.project;
  const descLen = draft.description.trim().length;
  const contractNudge = !role && posterKind !== "individual" && looksLikeContractJob(toPostFields(draft));

  const setCountry = (c: string) => {
    const next: PostDraft = { ...draft, country: c, regionCode: "" };
    const cur = currencyFor(c);
    if (cur && role && !draft.payCurrency) next.payCurrency = cur;
    if (cur && !role && !draft.budgetCurrency) next.budgetCurrency = cur;
    onChange(next);
  };
  const toggleApplicant = (c: string) => set("applicantCountries", draft.applicantCountries.includes(c) ? draft.applicantCountries.filter((x) => x !== c) : [...draft.applicantCountries, c]);
  const toggleSkill = (s: ProjectSkill) => {
    if (draft.skills.includes(s)) set("skills", draft.skills.filter((x) => x !== s));
    else if (draft.skills.length < SKILLS_MAX) set("skills", [...draft.skills, s]);
  };
  const addTag = () => {
    const v = tagInput.trim().slice(0, FREE_TAG_MAX_LEN);
    if (!v || draft.freeTags.length >= FREE_TAGS_MAX || draft.freeTags.some((x) => x.toLowerCase() === v.toLowerCase())) return;
    set("freeTags", [...draft.freeTags, v]);
    setTagInput("");
  };
  const [applicantPick, setApplicantPick] = useState("");

  return (
    <div className="space-y-6" data-self-post-form={draft.kind}>
      {visible.length > 0 ? (
        <div ref={summaryRef} tabIndex={-1} role="alert" aria-labelledby="sp-summary-title" className="rounded-2xl border border-destructive/40 bg-destructive-tint p-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-error-summary="">
          <h2 id="sp-summary-title" className="flex items-center gap-2 text-base font-semibold text-foreground">
            <AlertTriangle aria-hidden="true" className="h-4 w-4 text-destructive" />
            {t("selfPost.form.summaryTitle", "Fix these before you continue")}
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-6 text-sm">
            {visible.map((e) => (
              <li key={e.field}>
                <a href={`#${fieldId(e.field)}`} className="text-foreground underline underline-offset-2 hover:text-primary"
                  onClick={(ev) => { ev.preventDefault(); const el = document.getElementById(fieldId(e.field)); el?.focus(); el?.scrollIntoView({ block: "center" }); }}>
                  {errorText(e)}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <FormSection id="sp-basics" title={t("selfPost.form.basics", "The basics")}>
        <Field id={fieldId("title")} label={role ? t("selfPost.form.titleRole", "Job title") : t("selfPost.form.titleProject", "Project title")} error={err("title")} required
          hint={role ? t("selfPost.form.titleRoleHint", "The title applicants search for, like Senior Data Engineer. No pay, links or emoji.") : t("selfPost.form.titleProjectHint", "What you need, in a few words, like Build a support chatbot on our docs.")}>
          {(a) => <Input {...a} value={draft.title} maxLength={LIMITS.title.max + 20} onChange={(e) => set("title", e.target.value)} onBlur={() => touch("title")} />}
        </Field>
        {role ? (
          <Field id={fieldId("employmentType")} label={t("selfPost.form.employmentLabel", "Employment type")} error={err("employmentType")} required>
            {(a) => (
              <select {...a} className={selectClass} value={draft.employmentType} onChange={(e) => set("employmentType", e.target.value as PostDraft["employmentType"])} onBlur={() => touch("employmentType")}>
                <option value="">{t("selfPost.form.choose", "Choose…")}</option>
                {EMPLOYMENT_TYPES.map((x) => <option key={x} value={x}>{t(`selfPost.form.employment.${x}`, EMPLOYMENT_LABELS[x])}</option>)}
              </select>
            )}
          </Field>
        ) : (
          <>
            <Field id={fieldId("workType")} label={t("selfPost.form.workTypeLabel", "Kind of work")} error={err("workType")} required>
              {(a) => (
                <select {...a} className={selectClass} value={draft.workType} onChange={(e) => set("workType", e.target.value as PostDraft["workType"])} onBlur={() => touch("workType")}>
                  <option value="">{t("selfPost.form.choose", "Choose…")}</option>
                  <optgroup label={t("selfPost.form.workTypeAi", "AI work")}>
                    {AI_WORK_TYPES.map((x) => <option key={x} value={x}>{t(`selfPost.form.workType.${x}`, WORK_TYPE_LABELS[x])}</option>)}
                  </optgroup>
                  <optgroup label={t("selfPost.form.workTypeOther", "Other work")}>
                    {OTHER_WORK_TYPES.map((x) => <option key={x} value={x}>{t(`selfPost.form.workType.${x}`, WORK_TYPE_LABELS[x])}</option>)}
                  </optgroup>
                </select>
              )}
            </Field>
            <FieldGroup id={fieldId("skills")} legend={t("selfPost.form.skillsLegend", "Skills")} required error={err("skills")}
              hint={t("selfPost.form.skillsHint", "Pick up to {{max}}, and add up to {{tags}} of your own.", { max: SKILLS_MAX, tags: FREE_TAGS_MAX })}>
              <div className="flex flex-wrap gap-2">
                {PROJECT_SKILLS.map((s) => {
                  const on = draft.skills.includes(s);
                  return (
                    <button key={s} type="button" aria-pressed={on} disabled={!on && draft.skills.length >= SKILLS_MAX}
                      onClick={() => { toggleSkill(s); touch("skills"); }}
                      className={cn("inline-flex h-8 items-center rounded-full border px-3 text-sm transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 coarse:min-h-11",
                        on ? "border-primary bg-primary-tint text-foreground" : "border-border-strong bg-background text-muted-foreground hover:text-foreground")}>
                      {t(`selfPost.skills.${s}`, SKILL_LABELS[s])}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {draft.freeTags.map((tag) => (
                  <span key={tag} className="inline-flex h-8 items-center gap-1 rounded-full border border-border-strong bg-card pl-3 pr-1 text-sm text-foreground">
                    {tag}
                    <button type="button" onClick={() => set("freeTags", draft.freeTags.filter((x) => x !== tag))} aria-label={t("selfPost.form.removeTag", "Remove {{tag}}", { tag })}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
                {draft.freeTags.length < FREE_TAGS_MAX ? (
                  <span className="inline-flex items-center gap-2">
                    <label htmlFor="sp-free-tag" className="sr-only">{t("selfPost.form.addTagLabel", "Add your own skill")}</label>
                    <Input id="sp-free-tag" ref={tagRef} value={tagInput} maxLength={FREE_TAG_MAX_LEN} onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } }} placeholder={t("selfPost.form.addTagPlaceholder", "Your own skill")} className="h-8 w-44" />
                    <Button type="button" size="sm" variant="secondary" onClick={addTag}>{t("selfPost.form.addTag", "Add")}</Button>
                  </span>
                ) : null}
              </div>
            </FieldGroup>
          </>
        )}
      </FormSection>

      <FormSection id="sp-where" title={t("selfPost.form.where", "Where the work is")}
        description={t("selfPost.form.whereNote", "For now, work in the EU or EEA can't be posted; we are opening there later.")}>
        <FieldGroup id={fieldId("workMode")} legend={t("selfPost.form.workModeLegend", "Work arrangement")} required error={err("workMode")}>
          <div className="grid gap-2 sm:grid-cols-3">
            {WORK_MODES.map((m) => (
              <label key={m} className="flex cursor-pointer items-center gap-2 rounded-xl border border-border-strong bg-background px-3 py-2.5 text-sm text-foreground has-[:checked]:border-primary has-[:checked]:bg-primary-tint has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring coarse:min-h-11">
                <input type="radio" name="sp-work-mode" value={m} checked={draft.workMode === m} onChange={() => { set("workMode", m); touch("workMode"); }} className="h-4 w-4 accent-primary" />
                {t(`selfPost.form.workMode.${m}`, WORK_MODE_LABELS[m])}
              </label>
            ))}
          </div>
        </FieldGroup>
        {draft.workMode === "remote" ? (
          <FieldGroup id={fieldId("applicantCountries")} legend={role ? t("selfPost.form.applicantsLegend", "Countries you hire in") : t("selfPost.form.applicantsLegendProject", "Countries you can work with")}
            required={role} error={err("applicantCountries")} hint={role ? t("selfPost.form.applicantsHint", "Remote roles name where applicants can live.") : t("selfPost.form.applicantsHintProject", "Optional for projects. Leave empty if anyone outside the EU or EEA can take it.")}>
            {draft.applicantCountries.length ? (
              <ul className="flex flex-wrap gap-2">
                {draft.applicantCountries.map((c) => (
                  <li key={c} className="inline-flex h-8 items-center gap-1 rounded-full border border-border-strong bg-card pl-3 pr-1 text-sm text-foreground">
                    {regionName(c, lng)}
                    <button type="button" onClick={() => toggleApplicant(c)} aria-label={t("selfPost.form.removeCountry", "Remove {{country}}", { country: regionName(c, lng) })}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex max-w-md items-center gap-2">
              <label htmlFor="sp-applicant-add" className="sr-only">{t("selfPost.form.addCountry", "Add a country")}</label>
              <select id="sp-applicant-add" className={selectClass} value={applicantPick} onChange={(e) => { const c = e.target.value; if (c) { toggleApplicant(c); touch("applicantCountries"); } setApplicantPick(""); }}>
                <option value="">{t("selfPost.form.addCountry", "Add a country")}</option>
                {countryOptions.filter(([c]) => !draft.applicantCountries.includes(c)).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
              </select>
            </div>
          </FieldGroup>
        ) : draft.workMode ? (
          <div className="grid gap-5 md:grid-cols-3">
            <Field id={fieldId("country")} label={t("selfPost.form.country", "Country")} error={err("country")} required>
              {(a) => (
                <select {...a} className={selectClass} value={draft.country} onChange={(e) => setCountry(e.target.value)} onBlur={() => touch("country")}>
                  <option value="">{t("selfPost.form.choose", "Choose…")}</option>
                  {countryOptions.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
                </select>
              )}
            </Field>
            {regions ? (
              <Field id={fieldId("regionCode")} label={draft.country === "CA" ? t("selfPost.form.province", "Province or territory") : t("selfPost.form.state", "State")} error={err("regionCode")} required={role}>
                {(a) => (
                  <select {...a} className={selectClass} value={draft.regionCode} onChange={(e) => set("regionCode", e.target.value)} onBlur={() => touch("regionCode")}>
                    <option value="">{t("selfPost.form.choose", "Choose…")}</option>
                    {regions.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                  </select>
                )}
              </Field>
            ) : null}
            <Field id={fieldId("city")} label={t("selfPost.form.city", "City or area")} error={err("city")} required className={regions ? "" : "md:col-span-2"}>
              {(a) => <Input {...a} autoComplete="address-level2" maxLength={80} value={draft.city} onChange={(e) => set("city", e.target.value)} onBlur={() => touch("city")} />}
            </Field>
          </div>
        ) : null}
        {!role && draft.workMode === "remote" ? (
          <Field id="sp-timezone" label={t("selfPost.form.timezone", "Time-zone overlap wanted")} optionalLabel hint={t("selfPost.form.timezoneHint", "Like: 3 hours with US Eastern time.")}>
            {(a) => <Input {...a} maxLength={80} value={draft.timezone} onChange={(e) => set("timezone", e.target.value)} />}
          </Field>
        ) : null}
      </FormSection>

      {role ? (
        <FormSection id="sp-pay" title={t("selfPost.form.pay", "Pay")} description={t("selfPost.form.payNote", "Every role states its pay range. Posts without one can't go live.")}>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <Field id={fieldId("payMin")} label={t("selfPost.form.payMin", "From")} error={err("payMin")} required>
              {(a) => <Input {...a} inputMode="decimal" value={draft.payMin} onChange={(e) => set("payMin", e.target.value)} onBlur={() => touch("payMin")} placeholder="80000" />}
            </Field>
            <Field id={fieldId("payMax")} label={t("selfPost.form.payMax", "To")} error={err("payMax")} required>
              {(a) => <Input {...a} inputMode="decimal" value={draft.payMax} onChange={(e) => set("payMax", e.target.value)} onBlur={() => touch("payMax")} placeholder="100000" />}
            </Field>
            <Field id={fieldId("payCurrency")} label={t("selfPost.form.currency", "Currency")} error={err("payCurrency")} required>
              {(a) => <CurrencySelect a={a} value={draft.payCurrency} onChange={(v) => set("payCurrency", v)} onBlur={() => touch("payCurrency")} />}
            </Field>
            <Field id={fieldId("payPeriod")} label={t("selfPost.form.periodLabel", "Paid")} error={err("payPeriod")} required>
              {(a) => (
                <select {...a} className={selectClass} value={draft.payPeriod} onChange={(e) => set("payPeriod", e.target.value as PostDraft["payPeriod"])} onBlur={() => touch("payPeriod")}>
                  <option value="">{t("selfPost.form.choose", "Choose…")}</option>
                  {PAY_PERIODS.map((p) => <option key={p} value={p}>{t(`selfPost.form.period.${p}`, PERIOD_LABELS[p])}</option>)}
                </select>
              )}
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={draft.plusCommission} onChange={(e) => set("plusCommission", e.target.checked)} className="h-4 w-4 accent-primary" />
            {t("selfPost.form.plusCommission", "Plus commission or bonus")}
          </label>
          <Field id="sp-pay-note" label={t("selfPost.form.payNoteLabel", "Note about pay")} optionalLabel hint={t("selfPost.form.payNoteHint", "Up to {{max}} characters, like: Range depends on experience.", { max: PAY_NOTE_MAX })}>
            {(a) => <Input {...a} maxLength={PAY_NOTE_MAX} value={draft.payNote} onChange={(e) => set("payNote", e.target.value)} />}
          </Field>
          {law?.benefitsLine || usRemote ? (
            <Field id={fieldId("benefitsLine")} label={t("selfPost.form.benefits", "Benefits and other pay")} error={err("benefitsLine")} required={!!law?.benefitsLine}
              hint={t("selfPost.form.benefitsHint", "Colorado, Washington and Illinois ask for this: health cover, retirement, paid leave, bonuses.")}>
              {(a) => <Input {...a} maxLength={BENEFITS_MAX} value={draft.benefitsLine} onChange={(e) => set("benefitsLine", e.target.value)} onBlur={() => touch("benefitsLine")} />}
            </Field>
          ) : null}
          {law?.vacancyAndAiAnswers ? (
            <div className="grid gap-5 md:grid-cols-2">
              <YesNo id={fieldId("existingVacancy")} legend={t("selfPost.form.existingVacancy", "Is this an existing vacancy?")} value={draft.existingVacancy} error={err("existingVacancy")} onChange={(v) => { set("existingVacancy", v); touch("existingVacancy"); }} />
              <YesNo id={fieldId("aiScreening")} legend={t("selfPost.form.aiScreening", "Is AI used to screen applicants?")} value={draft.aiScreening} error={err("aiScreening")} onChange={(v) => { set("aiScreening", v); touch("aiScreening"); }} />
            </div>
          ) : null}
        </FormSection>
      ) : (
        <FormSection id="sp-budget" title={t("selfPost.form.budget", "Budget and timing")} description={t("selfPost.form.budgetNote", "Every project states what it pays, in money. Equity or revenue share can be added in the note, never instead.")}>
          <FieldGroup id={fieldId("budgetType")} legend={t("selfPost.form.budgetTypeLegend", "Budget type")} required error={err("budgetType")}>
            <div className="grid gap-2 sm:grid-cols-2">
              {(["fixed", "rate"] as const).map((b) => (
                <label key={b} className="flex cursor-pointer items-start gap-2 rounded-xl border border-border-strong bg-background px-3 py-2.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary-tint has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
                  <input type="radio" name="sp-budget-type" value={b} checked={draft.budgetType === b} onChange={() => { set("budgetType", b); touch("budgetType"); }} className="mt-0.5 h-4 w-4 accent-primary" />
                  <span>
                    <span className="block font-medium text-foreground">{b === "fixed" ? t("selfPost.form.fixed", "Fixed budget") : t("selfPost.form.rate", "Hourly or daily rate")}</span>
                    <span className="block text-muted-foreground">{b === "fixed" ? t("selfPost.form.fixedHint", "One price for the whole project, or a range.") : t("selfPost.form.rateHint", "Paid for the time worked.")}</span>
                  </span>
                </label>
              ))}
            </div>
          </FieldGroup>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            <Field id={fieldId("budgetMin")} label={draft.budgetType === "rate" ? t("selfPost.form.rateFrom", "Rate from") : t("selfPost.form.budgetFrom", "Budget")} error={err("budgetMin")} required>
              {(a) => <Input {...a} inputMode="decimal" value={draft.budgetMin} onChange={(e) => set("budgetMin", e.target.value)} onBlur={() => touch("budgetMin")} />}
            </Field>
            <Field id={fieldId("budgetMax")} label={t("selfPost.form.budgetTo", "Up to")} optionalLabel error={err("budgetMax")} hint={t("selfPost.form.budgetToHint", "Leave empty for a single figure.")}>
              {(a) => <Input {...a} inputMode="decimal" value={draft.budgetMax} onChange={(e) => set("budgetMax", e.target.value)} onBlur={() => touch("budgetMax")} />}
            </Field>
            <Field id={fieldId("budgetCurrency")} label={t("selfPost.form.currency", "Currency")} error={err("budgetCurrency")} required>
              {(a) => <CurrencySelect a={a} value={draft.budgetCurrency} onChange={(v) => set("budgetCurrency", v)} onBlur={() => touch("budgetCurrency")} />}
            </Field>
            {draft.budgetType === "rate" ? (
              <Field id={fieldId("budgetPer")} label={t("selfPost.form.per", "Per")} error={err("budgetPer")} required>
                {(a) => (
                  <select {...a} className={selectClass} value={draft.budgetPer} onChange={(e) => set("budgetPer", e.target.value as PostDraft["budgetPer"])} onBlur={() => touch("budgetPer")}>
                    <option value="">{t("selfPost.form.choose", "Choose…")}</option>
                    <option value="hour">{t("selfPost.form.perHour", "Hour")}</option>
                    <option value="day">{t("selfPost.form.perDay", "Day")}</option>
                  </select>
                )}
              </Field>
            ) : null}
          </div>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={draft.deliveryBonus} onChange={(e) => set("deliveryBonus", e.target.checked)} className="h-4 w-4 accent-primary" />
            {t("selfPost.form.deliveryBonus", "Plus a bonus on delivery")}
          </label>
          <Field id="sp-budget-note" label={t("selfPost.form.budgetNoteLabel", "Note about the budget")} optionalLabel hint={t("selfPost.form.budgetNoteHint", "Like: plus 0.5% equity. Up to {{max}} characters.", { max: PAY_NOTE_MAX })}>
            {(a) => <Input {...a} maxLength={PAY_NOTE_MAX} value={draft.budgetNote} onChange={(e) => set("budgetNote", e.target.value)} />}
          </Field>
          <div className="grid gap-5 md:grid-cols-3">
            <Field id={fieldId("duration")} label={t("selfPost.form.durationLabel", "How long it runs")} error={err("duration")} required>
              {(a) => (
                <select {...a} className={selectClass} value={draft.duration} onChange={(e) => set("duration", e.target.value as PostDraft["duration"])} onBlur={() => touch("duration")}>
                  <option value="">{t("selfPost.form.choose", "Choose…")}</option>
                  {DURATIONS.map((d) => <option key={d} value={d}>{t(`selfPost.form.duration.${d}`, DURATION_LABELS[d])}</option>)}
                </select>
              )}
            </Field>
            <Field id={fieldId("hoursPerWeek")} label={t("selfPost.form.hours", "Hours a week")} optionalLabel={draft.budgetType !== "rate"} required={draft.budgetType === "rate"} error={err("hoursPerWeek")}>
              {(a) => <Input {...a} inputMode="numeric" value={draft.hoursPerWeek} onChange={(e) => set("hoursPerWeek", e.target.value.replace(/[^\d]/g, "").slice(0, 2))} onBlur={() => touch("hoursPerWeek")} />}
            </Field>
            <Field id="sp-start" label={t("selfPost.form.start", "Start date")} optionalLabel>
              {(a) => <Input {...a} type="date" value={draft.startDate} onChange={(e) => set("startDate", e.target.value)} />}
            </Field>
          </div>
          {contractNudge ? (
            <div role="note" className="flex items-start gap-3 rounded-xl border border-signal/30 bg-signal-tint p-4 text-sm text-foreground" data-contract-nudge="">
              <Lightbulb aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-signal" />
              <div>
                <p>{t("selfPost.form.contractNudge", "This looks like a contract job. Post it as a role (employment type: contract) so it shows in job search.")}</p>
                {onSwitchToRole ? <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={onSwitchToRole}>{t("selfPost.form.contractSwitch", "Post it as a role")}</Button> : null}
              </div>
            </div>
          ) : null}
        </FormSection>
      )}

      <FormSection id="sp-description" title={role ? t("selfPost.form.descriptionRole", "About the role") : t("selfPost.form.descriptionProject", "What you need done")}>
        <Field id={fieldId("description")} label={role ? t("selfPost.form.descriptionRoleLabel", "Description") : t("selfPost.form.descriptionProjectLabel", "Scope and deliverables")} error={err("description")} required
          hint={<>
            {role ? t("selfPost.form.descriptionRoleHint", "What the person will do, what you need from them, and how hiring works.") : t("selfPost.form.descriptionProjectHint", "What has to be built or done, what you will hand over, and what counts as finished.")}{" "}
            {t("selfPost.form.descriptionFormat", "Plain text: blank lines start paragraphs, lines starting with \"- \" become bullets.")}
          </>}>
          {(a) => (
            <Textarea {...a} rows={12} value={draft.description} onChange={(e) => set("description", e.target.value)} onBlur={() => touch("description")} className="min-h-[16rem] font-[inherit]" />
          )}
        </Field>
        <p className={cn("-mt-3 text-xs tabular-nums", descLen > descLimit.max || (touched.has("description") && descLen < descLimit.min) ? "text-destructive" : "text-muted-foreground")} aria-live="polite" data-description-count="">
          {t("selfPost.form.count", "{{n}} of {{min}}–{{max}} characters", { n: descLen.toLocaleString(lng), min: descLimit.min.toLocaleString(lng), max: descLimit.max.toLocaleString(lng) })}
        </p>
      </FormSection>

      <FormSection id="sp-apply" title={role ? t("selfPost.form.applyRole", "How to apply") : t("selfPost.form.applyProject", "How to respond")}
        description={t("selfPost.form.applyNote", "Link to your careers page or hiring system, or give an email address at your domain. Chat apps and link shorteners can't be used.")}>
        <FieldGroup id={fieldId("apply")} legend={t("selfPost.form.applyBy", "Applicants")} error={err("apply")} required>
          <div className="grid gap-2 sm:grid-cols-2">
            {(["url", "email"] as const).map((v) => (
              <label key={v} className="flex cursor-pointer items-center gap-2 rounded-xl border border-border-strong bg-background px-3 py-2.5 text-sm text-foreground has-[:checked]:border-primary has-[:checked]:bg-primary-tint has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring coarse:min-h-11">
                <input type="radio" name="sp-apply-by" value={v} checked={draft.applyBy === v} onChange={() => set("applyBy", v)} className="h-4 w-4 accent-primary" />
                {v === "url" ? t("selfPost.form.applyUrlChoice", "Apply on a web page") : t("selfPost.form.applyEmailChoice", "Apply by email")}
              </label>
            ))}
          </div>
        </FieldGroup>
        {draft.applyBy === "url" ? (
          <Field id={fieldId("applyUrl")} label={t("selfPost.form.applyUrl", "Application link")} error={err("applyUrl")} required
            hint={t("selfPost.form.applyUrlHint", "We open this link to check it goes to your site or a known hiring system.")}>
            {(a) => <Input {...a} type="url" inputMode="url" value={draft.applyUrl} placeholder="https://" onChange={(e) => set("applyUrl", e.target.value)} onBlur={() => { set("applyUrl", withHttps(draft.applyUrl)); touch("applyUrl"); }} />}
          </Field>
        ) : (
          <Field id={fieldId("applyEmail")} label={t("selfPost.form.applyEmail", "Application email")} error={err("applyEmail")} required
            hint={posterKind === "individual" ? t("selfPost.form.applyEmailHintIndividual", "Use the address on your account.") : t("selfPost.form.applyEmailHint", "An address at your organization's domain. It is never shown in the page's code or our API.")}>
            {(a) => <Input {...a} type="email" inputMode="email" value={draft.applyEmail} onChange={(e) => set("applyEmail", e.target.value)} onBlur={() => touch("applyEmail")} />}
          </Field>
        )}
      </FormSection>

      <FormSection id="sp-listing" title={t("selfPost.form.listing", "How long it stays up")}>
        <FieldGroup id={fieldId("expiryDays")} legend={t("selfPost.form.expiryLegend", "Listed for")} error={err("expiryDays")}
          hint={t("selfPost.form.expiryHint", "You can renew it twice, from 3 days before it ends, for up to 30 more days each time.")}>
          <div className="grid grid-cols-3 gap-2 sm:max-w-md">
            {EXPIRY_DAYS.map((d) => (
              <label key={d} className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-border-strong bg-background px-3 py-2.5 text-sm text-foreground has-[:checked]:border-primary has-[:checked]:bg-primary-tint has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring coarse:min-h-11">
                <input type="radio" name="sp-expiry" value={d} checked={draft.expiryDays === d} onChange={() => set("expiryDays", d)} className="h-4 w-4 accent-primary" />
                {t("selfPost.form.days", "{{n}} days", { n: d })}
              </label>
            ))}
          </div>
        </FieldGroup>
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {t("selfPost.form.searchNote", "Your post appears on the board as soon as it is live. Search engines see it after our next site update.")}
        </p>
      </FormSection>
    </div>
  );
}

function CurrencySelect({ a, value, onChange, onBlur }: { a: Record<string, unknown>; value: string; onChange: (v: string) => void; onBlur: () => void }) {
  const { t } = useTranslation();
  return (
    <select {...a} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur}>
      <option value="">{t("selfPost.form.choose", "Choose…")}</option>
      {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  );
}

function YesNo({ id, legend, value, error, onChange }: { id: string; legend: ReactNode; value: "" | "yes" | "no"; error: string | null; onChange: (v: "yes" | "no") => void }) {
  const { t } = useTranslation();
  return (
    <FieldGroup id={id} legend={legend} required error={error}>
      <div className="flex gap-2">
        {(["yes", "no"] as const).map((v) => (
          <label key={v} className="flex cursor-pointer items-center gap-2 rounded-xl border border-border-strong bg-background px-4 py-2 text-sm text-foreground has-[:checked]:border-primary has-[:checked]:bg-primary-tint has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring coarse:min-h-11">
            <input type="radio" name={id} value={v} checked={value === v} onChange={() => onChange(v)} className="h-4 w-4 accent-primary" />
            {v === "yes" ? t("selfPost.form.yes", "Yes") : t("selfPost.form.no", "No")}
          </label>
        ))}
      </div>
    </FieldGroup>
  );
}
