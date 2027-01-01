/**
 * SIGN-UP AND SIGN-IN WORK EVERY TIME (owner, 2026-12-19: "make sure all of
 * these tools for the accounts work anytime someone uses them"). One test per
 * failure mode of /auth:
 *
 *   network    a request that fails on the network says so; the button comes back
 *   timeout    a request that never answers is given up and says so
 *   429        a rate limit has its own sentence and is asked once
 *   double     Enter pressed twice sends one sign-in
 *   expired    a used or expired sign-up link says what to do, and Back keeps next
 *   confirm    a link check that never answers keeps the link for Try again
 *   signed in  a visitor who is already signed in goes straight on to next
 *   off-site   a next that points off the site is refused: the page goes to /account
 *   expiry     a session that ends mid-page sends to sign-in and back to the page
 *   first run  after a sign-up the mail's next step is said, and Resend is offered
 *
 * The harness is r1-signin-auth.test.tsx's (the real AuthProvider over a
 * mocked auth client); the timeout is shortened, the rule's own 15 s is held
 * in account-settings-1219.test.tsx.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { TERMS_VERSION } from "@/config/terms";
import { MOUNT_TEST_BUDGET, SLOW } from "./helpers/mount-budget";

vi.mock("@/lib/settings-call", async (orig) => {
  const real = await orig<typeof import("@/lib/settings-call")>();
  return { ...real, withTimeout: <T,>(p: PromiseLike<T>) => real.withTimeout(p, 80) };
});
vi.mock("@/config/auth-providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/config/auth-providers")>()),
  GOOGLE_SIGN_IN_LIVE: false,
  CODE_SIGN_IN_LIVE: false,
  RECOVERY_LIVE: false,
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

import { useEffect } from "react";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import Auth from "../pages/Auth";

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

const never = () => new Promise<never>(() => undefined);
const signInForm = async (email = "me@example.com", password = "a-good-password-1") => {
  await screen.findByRole("heading", { name: "Sign in or create your free account" });
  typeIn(/^Email$/, email);
  typeIn(/^Password$/, password);
};
const where = () => screen.getByTestId("where").textContent;

describe("the sign-in request fails", () => {
  it("network: a request that fails on the network says so, and Continue comes back", async () => {
    h.signInWithPassword.mockRejectedValue(new TypeError("Failed to fetch"));
    mount("/auth");
    await signInForm();
    await press(/^Continue$/);
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't reach the sign-in server. Check your connection and try again.");
    expect(screen.getByRole("button", { name: /^Continue$/ })).not.toBeDisabled();
  });

  it("network: the auth client's own fetch error is said the same way, not as 'Something went wrong'", async () => {
    h.signInWithPassword.mockResolvedValue({ data: {}, error: { message: "Failed to fetch", name: "AuthRetryableFetchError" } });
    mount("/auth");
    await signInForm();
    await press(/^Continue$/);
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't reach the sign-in server/);
  });

  it("timeout: a sign-in that never answers is given up and says so", async () => {
    h.signInWithPassword.mockImplementation(never);
    mount("/auth");
    await signInForm();
    await press(/^Continue$/);
    expect(await screen.findByRole("alert", {}, SLOW)).toHaveTextContent(/took too long to answer/);
    expect(screen.getByRole("button", { name: /^Continue$/ })).not.toBeDisabled();
  });

  it("429: a rate limit has its own sentence and the sign-in is asked once", async () => {
    h.signInWithPassword.mockResolvedValue({ data: {}, error: { message: "Request rate limit reached", status: 429 } });
    mount("/auth");
    await signInForm();
    await press(/^Continue$/);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Too many attempts/);
    await new Promise((r) => setTimeout(r, 150));
    expect(h.signInWithPassword).toHaveBeenCalledTimes(1);
  });

  it("double: Enter pressed twice sends one sign-in", async () => {
    h.signInWithPassword.mockImplementation(never);
    mount("/auth");
    await signInForm();
    const form = screen.getByLabelText(/^Password$/).closest("form")!;
    await act(async () => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(h.signInWithPassword).toHaveBeenCalledTimes(1);
  });
});

describe("a confirmation link from the mail", () => {
  it("expired: a used sign-up link says to just sign in, and Back keeps where it was headed", async () => {
    stash({ token_hash: "th-old", type: "signup" });
    h.verifyLink.mockResolvedValue({ error: "Token has expired or is invalid" });
    mount("/auth?mode=confirm&next=%2Fjobs%3Fq%3Dnurse");
    await screen.findByRole("heading", { name: "Confirm your email" });
    expect(screen.getByText(/confirm your address and open your account/)).toBeInTheDocument();
    await press(/^Continue$/);
    expect(await screen.findByRole("alert")).toHaveTextContent(/If you already confirmed your address, just sign in/);
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/auth?next=%2Fjobs%3Fq%3Dnurse");
  });

  it("timeout: a link check that never answers keeps the link and offers Try again", async () => {
    stash({ token_hash: "th-slow", type: "signup" });
    h.verifyLink.mockImplementation(never);
    mount("/auth?mode=confirm");
    await screen.findByRole("heading", { name: "Confirm your email" });
    await press(/^Continue$/);
    expect(await screen.findByRole("alert", {}, SLOW)).toHaveTextContent(/the link is still valid/);
    expect(sessionStorage.getItem("rb_url_stash") ?? "").toContain("th-slow");
    h.verifyLink.mockResolvedValue({ error: "Token has expired or is invalid" });
    await press(/Try again/);
    expect(await screen.findByRole("alert")).toHaveTextContent(/expired or was already used/);
  });
});

describe("where the page goes", () => {
  it("signed in: a visitor who is already signed in goes straight on to next", async () => {
    h.session = sessionFor("me@example.com");
    mount("/auth?next=%2Fjobs");
    await waitFor(() => expect(where()).toBe("/jobs"), SLOW);
  });

  it.each(["//evil.example/x", "https://evil.example/", "/\\evil.example", "javascript:alert(1)"])("off-site: next=%s is refused, and the sign-in lands on /account", async (bad) => {
    h.signInWithPassword.mockImplementation(async () => { emit("SIGNED_IN", sessionFor("me@example.com")); return { data: {}, error: null }; });
    mount(`/auth?next=${encodeURIComponent(bad)}`);
    await signInForm();
    await press(/^Continue$/);
    await waitFor(() => expect(where()).toBe("/account"), SLOW);
  });

  it("expiry: a session that ends mid-page sends to sign-in, says why, and signing in goes back to the page", async () => {
    // The account page's own rule (Account.tsx): no session, so off to sign-in with next.
    function Guarded() {
      const { session, loading } = useAuth();
      const navigate = useNavigate();
      const l = useLocation();
      useEffect(() => { if (!loading && !session) navigate(`/auth?next=${encodeURIComponent(l.pathname + l.search)}`, { replace: true }); }, [loading, session, navigate, l]);
      return <div data-testid="where">{l.pathname + l.search}</div>;
    }
    h.session = sessionFor("me@example.com");
    window.history.replaceState(null, "", "/account?tab=tracker");
    render(
      <MemoryRouter initialEntries={["/account?tab=tracker"]}>
        <AuthProvider>
          <Routes>
            <Route path="/auth" element={<Auth />} />
            <Route path="*" element={<Guarded />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );
    emit("SIGNED_IN", sessionFor("me@example.com"));
    await waitFor(() => expect(where()).toBe("/account?tab=tracker"), SLOW);
    emit("SIGNED_OUT", null);
    expect(await screen.findByText(/Your session expired/, {}, SLOW)).toBeInTheDocument();
    h.signInWithPassword.mockImplementation(async () => { emit("SIGNED_IN", sessionFor("me@example.com")); return { data: {}, error: null }; });
    await signInForm();
    await press(/^Continue$/);
    await waitFor(() => expect(where()).toBe("/account?tab=tracker"), SLOW);
  });
});

describe("the first run", () => {
  it("after a sign-up that needs the mail, the next step is said and Resend is offered at once", async () => {
    h.signInWithPassword.mockResolvedValue({ data: {}, error: { message: "Invalid login credentials" } });
    h.signUp.mockResolvedValue({ data: { user: { identities: [{}] }, session: null }, error: null });
    h.resend.mockResolvedValue({ data: {}, error: null });
    mount("/auth");
    await signInForm("new@example.com");
    await press(/^Continue$/);
    await press("Create a new account");
    expect(await screen.findByRole("status")).toHaveTextContent(/works on any device and opens your account, where your first step is adding your resume/);
    await press("Email the confirmation link again");
    expect(h.resend).toHaveBeenCalledTimes(1);
    expect(h.resend.mock.calls[0][0]).toMatchObject({ type: "signup", email: "new@example.com" });
  });

  it("429: a resend refused for a rate limit says so and is sent once", async () => {
    h.signInWithPassword.mockResolvedValue({ data: {}, error: { message: "Invalid login credentials" } });
    h.signUp.mockResolvedValue({ data: { user: { identities: [{}] }, session: null }, error: null });
    h.resend.mockResolvedValue({ data: {}, error: { message: "For security purposes, you can only request this after 60 seconds. rate limit", status: 429 } });
    mount("/auth");
    await signInForm("new@example.com");
    await press(/^Continue$/);
    await press("Create a new account");
    await press("Email the confirmation link again");
    expect(await screen.findByRole("alert")).toHaveTextContent(/Too many attempts/);
    expect(h.resend).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Email the confirmation link again" })).toBeInTheDocument();
  });
});
