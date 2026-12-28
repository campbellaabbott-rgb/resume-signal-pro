/**
 * The site's first-party analytics: start it once (AnalyticsRoot does), then
 * track() anything. What each piece records is in its own file:
 * core.ts (the queue and the rules), pages.ts, autocapture.ts, health.ts,
 * board.ts, identity.ts, region-check.ts.
 */
import { analyticsEnabled, flush } from "./core";
import { installAutocapture, uninstallAutocapture } from "./autocapture";
import { installHealth, uninstallHealth } from "./health";
import { installIdentity, uninstallIdentity } from "./identity";
import { installPages, notePage, uninstallPages } from "./pages";
import { resolveRegion } from "./region-check";

export { track, flush } from "./core";
export type { TrackOptions } from "./core";
export { notePage } from "./pages";
export { observeBoardCall } from "./board";

let started = false;

/** Install every listener once. A no-op in development, on localhost and with no window. */
export function startAnalytics(): void {
  if (started || typeof window === "undefined" || !analyticsEnabled()) return;
  started = true;
  try {
    void resolveRegion();
    installHealth();
    installAutocapture();
    installPages();
    installIdentity();
    notePage(window.location.pathname);
    void flush();
  } catch {
    /* analytics never breaks the page */
  }
}

export function stopAnalytics(): void {
  started = false;
  uninstallAutocapture();
  uninstallHealth();
  uninstallPages();
  uninstallIdentity();
}
