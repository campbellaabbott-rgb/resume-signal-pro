/**
 * The post state machine (design §4.1, review M1: binding), as a pure function.
 * `liveRev` is the revision on the board; `pendingRev` waits for the owner.
 * self-post-sync projects a row iff status = 'live', whatever pendingRev holds.
 *
 * The invariant that matters: a flagged (or refused) edit or renewal never changes liveRev and
 * never puts a post live. Only a clean check or an owner approval moves liveRev.
 */
export type PostStatus = "draft" | "waiting_review" | "live" | "rejected" | "closed" | "expired" | "removed" | "suspended" | "test";
export type CheckVerdict = "clean" | "flagged" | "refused";

export interface PostState {
  status: PostStatus;
  liveRev: number | null;
  pendingRev: number | null;
  /** What the pending revision is: a first submit, an edit of a live post, or a renewal. */
  pendingKind: "submit" | "edit" | "renewal" | null;
  /** The poster's chosen expiry (7/14/30) for the first go-live. */
  expiryDays: number;
  expiresAt: string | null;
  postedAt: string | null;
  firstPostedAt: string | null;
  renewals: number;
  closeReason?: string | null;
}

export type PostEvent =
  | { type: "submit"; rev: number; verdict: CheckVerdict; now: string }
  | { type: "edit"; rev: number; verdict: CheckVerdict; now: string }
  | { type: "withdraw" }
  /** The owner approves / rejects the revision they READ: a different pending revision is refused. */
  | { type: "approve"; rev: number; now: string }
  | { type: "reject"; rev: number }
  | { type: "close"; reason: "filled" | "no_longer" | "mistake" }
  | { type: "expire"; now: string }
  | { type: "remove" }
  | { type: "suspend" }
  | { type: "dismiss"; now: string }
  | { type: "uphold" }
  | { type: "renew"; rev: number; verdict: CheckVerdict; now: string; proofCurrent: boolean };

export type Transition = { ok: true; state: PostState; projected: boolean } | { ok: false; reason: string };

export const MAX_RENEWALS = 2;
/** Days past the renewal window after which a waiting renewal can no longer be approved. */
export const STALE_RENEWAL_DAYS = 14;
export const RENEW_BEFORE_DAYS = 3;
export const RENEW_AFTER_DAYS = 7;
export const RENEW_EXTENDS_DAYS = 30;
const DAY = 86_400_000;

const addDays = (iso: string, d: number) => new Date(Date.parse(iso) + d * DAY).toISOString();
const done = (state: PostState): Transition => ({ ok: true, state, projected: state.status === "live" });
const no = (reason: string): Transition => ({ ok: false, reason });

export function newDraft(expiryDays: number): PostState {
  return { status: "draft", liveRev: null, pendingRev: null, pendingKind: null, expiryDays, expiresAt: null, postedAt: null, firstPostedAt: null, renewals: 0 };
}

function goLive(s: PostState, rev: number, now: string): PostState {
  return { ...s, status: "live", liveRev: rev, pendingRev: null, pendingKind: null, postedAt: now, firstPostedAt: s.firstPostedAt ?? now, expiresAt: addDays(now, s.expiryDays) };
}

function renewed(s: PostState, rev: number, now: string): PostState {
  return { ...s, status: "live", liveRev: rev, pendingRev: null, pendingKind: null, postedAt: now, renewals: s.renewals + 1, expiresAt: addDays(now, RENEW_EXTENDS_DAYS) };
}

function renewWindow(s: PostState, now: string): string | null {
  if (!s.expiresAt) return "no expiry to renew";
  if (s.renewals >= MAX_RENEWALS) return `already renewed ${MAX_RENEWALS} times`;
  const t = Date.parse(now), exp = Date.parse(s.expiresAt);
  if (t < exp - RENEW_BEFORE_DAYS * DAY) return `renewal opens ${RENEW_BEFORE_DAYS} days before expiry`;
  if (t > exp + RENEW_AFTER_DAYS * DAY) return `renewal closed ${RENEW_AFTER_DAYS} days after expiry`;
  return null;
}

export function nextState(s: PostState, e: PostEvent): Transition {
  switch (e.type) {
    case "submit": {
      if (s.status !== "draft") return no(`submit from ${s.status}`);
      if (e.verdict === "refused") return no("refused: reasons shown, still a draft");
      if (e.verdict === "clean") return done(goLive(s, e.rev, e.now));
      return done({ ...s, status: "waiting_review", pendingRev: e.rev, pendingKind: "submit" });
    }
    case "edit": {
      if (s.status === "draft") return done(s); // a draft's revision is just saved; submit runs the checks
      if (s.status === "rejected") return done({ ...s, status: "draft", pendingRev: null, pendingKind: null });
      if (s.status === "waiting_review") {
        if (s.pendingKind === "renewal") return no("a renewal is waiting for review");
        if (e.verdict === "refused") return no("refused: the waiting revision is unchanged");
        if (e.verdict === "clean" && s.liveRev === null) return done(goLive(s, e.rev, e.now));
        return done({ ...s, pendingRev: e.rev, pendingKind: "submit" });
      }
      if (s.status === "live") {
        if (s.pendingKind === "renewal") return no("a renewal is waiting for review");
        if (e.verdict === "refused") return no("refused: the live revision stays");
        if (e.verdict === "clean") return done({ ...s, liveRev: e.rev, pendingRev: null, pendingKind: null });
        // Flagged: the old revision stays live; the edit waits (bait-and-switch stop).
        return done({ ...s, pendingRev: e.rev, pendingKind: "edit" });
      }
      return no(`edit from ${s.status}`);
    }
    case "withdraw": {
      if (s.status === "draft") return done(s);
      if (s.status === "waiting_review" && s.liveRev === null) return done({ ...s, status: "draft", pendingRev: null, pendingKind: null });
      if (s.status === "waiting_review" && s.pendingKind === "renewal") return done({ ...s, status: "expired", pendingRev: null, pendingKind: null });
      if (s.status === "live" && s.pendingRev !== null) return done({ ...s, pendingRev: null, pendingKind: null });
      return no(`withdraw from ${s.status}`);
    }
    case "approve": {
      if (s.pendingRev === null) return no("nothing waiting");
      if (e.rev !== s.pendingRev) return no("pending revision changed since it was reviewed");
      // A renewal approved long after its window would hand out 30 fresh days to a stale post.
      if (s.pendingKind === "renewal" && s.expiresAt && Date.parse(e.now) > Date.parse(s.expiresAt) + (RENEW_AFTER_DAYS + STALE_RENEWAL_DAYS) * DAY) return no("renewal request is stale: it lapses on the next expire sweep");
      if (s.status === "waiting_review") {
        if (s.pendingKind === "renewal") return done(renewed(s, s.pendingRev, e.now));
        return done(goLive(s, s.pendingRev, e.now));
      }
      if (s.status === "live") {
        if (s.pendingKind === "renewal") return done(renewed(s, s.pendingRev, e.now));
        return done({ ...s, liveRev: s.pendingRev, pendingRev: null, pendingKind: null });
      }
      return no(`approve from ${s.status}`);
    }
    case "reject": {
      if (s.pendingRev === null) return no("nothing waiting");
      if (e.rev !== s.pendingRev) return no("pending revision changed since it was reviewed");
      if (s.status === "waiting_review" && s.pendingKind === "renewal") return done({ ...s, status: "expired", pendingRev: null, pendingKind: null });
      if (s.status === "waiting_review") return done({ ...s, status: "rejected", pendingRev: null, pendingKind: null });
      if (s.status === "live" && s.pendingRev !== null) return done({ ...s, pendingRev: null, pendingKind: null });
      return no(`reject from ${s.status}`);
    }
    case "close": {
      // A suspended post waits for the owner's dismiss/uphold; closing it would erase the report.
      if (s.status !== "live" && s.status !== "waiting_review") return no(`close from ${s.status}`);
      return done({ ...s, status: "closed", pendingRev: null, pendingKind: null, closeReason: e.reason });
    }
    case "expire": {
      // A renewal left waiting past the approval limit lapses, so the poster can post afresh.
      if (s.status === "waiting_review" && s.pendingKind === "renewal" && s.expiresAt && Date.parse(e.now) > Date.parse(s.expiresAt) + (RENEW_AFTER_DAYS + STALE_RENEWAL_DAYS) * DAY) {
        return done({ ...s, status: "expired", pendingRev: null, pendingKind: null });
      }
      if (s.status !== "live") return no(`expire from ${s.status}`);
      if (!s.expiresAt || Date.parse(e.now) < Date.parse(s.expiresAt)) return no("not yet expired");
      // A renewal already waiting for the owner keeps waiting; the post leaves the board meanwhile.
      if (s.pendingKind === "renewal") return done({ ...s, status: "waiting_review" });
      return done({ ...s, status: "expired", pendingRev: null, pendingKind: null });
    }
    case "remove": {
      if (!["live", "waiting_review", "suspended", "expired", "closed"].includes(s.status)) return no(`remove from ${s.status}`);
      return done({ ...s, status: "removed", pendingRev: null, pendingKind: null });
    }
    case "suspend": {
      if (s.status !== "live") return no(`suspend from ${s.status}`);
      return done({ ...s, status: "suspended", pendingRev: null, pendingKind: null });
    }
    case "dismiss": {
      if (s.status !== "suspended") return no(`dismiss from ${s.status}`);
      const future = s.expiresAt !== null && Date.parse(s.expiresAt) > Date.parse(e.now);
      return done({ ...s, status: future ? "live" : "expired" });
    }
    case "uphold": {
      if (s.status !== "suspended") return no(`uphold from ${s.status}`);
      return done({ ...s, status: "removed" });
    }
    case "renew": {
      if (s.status !== "live" && s.status !== "expired") return no(`renew from ${s.status}`);
      if (s.status === "live" && s.pendingRev !== null) return no("an edit is waiting for review");
      if (!e.proofCurrent) return no("the domain proof has lapsed: confirm the work address again");
      const w = renewWindow(s, e.now);
      if (w) return no(w);
      if (e.verdict === "refused") return no("refused: reasons shown");
      if (e.verdict === "clean") return done(renewed(s, e.rev, e.now));
      if (s.status === "expired") return done({ ...s, status: "waiting_review", pendingRev: e.rev, pendingKind: "renewal" });
      // A live post's flagged renewal: the post stays live until its expiry; the renewal waits.
      return done({ ...s, pendingRev: e.rev, pendingKind: "renewal" });
    }
  }
}
