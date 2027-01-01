// THE COMPANY PAGE'S HEADER.
//
// PHONE FIRST (design spec 5.4, audit CP5): on a 375px screen the first job
// card sat 1,268-1,634px down, under intel, SEC figures, a claim link, badges,
// the whole Hiring Health card and the watch row. Now the phone header is the
// name (H1), one answer line, at most ONE status element (the "Actively
// hiring" chip, the agency banner, the collision line or the USAJOBS line),
// and one compact actions row: Watch, which wraps instead of widening the
// page (CP11), and a ⋯ menu holding Claim and Copy link. The breadcrumb, the
// subtitle and the facts come in at sm and up; on a phone they live in the
// "About this employer" accordion after the third card.
//
// ONE OPEN-ROLES FIGURE (CP7, CP10, CP3). The answer line prints the model's
// OpenRolesValue in one plural sentence, formatted in the reader's language,
// with its date basis named for what it dates: "1,653 open roles · read 46 min
// ago" (this board's feed read), "21,067+ open roles · counted 1 hr ago" (a
// count computed apart from the read), or "10,000+ open roles · we count up to
// 10,000 · read 5 min ago" at the list's cap. A figure with no date prints no
// line at all. No "verified", no "{{roleWord}}" filled with English.
//
// EVERY FACT IS DATED. The pay share prints the date its pair was read, and
// the work-mode split the read it was counted from; a fact without one is left
// out rather than printed bare.
//
// THE NAME NEVER COMES FROM THE TOKEN (CP15, CP16). The model hands a name
// from data or none; none renders a skeleton bar the height of the H1. A
// generic board label ("Corporate") never enters a sentence or a possessive:
// the H1 says 'Roles on the "Corporate" board (UKG)'.
//
// THE EMPLOYER CHIP APPEARS ONCE, HERE (CP26), and only when the gated
// verdict allows it; cards on a company page carry no employer badge. On a
// page that counts several of the employer's boards, the chip's title names
// the one board its hiring record reads (S14X-161): the record is read for
// this board alone, while the line under the answer counts all of them.
//
// A SYSTEM ADDRESS IS NEVER A HEADING (RC-OI-42). A board with no name from
// data, once the list has answered, used to be headed by its token: on a UKG
// zero page that is "recruiting~ORB1000OENG~99afc845-...". A plain slug
// ("10kbi") is still the heading's label; a token of several "~" parts is a
// hiring system's address, so the heading names the system ("Roles on a UKG
// board") or, with none known, "Roles on this board".
//
// WHOSE COUNTRIES (S14X-195). The intel reader pools every career site an
// employer runs on one hiring system, so "Most roles in" printed the whole
// tenant's countries as this page's. When the reader's counts exceed the
// page's own figure (pooled-scope.ts), the fact says whose roles they are,
// and on a page with no name to say it with, it is left out.
//
// COMPARE, AS ON THE DIRECTORY (round 12). An employer's own page with a name
// from data carries a Compare link beside Watch: it opens /companies with
// this company already in the comparison (compare-model compareHref), where
// the reader picks one or two more. Not on a generic board label, a zero
// page (nothing to compare yet), a collision or the USAJOBS hub. On a phone
// it is an icon with its name for a screen reader; at sm and up, a word.
//
// THREE HIRING STATES (round 14). The chip is the yes. A board we read whose
// count did not clear the bar, and a board we could not read, each take the
// chip's place as a muted line: the fact, the bar or the reason, and never
// "not hiring" (HeaderHiringStateLine; the page holds it until both of its
// readers have answered, so it never turns into the chip a moment later).
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Activity, BookmarkCheck, ChevronRight, GitCompareArrows, Info, MoreHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/hooks/use-toast";
import { CompanyClaim } from "@/components/jobs/CompanyClaim";
import { possessive } from "@/lib/company-display";
import { ago as fmtAgo, count as fmtCount, date as fmtDate } from "@/lib/format";
import { tPlural } from "@/lib/company/plural";
import { SERVED_WINDOW_DAYS, type LanderModel, type OpenRolesValue } from "@/lib/company/lander-model";
import { AgencyBanner } from "./AgencyBanner";
import type { IntelScope } from "./pooled-scope";
import { Chip } from "@/components/ui/chip";
import { compareHref } from "@/components/companies/compare-model";
import { HeaderLogo } from "./HeaderLogo";
import type { PayStated } from "./PaySummary";

/**
 * The header's hiring state when it is not a yes (companies round 14).
 * "negative": both halves read, below the bar, whose figures the page hands
 * from the growth constants (never spelled here); "unknown": a half we could
 * not read, with the growth reader's reason in the reader's language, or null
 * for the takedown record, whose sentence is the header's own.
 */
export type HeaderHiringStateLine =
  | { kind: "negative"; bars: { minNet: number; minRatePct: number; days: number } }
  | { kind: "unknown"; reason: string | null };

/**
 * THE ANSWER LINE'S TWO WEIGHTS (round 14 UI). The figure is what the reader
 * came for; its date is the basis beside it. The date is muted and never
 * broken inside ("counted just / now" on a phone). On a phone it is its own
 * muted line under the figure, without the separator; from sm up it sits
 * inline after "·". The text is the same string, so every reader of the line
 * (and the page's tests) reads the sentence unchanged.
 */
function answerParts(answer: string, zero: boolean): ReactNode {
  const cut = zero ? -1 : answer.lastIndexOf(" · ");
  if (cut <= 0) return answer;
  return (
    <>
      {answer.slice(0, cut)}{" "}
      <span className="block whitespace-nowrap font-normal text-muted-foreground sm:inline" data-company-answer-basis=""><span className="hidden sm:inline">{answer.slice(cut + 1, cut + 3)}</span>{answer.slice(cut + 3)}</span>
    </>
  );
}

/** The state's one sentence; never "not hiring". */
export function hiringStateText(t: TFunction, s: HeaderHiringStateLine, lang: string): string {
  if (s.kind === "negative") {
    return t("companyProfile.hiringState.noGrowth", "No rise past our bar: its board did not serve both {{minNet}}+ more roles and {{minRate}}%+ more than {{days}} days earlier, and we saw no pattern of roles taken down and left down.", {
      minNet: fmtCount(s.bars.minNet, { lng: lang }), minRate: s.bars.minRatePct, days: s.bars.days,
    });
  }
  const reason = s.reason ?? t("companyProfile.hiringState.closesUnread", "we cannot yet read a pattern of its roles coming down and staying down");
  return t("companyProfile.hiringState.unknown", "No hiring reading yet: {{reason}}. A gap in our record, not a reading of their hiring.", { reason });
}

/** A measured work-mode split; "not stated" is counted, never folded into a mode. */
export interface WorkModeSplit { remote: number; hybrid: number; onsite: number; unstated: number }

/** The words for a figure's date: "read 46 min ago" or "counted 1 hr ago". Empty when it has none. */
export function openRolesBasis(t: TFunction, v: Pick<OpenRolesValue, "asOf" | "basis">, lang: string): string {
  const when = v.asOf ? fmtAgo(v.asOf, { lng: lang }) : "";
  if (!when) return "";
  return v.basis === "counted"
    ? t("companyProfile.countedAgo", "counted {{ago}}", { ago: when })
    : t("companyProfile.readAgo", "read {{ago}}", { ago: when });
}

/**
 * True when the token is a hiring system's address rather than a word a
 * reader could know the board by: its parts joined by "~" (a Workday tenant
 * and site, a UKG client code and job-board id, an Oracle host and site). A
 * plain slug such as "10kbi" is the board's own address and stays a label.
 */
export function tokenIsSystemCode(token: string): boolean {
  return String(token ?? "").includes("~");
}

/**
 * The heading of a board with no name from data: its token in quotes when the
 * token is a readable slug, else the hiring system ("Roles on a UKG board"),
 * else "Roles on this board". Never a system address (RC-OI-42).
 */
export function unnamedBoardHeading(t: TFunction, token: string, system: string | null | undefined): string {
  if (tokenIsSystemCode(token)) {
    return system
      ? t("companyProfile.h1SystemBoard", "Roles on a {{system}} board", { system })
      : t("companyProfile.h1ThisBoard", "Roles on this board");
  }
  return system
    ? t("companyProfile.h1GenericSystem", "Roles on the “{{label}}” board ({{system}})", { label: token, system })
    : t("companyProfile.h1Generic", "Roles on the “{{label}}” board", { label: token });
}

/**
 * "1,653 roles dated in the last 30 days · read 46 min ago" / "10,000+ roles
 * dated in the last 30 days · we count up to 10,000 · read 5 min ago". Null
 * when there is no figure, and null when the figure has no date: a count that
 * cannot say when it was true is not printed.
 *
 * THE FIGURE STATES ITS BASIS (Track 1, A3). The list serves roles dated in
 * the last 30 days, and the page used to call them all of the employer's open
 * roles (Stripe 260 against 727 on its own board, 2026-10-11). An undated role
 * is served by the day we first saw it, so where the reply says how many carry
 * no date (undated), they are split off: "240 roles dated in the last 30 days
 * (20 more carry no date)". A floor is never split.
 */
/**
 * THE ONE SPLIT of the page's figure into roles dated in the window and roles
 * with no date. The header's answer line and the results line both read it,
 * so one page cannot call an undated role dated in one line and split it off
 * in the other (2026-10-18 review: exacare-inc, 8 dated and 2 undated, read
 * "8 roles dated" above "Showing 10 of 10 roles dated"). A floor is never
 * split, and a count of undated roles the figure cannot hold is ignored.
 */
export function openRolesSplit(v: Pick<OpenRolesValue, "value" | "floor">, undated?: number | null): { dated: number; undated: number } {
  const u = !v.floor && typeof undated === "number" && Number.isFinite(undated) && undated > 0 && undated <= v.value ? undated : 0;
  return { dated: v.value - u, undated: u };
}

export function openRolesLine(t: TFunction, v: OpenRolesValue | null, lang: string, undated?: number | null): string | null {
  if (!v) return null;
  const dated = openRolesBasis(t, v, lang);
  if (!dated) return null;
  const { dated: datedN, undated: u } = openRolesSplit(v, undated);
  const n = fmtCount(datedN, { floor: v.floor, lng: lang });
  const head = tPlural(t, "companyProfile.openRoles", datedN, { n, days: SERVED_WINDOW_DAYS }, "{{n}} role dated in the last {{days}} days", "{{n}} roles dated in the last {{days}} days")
    + (u > 0 ? ` ${t("companyProfile.undatedMore", "({{u}} more carry no date)", { u: fmtCount(u, { lng: lang }) })}` : "");
  if (v.capped) return `${head} · ${t("companyProfile.openRolesCapped", "we count up to {{cap}}", { cap: fmtCount(v.value, { lng: lang }) })} · ${dated}`;
  return `${head} · ${dated}`;
}

/**
 * "Their board listed 727 roles in all when we read it 2 hr ago." The
 * employer's own total from the last complete read, printed only when the
 * model let it through (fresh, complete, not a vendor's cap); null otherwise.
 */
export function boardTotalLine(t: TFunction, model: Pick<LanderModel, "boardTotal">, lang: string): string | null {
  const b = model.boardTotal;
  if (!b) return null;
  const ago = fmtAgo(b.readAt, { lng: lang });
  if (!ago) return null;
  return tPlural(t, "companyProfile.boardTotal", b.total, { total: fmtCount(b.total, { lng: lang }), ago },
    "Their board listed {{total}} role in all when we read it {{ago}}.",
    "Their board listed {{total}} roles in all when we read it {{ago}}.");
}

/**
 * THE ZERO PAGE'S ANSWER (Track 1, A3; the safe default of 2026-10-25).
 * "No open roles right now" was said of boards that list older roles (BASS
 * ABA, 2026-10-11), and every sentence about what a read of the board found
 * was later false somewhere (the corpus in lander-model's zeroReadingOf). Now:
 *   empty  -> "No roles on BASS ABA's job board when we read it 5 hr ago."
 *             (a fresh complete read at which the board itself stated none)
 *   unread -> "We have not read BASS ABA's whole board recently."
 *             (our own reads show no complete read behind the page)
 *   null   -> "No roles are listed on this page right now.", true of every
 *             zero page and silent about the employer's board.
 * A generic board label ("Corporate") never takes a possessive.
 */
export function zeroAnswer(t: TFunction, model: Pick<LanderModel, "zeroReading" | "boardTotal" | "name">, lang: string): string {
  const { name, generic } = model.name;
  const own = !!name && !generic;
  const companyPossessive = own ? possessive(name!) : "";
  const b = model.boardTotal;
  if (model.zeroReading === "empty" && b) {
    const ago = fmtAgo(b.readAt, { lng: lang });
    if (ago) {
      return own
        ? t("companyProfile.zero.empty", "No roles on {{companyPossessive}} job board when we read it {{ago}}.", { company: name, companyPossessive, ago })
        : t("companyProfile.zero.emptyBoard", "No roles on this board when we read it {{ago}}.", { ago });
    }
  }
  if (model.zeroReading === "unread") {
    return own
      ? t("companyProfile.zero.unread", "We have not read {{companyPossessive}} whole board recently.", { company: name, companyPossessive })
      : t("companyProfile.zero.unreadBoard", "We have not read this whole board recently.");
  }
  return t("companyProfile.zero.answer", "No roles are listed on this page right now.");
}

/**
 * THE ZERO PAGE'S TITLE AND DESCRIPTION (round 3 review, 2026-10-25). Every
 * zero page's head said "{X} jobs: open roles from their own hiring system"
 * and "Browse {X}'s open roles dated in the last 30 days", or "Live jobs
 * straight from this board's own hiring system", while the page listed none.
 * Now the title names no open roles ("{X} jobs", or the generic board's own
 * heading) and the description is the page's own line, which is true of every
 * zero page. `label` is the board's token, which the generic heading names
 * when the board has no name, unless it is a system address (RC-OI-42:
 * unnamedBoardHeading).
 */
export function zeroPageHead(t: TFunction, model: Pick<LanderModel, "name">, label: string, system?: string | null): { title: string; description: string } {
  const { name, generic } = model.name;
  if (!name || generic) {
    return {
      title: name
        ? t("companyProfile.h1Generic", "Roles on the “{{label}}” board", { label: name })
        : unnamedBoardHeading(t, label, system),
      description: t("companyProfile.zero.answer", "No roles are listed on this page right now."),
    };
  }
  return {
    title: t("companyProfile.zero.seoTitle", "{{company}} jobs", { company: name }),
    description: t("companyProfile.zero.seoDescription", "{{company}}: no roles are listed on this page right now.", { company: name }),
  };
}

/** Jobs › Companies › {name}, at sm and up. */
export function CompanyBreadcrumb({ name }: { name: string | null }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t("companyProfile.breadcrumbLabel", "Breadcrumb")} className="hidden sm:block text-meta text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-1">
        <li><Link to="/jobs" className="underline decoration-border-strong underline-offset-2 hover:text-primary hover:decoration-primary">{t("companyProfile.breadcrumbJobs", "Jobs")}</Link></li>
        <li aria-hidden="true"><ChevronRight className="h-3.5 w-3.5" /></li>
        <li><Link to="/companies" className="underline decoration-border-strong underline-offset-2 hover:text-primary hover:decoration-primary">{t("companyProfile.breadcrumbCompanies", "Companies")}</Link></li>
        {name && (
          <>
            <li aria-hidden="true"><ChevronRight className="h-3.5 w-3.5" /></li>
            <li aria-current="page" className="min-w-0 truncate text-foreground">{name}</li>
          </>
        )}
      </ol>
    </nav>
  );
}

/** Watch (wraps, never widens the page) and a ⋯ menu. Shared by every header variant. */
export function HeaderActions({ watchLabel, menuLabel, onWatch, onClaim, onCopyLink, note, compare }: {
  watchLabel: string;
  /** Round 12: the Compare link, on an employer's own page only. */
  compare?: { href: string; label: string } | null;
  /** "More actions for {name}". */
  menuLabel: string;
  onWatch: () => void;
  /** Present only where a claim is offered (never on a collision, USAJOBS or agency page). */
  onClaim?: () => void;
  onCopyLink?: () => void;
  note?: ReactNode;
}) {
  const { t } = useTranslation();
  const copy = onCopyLink ?? (() => {
    const href = typeof window !== "undefined" ? window.location.href : "";
    const done = () => toast({ title: t("companyProfile.actions.copied", "Link copied") });
    try {
      void navigator.clipboard?.writeText(href).then(done, () => { /* clipboard refused: nothing to say */ });
    } catch { /* no clipboard */ }
  });
  return (
    <div className="flex shrink-0 items-center gap-2" data-company-actions="">
      {/* Watch wraps its own label instead of pushing the ⋯ menu to a row of its own (CP11). */}
      <button
        type="button"
        onClick={onWatch}
        className="inline-flex min-h-9 coarse:min-h-11 min-w-0 max-w-full shrink items-center gap-1.5 whitespace-normal rounded-md border border-border-strong bg-secondary px-3 py-1.5 text-left text-sm font-medium text-secondary-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <BookmarkCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">{watchLabel}</span>
      </button>
      {compare ? (
        <Link
          to={compare.href}
          aria-label={compare.label}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md border border-border-strong bg-card px-2.5 text-sm font-medium text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background coarse:h-11 coarse:min-w-11 sm:px-3"
          data-company-compare=""
        >
          <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline" aria-hidden="true">{t("companyProfile.actions.compare", "Compare")}</span>
        </Link>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={menuLabel}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border-strong bg-card text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {onClaim && (
            <DropdownMenuItem onSelect={onClaim}>{t("companyProfile.actions.claim", "Claim this profile")}</DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={copy}>{t("companyProfile.actions.copyLink", "Copy link")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {note ? <span className="hidden sm:inline text-xs text-subtle-foreground">{note}</span> : null}
    </div>
  );
}

/** The H1 while the name has not arrived: a bar the height of the heading, and words for a screen reader. */
function NameSkeleton() {
  const { t } = useTranslation();
  return (
    <>
      <span aria-hidden="true" className="block h-8 w-40 max-w-full rounded-md bg-muted animate-pulse motion-reduce:animate-none sm:h-9" />
      <span className="sr-only">{t("companyProfile.nameLoading", "Loading the employer's name")}</span>
    </>
  );
}

export interface CompanyHeaderProps {
  model: LanderModel;
  token: string;
  /** The hiring system's own name (the page's sourceLabel), or null. */
  system: string | null;
  /** Up to three country codes with the most open roles (from the intel reader). */
  countries?: string[];
  /**
   * Whose roles the intel reader counted (pooled-scope.ts intelScope):
   * "pooled" when its counts exceed this page's figure, so the countries are
   * the employer's whole hiring system's. Absent or null: today's label.
   */
  countriesScope?: IntelScope;
  workMode?: WorkModeSplit | null;
  /** Pay stated on k of the n newest dated open roles the facts reader read (round 15), summed over `boards` when more than one. */
  payStated?: PayStated | null;
  /** The pay reading is still being read: its place is held, unseen (round 16 review M1). */
  payPending?: boolean;
  /** The boards whose logo the header may show, the page's own first; [token] when absent. */
  logoTokens?: readonly string[];
  /** When the work-mode split was counted; this board's own read when absent. */
  workModeAsOf?: string | null;
  /** The chip's basis, the page's hiringBadgeTip. */
  employerChipTip?: string;
  /** The hiring state when it is not a yes; drawn where the chip would be. */
  hiringState?: HeaderHiringStateLine | null;
  /** This board's own last read. */
  boardReadAt: string | null;
  /**
   * The employer's headcount, only with the day it was true (datedHeadcount,
   * owner decision D11): no row carries that date today, so none prints.
   */
  headcount?: { n: number; asOf: string; basis: "yc_self_reported" | "public_records" | string | null } | null;
  onWatch: () => void;
  onCopyLink?: () => void;
}

export function CompanyHeader({ model, token, system, countries = [], countriesScope = null, workMode, payStated, payPending = false, logoTokens, workModeAsOf, employerChipTip, hiringState = null, boardReadAt, headcount, onWatch, onCopyLink }: CompanyHeaderProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const [claimOpen, setClaimOpen] = useState(false);
  const { name, generic } = model.name;
  const zero = model.variant === "zero";

  // A name that has not arrived once the list answered never will (a zero
  // page has no rows to name it from): the heading names the board by its
  // address instead of pulsing a loading bar, and announcing "Loading the
  // employer's name", forever (2026-10-18 review, /jobs/company/10kbi).
  // A token that is a system address is never the heading (RC-OI-42).
  const h1 = !name
    ? (model.nameSettled ? unnamedBoardHeading(t, token, system) : <NameSkeleton />)
    : generic
      ? (system
          ? t("companyProfile.h1GenericSystem", "Roles on the “{{label}}” board ({{system}})", { label: name, system })
          : t("companyProfile.h1Generic", "Roles on the “{{label}}” board", { label: name }))
      : name;

  // The zero page says only what its inputs agree on (zeroAnswer). Its own
  // line carries no read time: "board read 5 min ago" beside "no roles listed"
  // reads as what that read found, and on a board whose roles a sibling site
  // serves the read found them (2026-10-25).
  const answer = zero ? zeroAnswer(t, model, lang) : openRolesLine(t, model.openRoles, lang, model.undatedOpen);
  const totalLine = zero ? null : boardTotalLine(t, model, lang);

  // Not on the zero variant: "Live jobs straight from X's own hiring system"
  // under "No open roles right now" promises jobs the page does not have.
  const subtitle = !name || zero ? null : generic
    ? t("companyProfile.subtitleGeneric", "Live jobs straight from this board's own hiring system.")
    : t("companyProfile.subtitle", "Live jobs straight from {{companyPossessive}} own hiring system.", { company: name, companyPossessive: possessive(name) });

  // The record behind the chip is this board's; on a page counting several
  // of the employer's boards the title names which one (S14X-161).
  const chipBoard = model.recordBoard && model.pooledBoards
    ? t("companyProfile.employerChipOneBoard", "Hiring record for one of this employer's {{n}} boards: {{board}}", { n: fmtCount(model.pooledBoards, { lng: lang }), board: model.recordBoard })
    : null;
  const chipTitle = chipBoard ? (employerChipTip ? `${chipBoard}\n${employerChipTip}` : chipBoard) : employerChipTip;
  // THE OTHER TWO STATES (round 14) take the chip's place, under the same
  // terms the chip has (an employer's own standard page with open roles), so
  // the phone header still draws at most one status element. A muted line,
  // not a chip: it is a reading, never a badge, and never "not hiring".
  const stateShown = !!hiringState && !model.sections.employerChip && model.variant === "standard" && model.sections.perks
    && !!model.openRoles && model.openRoles.value > 0;
  const status = model.variant === "agency"
    ? <AgencyBanner />
    : model.sections.employerChip
      ? (
        <Chip variant="signal" icon={<Activity />} title={chipTitle} data-employer-chip="" data-employer-chip-board={model.recordBoard && model.pooledBoards ? model.recordBoard : undefined}>
          {t("jobsPage.hiringBadge2", "Actively hiring")}
        </Chip>
      )
      : stateShown
        ? (
          <p data-hiring-state={hiringState!.kind} className="flex max-w-prose items-start gap-1.5 text-meta text-muted-foreground">
            <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{hiringStateText(t, hiringState!, lang)}</span>
          </p>
        )
        : null;

  const listFormat = (items: string[]) => {
    try {
      const LF = (Intl as unknown as { ListFormat: new (l: string, o: Record<string, string>) => { format: (x: string[]) => string } }).ListFormat;
      return new LF(lang, { style: "short", type: "conjunction" }).format(items);
    } catch { return items.join(", "); }
  };
  const countryNames = countries.slice(0, 3).map((c) => {
    try { return new Intl.DisplayNames([lang], { type: "region" }).of(c) ?? c; } catch { return c; }
  });
  // Each fact appears only when the page already holds its data.
  const facts: Array<[key: string, label: string, value: string, held?: boolean]> = [];
  if (system) facts.push(["system", t("companyProfile.facts.systemLabel", "Hiring system"), system]);
  // Pooled counts are the employer's whole hiring system's (S14X-195): the
  // label says so with the employer's name, and with no name to say it with
  // the fact is left out rather than printed as this page's.
  const ownName = !!name && !generic;
  if (countryNames.length > 0 && countriesScope !== "pooled") facts.push(["countries", t("companyProfile.facts.countriesLabel", "Most roles in"), listFormat(countryNames)]);
  else if (countryNames.length > 0 && ownName) {
    facts.push(["countries", t("companyProfile.facts.countriesLabelPooled", "Most roles across the {{company}} hiring system in", { company: name }), listFormat(countryNames)]);
  }
  const workModeRead = openRolesBasis(t, { asOf: workModeAsOf ?? boardReadAt, basis: workModeAsOf ? "counted" : "read" }, lang);
  if (workMode && workModeRead && workMode.remote + workMode.hybrid + workMode.onsite + workMode.unstated > 0) {
    facts.push(["workMode", t("companyProfile.facts.workModeLabel", "Work mode"), `${t("companyProfile.facts.workMode", "{{remote}} remote · {{hybrid}} hybrid · {{onsite}} on-site · {{unstated}} not stated", {
      remote: fmtCount(workMode.remote, { lng: lang }), hybrid: fmtCount(workMode.hybrid, { lng: lang }),
      onsite: fmtCount(workMode.onsite, { lng: lang }), unstated: fmtCount(workMode.unstated, { lng: lang }),
    })} · ${workModeRead}`]);
  }
  const payRead = payStated?.asOf ? fmtDate(payStated.asOf, { lng: lang }) : "";
  if (headcount && model.sections.perks && headcount.n > 0 && /^\d{4}-\d{2}-\d{2}$/.test(headcount.asOf)) {
    const band = headcount.n >= 1000 ? t("jobsPage.intel.bandEnterprise", "enterprise")
      : headcount.n >= 100 ? t("jobsPage.intel.bandMid", "mid-market")
      : t("companyProfile.facts.bandSmall", "small company");
    facts.push(["headcount", t("companyProfile.facts.headcountLabel", "Headcount"), `${t("jobsPage.intel.employees", "≈{{n}} employees ({{basis}}) · {{band}}", {
      n: fmtCount(headcount.n, { lng: lang }),
      basis: headcount.basis === "yc_self_reported" ? t("jobsPage.intel.basisYc", "YC profile") : t("jobsPage.intel.basisPr", "public records"),
      band,
    })} · ${t("jobsPage.intel.asOf", "as of {{date}}", { date: fmtDate(headcount.asOf, { lng: lang }) })}`]);
  }
  if (payStated && payStated.n > 0 && payRead) {
    // n is the newest dated open roles the reader read (at most 400), not the
    // page's open roles: the value says so, and a group says across how many
    // boards (round 16).
    const kn = { k: fmtCount(payStated.k, { lng: lang }), n: fmtCount(payStated.n, { lng: lang }) };
    const value = payStated.boards && payStated.boards > 1
      ? t("companyProfile.facts.payValueNewestBoards", "{{k}} of the {{n}} newest roles across its {{boards}} boards", { ...kn, boards: fmtCount(payStated.boards, { lng: lang }) })
      : t("companyProfile.facts.payValueNewest", "{{k}} of its {{n}} newest roles", kn);
    facts.push(["pay", t("companyProfile.facts.payLabel", "Pay stated on"), `${value} · ${t("companyProfile.pay.read", "read {{date}}", { date: payRead })}`]);
  } else if (payPending) {
    // Its place, unseen and unsaid, at about its width: the fact arrives after
    // the page draws, and the row must not wrap and move what is under it.
    const gap = "\u2007\u2007\u2007";
    facts.push(["pay", t("companyProfile.facts.payLabel", "Pay stated on"), `${t("companyProfile.facts.payValueNewest", "{{k}} of its {{n}} newest roles", { k: gap, n: gap })} · ${t("companyProfile.pay.read", "read {{date}}", { date: `${gap}${gap}${gap}` })}`, true]);
  }

  const displayName = name ?? (tokenIsSystemCode(token) ? null : token);
  const watchLabel = !name
    ? t("companyProfile.actions.watchThis", "Watch this board")
    : generic
      ? t("companyProfile.actions.watchGeneric", "Watch the “{{label}}” board", { label: name })
      : t("jobsPage.watchCta", "Watch {{company}}", { company: name });

  return (
    <header data-company-header={model.variant} className="mb-4 space-y-3">
      <CompanyBreadcrumb name={name} />
      <div className="flex items-start gap-3">
        {/* The employer's own logo, as the directory shows it (round 16), at every width. */}
        {name && !generic && <HeaderLogo name={name} tokens={logoTokens && logoTokens.length > 0 ? logoTokens : [token]} />}
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground break-words sm:text-3xl">{h1}</h1>
          {/* THE ANSWER LINE'S PLACE IS HELD WHILE THE LIST LOADS (R9): it
              arrived as a new 24px line under the H1 and moved the whole page
              (Domino's lab CLS 0.354 at 1280). The bar is the line's own
              height at each width. */}
          {answer
            ? <p className="text-sm font-medium text-foreground sm:text-base" data-company-answer="">{answerParts(answer, zero)}</p>
            : !model.openRoles && (model.answerable || !name || !model.nameSettled) ? <span aria-hidden="true" data-company-answer-reserve="" className="block h-5 sm:h-6 w-56 max-w-full rounded-md bg-muted animate-pulse motion-reduce:animate-none" /> : null}
          {answer && totalLine && <p className="text-meta text-muted-foreground" data-company-board-total="">{totalLine}</p>}
          {answer && !zero && model.pooledBoards && (
            <p className="text-meta text-muted-foreground" data-company-pooled-boards="">
              {t("companyProfile.pooledBoards", "Counted across {{n}} of this employer's hiring-system boards", { n: fmtCount(model.pooledBoards, { lng: lang }) })}
            </p>
          )}
          {subtitle && <p className="hidden sm:block text-sm text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      {status}
      {/* At sm and up the facts and the actions share one row, so the first
          card stays inside the desktop fold budget. The facts wrap inside
          their own column (round 16: the pay fact pushed the actions onto a
          second row), the actions never shrink. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between sm:gap-x-6 sm:gap-y-2">
        {facts.length > 0 && (
          <dl className="hidden sm:flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-1 text-meta text-muted-foreground" aria-label={t("companyProfile.factsLabel", "About this board")}>
            {facts.map(([k, label, value, held]) => (
              <div key={k} data-fact={k} aria-hidden={held ? "true" : undefined} className={`flex flex-wrap gap-x-1${held ? " invisible" : ""}`}>
                <dt className="font-medium text-foreground">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        <HeaderActions
          watchLabel={watchLabel}
          menuLabel={displayName
            ? t("companyProfile.actions.more", "More actions for {{name}}", { name: displayName })
            : t("companyProfile.actions.moreThis", "More actions for this board")}
          onWatch={onWatch}
          onClaim={model.sections.claim && name ? () => setClaimOpen(true) : undefined}
          onCopyLink={onCopyLink}
          compare={name && !generic && !zero
            ? { href: compareHref(token, name), label: t("companyProfile.actions.compareWith", "Compare {{company}} with other companies", { company: name }) }
            : null}
        />
      </div>
      {model.sections.claim && name && (
        <CompanyClaim companyToken={token} companyName={name} variant="menu" open={claimOpen} onOpenChange={setClaimOpen} />
      )}
    </header>
  );
}
