/**
 * THE ACCOUNT PAGE'S FOUR VIEWS (2026-12-21): Today, Applications, Résumé,
 * Settings. The view is read from the address and kept nowhere else, so Back,
 * a bookmark and a shared link all behave as a page does.
 *
 *   /account                       Today
 *   /account?view=applications     Applications (resume, settings the same way)
 *   /account#security              the view that holds that section, scrolled to it
 *   /account?pro=success, ?portal=return   Settings, where the plan card answers Stripe
 *
 * EVERY SECTION LINK EVER SENT STILL WORKS: mails, the board and the page's
 * own links name a section by its #id. A known id decides the view, whatever
 * ?view says. A section that moves must move here too
 * (src/test/acct-1221/account-views.test.tsx walks the ids on the page).
 */
export const ACCOUNT_VIEWS = ["today", "applications", "resume", "settings"] as const;
export type AccountViewName = (typeof ACCOUNT_VIEWS)[number];

/** Which view holds each section id. */
export const SECTION_VIEW: Readonly<Record<string, AccountViewName>> = {
  hq: "today",
  "jobs-for-you": "today",
  pipeline: "applications",
  companies: "applications",
  agent: "applications",
  "apply-profile": "applications",
  "resume-tools": "resume",
  "matching-resume": "resume",
  "your-market": "resume",
  plan: "settings",
  orders: "settings",
  emails: "settings",
  searches: "settings",
  mail: "settings",
  connected: "settings",
  security: "settings",
  privacy: "settings",
};

export function accountViewOf(search: string, hash: string): AccountViewName {
  const id = hash.replace(/^#/, "");
  if (Object.prototype.hasOwnProperty.call(SECTION_VIEW, id)) return SECTION_VIEW[id];
  const q = new URLSearchParams(search);
  // Back from Stripe: the plan card (Settings) reads the checkout or portal return.
  if (q.has("pro") || q.has("portal")) return "settings";
  const v = q.get("view");
  return (ACCOUNT_VIEWS as readonly string[]).includes(v ?? "") ? (v as AccountViewName) : "today";
}

export const accountViewHref = (view: AccountViewName): string =>
  view === "today" ? "/account" : `/account?view=${view}`;
