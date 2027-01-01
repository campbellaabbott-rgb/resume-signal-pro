/**
 * THE ENTRY LINK: "Post a job or project — free" (design 2026-12-31 §2.1).
 *
 * Renders NOTHING while posting is closed (SELF_POST_OPEN in
 * src/config/self-post.ts ships false), so no page advertises a door that
 * opens onto "coming soon". Every place the design puts an entry (the footer,
 * the board's empty state, company pages) renders this one component.
 *
 *   variant "inline"  a text link (footer, empty states)
 *   variant "hiring"  "Hiring at <X>? Post a job — free" on a company page
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { SELF_POST_OPEN, SELF_POST_PATHS } from "@/config/self-post";

export function PostAJobLink({ variant = "inline", company, className }: { variant?: "inline" | "hiring"; company?: string; className?: string }) {
  const { t } = useTranslation();
  if (!SELF_POST_OPEN) return null;
  const label = variant === "hiring" && company
    ? t("selfPost.entry.hiringAt", "Hiring at {{company}}? Post a job — free", { company })
    : t("selfPost.entry.link", "Post a job or project — free");
  return (
    <Link to={SELF_POST_PATHS.explainer} className={className ?? "text-sm text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary"} data-post-a-job-link={variant}>
      {label}
    </Link>
  );
}
