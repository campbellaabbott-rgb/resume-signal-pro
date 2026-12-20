// Sticky section navigation for the account HQ — the page grew into a deep
// stack of tools, and findability is the upgrade: stable jump points, always
// visible, matching the section ids in Account.tsx (the account home's own
// sections, plan CP-H: orders, plan, security, connected AIs, your data), in
// the page's order (the 2026-12-19 audit: jobs first, billing and data last).

import { useTranslation } from "react-i18next";

/**
 * `hide`: section ids the page is not rendering right now (walk 2026-12-19,
 * round 4). A new account has no Jobs for you card until it adds a résumé, so
 * its "Jobs for you" pill jumped to nothing. The page names what is absent.
 */
export function AccountNav({ hide = [] }: { hide?: string[] } = {}) {
  const { t } = useTranslation();
  const items: Array<[string, string]> = [
    ["#hq", t("accountPage.navOverview", "Overview")],
    ["#jobs-for-you", t("accountView.navJobs", "Jobs for you")],
    ["#pipeline", t("accountPage.navPipeline", "Pipeline")],
    ["#companies", t("accountView.navCompanies", "Companies")],
    ["#searches", t("accountPage.navSearches", "Searches")],
    ["#resume-tools", t("accountPage.navResume", "Résumé")],
    ["#plan", t("accountPage.navPlan", "Plan")],
    ["#orders", t("accountPage.navOrders", "Orders")],
    ["#security", t("accountPage.navSecurity", "Security")],
    ["#connected", t("accountPage.navConnected", "Connected AIs")],
    ["#privacy", t("accountPage.navPrivacy", "Your data")],
  ];
  return (
    <nav
      aria-label={t("accountPage.navLabel", "Account sections")}
      className="sticky top-14 lg:top-16 z-20 -mx-1 px-1 py-2 mb-4 bg-background/80 backdrop-blur-md flex items-center gap-2 overflow-x-auto"
    >
      {items.filter(([href]) => !hide.includes(href)).map(([href, label]) => (
        <a
          key={href}
          href={href}
          className="text-xs px-3 py-1.5 rounded-full border border-border text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
        >
          {label}
        </a>
      ))}
    </nav>
  );
}
