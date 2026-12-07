import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BakedPostingLinks } from "@/components/seo/BakedPostingLinks";
import { BOARD_CATEGORY_SLUGS } from "@/lib/job-board-categories";

/**
 * THE BAKE'S LINKS, KEPT ON THE PAGE GOOGLE RENDERS (SEO audit 2026-11-28,
 * upgrade 5; CRAWL18B-4).
 *
 * The bake writes the posting pages it made, and on a field page the other
 * fields, into /jobs, every field page and every company page. React's first
 * commit removes those baked sections (keep-prerendered-page.ts) and the board
 * drew none of them again, so the rendered page Google indexes lost them.
 *
 * Below the list, this draws again the parts React can draw from what it
 * has: the written posting pages from /posting-pages.json (the field's, the
 * board's, or all of them on /jobs) and, on a field page, the other sixteen
 * fields. Plain links only, no state, so the heavy board does no new work.
 * The bake's employer counts and its role picks come from rows only the bake
 * reads, so they are not redrawn here.
 */
export function BoardLanderLinks({ field, token }: { field?: string | null; token?: string | null }) {
  const { t } = useTranslation();
  const others = field ? BOARD_CATEGORY_SLUGS.filter((s) => s !== field) : [];
  return (
    <div data-board-lander-links="" className="container mt-10 space-y-6 text-sm">
      <BakedPostingLinks field={field ?? null} token={token ?? null} />
      {others.length > 0 && (
        <nav aria-label={t("listing.otherFields", "Other fields")}>
          <h2 className="mb-2 text-base font-semibold text-foreground">{t("listing.otherFields", "Other fields")}</h2>
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
            {others.map((s) => (
              <li key={s}>
                <Link to={`/jobs/field/${s}`} className="text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary">
                  {t(`jobsPage.categories.${s}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
