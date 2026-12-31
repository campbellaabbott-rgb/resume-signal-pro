/**
 * WHAT A REFUSED FREE SCAN SAYS (accounts round 5, the "free-scan 429").
 *
 * The page toasted whatever the edge-error parser made of the scanner's
 * answer, and the scanner's answers are English sentences:
 *   - a busy model is a 429 with "Service busy. Please try again in a
 *     moment." and no code, so it was titled "Too many requests" like a
 *     reached limit;
 *   - the network's hourly request budget (code rate_limited_budget) said
 *     "This tool has had too many requests" with no time;
 *   - the real daily limit was the server's English sentence, in every
 *     language, and said nothing of what still works free;
 *   - a too-short résumé, a timeout, a dropped connection and a server error
 *     were English or generic, and none said the résumé was still on the page.
 *
 * Now every answer is sorted into one kind, and each kind is said in the
 * reader's language (the freeScanPage.refusal strings), says when a limit
 * resets, says what still works free, and offers the next step. A signed-out
 * visitor at the daily limit is told a free account scans more a day because
 * it does (FREE_SCANS_PER_DAY 7, SIGNED_IN_SCANS_PER_DAY 15, the server's
 * own two numbers); a signed-in one is not told to sign in.
 *
 * Both scanners are read: the primary's answer (status + JSON body + the
 * parser's errorCode) and the streaming fork's error event (its body only).
 * Pure: the caller hands in t().
 */
import { FREE_SCANS_PER_DAY, SIGNED_IN_SCANS_PER_DAY } from "@/config/scan-allowance";

export type ScanRefusalKind =
  | "daily_limit"
  | "budget"
  | "busy"
  | "too_short"
  | "too_long"
  | "region"
  | "timeout"
  | "network"
  | "outage"
  | "other";

export interface ScanRefusalInput {
  /** The primary's HTTP status (absent for the fork, a timeout or no answer). */
  httpStatus?: number;
  /** The answer's JSON body (the primary's error body, or the fork's error event). */
  body?: Record<string, unknown> | null;
  /** The edge-error parser's telemetry code (resilient-edge-function's error.errorCode). */
  errorCode?: string;
  /** The parser's own words, used only for a kind this module does not know. */
  title?: string;
  description?: string;
}

export interface ScanRefusalCopy {
  kind: ScanRefusalKind;
  title: string;
  description: string;
  /** Pressing "Try again" can help (the résumé is kept on the page). */
  retry: boolean;
  /** The daily limit: the page opens its free-account / Pro dialog. */
  upsell: boolean;
  /** Hours until the daily limit resets, as the server counted them, else null. */
  resetHours: number | null;
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** The answers that mean "busy, try again in a minute", by machine code. */
const BUSY_CODES = new Set([
  "model_busy",
  "limiter_unavailable",
  "busy",
  "rate_limited_global",
  "rate_limited_network",
  "ai_unavailable",
  "deadline_passed",
]);
/** The same, by the parser's telemetry code. */
const BUSY_ERROR_CODES = new Set([
  "AI_BUSY",
  "AI_UNAVAILABLE",
  "SERVICE_UNAVAILABLE",
  "BAD_GATEWAY",
  "CIRCUIT_OPEN",
  "CIRCUIT_OPENED_DURING_RETRY",
]);
const TIMEOUT_ERROR_CODES = new Set(["CLIENT_TIMEOUT", "GATEWAY_TIMEOUT", "AI_TIMEOUT"]);
const NETWORK_ERROR_CODES = new Set(["NETWORK_ERROR", "RELAY_ERROR"]);

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Which kind of refusal an answer is. */
export function scanRefusalKind(input: ScanRefusalInput): ScanRefusalKind {
  const body = input.body ?? null;
  const code = str(body?.code);
  const sentence = str(body?.error);
  const status = input.httpStatus;

  // A spent day: the fork names it; the primary answers 429 + rateLimited
  // with no code (or this one). The network's hourly budget is not a day.
  if (code === "daily_scan_limit") return "daily_limit";
  if (code === "rate_limited_budget") return "budget";
  if (body?.rateLimited === true && !code && (status === 429 || status === undefined)) return "daily_limit";
  if (BUSY_CODES.has(code)) return "busy";
  if (code === "too_short" || /doesn't look like a complete resume/i.test(sentence)) return "too_short";
  if (/too long/i.test(sentence) && (status === 400 || status === undefined)) return "too_long";
  if (code === "geo_blocked" || /not available in your region/i.test(sentence)) return "region";
  // A 429 that is no limit of the visitor's: the model gateway was busy
  // ("Service busy. Please try again in a moment.", no code).
  if (status === 429) return "busy";
  const ec = input.errorCode ?? "";
  if (TIMEOUT_ERROR_CODES.has(ec) || status === 504) return "timeout";
  if (NETWORK_ERROR_CODES.has(ec)) return "network";
  if (BUSY_ERROR_CODES.has(ec) || status === 503 || status === 502) return "busy";
  if (typeof status === "number" && status >= 500) return "outage";
  if (status === undefined && (ec === "UNKNOWN" || ec === "SERVER_ERROR" || ec === "NON_2XX")) return "outage";
  return "other";
}

/** The toast for a refused scan, in the reader's language. */
export function scanRefusalCopy(
  t: Translate,
  input: ScanRefusalInput,
  ctx: { signedIn: boolean; resumeLength?: number },
): ScanRefusalCopy {
  const kind = scanRefusalKind(input);
  const body = input.body ?? null;
  const base = { kind, retry: false, upsell: false, resetHours: null as number | null };
  const kept = t("freeScanPage.refusal.kept");
  const stillFree = t("freeScanPage.refusal.stillFree");

  switch (kind) {
    case "daily_limit": {
      const limit = num(body?.scansLimit) ?? (ctx.signedIn ? SIGNED_IN_SCANS_PER_DAY : FREE_SCANS_PER_DAY);
      const hours = num(body?.hoursUntilReset);
      const resetHours = hours === null ? null : Math.ceil(hours);
      const parts = [
        t("freeScanPage.refusal.dailyUsed", { limit }),
        resetHours === null ? t("freeScanPage.refusal.dailyResetUnknown") : t("freeScanPage.refusal.dailyReset", { hours: resetHours }),
        // Only true for a visitor who is not signed in: an account scans more.
        !ctx.signedIn && SIGNED_IN_SCANS_PER_DAY > FREE_SCANS_PER_DAY ? t("freeScanPage.refusal.dailySignIn", { limit: SIGNED_IN_SCANS_PER_DAY }) : "",
        ctx.signedIn && body?.mailboxUnproven === true ? t("freeScanPage.refusal.dailyUnproven") : "",
        stillFree,
      ];
      return { ...base, upsell: true, resetHours, title: t("homepage.toast.dailyScanLimitReached"), description: parts.filter(Boolean).join(" ") };
    }
    case "budget": {
      const seconds = num(body?.retryAfterSeconds) ?? 3600;
      const minutes = Math.max(1, Math.round(seconds / 60));
      return {
        ...base,
        title: t("freeScanPage.toast.budgetTitle"),
        description: `${t("freeScanPage.toast.budgetBody", { minutes })} ${stillFree}`,
      };
    }
    case "busy":
      return { ...base, retry: true, title: t("freeScanPage.toast.busyTitle"), description: `${t("freeScanPage.toast.busyBody")} ${kept}` };
    case "too_short":
      return {
        ...base,
        title: t("freeScanPage.refusal.tooShortTitle"),
        description: t("freeScanPage.refusal.tooShortBody", { min: SCAN_MIN_CHARS, count: ctx.resumeLength ?? 0 }),
      };
    case "too_long":
      return { ...base, title: t("homepage.toast.resumeTooLong"), description: t("freeScanPage.refusal.tooLongBody") };
    case "region":
      return { ...base, title: t("freeScanPage.refusal.regionTitle"), description: t("freeScanPage.refusal.regionBody") };
    case "timeout":
      return { ...base, retry: true, title: t("freeScanPage.refusal.timeoutTitle"), description: `${t("freeScanPage.refusal.timeoutBody")} ${kept}` };
    case "network":
      return { ...base, retry: true, title: t("freeScanPage.refusal.networkTitle"), description: `${t("freeScanPage.refusal.networkBody")} ${kept}` };
    case "outage":
      return { ...base, retry: true, title: t("freeScanPage.refusal.outageTitle"), description: `${t("freeScanPage.refusal.outageBody")} ${kept}` };
    default:
      // An answer this module does not know: the parser's words can be the
      // server's English, so the outage copy is said, with no retry for a
      // refusal (review L1).
      return { ...base, title: t("freeScanPage.refusal.outageTitle"), description: `${t("freeScanPage.refusal.outageBody")} ${kept}` };
  }
}

/** The scanners' floor (free-keyword-scan and its fork refuse a shorter résumé with a 400). */
export const SCAN_MIN_CHARS = 120;

/**
 * WHAT A FAILED RÉSUMÉ UPLOAD SAYS WHEN THE PARSER NAMED NO CODE (round 5,
 * audit L20): a timeout, a dropped connection, a busy or broken parser, a
 * file over the size cap, or an answer with no text. Each says what to try,
 * and pasting the text works while a file cannot be read, so it is offered.
 * Null when the answer is none of these (the caller keeps its own words).
 */
export function uploadFailureCopy(
  t: Translate,
  input: { httpStatus?: number; errorCode?: string; noText?: boolean },
): { title: string; description: string } | null {
  const ec = input.errorCode ?? "";
  if (input.noText) return { title: t("freeScanPage.upload.noTextTitle"), description: t("freeScanPage.upload.noTextBody") };
  if (input.httpStatus === 413) return { title: t("homepage.toast.fileTooLarge"), description: t("homepage.toast.fileTooLargeDescription") };
  if (TIMEOUT_ERROR_CODES.has(ec) || input.httpStatus === 504) return { title: t("freeScanPage.upload.timeoutTitle"), description: t("freeScanPage.upload.timeoutBody") };
  if (NETWORK_ERROR_CODES.has(ec)) return { title: t("freeScanPage.upload.networkTitle"), description: t("freeScanPage.upload.networkBody") };
  if (BUSY_ERROR_CODES.has(ec) || input.httpStatus === 429 || input.httpStatus === 502 || input.httpStatus === 503) {
    return { title: t("freeScanPage.upload.busyTitle"), description: t("freeScanPage.upload.busyBody") };
  }
  if ((typeof input.httpStatus === "number" && input.httpStatus >= 500) || ec === "UNKNOWN" || ec === "SERVER_ERROR" || ec === "NON_2XX") {
    return { title: t("freeScanPage.upload.failedTitle"), description: t("freeScanPage.upload.failedBody") };
  }
  return null;
}
