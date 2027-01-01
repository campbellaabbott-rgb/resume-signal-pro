/**
 * PASSWORD RECOVERY (register CP-001, critical), BEHIND RECOVERY_LIVE.
 *
 * request -> code (or the emailed link) -> checking -> password -> done.
 *
 * THE ACCOUNT GUARD IS AWAITED BEFORE THE PASSWORD FORM EXISTS. A recovery
 * proves the mailbox, and the guard (auth-signed-in) answers that proof by
 * clearing any password set on the address before it was proven (D15). Were
 * the new password saved while the guard was still working, the guard could
 * clear the very password the person just chose and lock them out again. So
 * the form appears only after the guard answered "proven", and the save asks
 * once more (the same single call) before it writes. Then every other device
 * is signed out.
 *
 * "On its way" shows only once the auth server accepted the request; any
 * refusal is said on the request step, with the support address (review of
 * R1, decision 6). While this screen is up, the guard's "old password
 * cleared" notice is silenced (the person is choosing a new one); and when
 * the guard had to end every session, this one included, the person is sent
 * back to ask for a new code, with the reason.
 *
 * Rendered by /auth only for ?mode=reset (which parses to "continue" while
 * RECOVERY_LIVE is false) and for a confirmation link of type recovery (only
 * while RECOVERY_LIVE is true). ForgotPasswordLink renders nothing while the
 * switch is off.
 *
 * THE LINK FROM LOVABLE'S DEFAULT MAIL (second recheck of R1). Until our own
 * sender is verified, the reset link is the auth server's /verify, which
 * comes back here with the session in the fragment, or with #error=... when
 * the link expired or a mail scanner already opened it. The provider resolves
 * what the first script stashed: an error or a refused pair is shown here as
 * an expired link, with "Send a new reset link" for the address this browser
 * asked for; a pair the auth server could not be asked about is kept, and
 * Try again asks once more. OUR OWN MAIL'S LINK (S13-106) is the same: a
 * reset link the confirm page's press got a definite refusal for opens this
 * screen on that same "expired" step.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { Session } from "@supabase/supabase-js";
import { CheckCircle2, Eye, EyeOff, Lock, Mail, ShieldCheck, Loader2 } from "lucide-react";
import { mailLanguageParam, useAuth, type GuardResult } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { AUTH_SUPPORT_EMAIL, GOOGLE_SIGN_IN_LIVE, MIN_PASSWORD_LENGTH, RECOVERY_LIVE } from "@/config/auth-providers";
import { DEFAULT_AFTER_AUTH, clearPendingSignIn, setPendingSignIn } from "@/lib/auth-fragment";
import { CodeEntry } from "@/components/auth/CodeEntry";
import { GoogleOnlyAccount } from "@/components/auth/ProviderButtons";
import { CapsLockNote, Card, EMAIL_RE, Working, explainAuthError, explainSendError, eyeBtn, inputCls, isRateLimited, primaryBtn, quietBtn, thrownMsg, useCapsLock, type Msg } from "@/components/auth/shared";
import { withTimeout } from "@/lib/settings-call";

/** The "Forgot password?" link under the password field; nothing while recovery is off. */
export function ForgotPasswordLink({ next, emphasis = false }: { next: string; emphasis?: boolean }) {
  const { t } = useTranslation();
  if (!RECOVERY_LIVE) return null;
  const href = `/auth?mode=reset${next !== DEFAULT_AFTER_AUTH ? `&next=${encodeURIComponent(next)}` : ""}`;
  return (
    <div className={`mb-2 text-right ${emphasis ? "font-semibold" : ""}`}>
      <Link to={href} className={`${quietBtn} inline-flex items-center`}>{t("auth.forgot", "Forgot password?")}</Link>
    </div>
  );
}

/**
 * "Wrong password? Reset it", after a new account was refused for the address
 * typed. Says nothing about whether an account exists there; nothing while
 * recovery is off.
 */
export function WrongPasswordLink({ next }: { next: string }) {
  const { t } = useTranslation();
  if (!RECOVERY_LIVE) return null;
  const href = `/auth?mode=reset${next !== DEFAULT_AFTER_AUTH ? `&next=${encodeURIComponent(next)}` : ""}`;
  return (
    <p className="text-xs text-muted-foreground mb-3">
      {t("auth.reset.wrongPassword", "Wrong password?")} <Link to={href} className="underline">{t("auth.reset.resetIt", "Reset it")}</Link>
    </p>
  );
}

/**
 * blocked: the guard could not answer (503, no network): Try again may pass.
 * refused: the guard's answer is one no retry of THIS session can pass: a
 * 409 (the account changed since the sign-in, a token for another address)
 * or a 200 that says "not proven" (stale_session, not_a_mailbox_sign_in):
 * the only ways on are a fresh link, or support (lead decision F, third fixer
 * round; second recheck). audit_unconfirmed is neither: the guard then clears
 * nothing, ever, so the reset goes on.
 * google: the guard's 409 no_email_identity: the account signs in with
 * Google and has no password to change; a fresh link would be refused the
 * same way every time, so the way on is the Google button, or support.
 * expired: the emailed link failed (expired, already opened, refused): a new
 * link for the address this browser asked for.
 */
type Step = "request" | "code" | "checking" | "password" | "done" | "blocked" | "refused" | "google" | "expired" | "signedIn";

/**
 * `initialExpired`: our own mail's reset link (/auth?mode=confirm&type=recovery)
 * was refused for good (expired, already used). The page opens on the
 * "expired" step, as for the default sender's link, with the address this
 * browser asked for, if it knows it (S13-106).
 */
export function ResetFlow({ next, initialSession, initialExpired }: { next: string; initialSession: Session | null; initialExpired?: { email: string | null } }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { session, loading, stashState, ensureGuard, setResetUnderway, clearStashOutcome, retryStashedSession, signInWithGoogle } = useAuth();
  const id = useId();
  const emailId = `${id}-email`, passwordId = `${id}-password`, errorId = `${id}-error`;
  const [step, setStep] = useState<Step>(initialSession ? "checking" : initialExpired ? "expired" : "request");
  const [recoverySession, setRecoverySession] = useState<Session | null>(initialSession);
  const [email, setEmail] = useState(() => (!initialSession && initialExpired?.email) || "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setErrorState] = useState<Msg | null>(null);
  const setError = (m: Msg | null) => setErrorState(() => m);
  const [notice, setNoticeState] = useState<Msg | null>(null);
  const setNotice = (m: Msg | null) => setNoticeState(() => m);
  const [othersSignedOut, setOthersSignedOut] = useState(false);
  // The guard ended every session, this one too: the session still held here
  // is on its way out and is no ordinary sign-in.
  const [ended, setEnded] = useState(false);
  // A save whose answer never came (debug D3): the password may have been set.
  // A second press that the auth server refuses as the same password means
  // the first one was saved.
  const saveUnsure = useRef(false);
  // A code check given up on (thrown or timed out) whose answer may still
  // arrive: the client then holds the recovery session the screen asked for.
  const verifyLate = useRef(false);
  const caps = useCapsLock();

  // The guard's "old password cleared" notice is for a sign-in, not for this screen.
  useEffect(() => {
    setResetUnderway(true);
    return () => setResetUnderway(false);
  }, [setResetUnderway]);

  // The emailed link failed: the auth server's /verify came back with
  // #error=... (expired, or already opened by a mail scanner), or refused the
  // tokens it carried. Said once, with a new link for the address this
  // browser asked for.
  useEffect(() => {
    if (stashState.kind !== "error" && stashState.kind !== "failed") return;
    const addr = stashState.email;
    if (addr) setEmail((cur) => (cur.trim() ? cur : addr));
    setRecoverySession(null);
    setError(null);
    setNotice(null);
    setStep("expired");
    clearStashOutcome();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stashState, clearStashOutcome]);

  // A recovery session that came from the emailed link (adopted from the
  // stash, or accepted at the "Is this your account?" prompt). Any other
  // session here is an ordinary sign-in: its password is changed from the
  // account page. (A live recovery token's amr says "otp", like any code, so
  // the token itself cannot say it came from a reset.)
  useEffect(() => {
    if (recoverySession || loading || !session || ended) return;
    if (stashState.kind === "adopting" || stashState.kind === "interstitial" || stashState.kind === "adoptRetry") return;
    if (stashState.kind === "adopted" && stashState.type === "recovery") { setRecoverySession(session); setStep("checking"); return; }
    if (step === "request") setStep("signedIn");
  }, [session, loading, stashState, recoverySession, step, ended]);

  // Each recovery session starts with no unknown save behind it (review of D3).
  useEffect(() => { saveUnsure.current = false; }, [recoverySession]);

  // A CODE CHECK THAT ANSWERED LATE (review of D3): withTimeout stops waiting
  // but does not cancel verifyOtp. When its answer lands after the screen said
  // the server could not be reached, the client holds a recovery session for
  // the address typed here, and the code is spent: the screen adopts it
  // instead of asking for the same code again.
  useEffect(() => {
    if (step !== "code" || !verifyLate.current || recoverySession || !session) return;
    if ((session.user?.email ?? "").trim().toLowerCase() !== email.trim().toLowerCase()) return;
    verifyLate.current = false;
    clearPendingSignIn();
    setError(null);
    setEnded(false);
    setRecoverySession(session);
    setStep("checking");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, step, recoverySession, email]);

  /** What the guard's answer means for this screen. */
  const afterGuard = (r: GuardResult): Step => {
    if (r.signedOut) {
      // Every session ended, this one too: a new code finishes the reset.
      setRecoverySession(null);
      setEnded(true);
      setNotice((t) => t("auth.reset.signedOut", "For your security every device was signed out. Ask for a new code to finish."));
      return "request";
    }
    if (r.state === "done" && r.proven) return "password";
    // The auth log could not vouch for this sign-in (GoTrue may not write it
    // to Postgres at all: unproven until live). Then the guard clears nothing,
    // now or on any later call, so the new password is safe to set, and
    // setting it as this session ends every other session anyway. Blocking
    // here would lock out exactly the accounts recovery exists for.
    if (r.state === "failed" && r.status === 409 && r.reason === "audit_unconfirmed") return "password";
    // No email sign-in on the account (it was made with Google): every reset
    // link is refused the same way, so the way in is Google.
    if (r.state === "failed" && r.status === 409 && r.reason === "no_email_identity") return "google";
    // Any other 409 is a refusal of THIS session that no retry can pass: a
    // fresh link mints a session whose sign-in is newer than the change.
    if (r.state === "failed" && r.status === 409) return "refused";
    // A 200 that says "not proven" (a session too old to act on, a sign-in
    // that proves no mailbox) is this session's final answer: Try again
    // would ask about the same session, so a fresh link is the way on.
    if (r.state === "done") return "refused";
    return "blocked";
  };

  /** From a refusal to a fresh link: the request step, with the address the refused session named. */
  const askAgain = () => {
    const addr = recoverySession?.user?.email;
    if (addr && !email.trim()) setEmail(addr);
    setRecoverySession(null);
    setEnded(true);
    setError(null);
    setNotice(null);
    saveUnsure.current = false;
    verifyLate.current = false;
    setStep("request");
  };

  useEffect(() => {
    if (step !== "checking" || !recoverySession) return;
    let live = true;
    void ensureGuard(recoverySession).then((r) => { if (live) setStep(afterGuard(r)); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, recoverySession, ensureGuard]);

  const request = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    setNotice(null);
    const addr = email.trim();
    if (!EMAIL_RE.test(addr)) { setError((t) => t("auth.email.invalid", "Enter a valid email address.")); return; }
    setBusy(true);
    setPendingSignIn(next, undefined, addr);
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(addr, { redirectTo: `${window.location.origin}/auth?mode=reset${next !== DEFAULT_AFTER_AUTH ? `&next=${encodeURIComponent(next)}` : ""}${mailLanguageParam()}` });
      if (err) { clearPendingSignIn(); const m = err.message; setError((t) => explainSendError(t, m)); setStep("request"); return; }
      setStep("code");
    } catch (e2) {
      clearPendingSignIn();
      const m = e2 instanceof Error ? e2.message : String(e2);
      setError((t) => explainSendError(t, m));
      setStep("request");
    } finally {
      setBusy(false);
    }
  };

  // A CODE CHECK THAT THREW OR NEVER ANSWERED (debug D3, 2026-12-31): the
  // rejection left CodeEntry's press unhandled and the page said nothing. It
  // now has CALL_TIMEOUT_MS, and a throw or a timeout says which (thrownMsg),
  // as the sign-in page's own calls do.
  const verify = async (code: string) => {
    setError(null);
    setBusy(true);
    verifyLate.current = false;
    try {
      const { data, error: err } = await withTimeout(supabase.auth.verifyOtp({ email: email.trim(), token: code, type: "recovery" }));
      if (err || !data?.session) {
        const m = err?.message ?? "";
        setError(err && isRateLimited(m) ? (t) => explainAuthError(t, m) : (t) => t("auth.code.invalid", "That code didn't work. Check it, or ask for a new one."));
        return;
      }
      clearPendingSignIn();
      setEnded(false);
      setRecoverySession(data.session);
      setStep("checking");
    } catch (e2) {
      verifyLate.current = true;
      setError(thrownMsg(e2));
    } finally {
      setBusy(false);
    }
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_PASSWORD_LENGTH) { setError((t) => t("auth.reset.tooShort", "Use at least 8 characters.")); return; }
    if (!recoverySession) { setStep("request"); return; }
    setBusy(true);
    try {
      const g = await ensureGuard(recoverySession);
      const after = afterGuard(g);
      if (after !== "password") { setStep(after); return; }
      // A SAVE THAT THREW OR NEVER ANSWERED (debug D3, 2026-12-31): the
      // button came back and nothing was said, so the person could not tell
      // whether the new password was set. It now has CALL_TIMEOUT_MS; an
      // unknown outcome says so, and a second press the auth server refuses
      // as the same password is the proof that the first one was saved.
      let err: { message: string } | null;
      try {
        ({ error: err } = await withTimeout(supabase.auth.updateUser({ password })));
      } catch {
        saveUnsure.current = true;
        setError((t) => t("auth.reset.unsure", "The sign-in server didn't answer, so we can't tell whether your new password was saved. Check your connection and press Set new password again."));
        return;
      }
      if (err && !(saveUnsure.current && /should be different|same_password/i.test(err.message))) {
        const m = err.message;
        setError((t) => explainAuthError(t, m));
        return;
      }
      saveUnsure.current = false;
      try {
        const { error: outErr } = await withTimeout(supabase.auth.signOut({ scope: "others" }));
        setOthersSignedOut(!outErr);
      } catch { setOthersSignedOut(false); }
      setStep("done");
    } catch (e2) {
      setError(thrownMsg(e2));
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setError(null);
    setBusy(true);
    try {
      const { error: err } = await signInWithGoogle(next);
      if (err) setError((t) => t("auth.return.failed", "Sign-in didn't finish. Please try again."));
    } catch {
      setError((t) => t("auth.return.failed", "Sign-in didn't finish. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const retryGuard = async () => {
    if (!recoverySession) { setStep("request"); return; }
    setStep("checking");
    const r = await ensureGuard(recoverySession, { fresh: true });
    setStep(afterGuard(r));
  };

  const finishTarget = stashState.kind === "adopted" && stashState.next ? stashState.next : next;
  const backHref = `/auth${next !== DEFAULT_AFTER_AUTH ? `?next=${encodeURIComponent(next)}` : ""}`;

  if (step === "checking") return <Working text={t("auth.reset.checking", "Checking your account…")} />;
  if (stashState.kind === "adopting" && !recoverySession) return <Working text={t("auth.confirm.working", "Signing you in…")} />;
  const unreachable = stashState.kind === "unreachable" && !recoverySession;
  // The link was verified and its session could not be handed over (S14X-208).
  const adoptRetry = stashState.kind === "adoptRetry" && !recoverySession;

  return (
    <Card>
      <h1 className="text-xl font-bold text-foreground mb-3">{t("auth.reset.title", "Reset your password")}</h1>

      {unreachable && (
        <div className="mb-4">
          <p role="alert" className="text-sm text-destructive mb-4">{t("auth.confirm.unreachable", "We couldn't reach the sign-in server. Check your connection and try again; the link is still valid.")}</p>
          <button type="button" className={primaryBtn} onClick={retryStashedSession}>{t("auth.confirm.retry", "Try again")}</button>
        </div>
      )}

      {adoptRetry && (
        <div className="mb-4">
          <p role="alert" className="text-sm text-destructive mb-4">{t("auth.confirm.adoptFailed", "We verified your link but couldn't finish signing in. Check your connection and try again.")}</p>
          <button type="button" className={primaryBtn} onClick={retryStashedSession}>{t("auth.confirm.retry", "Try again")}</button>
        </div>
      )}

      {step === "expired" && (
        <div>
          <p role="alert" className="text-sm text-foreground mb-4">
            {/* A spent link may be the one whose code already set the password (S14X-206). */}
            {t("auth.reset.expired", "This reset link has expired or was already used. If you already chose a new password with this email's code, sign in with it; otherwise ask for a new link.")}
          </p>
          <button type="button" className={primaryBtn} onClick={() => { setError(null); setNotice(null); setStep("request"); }}>{t("auth.reset.newLink", "Send a new reset link")}</button>
          <div className="mt-3 flex flex-col items-center gap-1 text-xs">
            <a className={`${quietBtn} inline-flex items-center`} href={`mailto:${AUTH_SUPPORT_EMAIL}`}>{t("auth.reset.emailSupport", "Email support")}</a>
          </div>
        </div>
      )}

      {step === "request" && !unreachable && !adoptRetry && (
        <form onSubmit={request} noValidate>
          <p className="text-xs text-muted-foreground mb-4">{t("auth.reset.intro", "Enter your email. If it has an account, we'll email a link (or a 6-digit code) you can use to choose a new password.")}</p>
          {notice && <p role="status" className="text-xs text-foreground mb-3">{notice(t)}</p>}
          <label htmlFor={emailId} className="block text-xs font-medium text-foreground mb-1">{t("auth.email.label", "Email")}</label>
          <div className="relative mb-3">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <input id={emailId} type="email" name="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder={t("auth.email.placeholder", "you@example.com")} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} className={inputCls} />
          </div>
          {error && <p id={errorId} role="alert" className="text-xs text-destructive mb-3">{error(t)}</p>}
          <button type="submit" disabled={busy} className={primaryBtn}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {t("auth.reset.send", "Email me a reset link")}
          </button>
        </form>
      )}

      {step === "code" && (
        <CodeEntry
          purpose="recovery"
          busy={busy}
          error={error ? error(t) : null}
          onSubmit={verify}
          onResend={() => request()}
          onBack={() => { setError(null); setStep("request"); }}
        />
      )}

      {step === "password" && (
        <form onSubmit={save} noValidate>
          <p className="flex items-start gap-2 text-xs text-muted-foreground mb-4">
            <ShieldCheck className="w-4 h-4 shrink-0 text-success" aria-hidden="true" />
            {t("auth.reset.proven", "This address is confirmed. Choose a new password.")}
          </p>
          <label htmlFor={passwordId} className="block text-xs font-medium text-foreground mb-1">{t("auth.reset.newPassword", "New password")}</label>
          <div className="relative mb-3">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <input id={passwordId} type={showPassword ? "text" : "password"} name="new-password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH}
              value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("auth.password.placeholder", "At least 8 characters")}
              {...caps.inputProps}
              aria-invalid={error ? true : undefined} aria-describedby={[error ? errorId : "", caps.on ? caps.id : ""].filter(Boolean).join(" ") || undefined} className={`${inputCls} pr-12`} />
            <button type="button" onClick={() => setShowPassword(!showPassword)} aria-pressed={showPassword}
              aria-label={showPassword ? t("auth.password.hide", "Hide password") : t("auth.password.show", "Show password")} className={eyeBtn}>
              {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
          <CapsLockNote caps={caps} />
          {error && <p id={errorId} role="alert" className="text-xs text-destructive mb-3">{error(t)}</p>}
          <button type="submit" disabled={busy} className={primaryBtn}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {t("auth.reset.save", "Set new password")}
          </button>
        </form>
      )}

      {step === "done" && (
        <div role="status">
          <p className="flex items-start gap-2 text-sm text-foreground mb-4">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-success mt-0.5" aria-hidden="true" />
            {othersSignedOut
              ? t("auth.reset.doneOthers", "Your new password is set, and every other device was signed out.")
              : t("auth.reset.done", "Your new password is set.")}
          </p>
          <button type="button" className={primaryBtn} onClick={() => navigate(finishTarget, { replace: true })}>{t("auth.continue", "Continue")}</button>
        </div>
      )}

      {step === "blocked" && (
        <div>
          <p role="alert" className="text-sm text-foreground mb-4">
            {t("auth.reset.blocked", "We couldn't confirm this address just now, so no password was set. Try again in a few minutes, or email")}{" "}
            <a className="underline" href={`mailto:${AUTH_SUPPORT_EMAIL}`}>{AUTH_SUPPORT_EMAIL}</a>
          </p>
          <button type="button" className={primaryBtn} onClick={() => void retryGuard()}>{t("auth.reset.retry", "Try again")}</button>
          <div className="mt-3 flex flex-col items-center gap-1 text-xs">
            <a className={`${quietBtn} inline-flex items-center`} href={`mailto:${AUTH_SUPPORT_EMAIL}`}>{t("auth.reset.emailSupport", "Email support")}</a>
          </div>
        </div>
      )}

      {step === "refused" && (
        <div>
          <p role="alert" className="text-sm text-foreground mb-4">
            {t("auth.reset.refused", "We couldn't confirm this address with that link or code, so no password was set. Ask for a new reset link, or email support.")}
          </p>
          <button type="button" className={primaryBtn} onClick={askAgain}>{t("auth.reset.newLink", "Send a new reset link")}</button>
          <div className="mt-3 flex flex-col items-center gap-1 text-xs">
            <a className={`${quietBtn} inline-flex items-center`} href={`mailto:${AUTH_SUPPORT_EMAIL}`}>{t("auth.reset.emailSupport", "Email support")}</a>
          </div>
        </div>
      )}

      {step === "google" && (
        <div>
          {GOOGLE_SIGN_IN_LIVE ? (
            <GoogleOnlyAccount onGoogle={() => void google()} busy={busy} />
          ) : (
            <p role="alert" className="text-sm text-foreground mb-4">
              {t("auth.reset.noEmailSignIn", "This account doesn't sign in with an email and password, so no password was set. Email support and we'll help you sign in.")}
            </p>
          )}
          {error && <p id={errorId} role="status" className="text-xs text-destructive mt-3">{error(t)}</p>}
          <div className="mt-3 flex flex-col items-center gap-1 text-xs">
            <a className={`${quietBtn} inline-flex items-center`} href={`mailto:${AUTH_SUPPORT_EMAIL}`}>{t("auth.reset.emailSupport", "Email support")}</a>
          </div>
        </div>
      )}

      {step === "signedIn" && (
        <p className="text-sm text-foreground mb-2">
          {t("auth.reset.signedIn", "You're signed in. You can change your password in your account settings.")}{" "}
          <Link to="/account" className="underline">{t("auth.reset.toAccount", "Go to your account")}</Link>
        </p>
      )}

      {(step === "request" || step === "code" || step === "blocked" || step === "refused" || step === "google" || step === "expired") && (
        <div className="mt-3 text-center">
          <Link to={backHref} className={`${quietBtn} inline-flex items-center`}>{t("auth.back", "Back to sign in")}</Link>
        </div>
      )}
    </Card>
  );
}
