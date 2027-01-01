/**
 * What every self-post action is handed (self-post R2): the database, the
 * clock, the network (fetch + resolver + MX), the environment, and the caller.
 * index.ts builds it from the edge runtime; the tests build it from PGlite and
 * fakes, so the same code runs in both.
 */
import type { Db, Row } from "./db.ts";
import type { Resolver } from "./net-guard.ts";
import type { MxLookup } from "./dns.ts";
import type { FetchFn } from "./fetch-chain.ts";
import { LIMITS, MAIL_FROM, MAIL_SENDER_DOMAIN } from "./config.ts";
import { sellerFooterHtml, sellerFooterText } from "../../_shared/seller.ts";
import { CUSTOMER_REPLY_TO } from "../../_shared/customer-mail.ts";

export interface Deps {
  db: Db;
  now: () => Date;
  env: (k: string) => string | undefined;
  fetch: FetchFn;
  resolve: Resolver;
  mx: MxLookup;
  /** The auth server's getUser (anon-key client); without it websiteSessionOf asks over fetch. */
  auth?: { getUser: (jwt: string) => Promise<{ data: { user: unknown } | null; error: unknown }> };
  /** An account's own address, read by the owner's queue (self-post R7) through the auth admin API; absent in tests that need none. */
  userEmail?: (userId: string) => Promise<string | null>;
}

export interface User {
  id: string;
  email: string | null;
  identities?: Array<{ provider?: string | null; identity_data?: Record<string, unknown> | null; last_sign_in_at?: string | null }> | null;
}

export interface Caller {
  user: User;
  jwt: string;
  /** Keyed hash of the caller's network (networkBucket), never the address. */
  network: string;
  headers: Headers;
}

/** A refusal the pages explain: { code } with a 4xx (src/lib/self-post/api.ts SELF_POST_ERROR_CODES). */
export class Refusal extends Error {
  constructor(readonly status: number, readonly code: string, readonly detail: Record<string, unknown> = {}) { super(code); }
}
export const refuse = (status: number, code: string, detail: Record<string, unknown> = {}) => new Refusal(status, code, detail);

/** The server could not do what it needed to (a limiter, DNS, the queue): retryable, never "no". */
export class Unavailable extends Error {
  constructor(readonly what: string) { super(what); }
}

/** The secret everything keyed is keyed with: never empty in production (the service key is always set). */
export function secretOf(deps: Deps): string {
  return deps.env("SELF_POST_SECRET") || deps.env("SUPABASE_SERVICE_ROLE_KEY") || "";
}

export const nowIso = (deps: Deps) => deps.now().toISOString();

/**
 * One count at a door. Over the limit → 429 rate_limited; the counter could
 * not be read → Unavailable (fail closed: no limit read is no request served).
 */
export async function take(deps: Deps, limit: readonly [string, number, number], bucket: string): Promise<void> {
  const [door, max, mins] = limit;
  let ok: unknown;
  try {
    ok = await deps.db.rpc("mail_door_take", { p_door: door, p_bucket: bucket.slice(0, 64), p_max: max, p_window_minutes: mins });
  } catch {
    throw new Unavailable(`limit ${door}`);
  }
  if (ok !== true) throw refuse(429, "rate_limited", { limit: door, retryAfterMin: mins });
}

/** A count handed back when the thing it paid for never happened (a mail that was not queued). Best effort. */
export async function giveBack(deps: Deps, limit: readonly [string, number, number], bucket: string): Promise<void> {
  try {
    await deps.db.rpc("mail_door_give", { p_door: limit[0], p_bucket: bucket.slice(0, 64), p_window_minutes: limit[2] });
  } catch { /* best effort */ }
}

export { LIMITS };

/** One audit row (self_post_events is append-only; the database dates it). */
export async function logEvent(deps: Deps, e: {
  post_id?: string | null; domain?: string | null; user_id?: string | null;
  actor: "poster" | "colleague" | "owner" | "system" | "reporter"; action: string;
  from_status?: string | null; to_status?: string | null; reason_code?: string | null; note?: string | null; owner_key_fp?: string | null;
}): Promise<Row | null> {
  return await deps.db.insert("self_post_events", {
    post_id: e.post_id ?? null, domain: e.domain ?? null, user_id: e.user_id ?? null, actor: e.actor, action: e.action.slice(0, 60),
    from_status: e.from_status ?? null, to_status: e.to_status ?? null, reason_code: e.reason_code?.slice(0, 60) ?? null,
    note: e.note ? e.note.slice(0, 2000) : null, owner_key_fp: e.owner_key_fp ?? null,
  });
}

export const mailFooter = () => ({ html: sellerFooterHtml(), text: sellerFooterText() });

/**
 * Queue one mail on the site's existing queue (enqueue_email → pgmq, drained
 * by process-email-queue, Lovable first and Resend as the fallback). The
 * auth_emails queue is the one a job drains (transactional_emails has no
 * drain: send-scan-report/sequence-offered.ts); a posting code is security
 * mail the person asked for a moment ago, exactly what that queue carries, and
 * its 15-minute delivery window is inside the code's 30 minutes.
 * A pending email_send_log row is written first, as auth-email-hook does.
 * Returns false when the queue refused (the caller hands its counts back).
 */
export async function queueMail(deps: Deps, m: { to: string; subject: string; html: string; text: string; label: string; idempotencyKey: string }): Promise<boolean> {
  const messageId = crypto.randomUUID();
  try {
    await deps.db.insert("email_send_log", { message_id: messageId, template_name: m.label, recipient_email: m.to, status: "pending" });
  } catch { /* the log is a record, not a gate */ }
  try {
    await deps.db.rpc("enqueue_email", {
      queue_name: "auth_emails",
      payload: {
        message_id: messageId,
        idempotency_key: m.idempotencyKey,
        to: m.to,
        from: MAIL_FROM,
        sender_domain: MAIL_SENDER_DOMAIN,
        reply_to: CUSTOMER_REPLY_TO,
        subject: m.subject,
        html: m.html,
        text: m.text,
        purpose: "transactional",
        label: m.label,
        queued_at: nowIso(deps),
      },
    });
    return true;
  } catch {
    try {
      await deps.db.insert("email_send_log", { message_id: messageId, template_name: m.label, recipient_email: m.to, status: "failed", error_message: "Failed to enqueue email" });
    } catch { /* record only */ }
    return false;
  }
}
