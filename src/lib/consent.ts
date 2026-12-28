/**
 * OUR OWN ANALYTICS RUN ONLY AFTER THE VISITOR SAYS YES (S12-011; owner
 * decision 2026-10-12; plan CP-039, CP-G).
 *
 * WHAT WAS WRONG. The site stored a persistent visitor id (rb_visitor_id) and
 * sent page and funnel events (track-ab-event) from the first page view, with
 * no consent and a Privacy page that said cookies are managed "through your
 * browser settings". In the EU and the UK that is consent-required storage.
 *
 * WHAT HOLDS NOW. Until the visitor allows analytics in the banner
 * (src/components/ConsentBanner.tsx), the transport sends no event, no visitor
 * id is read from or written to this browser, and no A/B assignment is
 * stored; a checkout still gets a per-page id so its own record can be made.
 * Saying no later forgets the ids already stored (chooseAnalytics, in the
 * transport, which alone names the keys). The choice itself is kept
 * in localStorage: storing a refusal is what lets the banner stay away.
 *
 * The host's own analytics script is not ours to switch: the banner says so,
 * and turning it off is an owner step (decision D5).
 *
 * Every read and write is wrapped: blocked storage is "not chosen yet" and the
 * choice holds for the page in memory.
 */

export const CONSENT_KEY = "rb_analytics_consent";
export const CONSENT_EVENT = "rb:analytics-consent";

export type AnalyticsConsent = "granted" | "denied" | "unset";

/** The choice when storage is unusable: one page's memory. */
let memory: AnalyticsConsent = "unset";

/** The visitor's choice, or "unset" before one was made. Never throws. */
export function analyticsConsent(): AnalyticsConsent {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    if (v === "granted" || v === "denied") return v;
  } catch {
    /* storage blocked: the page's memory answers */
  }
  return memory;
}

/**
 * May this browser keep an analytics id? After a yes, or where the law asks
 * for none (consentRegion() === "automatic", below). This is the gate on
 * STORAGE; events themselves are recorded either way (analyticsBasis).
 */
export function analyticsAllowed(): boolean {
  return consentRegion() === "automatic" || analyticsConsent() === "granted";
}

// ── Where the law asks for a yes (owner 2026-12-27) ──────────────────────────
// "The line is the law itself." Prior consent before storing or reading an id
// on the device is the law in the EU/EEA, the UK and Switzerland (ePrivacy
// art. 5(3), UK PECR reg. 6); elsewhere first-party analytics we never sell or
// share needs none. The browser cannot tell its own country, so track-event
// answers from the visitor's address and time zone (supabase/functions/
// track-event/region.ts); src/lib/analytics/region-check.ts asks once a tab.
// Until it answers, and when it cannot, the answer is "required".
//
// WHAT EACH ANSWER MEANS.
//   automatic: a persistent visitor id from the first page view; no banner,
//              no opt-out control.
//   required:  the banner asks (Allow / No thanks, equally easy). Before a
//              yes, and after a no, events are still recorded on our
//              legitimate interest, COOKIELESS: an id held in this tab's
//              memory only, nothing written to or read from storage. A yes
//              switches to the persistent id and the tab's earlier events
//              are joined to it.
// The answer itself is kept in sessionStorage: it is what decides whether a
// banner must show, so it is part of honouring the law, not analytics.

export type ConsentRegion = "unknown" | "required" | "automatic";
export const REGION_KEY = "rb_consent_region";
export const REGION_EVENT = "rb:consent-region";
let regionMemory: ConsentRegion = "unknown";

export function consentRegion(): ConsentRegion {
  if (regionMemory !== "unknown") return regionMemory;
  try {
    const v = sessionStorage.getItem(REGION_KEY);
    if (v === "required" || v === "automatic") return (regionMemory = v);
  } catch {
    /* storage blocked: unknown until the check answers */
  }
  return "unknown";
}

/** True unless the region check said this visitor's law asks for no yes. */
export function consentRequired(): boolean {
  return consentRegion() !== "automatic";
}

/** How events are recorded right now: with a stored id after a yes or by region, else cookieless. */
export type AnalyticsBasis = "granted" | "automatic" | "cookieless";
export function analyticsBasis(): AnalyticsBasis {
  if (analyticsConsent() === "granted") return "granted";
  if (consentRegion() === "automatic") return "automatic";
  return "cookieless";
}

/**
 * Record the region check's answer. "automatic" tells every listener that ids
 * may now be stored, the same event a yes sends, so the hooks that held a
 * landing or a referral until a yes release it.
 */
export function setConsentRegion(r: "required" | "automatic"): void {
  const was = consentRegion();
  regionMemory = r;
  // Only "automatic" is kept for the tab: where a yes is required, nothing
  // at all is written to the browser before it (the check runs again on a
  // reload, which in this single-page app is rare).
  try {
    if (r === "automatic") sessionStorage.setItem(REGION_KEY, r);
    else sessionStorage.removeItem(REGION_KEY);
  } catch {
    /* held in memory for this page */
  }
  if (was === r) return;
  try {
    window.dispatchEvent(new CustomEvent(REGION_EVENT, { detail: r }));
    if (r === "automatic" && analyticsConsent() !== "granted") {
      window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: "granted" }));
    }
  } catch {
    /* no window */
  }
}

/**
 * Record the visitor's choice and tell the page. Saying no also forgets the
 * ids already stored: that is the transport's to do (chooseAnalytics in
 * src/lib/track-transport.ts, the one place that knows the keys).
 */
export function setAnalyticsConsent(v: "granted" | "denied"): void {
  memory = v;
  try {
    localStorage.setItem(CONSENT_KEY, v);
  } catch {
    /* held in memory for this page */
  }
  try {
    window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: v }));
  } catch {
    /* no window */
  }
}

/** Test seam: forget the in-memory choice and the region answer. */
export function resetConsentMemory(): void {
  memory = "unset";
  regionMemory = "unknown";
}
