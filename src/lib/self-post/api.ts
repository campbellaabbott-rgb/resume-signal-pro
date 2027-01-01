/**
 * THE ONE CLIENT FOR THE self-post FUNCTION (design 2026-12-31 §2, §4.1, §12;
 * round R5). Every poster page talks to the function through `selfPost()`
 * and nothing else, so the request and answer shapes R2 must serve are the
 * types below and nowhere else (r5.md lists them for R2).
 *
 * Every call is POST { action, ...body } with the signed-in session's JWT
 * (supabase.functions.invoke adds it). The function is the only judge: what
 * the form checks before sending is a courtesy, the server runs every rule
 * again (design §2.3).
 *
 * WHAT A CALL CAN COME BACK AS (`SelfPostResult`):
 *   ok            the answer
 *   unavailable   the function is not deployed or could not be reached (404,
 *                 a relay or network failure). The pages show "posting opens
 *                 soon", never a broken form.
 *   closed        403 self_post_closed: the server's switch is off.
 *   signedOut     401: the session is gone; the page sends the poster to sign in.
 *   refused       a 4xx with a code the page explains (SelfPostErrorCode).
 *   failed        anything else; `retryable` says whether trying again can help.
 *
 * A TRANSPORT SEAM. Tests (and the dev-only demo, demo-transport.ts) swap the
 * transport with setSelfPostTransport; production always uses supabase.
 */
import type { PostFields, RuleResult } from "../../../supabase/functions/self-post/checks/types.ts";
import { SELF_POST_FUNCTION } from "@/config/self-post";

export type { PostFields } from "../../../supabase/functions/self-post/checks/types.ts";

export type PostKind = "role" | "project";
export type PosterKind = "company" | "agency" | "individual";
export type PostStatus = "draft" | "waiting_review" | "live" | "rejected" | "closed" | "expired" | "removed" | "suspended";
export type CloseReason = "filled" | "no_longer" | "mistake";

/** One employer identity the account holds: a work-email proof at a registrable domain (design §2.2). */
export interface DomainClaim {
  domain: string;
  /** The address the code went to, masked by the server ("j***@acme.com"). */
  workEmailMasked: string;
  status: "pending" | "verified" | "revoked";
  displayName: string;
  isAgency: boolean;
  /** Why the agency label is on: the poster said so, the catalogue, the name screen, or the owner. */
  agencyBasis?: "declared" | "catalogue" | "name_screen" | "owner" | null;
  verifiedAt?: string | null;
  /** A proof is current for 180 days; creating or renewing needs a current one. */
  proofExpiresAt?: string | null;
  /** The employer row: held (every post reviewed) or banned (nothing posts). */
  employerStatus?: "active" | "held" | "banned";
}

/** The individual identity (projects only, design §12.1). */
export interface IndividualIdentity {
  /** First name + last initial, shown on every card. */
  displayName: string;
  profileUrl?: string | null;
  /** The account's code-proven email, masked. */
  provenEmailMasked: string;
  status: "active" | "suspended";
  /** Lower limits for individuals: 2 live, 4 a month (the server enforces them). */
  liveProjects: number;
  projectsThisMonth: number;
}

export interface PosterProfile {
  /** The poster terms box was ticked at `termsVersion` (design §7.1, review L8). */
  termsAccepted: boolean;
  termsVersion?: string | null;
  /** The version the server wants accepted now. */
  currentTermsVersion: string;
  status: "active" | "suspended";
  suspendedReason?: string | null;
}

export interface MeAnswer {
  poster: PosterProfile | null;
  domains: DomainClaim[];
  individual: IndividualIdentity | null;
}

export interface StatusAnswer {
  /** The server's switches (job_board_meta self_post_open / self_post_projects_open). */
  open: boolean;
  projectsOpen: boolean;
  /** The terms version a new poster accepts. */
  termsVersion: string;
}

/** A refusal the poster can fix, or (reviewable) turn into a review request. */
export interface PosterRefusal {
  rule: string;
  /** Phrase-based refusals the poster may send to review with a note (design §4, review M4). */
  reviewable: boolean;
  /** What matched, in the server's words (the matched phrase, the host). */
  evidence: Array<{ detail: string; match?: string }>;
}

/** One post as the poster's dashboard lists it. */
export interface PostSummary {
  id: string;
  /** The 10-char public key (design §3.2). */
  key: string;
  kind: PostKind;
  posterKind: PosterKind;
  /** company/agency posts: the registrable domain; individuals: null. */
  domain: string | null;
  displayName: string;
  title: string;
  status: PostStatus;
  /** A flagged edit or renewal waits while the live revision stays up (design §4.1). */
  pendingKind: "submit" | "edit" | "renewal" | null;
  postedAt: string | null;
  firstPostedAt: string | null;
  expiresAt: string | null;
  renewals: number;
  closedAt?: string | null;
  closeReason?: CloseReason | string | null;
  /** The owner's reason code on a rejection or a removal (design §5), shown in the poster's language. */
  decisionReason?: string | null;
  /** Live posts: where seekers see it (/jobs/posting/rb/<token>/<key> or /projects/<token>/<key>). */
  publicPath?: string | null;
  /** The author, or a colleague at the same domain (design §4.1, review L3). */
  byMe: boolean;
  updatedAt: string;
}

export interface PostDetail {
  post: PostSummary;
  /** What the form edits: the draft, else the newest revision. */
  fields: PostFields;
  /** The last submission's refusals, when it was refused. */
  refusals?: PosterRefusal[];
}

export interface SubmitAnswer {
  post: PostSummary;
  /** live: on the board now; waiting_review: a person checks it; refused: still a draft, reasons below. */
  outcome: "live" | "waiting_review" | "refused";
  refusals: PosterRefusal[];
}

export type VerifyPurpose = "domain" | "individual";

/** Requests and answers, by action. R2 serves exactly these. */
export interface SelfPostActions {
  status: { req: Record<string, never>; res: StatusAnswer };
  me: { req: Record<string, never>; res: MeAnswer };
  "accept-terms": { req: { termsVersion: string }; res: { poster: PosterProfile } };
  /**
   * Mail a 6-digit code (design §2.2: code only, no link). For a domain: the
   * work address, the organisation's name and the required agency answer.
   * For an individual: the account's own address (the server reads it), the
   * public name and an optional profile link. The answer never says whether
   * an address exists (enumeration, §8).
   */
  "verify-request":
    | { req: { purpose: "domain"; email: string; displayName: string; isAgency: boolean; locale: string }; res: { sent: true; domain: string; resendAfterSec: number; codeExpiresInMin: number } }
    | { req: { purpose: "individual"; displayName: string; profileUrl?: string; locale: string }; res: { sent: true; resendAfterSec: number; codeExpiresInMin: number; emailMasked: string } };
  "verify-confirm":
    | { req: { purpose: "domain"; domain: string; code: string }; res: { domain: DomainClaim } }
    | { req: { purpose: "individual"; code: string }; res: { individual: IndividualIdentity } };
  /** Save the form as a draft (design §2.3: "saved as a draft on every step"). */
  "draft-save": { req: { postId?: string; kind: PostKind; domain: string | null; fields: PostFields }; res: { postId: string; savedAt: string } };
  submit: { req: { postId: string; fields: PostFields; locale: string }; res: SubmitAnswer };
  "my-posts": { req: Record<string, never>; res: { posts: PostSummary[] } };
  "get-post": { req: { postId: string }; res: PostDetail };
  renew: { req: { postId: string }; res: SubmitAnswer };
  close: { req: { postId: string; reason: CloseReason }; res: { post: PostSummary } };
  /** Waiting → draft, or drop a waiting edit (design §4.1). */
  withdraw: { req: { postId: string }; res: { post: PostSummary } };
}
export type SelfPostAction = keyof SelfPostActions;

/** Every refusal code the pages explain. Anything else reads as a plain failure. */
export const SELF_POST_ERROR_CODES = [
  "self_post_closed",
  "projects_closed",
  "terms_required",
  "free_mail",
  "disposable_mail",
  "vendor_domain",
  "own_domain",
  "no_mx",
  "psl_private",
  "mail_host_not_registrable",
  "bad_email",
  "code_wrong",
  "code_expired",
  "code_tries",
  "proof_lapsed",
  "domain_banned",
  "poster_suspended",
  "rate_limited",
  "resend_too_soon",
  "individual_role",
  "individual_limit",
  "live_cap",
  "not_in_window",
  "max_renewals",
  "not_found",
  "bad_request",
  "eu_not_yet",
] as const;
export type SelfPostErrorCode = (typeof SELF_POST_ERROR_CODES)[number];

export type SelfPostResult<T> =
  | { ok: true; data: T }
  | { ok: false; kind: "unavailable" }
  | { ok: false; kind: "closed" }
  | { ok: false; kind: "signedOut" }
  | { ok: false; kind: "refused"; code: SelfPostErrorCode; status: number; detail?: Record<string, unknown> }
  | { ok: false; kind: "failed"; retryable: boolean; status?: number };

/** A failed result. The app compiles without strictNullChecks, where `!r.ok` does not narrow the union, so callers read a failure through this. */
export type SelfPostFailure = Exclude<SelfPostResult<unknown>, { ok: true }>;
export const failureOf = (r: SelfPostResult<unknown>): SelfPostFailure => r as SelfPostFailure;

/** What a transport returns: the HTTP status (0 = it never arrived) and the parsed JSON body. */
export interface TransportAnswer { status: number; body: unknown }
export type SelfPostTransport = (action: string, body: Record<string, unknown>) => Promise<TransportAnswer>;

/** The production transport: supabase.functions.invoke, with the status read off an error answer. */
async function supabaseTransport(action: string, body: Record<string, unknown>): Promise<TransportAnswer> {
  // Loaded on first call, so this module stays light for the pages that only read its types.
  const { supabase } = await import("@/integrations/supabase/client");
  const { data, error } = await supabase.functions.invoke(SELF_POST_FUNCTION, { body: { action, ...body } });
  if (!error) return { status: 200, body: data };
  const ctx = (error as { context?: { status?: number; clone?: () => Response; json?: () => Promise<unknown> } }).context;
  const status = typeof ctx?.status === "number" ? ctx.status : 0;
  let parsed: unknown = null;
  try {
    const res = typeof ctx?.clone === "function" ? ctx.clone() : ctx;
    parsed = res && typeof (res as Response).json === "function" ? await (res as Response).json() : null;
  } catch {
    parsed = null;
  }
  return { status, body: parsed };
}

let transport: SelfPostTransport = supabaseTransport;

/** Tests and the dev-only demo swap the transport; pass null to restore the real one. */
export function setSelfPostTransport(next: SelfPostTransport | null): void {
  transport = next ?? supabaseTransport;
}

const isCode = (c: unknown): c is SelfPostErrorCode => typeof c === "string" && (SELF_POST_ERROR_CODES as readonly string[]).includes(c);

/** The code of an error body: { code } or { error: { code } } (both shapes exist in this codebase). */
function codeOf(body: unknown): unknown {
  if (!body || typeof body !== "object") return undefined;
  const b = body as { code?: unknown; error?: unknown };
  if (b.code !== undefined) return b.code;
  if (b.error && typeof b.error === "object") return (b.error as { code?: unknown }).code;
  return undefined;
}

/** Reads one transport answer into a result. Exported for the tests. */
export function readAnswer<T>(answer: TransportAnswer): SelfPostResult<T> {
  const { status, body } = answer;
  if (status >= 200 && status < 300) {
    if (body === null || typeof body !== "object") return { ok: false, kind: "failed", retryable: true, status };
    return { ok: true, data: body as T };
  }
  const code = codeOf(body);
  // Not deployed (Supabase answers 404 for an unknown function), never arrived, or the relay failed.
  // Supabase's own gateway answers with its own codes (NOT_FOUND, BOOT_ERROR): anything not ours there is "not deployed".
  if (status === 0 || ((status === 404 || status === 502 || status === 503) && !isCode(code))) return { ok: false, kind: "unavailable" };
  if (status === 401) return { ok: false, kind: "signedOut" };
  if (code === "self_post_closed") return { ok: false, kind: "closed" };
  if (isCode(code) && status >= 400 && status < 500) {
    const detail = body && typeof body === "object" ? (body as Record<string, unknown>) : undefined;
    return { ok: false, kind: "refused", code, status, detail };
  }
  return { ok: false, kind: "failed", retryable: status >= 500 || status === 429, status };
}

/** Calls one action. Never throws: a thrown transport is "unavailable". */
export async function selfPost<A extends SelfPostAction>(
  action: A,
  body: SelfPostActions[A]["req"],
): Promise<SelfPostResult<SelfPostActions[A]["res"]>> {
  try {
    const answer = await transport(action, body as Record<string, unknown>);
    return readAnswer<SelfPostActions[A]["res"]>(answer);
  } catch {
    return { ok: false, kind: "unavailable" };
  }
}

/** The server's per-rule refusals, as the poster sees them (refuse outcomes only; flags stay with the owner). */
export function posterRefusals(results: RuleResult[] | undefined, reviewable: readonly string[]): PosterRefusal[] {
  return (results ?? [])
    .filter((r) => r.outcome === "refuse")
    .map((r) => ({ rule: r.rule, reviewable: reviewable.includes(r.rule), evidence: r.evidence.map((e) => ({ detail: e.detail, ...(e.match ? { match: e.match } : {}) })) }));
}
