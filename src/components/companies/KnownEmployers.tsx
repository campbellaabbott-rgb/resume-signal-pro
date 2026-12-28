/**
 * WELL-KNOWN EMPLOYERS HIRING NOW: the editorial list (well-known.ts) as
 * compact tiles, each an invitation to search that employer's roles on our
 * board. Two columns from the smallest screen, so the first screen holds the
 * search and at least four names. The heading says plainly what the list is;
 * nothing implies an employer chose or endorsed its place.
 *
 * A tile prints: the name (into the company page), one hook line read from
 * the employer's newest dated open roles (mostly which field, the remote
 * share, whether most state pay), the "See N open roles" link and up to two
 * field chips. Every figure prints only when its reader answered.
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ago as fmtAgo, count as fmtCount } from "@/lib/format";
import { useCompanyProfileLink } from "@/lib/seo/lander-manifest";
import { DIRECTORY_READ_MAX, MOSTLY_SHARE, isMost, type BoardFacts, type KnownTile } from "./directory-model";
import { CompanyLogo } from "./CompanyLogo";
import { TileInsights } from "./TileInsights";
import { RoleLinks, clickAttrs } from "./RoleLinks";

export function KnownEmployers({
  tiles, factsOf, countedAt, more, onMore,
}: {
  tiles: KnownTile[];
  factsOf: (tile: KnownTile) => BoardFacts | null;
  /** The list count's date, for the basis line; a tile counted elsewhere prints its own. */
  countedAt: string | null;
  more: boolean;
  onMore: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  if (tiles.length === 0) return null;
  return (
    <section aria-labelledby="known-employers" className="mb-14" data-directory-known="">
      <div className="mb-5 max-w-3xl">
        <h2 id="known-employers" className="text-2xl font-semibold tracking-tight text-foreground">
          {t("companyProfile.directory.knownTitle", "Well-known employers hiring now")}
        </h2>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {t("companyProfile.directory.knownIntro", "Employers you may know. We read each one's open roles from its own careers site; pick one to search them on our board.")}
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {tiles.map((tile, i) =>
          tile.loading || !tile.row ? (
            <li key={`l${i}`} className="flex flex-col rounded-xl border border-border bg-card p-4 shadow-xs" aria-hidden="true" data-known-loading="">
              <div className="flex items-center gap-3">
                <Skeleton className="h-11 w-11 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
              <Skeleton className="mt-5 h-9 w-full rounded-md" />
            </li>
          ) : (
            <KnownTileCard key={tile.row.token} tile={tile} facts={factsOf(tile)} lang={lang} eager={i < EAGER_LOGOS} />
          ),
        )}
      </ul>
      <p className="mt-4 text-xs text-subtle-foreground" data-directory-known-basis="">
        {t("companyProfile.directory.knownBasis", "Open-role counts are the board's last count. Field, remote share and pay are read from each employer's newest dated open roles, up to {{max}} each.", { max: fmtCount(DIRECTORY_READ_MAX, { lng: lang }) })}
        {countedAt ? ` ${t("companyProfile.directory.countedShort", "Counted {{ago}}", { ago: fmtAgo(countedAt, { lng: lang }) })}.` : null}
      </p>
      {more ? (
        <div className="mt-5 flex justify-center">
          <Button type="button" variant="outline" onClick={onMore} data-directory-known-more="">
            {t("companyProfile.directory.knownMore", "Show more well-known employers")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

/** The first tiles sit above the fold on a phone and a desktop alike: their logos load at once. */
const EAGER_LOGOS = 4;

function KnownTileCard({ tile, facts, lang, eager }: { tile: KnownTile; facts: BoardFacts | null; lang: string; eager: boolean }) {
  const { t } = useTranslation();
  const profile = useCompanyProfileLink();
  const row = tile.row!;
  const page = profile(row.token);
  const read = facts && facts.read > 0 && !row.collided ? facts : null;
  const hook = [
    read?.topField
      ? isMost(read.topFieldN, read.read, MOSTLY_SHARE)
        ? t("companyProfile.directory.mostlyField", "Mostly {{field}}", { field: t(`jobsPage.categories.${read.topField}`, read.topField) })
        : t("companyProfile.directory.mostOftenField", "Most often {{field}}", { field: t(`jobsPage.categories.${read.topField}`, read.topField) })
      : null,
  ].filter((x): x is string => !!x);
  return (
    <li
      className="relative flex flex-col rounded-xl border border-border bg-card p-4 shadow-xs transition-colors hover:border-border-strong focus-within:border-primary"
      data-known-tile={row.token}
      data-known-tier={tile.tier}
    >
      <div className="flex items-center gap-3">
        <CompanyLogo name={row.name} tokens={row.scope} eager={eager} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold leading-snug text-foreground">
            {/* THE WHOLE TILE OPENS THE COMPANY PAGE (the name's link, stretched over the
                tile); the roles button, the field chips and each figure's basis sit
                above it as their own targets. */}
            <Link to={page.href} rel={page.rel} className={`hover:underline underline-offset-2 after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring`} data-known-profile="" {...clickAttrs(row.token, "profile", "known")}>
              {row.name}
            </Link>
          </h3>
          {row.openAt && row.open !== null ? (
            <p className="truncate text-xs text-subtle-foreground" data-known-counted="">
              {t("companyProfile.directory.countedShort", "Counted {{ago}}", { ago: fmtAgo(row.openAt, { lng: lang }) })}
            </p>
          ) : null}
        </div>
      </div>
      {hook.length ? <p className="mt-3 text-meta font-medium text-foreground" data-known-hook="">{hook.join(" · ")}</p> : null}
      <TileInsights facts={read} />
      <div className="mt-auto pt-3">
        <RoleLinks row={row} facts={read} section="known" figure={row.open} compact />
      </div>
    </li>
  );
}
