/**
 * THE WAY IN: a company's open roles on our board. Every tile and card ends
 * in a quiet "See open roles →" link (a text link, never a filled button:
 * the page's one primary action is the search above) into /jobs scoped to the
 * employer (the row's own scope, never past COMPANY_SCOPE_MAX); under it, its
 * most common fields as chips, each into /jobs scoped to the employer AND
 * that field.
 *
 * MEASURING: every link carries data-company-click (the row's token),
 * data-company-click-kind (roles | field | profile) and
 * data-company-click-section (known | all | insight | rail | compare; a rail tile adds data-company-rail, the rail id), so a click counter that
 * reads data-* attributes can count which employers send seekers to the
 * board. No tracking code runs here.
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight } from "lucide-react";
import { count as fmtCount } from "@/lib/format";
import { tPlural } from "@/lib/company/plural";
import { rolesHref, type BoardFacts, type DirectoryRow } from "./directory-model";

export type ClickSection = "known" | "all" | "insight" | "rail" | "compare";

export const clickAttrs = (token: string, kind: "roles" | "field" | "profile", section: ClickSection) => ({
  "data-company-click": token,
  "data-company-click-kind": kind,
  "data-company-click-section": section,
});

export function RoleLinks({
  row, facts, section, field = null, figure, compact = false, countShown = false, aside = null,
}: {
  row: DirectoryRow;
  facts: BoardFacts | null;
  section: ClickSection;
  /** Field mode: the CTA's figure counts this field, and its link narrows to it. */
  field?: string | null;
  /** The figure the CTA prints; null prints "See open roles". */
  figure: number | null;
  compact?: boolean;
  /** The tile prints the figure big already: the link says "See open roles" (its accessible name keeps the figure). */
  countShown?: boolean;
  /** Printed on the link's line (compact) or under it: the counted time. */
  aside?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const href = field || !row.href ? rolesHref(row.scope, { field }) : row.href;
  const fieldName = field ? t(`jobsPage.categories.${field}`, field) : "";
  const chips = !field && facts && !row.collided ? facts.fields.slice(0, compact ? 2 : 3) : [];
  // A TILE ENDS IN ONE QUIET FOOTER LINE: its field chips first, then the
  // roles link with the caller's aside (the counted time) on the same line,
  // so every tile in a row puts its figure at the same height.
  const linkEl = (
        <Link
          to={href}
          className={`group inline-flex ${compact ? "shrink-0 whitespace-nowrap" : "max-w-full"} items-center gap-1.5 rounded-sm py-1 text-sm font-medium text-primary underline-offset-4 transition-colors hover:text-primary-hover hover:underline coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`}
          aria-label={
            figure !== null
              ? field
                ? tPlural(t, "companyProfile.directory.fieldOpenLabel", figure, { n: fmtCount(figure, { lng: lang }), field: fieldName, company: row.name }, "{{n}} open role in {{field}} at {{company}}", "{{n}} open roles in {{field}} at {{company}}")
                : tPlural(t, "companyProfile.directory.seeOpenLabel", figure, { n: fmtCount(figure, { lng: lang }), company: row.name }, "See {{n}} open role at {{company}}", "See {{n}} open roles at {{company}}")
              : t("companyProfile.directory.seeRolesLabel", "See open roles at {{company}}", { company: row.name })
          }
          data-directory-roles=""
          {...clickAttrs(row.token, "roles", section)}
        >
          {figure !== null && !(countShown && !field)
            ? field
              ? tPlural(t, "companyProfile.directory.fieldOpen", figure, { n: fmtCount(figure, { lng: lang }), field: fieldName }, "{{n}} open role in {{field}}", "{{n}} open roles in {{field}}")
              : tPlural(t, "companyProfile.directory.seeOpen", figure, { n: fmtCount(figure, { lng: lang }) }, "See {{n}} open role", "See {{n}} open roles")
            : t("companyProfile.directory.seeRoles", "See open roles")}
          <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
        </Link>
  );
  const chipsEl = (
        chips.length > 0 ? (
          <p className="mt-2 flex flex-wrap items-center gap-1.5 text-meta text-muted-foreground" data-directory-chips="">
            {compact ? null : <span>{t("companyProfile.directory.searchAt", "Search roles at {{company}}:", { company: row.name })}</span>}
            {chips.map((c) => {
              const label = t(`jobsPage.categories.${c.field}`, c.field);
              return (
                <Link
                  key={c.field}
                  to={rolesHref(row.scope, { field: c.field })}
                  aria-label={t("companyProfile.directory.fieldChipLabel", "Search {{field}} roles at {{company}}", { field: label, company: row.name })}
                  className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-foreground hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11 coarse:px-3"
                  data-directory-chip={c.field}
                  {...clickAttrs(row.token, "field", section)}
                >
                  {label}
                </Link>
              );
            })}
          </p>
        ) : null
  );
  if (compact) {
    return (
      <div className="relative z-10 mt-2">
        {chipsEl}
        <div className="relative z-10 mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
          {linkEl}
          {aside}
        </div>
      </div>
    );
  }
  return (
    <div className="relative z-10 mt-3">
      {linkEl}
      {aside}
      {chipsEl}
    </div>
  );
}
