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
import { interviewSortMs } from "@/lib/interview-time";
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

/**
 * ONE TRACKER ROW'S PREP SHEET (2026-12-24): `#prep-<row id>`. The Interviews
 * card links here; the Applications view holds the row, and the row's prep
 * panel (InterviewPrepPanel) carries this id and opens itself when the address
 * names it.
 */
const PREP_ID = /^prep-[A-Za-z0-9_-]{1,64}$/;
export const prepAnchorId = (rowId: string): string => `prep-${rowId}`;
/** Fired by a link to a prep sheet whose view is already mounted: detail is the row id. */
export const OPEN_PREP_EVENT = "account:open-prep";
export const isPrepAnchor = (hash: string): boolean => PREP_ID.test(hash.replace(/^#/, ""));

export function accountViewOf(search: string, hash: string): AccountViewName {
  const id = hash.replace(/^#/, "");
  if (Object.prototype.hasOwnProperty.call(SECTION_VIEW, id)) return SECTION_VIEW[id];
  if (PREP_ID.test(id)) return "applications";
  const q = new URLSearchParams(search);
  // Back from Stripe: the plan card (Settings) reads the checkout or portal return.
  if (q.has("pro") || q.has("portal")) return "settings";
  const v = q.get("view");
  return (ACCOUNT_VIEWS as readonly string[]).includes(v ?? "") ? (v as AccountViewName) : "today";
}

export const accountViewHref = (view: AccountViewName): string =>
  view === "today" ? "/account" : `/account?view=${view}`;

/**
 * THE TRACKER IN THE ORDER A SEEKER ACTS ON IT (acct round 6, X8): Offer and
 * Interviewing first (the soonest interview first), then Applied with the one
 * waiting longest first, then Saved, each in the page's own order otherwise.
 * Rejected and No response are folded into `closed`, kept in the page's order.
 * No query changes: the server still pages by created_at.
 */
export const CLOSED_STAGES: ReadonlySet<string> = new Set(["rejected", "no_response", "withdrawn"]);
const STAGE_RANK: Readonly<Record<string, number>> = { offer: 0, interviewing: 1, applied: 2, saved: 4 };

type OrderedRow = { status: string; applied_at?: string | null; interview_at?: string | null };

const dayOf = (s: string | null | undefined): number => {
  const v = Date.parse(String(s ?? "").slice(0, 10) + "T00:00:00Z");
  return Number.isNaN(v) ? Number.POSITIVE_INFINITY : v;
};

export function orderTrackerRows<R extends OrderedRow>(rows: readonly R[]): { live: R[]; closed: R[] } {
  const live: { r: R; i: number }[] = [];
  const closed: R[] = [];
  rows.forEach((r, i) => (CLOSED_STAGES.has(r.status) ? closed.push(r) : live.push({ r, i })));
  const rank = (r: R) => STAGE_RANK[r.status] ?? 3;
  live.sort((x, y) => {
    const d = rank(x.r) - rank(y.r);
    if (d !== 0) return d;
    if (x.r.status === "offer" || x.r.status === "interviewing") {
      // The soonest first, by the hour when one is kept (lib/interview-time).
      const ix = interviewSortMs(x.r.interview_at), iy = interviewSortMs(y.r.interview_at);
      const k = (Number.isNaN(ix) ? Number.POSITIVE_INFINITY : ix) - (Number.isNaN(iy) ? Number.POSITIVE_INFINITY : iy);
      if (k !== 0 && !Number.isNaN(k)) return k;
    } else if (x.r.status === "applied") {
      const k = dayOf(x.r.applied_at) - dayOf(y.r.applied_at);
      if (k !== 0 && !Number.isNaN(k)) return k;
    }
    return x.i - y.i;
  });
  return { live: live.map((x) => x.r), closed };
}

/** Notes as one short read-only line: whitespace folded, cut at a word near `max`. */
export function notesLine(notes: string | null | undefined, max = 140): string | null {
  const one = (notes ?? "").replace(/\s+/g, " ").trim();
  if (!one) return null;
  if (one.length <= max) return one;
  const cut = one.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,.;:–—-]+$/, "")}…`;
}

/**
 * READY TO APPLY (account round 11, the round's new tool).
 *
 * A Saved row is where a job search stalls: the posting is kept, and then
 * nothing. This turns the row into its short to-do from what the row already
 * holds, in the order that unblocks the next step: the posting's text on the
 * row (the fit and the kit read it), a résumé to measure it against, the fit
 * checked (so the strongest matches go first), and, for Pro members, the
 * application kit (the tailored résumé and checklist) made. No new reads, no AI call: the
 * fit is the deterministic keyword check the row already runs.
 *
 * Each step is true or false from stored data only; nothing is ticked by hand,
 * so the count never claims work that was not done.
 */
export type ReadyStepKey = "posting" | "resume" | "fit" | "kit";
export interface ReadyRow {
  status: string;
  job_posting?: string | null;
  fit_pct?: number | null;
  kit?: unknown;
}
/** The shortest posting the fit check reads (Account.tsx's paste box and savePosting use the same floor). */
export const READY_POSTING_MIN = 100;

export function applyReadySteps(
  row: ReadyRow,
  opts: { hasResume: boolean; kitOffered: boolean },
): { steps: { key: ReadyStepKey; done: boolean }[]; done: number; total: number; next: ReadyStepKey | null } | null {
  if (row.status !== "saved") return null;
  const steps: { key: ReadyStepKey; done: boolean }[] = [
    { key: "posting", done: (row.job_posting ?? "").trim().length >= READY_POSTING_MIN },
    { key: "resume", done: opts.hasResume },
    { key: "fit", done: typeof row.fit_pct === "number" },
  ];
  if (opts.kitOffered) steps.push({ key: "kit", done: !!row.kit && typeof row.kit === "object" });
  const done = steps.filter((s) => s.done).length;
  return { steps, done, total: steps.length, next: steps.find((s) => !s.done)?.key ?? null };
}
