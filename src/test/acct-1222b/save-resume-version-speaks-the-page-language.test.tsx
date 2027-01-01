/**
 * SAVING A RÉSUMÉ VERSION SPEAKS THE PAGE'S LANGUAGE (acct 2026-12-22).
 *
 * The signed-in save box was English in every language: its heading, the
 * button, "Saving…", the suggested name's " — scored N", the saved note and
 * the error. The error also told the person the feature "may still be
 * deploying", which is not why a save fails. Every word is a saveResume.* key
 * in all nine languages now, and a failed save says to try again, with the
 * button there to do it.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n, { loadLocale } from "@/i18n";

const speak = async (l: string) => { await act(async () => { await loadLocale(l); await i18n.changeLanguage(l); }); };

const h = vi.hoisted(() => ({ error: null as unknown, inserts: [] as Array<Record<string, unknown>> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/hooks/use-board-totals", async (orig) => ({ ...(await orig<typeof import("@/hooks/use-board-totals")>()), useBoardTotals: () => null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ insert: async (row: Record<string, unknown>) => { h.inserts.push(row); return { error: h.error }; } }) },
}));

import { SaveResumeVersion } from "@/components/SaveResumeVersion";

const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const KEYS = ["defaultLabelScored", "untitled", "savedTitle", "savedBody", "saveTitle", "saving", "saveButton", "saveFailed"];
const locale = (l: string) => JSON.parse(readFileSync(resolve(__dirname, `../../i18n/locales/${l}.json`), "utf8"));
const mount = () => render(<MemoryRouter><SaveResumeVersion resumeText="Jane Doe, engineer." score={71} /></MemoryRouter>);

afterEach(async () => { cleanup(); h.error = null; h.inserts = []; if (i18n.language !== "en") await act(async () => { await i18n.changeLanguage("en"); }); });

describe("the save box's words", () => {
  it("every saveResume key is in all nine languages, its own text outside English, with the same placeholders and link tag", () => {
    const en = locale("en").saveResume;
    for (const l of LOCALES) {
      const sr = locale(l).saveResume;
      for (const k of KEYS) {
        expect(typeof sr[k], `${l} saveResume.${k}`).toBe("string");
        expect(sr[k].match(/\{\{\w+\}\}|<\/?account>/g)?.sort(), `${l} ${k}`).toEqual(en[k].match(/\{\{\w+\}\}|<\/?account>/g)?.sort());
        if (!l.startsWith("en") && !["saving", "defaultLabelScored"].includes(k)) expect(sr[k], `${l} ${k}`).not.toBe(en[k]);
      }
      expect(sr.saveFailed, l).not.toMatch(/deploy/i);
    }
  });

  it("no English sentence is left in the component's markup", () => {
    const src = readFileSync(resolve(__dirname, "../../components/SaveResumeVersion.tsx"), "utf8");
    for (const s of ["|| \"Untitled version\"", ">Version saved<", "Find it under <Link", ">Save this resume version<", "\"Saving…\" :", "may still be deploying", "` — scored"]) {
      expect(src, s).not.toContain(s);
    }
  });

  it("in German, the box, the suggested name and the saved note are German", async () => {
    await speak("de");
    mount();
    const de = locale("de").saveResume;
    expect(screen.getByText(de.saveTitle)).toBeTruthy();
    const box = screen.getByRole("textbox") as HTMLInputElement;
    expect(box.value).toMatch(/— Punktzahl 71$/);
    expect(box.value).not.toMatch(/scored/);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: de.saveButton })); });
    expect(screen.getByText(de.savedTitle)).toBeTruthy();
    const link = screen.getByRole("link", { name: "Ihrem Konto" });
    expect(link.getAttribute("href")).toBe("/account?view=resume");
  });

  it("an empty name is saved as the language's untitled name", async () => {
    await speak("fr");
    mount();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "   " } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: locale("fr").saveResume.saveButton })); });
    expect(h.inserts[0].label).toBe("Version sans nom");
  });
});

describe("a failed save", () => {
  it("says to try again, not that the feature may still be deploying, and the button is there to retry", async () => {
    h.error = { code: "500", message: "boom" };
    mount();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save version" })); });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("Couldn't save this version. Please try again.");
    expect(document.body.textContent).not.toMatch(/deploy/i);
    h.error = null;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save version" })); });
    expect(screen.getByText("Version saved")).toBeTruthy();
    expect(h.inserts).toHaveLength(2);
  });
});
