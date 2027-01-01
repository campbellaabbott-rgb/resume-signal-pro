/**
 * THE APPLY KIT ON ITS TRACKER ROW (acct round 1, 2026-12-24). Shared by the
 * co-pilot and the row's own Apply kit, so both save, read and explain a kit
 * the same way. Moved out of ApplyCopilotPanel so the row kit does not import
 * the whole co-pilot.
 */
import { supabase } from "@/integrations/supabase/client";
import type { ApplyPackageData } from "@/components/ApplyAssistantResults";
import { normalizeBuilderResume } from "@/types/resume-builder";

/**
 * WHETHER A 402 IS A PURCHASE QUESTION (S13-084). generate-apply-package
 * answers 402 two ways: { requiresPurchase: true } when the caller has no
 * plan or kit purchase, and { retryable: false } when the AI gateway has run
 * out of credits. The panel told a paying member "Batch prep needs Pro" for
 * the second; only the first is that.
 */
export async function purchaseRequiredOf(error: unknown): Promise<boolean> {
  const ctx = (error as { context?: Response } | null)?.context;
  try {
    const copy = ctx && typeof ctx.clone === "function" ? ctx.clone() : ctx;
    const parsed = copy && typeof copy.json === "function" ? await copy.json() : null;
    return !!parsed && typeof parsed === "object" && (parsed as { requiresPurchase?: unknown }).requiresPurchase === true;
  } catch {
    return false;
  }
}

/**
 * AN AI OUTAGE, NOT A PURCHASE (S14X-109). The writers answer the AI
 * provider running out of credits as 503 { code: "ai_unavailable" } (older
 * builds sent a 402 without requiresPurchase); either way the batch stops and
 * says the service is down, never "needs Pro".
 */
export async function aiOutageOf(error: unknown): Promise<boolean> {
  const ctx = (error as { context?: Response } | null)?.context;
  const status = ctx?.status;
  if (status !== 402 && status !== 503) return false;
  try {
    const copy = ctx && typeof ctx.clone === "function" ? ctx.clone() : ctx;
    const parsed = copy && typeof copy.json === "function" ? await copy.json() : null;
    const b = (parsed && typeof parsed === "object" ? parsed : {}) as { code?: unknown; requiresPurchase?: unknown };
    return status === 503 ? b.code === "ai_unavailable" : b.requiresPurchase !== true;
  } catch {
    return false;
  }
}

const appsTable = () => (supabase as unknown as { from: (t: string) => any }).from("user_applications");

/** Saves a kit onto its row: false for an error, a row that did not change, or no answer. */
export async function saveKit(appId: string, kit: Record<string, unknown>): Promise<boolean> {
  try {
    const { data, error } = await appsTable().update({ kit, kit_generated_at: new Date().toISOString() }).eq("id", appId).select("id");
    return !error && Array.isArray(data) && data.length > 0;
  } catch { return false; }
}

export function toKit(raw: unknown): (ApplyPackageData & { coverLetter?: string }) | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!r.tailoredResume) return null;
  const jm = (r.jobMetadata ?? {}) as Record<string, unknown>;
  return {
    ...(r as unknown as ApplyPackageData),
    tailoredResume: normalizeBuilderResume(r.tailoredResume as Record<string, unknown>),
    // Defensive defaults: a truncated/legacy stored kit missing these would
    // otherwise crash ApplyAssistantResults (which reads jobMetadata.company
    // etc. directly). Belt-and-suspenders with the CardErrorBoundary below.
    jobMetadata: { company: String(jm.company ?? ""), roleTitle: String(jm.roleTitle ?? ""), applyMethodHint: String(jm.applyMethodHint ?? "") },
    skillGaps: Array.isArray(r.skillGaps) ? (r.skillGaps as string[]) : [],
    checklist: Array.isArray(r.checklist) ? (r.checklist as string[]) : [],
    coverLetter: typeof r.coverLetter === "string" ? r.coverLetter : undefined,
  };
}
