/**
 * NOTES WHOSE SAVE FAILED ARE NOT LOST (accounts-tools round 3, M6).
 *
 * A refused notes save left nothing waiting, so closing the tab, reloading or
 * leaving the view dropped the text without a word. Now leaving saves whenever
 * the box holds text the server has not got; the tab keeps the unsaved text
 * (session storage, gone with the tab) and puts it back after a reload, and
 * closing the tab with unsaved notes asks first. A box whose save landed keeps
 * no copy.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const db = vi.hoisted(() => ({ writes: [] as Array<{ notes: unknown }>, refuse: false }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      update: (patch: { notes: unknown }) => ({
        eq: () => ({
          select: async () => {
            db.writes.push(patch);
            return db.refuse ? { data: null, error: { code: "57014", message: "timeout" } } : { data: [{ id: "a1" }], error: null };
          },
        }),
      }),
    }),
  },
}));

import { RowNotes, notesDraftKey } from "@/components/account/RowNotes";

const settle = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };

beforeEach(() => { db.writes = []; db.refuse = false; sessionStorage.clear(); });
afterEach(() => cleanup());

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
    expect(sessionStorage.getItem(notesDraftKey("a1"))).toBe("old, then new");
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
