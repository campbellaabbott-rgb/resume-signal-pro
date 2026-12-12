/**
 * A HUNG SIGN-IN GUARD DOES NOT HOLD THE TERMS RECORD (AR-03), AND IS STILL
 * WAITED FOR BY EVERYTHING THAT SETS A PASSWORD (review of the lane).
 *
 * WHAT WAS WRONG. A Google account's Terms record (S12-078) waits for the
 * account guard, auth-signed-in, because a write beside it cost the new
 * account its proof. That wait had no clock: a call that never answered left
 * ensureGuard pending for good, so the Terms were never written in that
 * page, and leaving the page dropped the attempt.
 *
 * The lane's first fix put the clock on the guard's ask itself, which
 * settled ensureGuard as a failed "timeout" for EVERY caller and threw the
 * real call away while it still ran on the server. The account page's
 * current-password change then set the password at once, and the guard,
 * still clearing the pre-proof password as that session, replaced it; a
 * reset read the timeout as "blocked", and its Try again started a second
 * call that could answer "already proven" while the first was mid-rotation;
 * and the late real answer was dropped, with its notices and its sign-out.
 *
 * WHAT HOLDS NOW, with the real provider and only the database client faked:
 *   - with an auth-signed-in call that never answers, the Terms are not
 *     written early (the guard still goes first), and are written once
 *     GUARD_TIMEOUT_MS (10 s) has passed;
 *   - the clock is the Terms write's alone: past it, ensureGuard is still
 *     waiting on the real call, a fresh re-ask shares that call, and the late
 *     answer is the one kept (this tab's answer and rb_guard_seen), with its
 *     "old password cleared" and "keys turned off" notices; a late answer
 *     that ended every session still signs this device out;
 *   - while that first call runs, no password is set: the account page's
 *     current-password change waits for it, and the reset screen keeps
 *     checking (no Try again, no password form); both go on once it answers;
 *   - a guard that answers in time is waited for as before, and its answer
 *     is the one kept.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { TERMS_VERSION } from "@/config/terms";

const h = vi.hoisted(() => ({
  listeners: [] as Array<(event: string, s: unknown) => void>,
  updateUser: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  invoke: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: (event: string, s: unknown) => void) => { h.listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      getSession: async () => ({ data: { session: null } }),
      updateUser: (...a: unknown[]) => h.updateUser(...a),
      signInWithPassword: (...a: unknown[]) => h.signInWithPassword(...a),
      signOut: (...a: unknown[]) => h.signOut(...a),
    },
    functions: { invoke: (...a: unknown[]) => h.invoke(...a) },
    rpc: async () => ({ data: null, error: null }),
  },
}));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: async () => ({}) } } }));
vi.mock("@/hooks/use-toast", () => ({ toast: (...a: unknown[]) => h.toast(...a), useToast: () => ({ toast: vi.fn() }) }));

import { AuthProvider, GUARD_TIMEOUT_MS, useAuth } from "@/contexts/AuthContext";
import { noteTermsShown } from "@/lib/google-terms";
import { loadAuthStrings } from "@/i18n/auth/load";
import { SecurityCard } from "@/components/account/SecurityCard";
import { ResetFlow } from "@/components/auth/ResetFlow";

const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const jwt = (claims: Record<string, unknown>) => `eyJhbGciOiJIUzI1NiJ9.${b64({ exp: 4_102_444_800, ...claims })}.sig`;
const googleSession = () => ({
  access_token: jwt({ sub: "u-g", email: "new@example.com", session_id: "sid-hung", amr: [{ method: "oauth", timestamp: 1 }] }),
  refresh_token: "rt-g",
  user: { id: "u-g", email: "new@example.com", user_metadata: {}, app_metadata: { provider: "google" } },
});
/** A sign-in by emailed code to an account that already has a password. */
const codeSession = () => ({
  access_token: jwt({ sub: "u-1", email: "member@example.com", session_id: "sid-code", amr: [{ method: "otp", timestamp: 1 }] }),
  refresh_token: "rt-1",
  user: { id: "u-1", email: "member@example.com", user_metadata: { terms_version: TERMS_VERSION }, app_metadata: { provider: "email" } },
});
/** The Terms write's wait for the guard (10 s), as the lane's spec names it. */
const CLOCK_MS = 10_000;
const termsCalls = () => h.updateUser.mock.calls.filter((c) => (c[0] as { data?: { terms_version?: string } })?.data?.terms_version);
const passwordSets = () => h.updateUser.mock.calls.filter((c) => typeof (c[0] as { password?: unknown })?.password === "string");
const guardAsks = () => h.invoke.mock.calls.filter((c) => c[0] === "auth-signed-in");
const toastText = () => h.toast.mock.calls.map((c) => { const o = c[0] as { title?: string; description?: string }; return `${o.title ?? ""} ${o.description ?? ""}`; }).join(" | ");

let api: ReturnType<typeof useAuth> | null = null;
function Probe() { api = useAuth(); return null; }

/** Lets every promise chain that is ready run, without moving the clock. */
const settle = () => act(async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); });
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const signIn = (s: unknown) => act(() => { for (const cb of h.listeners) cb("SIGNED_IN", s); });

/** The first auth-signed-in call hangs until answered by hand; any later one answers `later`. */
let answerFirst: (v: unknown) => void = () => undefined;
function firstCallHangs(later: unknown = { data: { proven: true, reason: "already_proven" }, error: null }) {
  h.invoke.mockImplementation((name: string) => {
    if (name !== "auth-signed-in") return Promise.resolve({ data: null, error: null });
    if (guardAsks().length === 1) return new Promise((r) => { answerFirst = r; });
    return Promise.resolve(later);
  });
}

beforeAll(async () => {
  // The guard's notices wait for the sign-in strings; loaded once here, on the
  // real clock, so a notice is a matter of promises in the tests below.
  await loadAuthStrings();
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  h.listeners = [];
  api = null;
  answerFirst = () => undefined;
  localStorage.clear();
  sessionStorage.clear();
  h.updateUser.mockReset().mockResolvedValue({ data: {}, error: null });
  h.signInWithPassword.mockReset().mockResolvedValue({ data: {}, error: null });
  h.signOut.mockReset().mockResolvedValue({ error: null });
  h.invoke.mockReset();
  h.toast.mockReset();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the Google account's Terms record", () => {
  it("is written after the guard's wait runs out when auth-signed-in never answers", async () => {
    h.invoke.mockImplementation(() => new Promise(() => undefined));
    noteTermsShown(Date.now());
    render(<AuthProvider><Probe /></AuthProvider>);
    signIn(googleSession());
    await advance(0);
    await settle();
    expect(guardAsks(), "the guard was never asked").toHaveLength(1);
    await advance(CLOCK_MS - 100);
    expect(termsCalls(), "the Terms were written beside a guard still running").toHaveLength(0);
    await advance(200);
    await settle();
    expect(termsCalls(), "a hung guard held the Terms record for good").toHaveLength(1);
    expect(termsCalls()[0][0]).toEqual({ data: expect.objectContaining({ terms_version: TERMS_VERSION }) });
    expect(GUARD_TIMEOUT_MS).toBe(CLOCK_MS);
  });

  it("a guard that answers in time is waited for, and its answer kept", async () => {
    let reply: (v: unknown) => void = () => undefined;
    h.invoke.mockImplementation(() => new Promise((r) => { reply = r; }));
    noteTermsShown(Date.now());
    render(<AuthProvider><Probe /></AuthProvider>);
    signIn(googleSession());
    await advance(0);
    await settle();
    await advance(3_000);
    expect(termsCalls()).toHaveLength(0);
    await act(async () => { reply({ data: { proven: true, passwordCleared: false }, error: null }); });
    await settle();
    expect(termsCalls()).toHaveLength(1);
    expect(api!.guardResult).toMatchObject({ state: "done", proven: true });
    await advance(CLOCK_MS);
    await settle();
    expect(api!.guardResult, "the clock overwrote an answer that came in time").toMatchObject({ state: "done", proven: true });
  });
});

describe("the clock is the Terms write's alone: the guard itself is waited for", () => {
  it("past the clock the ask is still pending, a fresh re-ask shares the running call, and the late answer is kept with its notices", async () => {
    firstCallHangs();
    render(<AuthProvider><Probe /></AuthProvider>);
    const s = codeSession();
    signIn(s);
    await advance(0);
    await settle();
    expect(guardAsks()).toHaveLength(1);
    await advance(CLOCK_MS + 1_000);
    await settle();
    expect(api!.guardResult.state, "the clock settled the guard's own answer").toBe("pending");
    expect(localStorage.getItem("rb_guard_seen"), "an answer the guard never gave was cached").toBeNull();

    let first: unknown = null;
    let again: unknown = null;
    act(() => {
      void api!.ensureGuard(s as never).then((r) => { first = r; });
      void api!.ensureGuard(s as never, { fresh: true }).then((r) => { again = r; });
    });
    await settle();
    expect(guardAsks(), "a re-ask started a second call beside the one still running").toHaveLength(1);
    expect(first).toBeNull();
    expect(again).toBeNull();

    await act(async () => { answerFirst({ data: { proven: true, passwordCleared: true, keysRevoked: ["rb_live_ab"] }, error: null }); });
    await settle();
    expect(first).toMatchObject({ state: "done", proven: true, passwordCleared: true });
    expect(again).toMatchObject({ state: "done", proven: true, passwordCleared: true });
    expect(api!.guardResult).toMatchObject({ state: "done", proven: true, passwordCleared: true, keysRevoked: ["rb_live_ab"] });
    expect(JSON.parse(localStorage.getItem("rb_guard_seen") ?? "null")).toMatchObject({ key: "sid-code", state: "done", proven: true });
    expect(toastText(), "the late answer's notices were dropped").toContain("Your old password was cleared");
    expect(toastText()).toContain("rb_live_ab…");
  });

  it("a late answer that ended every session still signs this device out", async () => {
    firstCallHangs();
    render(<AuthProvider><Probe /></AuthProvider>);
    signIn(codeSession());
    await advance(0);
    await settle();
    await advance(CLOCK_MS + 1_000);
    await settle();
    expect(h.signOut).not.toHaveBeenCalled();
    await act(async () => { answerFirst({ data: { proven: true, passwordCleared: true, signedOut: true }, error: null }); });
    await settle();
    expect(h.signOut, "a late signedOut answer left the ended session in place").toHaveBeenCalledWith({ scope: "local" });
    expect(toastText()).toContain("Please sign in again");
  });
});

describe("no password is set while the guard's first call still runs", () => {
  it("the account page's current-password change waits for the late answer, then sets it", async () => {
    firstCallHangs();
    render(<MemoryRouter><AuthProvider><SecurityCard /></AuthProvider></MemoryRouter>);
    signIn(codeSession());
    await advance(0);
    await settle();
    expect(guardAsks()).toHaveLength(1);
    await advance(CLOCK_MS + 1_000);
    await settle();

    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "the-old-password" } });
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "a-new-password" } });
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Update" })[0]); });
    await settle();
    await advance(5_000);
    await settle();
    expect(passwordSets(), "a password was set while the guard could still replace it").toHaveLength(0);
    expect(h.signInWithPassword).not.toHaveBeenCalled();
    expect(guardAsks()).toHaveLength(1);

    await act(async () => { answerFirst({ data: { proven: true, passwordCleared: false }, error: null }); });
    await settle();
    expect(passwordSets()).toHaveLength(1);
    expect(passwordSets()[0][0]).toEqual({ password: "a-new-password" });
    expect(screen.getByRole("status")).toHaveTextContent("Password changed.");
  });

  it("the reset screen keeps checking with no Try again and no password form, and goes on once the late answer arrives", async () => {
    firstCallHangs();
    const s = codeSession();
    render(<MemoryRouter><AuthProvider><ResetFlow next="/" initialSession={s as never} /></AuthProvider></MemoryRouter>);
    signIn(s);
    await advance(0);
    await settle();
    expect(guardAsks()).toHaveLength(1);
    await advance(CLOCK_MS + 1_000);
    await settle();
    expect(screen.queryByRole("button", { name: "Try again" }), "the reset offered a second ask while the first still ran").toBeNull();
    expect(screen.queryByLabelText("New password"), "the reset offered a password while the guard still ran").toBeNull();
    expect(document.body.textContent).toContain("Checking your account…");
    expect(guardAsks()).toHaveLength(1);
    expect(passwordSets()).toHaveLength(0);

    await act(async () => { answerFirst({ data: { proven: true, passwordCleared: false }, error: null }); });
    await settle();
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "a-new-password" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Set new password" })); });
    await settle();
    expect(passwordSets()).toHaveLength(1);
    expect(guardAsks(), "the save asked the guard again instead of using its answer").toHaveLength(1);
  });
});
