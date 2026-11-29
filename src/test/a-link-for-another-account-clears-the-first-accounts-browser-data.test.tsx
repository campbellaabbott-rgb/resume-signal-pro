/**
 * A LINK FOR ANOTHER ACCOUNT CLEARS THE FIRST ACCOUNT'S BROWSER DATA
 * (S14X-099).
 *
 * WHAT WAS WRONG. Signed in as A, a person who opened (and said yes to) a
 * link for B had B's session handed straight to the client: adoptSession
 * only called setSession. Nothing A left in this browser went, so A's checkout
 * address, A's credit-purchase ids, A's member mark and the résumé copies of
 * A's tab stayed, and were then used as B's.
 *
 * WHAT HOLDS NOW: before B's session is handed over, adoptSession reads the
 * session this browser holds; when it names another account, everything a
 * deliberate sign-out of A would clear is cleared first, and the shared mark
 * tells A's other tabs to drop their copies too. The same account clears
 * nothing.
 *
 * A FAILED HANDOVER GIVES THE FIRST ACCOUNT ITS WORK BACK (AUTH-RLS-03).
 * The clear still comes first, but when B's session is then refused, or the
 * handover blips, A was left signed in with nothing: the builder draft that
 * exists nowhere else, the scans, the résumé this tab carried, A's address
 * and credits. What the clear removes is now held in memory first and put
 * back when the handover fails while this browser's session still names A,
 * and the sign-out mark is withdrawn. When A's session went too, nothing is
 * put back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

const h = vi.hoisted(() => ({
  here: null as null | { user: { id: string; email: string } },
  order: [] as string[],
  heldAtSetSession: null as null | Record<string, string | null>,
  /** What setSession answers: the default is a handover that works. */
  setSessionAnswer: null as null | (() => Promise<{ data: unknown; error: unknown }>),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      getSession: async () => { h.order.push("getSession"); return { data: { session: h.here } }; },
      setSession: async () => {
        h.order.push("setSession");
        h.heldAtSetSession = {
          credits: localStorage.getItem("scanCreditsSessions"),
          checkoutEmail: localStorage.getItem("scanCreditsEmail"),
          resume: sessionStorage.getItem("rb_resume_text"),
        };
        if (h.setSessionAnswer) return h.setSessionAnswer();
        return { data: {}, error: null };
      },
      signOut: async () => ({ error: null }),
    },
    functions: { invoke: async () => ({ data: null, error: null }) },
  },
}));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: async () => ({}) } } }));
vi.mock("@/hooks/use-toast", () => ({ toast: () => undefined, useToast: () => ({ toast: () => undefined }) }));

import { AuthProvider, SIGN_OUT_MARK_KEY, useAuth } from "@/contexts/AuthContext";
import { CREDIT_SESSIONS_KEY } from "@/lib/purchase-proofs";
import type { Probed } from "@/lib/auth-probe";

let api: ReturnType<typeof useAuth> | null = null;
function Probe() { api = useAuth(); return null; }

const probed = (id: string, email: string) => ({
  email,
  session: { access_token: `at-${id}`, refresh_token: `rt-${id}`, user: { id, email } },
}) as unknown as Probed;

function fillAsA() {
  localStorage.setItem(CREDIT_SESSIONS_KEY, "[\"cs_live_A_ONLY\"]");
  localStorage.setItem("scanCreditsEmail", "a@example.com");
  localStorage.setItem("rb_last_email", "a@example.com");
  sessionStorage.setItem("rb_resume_text", "Alex A. résumé");
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  h.here = { user: { id: "user-a", email: "a@example.com" } };
  h.order = [];
  h.heldAtSetSession = null;
  h.setSessionAnswer = null;
  api = null;
});
afterEach(cleanup);

describe("S14X-099: adopting another account's session", () => {
  it("clears what account A left here BEFORE B's session is handed over, and marks the sign-out for A's other tabs", async () => {
    expect(CREDIT_SESSIONS_KEY).toBe("scanCreditsSessions");
    fillAsA();
    render(<AuthProvider><Probe /></AuthProvider>);
    let res: unknown;
    await act(async () => { res = await api!.adoptSession(probed("user-b", "b@example.com")); });
    expect(h.heldAtSetSession, "account A's credits, address and résumé were handed to account B").toEqual({ credits: null, checkoutEmail: null, resume: null });
    expect(h.order.lastIndexOf("getSession")).toBeLessThan(h.order.indexOf("setSession"));
    expect(localStorage.getItem("rb_last_email")).toBeNull();
    expect(Number(localStorage.getItem(SIGN_OUT_MARK_KEY))).toBeGreaterThan(0);
    expect(res).toBe("ok");
  });

  it("the same account clears nothing", async () => {
    fillAsA();
    render(<AuthProvider><Probe /></AuthProvider>);
    await act(async () => { await api!.adoptSession(probed("user-a", "a@example.com")); });
    expect(h.heldAtSetSession).toEqual({ credits: "[\"cs_live_A_ONLY\"]", checkoutEmail: "a@example.com", resume: "Alex A. résumé" });
    expect(localStorage.getItem(SIGN_OUT_MARK_KEY)).toBeNull();
  });

  it("a browser with no session clears nothing", async () => {
    fillAsA();
    h.here = null;
    render(<AuthProvider><Probe /></AuthProvider>);
    await act(async () => { await api!.adoptSession(probed("user-b", "b@example.com")); });
    expect(h.heldAtSetSession?.credits).toBe("[\"cs_live_A_ONLY\"]");
    expect(localStorage.getItem(SIGN_OUT_MARK_KEY)).toBeNull();
  });
});

describe("AUTH-RLS-03: a failed handover gives the first account its work back", () => {
  const DRAFT = JSON.stringify({ personal: { name: "Alex A." }, experience: [{ id: "e1", title: "Nurse" }] });
  /** Everything of A's the clear removes, as A left it. */
  function fillAllAsA() {
    fillAsA();
    localStorage.setItem("resumeBuilderDraft", DRAFT);
    localStorage.setItem("rb_scan_history", "[{\"score\":71}]");
    localStorage.setItem("resume_scan_cache_abc123", "{\"report\":1}");
    sessionStorage.setItem("rb_board_resume", "Alex A. board résumé");
  }
  const heldByA = () => ({
    credits: localStorage.getItem(CREDIT_SESSIONS_KEY),
    checkoutEmail: localStorage.getItem("scanCreditsEmail"),
    lastEmail: localStorage.getItem("rb_last_email"),
    draft: localStorage.getItem("resumeBuilderDraft"),
    history: localStorage.getItem("rb_scan_history"),
    report: localStorage.getItem("resume_scan_cache_abc123"),
    resume: sessionStorage.getItem("rb_resume_text"),
    boardResume: sessionStorage.getItem("rb_board_resume"),
  });
  const asLeft = {
    credits: "[\"cs_live_A_ONLY\"]",
    checkoutEmail: "a@example.com",
    lastEmail: "a@example.com",
    draft: DRAFT,
    history: "[{\"score\":71}]",
    report: "{\"report\":1}",
    resume: "Alex A. résumé",
    boardResume: "Alex A. board résumé",
  };
  const adopt = async () => {
    render(<AuthProvider><Probe /></AuthProvider>);
    let res: unknown;
    await act(async () => { res = await api!.adoptSession(probed("user-b", "b@example.com")); });
    return res;
  };

  it("a handover the network broke, with A still signed in, puts back all of A's work and withdraws the sign-out mark", async () => {
    fillAllAsA();
    h.setSessionAnswer = async () => ({ data: {}, error: { status: 503, message: "Service Unavailable" } });
    expect(await adopt()).toBe("transient");
    expect(h.heldAtSetSession, "B's handover still saw A's data: the clear must come first").toEqual({ credits: null, checkoutEmail: null, resume: null });
    expect(heldByA(), "A is still signed in here and lost the work").toEqual(asLeft);
    expect(localStorage.getItem(SIGN_OUT_MARK_KEY), "A's other tabs were left told that A signed out").toBeNull();
  });

  it("a handover the auth server refused, with A still signed in, does the same", async () => {
    fillAllAsA();
    h.setSessionAnswer = async () => ({ data: {}, error: { status: 403, message: "Invalid Refresh Token" } });
    expect(await adopt()).toBe("refused");
    expect(heldByA()).toEqual(asLeft);
    expect(localStorage.getItem(SIGN_OUT_MARK_KEY)).toBeNull();
  });

  it("a handover that throws is transient, and gives A its work back too", async () => {
    fillAllAsA();
    h.setSessionAnswer = async () => { throw new TypeError("Failed to fetch"); };
    expect(await adopt()).toBe("transient");
    expect(heldByA()).toEqual(asLeft);
  });

  it("when A's own session went in the failure, nothing is put back and the mark stays", async () => {
    fillAllAsA();
    h.setSessionAnswer = async () => { h.here = null; return { data: {}, error: { status: 400, message: "refresh_token_not_found" } }; };
    expect(await adopt()).toBe("refused");
    expect(Object.values(heldByA()).every((v) => v === null), "A's data came back with no account signed in to own it").toBe(true);
    expect(Number(localStorage.getItem(SIGN_OUT_MARK_KEY))).toBeGreaterThan(0);
  });

  it("a handover that works keeps nothing of A's", async () => {
    fillAllAsA();
    expect(await adopt()).toBe("ok");
    expect(Object.values(heldByA()).every((v) => v === null)).toBe(true);
    expect(Number(localStorage.getItem(SIGN_OUT_MARK_KEY))).toBeGreaterThan(0);
  });
});
