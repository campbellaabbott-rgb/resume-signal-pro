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
import { Monogram } from "@/components/ui/monogram";
import { Skeleton } from "@/components/ui/skeleton";
import { ago as fmtAgo, count as fmtCount, percent as fmtPercent } from "@/lib/format";
import { useCompanyProfileLink } from "@/lib/seo/lander-manifest";
import { DIRECTORY_READ_MAX, MOSTLY_SHARE, isMost, shareOf, type BoardFacts, type KnownTile } from "./directory-model";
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
    <section aria-labelledby="known-employers" className="mb-10" data-directory-known="">
      <h2 id="known-employers" className="text-xl font-semibold text-foreground">
        {t("companyProfile.directory.knownTitle", "Well-known employers hiring now")}
      </h2>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">
        {t("companyProfile.directory.knownIntro", "Employers you may know. We read each one's open roles from its own careers site; pick one to search them on our board.")}
      </p>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {tiles.map((tile, i) =>
          tile.loading || !tile.row ? (
            <li key={`l${i}`} className="rounded-lg border border-border bg-card p-3" aria-hidden="true" data-known-loading="">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="mt-2 h-3 w-full" />
              <Skeleton className="mt-3 h-8 w-3/4" />
            </li>
          ) : (
            <KnownTileCard key={tile.row.token} tile={tile} facts={factsOf(tile)} lang={lang} />
          ),
        )}
      </ul>
      <p className="mt-3 text-xs text-subtle-foreground" data-directory-known-basis="">
        {t("companyProfile.directory.knownBasis", "Open-role counts are the board's last count. Field, remote share and pay are read from each employer's newest dated open roles, up to {{max}} each.", { max: fmtCount(DIRECTORY_READ_MAX, { lng: lang }) })}
        {countedAt ? ` ${t("companyProfile.directory.countedShort", "Counted {{ago}}", { ago: fmtAgo(countedAt, { lng: lang }) })}.` : null}
      </p>
      {more ? (
        <button type="button" onClick={onMore} className="mt-3 text-sm text-primary underline underline-offset-2" data-directory-known-more="">
          {t("companyProfile.directory.knownMore", "Show more well-known employers")}
        </button>
      ) : null}
    </section>
  );
}

function KnownTileCard({ tile, facts, lang }: { tile: KnownTile; facts: BoardFacts | null; lang: string }) {
  const { t } = useTranslation();
  const profile = useCompanyProfileLink();
  const row = tile.row!;
  const page = profile(row.token);
  const read = facts && facts.read > 0 && !row.collided ? facts : null;
  const remote = shareOf(read?.remote, read?.read);
  const hook = [
    read?.topField
      ? isMost(read.topFieldN, read.read, MOSTLY_SHARE)
        ? t("companyProfile.directory.mostlyField", "Mostly {{field}}", { field: t(`jobsPage.categories.${read.topField}`, read.topField) })
        : t("companyProfile.directory.mostOftenField", "Most often {{field}}", { field: t(`jobsPage.categories.${read.topField}`, read.topField) })
      : null,
    remote !== null && remote > 0 ? t("companyProfile.directory.hookRemote", "{{pct}} remote", { pct: fmtPercent(remote, { lng: lang }) }) : null,
    read && isMost(read.pay, read.read) ? t("companyProfile.directory.hookPayMost", "pay stated on most roles") : null,
  ].filter((x): x is string => !!x);
  return (
    <li className="flex flex-col rounded-lg border border-border bg-card p-3" data-known-tile={row.token} data-known-tier={tile.tier}>
      <div className="flex items-center gap-2">
        <Monogram name={row.name} size="sm" />
        <h3 className="min-w-0 truncate text-sm font-semibold text-foreground">
          <Link to={page.href} rel={page.rel} className="hover:underline underline-offset-2" {...clickAttrs(row.token, "profile", "known")}>
            {row.name}
          </Link>
        </h3>
      </div>
      {hook.length ? <p className="mt-1.5 text-xs text-muted-foreground" data-known-hook="">{hook.join(" · ")}</p> : null}
      <div className="mt-auto">
        <RoleLinks row={row} facts={read} section="known" figure={row.open} compact />
        {row.openAt && row.open !== null ? (
          <p className="mt-1 text-xs text-subtle-foreground">{t("companyProfile.directory.countedShort", "Counted {{ago}}", { ago: fmtAgo(row.openAt, { lng: lang }) })}</p>
        ) : null}
      </div>
    </li>
  );
}
