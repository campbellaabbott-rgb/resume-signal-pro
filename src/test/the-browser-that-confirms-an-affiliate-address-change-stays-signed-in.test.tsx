/**
 * THE BROWSER THAT CONFIRMS AN AFFILIATE ADDRESS CHANGE STAYS SIGNED IN
 * (AUTH-RLS-01's page half, the bug sweep of 2026-11-18).
 *
 * WHAT WAS WRONG. affiliate-account's email-confirm now ends every session of
 * the account but the one the confirming browser sends. The affiliate page
 * spent a #email= link with the token alone, so a signed-in affiliate who
 * opened the change link was signed out by their own click: the page showed
 * "Your email address is changed", reloaded the dashboard, the dashboard
 * answered "Invalid or expired session", the page signed out and printed that
 * raw English error right under the success toast, in every language.
 *
 * WHY IT IS NOT ONE WORD AT THE CALL. The stored session is read by
 * useAffiliateAuth's own first effect, after the page's first render, so a
 * link handled on that render sees no session at all. The page waits for the
 * stored session to be read, then sends it with the link.
 *
 * WHAT HOLDS NOW, on the page with the server faked to behave as the shipped
 * function does (a session the confirm does not carry is ended):
 *   - a signed-in affiliate's change link carries this browser's session;
 *   - the dashboard reloads under the success toast, with no error toast, and
 *     the browser is still signed in afterwards.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() };
vi.mock("sonner", () => ({ toast: { success: (...a: unknown[]) => toast.success(...a), error: (...a: unknown[]) => toast.error(...a), info: (...a: unknown[]) => toast.info(...a), warning: (...a: unknown[]) => toast.warning(...a) } }));

const TOKEN = "f".repeat(64);
const LINK = "a".repeat(64);
/** The sessions the fake server still honours. */
const live = new Set<string>();
const affiliate = { id: "a1", email: "moved@example.com", referral_code: "ab12cd34", commission_amount: 1000, status: "active", created_at: "2026-11-01T00:00:00Z", email_confirmed: true };
const stats = { total_clicks: 0, total_conversions: 0, total_revenue: 0, pending_payout: 0, paid_out: 0, conversion_rate: 0 };

const rpc = vi.fn(async (name: string, args?: { p_session_token?: string }) => {
  if (name === "get_affiliate_dashboard") {
    return live.has(String(args?.p_session_token))
      ? { data: { affiliate, stats, recent_conversions: [] }, error: null }
      : { data: null, error: { message: "Invalid or expired session" } };
  }
  return { data: [], error: null };
});
const invoke = vi.fn(async (fn: string, opts?: { body?: Record<string, unknown> }): Promise<{ data: unknown; error: unknown }> => {
  const body = opts?.body ?? {};
  if (fn === "affiliate-account" && body.action === "email-confirm") {
    // As the shipped function does: every session of the account ends but the
    // one the confirm carries.
    for (const s of [...live]) if (s !== body.sessionToken) live.delete(s);
    return { data: { status: "changed" }, error: null };
  }
  return { data: { status: "sent" }, error: null };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    channel: vi.fn(),
    rpc: (name: string, args?: { p_session_token?: string }) => rpc(name, args),
    functions: { invoke: (fn: string, opts?: { body?: Record<string, unknown> }) => invoke(fn, opts) },
  },
}));

import Affiliates from "../pages/Affiliates";

class NoResize { observe() {} unobserve() {} disconnect() {} }
const confirms = () => invoke.mock.calls.filter(([fn, opts]) => fn === "affiliate-account" && opts?.body?.action === "email-confirm");

beforeEach(() => {
  for (const f of Object.values(toast)) f.mockReset();
  invoke.mockClear();
  rpc.mockClear();
  live.clear();
  localStorage.clear();
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= NoResize;
});
afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); });

describe("a signed-in affiliate opens the change link", () => {
  it("sends this browser's session with the link, so the server keeps it", async () => {
    live.add(TOKEN);
    localStorage.setItem("affiliate_session", JSON.stringify({ affiliateId: "a1", email: "old@example.com", referralCode: "ab12cd34", sessionToken: TOKEN }));
    window.history.replaceState(null, "", `/affiliates#email=${LINK}`);
    await act(async () => { render(<MemoryRouter><Affiliates /></MemoryRouter>); });

    await waitFor(() => expect(confirms()).toHaveLength(1));
    expect(confirms()[0][1]?.body, "the change link was spent without this browser's session").toEqual({ action: "email-confirm", token: LINK, sessionToken: TOKEN });
    expect(window.location.hash).toBe("");
  });

  it("stays on the dashboard after the success toast, with no session error and still signed in", async () => {
    live.add(TOKEN);
    localStorage.setItem("affiliate_session", JSON.stringify({ affiliateId: "a1", email: "old@example.com", referralCode: "ab12cd34", sessionToken: TOKEN }));
    window.history.replaceState(null, "", `/affiliates#email=${LINK}`);
    await act(async () => { render(<MemoryRouter><Affiliates /></MemoryRouter>); });

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/address is changed/)));
    // The success reloads the dashboard: wait for the read that follows the confirm.
    await waitFor(() => {
      const after = invoke.mock.invocationCallOrder[invoke.mock.calls.findIndex(([, o]) => o?.body?.action === "email-confirm")];
      expect(rpc.mock.calls.some(([name], i) => name === "get_affiliate_dashboard" && rpc.mock.invocationCallOrder[i] > after)).toBe(true);
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(toast.error, "the page printed a session error under its own success toast").not.toHaveBeenCalled();
    expect(localStorage.getItem("affiliate_session"), "the confirming browser was signed out").not.toBeNull();
    expect(await screen.findByText("Affiliate Dashboard")).toBeTruthy();
  });
});
