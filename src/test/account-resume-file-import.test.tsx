/**
 * A RÉSUMÉ FILE INTO THE MATCHING RÉSUMÉ (account, 2026-12-19).
 *
 * The uploader reads a file as the scanner does: the 10 MB limit before any
 * upload, PDF to parse-pdf and Word to parse-docx through the same resilient
 * callers, the parsers' refusal codes in the reader's language, an old .doc
 * refused by name. The text read is shown for a check and saved only when the
 * person presses Use, through the save the page hands it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  calls: [] as Array<{ fn: string; file: unknown }>,
  answer: null as null | { data: unknown; error: unknown; errorBody?: unknown },
  errors: [] as Array<{ title: string; description?: string }>,
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn((title: string, o?: { description?: string }) => { h.errors.push({ title, description: o?.description }); }),
  }),
}));
vi.mock("@/lib/resilient-edge-function", () => ({
  resilientCallers: {
    parsePdf: vi.fn(async (form: FormData) => { h.calls.push({ fn: "parse-pdf", file: form.get("file") }); return h.answer; }),
    parseDocx: vi.fn(async (form: FormData) => { h.calls.push({ fn: "parse-docx", file: form.get("file") }); return h.answer; }),
  },
}));

import { ResumeFileImport, MAX_RESUME_FILE_BYTES, fileKind } from "@/components/account/ResumeFileImport";

const TEXT = "Jane Doe — Registered Nurse. Six years in acute care, Chicago IL. Skills: triage, IV therapy, Epic charting, patient education.";
const pick = (file: File) => fireEvent.change(screen.getByTestId("resume-file-input"), { target: { files: [file] } });
const pdf = (size?: number) => {
  const f = new File(["%PDF-1.4"], "jane.pdf", { type: "application/pdf" });
  if (size) Object.defineProperty(f, "size", { value: size });
  return f;
};

beforeEach(() => { h.calls = []; h.errors = []; h.answer = { data: { success: true, text: TEXT, pages: 1 }, error: null }; });
afterEach(cleanup);

describe("reading a résumé file", () => {
  it("a PDF goes to parse-pdf, its text is shown for a check, and Use saves it", async () => {
    const onUse = vi.fn();
    render(<ResumeFileImport onUse={onUse} />);
    expect(screen.getByText("Upload PDF or Word")).toBeTruthy();
    pick(pdf());
    const box = await screen.findByLabelText("Text read from your résumé file") as HTMLTextAreaElement;
    expect(h.calls.map((c) => c.fn)).toEqual(["parse-pdf"]);
    expect((h.calls[0].file as File).name).toBe("jane.pdf");
    expect(box.value).toBe(TEXT);
    expect(screen.getByText("Check the text we read from jane.pdf")).toBeTruthy();
    expect(onUse).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Use this résumé for matching"));
    await waitFor(() => expect(onUse).toHaveBeenCalledWith(TEXT));
    await waitFor(() => expect(screen.queryByTestId("resume-file-confirm")).toBeNull());
  });

  it("a Word file goes to parse-docx", async () => {
    render(<ResumeFileImport onUse={vi.fn()} />);
    pick(new File(["PK"], "jane.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
    await screen.findByTestId("resume-file-confirm");
    expect(h.calls.map((c) => c.fn)).toEqual(["parse-docx"]);
  });

  it("an edit in the check box is what gets saved", async () => {
    const onUse = vi.fn();
    render(<ResumeFileImport onUse={onUse} />);
    pick(pdf());
    const box = await screen.findByLabelText("Text read from your résumé file");
    fireEvent.change(box, { target: { value: `${TEXT} Fixed.` } });
    fireEvent.click(screen.getByText("Use this résumé for matching"));
    await waitFor(() => expect(onUse).toHaveBeenCalledWith(`${TEXT} Fixed.`));
  });

  it("a file over 10 MB is refused before anything uploads", async () => {
    render(<ResumeFileImport onUse={vi.fn()} />);
    pick(pdf(MAX_RESUME_FILE_BYTES + 1));
    await waitFor(() => expect(h.errors).toEqual([{ title: "File too large", description: expect.stringContaining("10MB") }]));
    expect(h.calls).toEqual([]);
    expect(MAX_RESUME_FILE_BYTES).toBe(10 * 1024 * 1024);
  });

  it("an old .doc is refused by name, with the scanner's words", async () => {
    render(<ResumeFileImport onUse={vi.fn()} />);
    pick(new File(["x"], "old.doc", { type: "application/msword" }));
    await waitFor(() => expect(h.errors[0]?.title).toBe("Unsupported file type"));
    expect(h.errors[0].description).toMatch(/\.docx/);
    expect(h.calls).toEqual([]);
  });

  it("a parser refusal is said in the reader's language from its code", async () => {
    h.answer = { data: null, error: { title: "Error", description: "server words" }, errorBody: { code: "scanned_or_empty" } };
    render(<ResumeFileImport onUse={vi.fn()} />);
    pick(pdf());
    await waitFor(() => expect(h.errors.length).toBe(1));
    expect(h.errors[0].title).not.toBe("Error");
    expect(h.errors[0].description).not.toBe("server words");
    expect(screen.queryByTestId("resume-file-confirm")).toBeNull();
  });

  it("an answer with no text is a failure, not an empty résumé", async () => {
    h.answer = { data: { success: false }, error: null };
    const onUse = vi.fn();
    render(<ResumeFileImport onUse={onUse} />);
    pick(pdf());
    await waitFor(() => expect(h.errors[0]?.title).toBe("PDF parsing failed"));
    expect(onUse).not.toHaveBeenCalled();
  });

  it("text too short to match on is not saved", async () => {
    h.answer = { data: { success: true, text: "Jane Doe" }, error: null };
    const onUse = vi.fn();
    render(<ResumeFileImport onUse={onUse} />);
    pick(pdf());
    await screen.findByTestId("resume-file-confirm");
    fireEvent.click(screen.getByText("Use this résumé for matching"));
    await waitFor(() => expect(h.errors[0]?.title).toMatch(/too short/));
    expect(onUse).not.toHaveBeenCalled();
  });

  it("knows the three kinds it reads", () => {
    expect(fileKind({ name: "A.PDF", type: "" })).toBe("pdf");
    expect(fileKind({ name: "a.docx", type: "" })).toBe("docx");
    expect(fileKind({ name: "a.txt", type: "" })).toBe("txt");
    expect(fileKind({ name: "a.doc", type: "application/msword" })).toBeNull();
  });
});
