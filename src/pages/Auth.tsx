// Sign in / create account (R1, Account UX spec 1-4). Free accounts exist to
// track scan scores over time and surface credits + purchases; the free scan
// itself is never gated.
//
// ONE PAGE, FOUR MODES, NO NEW ROUTES (/auth?mode=...):
//   continue  one screen, email first. The password leads while the emailed
//             code is switched off (D2). Continue SIGNS IN; only when the
//             auth server refuses that email and password is a new account
//             offered, as a second, explicit step for the address typed (no
//             silent account for a typo, and a returning member whose old
//             password fails today's strength rule still signs in).
//   reset     password recovery, behind its switch (components/auth/ResetFlow).
//   confirm   a link from the mail (token_hash + type). It is spent only when
//             the person presses Continue (a mail scanner's fetch spends
//             nothing), through a client that keeps nothing, and a link this
//             browser did not start asks "Is this your account?" BEFORE any
//             session exists here. Lovable's default link (tokens in the
//             fragment) is resolved the same way by AuthContext.
//   return    a provider's return; AuthContext adopts the stashed session when
//             this browser started the sign-in, and the page goes to the safe
//             next the pending marker carried.
// Every sign-in method other than the password lives in its own component
// behind its own switch (src/config/auth-providers.ts), so this file names
// none of them. No screen says a mail went out: it is "on its way" only once
// the auth server accepted the request, and only if the address can sign in,
// which is as true for an address with no account.

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { EmailOtpType, Session } from "@supabase/supabase-js";
import { Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { useAuth, termsAcceptance, confirmRedirect } from "@/contexts/AuthContext";
import { PurchaseTerms } from "@/components/PurchaseTerms";
import { supabase } from "@/integrations/supabase/client";
import { AUTH_FLAGS_MARK, AUTH_SUPPORT_EMAIL, CODE_SIGN_IN_LIVE, MIN_PASSWORD_LENGTH, RECOVERY_LIVE } from "@/config/auth-providers";
import { ProviderButtons } from "@/components/auth/ProviderButtons";
import { CodeEntry, CodeSendLabel, CodeSignInToggle } from "@/components/auth/CodeEntry";
import { ForgotPasswordLink, ResetFlow, WrongPasswordLink } from "@/components/auth/ResetFlow";
import { SignedInAsInterstitial } from "@/components/auth/SignedInAsInterstitial";
import {
  Card, EMAIL_RE, Working, explainAuthError, explainSendError, eyeBtn, inputCls, isRateLimited, primaryBtn, quietBtn, trackAuth,
  type Msg,
} from "@/components/auth/shared";
import { useAuthStrings } from "@/i18n/auth/load";
import { revoke, verifyLink, type Probed } from "@/lib/auth-probe";
import { failureOf, withTimeout } from "@/lib/settings-call";
import {
  DEFAULT_AFTER_AUTH,
  clearAddresslessPendingSignIn,
  clearPendingSignIn,
  maskEmail,
  peekStashed,
  pendingMatches,
  readPendingSignIn,
  safeNextPath,
  setPendingSignIn,
  takeStashed,
} from "@/lib/auth-fragment";

export type AuthMode = "continue" | "reset" | "confirm" | "return";
// eslint-disable-next-line react-refresh/only-export-components
export function parseAuthMode(raw: string | null): AuthMode {
  if (raw === "reset") return RECOVERY_LIVE ? "reset" : "continue";
  if (raw === "confirm" || raw === "return") return raw;
  return "continue";
}

const OTP_TYPES: readonly EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];
function otpType(raw: string | null): EmailOtpType | null {
  return raw && (OTP_TYPES as readonly string[]).includes(raw) ? (raw as EmailOtpType) : null;
}

/** A message slot that holds the call writing it (see Msg), rendered at render time. */
/**
 * A CALL THAT THREW OR NEVER ANSWERED (2026-12-19). A sign-in whose request
 * failed on the network rejected out of the handler: the button came back and
 * nothing was said. Each call now has CALL_TIMEOUT_MS to answer, and a throw
 * or a timeout says which, with the rate limit as its own sentence.
 */
const thrownMsg = (e: unknown): Msg => {
  const f = failureOf(e);
  if (f === "rateLimited") return (t) => t("auth.rateLimited", "Too many attempts in a short time. Please wait a few minutes and try again.");
  if (f === "timeout") return (t) => t("auth.timeout", "The sign-in server took too long to answer. Check your connection and try again.");
  return (t) => t("auth.network", "We couldn't reach the sign-in server. Check your connection and try again.");
};

function useMsg(): [Msg | null, (m: Msg | null) => void] {
  const [m, set] = useState<Msg | null>(null);
  return [m, (next: Msg | null) => set(() => next)];
}

export default function Auth() {
  useAuthStrings();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get("next"));
  const mode = parseAuthMode(params.get("mode"));
  // A provider marker (Google pressed, no address known) is spent by its
  // return. The sign-in page opening any other way (Back from Google, a new
  // visit) means that return is not coming: the marker is forgotten, so no
  // later token pair rides it (lead decision E). A marker naming a typed
  // address stays: its link may still arrive from the mail.
  useEffect(() => {
    if (mode !== "return" && !peekStashed("access_token")) clearAddresslessPendingSignIn();
  }, [mode]);
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Header />
      <main id="main-content" className="flex-1 flex items-center justify-center px-4 pt-16 pb-16" data-auth-flags={AUTH_FLAGS_MARK}>
        <div className="w-full max-w-md">
          <div className="rounded-xl border border-border bg-card p-6 shadow-lift sm:p-8">
            <AuthBody key={mode} mode={mode} next={next} />
          </div>
          <AuthFootnote />
        </div>
      </main>
      <Footer />
    </div>
  );
}

function AuthBody({ mode, next }: { mode: AuthMode; next: string }) {
  const [params] = useSearchParams();
  // A recovery underway: reset mode from the start, or a confirmation link of
  // type recovery (adopted, or refused for good: then the reset page says the
  // link expired and offers a new one, S13-106).
  const [recovery, setRecovery] = useState<{ session: Session | null; expired?: { email: string | null } } | null>(mode === "reset" ? { session: null } : null);
  const [hasTokenHash] = useState(() => !!(peekStashed("token_hash") ?? params.get("token_hash")));
  if (recovery) return <ResetFlow next={next} initialSession={recovery.session} initialExpired={recovery.expired} />;
  if (mode === "confirm" && hasTokenHash) {
    return <ConfirmView next={next} onRecovery={(s) => setRecovery({ session: s })} onRecoveryExpired={(email) => setRecovery({ session: null, expired: { email } })} />;
  }
  return <ContinueView next={next} mode={mode} />;
}

function AuthFootnote() {
  const { t } = useTranslation();
  return (
    <p className="text-[11px] text-muted-foreground text-center mt-4">
      {t("auth.footnote", "An account keeps your application tracker and saved searches, and a resume only if you save one.")}{" "}
      <Link to="/trust#retention" className="underline">{t("auth.whatWeKeep", "What we keep")}</Link> · <Link to="/privacy" className="underline">{t("auth.privacy", "Privacy")}</Link>
    </p>
  );
}

/** "Can't sign in? Email ..." under any refusal on the sign-in card. */
function SupportLine() {
  const { t } = useTranslation();
  return (
    <p className="text-xs text-muted-foreground mb-3">
      {t("auth.help", "Can't sign in? Email")} <a className="underline" href={`mailto:${AUTH_SUPPORT_EMAIL}`}>{AUTH_SUPPORT_EMAIL}</a>
    </p>
  );
}

// ── continue: the one screen ────────────────────────────────────────────────

function ContinueView({ next, mode }: { next: string; mode: AuthMode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { session, loading, signUp, signIn, signInWithGoogle, sessionExpired, stashState, clearStashOutcome, retryStashedSession } = useAuth();
  const id = useId();
  const emailId = `${id}-email`, passwordId = `${id}-password`, errorId = `${id}-error`;

  // The address this browser last signed in with survives only an expired
  // session (a deliberate sign-out removes it), and is offered masked.
  const remembered = useMemo(() => { try { return localStorage.getItem("rb_last_email") ?? ""; } catch { return ""; } }, []);
  const [useRemembered, setUseRemembered] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(!CODE_SIGN_IN_LIVE);
  const [step, setStep] = useState<"start" | "code">("start");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useMsg();
  const [notice, setNotice] = useMsg();
  const [showResend, setShowResend] = useState(false);
  // The address a refused password may become a new account for (an explicit second step).
  const [offerCreate, setOfferCreate] = useState<string | null>(null);
  const [wrongPassword, setWrongPassword] = useState(false);
  // The address a create-account press found already has an account (acct round 5).
  const [existingAccount, setExistingAccount] = useState<string | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  // One request at a time: Enter pressed twice, or a press before the re-render, sends one.
  const inFlight = useRef(false);

  // Signed in (now, or by a session adopted from the URL): go where the sign-in was headed.
  useEffect(() => {
    if (loading || !session || stashState.kind === "adopting" || stashState.kind === "adoptRetry") return;
    const target = stashState.kind === "adopted" && stashState.next ? stashState.next : next;
    navigate(target, { replace: true });
  }, [session, loading, stashState, next, navigate]);

  useEffect(() => {
    if (sessionExpired) setNotice((t) => t("auth.sessionExpired", "Your session expired. Sign back in to pick up where you left off."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionExpired]);

  // A link's error or a failed adoption is shown once, then forgotten (S12-182).
  useEffect(() => {
    if (stashState.kind === "error" || stashState.kind === "failed") {
      setError(mode === "return"
        ? (t) => t("auth.return.failed", "Sign-in didn't finish. Please try again.")
        : (t) => t("auth.confirm.expired", "This link has expired or was already used. Sign in again to get a new one."));
      clearStashOutcome();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stashState.kind, mode, clearStashOutcome]);

  if (stashState.kind === "adopting") return <Working text={t("auth.confirm.working", "Signing you in…")} />;
  // The link's tokens could not be checked (the auth server unreachable), or
  // the session they named could not be handed over (S14X-208): both are
  // kept, and Try again asks once more (second recheck of R1).
  if (stashState.kind === "unreachable" || stashState.kind === "adoptRetry") {
    return (
      <Card>
        <h1 className="text-xl font-bold text-foreground mb-2">{t("auth.confirm.title", "Finish signing in")}</h1>
        <p role="alert" className="text-sm text-destructive mb-4">
          {stashState.kind === "unreachable"
            ? t("auth.confirm.unreachable", "We couldn't reach the sign-in server. Check your connection and try again; the link is still valid.")
            : t("auth.confirm.adoptFailed", "We verified your link but couldn't finish signing in. Check your connection and try again.")}
        </p>
        <button type="button" onClick={retryStashedSession} className={primaryBtn}>{t("auth.confirm.retry", "Try again")}</button>
      </Card>
    );
  }

  const address = () => (useRemembered ? remembered : email).trim();
  const clear = () => { setError(null); setNotice(null); setShowResend(false); setWrongPassword(false); setExistingAccount(null); };

  const continueWithPassword = async () => {
    if (inFlight.current) return;
    clear();
    setOfferCreate(null);
    const addr = address();
    if (!EMAIL_RE.test(addr)) { setError((t) => t("auth.email.invalid", "Enter a valid email address.")); return; }
    if (!password) { setError((t) => t("auth.password.missing", "Enter a password.")); return; }
    inFlight.current = true;
    setBusy(true);
    try {
      // Sign-in first, whatever the password's length or strength: a member
      // whose old password fails today's strength rule still signs in (the
      // auth server only reports a weak password at sign-in).
      trackAuth("signin_attempt");
      const inn = await withTimeout(signIn(addr, password));
      // A password sign-in is answered here; no link is coming that a marker would vouch for.
      clearPendingSignIn();
      if (!inn.error) { trackAuth("signin_success"); return; }
      trackAuth("signin_failure", inn.error);
      if (/email not confirmed/i.test(inn.error)) { const m = inn.error; setError((t) => explainAuthError(t, m)); setShowResend(true); return; }
      if (/invalid login credentials|invalid_credentials/i.test(inn.error)) {
        // THE REMEMBERED ADDRESS STAYS MASKED (S14X-207): it may be the last
        // person's on a shared computer, so a refusal neither shows it in full
        // nor offers an account for it. The person types their own.
        if (useRemembered) {
          const masked = maskEmail(remembered);
          setUseRemembered(false);
          setEmail("");
          setError((t) => t("auth.email.rememberedMismatch", "We couldn't sign you in as {{email}}. Type your address to try again.", { email: masked }));
          return;
        }
        setError((t) => t("auth.mismatch", "We couldn't sign you in with that email and password."));
        setOfferCreate(addr);
        return;
      }
      const m = inn.error;
      setError(failureOf({ message: m }) === "network" ? thrownMsg({ message: m }) : (t) => explainAuthError(t, m));
    } catch (e) {
      setError(thrownMsg(e));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  // The explicit second step: a new account for the address the person typed.
  const createAccount = async () => {
    if (inFlight.current) return;
    const addr = offerCreate;
    clear();
    if (!addr) return;
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError((t) => t("auth.create.tooShort", "A new account needs a password of at least 8 characters."));
      return;
    }
    inFlight.current = true;
    setBusy(true);
    // With "Confirm email" on, a confirmation link follows: it is this browser's.
    setPendingSignIn(next, undefined, addr);
    try {
      trackAuth("signup_attempt");
      const up = await withTimeout(signUp(addr, password, next));
      if (!up.error && !up.existing) {
        trackAuth("signup_success");
        setOfferCreate(null);
        if (up.hasSession) clearPendingSignIn();
        else {
          // THE NEXT STEP IS SAID, AND A LOST MAIL HAS A WAY ON (2026-12-19):
          // the page said a mail was coming and offered nothing if it never
          // came, so a new account's only way to a second link was to sign in
          // and be refused first.
          setEmail(addr);
          setNotice((t) => `${t("auth.confirmationOnItsWay", "If this address can sign in, a confirmation email is on its way. It usually arrives within a minute.")} ${t("auth.confirmAnyDevice", "Its link works on any device and opens your account, where your first step is adding your resume.")}`);
          setShowResend(true);
        }
        return;
      }
      clearPendingSignIn();
      setOfferCreate(null);
      if (up.existing || (up.error && /already registered|already exists|already been registered|user_already_exists|email_exists/i.test(up.error))) {
        // A MISTYPED PASSWORD, THEN ENTER, IS NOT A SIGN-UP (acct round 5):
        // after a refused Continue, Enter creates the account. A member who
        // only mistyped lands here; with "Confirm email" on, the auth server
        // answers success with no identities and sends no mail, so "on its
        // way" would promise a mail that never comes. The page says the
        // address has an account and offers the two ways on, one tap each;
        // the password box is emptied so Enter now signs in.
        trackAuth("signup_refused");
        setExistingAccount(addr);
        setEmail(addr);
        setPassword("");
        setTimeout(() => passwordRef.current?.focus(), 0);
        return;
      }
      trackAuth("signup_failure", up.error ?? "");
      const m = up.error;
      // A password the auth server finds weak or common is the one refusal the
      // person fixes on this screen: the offer stays, so they edit the password
      // and press Create again, instead of starting over from Continue.
      if (/weak|should be at least|pwned|known to be|easy to guess/i.test(m ?? "")) setOfferCreate(addr);
      setError(failureOf({ message: m }) === "network" ? thrownMsg({ message: m }) : (t) => explainAuthError(t, m));
    } catch (e) {
      clearPendingSignIn();
      setOfferCreate(addr);
      setError(thrownMsg(e));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const resendConfirmation = async () => {
    if (inFlight.current) return;
    clear();
    const addr = address();
    if (!EMAIL_RE.test(addr)) { setError((t) => t("auth.email.invalid", "Enter a valid email address.")); return; }
    inFlight.current = true;
    setBusy(true);
    setPendingSignIn(next, undefined, addr);
    try {
      const { error: err } = await withTimeout(supabase.auth.resend({ type: "signup", email: addr, options: { emailRedirectTo: confirmRedirect(next) } }));
      if (err) { clearPendingSignIn(); const m = err.message; setError((t) => explainSendError(t, m)); setShowResend(true); return; }
      setNotice((t) => t("auth.confirmationOnItsWay", "If this address can sign in, a confirmation email is on its way. It usually arrives within a minute."));
      setShowResend(true);
    } catch (e) {
      clearPendingSignIn();
      setError(thrownMsg(e));
      setShowResend(true);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const sendCode = async () => {
    if (inFlight.current) return;
    clear();
    const addr = address();
    if (!EMAIL_RE.test(addr)) { setError((t) => t("auth.email.invalid", "Enter a valid email address.")); return; }
    inFlight.current = true;
    setBusy(true);
    setPendingSignIn(next, undefined, addr);
    try {
      const { error: err } = await withTimeout(supabase.auth.signInWithOtp({
        email: addr,
        // A code can create the account, so it records the Terms the line names.
        options: { shouldCreateUser: true, emailRedirectTo: confirmRedirect(next), data: termsAcceptance() },
      }));
      // "On its way" only once the auth server took the request.
      if (err) { clearPendingSignIn(); const m = err.message; setError((t) => explainSendError(t, m)); return; }
      setStep("code");
    } catch (e) {
      clearPendingSignIn();
      setError(thrownMsg(e));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const verifyCode = async (code: string) => {
    if (inFlight.current) return;
    setError(null);
    inFlight.current = true;
    setBusy(true);
    try {
      const { data, error: err } = await withTimeout(supabase.auth.verifyOtp({ email: address(), token: code, type: "email" }));
      if (err || !data?.session) {
        const m = err?.message ?? "";
        setError(err && isRateLimited(m) ? (t) => explainAuthError(t, m) : (t) => t("auth.code.invalid", "That code didn't work. Check it, or ask for a new one."));
        return;
      }
      clearPendingSignIn();
      trackAuth("code_success");
    } catch (e) {
      setError(thrownMsg(e));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  // A call that throws (offline, the provider's script blocked) used to leave
  // every button disabled with a spinner and nothing said (debug2): it is said
  // as the refusal is, and a second press waits for the first.
  const google = async () => {
    if (busy || inFlight.current) return;
    inFlight.current = true;
    clear();
    setBusy(true);
    let failed = false;
    try {
      const { error: err } = await signInWithGoogle(next, { termsShown: true });
      failed = !!err;
    } catch {
      failed = true;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
    if (failed) setError((t) => t("auth.provider.failed", "That sign-in didn't finish. Try again, or use your password."));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || inFlight.current) return;
    // While the create offer is up, the main button (and Enter) creates the
    // account it offers; signing in again is the quiet link (acct round 4, X4).
    if (passwordOpen && offerCreate) void createAccount();
    else if (passwordOpen) void continueWithPassword();
    else void sendCode();
  };

  if (step === "code") {
    return (
      <Card>
        <h1 className="text-xl font-bold text-foreground mb-3">{t("auth.checkEmail", "Check your email")}</h1>
        <CodeEntry
          purpose="signin"
          busy={busy}
          error={error ? error(t) : null}
          onSubmit={verifyCode}
          onResend={sendCode}
          onBack={() => { clear(); setStep("start"); }}
          onUsePassword={() => { clear(); setStep("start"); setPasswordOpen(true); }}
        />
      </Card>
    );
  }

  return (
    <Card>
      <h1 className="text-xl font-bold text-foreground mb-1">{t("auth.title", "Sign in or create your free account")}</h1>
      <p className="text-xs text-muted-foreground mb-5">
        {t("auth.subtitle", "See live jobs that fit your resume, track every application, and get new matches by email. Free forever.")}
      </p>

      {/* THE TERMS COME BEFORE EITHER WAY IN (S12-078): the line sat under the
          form, below the Google button, so a Google sign-up never passed it. */}
      <PurchaseTerms kind="signup" className="mb-3" />
      <ProviderButtons onGoogle={() => void google()} busy={busy} />

      <form onSubmit={submit} noValidate>
        <label htmlFor={emailId} className="block text-xs font-medium text-foreground mb-1">{t("auth.email.label", "Email")}</label>
        {useRemembered ? (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 min-h-[44px]">
            <output id={emailId} className="text-sm text-foreground">{maskEmail(remembered)}</output>
            <button type="button" className={quietBtn} onClick={() => { setUseRemembered(false); setEmail(""); setOfferCreate(null); }}>
              {t("auth.email.useDifferent", "Use a different address")}
            </button>
          </div>
        ) : (
          <div className="relative mb-3">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <input
              id={emailId}
              type="email"
              name="email"
              autoComplete="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setOfferCreate(null); setWrongPassword(false); }}
              placeholder={t("auth.email.placeholder", "you@example.com")}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              className={inputCls}
            />
          </div>
        )}
        {remembered && !useRemembered && !email && (
          <button type="button" className={`${quietBtn} -mt-2 mb-2 block`} onClick={() => setUseRemembered(true)}>
            {t("auth.email.remembered", "Continue as {{email}}", { email: maskEmail(remembered) })}
          </button>
        )}

        {passwordOpen && (
          <>
            <label htmlFor={passwordId} className="block text-xs font-medium text-foreground mb-1">{t("auth.password.label", "Password")}</label>
            <div className="relative mb-2">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
              <input
                ref={passwordRef}
                id={passwordId}
                type={showPassword ? "text" : "password"}
                name="password"
                autoComplete={offerCreate ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("auth.password.placeholder", "At least 8 characters")}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                className={`${inputCls} pr-12`}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? t("auth.password.hide", "Hide password") : t("auth.password.show", "Show password")}
                aria-pressed={showPassword}
                className={eyeBtn}
              >
                {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
              </button>
            </div>
            {/* A new person's next step is the account, not a reset: the link
                is emphasised only when a password was really wrong. */}
            <ForgotPasswordLink next={next} emphasis={wrongPassword} />
          </>
        )}

        {/* A NEW PERSON SEES THE OFFER FIRST (acct round 4, X4): the refusal,
            a support line and an emphasised Forgot password came before the
            offer, and the main button repeated the failed sign-in. Now the
            offer leads, the main button below creates the account, and the
            refusal follows as a quiet note. */}
        {offerCreate && (
          <div className="mb-3 rounded-lg border border-primary/30 bg-primary/5 p-3" data-testid="offer-create">
            <p className="text-sm font-medium text-foreground mb-1">
              {t("auth.create.offer", "New here? You can create an account for {{email}} with this password.", { email: offerCreate })}
            </p>
            <p className="text-xs text-muted-foreground" data-testid="offer-create-rule">
              {t("auth.create.rule", "A new password needs at least 8 characters and can't be a common one.")}
            </p>
          </div>
        )}
        {existingAccount && (
          <div role="alert" className="mb-3 rounded-lg border border-primary/30 bg-primary/5 p-3" data-testid="existing-account">
            <p className="text-sm font-medium text-foreground mb-1">
              {t("auth.create.existing.title", "{{email}} already has an account.", { email: existingAccount })}
            </p>
            <p className="text-xs text-muted-foreground mb-3">
              {t("auth.create.existing.body", "Type its password and sign in, or reset the password if you don't remember it.")}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                className={primaryBtn}
                data-testid="existing-sign-in"
                onClick={() => { setExistingAccount(null); passwordRef.current?.focus(); }}
              >
                {t("auth.create.existing.signIn", "Sign in again")}
              </button>
              {RECOVERY_LIVE && (
                <Link
                  to={`/auth?mode=reset${next !== DEFAULT_AFTER_AUTH ? `&next=${encodeURIComponent(next)}` : ""}`}
                  className="w-full min-h-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-xl border border-border bg-background text-foreground font-semibold text-sm hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                  data-testid="existing-reset"
                >
                  {t("auth.create.existing.reset", "Reset my password")}
                </Link>
              )}
            </div>
          </div>
        )}
        {error && <p id={errorId} role="alert" className={`text-xs mb-3 ${offerCreate ? "text-foreground" : "text-destructive"}`}>{error(t)}</p>}
        {wrongPassword && <WrongPasswordLink next={next} />}
        {showResend && (
          <button type="button" disabled={busy} onClick={() => void resendConfirmation()} className={`${quietBtn} mb-3 block`} data-testid="resend-confirmation">
            {t("auth.resendConfirmation", "Email the confirmation link again")}
          </button>
        )}
        {notice && <p role="status" className="text-xs text-success mb-3">{notice(t)}</p>}
        {/* The support line is for a sign-in that keeps failing, not for the first step of a sign-up. */}
        {error && !offerCreate && <SupportLine />}

        <button type="submit" disabled={busy} className={primaryBtn} data-testid={offerCreate ? "create-account" : undefined}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {offerCreate && passwordOpen ? t("auth.create.button", "Create a new account") : passwordOpen ? t("auth.continue", "Continue") : <CodeSendLabel />}
        </button>
        {offerCreate && passwordOpen && (
          <div className="mt-2 text-center">
            <button type="button" disabled={busy} className={quietBtn} onClick={() => void continueWithPassword()} data-testid="retry-sign-in">
              {t("auth.create.retrySignIn", "Try signing in again instead")}
            </button>
          </div>
        )}
        {CODE_SIGN_IN_LIVE && (
          <div className="mt-2 text-center">
            <CodeSignInToggle className={quietBtn} passwordOpen={passwordOpen} onToggle={() => { clear(); setPasswordOpen(!passwordOpen); }} />
          </div>
        )}
      </form>
    </Card>
  );
}

// ── confirm: a link from the mail, spent only by a press ────────────────────

function ConfirmView({ next, onRecovery, onRecoveryExpired }: { next: string; onRecovery: (s: Session) => void; onRecoveryExpired: (email: string | null) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { adoptSession } = useAuth();
  const [params] = useSearchParams();
  // Read once: the stash's copy (the first script moved it there), else the address's.
  const [tokenHash] = useState(() => peekStashed("token_hash") ?? params.get("token_hash"));
  const [type] = useState(() => otpType(peekStashed("type") ?? params.get("type")));
  const [phase, setPhase] = useState<"ready" | "working" | "failed" | "unreachable" | "adoptRetry" | "emailChanged" | "ask" | "cancelled">("ready");
  const [askEmail, setAskEmail] = useState("");
  const held = useRef<{ probed: Probed; target: string; banner?: boolean } | null>(null);

  // The session goes to the site's client only now: the person said yes, or this browser started it.
  // A blip in that hand-over keeps the verified session for Try again: the
  // link was good, so it is not called expired (S14X-208).
  const finish = async (p: Probed, target: string, banner: boolean) => {
    setPhase("working");
    const res = await adoptSession(p, { recovery: type === "recovery", banner });
    if (res === "transient") { held.current = { probed: p, target, banner }; setPhase("adoptRetry"); return; }
    if (res !== "ok") { setPhase("failed"); return; }
    if (type === "recovery" && RECOVERY_LIVE) { onRecovery(p.session); return; }
    if (type === "email_change") { setPhase("emailChanged"); return; }
    navigate(target, { replace: true });
  };

  // THE LINK IS SPENT ONLY BY AN ANSWER (lead decision D). The hash stays in
  // the stash until the auth server answers: a transient failure (unreachable,
  // a 5xx, a timeout) keeps it and offers Try again in this tab, and only a
  // definite refusal (expired, already used) or a success takes it.
  const spend = () => { takeStashed("token_hash"); takeStashed("type"); };
  const press = async () => {
    if (!tokenHash || !type) { spend(); setPhase("failed"); return; }
    setPhase("working");
    let r: Awaited<ReturnType<typeof verifyLink>>;
    try {
      r = await withTimeout(verifyLink(tokenHash, type));
    } catch {
      // No answer in time: the link was not spent, so it is kept for Try again.
      setPhase("unreachable");
      return;
    }
    if ("error" in r) {
      if (r.transient) { setPhase("unreachable"); return; }
      // The address this browser asked a reset for, read before the refusal spends the marker.
      const askedFor = readPendingSignIn()?.email ?? null;
      spend();
      clearPendingSignIn();
      // A reset link refused for good is explained as a reset, with a new
      // reset link for that address, as the default sender's link is (S13-106):
      // "sign in again" is no way back for someone who forgot their password.
      if (type === "recovery" && RECOVERY_LIVE) { onRecoveryExpired(askedFor); return; }
      setPhase("failed");
      return;
    }
    spend();
    if ("verified" in r) { setPhase("emailChanged"); return; }
    const pending = readPendingSignIn();
    if (pendingMatches(pending, r.email)) {
      clearPendingSignIn();
      await finish(r, pending && pending.next !== DEFAULT_AFTER_AUTH ? pending.next : next, !pending?.email);
      return;
    }
    // Not started in this browser (or for another address): ask BEFORE any session exists here.
    held.current = { probed: r, target: next };
    setAskEmail(r.email);
    setPhase("ask");
  };

  if (phase === "ask") {
    return (
      <SignedInAsInterstitial
        inline
        email={askEmail}
        onContinue={() => { const h = held.current; held.current = null; if (h) void finish(h.probed, h.target, false); else setPhase("failed"); }}
        onCancel={() => { void revoke(held.current?.probed.session); held.current = null; setPhase("cancelled"); }}
      />
    );
  }

  const body = type === "recovery"
    ? t("auth.confirm.recoveryBody", "Press Continue to choose a new password.")
    : type === "email_change"
      ? t("auth.confirm.emailChangeBody", "Press Continue to confirm your new email address.")
      : type === "signup"
        ? t("auth.confirm.signupBody", "Press Continue to confirm your address and open your account. The link works once.")
        : t("auth.confirm.body", "Press Continue to finish signing in. The link works once.");
  // WHERE "BACK TO SIGN IN" GOES KEEPS WHERE THE PERSON WAS HEADED (2026-12-19):
  // it went to bare /auth, so after a used link the sign-in landed on the
  // account page instead of the page that asked for it.
  const back = next === DEFAULT_AFTER_AUTH ? "/auth" : `/auth?next=${encodeURIComponent(next)}`;
  const title = type === "signup" ? t("auth.confirm.signupTitle", "Confirm your email") : t("auth.confirm.title", "Finish signing in");

  return (
    <Card>
      <h1 className="text-xl font-bold text-foreground mb-2">{title}</h1>
      {phase === "failed" ? (
        <>
          <p role="alert" className="text-sm text-destructive mb-4" data-confirm-failed={type ?? ""}>
            {type === "signup"
              ? t("auth.confirm.signupExpired", "This confirmation link has expired or was already used. If you already confirmed your address, just sign in. If not, sign in with your email and password and we'll offer to send a new link.")
              : t("auth.confirm.expired", "This link has expired or was already used. Sign in again to get a new one.")}
          </p>
          <Link to={back} className={primaryBtn}>{t("auth.back", "Back to sign in")}</Link>
        </>
      ) : phase === "unreachable" ? (
        <>
          <p role="alert" className="text-sm text-destructive mb-4">{t("auth.confirm.unreachable", "We couldn't reach the sign-in server. Check your connection and try again; the link is still valid.")}</p>
          <button type="button" onClick={() => void press()} className={primaryBtn}>{t("auth.confirm.retry", "Try again")}</button>
        </>
      ) : phase === "adoptRetry" ? (
        <>
          <p role="alert" className="text-sm text-destructive mb-4">{t("auth.confirm.adoptFailed", "We verified your link but couldn't finish signing in. Check your connection and try again.")}</p>
          <button type="button" onClick={() => { const h = held.current; held.current = null; if (h) void finish(h.probed, h.target, h.banner === true); else setPhase("failed"); }} className={primaryBtn}>{t("auth.confirm.retry", "Try again")}</button>
        </>
      ) : phase === "cancelled" ? (
        <>
          <p role="status" className="text-sm text-foreground mb-4">{t("auth.linkCheck.cancelled", "Nothing was signed in. If you meant to sign in, ask for a new link from the sign-in page.")}</p>
          <Link to={back} className={primaryBtn}>{t("auth.back", "Back to sign in")}</Link>
        </>
      ) : phase === "emailChanged" ? (
        <>
          <p role="status" className="text-sm text-foreground mb-4">{t("auth.confirm.emailChanged", "Your email change is confirmed. If your other address also received a link, use that one too.")}</p>
          <Link to="/account" className={primaryBtn}>{t("auth.continue", "Continue")}</Link>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground mb-4">{body}</p>
          <button type="button" onClick={() => void press()} disabled={phase === "working"} className={primaryBtn}>
            {phase === "working" && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {t("auth.continue", "Continue")}
          </button>
        </>
      )}
    </Card>
  );
}
