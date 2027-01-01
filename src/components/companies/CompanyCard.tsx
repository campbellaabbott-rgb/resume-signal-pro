/**
 * ONE COMPANY IN THE DIRECTORY: what a seeker deciding where to apply can
 * learn at a glance, each figure with its basis, and two ways in (the
 * company page, and its open roles on the board).
 *
 * Every figure prints only when its source answered; a missing one prints
 * nothing, never a 0. The shares are of the board's NEWEST DATED OPEN ROLES
 * (at most DIRECTORY_READ_MAX), and the card says so under them. A board
 * name two hiring systems share (collided) gets no employer-level line at
 * all: its facts could describe two companies as one.
 */
import { lazy, Suspense, useId, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronDown, TrendingUp } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { ago as fmtAgo, count as fmtCount, date as fmtDate, percent as fmtPercent } from "@/lib/format";
import { tPlural } from "@/lib/company/plural";
import { useCompanyProfileLink } from "@/lib/seo/lander-manifest";
import { LayoffFilingChip, type LayoffFiling } from "@/components/jobs/LayoffFilingLine";
import { MOSTLY_SHARE, TILE_MIN_READ, isMost, rolesHref, type BoardFacts, type BoardGrowth, type DirectoryRow } from "./directory-model";
import { CompanyLogo } from "./CompanyLogo";
import { TileInsights } from "./TileInsights";
import { RoleLinks, clickAttrs, type ClickSection } from "./RoleLinks";
import { TileActions } from "./TileActions";

const CompanyDetails = lazy(() => import("./CompanyDetails"));

/** A country code in the reader's language ("DE" -> "Germany" / "Deutschland"). */
export function countryName(code: string, lang: string): string {
  try {
    return new Intl.DisplayNames([lang], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export interface CompanyCardProps {
  row: DirectoryRow;
  /** undefined while the read is in flight; null when it answered nothing for this board. */
  facts: BoardFacts | null | undefined;
  growth: BoardGrowth | null | undefined;
  layoff: LayoffFiling | null | undefined;
  /** Field mode: the field the card's open-role figure counts. */
  field?: string | null;
  /** The facts reader is unavailable (failed, or not deployed): no skeleton waits for it. */
  factsUnavailable?: boolean;
  /** Which part of the page the card is in, for the click attributes. */
  section?: ClickSection;
}

export function CompanyCard({ row, facts, growth, layoff, field = null, factsUnavailable = false, section = "all" }: CompanyCardProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const profile = useCompanyProfileLink();
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const page = profile(row.token);
  const read = facts && facts.read > 0 && !row.collided ? facts : null;
  const isUsajobs = row.token === "usajobs";
  const grew = !row.collided && !row.group && growth?.verdict === "grew" ? growth : null;
  const openFigure = field ? facts?.fieldOpen ?? null : row.open;
  // The trend counts the whole board: in field mode the card's figure is one field's, so no trend.
  const trend = !row.collided && !field ? facts?.trend ?? null : null;

  return (
    <li className="relative flex flex-col rounded-xl border border-border bg-card p-5 transition-colors hover:border-border-strong focus-within:border-primary" data-directory-card={row.token}>
      <div className="flex items-start gap-3">
        <CompanyLogo name={row.name} tokens={row.scope} />
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold leading-snug text-foreground">
            <Link to={page.href} rel={page.rel} className={`hover:underline underline-offset-2 after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring`} data-directory-profile="" {...clickAttrs(row.token, "profile", section)}>
              {row.name}
            </Link>
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {isUsajobs ? <Chip variant="agency">{t("companyProfile.directory.kindFederal", "Federal listing site")}</Chip> : null}
            {!isUsajobs && read?.agency ? <Chip variant="agency">{t("companyProfile.directory.kindAgency", "Staffing agency")}</Chip> : null}
            {grew ? <Chip variant="signal" icon={<TrendingUp />}>{t("companyProfile.directory.badgeGrowing", "Growing")}</Chip> : null}
          </div>
          {row.openAt && !field && row.open !== null ? (
            <p className="mt-1 text-xs text-subtle-foreground" data-directory-row-counted="">
              {t("companyProfile.directory.countedShort", "Counted {{ago}}", { ago: fmtAgo(row.openAt, { lng: lang }) })}
            </p>
          ) : null}
        </div>
      </div>

      {/* THE SAME ANATOMY AS A WELL-KNOWN TILE: the open roles as one big
          figure, then the stat strip. In field mode the figure counts one
          field, so it stays in the link's own words instead. */}
      {!field && row.open !== null ? (
        <p className="mt-4 flex items-baseline gap-1.5" data-directory-open="">
          <span className="text-3xl font-semibold leading-none tracking-tight tabular-nums text-foreground">{fmtCount(row.open, { lng: lang })}</span>{" "}
          <span className="text-sm text-muted-foreground">
            {tPlural(t, "companyProfile.directory.tileOpen", row.open, {}, "open role", "open roles")}
          </span>
        </p>
      ) : null}

      {grew ? (
        <p className="mt-1 text-meta text-muted-foreground" data-directory-growth="">
          {t("companyProfile.directory.growthLine", "Up {{pct}} in our daily count of its roles: {{a}} on {{d1}}, {{b}} on {{d2}}.", {
            pct: fmtPercent(grew.rate, { lng: lang }),
            a: fmtCount(grew.baselineServed, { lng: lang }),
            b: fmtCount(grew.latestServed, { lng: lang }),
            d1: fmtDate(grew.baselineDay, { lng: lang }),
            d2: fmtDate(grew.latestDay, { lng: lang }),
          })}
        </p>
      ) : null}

      {row.collided ? null : facts === undefined && !factsUnavailable ? (
        <div className="mt-3 space-y-2" aria-hidden="true" data-directory-facts-loading="">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-2 w-full" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : read ? (
        <>
          <TileInsights facts={read} trend={trend} entryLink={read ? { href: rolesHref(row.scope, { experience: "entry" }), company: row.name, attrs: clickAttrs(row.token, "roles", section) } : null} />
          <FactsBlock facts={read} lang={lang} />
        </>
      ) : trend ? (
        // No dated role read, but the board has a served count: the trend alone.
        <TileInsights facts={null} trend={trend} />
      ) : null}

      {!row.collided && layoff ? (
        <p className="relative z-10 mt-2 text-meta">
          <LayoffFilingChip row={layoff} country={null} />
        </p>
      ) : null}

      <div className="mt-auto pt-1">
        <RoleLinks row={row} facts={read} section={section} field={field} figure={openFigure} countShown={!field && row.open !== null} />
      </div>
      <div className="relative z-10 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
        {!row.collided ? (
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-sm text-sm text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11"
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => setOpen((v) => !v)}
            data-directory-more=""
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
            {open
              ? t("companyProfile.directory.less", "Show less")
              : t("companyProfile.directory.more", "More about {{company}}", { company: row.name })}
          </button>
        ) : null}
        <span className="ml-auto"><TileActions row={row} /></span>
        </div>
        {open && !row.collided ? (
          <div id={detailsId} className="mt-3 border-t border-border pt-3">
            <Suspense fallback={<Skeleton className="h-16 w-full" />}>
              <CompanyDetails token={row.token} name={row.name} layoff={layoff ?? null} />
            </Suspense>
          </div>
        ) : null}
      </div>
    </li>
  );
}

function FactsBlock({ facts, lang }: { facts: BoardFacts; lang: string }) {
  const { t } = useTranslation();
  const n = facts.read;
  const remote = facts.remote ?? 0;
  const hybrid = facts.hybrid ?? 0;
  const onsite = facts.onsite ?? 0;
  const modesKnown = facts.remote !== null && facts.hybrid !== null && facts.onsite !== null;
  const unstated = Math.max(0, n - remote - hybrid - onsite);
  const pct = (k: number) => `${(100 * k) / n}%`;
  // "Mostly ..." from a handful of roles is no pattern: the field and place
  // line prints only over at least TILE_MIN_READ roles read.
  const enough = n >= TILE_MIN_READ;
  const [first, ...rest] = enough ? facts.countries : [];
  const topField = enough ? facts.topField : null;
  const fmt = (k: number) => fmtCount(k, { lng: lang });

  return (
    <div className="mt-3 space-y-2 text-meta text-foreground" data-directory-facts="">
      {topField || first ? (
        <p className="text-muted-foreground">
          {topField ? (
            <span data-directory-field="">
              {isMost(facts.topFieldN, n, MOSTLY_SHARE)
                ? t("companyProfile.directory.mostlyField", "Mostly {{field}}", { field: t(`jobsPage.categories.${topField}`, topField) })
                : t("companyProfile.directory.mostOftenField", "Most often {{field}}", { field: t(`jobsPage.categories.${topField}`, topField) })}
            </span>
          ) : null}
          {topField && first ? " · " : null}
          {first ? (
            <span data-directory-country="">
              {isMost(first.n, n, MOSTLY_SHARE)
                ? rest.length
                  ? t("companyProfile.directory.mostlyInAlso", "Mostly in {{country}}, also {{others}}", {
                      country: countryName(first.country, lang),
                      others: rest.map((c) => countryName(c.country, lang)).join(", "),
                    })
                  : t("companyProfile.directory.mostlyIn", "Mostly in {{country}}", { country: countryName(first.country, lang) })
                : rest.length
                  ? t("companyProfile.directory.mostOftenInAlso", "Most often in {{country}}, also {{others}}", {
                      country: countryName(first.country, lang),
                      others: rest.map((c) => countryName(c.country, lang)).join(", "),
                    })
                  : t("companyProfile.directory.mostOftenIn", "Most often in {{country}}", { country: countryName(first.country, lang) })}
            </span>
          ) : null}
        </p>
      ) : null}

      {modesKnown ? (
        <div data-directory-modes="">
          <div className="flex h-2 w-full overflow-hidden rounded-sm border border-border bg-muted" aria-hidden="true">
            {remote ? <span className="h-full bg-primary" style={{ width: pct(remote) }} /> : null}
            {hybrid ? <span className="h-full bg-signal" style={{ width: pct(hybrid) }} /> : null}
            {onsite ? <span className="h-full bg-subtle-foreground" style={{ width: pct(onsite) }} /> : null}
          </div>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-muted-foreground">
            <span><Swatch className="bg-primary" />{t("companyProfile.directory.modeRemote", "{{n}} remote", { n: fmt(remote) })}</span>
            <span><Swatch className="bg-signal" />{t("companyProfile.directory.modeHybrid", "{{n}} hybrid", { n: fmt(hybrid) })}</span>
            <span><Swatch className="bg-subtle-foreground" />{t("companyProfile.directory.modeOnsite", "{{n}} on-site", { n: fmt(onsite) })}</span>
            {unstated ? <span><Swatch className="bg-muted border border-border" />{t("companyProfile.directory.modeUnstated", "{{n}} not stated", { n: fmt(unstated) })}</span> : null}
          </p>
        </div>
      ) : null}

      {facts.pay !== null ? (
        <p data-directory-pay="">{t("companyProfile.directory.payStated", "Pay stated on {{k}} of {{n}}", { k: fmt(facts.pay), n: fmt(n) })}</p>
      ) : null}

      <p className="text-xs text-subtle-foreground" data-directory-basis="">
        {tPlural(t, "companyProfile.directory.readBasis", n, { n: fmt(n) }, "Of its {{n}} newest dated open role", "Of its {{n}} newest dated open roles")}
      </p>
    </div>
  );
}

function Swatch({ className }: { className: string }) {
  return <span aria-hidden="true" className={`mr-1 inline-block h-2 w-2 rounded-sm align-middle ${className}`} />;
}
