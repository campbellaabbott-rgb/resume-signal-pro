/**
 * AT A GLANCE: four figures over the companies the directory has read, each
 * with its own denominator (the boards that could answer it) and one basis
 * line with the read's date. A figure with no board able to answer it is not
 * shown; the strip is absent until the first read lands.
 */
import { useTranslation } from "react-i18next";
import { Stat } from "@/components/data/Stat";
import { ago as fmtAgo, count as fmtCount } from "@/lib/format";
import { tPlural } from "@/lib/company/plural";
import { DIRECTORY_READ_MAX, GLANCE_MIN_BOARDS, type Glance } from "./directory-model";

export function DirectoryGlance({ glance, growthDays }: { glance: Glance; growthDays: number }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const fmt = (n: number) => fmtCount(n, { lng: lang });
  // A figure over a handful of boards says nothing; below the floor it is left out.
  const growthOk = glance.growthKnown >= GLANCE_MIN_BOARDS;
  const measuredOk = glance.measured >= GLANCE_MIN_BOARDS;
  if (!growthOk && !measuredOk) return null;
  const of = (k: number, n: number) => t("companyProfile.directory.ofN", "{{k}} of {{n}}", { k: fmt(k), n: fmt(n) });

  return (
    <section aria-labelledby="directory-glance" className="mb-14 rounded-xl border border-border bg-card p-5 shadow-xs" data-directory-glance="">
      <h2 id="directory-glance" className="text-lg font-semibold text-foreground">{t("companyProfile.directory.glanceTitle", "At a glance")}</h2>
      <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {growthOk ? (
          <Stat
            value={of(glance.grew, glance.growthKnown)}
            label={t("companyProfile.directory.glanceGrew", "grew over the last {{days}} days, of the boards we could measure", { days: fmt(growthDays) })}
          />
        ) : null}
        {measuredOk ? (
          <Stat value={of(glance.remote, glance.measured)} label={t("companyProfile.directory.glanceRemote", "have remote roles")} />
        ) : null}
        {measuredOk ? (
          <Stat value={of(glance.payMost, glance.measured)} label={t("companyProfile.directory.glancePay", "state pay on most of their roles")} />
        ) : null}
        {measuredOk && glance.topField ? (
          <Stat
            value={t(`jobsPage.categories.${glance.topField.field}`, glance.topField.field)}
            label={tPlural(t, "companyProfile.directory.glanceField", glance.topField.boards, { n: fmt(glance.topField.boards) }, "the most common field: {{n}} board mostly hires in it", "the most common field: {{n}} boards mostly hire in it")}
          />
        ) : null}
      </div>
      {measuredOk ? (
        <p className="mt-3 text-xs text-subtle-foreground" data-directory-glance-basis="">
          {tPlural(t, "companyProfile.directory.glanceBasis", glance.measured, {
            n: fmt(glance.measured),
            max: fmt(DIRECTORY_READ_MAX),
            ago: glance.readAt ? fmtAgo(glance.readAt, { lng: lang }) : "",
          }, "Across the {{n}} board read so far, from its newest dated open roles (up to {{max}}), read {{ago}}.", "Across the {{n}} boards read so far, from each one's newest dated open roles (up to {{max}} each), read {{ago}}.")}
        </p>
      ) : null}
    </section>
  );
}
