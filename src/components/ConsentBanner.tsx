/**
 * THE ANALYTICS CHOICE (S12-011; owner decision 2026-10-12; plan CP-039).
 *
 * WHO IS ASKED (owner 2026-12-27, "log everything automatically, globally"):
 * only visitors whose law wants a yes before an identifier is stored in their
 * browser: the EU/EEA, the UK and Switzerland, and anyone whose region could
 * not be told (src/lib/analytics/region-check.ts). Everyone else is never
 * asked: their visits are recorded with a stored visitor id from the first
 * page. For those asked, the site is recorded cookieless (an id held only in
 * this tab's memory) until they choose; Allow keeps an id in this browser,
 * No thanks keeps the cookieless counting. Both answers are equally easy: the
 * same button, side by side. While a tab's region is still being checked the
 * banner waits, so nobody outside Europe sees it flash. The Privacy page's
 * "Change my analytics choice" opens it again where it applies. It says plainly
 * that the host's own analytics script is not controlled by this choice: that
 * script is the host's, and turning it off is the owner's step (decision D5).
 *
 * Mounted from src/main.tsx into its own root, after the app, so no page and
 * no route has to know about it, and the prerendered pages never carry it.
 * Every string goes through t(key, English default).
 */
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useTranslation } from "react-i18next";
import { CONSENT_EVENT, REGION_EVENT, analyticsConsent, consentRegion } from "@/lib/consent";
import { chooseAnalytics, isTrackingDisabled } from "@/lib/track-transport";

/** Fired by "Change my analytics choice" on the Privacy page. */
export const OPEN_CONSENT_EVENT = "rb:open-analytics-choice";

/** Ask for the banner again (the Privacy page's control). */
export function openConsentChoice(): void {
  try { window.dispatchEvent(new CustomEvent(OPEN_CONSENT_EVENT)); } catch { /* no window */ }
}

/**
 * Whether this visitor is asked at all. An unknown region asks only where no
 * check is ever made (development and tests); in production the banner waits
 * for the check, which answers "required" on any failure.
 */
export function consentAsked(): boolean {
  const r = consentRegion();
  return r === "required" || (r === "unknown" && isTrackingDisabled());
}

/** Room left between a focused control and the banner's top edge. */
const FOCUS_CLEARANCE_PX = 8;

export function ConsentBanner() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(() => consentAsked() && analyticsConsent() === "unset");
  const banner = useRef<HTMLDivElement>(null);

  // FOCUS IS NEVER HIDDEN UNDER THE BANNER (WCAG 2.2 SC 2.4.11; review round
  // 2026-10-26). The banner is fixed over the bottom of the screen, and the
  // controls keyboard focus landed on scrolled in under it: 35 of 78 Tab
  // stops on "/" at 1280x800. While it is open: the page's bottom scroll
  // padding is its height, which the browser honours when it scrolls a
  // focused control into view; the body gains that much room at its end, so
  // the footer's last links can scroll clear of it too; and --consent-banner-h
  // lifts the fixed help button above it. All of it goes with the banner.
  useEffect(() => {
    const el = banner.current;
    if (!open || !el) return;
    const root = document.documentElement;
    const apply = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      root.style.setProperty("--consent-banner-h", `${h}px`);
      root.style.scrollPaddingBottom = `${h + FOCUS_CLEARANCE_PX}px`;
      document.body.style.paddingBottom = `${h}px`;
    };
    apply();
    const Observer = typeof window.ResizeObserver === "function" ? window.ResizeObserver : null;
    const ro = Observer ? new Observer(apply) : null;
    ro?.observe(el);
    window.addEventListener("resize", apply);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", apply);
      root.style.removeProperty("scroll-padding-bottom");
      root.style.removeProperty("--consent-banner-h");
      document.body.style.removeProperty("padding-bottom");
    };
  }, [open]);

  useEffect(() => {
    const reopen = () => setOpen(consentAsked());
    const chosen = () => setOpen(false);
    const region = () => setOpen(consentAsked() && analyticsConsent() === "unset");
    window.addEventListener(OPEN_CONSENT_EVENT, reopen);
    window.addEventListener(CONSENT_EVENT, chosen);
    window.addEventListener(REGION_EVENT, region);
    return () => {
      window.removeEventListener(OPEN_CONSENT_EVENT, reopen);
      window.removeEventListener(CONSENT_EVENT, chosen);
      window.removeEventListener(REGION_EVENT, region);
    };
  }, []);

  if (!open) return null;
  return (
    <div
      ref={banner}
      role="dialog"
      aria-modal="false"
      aria-label={t("consent.label", "Analytics choice")}
      data-consent-banner
      className="fixed inset-x-0 bottom-0 z-[60] p-3 sm:p-4"
    >
      <div className="mx-auto max-w-3xl rounded-2xl border border-border bg-card/95 backdrop-blur p-4 shadow-lg">
        <p className="text-sm text-foreground mb-1">{t("analyticsPrivacy.banner.title", "May we keep an analytics id in this browser?")}</p>
        {/* Two paragraphs, not one: as one block the text was larger than
            anything the new "/" bakes, so a phone's first-visit Largest
            Contentful Paint waited for this banner's JavaScript (review
            round 2026-10-26). */}
        <p className="text-xs text-muted-foreground mb-1">
          {t("analyticsPrivacy.banner.body", "We count which pages, buttons and searches are used without storing anything in your browser. If you allow it, we also keep an anonymous visitor id here so we can tell when you come back. The site works the same either way.")}
        </p>
        <p className="text-xs text-muted-foreground mb-3">
          {t("consent.host", "Our hosting provider runs its own page-visit counter, which this choice does not control.")}{" "}
          <a href="/privacy#analytics" className="text-primary underline">{t("consent.more", "Details")}</a>
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => chooseAnalytics("granted")} className="px-3.5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90">
            {t("consent.allow", "Allow analytics")}
          </button>
          <button type="button" onClick={() => chooseAnalytics("denied")} className="px-3.5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90">
            {t("consent.deny", "No thanks")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Mount the banner into its own root beside the app. Never throws. */
export function mountConsentBanner(doc: Document = document): void {
  try {
    if (doc.getElementById("rb-consent-root")) return;
    const el = doc.createElement("div");
    el.id = "rb-consent-root";
    doc.body.appendChild(el);
    createRoot(el).render(<ConsentBanner />);
  } catch {
    /* no DOM: nothing to ask */
  }
}
