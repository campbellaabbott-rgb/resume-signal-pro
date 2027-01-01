/**
 * SIGN-IN AND SESSIONS (S12-060, S12-137; plan CP-007, CP-012, CP-H).
 *
 * WHAT WAS WRONG. With sign-ups confirmed automatically, an email change took
 * effect the moment it was typed, with no password and no second entry, while
 * the page said "check BOTH inboxes". A typo renamed the account away from its
 * purchases, and an unattended session could hand the account to anyone. The
 * password change asked for nothing either.
 *
 * WHAT HOLDS NOW.
 *   - Changing the password asks for the current password, or for the code in
 *     a password-reset email to the account's address (S14X-087). The AUTH
 *     SERVER checks that code (verifyOtp, type recovery): the old way mailed a
 *     reauthentication code and sent it along as a nonce the server checks
 *     only for sessions over a day old, so any text passed. The email names
 *     the reader's language (S14X-236). Either way the change waits for the
 *     account guard first (AuthContext.ensureGuard), so a guard clearing a
 *     pre-proof password can never land after the new one.
 *   - Changing the address is offered only once the auth server confirms
 *     address changes (mailer_autoconfirm false, read from /auth/v1/settings):
 *     then it asks for the current password and the new address twice, and
 *     says, truthfully, that both addresses must confirm. While the server
 *     still confirms on its own it is not offered, and the card says how to
 *     get the address changed.
 *   - Sign out everywhere (this device's Sign out is at the top of Settings), asking first when the builder
 *     or Freelance Boost holds work kept only in this browser (S14X-097).
 *   - How the address was proven, and when (Account UX spec 6): the account
 *     read (get-account-data) says it, from the sign-in that proved it; an
 *     unproven address is said to be unproven.
 * Every string goes through t(key, English default).
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { LogOut, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AUTH_SUPPORT_EMAIL, MIN_PASSWORD_LENGTH } from "@/config/auth-providers";
import { setPendingSignIn } from "@/lib/auth-fragment";
import { useAuthStrings } from "@/i18n/auth/load";
import { confirmRedirect, mailLanguageParam } from "@/i18n/auth/mail-language";
import { SignOutChoice } from "@/components/auth/SignOutChoice";
import { explainAuthError } from "@/components/auth/shared";
import { CardBoundary } from "@/components/account-settings/CardBoundary";
import { failureOf, failureText, withTimeout } from "@/lib/settings-call";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * True only when the auth server itself says it no longer confirms addresses
 * on its own. Any failure to read it is false: the change stays hidden.
 */
export function useAddressChangeConfirmed(): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    const base = String(import.meta.env.VITE_SUPABASE_URL ?? "").replace(/\/+$/, "");
    const key = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "");
    if (!base) { setOn(false); return; }
    withTimeout(fetch(`${base}/auth/v1/settings`, { headers: key ? { apikey: key } : {} }))
      .then((r) => (r.ok ? r.json() : null))
      .then((s: { mailer_autoconfirm?: unknown } | null) => { if (live) setOn(s?.mailer_autoconfirm === false); })
      .catch(() => { if (live) setOn(false); });
    return () => { live = false; };
  }, []);
  return on;
}

type Msg = { ok: boolean; text: string } | null;

/** How the account's address was proven, and when (get-account-data's mailboxProof). */
export type MailboxProofSummary = { how: "code" | "link" | "reset" | "provider" | "confirmation"; at: string | null };

type SecurityCardProps = {
  /** get-account-data's mailboxProven; undefined while the account read is not in. */
  proven?: boolean;
  proof?: MailboxProofSummary | null;
  /**
   * What the account page still owes the server (the tracker deletes waiting
   * out their Undo window), sent before "Sign out everywhere" ends this
   * session too (debug D3; the page's own Sign out already did, L2).
   */
  beforeSignOut?: () => Promise<unknown> | unknown;
};

/** The proof line, or null when the account read has not said. */
export function proofLine(
  t: (key: string, fallback: string, vars?: Record<string, unknown>) => string,
  proven: boolean | undefined,
  proof: MailboxProofSummary | null | undefined,
  locale?: string,
): string | null {
  if (proven === false) return t("accountSettings.unproven", "Your address isn't proven yet, so purchases made under it without signing in don't show on this page.");
  if (proven !== true || !proof) return null;
  const how = {
    code: t("accountSettings.provenHow.code", "by a code we emailed to it"),
    link: t("accountSettings.provenHow.link", "by a link we emailed to it"),
    reset: t("accountSettings.provenHow.reset", "by a password-reset email we sent to it"),
    provider: t("accountSettings.provenHow.provider", "by a Google or Apple sign-in that verified it"),
    confirmation: t("accountSettings.provenHow.confirmation", "by confirming the email we sent to it"),
  }[proof.how];
  if (!how) return null;
  const at = proof.at ? new Date(proof.at) : null;
  return at && Number.isFinite(at.getTime())
    ? t("accountSettings.provenOn", "Your address was proven {{how}} on {{date}}.", { how, date: at.toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" }) })
    : t("accountSettings.proven", "Your address was proven {{how}}.", { how });
}

/** The card in its own error boundary: a throw shows this card's Try again, never a blank page. */
export function SecurityCard(props: SecurityCardProps = {}) {
  return <CardBoundary name="security"><SecurityCardBody {...props} /></CardBoundary>;
}

/**
 * THE AUTH SERVER'S OWN WORDS ARE NEVER SHOWN (2026-12-19). A refused change
 * printed error.message, English in every language ("New password should be
 * different from the old password."). It now says the sentence the sign-in
 * page says for the same refusal, a timeout or a rate limit as itself.
 */
export function securityErrorText(t: (k: string, d: string, v?: Record<string, unknown>) => string, e: unknown, kind: "password" | "email"): string {
  const f = failureOf(e);
  if (f !== "refused") return failureText(t, f, "");
  const m = String((e as { message?: unknown } | null)?.message ?? "");
  if (kind === "email" && /already|registered|exists/i.test(m)) {
    return t("settingsCards.security.emailTaken", "We couldn't change to that address. If it already has an account here, sign in to that account instead.");
  }
  if (kind === "email") return t("settingsCards.security.emailFailed", "Your address was not changed. Try again in a minute.");
  return explainAuthError((k, d, v) => t(k, d, v), m);
}

function SecurityCardBody({ proven, proof, beforeSignOut }: SecurityCardProps) {
  const { t, i18n } = useTranslation();
  // One change at a time, even between a press and the re-render that disables the button.
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useAuthStrings();
  const { user, session, ensureGuard } = useAuth();
  const addressChangeOn = useAddressChangeConfirmed();

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [codeAsked, setCodeAsked] = useState(false);
  const [code, setCode] = useState("");
  const [pwMsg, setPwMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  const [emailCurrent, setEmailCurrent] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newEmail2, setNewEmail2] = useState("");
  const [emailMsg, setEmailMsg] = useState<Msg>(null);

  /** The current password is right: asked of the auth server, never assumed. */
  const passwordIsRight = async (password: string): Promise<boolean> => {
    const email = user?.email ?? "";
    if (!email || !password) return false;
    const { error } = await withTimeout(supabase.auth.signInWithPassword({ email, password }));
    if (error && failureOf(error) !== "refused") throw error;
    return !error;
  };

  /** The code comes in a password-reset email, written in the reader's language; its link also works, on the sign-in page. */
  // One ask at a time (debug2): a double tap sent two reset emails, and the
  // second's rate limit replaced "a code is on its way" for a mail that went.
  const asking = useRef(false);
  const [askBusy, setAskBusy] = useState(false);
  const askForCode = async () => {
    if (asking.current) return;
    asking.current = true;
    setAskBusy(true);
    try { await askForCodeOnce(); } finally { asking.current = false; if (mounted.current) setAskBusy(false); }
  };
  const askForCodeOnce = async () => {
    const say = (m: { ok: boolean; text: string } | null) => { if (mounted.current) setPwMsg(m); };
    setPwMsg(null);
    const email = user?.email ?? "";
    let failed = !email;
    if (email) {
      // This browser asked: the email's link, if pressed instead, is adopted without a question.
      setPendingSignIn("/account", undefined, email);
      try {
        const { error } = await withTimeout(supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth?mode=reset${mailLanguageParam()}` }));
        if (error && failureOf(error) === "rateLimited") { say({ ok: false, text: failureText(t, "rateLimited", "") }); return; }
        failed = !!error;
      } catch (e) {
        if (failureOf(e) === "timeout") { say({ ok: false, text: failureText(t, "timeout", "") }); return; }
        failed = true;
      }
    }
    if (failed) { say({ ok: false, text: t("auth.security.codeFailed", "We couldn't ask for a code right now. Try again in a minute.") }); return; }
    if (!mounted.current) return;
    setCodeAsked(true);
    say({ ok: true, text: t("auth.security.codeOnItsWay", "If your address can receive mail, a password-reset email with a 6-digit code is on its way to {{email}}. Enter the code here.", { email }) });
  };

  /**
   * The code, checked by the auth server: a wrong one changes nothing. Its
   * session (this account's, fresh from the mailbox) then waits for the
   * account guard, as the reset page's does, and only a proven answer, or the
   * auth log's unconfirmed one (nothing was cleared then, or ever will be),
   * goes on to the change. Answers the message to show, or null to go on.
   */
  const proveByCode = async (email: string): Promise<Msg> => {
    let fresh: Parameters<typeof ensureGuard>[0] = null;
    try {
      const { data, error } = await withTimeout(supabase.auth.verifyOtp({ email, token: code.trim(), type: "recovery" }));
      if (error && failureOf(error) !== "refused") return { ok: false, text: failureText(t, failureOf(error), "") };
      if (!error) fresh = data?.session ?? null;
    } catch { /* read as a refusal */ }
    if (!fresh) return { ok: false, text: t("auth.security.codeRefused", "That code didn't work, so your password was not changed. Check it, or ask for a new one.") };
    const g = await ensureGuard(fresh);
    if (g.signedOut) return { ok: false, text: t("auth.security.signedOut", "For your security every device was signed out, this one too. Reset your password from the sign-in page to finish.") };
    if (g.state === "done" && g.proven) return null;
    if (g.state === "failed" && g.status === 409 && g.reason === "audit_unconfirmed") return null;
    if (g.state === "failed" && g.status !== 409) return { ok: false, text: t("auth.security.guardBlocked", "We couldn't confirm your address just now, so your password was not changed. Try again in a few minutes.") };
    return { ok: false, text: t("auth.security.guardRefused", "We couldn't confirm your address with that code, so your password was not changed. Ask for a new code.") };
  };

  const changePassword = async (e?: FormEvent) => {
    e?.preventDefault();
    if (inFlight.current) return;
    setPwMsg(null);
    if (next.length < MIN_PASSWORD_LENGTH) { setPwMsg({ ok: false, text: t("accountSettings.pwTooShort", "A new password needs at least {{n}} characters.", { n: MIN_PASSWORD_LENGTH }) }); return; }
    if (!current && !code.trim()) { setPwMsg({ ok: false, text: t("accountSettings.pwNeedsProof", "Enter your current password, or ask for a confirmation code.") }); return; }
    inFlight.current = true;
    setBusy(true);
    try {
      if (current) {
        // The account guard answers first: a password set before the address
        // was proven is cleared by it, and must never clear this one.
        await ensureGuard(session);
        if (!(await passwordIsRight(current))) {
          setPwMsg({ ok: false, text: t("accountSettings.pwWrong", "That isn't your current password.") });
          return;
        }
      } else {
        const refused = await proveByCode(user?.email ?? "");
        if (refused) { setPwMsg(refused); return; }
      }
      const { error } = await withTimeout(supabase.auth.updateUser({ password: next }));
      if (!mounted.current) return;
      if (error) { setPwMsg({ ok: false, text: securityErrorText(t, error, "password") }); return; }
      setCurrent(""); setNext(""); setCode(""); setCodeAsked(false);
      setPwMsg({ ok: true, text: `${t("accountSettings.pwChanged", "Password changed.")} ${t("settingsCards.security.pwChangedElsewhere", "Signed in somewhere you don't recognize? Use Sign out everywhere below.")}` });
    } catch (err) {
      if (mounted.current) setPwMsg({ ok: false, text: securityErrorText(t, err, "password") });
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const changeEmail = async (e?: FormEvent) => {
    e?.preventDefault();
    if (inFlight.current) return;
    setEmailMsg(null);
    const a = newEmail.trim().toLowerCase();
    if (!EMAIL_RE.test(a)) { setEmailMsg({ ok: false, text: t("accountSettings.emailInvalid", "Enter a valid new address.") }); return; }
    if (a !== newEmail2.trim().toLowerCase()) { setEmailMsg({ ok: false, text: t("accountSettings.emailMismatch", "The two addresses don't match.") }); return; }
    inFlight.current = true;
    setBusy(true);
    try {
      if (!(await passwordIsRight(emailCurrent))) { setEmailMsg({ ok: false, text: t("accountSettings.pwWrong", "That isn't your current password.") }); return; }
      // The confirmation emails name the reader's language (S14X-236).
      const { error } = await withTimeout(supabase.auth.updateUser({ email: a }, { emailRedirectTo: confirmRedirect("/account") }));
      if (!mounted.current) return;
      if (error) { setEmailMsg({ ok: false, text: securityErrorText(t, error, "email") }); return; }
      setEmailCurrent(""); setNewEmail(""); setNewEmail2("");
      setEmailMsg({ ok: true, text: t("accountSettings.emailConfirmBoth", "Nothing has changed yet: we've asked both your current and your new address to confirm. Your address changes once both are confirmed.") });
    } catch (err) {
      if (mounted.current) setEmailMsg({ ok: false, text: securityErrorText(t, err, "email") });
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const input = "flex-1 min-w-0 px-3 py-2 rounded-lg bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 coarse:text-base";
  const button = "shrink-0 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 disabled:opacity-50 transition-colors";

  return (
    <div className="rounded-2xl border border-border bg-card p-5 mb-6 scroll-mt-28" id="security" data-security-card>
      <div className="flex items-center gap-2 mb-3">
        <ShieldCheck className="w-4 h-4 text-primary" />
        <h2 className="font-semibold text-foreground text-sm">{t("accountSettings.title", "Sign-in and security")}</h2>
      </div>
      {(() => {
        const line = proofLine((k, d, v) => t(k, d, v), proven, proof, i18n.language);
        return line ? <p className="text-xs text-muted-foreground mb-3" data-proof-line={proven ? (proof?.how ?? "") : "unproven"}>{line}</p> : null;
      })()}

      <div className="grid sm:grid-cols-2 gap-5 mb-4">
        <div>
          <p className="text-xs font-medium text-foreground mb-1">{t("accountSettings.pwTitle", "Change password")}</p>
          <form className="space-y-2" onSubmit={(e) => void changePassword(e)} noValidate data-password-form>
            <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)}
              placeholder={t("accountSettings.pwCurrent", "Current password")} aria-label={t("accountSettings.pwCurrent", "Current password")} className={`${input} w-full`} />
            {!current && (
              codeAsked ? (
                <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)}
                  placeholder={t("auth.security.codeField", "Code from the password-reset email")} aria-label={t("auth.security.codeField", "Code from the password-reset email")} className={`${input} w-full`} />
              ) : (
                <button type="button" onClick={() => void askForCode()} disabled={askBusy} aria-busy={askBusy || undefined} className="text-xs text-primary hover:underline disabled:opacity-60">
                  {t("auth.security.askCode", "No password yet, or forgotten it? Email me a code instead")}
                </button>
              )
            )}
            <div className="flex gap-2">
              <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)}
                placeholder={t("accountSettings.pwNew", "New password ({{n}}+ characters)", { n: MIN_PASSWORD_LENGTH })} aria-label={t("accountSettings.pwNewLabel", "New password")} className={input} />
              <button type="submit" disabled={busy || !next} className={button}>{t("accountSettings.update", "Update")}</button>
            </div>
          </form>
          {pwMsg && <p className={`text-xs mt-2 ${pwMsg.ok ? "text-success" : "text-destructive"}`} role="status" data-pw-msg={pwMsg.ok ? "ok" : "failed"}>{pwMsg.text}</p>}
        </div>

        <div>
          <p className="text-xs font-medium text-foreground mb-1">{t("accountSettings.emailTitle", "Change sign-in address")}</p>
          {addressChangeOn ? (
            <form className="space-y-2" data-email-change onSubmit={(e) => void changeEmail(e)} noValidate>
              <input type="password" autoComplete="current-password" value={emailCurrent} onChange={(e) => setEmailCurrent(e.target.value)}
                placeholder={t("accountSettings.pwCurrent", "Current password")} aria-label={t("accountSettings.emailPwLabel", "Current password, to change your address")} className={`${input} w-full`} />
              <input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder={t("accountSettings.emailNew", "New address")} aria-label={t("accountSettings.emailNew", "New address")} className={`${input} w-full`} />
              <div className="flex gap-2">
                <input type="email" value={newEmail2} onChange={(e) => setNewEmail2(e.target.value)} placeholder={t("accountSettings.emailNewAgain", "New address again")} aria-label={t("accountSettings.emailNewAgain", "New address again")} className={input} />
                <button type="submit" disabled={busy || !newEmail || !emailCurrent} className={button}>{t("accountSettings.update", "Update")}</button>
              </div>
              <p className="text-xs text-muted-foreground">{t("accountSettings.emailNote", "Purchases made under your current address stay with that address until the new one is confirmed and proven.")}</p>
            </form>
          ) : (
            <p className="text-xs text-muted-foreground" data-email-change-hidden>
              {addressChangeOn === null
                ? "…"
                : t("accountSettings.emailNotYet", "Changing your sign-in address needs both addresses to confirm, which this site can't ask for yet. Write to {{support}} from your current address and we'll change it for you.", { support: AUTH_SUPPORT_EMAIL })}
            </p>
          )}
          {emailMsg && <p className={`text-xs mt-2 ${emailMsg.ok ? "text-success" : "text-destructive"}`} role="status">{emailMsg.text}</p>}
        </div>
      </div>

      {/* One Sign out in Settings (acct round 8): this device's is the one at
          the top of the view, beside "Signed in as". Only "everywhere" is here. */}
      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-border/60">
        <SignOutChoice everywhere beforeSignOut={beforeSignOut} className="inline-flex min-h-11 items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:text-foreground">
          <LogOut className="w-3.5 h-3.5" />
          {t("accountSettings.signOutEverywhere", "Sign out everywhere")}
        </SignOutChoice>
      </div>
    </div>
  );
}
