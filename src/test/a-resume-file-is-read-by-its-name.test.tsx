/**
 * THE UPLOADER'S FAILURE STATES (accounts round 5: audit L18, L19, M16, M17,
 * M23).
 *
 * - "CV.DOCX" dropped from a phone (no MIME type) was refused, and the
 *   picker sent any file on to the page unchecked (L18, L19).
 * - A pasted résumé of 101-119 characters was told it was ready, then the
 *   scanner refused it in English (M23).
 * - A failed spreadsheet import wrote "Error: …" into the job-description
 *   box, so the next scan sent the error as the posting (M16); a LinkedIn
 *   file that was not a PDF, or that could not be read, ended in silence (M17).
 *
 * The real uploader, standalone, with the parsers faked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET, SLOW } from "./helpers/mount-budget";

vi.setConfig(MOUNT_TEST_BUDGET);

vi.mock("@/integrations/supabase/client", () => {
  const chain: Record<string, unknown> = {};
  for (const k of ["select", "eq", "neq", "in", "is", "not", "or", "order", "limit", "range", "gte", "lte", "insert", "upsert", "update", "delete"]) chain[k] = () => chain;
  Object.assign(chain, {
    maybeSingle: async () => ({ data: null, error: null }),
    single: async () => ({ data: null, error: null }),
    then: (r: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(r),
  });
  return {
    supabase: {
      from: () => chain,
      rpc: async () => ({ data: null, error: null }),
      functions: { invoke: async () => ({ data: null, error: null }) },
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        getUser: async () => ({ data: { user: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
    },
  };
});
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast, dismiss() {}, toasts: [] }), toast }));
const parseSpreadsheet = vi.hoisted(() => vi.fn());
const parsePdf = vi.hoisted(() => vi.fn());
vi.mock("@/lib/resilient-edge-function", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/resilient-edge-function")>();
  return { ...actual, resilientCallers: { ...actual.resilientCallers, parseSpreadsheet, parsePdf } };
});
Element.prototype.scrollIntoView = vi.fn();
if (!(globalThis as { IntersectionObserver?: unknown }).IntersectionObserver) {
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
    observe() {} unobserve() {} disconnect() {} takeRecords() { return []; }
  };
}

import i18n from "@/i18n";
import { ResumeUploader } from "@/components/ResumeUploader";
import { SCAN_MIN_CHARS } from "@/lib/scan-refusal";

beforeEach(() => { toast.mockReset(); parseSpreadsheet.mockReset(); parsePdf.mockReset(); });
afterEach(() => cleanup());

function mount(extra: Record<string, unknown> = {}) {
  const onFileSelect = vi.fn();
  render(<MemoryRouter><ResumeUploader onFileSelect={onFileSelect} onTextSubmit={vi.fn()} onCheckout={vi.fn()} onFreeScan={vi.fn()} {...extra} /></MemoryRouter>);
  return { onFileSelect };
}
const titles = () => toast.mock.calls.map(([a]) => (a as { title?: string }).title);

describe("a résumé file is read by its name, any case (L18, L19)", () => {
  it("a dropped CV.DOCX with no MIME type is taken", () => {
    const { onFileSelect } = mount();
    const file = new File(["x"], "CV.DOCX", { type: "" });
    fireEvent.drop(document.getElementById("resume-upload-panel")!, { dataTransfer: { files: [file] } });
    expect(onFileSelect).toHaveBeenCalledWith(file);
    expect(toast).not.toHaveBeenCalled();
  });

  it("a .doc chosen in the picker is refused there and never handed to the page", () => {
    const { onFileSelect } = mount();
    const input = document.querySelector('#resume-upload-panel input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "old.doc", { type: "application/msword" })] } });
    expect(onFileSelect).not.toHaveBeenCalled();
    expect(titles()).toContain(i18n.t("homepage.toast.unsupportedFileType"));
  });
});

describe("a pasted résumé under the scanners' floor (M23)", () => {
  it("is not called ready, and says how far off it is", () => {
    mount();
    fireEvent.click(document.getElementById("resume-paste-tab")!);
    const box = screen.getByLabelText(i18n.t("freeScanPage.a11y.resumeText"));
    const short = "x".repeat(110);
    fireEvent.change(box, { target: { value: short } });
    expect(screen.getByText(i18n.t("freeScanPage.refusal.pasteShort", { min: SCAN_MIN_CHARS, count: 110 }))).toBeTruthy();
    expect(screen.queryByText(i18n.t("uploader.readyVerifyBelow"))).toBeNull();
    expect(box.getAttribute("aria-describedby")).toBe("resume-paste-too-short");
    fireEvent.change(box, { target: { value: "x".repeat(SCAN_MIN_CHARS) } });
    expect(document.querySelector("[data-paste-too-short]")).toBeNull();
    expect(screen.getByText(i18n.t("uploader.readyVerifyBelow"))).toBeTruthy();
  });
});

async function openSpreadsheetTab() {
  const jdBox = screen.getByLabelText(i18n.t("uploader.jobDescription.title"), { selector: "textarea" }) as HTMLTextAreaElement;
  fireEvent.change(jdBox, { target: { value: "My own posting text" } });
  fireEvent.click(screen.getByRole("tab", { name: i18n.t("uploader.modeTabs.excelCsv") }));
  return screen.getByLabelText(i18n.t("uploader.uploadSpreadsheet")) as HTMLInputElement;
}
async function jdText() {
  fireEvent.click(screen.getByRole("tab", { name: i18n.t("uploader.modeTabs.pasteText") }));
  return (screen.getByLabelText(i18n.t("uploader.jobDescription.title"), { selector: "textarea" }) as HTMLTextAreaElement).value;
}

describe("a spreadsheet import that fails writes nothing into the posting box (M16)", () => {
  it("an answer with an error is a toast; the box keeps what the person wrote", async () => {
    parseSpreadsheet.mockResolvedValue({ data: { success: false, error: "No description column", suggestion: "Add one" }, error: null, attempts: 1, totalDuration: 1 });
    mount();
    const input = await openSpreadsheetTab();
    await act(async () => { fireEvent.change(input, { target: { files: [new File(["a,b"], "jobs.csv", { type: "text/csv" })] } }); });
    await waitFor(() => expect(titles()).toContain(i18n.t("freeScanPage.upload.sheetFailedTitle")), SLOW);
    const text = await jdText();
    expect(text).toBe("My own posting text");
    expect(text).not.toContain("Error:");
  });

  it("the importer's hourly limit is said as a limit, never as busy or a résumé upload (review M1)", async () => {
    parseSpreadsheet.mockResolvedValue({ data: null, error: { title: "Too many requests", description: "x", errorCode: "RATE_LIMIT", isRetryable: true }, httpStatus: 429, errorBody: { code: "rate_limited_function" }, attempts: 1, totalDuration: 1 });
    mount();
    const input = await openSpreadsheetTab();
    await act(async () => { fireEvent.change(input, { target: { files: [new File(["a,b"], "jobs.csv", { type: "text/csv" })] } }); });
    await waitFor(() => expect(titles()).toContain(i18n.t("freeScanPage.upload.sheetLimitTitle")), SLOW);
    expect(JSON.stringify(toast.mock.calls)).not.toContain(i18n.t("freeScanPage.upload.busyTitle"));
    expect(await jdText()).toBe("My own posting text");
  });

  it("an answer with no jobs says so", async () => {
    parseSpreadsheet.mockResolvedValue({ data: { success: true, jobs: [] }, error: null, attempts: 1, totalDuration: 1 });
    mount();
    const input = await openSpreadsheetTab();
    await act(async () => { fireEvent.change(input, { target: { files: [new File(["a,b"], "jobs.xlsx", { type: "" })] } }); });
    await waitFor(() => expect(titles()).toContain(i18n.t("freeScanPage.upload.sheetNoJobsTitle")), SLOW);
  });

  it("a file that is not a spreadsheet is refused out loud", async () => {
    mount();
    const input = await openSpreadsheetTab();
    await act(async () => { fireEvent.change(input, { target: { files: [new File(["x"], "jobs.pdf", { type: "application/pdf" })] } }); });
    expect(titles()).toContain(i18n.t("freeScanPage.upload.sheetWrongTypeTitle"));
    expect(parseSpreadsheet).not.toHaveBeenCalled();
  });
});
