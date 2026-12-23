/**
 * THE RECOVERY FORM LABELS ITS TWO MODES IN THE READER'S LANGUAGE (ORPH-11b,
 * with sweep SH-06 and SH-07).
 *
 * After a payment whose résumé the page no longer holds, Success.tsx asks for
 * it again through ResumeRecovery. Its heading, help and toasts read
 * resumeRecovery keys, but the two mode buttons, the file button, the
 * character counter, the submit button and the line under it were English
 * literals, so a French buyer was asked in French and answered in English.
 * The keys for most of them were already in all nine files.
 *
 * Two controls had no name a screen reader could say: the icon-only button
 * that removes the chosen file, and the paste box, named only by its
 * placeholder. Both are named through t() now; the box reuses its
 * placeholder's key.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement as h } from "react";
import i18n from "@/i18n";
import { readLocale } from "./helpers/locale-strings";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) } },
}));

import { ResumeRecovery } from "@/components/ResumeRecovery";

const FR = readLocale("fr.json") as { resumeRecovery: Record<string, string> };
const EN = readLocale("en.json") as { resumeRecovery: Record<string, string> };
const SLOW = { timeout: 4000 } as const;
/** An accessible name, as a screen reader is given it: runs of white space read as one space. */
const spoken = (s: string) => s.replace(/\s+/g, " ").trim();

/** Every English line the form used to carry as a literal. */
const ENGLISH_LITERALS = ["Upload File", "Paste Text", "Browse Files", "Generate Analysis", "Extracting...", "Your analysis will be ready in seconds", " chars"];

async function inFrench() {
  i18n.addResourceBundle("fr", "translation", FR, true, true);
  await i18n.changeLanguage("fr");
}

const textFile = () => new File(["Jane Doe\nSenior Data Engineer\nPython, SQL, Airflow, five years at a retailer."], "cv.txt", { type: "text/plain" });

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("en");
});

describe("the recovery form in French", () => {
  it("names both modes, the file button and the submit in French, and holds none of the English", async () => {
    await inFrench();
    const { container } = render(h(ResumeRecovery, { onResumeTextReady: () => {} }));
    expect(screen.getByRole("button", { name: FR.resumeRecovery.uploadFile })).toBeTruthy();
    expect(screen.getByRole("button", { name: FR.resumeRecovery.pasteText })).toBeTruthy();
    expect(screen.getByRole("button", { name: new RegExp(FR.resumeRecovery.generateAnalysis) })).toBeTruthy();
    expect(container.textContent).toContain(FR.resumeRecovery.browseFiles);
    expect(container.textContent).toContain(FR.resumeRecovery.readyInSeconds);
    for (const s of ENGLISH_LITERALS) expect(container.textContent, `the French form still says "${s}"`).not.toContain(s);
  });

  it("the paste box is named by its placeholder's key and counts in French", async () => {
    await inFrench();
    const { container } = render(h(ResumeRecovery, { onResumeTextReady: () => {} }));
    fireEvent.click(screen.getByRole("button", { name: FR.resumeRecovery.pasteText }));
    const box = screen.getByRole("textbox", { name: spoken(FR.resumeRecovery.pastePlaceholder) });
    fireEvent.change(box, { target: { value: "Bonjour" } });
    expect(container.textContent).toContain(`7 ${FR.resumeRecovery.chars}`);
    for (const s of ENGLISH_LITERALS) expect(container.textContent, `the French form still says "${s}"`).not.toContain(s);
  });

  it("the button that removes the chosen file has a French name", async () => {
    await inFrench();
    render(h(ResumeRecovery, { onResumeTextReady: () => {} }));
    fireEvent.change(screen.getByLabelText(FR.resumeRecovery.dropHere), { target: { files: [textFile()] } });
    const remove = await screen.findByRole("button", { name: FR.resumeRecovery.removeFile }, SLOW);
    fireEvent.click(remove);
    await waitFor(() => expect(screen.queryByRole("button", { name: FR.resumeRecovery.removeFile })).toBeNull(), SLOW);
  });
});

describe("the recovery form in English", () => {
  it("both unnamed controls have names, and the labels are the English file's", async () => {
    render(h(ResumeRecovery, { onResumeTextReady: () => {} }));
    expect(screen.getByRole("button", { name: EN.resumeRecovery.uploadFile })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(EN.resumeRecovery.dropHere), { target: { files: [textFile()] } });
    expect(await screen.findByRole("button", { name: EN.resumeRecovery.removeFile }, SLOW)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: EN.resumeRecovery.pasteText }));
    expect(screen.getByRole("textbox", { name: spoken(EN.resumeRecovery.pastePlaceholder) })).toBeTruthy();
  });

  it("every key the form reads is in all nine languages, and no translation is the English copied across", () => {
    const keys = ["uploadFile", "pasteText", "browseFiles", "removeFile", "chars", "extractingBtn", "generateAnalysis", "readyInSeconds", "pastePlaceholder"];
    for (const file of ["en.json", "en-GB.json", "de.json", "es.json", "fr.json", "hi.json", "nl.json", "pt.json", "tl.json"]) {
      const rr = (readLocale(file) as { resumeRecovery: Record<string, string> }).resumeRecovery;
      for (const k of keys) {
        expect(typeof rr[k], `${file} resumeRecovery.${k}`).toBe("string");
        if (!file.startsWith("en") && k !== "chars") expect(rr[k], `${file} resumeRecovery.${k} is the English`).not.toBe(EN.resumeRecovery[k]);
      }
    }
  });
});
