/**
 * ACCT ROUND 4, X4: SIGN-UP READS AS A SIGN-UP (src/pages/Auth.tsx).
 *
 * A new person types an email and password and presses Continue. They used to
 * get a red refusal, "Can't sign in? Email support…", an emphasised Forgot
 * password, and only then the offer — with the full-width button below still
 * "Continue", so pressing it (or Enter) repeated the failed sign-in. Now:
 *  - the offer comes first, the refusal follows as a note, no support line;
 *  - the main button (and Enter) creates the account; signing in again is a quiet link;
 *  - the password box asks the password manager for a NEW password;
 *  - the subtitle and footnote name the job loop, not scores and credits.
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

describe("a new person after Continue", () => {
  it("sees the offer before the refusal, and no support line", async () => {
    await refused();
    const offer = screen.getByTestId("offer-create");
    const note = screen.getByRole("alert");
    expect(offer.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING, "the refusal came before the offer").toBeTruthy();
    expect(note.className).not.toMatch(/text-destructive/);
    expect(screen.queryByText(/Can't sign in\? Email/)).toBeNull();
  });

  it("the main button is the step: Create a new account, with no Continue left to repeat the failure", async () => {
    await refused();
    expect(screen.queryByRole("button", { name: /^Continue$/ })).toBeNull();
    const main = screen.getByTestId("create-account");
    expect(main).toHaveAttribute("type", "submit");
    expect(main).toHaveTextContent("Create a new account");
    expect(screen.getAllByRole("button", { name: "Create a new account" })).toHaveLength(1);
  });

  it("Enter creates the account; it does not try the sign-in again", async () => {
    h.signUp.mockResolvedValue({ data: { session: sessionFor("new@example.com"), user: { identities: [{}] } }, error: null });
    await refused();
    await act(async () => { fireEvent.submit(screen.getByLabelText(/^Password$/).closest("form")!); });
    expect(h.signUp).toHaveBeenCalledTimes(1);
    expect(h.signInWithPassword).toHaveBeenCalledTimes(1);
    emit("SIGNED_IN", sessionFor("new@example.com"));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/jobs"));
  });

  it("a member who mistyped can still sign in again from the quiet link", async () => {
    await refused("member@example.com", "typo-password");
    h.signInWithPassword.mockImplementation(async () => { emit("SIGNED_IN", sessionFor("member@example.com")); return { data: {}, error: null }; });
    typeIn(/^Password$/, "the-real-password");
    await press("Try signing in again instead");
    expect(h.signUp).not.toHaveBeenCalled();
    expect(h.signInWithPassword).toHaveBeenLastCalledWith({ email: "member@example.com", password: "the-real-password" });
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/jobs"));
  });

  it("the password box asks for a new password while creating, and a current one otherwise", async () => {
    mount("/auth");
    expect(screen.getByLabelText(/^Password$/)).toHaveAttribute("autocomplete", "current-password");
    cleanup();
    await refused();
    expect(screen.getByLabelText(/^Password$/)).toHaveAttribute("autocomplete", "new-password");
    typeIn(/^Email$/, "other@example.com");
    expect(screen.getByLabelText(/^Password$/)).toHaveAttribute("autocomplete", "current-password");
  });

  it("the page sells the job loop, not scores and credits", async () => {
    mount("/auth");
    await screen.findByRole("heading", { name: "Sign in or create your free account" });
    expect(document.body.textContent).toMatch(/live jobs that fit your resume/);
    expect(document.body.textContent).not.toMatch(/credits and purchases/);
  });
});
