/**
 * A HUNG SIGN-IN GUARD DOES NOT HOLD THE TERMS RECORD (AR-03).
 *
 * WHAT WAS WRONG. A Google account's Terms record (S12-078) waits for the
 * account guard, auth-signed-in, because a write beside it cost the new
 * account its proof. askGuard had no clock of its own: a call that never
 * answered left ensureGuard pending for good, so the Terms were never
 * written in that page, and leaving the page dropped the attempt.
 *
 * WHAT HOLDS NOW, with the real provider and only the database client faked:
 *   - with an auth-signed-in call that never answers, the Terms are not
 *     written early (the guard still goes first), and are written once
 *     GUARD_TIMEOUT_MS (10 s) has passed;
 *   - the guard's answer after the wait is a failed one, "timeout", which a
 *     reset reads as "blocked" (it sets no password on an unanswered guard);
 *   - a guard that answers in time is waited for as before, and its answer
 *     is the one kept.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { TERMS_VERSION } from "@/config/terms";

const h = vi.hoisted(() => ({
  listeners: [] as Array<(event: string, s: unknown) => void>,
  updateUser: vi.fn(),
  invoke: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: (event: string, s: unknown) => void) => { h.listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      getSession: async () => ({ data: { session: null } }),
      updateUser: (...a: unknown[]) => h.updateUser(...a),
      signOut: async () => ({ error: null }),
    },
    functions: { invoke: (...a: unknown[]) => h.invoke(...a) },
    rpc: async () => ({ data: null, error: null }),
  },
}));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: async () => ({}) } } }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn(), useToast: () => ({ toast: vi.fn() }) }));

import { AuthProvider, GUARD_TIMEOUT_MS, useAuth } from "@/contexts/AuthContext";
import { noteTermsShown } from "@/lib/google-terms";

const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const jwt = (claims: Record<string, unknown>) => `eyJhbGciOiJIUzI1NiJ9.${b64({ exp: 4_102_444_800, ...claims })}.sig`;
const googleSession = () => ({
  access_token: jwt({ sub: "u-g", email: "new@example.com", session_id: "sid-hung", amr: [{ method: "oauth", timestamp: 1 }] }),
  refresh_token: "rt-g",
  user: { id: "u-g", email: "new@example.com", user_metadata: {}, app_metadata: { provider: "google" } },
});
const termsCalls = () => h.updateUser.mock.calls.filter((c) => (c[0] as { data?: { terms_version?: string } })?.data?.terms_version);
const guardAsks = () => h.invoke.mock.calls.filter((c) => c[0] === "auth-signed-in");

let api: ReturnType<typeof useAuth> | null = null;
function Probe() { api = useAuth(); return null; }

/** Lets every promise chain that is ready run, without moving the clock. */
const settle = () => act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); });
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  h.listeners = [];
  api = null;
  localStorage.clear();
  sessionStorage.clear();
  h.updateUser.mockReset().mockResolvedValue({ data: {}, error: null });
  h.invoke.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the Google account's Terms record", () => {
  it("is written after the guard's wait runs out when auth-signed-in never answers", async () => {
    expect(GUARD_TIMEOUT_MS).toBe(10_000);
    h.invoke.mockImplementation(() => new Promise(() => undefined));
    noteTermsShown(Date.now());
    render(<AuthProvider><Probe /></AuthProvider>);
    act(() => { for (const cb of h.listeners) cb("SIGNED_IN", googleSession()); });
    await advance(0);
    await settle();
    expect(guardAsks(), "the guard was never asked").toHaveLength(1);
    await advance(GUARD_TIMEOUT_MS - 100);
    expect(termsCalls(), "the Terms were written beside a guard still running").toHaveLength(0);
    await advance(200);
    await settle();
    expect(termsCalls(), "a hung guard held the Terms record for good").toHaveLength(1);
    expect(termsCalls()[0][0]).toEqual({ data: expect.objectContaining({ terms_version: TERMS_VERSION }) });
  });

  it("the guard's answer after the wait is failed, reason timeout, with no status", async () => {
    h.invoke.mockImplementation(() => new Promise(() => undefined));
    render(<AuthProvider><Probe /></AuthProvider>);
    let answer: unknown = null;
    act(() => { void api!.ensureGuard(googleSession() as never).then((r) => { answer = r; }); });
    await advance(GUARD_TIMEOUT_MS + 1);
    await settle();
    expect(answer).toMatchObject({ state: "failed", proven: false, reason: "timeout", status: null });
  });

  it("a guard that answers in time is waited for, and its answer kept", async () => {
    let reply: (v: unknown) => void = () => undefined;
    h.invoke.mockImplementation(() => new Promise((r) => { reply = r; }));
    noteTermsShown(Date.now());
    render(<AuthProvider><Probe /></AuthProvider>);
    act(() => { for (const cb of h.listeners) cb("SIGNED_IN", googleSession()); });
    await advance(0);
    await settle();
    await advance(3_000);
    expect(termsCalls()).toHaveLength(0);
    await act(async () => { reply({ data: { proven: true, passwordCleared: false }, error: null }); });
    await settle();
    expect(termsCalls()).toHaveLength(1);
    expect(api!.guardResult).toMatchObject({ state: "done", proven: true });
    await advance(GUARD_TIMEOUT_MS);
    await settle();
    expect(api!.guardResult, "the clock overwrote an answer that came in time").toMatchObject({ state: "done", proven: true });
  });
});
