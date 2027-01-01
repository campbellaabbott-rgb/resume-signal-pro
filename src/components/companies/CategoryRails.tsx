/**
 * CATEGORY RAILS ON /companies (round 10): each rail a heading, an info
 * button that opens the rail's rule, and a horizontal list of compact tiles,
 * each one link into that employer's roles on our board. The rules live in
 * category-rails.ts (RAILS); this file only draws what buildRails returned,
 * and states each rule from the same constants.
 *
 * ACCESSIBLE BY CONSTRUCTION:
 *   - every rail is a <section> named by its heading; the tiles are a <ul>
 *     named by the same heading and described by the rule (an sr-only copy
 *     of the popover's sentence), so a screen reader hears what the list is
 *     and how it was chosen;
 *   - the rule opens from a real <button> (a popover: it opens on a tap, a
 *     click, Enter or Space, unlike a hover tooltip);
 *   - the scroll buttons are real buttons (aria-controls the list), disabled
 *     at either end, and move the list by most of its visible width; the page
 *     never takes over the wheel or the keys (no scroll-jacking), and with
 *     reduced motion the move is instant;
 *   - each tile is ONE link whose accessible name starts with its visible
 *     words and adds the company in an sr-only span (WCAG 2.5.3); tabbing to
 *     a tile scrolls it into view by the browser's own behaviour.
 * On a phone the list scrolls sideways with snap points; the scroll buttons
 * are shown from the sm breakpoint up, where a pointer may have no swipe.
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ArrowRight, ChevronLeft, ChevronRight, Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { count as fmtCount, date as fmtDate, percent as fmtPercent } from "@/lib/format";
import { tPlural } from "@/lib/company/plural";
import {
  BIG_OPEN_MIN, DIRECTORY_READ_MAX, ENTRY_MIN_READ, ENTRY_RAIL_MIN, REMOTE_MIN_READ, STARTUP_CHECKED, STARTUP_FOUNDED_FROM,
  type Rail, type RailDef, type RailMember,
} from "./category-rails";
import { CompanyLogo } from "./CompanyLogo";
import { categoryLabel } from "./KnownEmployers";
import { clickAttrs } from "./RoleLinks";

/** A rail's heading; each a literal key, so the shard test sees every one called. */
export function railTitle(t: TFunction, def: RailDef): string {
  switch (def.id) {
    case "startups": return t("companyProfile.directory.railStartupsTitle", "Tech companies hiring");
    case "big": return t("companyProfile.directory.railBigTitle", "Big employers hiring");
    case "ai": return t("companyProfile.directory.railAiTitle", "AI companies");
    case "bigtech": return t("companyProfile.directory.railBigTechTitle", "Big names in tech");
    case "remote": return t("companyProfile.directory.railRemoteTitle", "Mostly remote roles");
    case "entry": return t("companyProfile.directory.railEntryTitle", "Hiring early-career");
    case "health": return categoryLabel(t, "health");
    case "finance": return categoryLabel(t, "finance");
    case "retail": return categoryLabel(t, "retail");
    case "government": return categoryLabel(t, "government");
  }
}

/** A rail's rule, in one sentence, from the same constants the rule uses. */
export function railRule(t: TFunction, def: RailDef, lang: string): string {
  const n = (x: number) => fmtCount(x, { lng: lang });
  switch (def.id) {
    case "startups":
      return t("companyProfile.directory.railStartupsRule", "Newer tech companies from our well-known list: privately held, venture-backed, founded in {{year}} or later and not part of another company, marked by hand (checked {{date}}). In our list's order; a way to browse, not a ranking.", {
        // The year is a year, not a count: no thousands separator.
        year: String(STARTUP_FOUNDED_FROM), date: fmtDate(STARTUP_CHECKED, { lng: lang }),
      });
    case "big":
      return t("companyProfile.directory.railBigRule", "Employers with at least {{min}} open roles on our board at the last count, largest first. Only employers we could check on this page: ones from our well-known list, or whose newest roles we read and none of them came through a staffing agency. The US federal jobs site (USAJOBS) is left out.", { min: n(BIG_OPEN_MIN) });
    case "remote":
      return t("companyProfile.directory.railRemoteRule", "Employers on this page where more than half of their newest dated open roles are marked remote, over at least {{min}} roles read (up to {{max}}). Largest share first; the link shows their remote roles.", { min: n(REMOTE_MIN_READ), max: n(DIRECTORY_READ_MAX) });
    case "entry":
      return t("companyProfile.directory.railEntryRule", "Employers on this page with at least {{min}} early-career roles among their newest dated open roles, over at least {{read}} roles read (up to {{max}}), most first. Our classification of titles and stated years, so it can undercount.", { min: n(ENTRY_RAIL_MIN), read: n(ENTRY_MIN_READ), max: n(DIRECTORY_READ_MAX) });
    case "bigtech":
      return t("companyProfile.directory.railBigTechRule", "The best-known employers we put in our Tech sector by hand (it includes telecoms and IT services), in our list's order.");
    default:
      return t("companyProfile.directory.railSectorRule", "Employers from our well-known list whose best-known business we put in “{{sector}}” by hand: a way to browse, not a label on every role they hire for. In our list's order.", {
        sector: def.kind === "editorial" && def.sector ? categoryLabel(t, def.sector) : "",
      });
  }
}

export function CategoryRails({ rails, featured }: { rails: Rail[]; featured: boolean }) {
  const { t } = useTranslation();
  const shown = rails.filter((r) => r.def.featured === featured);
  if (shown.length === 0) return null;
  if (featured) {
    return (
      <div className="mb-12 space-y-10" data-category-rails="featured">
        {shown.map((r) => <RailSection key={r.def.id} rail={r} level={2} />)}
      </div>
    );
  }
  return (
    <section aria-labelledby="category-rails" className="mb-14" data-category-rails="more">
      <h2 id="category-rails" className="mb-6 text-2xl font-semibold tracking-tight text-foreground">
        {t("companyProfile.directory.railMoreTitle", "Browse by kind of employer")}
      </h2>
      <div className="space-y-10">
        {shown.map((r) => <RailSection key={r.def.id} rail={r} level={3} />)}
      </div>
    </section>
  );
}

const reducedMotion = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function RailSection({ rail, level }: { rail: Rail; level: 2 | 3 }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const id = useId();
  const headingId = `${id}-h`;
  const ruleId = `${id}-r`;
  const listId = `${id}-l`;
  const title = railTitle(t, rail.def);
  const rule = railRule(t, rail.def, lang);
  const list = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ back: false, forward: false });
  const measure = useCallback(() => {
    const el = list.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEnds({ back: el.scrollLeft > 1, forward: el.scrollLeft < max - 1 });
  }, []);
  useEffect(() => {
    measure();
    // The list's own width can change without the window's (a font loading, a sidebar): watch the list.
    const el = list.current;
    const ro = typeof ResizeObserver === "function" && el ? new ResizeObserver(measure) : null;
    if (ro && el) ro.observe(el);
    window.addEventListener("resize", measure);
    return () => { ro?.disconnect(); window.removeEventListener("resize", measure); };
  }, [measure, rail.members.length, rail.state]);
  const scroll = (dir: 1 | -1) => {
    const el = list.current;
    // At an end the button stays focusable (aria-disabled, never disabled, so focus is not lost) and does nothing.
    if (!el || !(dir > 0 ? ends.forward : ends.back)) return;
    const by = Math.max(el.clientWidth * 0.85, 200) * dir;
    if (typeof el.scrollBy === "function") el.scrollBy({ left: by, behavior: reducedMotion() ? "auto" : "smooth" });
    else el.scrollLeft += by;
  };
  const Heading = level === 2 ? "h2" : "h3";
  const featured = rail.def.featured;
  return (
    <section aria-labelledby={headingId} data-category-rail={rail.def.id} data-rail-state={rail.state}>
      <div className="mb-3 flex items-center gap-2">
        <Heading id={headingId} className={`${featured ? "text-2xl" : "text-lg"} font-semibold tracking-tight text-foreground`}>
          {title}
        </Heading>
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:h-11 coarse:w-11"
              aria-label={t("companyProfile.directory.railHowChosen", "How “{{title}}” is chosen", { title })}
              data-rail-rule-button=""
            >
              <Info className="h-4 w-4" aria-hidden="true" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[min(20rem,calc(100vw-2rem))] text-sm" data-rail-rule="">
            {rule}
          </PopoverContent>
        </Popover>
        {/* Hidden, so browse mode does not read it twice; aria-describedby still reads hidden text. */}
        <span id={ruleId} hidden>{rule}</span>
        <div className="ml-auto hidden gap-1 sm:flex">
          <button
            type="button"
            aria-controls={listId}
            aria-label={t("companyProfile.directory.railScrollBack", "Scroll “{{title}}” back", { title })}
            aria-disabled={!ends.back}
            onClick={() => scroll(-1)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-default aria-disabled:opacity-40"
            data-rail-scroll="back"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-controls={listId}
            aria-label={t("companyProfile.directory.railScrollForward", "Scroll “{{title}}” forward", { title })}
            aria-disabled={!ends.forward}
            onClick={() => scroll(1)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-default aria-disabled:opacity-40"
            data-rail-scroll="forward"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <ul
        id={listId}
        ref={list}
        onScroll={measure}
        // role="list": Safari drops a styled <ul>'s list role otherwise.
        role="list"
        aria-labelledby={headingId}
        aria-describedby={ruleId}
        aria-busy={rail.state === "loading" || undefined}
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:scroll-px-0 sm:px-0"
        data-rail-list=""
      >
        {rail.state === "loading"
          ? Array.from({ length: 4 }, (_, i) => (
              <li key={i} aria-hidden="true" className="w-60 shrink-0 snap-start rounded-xl border border-border bg-card p-4" data-rail-loading="">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-9 w-9 rounded-lg" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
                <Skeleton className="mt-4 h-7 w-1/2" />
                <Skeleton className="mt-3 h-4 w-2/3" />
              </li>
            ))
          : rail.members.map((m) => <RailTile key={m.row.token} member={m} rail={rail.def} lang={lang} featured={featured} />)}
      </ul>
    </section>
  );
}

function RailTile({ member, rail, lang, featured }: { member: RailMember; rail: RailDef; lang: string; featured: boolean }) {
  const { t } = useTranslation();
  const { row, note } = member;
  const see = rail.link === "remote"
    ? t("companyProfile.directory.railSeeRemote", "See remote roles")
    : rail.link === "entry"
      ? t("companyProfile.directory.railSeeEntry", "See early-career roles")
      : t("companyProfile.directory.railSeeRoles", "See open roles");
  const noteText = note?.kind === "remote"
    ? t("companyProfile.directory.railRemoteNote", "{{pct}} of its {{n}} newest roles remote", { pct: fmtPercent(note.k / note.n, { lng: lang }), n: fmtCount(note.n, { lng: lang }) })
    : note?.kind === "entry"
      ? tPlural(t, "companyProfile.directory.railEntryNote", note.k, { n: fmtCount(note.k, { lng: lang }), read: fmtCount(note.n, { lng: lang }) }, "{{n}} early-career role of its {{read}} newest", "{{n}} early-career roles of its {{read}} newest")
      : null;
  return (
    <li
      className={`relative flex w-60 shrink-0 snap-start flex-col rounded-xl border bg-card p-4 transition-colors hover:border-border-strong focus-within:border-primary ${featured ? "border-primary/30" : "border-border"}`}
      data-rail-tile={row.token}
    >
      {/* Two lines tall whatever the name (round 11), so every tile's figure sits at one height. */}
      <div className="flex min-h-11 min-w-0 items-center gap-3">
        <CompanyLogo name={row.name} tokens={row.scope} size="sm" />
        <p className="line-clamp-2 min-w-0 break-words text-base font-semibold leading-snug text-foreground" title={row.name} data-rail-name="">{row.name}</p>
      </div>
      {/* A FACT RAIL'S TILE PRINTS ITS RULE'S FIGURE, not the employer's whole count: its link opens
          only the remote or early-career roles, so a big "1,200 open roles" would not be what it shows. */}
      {rail.link === "roles" && row.open !== null ? (
        <p className="mt-3 flex items-baseline gap-1.5" data-rail-open="">
          <span className="text-2xl font-semibold leading-none tracking-tight tabular-nums text-foreground">{fmtCount(row.open, { lng: lang })}</span>{" "}
          <span className="text-sm text-muted-foreground">
            {tPlural(t, "companyProfile.directory.tileOpen", row.open, {}, "open role", "open roles")}
          </span>
        </p>
      ) : null}
      {noteText ? <p className="mt-3 text-sm font-medium text-foreground" data-rail-note="">{noteText}</p> : null}
      <div className="mt-auto pt-3">
        {/* THE WHOLE TILE IS THIS ONE LINK (stretched over it). */}
        <Link
          to={member.href}
          className="inline-flex items-center gap-1.5 rounded-sm py-1 text-sm font-medium text-primary underline-offset-4 after:absolute after:inset-0 after:rounded-xl after:content-[''] hover:underline focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring coarse:min-h-11"
          data-rail-link=""
          data-company-rail={rail.id}
          {...clickAttrs(row.token, "roles", "rail")}
        >
          {see}
          <span className="sr-only"> {t("companyProfile.directory.railLinkContext", "({{company}})", { company: row.name })}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </li>
  );
}
