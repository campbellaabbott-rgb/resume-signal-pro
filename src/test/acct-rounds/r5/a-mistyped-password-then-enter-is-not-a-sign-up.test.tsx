/**
 * ACCT ROUND 5: A MISTYPED PASSWORD, THEN ENTER, IS NOT A SIGN-UP (src/pages/Auth.tsx).
 *
 * Since round 4, after a refused Continue the create offer is primary and
 * Enter creates the account. A member who only mistyped and presses Enter
 * calls sign-up; with "Confirm email" on, the auth server answers success with
 * `user.identities` = [] for an existing address and sends no mail. The page
 * must say the address has an account and offer sign-in again and the reset,
 * one tap each — never "a confirmation email is on its way".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { TERMS_VERSION } from "@/config/terms";
import { MOUNT_TEST_BUDGET, SLOW } from "../../helpers/mount-budget";

vi.mock("@/config/auth-providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/config/auth-providers")>()),
  GOOGLE_SIGN_IN_LIVE: false,
  CODE_SIGN_IN_LIVE: false,
  RECOVERY_LIVE: true,
  APPLE_SIGN_IN_LIVE: false,
}));

const h = vi.hoisted(() => ({
  listeners: [] as Array<(event: string, s: unknown) => void>,
  session: null as unknown,
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
  signInWithOtp: vi.fn(),
  verifyOtp: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
  setSession: vi.fn(),
  resend: vi.fn(),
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
      getSession: async () => ({ data: { session: h.session } }),
      signUp: (...a: unknown[]) => h.signUp(...a),
      signInWithPassword: (...a: unknown[]) => h.signInWithPassword(...a),
      signInWithOtp: (...a: unknown[]) => h.signInWithOtp(...a),
      verifyOtp: (...a: unknown[]) => h.verifyOtp(...a),
      resetPasswordForEmail: (...a: unknown[]) => h.resetPasswordForEmail(...a),
      updateUser: (...a: unknown[]) => h.updateUser(...a),
      signOut: (...a: unknown[]) => h.signOut(...a),
      setSession: (...a: unknown[]) => h.setSession(...a),
      resend: (...a: unknown[]) => h.resend(...a),
    },
    functions: { invoke: (...a: unknown[]) => h.invoke(...a) },
    rpc: async () => ({ data: null, error: null }),
  },
}));
vi.mock("@/lib/auth-probe", () => ({
  resolveTokens: (...a: unknown[]) => h.resolveTokens(...a),
  verifyLink: (...a: unknown[]) => h.verifyLink(...a),
  revoke: (...a: unknown[]) => h.revoke(...a),
}));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: (...a: unknown[]) => h.oauth(...a) } } }));
vi.mock("@/hooks/use-toast", () => ({ toast: (...a: unknown[]) => h.toast(...a), useToast: () => ({ toast: h.toast }) }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import { AuthProvider } from "@/contexts/AuthContext";
import Auth from "@/pages/Auth";

vi.setConfig(MOUNT_TEST_BUDGET);

const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const jwt = (claims: Record<string, unknown>) => `eyJhbGciOiJIUzI1NiJ9.${b64({ exp: 4_102_444_800, ...claims })}.sig`;
const claimsOf = (token: string) => JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
const sessionFor = (email: string, sid = "sid-1", method = "password") => ({
  access_token: jwt({ sub: "u-" + sid, email, session_id: sid, amr: [{ method, timestamp: 1 }] }),
  refresh_token: "rt-" + sid,
  user: { id: "u-" + sid, email },
});
/** What the auth server says a session is (the probe's answer). */
const probed = (email: string, sid = "sid-p", method = "otp") => ({ session: sessionFor(email, sid, method), email });
const emit = (event: string, s: unknown) => act(() => { h.session = s; for (const cb of h.listeners) cb(event, s); });

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}
function Nav() {
  const navigate = useNavigate();
  return <button type="button" onClick={() => navigate("/auth")}>go-to-auth</button>;
}
const mount = (at: string) => {
  // The page's own address (the provider reads it to decide where a link's error is explained).
  window.history.replaceState(null, "", at);
  return render(
    <MemoryRouter initialEntries={[at]}>
      <AuthProvider>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="*" element={<><Where /><Nav /></>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
};
const stash = (o: Record<string, string>) => sessionStorage.setItem("rb_url_stash", JSON.stringify({ ...o, _at: Date.now(), _path: "/auth" }));
const marker = (next: string, email?: string) => localStorage.setItem("rb_auth_pending", JSON.stringify({ at: Date.now(), next, ...(email ? { email } : {}) }));

beforeEach(() => {
  h.listeners = [];
  h.session = null;
  localStorage.clear();
  sessionStorage.clear();
  for (const f of [h.signUp, h.signInWithPassword, h.signInWithOtp, h.verifyOtp, h.resetPasswordForEmail, h.updateUser, h.signOut, h.setSession, h.resend, h.invoke, h.oauth, h.resolveTokens, h.verifyLink, h.revoke, h.toast]) f.mockReset();
  h.invoke.mockResolvedValue({ data: { proven: false, passwordCleared: false, reason: "password" }, error: null });
  h.signOut.mockResolvedValue({ error: null });
  h.revoke.mockResolvedValue(undefined);
  h.setSession.mockImplementation(async (tokens: { access_token: string }) => {
    const claims = claimsOf(tokens.access_token);
    emit("SIGNED_IN", { ...sessionFor(claims.email, claims.session_id, "otp"), access_token: tokens.access_token });
    return { data: {}, error: null };
  });
  // The auth server answers for a token pair with the account it belongs to.
  h.resolveTokens.mockImplementation(async (access: string) => probed(claimsOf(access).email, claimsOf(access).session_id));
});
afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); });

const typeIn = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = async (name: RegExp | string) => { await act(async () => { fireEvent.click(screen.getByRole("button", { name })); }); };

const refused = async (email = "new@example.com", password = "longenough1") => {
  h.signInWithPassword.mockResolvedValue({ data: {}, error: { message: "Invalid login credentials" } });
  mount("/auth?next=%2Fjobs");
  typeIn(/^Email$/, email);
  typeIn(/^Password$/, password);
  await press(/^Continue$/);
  await screen.findByTestId("offer-create");
};


const enterAgain = async () => {
  await act(async () => { fireEvent.submit(screen.getByLabelText(/^Password$/).closest("form")!); });
};

describe("a member who mistyped and pressed Enter at the offer", () => {
  it("empty identities (Confirm email on): told the address has an account, never 'on its way'", async () => {
    h.signUp.mockResolvedValue({ data: { user: { identities: [] }, session: null }, error: null });
    await refused("member@example.com", "typo-password");
    await enterAgain();
    expect(h.signUp).toHaveBeenCalledTimes(1);
    const box = await screen.findByTestId("existing-account");
    expect(box).toHaveAttribute("role", "alert");
    expect(box).toHaveTextContent("member@example.com already has an account.");
    expect(document.body.textContent).not.toMatch(/on its way|check your email/i);
    expect(screen.queryByTestId("resend-confirmation")).toBeNull();
    expect(screen.queryByTestId("offer-create")).toBeNull();
    expect(localStorage.getItem("rb_auth_pending"), "no link is coming for a marker to vouch for").toBeNull();
    // One tap each: sign in again, and the reset.
    expect(within(box).getByRole("button", { name: "Sign in again" })).toBeInTheDocument();
    expect(within(box).getByRole("link", { name: "Reset my password" })).toHaveAttribute("href", "/auth?mode=reset&next=%2Fjobs");
  });

  it("the error codes for an existing user say the same", async () => {
    for (const message of ["User already registered", "A user with this email address has already been registered", "email_exists"]) {
      h.signUp.mockReset();
      h.signUp.mockResolvedValue({ data: { user: null, session: null }, error: { message } });
      await refused("member@example.com", "typo-password");
      await enterAgain();
      expect(await screen.findByTestId("existing-account"), message).toHaveTextContent("already has an account");
      expect(document.body.textContent).not.toMatch(/on its way/i);
      cleanup();
    }
  });

  it("Sign in again empties nothing but the wrong password, and Enter now signs in, not up", async () => {
    h.signUp.mockResolvedValue({ data: { user: { identities: [] }, session: null }, error: null });
    await refused("member@example.com", "typo-password");
    await enterAgain();
    await screen.findByTestId("existing-account");
    const pw = screen.getByLabelText(/^Password$/) as HTMLInputElement;
    expect(pw.value).toBe("");
    expect((screen.getByLabelText(/^Email$/) as HTMLInputElement).value).toBe("member@example.com");
    expect(screen.queryByTestId("create-account"), "the main button is back to Continue").toBeNull();
    await press("Sign in again");
    expect(document.activeElement).toBe(pw);
    h.signInWithPassword.mockImplementation(async () => { emit("SIGNED_IN", sessionFor("member@example.com")); return { data: {}, error: null }; });
    typeIn(/^Password$/, "the-real-password");
    await enterAgain();
    expect(h.signUp).toHaveBeenCalledTimes(1);
    expect(h.signInWithPassword).toHaveBeenLastCalledWith({ email: "member@example.com", password: "the-real-password" });
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/jobs"));
  });

  it("a real new address still gets 'on its way' (with identities)", async () => {
    h.signUp.mockResolvedValue({ data: { user: { identities: [{ id: "i1" }] }, session: null }, error: null });
    await refused("new@example.com");
    await enterAgain();
    expect(await screen.findByRole("status")).toHaveTextContent(/on its way/);
    expect(screen.queryByTestId("existing-account")).toBeNull();
  });
});
