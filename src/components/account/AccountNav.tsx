// The account page's four views as links (2026-12-21): Today, Applications,
// Résumé, Settings. Links, not ARIA tabs: each view has its own address, so
// Back, a new tab and a bookmark work, and the one open is aria-current.
// It replaced eleven jump links over one 5,700-pixel page.

import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ACCOUNT_VIEWS, accountViewHref, type AccountViewName } from "@/lib/account-views";

export function AccountNav({ view }: { view: AccountViewName }) {
  const { t } = useTranslation();
  const label: Record<AccountViewName, string> = {
    today: t("accountView.tabToday", "Today"),
    applications: t("accountView.tabApplications", "Applications"),
    resume: t("accountPage.navResume", "Résumé"),
    settings: t("accountView.tabSettings", "Settings"),
  };
  return (
    <nav
      aria-label={t("accountPage.navLabel", "Account sections")}
      className="sticky top-14 lg:top-16 z-20 -mx-1 px-1 mb-4 bg-background/90 backdrop-blur-md border-b border-border flex overflow-x-auto"
    >
      {ACCOUNT_VIEWS.map((v) => (
        <Link
          key={v}
          to={accountViewHref(v)}
          aria-current={v === view ? "page" : undefined}
          className={`flex-1 inline-flex min-h-11 items-center justify-center whitespace-nowrap border-b-2 px-2 text-xs sm:text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${v === view ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >
          {label[v]}
        </Link>
      ))}
    </nav>
  );
}

/** The sections of Settings, one tap each: plan, orders and delete stay easy to find. */
export function SettingsJumps() {
  const { t } = useTranslation();
  const items: Array<[string, string]> = [
    ["#plan", t("accountPage.navPlan", "Plan")],
    ["#orders", t("accountPage.navOrders", "Orders")],
    ["#emails", t("accountPage.notifTitle", "Emails & alerts")],
    ["#connected", t("accountPage.navConnected", "Connected AIs")],
    ["#security", t("accountPage.navSecurity", "Security")],
    ["#privacy", t("accountPage.navPrivacy", "Your data")],
  ];
  return (
    <ul className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs" data-settings-jumps>
      {items.map(([href, label]) => (
        <li key={href}><a href={href} className="inline-flex min-h-8 items-center text-primary hover:underline">{label}</a></li>
      ))}
    </ul>
  );
}
