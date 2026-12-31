/**
 * A PASSWORD RESET THAT GETS NO ANSWER SAYS SO, AND CAPS LOCK IS SAID (full
 * debug round D3, 2026-12-31).
 *
 * WHAT WAS WRONG. The sign-in page's own calls learned on 2026-12-19 to give
 * up after CALL_TIMEOUT_MS and say what failed. The reset flow's did not:
 *   - the code check (verifyOtp) and "Set new password" (updateUser) had a
 *     try/finally and no catch, so a dropped connection rejected out of the
 *     handler: the button came back and nothing was said; a request that
 *     never answered spun for good;
 *   - after a save whose answer was lost, the person could not tell whether
 *     the new password was set, and pressing again got "Choose a password you
 *     haven't used here before" from the auth server, which reads as a
 *     refusal when it is the proof that the first save worked.
 * And (the round's UI pass) a password typed with Caps Lock on is refused as
 * wrong with nothing on the page saying why.
 *
 * WHAT HOLDS NOW (the real page and provider; only the Supabase client, the
 * throwaway probe client and the broker are faked):
 *   - a code check that throws says the server could not be reached;
 *   - a save that throws says the outcome is unknown and to press again; the
 *     second press that the auth server refuses as the same password ends on
 *     "Your new password is set", and other devices are signed out;
 *   - a save that never answers says the same after CALL_TIMEOUT_MS;
 *   - any other refusal after an unknown save is still said as itself;
 *   - Caps Lock on in the sign-in or new-password box is said beside it and
 *     read with it; off again, the note is gone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { MOUNT_TEST_BUDGET, SLOW } from "./helpers/mount-budget";

vi.mock("@/config/auth-providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/config/auth-providers")>()),
  GOOGLE_SIGN_IN_LIVE: true,
  CODE_SIGN_IN_LIVE: false,
  RECOVERY_LIVE: true,
  APPLE_SIGN_IN_LIVE: false,
}));

const h = vi.hoisted(() => ({
  listeners: [] as Array<(event: string, s: unknown) => void>,
  session: null as unknown,
  signInWithPassword: vi.fn(),
  verifyOtp: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
  setSession: vi.fn(),
  invoke: vi.fn(),
  oauth: vi.fn(),
  resolveTokens: vi.fn(),
  verifyLink: vi.fn(),
  revoke: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: (event: string, s: unknown) => void) => { h.listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      getSession: async () => { await Promise.resolve(); return { data: { session: h.session } }; },
      signUp: async () => ({ data: {}, error: null }),
      signInWithPassword: (...a: unknown[]) => h.signInWithPassword(...a),
      signInWithOtp: async () => ({ data: {}, error: null }),
      verifyOtp: (...a: unknown[]) => h.verifyOtp(...a),
      resetPasswordForEmail: (...a: unknown[]) => h.resetPasswordForEmail(...a),
      updateUser: (...a: unknown[]) => h.updateUser(...a),
      signOut: (...a: unknown[]) => h.signOut(...a),
      setSession: (...a: unknown[]) => h.setSession(...a),
      resend: async () => ({ error: null }),
    },
    functions: { invoke: (...a: unknown[]) => h.invoke(...a) },
    rpc: async () => ({ data: null, error: null }),
  },
}));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: (...a: unknown[]) => h.oauth(...a) } } }));
vi.mock("@/lib/auth-probe", () => ({
  resolveTokens: (...a: unknown[]) => h.resolveTokens(...a),
  verifyLink: (...a: unknown[]) => h.verifyLink(...a),
  revoke: (...a: unknown[]) => h.revoke(...a),
}));
vi.mock("@/hooks/use-toast", () => ({ toast: (...a: unknown[]) => h.toast(...a), useToast: () => ({ toast: h.toast }) }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import { AuthProvider } from "@/contexts/AuthContext";
import { PENDING_KEY } from "@/lib/auth-fragment";
import { CALL_TIMEOUT_MS } from "@/lib/settings-call";
import Auth from "../pages/Auth";

vi.setConfig(MOUNT_TEST_BUDGET);

const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const jwt = (claims: Record<string, unknown>) => `eyJhbGciOiJIUzI1NiJ9.${b64({ exp: 4_102_444_800, ...claims })}.sig`;
const claimsOf = (token: string) => JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
const sessionFor = (email: string, sid: string, method = "otp") => ({
  access_token: jwt({ sub: "u-" + sid, email, session_id: sid, amr: [{ method, timestamp: 1 }] }),
  refresh_token: "rt-" + sid,
  user: { id: "u-" + sid, email },
});
const emit = (event: string, s: unknown) => { h.session = s; for (const cb of h.listeners) cb(event, s); };

const mount = (at: string) => {
  window.history.replaceState(null, "", at);
  return render(
    <MemoryRouter initialEntries={[at]}>
      <AuthProvider>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="*" element={<div data-testid="elsewhere" />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
};
const stash = (o: Record<string, string>) => sessionStorage.setItem("rb_url_stash", JSON.stringify({ ...o, _at: Date.now(), _path: "/auth" }));
const marker = (next: string, email?: string) => localStorage.setItem(PENDING_KEY, JSON.stringify({ at: Date.now(), next, ...(email ? { email } : {}) }));
const press = async (name: RegExp | string) => { await act(async () => { fireEvent.click(screen.getByRole("button", { name })); }); };

const UNSURE = "The sign-in server didn't answer, so we can't tell whether your new password was saved. Check your connection and press Set new password again.";
const NETWORK = "We couldn't reach the sign-in server. Check your connection and try again.";

beforeEach(() => {
  h.listeners = [];
  h.session = null;
  localStorage.clear();
  sessionStorage.clear();
  for (const f of Object.values(h)) if (typeof f === "function" && "mockReset" in f) (f as ReturnType<typeof vi.fn>).mockReset();
  h.resolveTokens.mockImplementation(async (access: string, refresh: string) => {
    const c = claimsOf(access);
    return { session: { access_token: access, refresh_token: refresh, user: { id: c.sub, email: c.email } }, email: c.email };
  });
  h.setSession.mockImplementation(async (tokens: { access_token: string }) => {
    const c = claimsOf(tokens.access_token);
    act(() => emit("SIGNED_IN", { ...sessionFor(c.email, c.session_id), access_token: tokens.access_token }));
    return { data: {}, error: null };
  });
  h.revoke.mockResolvedValue(undefined);
  h.invoke.mockResolvedValue({ data: { proven: true, passwordCleared: false }, error: null });
  h.signOut.mockResolvedValue({ error: null });
  h.oauth.mockResolvedValue({ error: null, redirected: true });
});
afterEach(() => { cleanup(); vi.useRealTimers(); window.history.replaceState(null, "", "/"); });

/** The reset link from the mail, adopted: the new-password form. */
async function reachNewPassword() {
  marker("/account", "member@example.com");
  stash({ access_token: jwt({ sub: "u-sid-r", email: "member@example.com", session_id: "sid-r" }), refresh_token: "rt-r", type: "recovery" });
  mount("/auth?mode=reset");
  const box = await screen.findByLabelText("New password", {}, SLOW);
  fireEvent.change(box, { target: { value: "a-much-better-pass" } });
  return box as HTMLInputElement;
}

describe("a reset whose call gets no answer says what is known", () => {
  it("a save that throws says the outcome is unknown; pressing again, 'the same password' means it was saved", async () => {
    await reachNewPassword();
    h.updateUser.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await press("Set new password");
    expect(await screen.findByRole("alert")).toHaveTextContent(UNSURE);
    expect(screen.queryByText("Your new password is set."), "a lost answer was called a success").toBeNull();
    expect(screen.getByRole("button", { name: "Set new password" })).not.toBeDisabled();

    h.updateUser.mockResolvedValueOnce({ data: {}, error: { message: "New password should be different from the old password." } });
    await press("Set new password");
    expect(await screen.findByText("Your new password is set, and every other device was signed out.")).toBeInTheDocument();
    expect(h.signOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("without an earlier lost answer, 'the same password' is still a refusal", async () => {
    await reachNewPassword();
    h.updateUser.mockResolvedValueOnce({ data: {}, error: { message: "New password should be different from the old password." } });
    await press("Set new password");
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a password you haven't used here before.");
    expect(h.signOut).not.toHaveBeenCalled();
  });

  it("after a lost answer, another refusal is said as itself", async () => {
    await reachNewPassword();
    h.updateUser.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await press("Set new password");
    await screen.findByRole("alert");
    h.updateUser.mockResolvedValueOnce({ data: {}, error: { message: "Password is known to be weak and easy to guess" } });
    await press("Set new password");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("That password is too weak or too common."));
  });

  it("a save that never answers says so after the call's time, and the button comes back", async () => {
    await reachNewPassword();
    h.updateUser.mockReturnValueOnce(new Promise(() => {}));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await press("Set new password");
    await act(async () => { await vi.advanceTimersByTimeAsync(CALL_TIMEOUT_MS + 50); });
    vi.useRealTimers();
    expect(await screen.findByRole("alert")).toHaveTextContent(UNSURE);
    expect(screen.getByRole("button", { name: "Set new password" })).not.toBeDisabled();
  });

  it("a code check that throws says the server could not be reached", async () => {
    h.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
    h.verifyOtp.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    mount("/auth?mode=reset");
    await screen.findByRole("heading", { name: "Reset your password" }, SLOW);
    fireEvent.change(screen.getByLabelText(/^Email$/), { target: { value: "member@example.com" } });
    await press("Email me a reset link");
    fireEvent.change(await screen.findByLabelText("Code from the email"), { target: { value: "654321" } });
    await press("Continue");
    expect(await screen.findByRole("alert")).toHaveTextContent(NETWORK);
    expect(screen.getByLabelText("Code from the email")).toBeInTheDocument();
  });
});

describe("review of D3: a code check that answers after the page gave up", () => {
  it("adopts the recovery session that arrives for the address, instead of asking for the spent code again", async () => {
    const recovery = sessionFor("member@example.com", "sid-late", "otp");
    let answer!: (v: unknown) => void;
    h.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
    h.verifyOtp.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
    mount("/auth?mode=reset");
    await screen.findByRole("heading", { name: "Reset your password" }, SLOW);
    fireEvent.change(screen.getByLabelText(/^Email$/), { target: { value: "member@example.com" } });
    await press("Email me a reset link");
    fireEvent.change(await screen.findByLabelText("Code from the email"), { target: { value: "654321" } });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await press("Continue");
    await act(async () => { await vi.advanceTimersByTimeAsync(CALL_TIMEOUT_MS + 50); });
    vi.useRealTimers();
    expect(await screen.findByRole("alert")).toHaveTextContent("The sign-in server took too long to answer.");
    // The answer lands late: the client stores the session and says so.
    await act(async () => { emit("PASSWORD_RECOVERY", recovery); answer({ data: { session: recovery }, error: null }); });
    expect(await screen.findByLabelText("New password", {}, SLOW)).toBeInTheDocument();
    expect(h.verifyOtp).toHaveBeenCalledTimes(1);
  });

  it("a session for another address is not taken for this reset", async () => {
    h.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
    h.verifyOtp.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    mount("/auth?mode=reset");
    await screen.findByRole("heading", { name: "Reset your password" }, SLOW);
    fireEvent.change(screen.getByLabelText(/^Email$/), { target: { value: "member@example.com" } });
    await press("Email me a reset link");
    fireEvent.change(await screen.findByLabelText("Code from the email"), { target: { value: "654321" } });
    await press("Continue");
    await screen.findByRole("alert");
    await act(async () => { emit("SIGNED_IN", sessionFor("someone-else@example.com", "sid-x", "password")); });
    expect(screen.queryByLabelText("New password")).toBeNull();
    expect(screen.getByLabelText("Code from the email")).toBeInTheDocument();
  });
});

describe("Caps Lock is said beside a password box", () => {
  const capsKey = (el: HTMLElement, on: boolean) => fireEvent.keyUp(el, { key: on ? "A" : "a", modifierCapsLock: on });

  it("the new-password box says it, and reads it with the box", async () => {
    const box = await reachNewPassword();
    expect(screen.queryByText("Caps Lock is on.")).toBeNull();
    capsKey(box, true);
    const note = await screen.findByText("Caps Lock is on.");
    expect(box.getAttribute("aria-describedby") ?? "").toContain(note.closest("p")!.id);
    capsKey(box, false);
    await waitFor(() => expect(screen.queryByText("Caps Lock is on.")).toBeNull());
    expect(box.getAttribute("aria-describedby")).toBeNull();
  });

  it("the sign-in password box says it, and leaving the box clears it", async () => {
    mount("/auth");
    const box = await screen.findByLabelText("Password", {}, SLOW);
    capsKey(box, true);
    expect(await screen.findByText("Caps Lock is on.")).toBeInTheDocument();
    fireEvent.blur(box);
    await waitFor(() => expect(screen.queryByText("Caps Lock is on.")).toBeNull());
  });

  it("every language says it, and the unknown-save sentence names that language's button", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    for (const lng of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const j = JSON.parse(readFileSync(resolve(__dirname, `../i18n/auth/${lng}.json`), "utf8")) as { auth: { password: { capsLock?: string }; reset: { unsure?: string; save: string } } };
      expect(j.auth.password.capsLock, lng).toMatch(/\S/);
      expect(j.auth.reset.unsure, lng).toContain(j.auth.reset.save);
    }
  });
});
