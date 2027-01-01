/**
 * WELL-KNOWN EMPLOYERS HIRING NOW: the editorial list (well-known.ts) as
 * compact tiles, each an invitation to search that employer's roles on our
 * board. The heading says plainly what the list is; nothing implies an
 * employer chose or endorsed its place.
 *
 * Above the tiles, a sector rail (All, AI, Tech, Finance, ...) narrows the
 * list to one sector; the sectors are assigned by hand in well-known.ts.
 *
 * A TILE READS TOP TO BOTTOM: the employer's logo (or initials) and name
 * (into the company page) and one line saying what it mostly hires for (read
 * from its newest dated open roles; its sector until that answers); then its open roles as one big figure, the stat strip
 * (remote, pay stated, new this week) and the insight lines; last, a quiet
 * footer of up to two field chips and one line holding the "See open roles"
 * link into /jobs scoped to the employer and, beside it, when the figure was
 * counted (a line every tile has in the same place, so the figures in a row
 * line up). The page's one primary action is the search above, so no
 * tile shouts. Every figure prints only when its reader answered.
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ago as fmtAgo, count as fmtCount } from "@/lib/format";
import { tPlural } from "@/lib/company/plural";
import { useCompanyProfileLink } from "@/lib/seo/lander-manifest";
import { DIRECTORY_READ_MAX, MOSTLY_SHARE, TILE_MIN_READ, isMost, rolesHref, type BoardFacts, type KnownTile } from "./directory-model";
import { CompanyLogo } from "./CompanyLogo";
import { TileInsights } from "./TileInsights";
import { RoleLinks, clickAttrs } from "./RoleLinks";
import { TileActions } from "./TileActions";
import { KNOWN_CATEGORIES, WELL_KNOWN, type KnownCategory } from "./well-known";

/** A sector's name; each a literal key, so the shard test sees every one called. */
export function categoryLabel(t: TFunction, c: KnownCategory): string {
  switch (c) {
    case "ai": return t("companyProfile.directory.catAi", "AI");
    case "tech": return t("companyProfile.directory.catTech", "Tech");
    case "finance": return t("companyProfile.directory.catFinance", "Finance");
    case "health": return t("companyProfile.directory.catHealth", "Health");
    case "retail": return t("companyProfile.directory.catRetail", "Retail and consumer goods");
    case "consumer": return t("companyProfile.directory.catConsumer", "Travel and media");
    case "industry": return t("companyProfile.directory.catIndustry", "Industry and logistics");
    case "government": return t("companyProfile.directory.catGovernment", "Defense and government");
  }
}
const CATEGORY_OF: ReadonlyMap<string, KnownCategory> = new Map(WELL_KNOWN.map((e) => [e.name, e.category]));

/** The first tiles sit above the fold on a phone and a desktop alike: their logos load at once. */
const EAGER_LOGOS = 4;

export function KnownEmployers({
  tiles, factsOf, countedAt, more, onMore, category, onCategory,
}: {
  tiles: KnownTile[];
  factsOf: (tile: KnownTile) => BoardFacts | null;
  /** The list count's date, for the basis line; a tile counted elsewhere prints its own. */
  countedAt: string | null;
  more: boolean;
  onMore: () => void;
  category: KnownCategory | "";
  onCategory: (c: KnownCategory | "") => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  if (tiles.length === 0 && !category) return null;
  const factsShown = tiles.some((tile) => { const f = factsOf(tile); return !!f && f.read > 0; });
  const rail: Array<[KnownCategory | "", string]> = [
    ["", t("companyProfile.directory.catAll", "All")],
    ...KNOWN_CATEGORIES.map((c): [KnownCategory, string] => [c, categoryLabel(t, c)]),
  ];
  return (
    <section aria-labelledby="known-employers" className="mb-14" data-directory-known="">
      <div className="mb-4 max-w-3xl">
        <h2 id="known-employers" className="text-2xl font-semibold tracking-tight text-foreground">
          {t("companyProfile.directory.knownTitle", "Well-known employers hiring now")}
        </h2>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {t("companyProfile.directory.knownIntro", "Employers you may know. We read each one's open roles from its own careers site; pick one to search them on our board.")}
        </p>
      </div>
      {/* THE SECTOR RAIL: toggle buttons (aria-pressed), one pressed at a time.
          It scrolls sideways on a phone rather than wrapping into a wall. */}
      <div
        role="group"
        aria-label={t("companyProfile.directory.categoryLabel", "Show well-known employers in")}
        className="-mx-4 mb-5 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
        data-known-rail=""
      >
        {rail.map(([c, label]) => {
          const on = category === c;
          return (
            <button
              key={c || "all"}
              type="button"
              aria-pressed={on}
              onClick={() => onCategory(c)}
              className={`shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11 ${
                on ? "border-primary bg-primary-tint text-foreground" : "border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground"
              }`}
              data-known-category={c || "all"}
            >
              {label}
            </button>
          );
        })}
      </div>
      <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {tiles.map((tile, i) =>
          tile.loading || !tile.row ? (
            <li key={`l${i}`} className="flex flex-col rounded-xl border border-border bg-card p-4" aria-hidden="true" data-known-loading="">
              <div className="flex items-center gap-3">
                <Skeleton className="h-11 w-11 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
              <Skeleton className="mt-5 h-8 w-1/2" />
              <Skeleton className="mt-3 h-12 w-full rounded-lg" />
            </li>
          ) : (
            <KnownTileCard key={tile.row.token} tile={tile} facts={factsOf(tile)} lang={lang} eager={i < EAGER_LOGOS} countedAt={countedAt} />
          ),
        )}
      </ul>
      <p className="mt-4 text-xs text-subtle-foreground" data-directory-known-basis="">
        {t("companyProfile.directory.knownBasisCount", "Open-role counts are the board's last count.")}
        {/* The facts sentence only while some tile prints a fact: with the facts
            reader missing, no tile shows a field, remote share or pay. */}
        {factsShown ? ` ${t("companyProfile.directory.knownBasisRead", "Field, remote share and pay are read from each employer's newest dated open roles, up to {{max}} each.", { max: fmtCount(DIRECTORY_READ_MAX, { lng: lang }) })}` : null}
        {countedAt ? ` ${t("companyProfile.directory.countedShort", "Counted {{ago}}", { ago: fmtAgo(countedAt, { lng: lang }) })}.` : null}
      </p>
      {more ? (
        <div className="mt-5 flex justify-center">
          <Button type="button" variant="secondary" onClick={onMore} data-directory-known-more="">
            {t("companyProfile.directory.knownMore", "Show more well-known employers")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function KnownTileCard({ tile, facts, lang, eager, countedAt }: { tile: KnownTile; facts: BoardFacts | null; lang: string; eager: boolean; countedAt: string | null }) {
  const { t } = useTranslation();
  const profile = useCompanyProfileLink();
  const row = tile.row!;
  const page = profile(row.token);
  const read = facts && facts.read > 0 && !row.collided ? facts : null;
  const field = read?.topField ? t(`jobsPage.categories.${read.topField}`, read.topField) : null;
  const sector = CATEGORY_OF.get(tile.name);
  // EVERY TILE SAYS WHEN IT WAS COUNTED: its own reader's time, else the
  // list's count time (a tile the list counted carries no time of its own).
  const counted = row.openAt ?? countedAt;
  // ONE LINE ON WHAT IT HIRES FOR: the field its newest roles mostly name,
  // read over at least TILE_MIN_READ roles; until then (or where it cannot),
  // its sector.
  const hook = read?.topField && field && read.read >= TILE_MIN_READ
    ? isMost(read.topFieldN, read.read, MOSTLY_SHARE)
      ? t("companyProfile.directory.mostlyField", "Mostly {{field}}", { field })
      : t("companyProfile.directory.mostOftenField", "Most often {{field}}", { field })
    : sector
      ? categoryLabel(t, sector)
      : null;
  return (
    <li
      className="relative flex flex-col rounded-xl border border-border bg-card p-4 transition-colors hover:border-border-strong focus-within:border-primary"
      data-known-tile={row.token}
      data-known-tier={tile.tier}
    >
      <div className="flex items-start gap-3">
        <CompanyLogo name={row.name} tokens={row.scope} eager={eager} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold leading-snug text-foreground">
            {/* THE WHOLE TILE OPENS THE COMPANY PAGE (the name's link, stretched over the
                tile); the roles link, the field chips and each figure's basis sit
                above it as their own targets. */}
            <Link to={page.href} rel={page.rel} className={`hover:underline underline-offset-2 after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring`} data-known-profile="" {...clickAttrs(row.token, "profile", "known")}>
              {row.name}
            </Link>
          </h3>
          {hook ? <p className="truncate text-meta text-muted-foreground" data-known-hook="">{hook}</p> : null}
        </div>
      </div>
      {row.open !== null ? (
        <div className="mt-4">
          <p className="flex items-baseline gap-1.5" data-known-open="">
            <span className="text-3xl font-semibold leading-none tracking-tight tabular-nums text-foreground">{fmtCount(row.open, { lng: lang })}</span>{" "}
            <span className="text-sm text-muted-foreground">
              {tPlural(t, "companyProfile.directory.tileOpen", row.open, {}, "open role", "open roles")}
            </span>
          </p>
          {/* THE FIGURE AND ITS DATE TOGETHER (round 11): the time it was counted sits right under it. */}
          {counted ? (
            <p className="mt-1 whitespace-nowrap text-xs text-subtle-foreground" data-known-counted="">
              {t("companyProfile.directory.countedShort", "Counted {{ago}}", { ago: fmtAgo(counted, { lng: lang }) })}
            </p>
          ) : null}
        </div>
      ) : null}
      <TileInsights facts={read} trend={row.collided ? null : facts?.trend ?? null} entryLink={read ? { href: rolesHref(row.scope, { experience: "entry" }), company: row.name, attrs: clickAttrs(row.token, "roles", "known") } : null} />
      <div className="mt-auto pt-3">
        <RoleLinks
          row={row}
          facts={read}
          section="known"
          figure={row.open}
          compact
          countShown={row.open !== null}
          aside={<TileActions row={row} />}
        />
      </div>
    </li>
  );
}
