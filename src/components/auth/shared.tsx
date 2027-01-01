/**
 * Pieces the sign-in page and its gated parts share: the card, the waiting
 * line, the button and field styles (44px targets), and one sentence for
 * each auth-server refusal. Nothing here names a sign-in method, so nothing
 * here needs a switch.
 */
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowBigUp, Loader2 } from "lucide-react";
import { postTrackEvent } from "@/lib/track-transport";
import { AUTH_SUPPORT_EMAIL } from "@/config/auth-providers";
import { failureOf } from "@/lib/settings-call";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const primaryBtn = "w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 disabled:opacity-60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60";
export const quietBtn = "min-h-[44px] px-2 text-xs text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 rounded";
export const inputCls = "w-full min-h-[44px] pl-9 pr-3 py-2.5 rounded-lg bg-background border border-border text-base sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40";
export const eyeBtn = "absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-muted-foreground hover:text-foreground rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60";

export function Card({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-border bg-card p-6">{children}</div>;
}

export function Working({ text }: { text: string }) {
  return (
    <Card>
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> {text}
      </p>
    </Card>
  );
}

/**
 * CAPS LOCK IS SAID BESIDE A PASSWORD BOX (debug D3 UI pass, 2026-12-31). A
 * password typed with Caps Lock on is refused as wrong, and the box shows
 * only dots, so the person cannot see why. The box reads the key state on
 * each key press and the note says it while it is on. The note's element is
 * always in the page (empty while off) as a polite live region, so a screen
 * reader hears it appear; it takes no status role, so the card's one status
 * line stays the only one.
 */
export type CapsLock = {
  on: boolean;
  id: string;
  inputProps: {
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
    onKeyUp: (e: KeyboardEvent<HTMLInputElement>) => void;
    onBlur: () => void;
  };
};

export function useCapsLock(): CapsLock {
  const id = useId();
  const [on, setOn] = useState(false);
  const read = (e: KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === "function") setOn(e.getModifierState("CapsLock"));
  };
  return { on, id: `${id}-caps`, inputProps: { onKeyDown: read, onKeyUp: read, onBlur: () => setOn(false) } };
}

export function CapsLockNote({ caps }: { caps: CapsLock }) {
  const { t } = useTranslation();
  return (
    <p id={caps.id} aria-live="polite" data-testid="caps-lock-note"
      className={caps.on ? "mb-2 inline-flex items-center gap-1.5 rounded-md bg-warning-tint px-2 py-1 text-xs font-medium text-foreground" : "sr-only"}>
      {caps.on && (
        <>
          <ArrowBigUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {t("auth.password.capsLock", "Caps Lock is on.")}
        </>
      )}
    </p>
  );
}

export type Tr = (key: string, fallback: string, opts?: Record<string, unknown>) => string;

/**
 * A message kept as the call that writes it, not as its text, so a notice set
 * before the reader's language arrived is written in that language on the
 * next render (S12-183), never frozen in English.
 */
export type Msg = (t: Tr) => string;

/**
 * A CALL THAT THREW OR NEVER ANSWERED (2026-12-19; shared with the reset flow
 * in debug round D3, 2026-12-31). A sign-in or reset whose request failed on
 * the network rejected out of its handler: the button came back and nothing
 * was said. Each call has CALL_TIMEOUT_MS to answer, and a throw or a timeout
 * says which, with the rate limit as its own sentence.
 */
export const thrownMsg = (e: unknown): Msg => {
  const f = failureOf(e);
  if (f === "rateLimited") return (t) => t("auth.rateLimited", "Too many attempts in a short time. Please wait a few minutes and try again.");
  if (f === "timeout") return (t) => t("auth.timeout", "The sign-in server took too long to answer. Check your connection and try again.");
  return (t) => t("auth.network", "We couldn't reach the sign-in server. Check your connection and try again.");
};

/** True for the auth server's "slow down" answers. */
export function isRateLimited(message: string | null | undefined): boolean {
  return /rate limit|too many|429/i.test(String(message ?? ""));
}

/** One sentence for an auth server refusal. Never says whether the address has an account. */
export function explainAuthError(t: Tr, message: string | null | undefined): string {
  const m = String(message ?? "");
  if (isRateLimited(m)) return t("auth.rateLimited", "Too many attempts in a short time. Please wait a few minutes and try again.");
  if (/weak|should be at least|pwned|known to be|easy to guess/i.test(m)) return t("auth.weakPassword", "That password is too weak or too common. Use at least 8 characters that are hard to guess.");
  if (/email not confirmed/i.test(m)) return t("auth.notConfirmed", "This address isn't confirmed yet. Use the link in the confirmation email (it may be in spam).");
  if (/invalid login credentials|invalid_credentials/i.test(m)) return t("auth.mismatch", "We couldn't sign you in with that email and password.");
  if (/should be different|same_password/i.test(m)) return t("auth.samePassword", "Choose a password you haven't used here before.");
  return t("auth.genericError", "Something went wrong. Please try again.");
}

/**
 * ONE SENTENCE FOR A MAIL THE AUTH SERVER DID NOT ACCEPT (review of R1,
 * decision 6). "On its way" shows only after the request was accepted; a
 * refusal that is not a rate limit (the mailer refused, the network failed) is
 * said plainly, with the address that reaches a person. The auth server
 * answers an unknown address like a known one, so this reveals no account.
 */
export function explainSendError(t: Tr, message: string | null | undefined): string {
  if (isRateLimited(message)) return t("auth.rateLimited", "Too many attempts in a short time. Please wait a few minutes and try again.");
  return t("auth.sendFailed", "We couldn't send that just now. Try again in a minute, or email {{support}}.", { support: AUTH_SUPPORT_EMAIL });
}

/** Auth funnel telemetry: sign-ups fail silently in the wild otherwise. */
export function trackAuth(event: string, detail?: string): void {
  try {
    postTrackEvent({ testName: "auth_funnel", variant: event.slice(0, 30), eventType: "conversion", metadata: { detail: detail?.slice(0, 120) ?? null } });
  } catch { /* never block auth on telemetry */ }
}
