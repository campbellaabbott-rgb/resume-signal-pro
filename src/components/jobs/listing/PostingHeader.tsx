/**
 * The pane's sticky header: the title, the employer (linking to its company
 * page), the place, the ⋯ menu and ONE close control with a name. On a
 * company page a "Back to {name}" control sits above it (the pane replaced
 * the employer rail, and this is the way back to it).
 *
 * The title is cleaned and decoded here (listingTitle decodes named and
 * numeric entities, then folds a doubled leading phrase), so a row that
 * reaches the pane without the board's normalizeRow still prints "R&D
 * Engineer – Batteries", never the escaped ampersand and dash it arrived with.
 * On the posting page a title typed in capitals is printed in title case.
 */
import type { MouseEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { listingTitle } from "@/lib/listing/text";
import { titleFromCapitals } from "@/lib/seo/display-case";
import { useCompanyProfileLink } from "@/lib/seo/lander-manifest";
import { countryToName, displayLocation } from "@/lib/listing/location";
import { listingEmployer } from "@/lib/listing/employer";
import type { ListingJob } from "@/lib/listing/types";
import { PostingMenu, type PostingMenuActions } from "./PostingMenu";

export interface PostingHeaderProps {
  job: ListingJob;
  level?: 1 | 2;
  sticky?: boolean;
  /** Hidden on a company page, where the page itself is the employer. */
  hideEmployer?: boolean;
  menu?: PostingMenuActions;
  onClose?: () => void;
  back?: { label: string; onBack: () => void };
  /** The board leaves the pane before following the employer link (Jobs.tsx leavePanelFor). */
  onEmployerClick?: (e: MouseEvent<HTMLAnchorElement>, href: string) => void;
}

export function PostingHeader({ job, level = 2, sticky = true, hideEmployer, menu, onClose, back, onEmployerClick }: PostingHeaderProps) {
  const { t, i18n } = useTranslation();
  // On the posting page (level 1) a title its employer typed in capitals is
  // printed in title case, as the page's <title> and its job markup print it
  // (postingTitleText in posting-page.ts; SEO check 2026-11-15, F12): Google
  // asks for no all caps, and for markup that says what the page shows.
  const cleaned = listingTitle(job.title);
  const title = (level === 1 ? titleFromCapitals(cleaned) : cleaned) || t("jobPostingPage.genericHeading", "Job posting");
  const employer = listingEmployer(job);
  const loc = displayLocation(job.location);
  const country = countryToName(loc.text, job.country, i18n.language || "en");
  const place = [loc.text, country].filter(Boolean).join(" · ");
  // The employer's name opens its profile: the written page, or the profile
  // address with rel="nofollow" when the bake wrote none (SEO-010).
  const profileLink = useCompanyProfileLink();
  const profile = job.token ? profileLink(job.token) : null;
  const href = profile ? profile.href : null;
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <header className={`${sticky ? "bg-card sticky top-0 z-20" : "bg-background"} border-b border-border px-4 py-3 sm:px-5`} data-posting-header="">
      {back && (
        <button
          type="button"
          onClick={back.onBack}
          className="mb-2 inline-flex min-h-9 items-center gap-1.5 rounded-md text-sm text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {back.label}
        </button>
      )}
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Heading className={`${level === 1 ? "text-3xl tracking-[-0.025em]" : "text-xl tracking-[-0.015em]"} break-words font-semibold leading-snug text-foreground`}>{title}</Heading>
          {(!hideEmployer || place) && (
            <p className="mt-1 break-words text-sm text-muted-foreground">
              {!hideEmployer && employer && (href ? (
                <Link
                  to={href}
                  className="text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary"
                  rel={profile?.rel}
                  onClick={onEmployerClick ? (e) => onEmployerClick(e, href) : undefined}
                >
                  {employer}
                </Link>
              ) : <span className="text-foreground">{employer}</span>)}
              {!hideEmployer && employer && place ? " · " : null}
              {place}
            </p>
          )}
        </div>
        {menu && <PostingMenu job={job} title={title} menu={menu} />}
        {onClose && (
          <button
            type="button"
            aria-label={t("jobsPage.detailClose", "Close")}
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
}
