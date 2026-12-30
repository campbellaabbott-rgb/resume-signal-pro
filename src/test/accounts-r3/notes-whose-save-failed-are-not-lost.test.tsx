/**
 * NOTES WHOSE SAVE FAILED ARE NOT LOST (accounts-tools round 3, M6).
 *
 * A refused notes save left nothing waiting, so closing the tab, reloading or
 * leaving the view dropped the text without a word. Now leaving saves whenever
 * the box holds text the server has not got; the tab keeps the unsaved text
 * (session storage, gone with the tab) and puts it back after a reload, and
 * closing the tab with unsaved notes asks first. A box whose save landed keeps
 * no copy.
 *
 * Review of round 3: a save sent as the tab closes is a keepalive fetch with
 * the held token; a tab copy typed over notes that have changed since does
 * not overwrite them; a box gone with its column asks nothing on leaving.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const db = vi.hoisted(() => ({ writes: [] as Array<{ notes: unknown }>, refuse: false, missing: false }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      update: (patch: { notes: unknown }) => ({
        eq: () => ({
          select: async () => {
            db.writes.push(patch);
            if (db.missing) return { data: null, error: { code: "42703", message: "column user_applications.notes does not exist" } };
            return db.refuse ? { data: null, error: { code: "57014", message: "timeout" } } : { data: [{ id: "a1" }], error: null };
          },
        }),
      }),
    }),
  },
}));

import { RowNotes, notesDraftKey } from "@/components/account/RowNotes";
import { setLeaveToken } from "@/lib/leave-write";

const settle = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };

beforeEach(() => { db.writes = []; db.refuse = false; db.missing = false; sessionStorage.clear(); setLeaveToken(null); });
afterEach(() => { cleanup(); setLeaveToken(null); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const draftText = (id: string) => { const raw = sessionStorage.getItem(notesDraftKey(id)); return raw === null ? null : (JSON.parse(raw) as { t: string }).t; };

describe("RowNotes after a refused save", () => {
  it("leaving the view sends the unsaved text again", async () => {
    db.refuse = true;
    const { unmount } = render(<RowNotes appId="a1" company="Acme" initial={null} />);
    const box = screen.getByRole("textbox");
    await act(async () => { fireEvent.change(box, { target: { value: "Recruiter: Jane Doe" } }); fireEvent.blur(box); });
    await settle();
    expect(screen.getByText("Couldn't save your notes.", { exact: false })).toBeInTheDocument();
    db.refuse = false;
    unmount();
    await settle();
    expect(db.writes.at(-1)).toEqual({ notes: "Recruiter: Jane Doe" });
  });

  it("pagehide sends it, though no save was waiting", async () => {
    db.refuse = true;
    render(<RowNotes appId="a1" company="Acme" initial={null} />);
    const box = screen.getByRole("textbox");
    await act(async () => { fireEvent.change(box, { target: { value: "Call back Friday" } }); fireEvent.blur(box); });
    await settle();
    const n = db.writes.length;
    db.refuse = false;
    await act(async () => { window.dispatchEvent(new Event("pagehide")); });
    await settle();
    expect(db.writes.length).toBe(n + 1);
  });

  it("the tab keeps the unsaved text and puts it back (and saves it) when the box comes back", async () => {
    db.refuse = true;
    const first = render(<RowNotes appId="a1" company="Acme" initial="old" />);
    await act(async () => { fireEvent.change(screen.getByRole("textbox"), { target: { value: "old, then new" } }); fireEvent.blur(screen.getByRole("textbox")); });
    await settle();
    expect(draftText("a1")).toBe("old, then new");
    first.unmount();
    await settle();
    db.refuse = false;
    db.writes = [];
    render(<RowNotes appId="a1" company="Acme" initial="old" />);
    await settle();
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("old, then new");
    expect(db.writes).toEqual([{ notes: "old, then new" }]);
    expect(sessionStorage.getItem(notesDraftKey("a1"))).toBeNull();
  });

  it("closing the tab with unsaved notes asks first; with every word saved it does not", async () => {
    db.refuse = true;
    render(<RowNotes appId="a1" company="Acme" initial={null} />);
    await act(async () => { fireEvent.change(screen.getByRole("textbox"), { target: { value: "x" } }); fireEvent.blur(screen.getByRole("textbox")); });
    await settle();
    const ask = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ask);
    expect(ask.defaultPrevented).toBe(true);
    db.refuse = false;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try again" })); });
    await settle();
    const quiet = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(quiet);
    expect(quiet.defaultPrevented).toBe(false);
    expect(sessionStorage.getItem(notesDraftKey("a1"))).toBeNull();
  });

  it("a box nobody typed in sends nothing on leaving and keeps no copy", async () => {
    const { unmount } = render(<RowNotes appId="a1" company="Acme" initial="kept" />);
    await act(async () => { window.dispatchEvent(new Event("pagehide")); });
    unmount();
    await settle();
    expect(db.writes).toEqual([]);
    expect(sessionStorage.getItem(notesDraftKey("a1"))).toBeNull();
  });
});

describe("RowNotes, review of round 3", () => {
  it("a save sent on pagehide is a keepalive fetch with the held token, started inside the event", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://proj.example.co");
    vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "pk_test");
    const calls: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => { calls.push({ url, init }); return Promise.resolve(new Response(JSON.stringify([{ id: "a1" }]), { status: 200 })); });
    setLeaveToken("tok-member");
    db.refuse = true;
    render(<RowNotes appId="a1" company="Acme" initial={null} />);
    await act(async () => { fireEvent.change(screen.getByRole("textbox"), { target: { value: "Recruiter: Sam" } }); fireEvent.blur(screen.getByRole("textbox")); });
    await settle();
    const viaClient = db.writes.length;
    // No await between the event and fetch: it is called inside dispatchEvent.
    window.dispatchEvent(new Event("pagehide"));
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0];
    expect(url).toBe("https://proj.example.co/rest/v1/user_applications?id=eq.a1&select=id");
    expect(init.method).toBe("PATCH");
    expect(init.keepalive).toBe(true);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok-member");
    expect(JSON.parse(String(init.body))).toEqual({ notes: "Recruiter: Sam" });
    await settle();
    expect(db.writes.length, "the leave save also went through the client").toBe(viaClient);
    expect(screen.getByText("Saved")).toBeInTheDocument();
    expect(sessionStorage.getItem(notesDraftKey("a1"))).toBeNull();
  });

  it("a tab copy typed over notes that changed since keeps the newer saved notes, saves nothing, and offers the copy back", async () => {
    sessionStorage.setItem(notesDraftKey("a1"), JSON.stringify({ t: "tab text from Monday", b: "old" }));
    render(<RowNotes appId="a1" company="Acme" initial="newer, from the phone" />);
    await settle();
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("newer, from the phone");
    expect(db.writes).toEqual([]);
    const ask = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ask);
    expect(ask.defaultPrevented).toBe(false);
    expect(document.querySelector("[data-notes-newer]")).not.toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Use this tab's text" })); });
    await settle();
    expect(db.writes).toEqual([{ notes: "tab text from Monday" }]);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("tab text from Monday");
  });

  it("Keep the saved notes drops the tab copy", async () => {
    sessionStorage.setItem(notesDraftKey("a1"), JSON.stringify({ t: "stale", b: "old" }));
    render(<RowNotes appId="a1" company="Acme" initial="newer" />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Keep the saved notes" })); });
    expect(sessionStorage.getItem(notesDraftKey("a1"))).toBeNull();
    expect(document.querySelector("[data-notes-newer]")).toBeNull();
    expect(db.writes).toEqual([]);
  });

  it("a tab copy typed over the notes still saved is put back and saved, as before", async () => {
    sessionStorage.setItem(notesDraftKey("a1"), JSON.stringify({ t: "old, then more", b: "old" }));
    render(<RowNotes appId="a1" company="Acme" initial="old" />);
    await settle();
    expect(db.writes).toEqual([{ notes: "old, then more" }]);
  });

  it("once the column is found missing the box is gone, and leaving asks nothing and keeps no copy", async () => {
    db.missing = true;
    render(<RowNotes appId="a1" company="Acme" initial="" />);
    await act(async () => { fireEvent.change(screen.getByRole("textbox"), { target: { value: "x" } }); fireEvent.blur(screen.getByRole("textbox")); });
    await settle();
    expect(screen.queryByRole("textbox")).toBeNull();
    const ask = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ask);
    expect(ask.defaultPrevented).toBe(false);
    expect(sessionStorage.getItem(notesDraftKey("a1"))).toBeNull();
    const n = db.writes.length;
    await act(async () => { window.dispatchEvent(new Event("pagehide")); });
    await settle();
    expect(db.writes.length).toBe(n);
  });
});
