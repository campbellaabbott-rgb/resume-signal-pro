/**
 * ONE RULE FOR EVERY SERVER CALL THE ACCOUNT'S SETTINGS CARDS AND THE SIGN-IN
 * PAGE MAKE (owner, 2026-12-19: "make sure all of these tools for the accounts
 * work anytime someone uses them").
 *
 *   - A call that has not answered in CALL_TIMEOUT_MS is given up as a
 *     timeout: the card says so and offers Try again; it never spins forever.
 *   - A rate-limit answer (429, "rate limit", "too many") is its own outcome,
 *     with its own sentence, and is never retried automatically.
 *   - Nothing here retries on its own: every retry is a person's press.
 *
 * Pure apart from setTimeout, so the tests drive it with fake timers.
 */

/** The longest any account call may take before the card says it timed out. */
export const CALL_TIMEOUT_MS = 15_000;

export class CallTimeout extends Error {
  constructor() {
    super("call_timeout");
    this.name = "CallTimeout";
  }
}

/** The promise's answer, or a CallTimeout rejection once `ms` passes first. */
export function withTimeout<T>(p: PromiseLike<T>, ms: number = CALL_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new CallTimeout()), ms);
    Promise.resolve(p).then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

export type CallFailure = "timeout" | "rateLimited" | "network" | "refused";

const RATE_RE = /\b429\b|rate[ _-]?limit|too many|over_request_rate_limit|over_email_send_rate_limit/i;
const NETWORK_RE = /failed to fetch|network ?error|networkerror|load failed|fetch failed|ERR_INTERNET|offline/i;

/** What went wrong with an answer, read from an error, a thrown value, or a {error} result. */
export function failureOf(e: unknown): CallFailure {
  if (e instanceof CallTimeout) return "timeout";
  const anyE = e as { status?: unknown; code?: unknown; message?: unknown; name?: unknown; context?: { status?: unknown } } | null | undefined;
  const status = Number(anyE?.status ?? anyE?.context?.status ?? NaN);
  if (status === 429) return "rateLimited";
  const text = `${String(anyE?.code ?? "")} ${String(anyE?.message ?? (typeof e === "string" ? e : ""))}`;
  if (RATE_RE.test(text)) return "rateLimited";
  if (anyE?.name === "AuthRetryableFetchError" || anyE?.name === "FunctionsFetchError" || NETWORK_RE.test(text) || e instanceof TypeError) return "network";
  return "refused";
}

type Tr = (key: string, fallback: string, vars?: Record<string, unknown>) => string;

/** The sentence a card shows for a failure; a refusal falls back to the card's own words. */
export function failureText(t: Tr, kind: CallFailure, refusedText: string): string {
  if (kind === "timeout") return t("settingsCards.call.timeout", "That took too long to answer, so nothing is shown as done. Check your connection and try again.");
  if (kind === "rateLimited") return t("settingsCards.call.rateLimited", "Too many tries in a short time. Wait a few minutes, then try again.");
  if (kind === "network") return t("settingsCards.call.network", "We couldn't reach our server. Check your connection and try again.");
  return refusedText;
}
