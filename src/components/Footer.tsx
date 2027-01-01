import { useState } from "react";
import { Link } from "react-router-dom";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Mail } from "lucide-react";
import { SellerIdentity } from "@/components/SellerIdentity";
import { ThemeSwitch } from "@/components/ui/theme-switch";
import { FIELD_PAGE_LINKS, FOOTER_BOTTOM, FOOTER_RESOURCES, JOB_HUB_LINKS } from "@/lib/site-links";
import { useSiteShellT } from "@/lib/locale-from-path";
import { FOOTER_CITY_DATA_ID, parseFooterCities } from "@/lib/footer-cities";

/**
 * The footer: support address, the resources index, legal links, language.
 *
 * The resources links matter for crawlers (a page reachable only from the
 * sitemap ranks far worse than one linked from every page) and for phones,
 * where the header's links sit behind the menu button. The lists live in
 * src/lib/site-links.ts, which the bake's own footer renders too, so the
 * footer a crawler reads cannot drift from this one (B04). Every label is a
 * locale key. The theme switch renders only behind the QA flag
 * (src/lib/theme.ts). On a translated page the labels are the page's
 * language, not the reader's (CONTENT-N4, src/lib/locale-from-path.ts).
 */

const linkClass =
  "rounded-sm py-1 text-muted-foreground underline-offset-2 transition-colors duration-fast hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** The baked "Jobs by city" row (src/lib/footer-cities.ts): the cities the bake found indexed, or none. */
const bakedFooterCities = () =>
  typeof document === "undefined" ? [] : parseFooterCities(document.getElementById(FOOTER_CITY_DATA_ID)?.textContent);

export function Footer() {
  const { t, pageLocale } = useSiteShellT();
  // Read once a mount: the head script outlives every SPA navigation.
  const [cities] = useState(bakedFooterCities);

  return (
    <footer className="edge-glow-top relative border-t border-border bg-card/40 py-10 safe-bottom sm:py-12" role="contentinfo" lang={pageLocale ?? undefined}>
      <div className="container">
        <div className="mb-8 flex flex-col items-center gap-2 border-b border-border pb-8">
          <p className="text-sm text-muted-foreground">{t("footer.questions")}</p>
          <a href="mailto:resumeboostersupp@gmail.com" className="link inline-flex items-center gap-2 py-1 text-sm font-medium">
            <Mail aria-hidden="true" className="h-4 w-4" />
            resumeboostersupp@gmail.com
          </a>
        </div>

        <nav
          aria-label={t("footer.resourcesAriaLabel", "Resources")}
          className="mb-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 border-b border-border pb-8 text-sm"
        >
          {/* First, and spelled out: the one footer path to /explore that a
              phone always renders (explore-claims.test.ts holds it). */}
          <Link to="/explore" className={linkClass}>{t("footer.explore", "Explore by field")}</Link>
          {FOOTER_RESOURCES.map((r) => (
            <Link key={r.to} to={r.to} className={linkClass}>
              {t(r.key, r.fallback)}
            </Link>
          ))}
        </nav>

        {/* Every field page, so each is linked from every page (SEO audit upgrade 6). */}
        <nav
          aria-label={t("footer.jobsByField", "Jobs by field")}
          className="mb-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 border-b border-border pb-8 text-sm"
        >
          <span className="type-eyebrow">{t("footer.jobsByField", "Jobs by field")}</span>
          {FIELD_PAGE_LINKS.map((r) => (
            <Link key={r.to} to={r.to} className={linkClass}>
              {t(r.key, r.fallback)}
            </Link>
          ))}
        </nav>

        {/* The demand hubs (get-found round 6), so each is linked from every page. */}
        <nav
          aria-label={t("footer.jobsByType", "Jobs by type")}
          className="mb-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 border-b border-border pb-8 text-sm"
        >
          <span className="type-eyebrow">{t("footer.jobsByType", "Jobs by type")}</span>
          {JOB_HUB_LINKS.map((r) => (
            <Link key={r.to} to={r.to} className={linkClass}>
              {t(r.key, r.fallback)}
            </Link>
          ))}
        </nav>

        {/* The indexed city pages (get-found round 18): exactly the row the bake
            printed, read from the page's head; none without a baked list. */}
        {cities.length > 0 && (
          <nav
            aria-label={t("footer.jobsByCity", "Jobs by city")}
            className="mb-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 border-b border-border pb-8 text-sm"
          >
            <span className="type-eyebrow">{t("footer.jobsByCity", "Jobs by city")}</span>
            {cities.map((c) => (
              <Link key={c.to} to={c.to} className={linkClass}>
                {c.label}
              </Link>
            ))}
          </nav>
        )}

        <div className="flex flex-col items-center justify-between gap-4 text-sm text-muted-foreground md:flex-row">
          <div className="text-center md:text-left">
            <p>{t("footer.copyright", { year: new Date().getFullYear() })}</p>
            {/* Who sells: nothing until src/config/seller.ts is filled in. */}
            <SellerIdentity variant="footer" className="mt-1 text-xs" />
          </div>
          <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1" aria-label={t("footer.navAriaLabel")}>
            {FOOTER_BOTTOM.map((r) => (
              <Link key={r.to} to={r.to} className={r.to === "/pricing" ? `${linkClass} font-medium` : linkClass}>
                {t(r.key, r.fallback)}
              </Link>
            ))}
            <LanguageSwitcher variant="default" />
            <ThemeSwitch />
          </nav>
        </div>
      </div>
    </footer>
  );
}
