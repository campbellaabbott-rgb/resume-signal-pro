/**
 * THE OWNER QUEUE'S ONE CLIENT (self-post R7): /admin/self-posts talks to the
 * self-post function's admin-* actions through `selfPostAdmin()` only.
 *
 * Access is the owner dashboards' own: AdminAuthGate keeps the key the owner
 * pasted for this browser session, and every call carries it as x-admin-key
 * (adminAuthHeaders). The function checks it (lock-out, then a constant-time
 * match) before it reads a row; this file decides nothing.
 *
 * A call comes back as { ok: true, data } or { ok: false, status, code,
 * reason }: 401 is "the key is wrong", 409 "the post changed or the move is
 * not allowed", 503 "try again" (for instance before the queue's migration is
 * applied).
 */
import { supabase } from "@/integrations/supabase/client";
import { adminAuthHeaders } from "@/lib/admin-auth";
import { SELF_POST_FUNCTION } from "@/config/self-post";

export type AdminAction =
  | "admin-list" | "admin-decide" | "admin-remove" | "admin-suspend" | "admin-ban" | "admin-employer"
  | "admin-report" | "admin-rules" | "admin-recheck" | "admin-audit";

/** The reason codes the poster's dashboard and the decision mail both name (src/components/self-post/labels.ts REASON_LABELS). */
export const DECISION_REASONS = [
  "misleading_pay", "apply_link", "fees", "personal_data", "discriminatory", "duplicate", "not_real", "prohibited", "not_authorised", "other",
] as const;
export type DecisionReason = (typeof DECISION_REASONS)[number];

export type AdminResult<T> = { ok: true; data: T } | { ok: false; status: number; code: string; reason?: string };

type Transport = (action: AdminAction, body: Record<string, unknown>, headers: Record<string, string>) => Promise<{ status: number; data: unknown }>;

const statusOf = (error: unknown): number =>
  Number((error as { context?: { status?: unknown } } | null)?.context?.status ?? 0) || 0;

async function bodyOf(error: unknown): Promise<unknown> {
  const ctx = (error as { context?: { json?: () => Promise<unknown> } } | null)?.context;
  try {
    return typeof ctx?.json === "function" ? await ctx.json() : null;
  } catch {
    return null;
  }
}

const supabaseTransport: Transport = async (action, body, headers) => {
  const { data, error } = await supabase.functions.invoke(SELF_POST_FUNCTION, { body: { action, ...body }, headers });
  if (!error) return { status: 200, data };
  return { status: statusOf(error) || 502, data: (await bodyOf(error)) ?? data ?? null };
};

let transport: Transport = supabaseTransport;
/** Tests swap the transport; production always uses supabase. */
export function setSelfPostAdminTransport(t: Transport | null): void {
  transport = t ?? supabaseTransport;
}

export async function selfPostAdmin<T = Record<string, unknown>>(action: AdminAction, body: Record<string, unknown> = {}): Promise<AdminResult<T>> {
  try {
    const { status, data } = await transport(action, body, adminAuthHeaders());
    if (status >= 200 && status < 300) return { ok: true, data: data as T };
    const d = (data ?? {}) as { code?: unknown; reason?: unknown; error?: unknown };
    return {
      ok: false, status,
      code: typeof d.code === "string" ? d.code : status === 401 ? "unauthorized" : "failed",
      reason: typeof d.reason === "string" ? d.reason : typeof d.error === "string" ? d.error : undefined,
    };
  } catch {
    return { ok: false, status: 0, code: "network" };
  }
}

/** What the owner is told when a call did not go through. */
export function adminFailure(result: AdminResult<unknown>): string {
  if (result.ok) return "";
  const r = result as { ok: false; status: number; code: string; reason?: string };
  if (r.status === 401) return "The admin key was refused. Sign in to the dashboard again.";
  if (r.status === 429) return "Too many wrong tries. Try again in 15 minutes.";
  if (r.code === "changed") return "This post changed since you loaded it. Refresh the queue and read it again.";
  if (r.status === 503) return "The server could not do that just now (is the self-post deploy complete?). Try again shortly.";
  if (r.code === "network") return "Could not reach the server.";
  return `Refused: ${r.code}${r.reason ? ` (${r.reason})` : ""}`;
}
