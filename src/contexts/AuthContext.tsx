// Auth context — free accounts so users can track scores across scans and
// see their credits and purchases. Supabase email auth; session persists
// via the supabase client's built-in storage.

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import i18next from "i18next";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { TERMS_VERSION } from "@/config/terms";
import { GOOGLE_TERMS_KEY, clearTermsShown, noteTermsShown, termsToRecord } from "@/lib/google-terms";
import { toast } from "@/hooks/use-toast";
import { LOCAL_RESUME_COPY_KEYS, LOCAL_RESUME_COPY_PREFIXES, clearLocalResumeCopies } from "@/lib/local-resume-copies";
import { CREDIT_SESSIONS_KEY, FREELANCE_PURCHASE_KEY } from "@/lib/purchase-proofs";
import { resolveTokens, revoke, type Probed } from "@/lib/auth-probe";
import {
  DEFAULT_AFTER_AUTH,
  MEMBER_MARK_KEY,
  clearPendingSignIn,
  clearStash,
  discardStashedSession,
  jwtClaims,
  peekStashed,
  pendingMatches,
  readPendingSignIn,
  safeNextPath,
  setPendingSignIn,
} from "@/lib/auth-fragment";
import { SignedInAsInterstitial } from "@/components/auth/SignedInAsInterstitial";
import { LinkSignInBanner } from "@/components/auth/LinkSignInBanner";
import { loadAuthStrings } from "@/i18n/auth/load";
import { confirmRedirect } from "@/i18n/auth/mail-language";

/**
 * A MEMBER SIGNED IN ON THIS BROWSER, FOR THE CHECKOUT'S ONE QUESTION
 * (S12-087; second recheck of R1). Written on every auth event that carries
 * a session, removed only by a deliberate sign-out or an account deletion
 * (it is a personal key below). The checkout asks "Have Pro? Sign in first"
 * when this mark is here and no session is. It used to be written only when
 * a session vanished in an open tab, so a member whose refresh token was
 * revoked elsewhere (the load-time refresh fails and SIGNED_OUT is the first
 * event this tab hears) was never asked. The last address (rb_last_email) is
 * not the key: EmailReportCapture writes it for anyone who asks for their
 * report. The key lives in auth-fragment.ts so the checkout hook reads it
 * even where a test mocks this module away.
 */
export { MEMBER_MARK_KEY };

/**
 * WHAT A NEW ACCOUNT AGREED TO (commercial-readiness plan item 12). The sign-up
 * button carries "By continuing you agree to the Terms"; the account stores
 * which Terms and when, in its own metadata, with no new table.
 */
export function termsAcceptance(now: Date = new Date()): { terms_version: string; terms_accepted_at: string } {
  return { terms_version: TERMS_VERSION, terms_accepted_at: now.toISOString() };
}

/**
 * WHERE TO GO AFTER SIGNING IN: a same-origin path only (the rule and its
 * reasons live in src/lib/auth-fragment.ts, which the sign-in page and the
 * pending-sign-in marker share). Re-exported here for the pages that already
 * import it from this module.
 */
export { DEFAULT_AFTER_AUTH, safeNextPath };

/**
 * A DELIBERATE SIGN-OUT, SHARED WITH THIS BROWSER'S OTHER TABS (S11-145).
 * auth-js broadcasts SIGNED_OUT to every open tab, and the flag the sign-out
 * button sets lives in one tab's memory, so every other tab called the
 * person's own sign-out (or account deletion) an expiry. The button now also
 * writes the time to localStorage, which every tab of this site reads; a
 * session that vanishes within a minute of that mark is a sign-out.
 *
 * Two marks: the full one (the person signed out of their own session, so
 * every tab also clears its personal session copies, S12-181), and a quiet
 * one (a session a link put here was turned away, or the account guard ended
 * it), which is no expiry but clears nothing of the visitor's.
 */
export const SIGN_OUT_MARK_KEY = "rb_signed_out_at";
export const QUIET_SIGN_OUT_MARK_KEY = "rb_signed_out_quiet_at";
const SIGN_OUT_MARK_MS = 60_000;
function mark(key: string): void {
  try { localStorage.setItem(key, String(Date.now())); } catch { /* storage blocked: this tab's flag still holds */ }
}
function markedWithin(key: string, now: number): boolean {
  try {
    const at = Number(localStorage.getItem(key));
    return Number.isFinite(at) && at > 0 && now >= at && now - at < SIGN_OUT_MARK_MS;
  } catch {
    return false;
  }
}
export function signOutWasDeliberate(now: number = Date.now()): boolean {
  return markedWithin(SIGN_OUT_MARK_KEY, now) || markedWithin(QUIET_SIGN_OUT_MARK_KEY, now);
}

/**
 * WHAT A DELIBERATE SIGN-OUT LEAVES BEHIND: NOTHING PERSONAL (register CP-012).
 * On a shared computer the next person used to find the last person's email
 * prefilled at checkout and sign-in, their résumé copies, their cached
 * reports, and their purchase proofs (whose credits the next person could
 * spend, beside the buyer's full address). A sign-out pressed on purpose, or
 * an account deletion, now removes every key below, in every open tab; an
 * expired session removes none (the same person comes back to it). Each key
 * is the one its writer uses: a test holds them equal.
 */
export const PERSONAL_LOCAL_KEYS: readonly string[] = [
  "rb_last_email",      // AuthContext, EmailReportCapture: the last address used here
  "scanCreditsEmail",   // use-scan-credits, use-pro-subscription: an address typed at a checkout
  "rb_guard_seen",      // this module: the account guard's last answer
  MEMBER_MARK_KEY,      // this module: a member signed in on this browser (use-product-checkout asks once on it)
  CREDIT_SESSIONS_KEY,  // use-scan-credits: the Stripe session ids of credit purchases made here
  FREELANCE_PURCHASE_KEY, // FreelanceBoost: that this browser bought one
  GOOGLE_TERMS_KEY,     // google-terms: a Google press on a page that showed the Terms (S12-078)
  "rb_recent_searches", "rb_recent_jobs", "rb_viewed_jobs", // Jobs: what this person searched for and opened
  "rb_board_pending_action", // Jobs: a save or alert waiting for a sign-in, which would run in the next person's account
  "rb_board_resume_kept", // fit-check KEPT_RESUME_KEY: the résumé "Keep it for next time" kept in this browser for 7 days
  "rb_saved_jobs_device", // device-saved-jobs DEVICE_SAVED_JOBS_KEY: postings saved on the board while signed out
];
export const PERSONAL_SESSION_KEYS = [
  "rb_resume_text", "rb_linkedin_text", "rb_job_description_text", "rb_multi_column_detected", // use-session-resume
  "rb_resume_for_fit", "rb_scan_industry",  // Index
  "rb_board_resume",                        // Jobs
  "rb_scan_fixes",                          // FreeKeywordResults, GapReport
  "rb_boost_insert",                        // ResumeBuilder's hand-off
  "rb_prestored_resume_session", "rb_checkout_retry", // use-product-checkout
  "rb_jd_handoff",                          // jd-handoff
  "rb_builder_seed",                        // ResumeBuilder: a paid rewrite on its way into the builder
  "rb_pending_report",                      // Index: a report kept across a sign-in
  "rb_gap_fits",                            // gap-report: Account's re-measured fits (S13-093)
  "rb_fit_return", "rb_posting_tailor",     // fit-check: a Check fit answer and a tailor press waiting for a sign-in
] as const;

/** The "signed in from a link" banner, per tab (LinkSignInBanner). */
export const LINK_BANNER_KEY = "rb_link_banner";

/**
 * Session keys named by a prefix, one per row (review of accounts round 3):
 * RowNotes keeps a row's unsaved private notes under `rb:row-notes-draft:<row id>`
 * (recruiter names, what was said). On a shared computer the next person signs
 * in on the same tab: a sign-out removes them like the keys above.
 */
export const PERSONAL_SESSION_PREFIXES: readonly string[] = ["rb:row-notes-draft:"];
const sessionKeysByPrefix = (): string[] => {
  const out: string[] = [];
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && PERSONAL_SESSION_PREFIXES.some((p) => k.startsWith(p))) out.push(k);
    }
  } catch { /* storage blocked: nothing kept */ }
  return out;
};

/** What one tab holds for the person: its session copies and its stash. */
function clearThisTabsPersonalData(): void {
  try { for (const k of PERSONAL_SESSION_KEYS) sessionStorage.removeItem(k); } catch { /* storage blocked: nothing kept */ }
  try { for (const k of sessionKeysByPrefix()) sessionStorage.removeItem(k); } catch { /* storage blocked: nothing kept */ }
  try { sessionStorage.removeItem(LINK_BANNER_KEY); } catch { /* nothing kept */ }
  clearStash();
}

/** keepWork: the person chose to keep the builder and Freelance Boost drafts on this device (S14X-097). */
export function clearPersonalBrowserData(opts?: { keepWork?: boolean }): void {
  try { for (const k of PERSONAL_LOCAL_KEYS) localStorage.removeItem(k); } catch { /* storage blocked: nothing kept */ }
  clearThisTabsPersonalData();
  clearLocalResumeCopies({ keepWork: opts?.keepWork === true });
  clearPendingSignIn();
}

/**
 * WHAT ACCOUNT A HELD HERE, KEPT IN MEMORY WHILE ANOTHER ACCOUNT'S LINK IS
 * HANDED OVER (AUTH-RLS-03). The clear must come before the handover
 * (S14X-099: B never inherits A's data), but a handover that then fails
 * leaves A signed in with nothing: the builder draft that exists nowhere
 * else, the scans, the résumé this tab carried. So the values the clear is
 * about to remove (the personal keys, this tab's session copies and banner,
 * the résumé copies) are read first, and a failed handover that leaves A's
 * session in place puts them back. No new copy is kept anywhere: the
 * snapshot lives in this page's memory for the length of one handover.
 */
type BrowserDataSnapshot = { local: Array<[string, string]>; session: Array<[string, string]> };
function snapshotPersonalBrowserData(): BrowserDataSnapshot {
  const local: Array<[string, string]> = [];
  const session: Array<[string, string]> = [];
  try {
    const exact = new Set<string>([...PERSONAL_LOCAL_KEYS, ...Object.values(LOCAL_RESUME_COPY_KEYS)]);
    const prefixes = Object.values(LOCAL_RESUME_COPY_PREFIXES);
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !(exact.has(k) || prefixes.some((p) => k.startsWith(p)))) continue;
      const v = localStorage.getItem(k);
      if (v !== null) local.push([k, v]);
    }
  } catch { /* storage blocked: nothing to keep, and nothing will be cleared */ }
  try {
    for (const k of [...PERSONAL_SESSION_KEYS, LINK_BANNER_KEY, ...sessionKeysByPrefix()]) {
      const v = sessionStorage.getItem(k);
      if (v !== null) session.push([k, v]);
    }
  } catch { /* storage blocked */ }
  return { local, session };
}
/** Puts back what the snapshot held, never over a value written since. */
function restorePersonalBrowserData(snap: BrowserDataSnapshot): void {
  try { for (const [k, v] of snap.local) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* storage blocked */ }
  try { for (const [k, v] of snap.session) if (sessionStorage.getItem(k) === null) sessionStorage.setItem(k, v); } catch { /* storage blocked */ }
}

/**
 * WHAT A SESSION TURNED AWAY LEFT HERE, AND NOTHING ELSE (review of R1). The
 * person who presses "Not you?" after a link signed them in is NOT that
 * account's owner: their own builder draft, scans and reports stay. Only what
 * the rejected session wrote goes: the address it recorded, the guard's
 * answer for it, the link's parts in the stash, the marker and the banner.
 */
function forgetSessionTraces(): void {
  try { localStorage.removeItem("rb_last_email"); localStorage.removeItem("rb_guard_seen"); } catch { /* storage blocked */ }
  try { sessionStorage.removeItem(LINK_BANNER_KEY); } catch { /* storage blocked */ }
  discardStashedSession();
  clearPendingSignIn();
}

// ── the account guard (auth-signed-in) ──────────────────────────────────────

/**
 * WHAT THE ACCOUNT GUARD SAID ABOUT THIS SESSION. auth-signed-in records the
 * first proof that this account's address is its owner's (a code, a link, a
 * provider), and clears a password someone set on the address before that
 * proof (D15). It is asked once per session (keyed by the token's session_id),
 * never blocks the app, and is awaited only by the password reset, which must
 * not set a new password the guard could then clear. signedOut: the guard
 * had to end every session, this one included (the person signs in again).
 * keysRevoked: the prefixes of the account's API and connector keys made
 * before the proven sign-in, which the guard turned off with the password
 * (S14X-228); empty from a guard that predates it.
 */
export type GuardResult = {
  state: "idle" | "pending" | "done" | "failed";
  proven: boolean;
  passwordCleared: boolean;
  signedOut: boolean;
  reason: string | null;
  status: number | null;
  keysRevoked: string[];
};
export const GUARD_IDLE: GuardResult = { state: "idle", proven: false, passwordCleared: false, signedOut: false, reason: null, status: null, keysRevoked: [] };
const prefixes = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 20) : []);
const GUARD_CACHE_KEY = "rb_guard_seen";
const GUARD_RECHECK_MS = 60 * 60 * 1000;      // a "not proven" answer is asked again after an hour
const GUARD_FAILED_RECHECK_MS = 10 * 60 * 1000; // a failed ask, after ten minutes

/** The key a session is guarded under: its session_id claim, else user and issue time. */
export function guardKey(session: Session | null | undefined): string | null {
  if (!session?.access_token) return null;
  const claims = jwtClaims(session.access_token);
  const sid = typeof claims?.session_id === "string" ? claims.session_id : null;
  if (sid) return sid;
  const uid = session.user?.id ?? (typeof claims?.sub === "string" ? claims.sub : null);
  return uid ? `${uid}:${String(claims?.iat ?? "")}` : null;
}

type GuardCache = GuardResult & { key: string; at: number };
function readGuardCache(key: string, now = Date.now()): GuardCache | null {
  try {
    const c = JSON.parse(localStorage.getItem(GUARD_CACHE_KEY) ?? "null") as GuardCache | null;
    if (!c || c.key !== key || typeof c.at !== "number") return null;
    const r = { ...c, signedOut: c.signedOut === true, keysRevoked: prefixes(c.keysRevoked) };
    if (r.state === "done" && (r.proven || now - r.at < GUARD_RECHECK_MS)) return r;
    if (r.state === "failed" && now - r.at < GUARD_FAILED_RECHECK_MS) return r;
    return null;
  } catch {
    return null;
  }
}
function writeGuardCache(c: GuardCache): void {
  try { localStorage.setItem(GUARD_CACHE_KEY, JSON.stringify(c)); } catch { /* asked again next load */ }
}

/**
 * HOW LONG THE TERMS WRITE WAITS FOR THE GUARD (AR-03). The Google account's
 * Terms record waits for the guard, and a hung auth-signed-in call held it
 * for good. After this long the Terms write goes on without the answer.
 *
 * THE CLOCK IS THE TERMS WRITE'S ALONE. The guard itself is never given up
 * on: auth-signed-in can still be clearing a pre-proof password (it rotates
 * it as this session) when the clock runs out, and its contract is that the
 * site waits for its answer before it lets the person set a password. So
 * ensureGuard settles only with the real answer: the account page's password
 * change and the reset wait for it, a fresh re-ask shares the call still
 * running, and a late answer is kept and cached like any other, with its
 * notices (old password cleared, keys turned off) and its sign-out.
 */
export const GUARD_TIMEOUT_MS = 10_000;

/** The guard's answer, or "timeout" once GUARD_TIMEOUT_MS has passed; the ask itself goes on. */
function guardOrClock(ask: Promise<GuardResult>): Promise<GuardResult | "timeout"> {
  let clock: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<"timeout">((resolve) => {
    clock = setTimeout(() => resolve("timeout"), GUARD_TIMEOUT_MS);
  });
  return Promise.race([ask, timedOut]).finally(() => clearTimeout(clock));
}

async function askGuard(accessToken: string): Promise<GuardResult> {
  try {
    const { data, error } = await supabase.functions.invoke("auth-signed-in", {
      method: "POST",
      body: {},
      // This session's own token, never whatever the client holds by the time the call leaves.
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const d = data as { proven?: unknown; passwordCleared?: unknown; signedOut?: unknown; reason?: unknown; keysRevoked?: unknown } | null;
    if (!error && d && typeof d.proven === "boolean") {
      return { state: "done", proven: d.proven, passwordCleared: d.passwordCleared === true, signedOut: d.signedOut === true, reason: typeof d.reason === "string" ? d.reason : null, status: 200, keysRevoked: prefixes(d.keysRevoked) };
    }
    const ctx = (error as { context?: { status?: number; clone?: () => { json: () => Promise<unknown> } } } | null)?.context;
    let reason: string | null = error ? "error" : "unreadable_answer";
    // A refused proof (409 changed_since_sign_in) can still have cleared the
    // pre-proof password, and the body says so: that is explained like a 200's.
    let passwordCleared = false;
    let signedOut = false;
    let keysRevoked: string[] = [];
    try {
      const body = ctx?.clone ? (await ctx.clone().json()) as { reason?: unknown; error?: unknown; passwordCleared?: unknown; signedOut?: unknown; keysRevoked?: unknown } : null;
      if (typeof body?.reason === "string") reason = body.reason;
      else if (typeof body?.error === "string") reason = body.error;
      passwordCleared = body?.passwordCleared === true;
      signedOut = body?.signedOut === true;
      keysRevoked = prefixes(body?.keysRevoked);
    } catch { /* no body */ }
    return { state: "failed", proven: false, passwordCleared, signedOut, reason, status: typeof ctx?.status === "number" ? ctx.status : null, keysRevoked };
  } catch {
    return { ...GUARD_IDLE, state: "failed", reason: "network" };
  }
}

function tr(key: string, fallback: string, vars?: Record<string, string>): string {
  let s = fallback;
  try { if (i18next.isInitialized) s = i18next.t(key, fallback); } catch { /* the English default */ }
  return vars ? s.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => vars[k] ?? m) : s;
}

// ── a session that arrived in the URL ───────────────────────────────────────

/**
 * WHAT HAPPENED TO A SESSION THE FIRST SCRIPT FOUND IN THE URL (login-CSRF
 * protection). The tokens are first resolved through a client that keeps
 * nothing (src/lib/auth-probe.ts), so the account is the one the auth server
 * names, never the one the token claims. They are adopted without a question
 * only when this browser started a sign-in in the last hour for that same
 * address (the pending marker); otherwise "Is this your account?" asks first,
 * BEFORE any session exists here. A stashed error (an expired link, a
 * cancelled provider) is handed to the sign-in page, or explained where the
 * link landed, once. `email` on a failed or error outcome is the address the
 * pending marker named when the outcome arrived (the marker is spent by it),
 * so the reset page can offer a new link for it.
 *
 * unreachable: the auth server could not be asked about the tokens (a
 * network failure, a timeout, a 5xx). The tokens and the marker are KEPT and
 * the page offers Try again (retryStashedSession): a still-valid session is
 * never thrown away by a blip (second recheck of R1).
 *
 * adoptRetry: the auth server vouched for the tokens, and handing them to the
 * site's client then failed for a network reason (S14X-208). The resolved
 * session is KEPT in memory and Try again hands it over once more: the link
 * was good, so it is never called expired.
 */
export type StashState =
  | { kind: "none" }
  | { kind: "adopting"; next: string | null; type: string | null }
  | { kind: "adopted"; next: string | null; type: string | null }
  | { kind: "interstitial"; email: string; type: string | null }
  | { kind: "unreachable"; next: string | null; type: string | null }
  | { kind: "adoptRetry"; next: string | null; type: string | null; banner: boolean }
  | { kind: "failed"; type: string | null; email?: string | null }
  | { kind: "error"; code: string | null; description: string | null; email?: string | null };

/**
 * An auth answer the next try may pass: unreachable, a 5xx, a 408 or a 429
 * (the rule of src/lib/auth-probe.ts's transientAuthFailure, kept here so the
 * context does not depend on the probe module for it).
 */
function retryable(e: unknown): boolean {
  const status = (e as { status?: unknown } | null)?.status;
  if (typeof status === "number") return status === 0 || status >= 500 || status === 408 || status === 429;
  return /fetch|network|timeout|timed out|load failed|aborted|ECONN|socket/i.test(String((e as { message?: unknown } | null)?.message ?? e));
}

/**
 * What handing a resolved session to the site's client came to (S14X-208):
 * "transient" is a network failure, a 5xx or a throw, after which the same
 * session may well be adopted on a second try; "refused" is a definite answer.
 */
export type AdoptResult = "ok" | "refused" | "transient";

const STASH_MAX_AGE_MS = 60 * 60 * 1000;

function initialStashState(): StashState {
  if (typeof window === "undefined") return { kind: "none" };
  const access = peekStashed("access_token");
  const refresh = peekStashed("refresh_token");
  const at = Number(peekStashed("_at") ?? 0);
  const type = peekStashed("type");
  // A pure read (React may call this twice): what it leaves behind is
  // discarded by the provider's first effect.
  if (access && refresh) {
    if (at && Date.now() - at > STASH_MAX_AGE_MS) return { kind: "none" };
    return { kind: "adopting", next: readPendingSignIn()?.next ?? null, type };
  }
  const code = peekStashed("error_code") ?? peekStashed("error");
  const description = peekStashed("error_description");
  if (code || description) return { kind: "error", code, description, email: readPendingSignIn()?.email ?? null };
  return { kind: "none" };
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  /** `next` is where a confirmation link should land — see safeNextPath. */
  signUp: (email: string, password: string, next?: string) => Promise<{ error: string | null; hasSession?: boolean; existing?: boolean }>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  /**
   * termsShown: the page showed the Terms line above the button, so the
   * account the return brings records that acceptance (S12-078).
   */
  signInWithGoogle: (next?: string, opts?: { termsShown?: boolean }) => Promise<{ error: string | null }>;
  /**
   * This device only unless a scope is named. A deliberate sign-out clears
   * what the person left in this browser; keepLocalWork (a session a link put
   * here, turned away) clears only what that session wrote; keepLocalDrafts
   * (the person chose "keep it on this device") clears everything but the
   * builder and Freelance Boost drafts. This device is signed out even when
   * the auth server cannot be reached, and the person is told (S14X-098).
   */
  signOut: (opts?: { scope?: "local" | "others" | "global"; keepLocalWork?: boolean; keepLocalDrafts?: boolean }) => Promise<void>;
  /** Every device this account is signed in on. */
  signOutEverywhere: (opts?: { keepLocalDrafts?: boolean }) => Promise<void>;
  /** True when a previously-active session disappeared (token expiry/revocation) */
  sessionExpired: boolean;
  /** The account guard's answer for the current session. */
  guardResult: GuardResult;
  /** Ask the account guard about this session (once per session; concurrent callers share one call). */
  ensureGuard: (session?: Session | null, opts?: { fresh?: boolean }) => Promise<GuardResult>;
  /** A password reset is on screen: the guard's "password cleared" notice would only confuse it. */
  setResetUnderway: (on: boolean) => void;
  /**
   * Hand a session resolved by src/lib/auth-probe.ts to the site's client (the
   * person said yes, or started it). A session of ANOTHER account than the one
   * signed in here first clears what that account left in this browser
   * (S14X-099).
   */
  adoptSession: (p: Probed, opts?: { recovery?: boolean; banner?: boolean }) => Promise<AdoptResult>;
  /** A session that arrived in the URL, and what became of it. */
  stashState: StashState;
  /** The sign-in page showed the stash's error or failure: it is not shown again. */
  clearStashOutcome: () => void;
  /** The stashed tokens could not be checked, or their session could not be handed over: try again (both were kept). */
  retryStashedSession: () => void;
  /** The "Is this your account?" prompt's Continue. */
  acceptStashedSession: () => Promise<void>;
  /** The prompt's "Not me": nothing was signed in, and the link's session is ended. */
  rejectStashedSession: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  user: null,
  loading: true,
  signUp: async () => ({ error: "not ready" }),
  signIn: async () => ({ error: "not ready" }),
  signInWithGoogle: async () => ({ error: "not ready" }),
  signOut: async () => {},
  signOutEverywhere: async () => {},
  sessionExpired: false,
  guardResult: GUARD_IDLE,
  ensureGuard: async () => GUARD_IDLE,
  setResetUnderway: () => {},
  adoptSession: async () => "refused",
  stashState: { kind: "none" },
  clearStashOutcome: () => {},
  retryStashedSession: () => {},
  acceptStashedSession: async () => {},
  rejectStashedSession: () => {},
});

function readBanner(): { email: string } | null {
  try {
    const b = JSON.parse(sessionStorage.getItem(LINK_BANNER_KEY) ?? "null") as { email?: unknown } | null;
    return b && typeof b.email === "string" && b.email.includes("@") ? { email: b.email } : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [guardResult, setGuardResult] = useState<GuardResult>(GUARD_IDLE);
  const [stashState, setStashState] = useState<StashState>(initialStashState);
  const [interstitialBusy, setInterstitialBusy] = useState(false);
  const [banner, setBannerState] = useState<{ email: string } | null>(readBanner);
  const userSignedOut = useRef(false);
  const inflight = useRef(new Map<string, Promise<GuardResult>>());
  const currentKey = useRef<string | null>(null);
  const resetUnderway = useRef(false);
  const resolved = useRef<Probed | null>(null);

  const setBanner = useCallback((b: { email: string } | null) => {
    try {
      if (b) sessionStorage.setItem(LINK_BANNER_KEY, JSON.stringify(b));
      else sessionStorage.removeItem(LINK_BANNER_KEY);
    } catch { /* the banner still shows in this page */ }
    setBannerState(b);
  }, []);

  const setResetUnderway = useCallback((on: boolean) => { resetUnderway.current = on; }, []);

  /** The guard ended every session, this one too: leave quietly, keeping the visitor's work. */
  const leaveEndedSession = useCallback(() => {
    userSignedOut.current = true;
    mark(QUIET_SIGN_OUT_MARK_KEY);
    void supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  }, []);

  const ensureGuard = useCallback(async (s?: Session | null, opts?: { fresh?: boolean }): Promise<GuardResult> => {
    const target = s ?? (await supabase.auth.getSession()).data.session;
    const key = guardKey(target);
    if (!target || !key) return GUARD_IDLE;
    const cached = readGuardCache(key);
    if (cached && !(opts?.fresh && cached.state === "failed")) {
      if (currentKey.current === key) setGuardResult(cached);
      return cached;
    }
    const running = inflight.current.get(key);
    if (running) {
      const r = await running;
      if (!(opts?.fresh && r.state === "failed")) return r;
    }
    if (currentKey.current === key) setGuardResult({ ...GUARD_IDLE, state: "pending" });
    const run = askGuard(target.access_token).then((r) => {
      // Kept only while that session is still this tab's: an answer arriving
      // after a sign-out is not left behind for the next person.
      if (currentKey.current === key) writeGuardCache({ ...r, key, at: Date.now() });
      // A failed ask is asked again once its cache window passes; an answer
      // stays this tab's answer for the session (and survives blocked storage).
      if (r.state === "failed") inflight.current.delete(key);
      if (currentKey.current === key) setGuardResult(r);
      // Read when the answer arrives, not when the ask left: a reset screen
      // that mounted meanwhile still silences the notice (live recovery
      // sessions carry amr "otp", so the token cannot say it is a reset).
      const quiet = resetUnderway.current;
      // These notices show wherever the sign-in landed, which may be a page
      // that never loads the auth strings: they are loaded first (lead
      // decision G), and the answer itself is not held back for them.
      if (r.signedOut) {
        if (!quiet) {
          void loadAuthStrings().then(() => {
            toast({
              title: tr("auth.guard.signedOutTitle", "Please sign in again"),
              description: tr("auth.guard.signedOut", "We cleared a password set on this address before you proved you own it, and that signed out every device, this one too."),
            });
          });
        }
        if (currentKey.current === key) leaveEndedSession();
      } else if (r.passwordCleared && !quiet) {
        void loadAuthStrings().then(() => {
          toast({
            title: tr("auth.guard.passwordClearedTitle", "Your old password was cleared"),
            description: tr("auth.guard.passwordCleared", "We cleared a password set on this address before you proved you own it. Set a new one in your account settings if you want one."),
          });
        });
      }
      // The keys go with the password, and are named whatever screen is up.
      if (r.keysRevoked.length) {
        const keys = r.keysRevoked.map((p) => `${p}…`).join(", ");
        void loadAuthStrings().then(() => {
          toast({ description: tr("auth.guard.keysRevoked", "We also turned off the API and connector keys made on this account before you proved the address ({{keys}}). Make a new one in your account if you need it.", { keys }) });
        });
      }
      return r;
    });
    inflight.current.set(key, run);
    return run;
  }, [leaveEndedSession]);

  useEffect(() => {
    // Listener FIRST, then getSession — avoids missing an auth event
    // that fires between the two calls.
    let hadSession = false;
    let heard = false;
    let termsWriting = false;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    // A GOOGLE ACCOUNT RECORDS THE TERMS IT WAS SHOWN (S12-078): a session
    // with no terms_version, after a press that showed the Terms here, gets
    // the acceptance written to its metadata, dated by the press. Best
    // effort: a failure leaves the mark for the next event inside its window.
    const recordTerms = async (terms: { terms_version: string; terms_accepted_at: string }) => {
      if (termsWriting) return;
      termsWriting = true;
      try {
        const res = await supabase.auth.updateUser?.({ data: terms });
        if (res && !res.error) clearTermsShown();
      } catch { /* the mark stays for a retry */ } finally {
        termsWriting = false;
      }
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      heard = true;
      // A session vanishing without THE USER signing out = expiry/revocation.
      // auth-js reports a failed refresh as SIGNED_OUT too, so the event name
      // cannot tell the two apart (platform sweep L3-20: this never fired);
      // the sign-out button sets userSignedOut first, and only that is quiet,
      // in this tab and (through its shared mark) in every other one.
      if (hadSession && !s && !userSignedOut.current && !signOutWasDeliberate()) setSessionExpired(true);
      // Another tab's deliberate sign-out: this tab's own copies go too (S12-181).
      if (hadSession && !s && !userSignedOut.current && markedWithin(SIGN_OUT_MARK_KEY, Date.now())) clearThisTabsPersonalData();
      if (!s) {
        hadSession = false; userSignedOut.current = false; currentKey.current = null; setGuardResult(GUARD_IDLE);
        try { sessionStorage.removeItem(LINK_BANNER_KEY); } catch { /* storage blocked */ }
        setBannerState(null);
      }
      if (s) {
        hadSession = true;
        setSessionExpired(false);
        try { if (s.user?.email) localStorage.setItem("rb_last_email", s.user.email); } catch { /* storage blocked */ }
        // A member signed in on this browser: the checkout's "Have Pro? Sign
        // in first" question keys on this, whenever and wherever the session
        // later ends. Only a deliberate sign-out removes it.
        mark(MEMBER_MARK_KEY);
        const key = guardKey(s);
        if (key !== currentKey.current) { currentKey.current = key; setGuardResult(readGuardCache(key ?? "") ?? GUARD_IDLE); }
        // Outside the callback: auth-js holds its lock while it notifies, and
        // a function call reads the session through that same lock.
        if (typeof s.user?.user_metadata?.terms_version === "string" && s.user.user_metadata.terms_version) clearTermsShown();
        // THE TERMS WAIT FOR THE GUARD. The write is a user_modified entry in
        // the auth log, and the guard refuses to record this sign-in's proof
        // (changed_since_sign_in) when the account changed since it, so written
        // alongside the guard it usually cost the new account its proof. Read
        // when the guard has answered: an earlier event may have written them,
        // or this session may have ended. A guard that has not answered within
        // GUARD_TIMEOUT_MS no longer holds them (AR-03); the guard's own ask
        // runs on, and whoever needs its answer still waits for it.
        const timer = setTimeout(() => {
          timers.delete(timer);
          void guardOrClock(ensureGuard(s)).catch(() => undefined).then(() => {
            if (currentKey.current !== key) return;
            const terms = termsToRecord(s.user);
            if (terms) void recordTerms(terms);
          });
        }, 0);
        timers.add(timer);
      }
      setSession(s);
      setLoading(false);
    });
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      // An event that arrived meanwhile (a session adopted from the URL, a
      // sign-in) is newer than this read: it is not overwritten.
      if (!heard) setSession(s);
      setLoading(false);
    });
    return () => {
      subscription.unsubscribe();
      for (const timer of timers) clearTimeout(timer);
    };
  }, [ensureGuard]);

  // Another tab's deliberate sign-out, heard through the shared mark even
  // when this tab held no session (S12-181): its personal copies go too.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SIGN_OUT_MARK_KEY && e.newValue) clearThisTabsPersonalData();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // What the first read left in the stash and will never use: an error it has
  // now taken, or tokens too old to adopt. An error that landed anywhere but
  // the sign-in page is explained where it landed, once (S12-182).
  useEffect(() => {
    if (stashState.kind === "error" || (stashState.kind === "none" && peekStashed("access_token"))) discardStashedSession();
    // A return that failed (a cancelled or refused provider sign-in) spends
    // the marker that was waiting for it (lead decision E).
    if (stashState.kind === "error") clearPendingSignIn();
    if (stashState.kind === "error" && window.location.pathname.replace(/\/+$/, "") !== "/auth") {
      // The auth strings load lazily and this notice shows on pages that
      // never load them: they are in before it is worded.
      void loadAuthStrings().then(() => {
        toast({
          title: tr("auth.return.failed", "Sign-in didn't finish. Please try again."),
          description: tr("auth.confirm.expired", "This link has expired or was already used. Sign in again to get a new one."),
        });
      });
      setStashState({ kind: "none" });
    }
    // Once, for the read the provider started with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Hand a resolved session to the site's own client. ANOTHER ACCOUNT'S LINK
   * (S14X-099): when this browser holds a session of a different account, what
   * that account left here goes first, as its deliberate sign-out would clear
   * it (in every tab, through the mark), so the new account never inherits
   * the first one's credits, addresses or résumé copies. The same account
   * clears nothing.
   *
   * A HANDOVER THAT FAILS GIVES THE FIRST ACCOUNT ITS WORK BACK (AUTH-RLS-03).
   * What the clear removes is read into memory first; when the handover then
   * comes back transient or refused and this browser's session still names
   * the first account, it is put back and the sign-out mark is withdrawn, so
   * the first account carries on as it was. If the first session went too,
   * nothing is put back: no account is signed in to own it.
   */
  const adoptSession = useCallback(async (p: Probed, opts?: { recovery?: boolean; banner?: boolean }): Promise<AdoptResult> => {
    if (opts?.recovery) resetUnderway.current = true;
    let first: { user: User; data: BrowserDataSnapshot; mark: string | null } | null = null;
    const giveBack = async (): Promise<void> => {
      if (!first) return;
      const held = first;
      first = null;
      let still: User | null = null;
      try { still = (await supabase.auth.getSession())?.data?.session?.user ?? null; } catch { /* nothing readable: put nothing back */ }
      if (!still || still.id !== held.user.id) return;
      restorePersonalBrowserData(held.data);
      try { if (held.mark !== null && localStorage.getItem(SIGN_OUT_MARK_KEY) === held.mark) localStorage.removeItem(SIGN_OUT_MARK_KEY); } catch { /* storage blocked */ }
    };
    try {
      let here: User | null = null;
      try { here = (await supabase.auth.getSession())?.data?.session?.user ?? null; } catch { /* nothing readable here */ }
      const id = p.session.user?.id;
      if (here && (id ? here.id !== id : (here.email ?? "").toLowerCase() !== p.email)) {
        const data = snapshotPersonalBrowserData();
        mark(SIGN_OUT_MARK_KEY);
        let marked: string | null = null;
        try { marked = localStorage.getItem(SIGN_OUT_MARK_KEY); } catch { /* storage blocked */ }
        first = { user: here, data, mark: marked };
        clearPersonalBrowserData();
      }
      const { error } = await supabase.auth.setSession({ access_token: p.session.access_token, refresh_token: p.session.refresh_token });
      // A blip after the link was verified is not an expired link (S14X-208).
      if (error) {
        await giveBack();
        return retryable(error) ? "transient" : "refused";
      }
      if (opts?.banner) setBanner({ email: p.email });
      return "ok";
    } catch {
      await giveBack();
      return "transient";
    }
  }, [setBanner]);

  // A session the first script found in the URL: resolved first, then adopted
  // only when this browser started a sign-in for that same address. The
  // tokens stay in the stash until the auth server gives a definite answer:
  // one it could not give (unreachable, a 5xx, a timeout) keeps them and the
  // marker, and the page offers Try again (second recheck of R1).
  const adoptStarted = useRef(false);
  useEffect(() => {
    if (stashState.kind !== "adopting" || adoptStarted.current) return;
    adoptStarted.current = true;
    const access = peekStashed("access_token");
    const refresh = peekStashed("refresh_token");
    const { type, next: stashNext } = stashState;
    if (!access || !refresh) { discardStashedSession(); setStashState({ kind: "failed", type, email: readPendingSignIn()?.email ?? null }); return; }
    void (async () => {
      const r = await resolveTokens(access, refresh);
      if ("error" in r && r.transient) { setStashState({ kind: "unreachable", next: stashNext, type }); return; }
      discardStashedSession();
      // A return the auth server refused spends the marker that waited for it.
      if ("error" in r) {
        const email = readPendingSignIn()?.email ?? null;
        clearPendingSignIn();
        setStashState({ kind: "failed", type, email });
        return;
      }
      const pending = readPendingSignIn();
      if (!pendingMatches(pending, r.email)) {
        resolved.current = r;
        setStashState({ kind: "interstitial", email: r.email, type });
        return;
      }
      clearPendingSignIn();
      // A session adopted under a marker that could not name the address (a
      // provider press) ALWAYS shows the address until dismissed, whatever
      // the link type says or does not say: a crafted token pair carries no
      // type at all (lead decision E).
      const banner = !pending?.email;
      const res = await adoptSession(r, { recovery: type === "recovery", banner });
      if (res === "transient") { resolved.current = r; setStashState({ kind: "adoptRetry", next: pending?.next ?? null, type, banner }); return; }
      setStashState(res === "ok" ? { kind: "adopted", next: pending?.next ?? null, type } : { kind: "failed", type });
    })();
  }, [stashState, adoptSession]);

  const acceptStashedSession = useCallback(async () => {
    if (stashState.kind !== "interstitial") return;
    const { type } = stashState;
    const r = resolved.current;
    resolved.current = null;
    discardStashedSession();
    if (!r) { setStashState({ kind: "failed", type }); return; }
    setInterstitialBusy(true);
    try {
      const res = await adoptSession(r, { recovery: type === "recovery" });
      if (res === "transient") { resolved.current = r; setStashState({ kind: "adoptRetry", next: null, type, banner: false }); return; }
      setStashState(res === "ok" ? { kind: "adopted", next: null, type } : { kind: "failed", type });
    } finally {
      setInterstitialBusy(false);
    }
  }, [stashState, adoptSession]);

  const rejectStashedSession = useCallback(() => {
    void revoke(resolved.current?.session);
    resolved.current = null;
    discardStashedSession();
    // "Not me": whatever sign-in this browser had pending is not this one, and is over.
    clearPendingSignIn();
    setStashState({ kind: "none" });
  }, []);

  const clearStashOutcome = useCallback(() => {
    setStashState((s) => (s.kind === "error" || s.kind === "failed" ? { kind: "none" } : s));
  }, []);

  const retryStashedSession = useCallback(() => {
    if (stashState.kind === "unreachable") {
      adoptStarted.current = false;
      setStashState({ kind: "adopting", next: stashState.next, type: stashState.type });
      return;
    }
    if (stashState.kind !== "adoptRetry") return;
    // The session the auth server vouched for, handed over once more.
    const { next, type, banner: withBanner } = stashState;
    const r = resolved.current;
    if (!r) { setStashState({ kind: "failed", type }); return; }
    adoptStarted.current = true;
    setStashState({ kind: "adopting", next, type });
    void adoptSession(r, { recovery: type === "recovery", banner: withBanner }).then((res) => {
      if (res === "transient") { setStashState({ kind: "adoptRetry", next, type, banner: withBanner }); return; }
      resolved.current = null;
      setStashState(res === "ok" ? { kind: "adopted", next, type } : { kind: "failed", type });
    });
  }, [stashState, adoptSession]);

  const signUp = async (email: string, password: string, next?: string) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: confirmRedirect(next), data: termsAcceptance() },
    });
    // With "Confirm email" on, the auth server answers an existing address
    // with a user that has no identities and no session, instead of an error.
    const user = (data as { user?: { identities?: unknown[] } | null } | null)?.user;
    const existing = !error && !!user && Array.isArray(user.identities) && user.identities.length === 0;
    return { error: error?.message ?? null, hasSession: !!(data as { session?: unknown } | null)?.session, existing };
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error?.message ?? null };
  };

  const signInWithGoogle = async (next?: string, opts?: { termsShown?: boolean }) => {
    if (opts?.termsShown) noteTermsShown();
    // The return is accepted without a question only because this browser
    // started it: the marker first, then the broker. A provider marker lives
    // ten minutes, is spent by any return, and what it adopts carries the
    // "Signed in as" banner (lead decision E).
    setPendingSignIn(next, undefined, null, { provider: true });
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: `${window.location.origin}/auth?mode=return`,
    });
    // A pop-up sign-in (the editor preview) set the session itself, checked
    // against its own state value; the marker has nothing left to protect.
    if (!(result as { redirected?: boolean }).redirected) clearPendingSignIn();
    return { error: result.error?.message ?? null };
  };

  /**
   * SIGNED OUT HERE EVEN WHEN THE SERVER DID NOT HEAR IT (S14X-098). auth-js
   * keeps the stored session when /logout fails with anything but a
   * 401/403/404 (a 503, a dropped connection) and fires no SIGNED_OUT, so the
   * page used to move on as if signed out while the session stayed. A failed
   * call is followed by removing this device's stored session through the
   * client's own storage, and a local sign-out that then has no token to send
   * and only clears. Answers whether the server heard it.
   */
  const endHere = async (scope: "local" | "global"): Promise<boolean> => {
    try {
      const r = await supabase.auth.signOut({ scope });
      if (!r?.error) return true;
    } catch { /* read as an error answer */ }
    try {
      const a = supabase.auth as unknown as { storage?: { removeItem?: (k: string) => unknown }; storageKey?: string };
      if (a.storageKey) await a.storage?.removeItem?.(a.storageKey);
    } catch { /* storage blocked: the local sign-out below still ends it */ }
    try { await supabase.auth.signOut({ scope: "local" }); } catch { /* nothing left to end */ }
    return false;
  };

  /** The notice for a sign-out the server did not hear; "everywhere" can be asked again with the old token, held in memory only. */
  const tellNotHeard = (scope: "local" | "global", token: string | null) => {
    void loadAuthStrings().then(() => {
      const everywhere = scope === "global";
      toast({
        title: tr("auth.signOut.offlineTitle", "Signed out on this device"),
        description: everywhere
          ? tr("auth.signOut.offlineEverywhere", "You're signed out on this device, but we couldn't reach the server, so your other devices may still be signed in.")
          : tr("auth.signOut.offlineHere", "You're signed out on this device, but we couldn't reach the server to end the session there too."),
        ...(everywhere && token ? { action: { label: tr("auth.signOut.retry", "Try again"), onClick: () => { void endEverywhere(token); } } } : {}),
      });
    });
  };

  const endEverywhere = async (token: string) => {
    let status = 0;
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/logout?scope=global`, {
        method: "POST",
        headers: { apikey: String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ""), Authorization: `Bearer ${token}` },
      });
      status = res.status;
    } catch { /* unreachable again */ }
    if (status >= 200 && status < 300) toast({ description: tr("auth.signOut.everywhereDone", "You're signed out on every device.") });
    else if (retryable({ status })) tellNotHeard("global", token);
    else toast({ description: tr("auth.signOut.signInAgain", "We couldn't sign out your other devices from here. Sign in again and choose Sign out everywhere.") });
  };

  const signOut = async (opts?: { scope?: "local" | "others" | "global"; keepLocalWork?: boolean; keepLocalDrafts?: boolean }) => {
    const scope = opts?.scope ?? "local";
    if (scope === "others") {
      // Not a sign-out of this device: nothing here is cleared.
      await supabase.auth.signOut({ scope });
      return;
    }
    userSignedOut.current = true;
    // A guard answer still in flight for this session is no longer kept.
    currentKey.current = null;
    if (opts?.keepLocalWork) {
      mark(QUIET_SIGN_OUT_MARK_KEY);
      forgetSessionTraces();
      try {
        await endHere("local");
      } finally {
        forgetSessionTraces();
        setStashState({ kind: "none" });
        setBanner(null);
      }
      return;
    }
    const token = scope === "global" ? session?.access_token ?? null : null;
    const keepWork = opts?.keepLocalDrafts === true;
    mark(SIGN_OUT_MARK_KEY);
    clearPersonalBrowserData({ keepWork });
    let heard = true;
    try {
      heard = await endHere(scope);
    } finally {
      // The SIGNED_OUT listener runs inside that call; clear once more after it.
      clearPersonalBrowserData({ keepWork });
      setStashState({ kind: "none" });
      setBanner(null);
    }
    if (!heard) tellNotHeard(scope, token);
  };

  const signOutEverywhere = (opts?: { keepLocalDrafts?: boolean }) => signOut({ scope: "global", keepLocalDrafts: opts?.keepLocalDrafts });

  return (
    <AuthContext.Provider value={{
      session, user: session?.user ?? null, loading, signUp, signIn, signInWithGoogle, signOut, signOutEverywhere,
      sessionExpired, guardResult, ensureGuard, setResetUnderway, adoptSession, stashState, clearStashOutcome,
      retryStashedSession, acceptStashedSession, rejectStashedSession,
    }}>
      {children}
      {stashState.kind === "interstitial" && (
        <SignedInAsInterstitial
          email={stashState.email}
          busy={interstitialBusy}
          onContinue={() => { void acceptStashedSession(); }}
          onCancel={rejectStashedSession}
        />
      )}
      {banner && session && stashState.kind !== "interstitial" && (
        <LinkSignInBanner
          email={banner.email}
          onDismiss={() => setBanner(null)}
          onNotYou={() => { void signOut({ keepLocalWork: true }); }}
        />
      )}
    </AuthContext.Provider>
  );
}

// The auth mail's language and the confirm link (S12-180), kept in their own
// module for the account page's security card (S14X-236).
// eslint-disable-next-line react-refresh/only-export-components
export { MAIL_LANGUAGES, confirmRedirect, mailLanguageParam } from "@/i18n/auth/mail-language";

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
