/**
 * A SIGN-OUT TAKES A ROW'S UNSAVED NOTES (review of accounts round 3).
 *
 * RowNotes keeps a row's unsaved private notes (a recruiter's name, what was
 * said) in this tab's session storage under `rb:row-notes-draft:<row id>`.
 * On a shared computer the next person signs in on the same tab, so the
 * sign-out must remove them like the other personal session keys
 * (AuthContext PERSONAL_SESSION_PREFIXES). A handover to another account's
 * link that fails while the first account is still signed in puts them back
 * with the rest of that account's work (AUTH-RLS-03); one that works does not.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

const h = vi.hoisted(() => ({
  here: null as null | { user: { id: string; email: string } },
  setSessionAnswer: null as null | (() => Promise<{ data: unknown; error: unknown }>),
  draftAtSetSession: "unset" as string | null,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      getSession: async () => ({ data: { session: h.here } }),
      setSession: async () => {
        h.draftAtSetSession = sessionStorage.getItem("rb:row-notes-draft:a1");
        return h.setSessionAnswer ? h.setSessionAnswer() : { data: {}, error: null };
      },
      signOut: async () => ({ error: null }),
    },
    functions: { invoke: async () => ({ data: null, error: null }) },
  },
}));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: async () => ({}) } } }));
vi.mock("@/hooks/use-toast", () => ({ toast: () => undefined, useToast: () => ({ toast: () => undefined }) }));

import { AuthProvider, PERSONAL_SESSION_PREFIXES, clearPersonalBrowserData, useAuth } from "@/contexts/AuthContext";
import { notesDraftKey } from "@/components/account/RowNotes";
import type { Probed } from "@/lib/auth-probe";

let api: ReturnType<typeof useAuth> | null = null;
function Probe() { api = useAuth(); return null; }
const probed = (id: string, email: string) => ({
  email,
  session: { access_token: `at-${id}`, refresh_token: `rt-${id}`, user: { id, email } },
}) as unknown as Probed;

const A1 = JSON.stringify({ t: "Recruiter: Jane Doe, call back Friday", b: "" });
const A2 = "Asked about the visa";
const fill = () => {
  sessionStorage.setItem(notesDraftKey("a1"), A1);
  sessionStorage.setItem(notesDraftKey("a2"), A2);
  sessionStorage.setItem("rb_unrelated_ui_state", "kept");
};

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  h.here = { user: { id: "user-a", email: "a@example.com" } };
  h.setSessionAnswer = null; h.draftAtSetSession = "unset";
  api = null;
});
afterEach(cleanup);

describe("a row's unsaved notes on a shared computer", () => {
  it("RowNotes' key is under a prefix the sign-out clears", () => {
    expect(PERSONAL_SESSION_PREFIXES.some((p) => notesDraftKey("x").startsWith(p))).toBe(true);
  });

  it("a sign-out removes every row's unsaved notes from the tab, and nothing else of the tab's", async () => {
    fill();
    render(<AuthProvider><Probe /></AuthProvider>);
    await act(async () => { await api!.signOut(); });
    expect(sessionStorage.getItem(notesDraftKey("a1"))).toBeNull();
    expect(sessionStorage.getItem(notesDraftKey("a2"))).toBeNull();
    expect(sessionStorage.getItem("rb_unrelated_ui_state")).toBe("kept");
  });

  it("the clear itself removes them (the other tabs' path through the mark)", () => {
    fill();
    clearPersonalBrowserData();
    expect(sessionStorage.getItem(notesDraftKey("a1"))).toBeNull();
    expect(sessionStorage.getItem(notesDraftKey("a2"))).toBeNull();
  });

  it("a handover that fails with A still signed in puts A's unsaved notes back, exactly as they were", async () => {
    fill();
    h.setSessionAnswer = async () => ({ data: {}, error: { status: 503, message: "Service Unavailable" } });
    render(<AuthProvider><Probe /></AuthProvider>);
    let res: unknown;
    await act(async () => { res = await api!.adoptSession(probed("user-b", "b@example.com")); });
    expect(res).toBe("transient");
    expect(h.draftAtSetSession, "B's handover still saw A's notes: the clear must come first").toBeNull();
    expect(sessionStorage.getItem(notesDraftKey("a1"))).toBe(A1);
    expect(sessionStorage.getItem(notesDraftKey("a2"))).toBe(A2);
  });

  it("a handover that works keeps none of them", async () => {
    fill();
    render(<AuthProvider><Probe /></AuthProvider>);
    await act(async () => { await api!.adoptSession(probed("user-b", "b@example.com")); });
    expect(sessionStorage.getItem(notesDraftKey("a1"))).toBeNull();
    expect(sessionStorage.getItem(notesDraftKey("a2"))).toBeNull();
  });
});
