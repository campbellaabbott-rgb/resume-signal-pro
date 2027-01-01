import { useEffect } from "react";
import { initFunnelTracking } from "@/hooks/use-funnel-tracking";
import { postTrackEvent } from "@/lib/track-transport";
import { entryFields, startVisit } from "@/lib/visit";

/**
 * Where a visit came from (utm tags, referrer, landing page), recorded on
 * whatever page the visit starts on.
 *
 * It used to be recorded only as a side effect: the header's product dialog
 * mounts the checkout hook, whose funnel hook records the landing. Pages
 * without the header recorded nothing, and /r/<code> (the affiliate short
 * link) reloads onto /?ref=<code>, dropping the link's utm tags and turning
 * the external referrer into our own page -- so an affiliate visit landed as
 * "direct" with no campaign.
 *
 * Mounted once in App, before the routes, so it records before any page's
 * own effects run (a redirect, a page rewriting its query string). Once per
 * tab session (gated in initFunnelTracking), through the one transport.
 *
 * THE VISIT STARTS HERE TOO (src/lib/visit.ts, behaviour plan 2026-12-08):
 * the entry is read before anything can rewrite the address, the real-input
 * latch is set, and the visit every later event is stamped with is opened.
 * Then one `nav` row names the kind of page the visit entered on
 * (nav_entry_<kind>), because the funnel's landing_view is one row per
 * visitor per day and a second visit's entry would be a duplicate of it.
 * Like every event, nothing leaves before the visitor allows analytics.
 */
export function VisitSource(): null {
  useEffect(() => {
    // Mounted above every route, so a throw here (storage blocked in a private
    // window: initFunnelTracking reads sessionStorage unguarded) would take
    // the whole app down with it. Recording a visit is never worth that.
    try {
      const entry = startVisit();
      initFunnelTracking();
      if (entry) {
        postTrackEvent({
          testName: "nav",
          variant: `nav_entry_${entry.kind}`,
          eventType: "view",
          metadata: { page: entry.path, ...entryFields() },
        });
      }
    } catch { /* storage blocked: record nothing */ }
  }, []);
  return null;
}
