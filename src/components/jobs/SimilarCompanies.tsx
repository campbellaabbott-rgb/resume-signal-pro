// Similar employers on a company page: other boards hiring in the same
// dominant field, ranked by open roles, excluded boards filtered server-side.
// Turns a company page from a leaf into a hub.
//
// WHAT A ROW MAY SAY (design spec 5.5g, audit CP25). get_similar_companies
// ranks by field alone: its rows carry no country and no as-of. So the
// heading says "(any country)" rather than implying a local peer, a row's
// open-role count prints only when the reader returns the day it was counted
// (open_roles_as_of; today's reader returns none, so no count prints), and a
// headcount prints only with the date it was true (D11, datedHeadcount).
// Counts that do print are grouped in the reader's language.
//
// WHERE IT GOES. In the rail on a desktop, after the first page of results on
// a phone, and inside the empty state of a board with no open roles. One
// view, three placements; the data is read once per token while in flight.
// ONCE PER PAGE (companies round 17): the company page also drew the same six
// employers again, full width under the older roles, so a desktop reader met
// them in the rail and again at the foot, and a phone reader after page one
// and again at the foot. Jobs.tsx now draws that "page" placement only where
// the lander places none of its own (similarFootPlacement).
//
// WHAT A ROW SHOWS (companies round 17): the employer's own logo where the
// directory carries one (public/logos/, read in the directory's lazy chunk,
// so this module does not carry the well-known list), else its tinted
// initials in the same box, then its name. Under the list, one link to the
// field's own page (/jobs/field/<slug>), where every employer hiring in the
// field is; the bake prints the same heading and link on the company page a
// crawler reads (scripts/prerender-company-peers.mjs).

import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useCompanyProfileLink } from "@/lib/seo/lander-manifest";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { datedHeadcount } from "@/lib/headcount";
import { inflight } from "@/lib/company/inflight";
import { count as fmtCount, date as fmtDate } from "@/lib/format";
import { tPlural } from "@/lib/company/plural";
import { cn } from "@/lib/utils";
import { isCollidedToken } from "@/lib/board-collisions";
import { isUsajobsBoard, type LanderModel } from "@/lib/company/lander-model";
import { isBoardCategory } from "@/lib/job-board-categories";
import { CompanyMark } from "@/components/companies/CompanyMark";

// A chunk that fails to load (a stale chunk after a deploy, a dropped line)
// leaves the initials, never an error thrown into the page (review L2).
const CompanyLogo = lazy(() => import("@/components/companies/CompanyLogo")
  .then((m) => ({ default: m.CompanyLogo }))
  .catch(() => ({ default: ({ name, className }: { name: string; tokens: readonly string[]; size?: "sm" | "md" | "lg"; className?: string }) => <CompanyMark name={name} size="sm" className={className} /> })));

/** One 32 px box for the logo and for the initials that stand in while it loads, or for good. */
const ROW_LOGO_BOX = "h-8 w-8 text-[11px]";

function RowLogo({ name, token }: { name: string; token: string }) {
  const mark = <CompanyMark name={name} size="sm" className={ROW_LOGO_BOX} />;
  return (
    <Suspense fallback={mark}>
      <CompanyLogo name={name} tokens={[token]} size="sm" className={ROW_LOGO_BOX} />
    </Suspense>
  );
}

/**
 * WHERE THE FULL-WIDTH SECTION AT THE COMPANY PAGE'S FOOT GOES (round 17):
 * only where the lander does not already show the same employers.
 *   - No similar section in the model (uncarried: a token we do not carry,
 *     whose reader the lander skips too): nowhere (review L1).
 *   - A board with no open roles (zero): nowhere; its empty state lists them.
 *   - A results list on screen: the desktop rail and the phone list after
 *     page one carry them; but on a desktop an opened posting takes the
 *     rail's place, and its list with it, so then the foot carries them on a
 *     desktop only ("desktop").
 *   - No results list (a filter that matched nothing, an error, a refused
 *     read): the desktop rail still carries them, the phone list after page
 *     one is not drawn, so the foot carries them on a phone only ("phone",
 *     review M1), the way out when a filter found nothing.
 *   - Still loading: nowhere yet.
 */
export type SimilarResults = "loading" | "list" | "none";
export function similarFootPlacement(
  model: Pick<LanderModel, "sections" | "variant"> | null | undefined,
  { postingOpen, results }: { postingOpen: boolean; results: SimilarResults },
): "desktop" | "phone" | null {
  if (!model?.sections.similar || model.variant === "zero") return null;
  if (results === "none") return "phone";
  if (results === "list" && postingOpen) return "desktop";
  return null;
}

export interface SimilarRow {
  company: string;
  company_token: string;
  open_roles: number;
  /** The day open_roles was counted. Not returned today, so no count prints. */
  open_roles_as_of?: string | null;
  employees: number | null;
  /** The day the count was true; today's reader returns none, so no count prints (D11). */
  employees_as_of?: string | null;
  employee_basis: string | null;
  category: string;
}

const PLAIN_DATE = /^\d{4}-\d{2}-\d{2}/;

/**
 * A ROW THE LIST MAY SHOW UNDER "companies … from their own career systems"
 * (S13-120). The live reader returned the federal listing site as one
 * employer, named after one agency ('Veterans Health Administration',
 * /jobs/company/usajobs), and a board name two hiring systems share is not
 * one employer either. Migration 20261012136000 drops both server-side; until
 * it is live everywhere, the page drops them too.
 */
export const similarRowShown = (r: SimilarRow): boolean =>
  !!r && typeof r.company === "string" && typeof r.company_token === "string" && !isUsajobsBoard(r.company_token, null) && !isCollidedToken(r.company_token);

/** get_similar_companies for one token, asked once while in flight. Empty until it answers, and on failure. */
export function useSimilarCompanies(companyToken: string | null | undefined, enabled = true, limit = 6): SimilarRow[] {
  const [rows, setRows] = useState<SimilarRow[]>([]);
  useEffect(() => {
    let cancelled = false;
    setRows([]);
    if (!companyToken || !enabled) return;
    inflight(`get_similar_companies:${companyToken}:${limit}`, async () => {
      const { data } = await (supabase as unknown as {
        rpc: (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown }>;
      }).rpc("get_similar_companies", { p_token: companyToken, p_limit: limit });
      return data;
    }).then((data) => {
      if (!cancelled && Array.isArray(data)) {
        setRows((data as SimilarRow[]).filter(similarRowShown));
      }
    }).catch(() => { /* additive module */ });
    return () => { cancelled = true; };
  }, [companyToken, enabled, limit]);
  return rows;
}

export function SimilarCompaniesView({ rows, variant = "page", limit, headingLevel = 2 }: {
  rows: SimilarRow[];
  /** "page": full-width section; "rail": the desktop rail; "inline": inside an empty state or after page one. */
  variant?: "page" | "rail" | "inline";
  limit?: number;
  headingLevel?: 2 | 3;
}) {
  const { t, i18n } = useTranslation();
  // SEO-010: an employer link goes to its written company page, or to the
  // live board filtered to the board when the bake wrote none.
  // A similar employer opens its profile: the written page, or the profile
  // address with rel="nofollow" when the bake wrote none (SEO-010).
  const profileLink = useCompanyProfileLink();
  const shown = typeof limit === "number" ? rows.slice(0, limit) : rows;
  if (shown.length === 0) return null;
  const lang = i18n.language || "en";
  const field = t(`jobsPage.categories.${shown[0].category}`, shown[0].category);
  // The field's own page, when the category is one the board has a page for.
  const fieldSlug = isBoardCategory(shown[0].category) ? shown[0].category : null;
  const H = (headingLevel === 3 ? "h3" : "h2") as "h2" | "h3";

  return (
    <section
      data-similar-employers={variant}
      className={cn(
        variant === "page" && "container py-8",
        variant === "rail" && "rounded-lg border border-border bg-card p-4",
        variant === "inline" && "pt-2",
      )}
    >
      <H className="text-base font-semibold text-foreground">
        {t("companyProfile.similar.title", "Also hiring in {{field}} (any country)", { field })}
      </H>
      <p className="text-meta text-muted-foreground mt-0.5 mb-2">
        {t("jobsPage.similar.blurb", "Companies with live openings in the same field, from their own career systems.")}
      </p>
      <ul
        className={cn(
          "grid gap-1.5",
          variant === "page" && "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
          // A phone at 420 px and up has room for two names side by side.
          variant === "inline" && "grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-1",
        )}
        data-similar-list=""
      >
        {shown.map((r) => {
          // A headcount prints with the date it was true or not at all (D11).
          const head = datedHeadcount(r);
          const counted = typeof r.open_roles === "number" && typeof r.open_roles_as_of === "string" && PLAIN_DATE.test(r.open_roles_as_of);
          return (
            <li key={r.company_token}>
              <Link
                to={profileLink(r.company_token).href}
                rel={profileLink(r.company_token).rel}
                className="group flex min-h-11 items-center gap-3 rounded-md border border-border bg-card px-2.5 py-2 transition-colors hover:border-border-strong hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none"
              >
                <RowLogo name={r.company} token={r.company_token} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-foreground truncate">{r.company}</span>
                  {(counted || head) && (
                    <span className="block text-xs text-muted-foreground">
                      {counted && tPlural(t, "companyProfile.similar.openRolesAsOf", r.open_roles, { n: fmtCount(r.open_roles, { lng: lang }), date: fmtDate(r.open_roles_as_of!, { lng: lang }) }, "{{n}} open role · as of {{date}}", "{{n}} open roles · as of {{date}}")}
                      {counted && head && " · "}
                      {head && (
                        // Basis label rides along (same keys the intel panel uses) —
                        // an unattributed headcount reads as our claim; it isn't.
                        <>
                          {t("jobsPage.similar.employees", "≈{{n}} employees", { n: fmtCount(head.n, { lng: lang }) })}
                          {" ("}{r.employee_basis === "yc_self_reported"
                            ? t("jobsPage.intel.basisYc", "YC profile")
                            : t("jobsPage.intel.basisPr", "public records")}{", "}{t("jobsPage.intel.asOf", "as of {{date}}", { date: head.asOf })}{")"}
                        </>
                      )}
                    </span>
                  )}
                </span>
                <ArrowRight className="w-4 h-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary shrink-0 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
      {fieldSlug ? (
        <p className="mt-2.5 text-sm">
          <Link
            to={`/jobs/field/${fieldSlug}`}
            className="inline-flex min-h-11 items-center gap-1 rounded-sm font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
            data-similar-field-link=""
          >
            {t("companyProfile.similar.fieldLink", "See all {{field}} jobs", { field })}
          </Link>
        </p>
      ) : null}
    </section>
  );
}

export function SimilarCompanies({ companyToken }: { companyToken: string }) {
  const rows = useSimilarCompanies(companyToken);
  return <SimilarCompaniesView rows={rows} variant="page" />;
}
