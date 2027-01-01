/**
 * THE FREE SCAN SAYS WHAT STOPPED IT (accounts round 5, the "free-scan 429"
 * and the scan's failure states).
 *
 * A busy model answered the scan with a 429 "Service busy" and no code, so the
 * page titled it "Too many requests" like a reached limit; the daily limit was
 * the server's English sentence and named nothing that stays free; a timeout,
 * a dropped connection and a server error were English or generic. A file the
 * page could not read cleared the résumé it held, and a ".DOCX" with no MIME
 * type was refused.
 *
 * Held here, for both scanners' answers: each failure is sorted into one kind
 * and said in the reader's language; busy is "try again in a minute" with a
 * Try again button, never the hourly-upload sentence; the daily limit names
 * its reset and what stays free, and offers a free account only to a visitor
 * who is signed out (an account scans 15 a day, not 7); the résumé stays on
 * the page through every failure, a scan's and an upload's.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { MOUNT_TEST_BUDGET, SLOW } from "./helpers/mount-budget";
import { scanRefusalCopy, scanRefusalKind, uploadFailureCopy, SCAN_MIN_CHARS } from "@/lib/scan-refusal";
import { resumeFileKind } from "@/lib/upload-file-kind";
import { FREE_SCANS_PER_DAY, SIGNED_IN_SCANS_PER_DAY } from "@/config/scan-allowance";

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
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ session: null, user: null, loading: false }),
  safeNextPath: (s: string) => s,
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast, dismiss() {}, toasts: [] }), toast }));

const freeScan = vi.hoisted(() => vi.fn());
const parsePdf = vi.hoisted(() => vi.fn());
vi.mock("@/lib/resilient-edge-function", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/resilient-edge-function")>();
  return { ...actual, resilientCallers: { ...actual.resilientCallers, freeKeywordScan: freeScan, parsePdf } };
});
const fork = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-streaming-scan", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useStreamingScan: () => ({ isStreaming: false, progress: null, startStreamingScan: fork, cancelScan: () => {} }),
}));
vi.mock("@/components/RateLimitUpsell", () => ({ RateLimitUpsell: () => <div data-testid="upsell" /> }));
vi.mock("@/components/FreeKeywordResults", () => ({ FreeKeywordResults: () => <div data-testid="report" /> }));

const RESUME = "Jane Doe\nData Engineer, Acme Corp, Jan 2020 - Present\n- Built pipelines that moved two billion rows a day\n- Led a team of five engineers across three regions";
const picked = vi.hoisted(() => ({ file: null as File | null }));
vi.mock("@/components/ResumeUploader", () => ({
  ResumeUploader: (p: { resumeText?: string; onResumeDraftChange?: (t: string) => void; onFreeScan?: (t?: string) => void; onFileSelect?: (f: File) => void }) => (
    <div>
      <pre data-testid="page-resume">{p.resumeText}</pre>
      <button type="button" onClick={() => p.onResumeDraftChange?.(RESUME)}>draft</button>
      <button type="button" onClick={() => p.onFreeScan?.()}>scan</button>
      <button type="button" onClick={() => picked.file && p.onFileSelect?.(picked.file)}>pick</button>
    </div>
  ),
}));

Element.prototype.scrollIntoView = vi.fn();
if (!(globalThis as { IntersectionObserver?: unknown }).IntersectionObserver) {
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
    observe() {} unobserve() {} disconnect() {} takeRecords() { return []; }
  };
}

import Index from "@/pages/Index";
import i18n from "@/i18n";
import { readLocale } from "./helpers/locale-strings";

const en = (k: string, o?: Record<string, unknown>) => i18n.t(k, { lng: "en", ...o });

beforeEach(() => {
  freeScan.mockReset(); fork.mockReset(); toast.mockReset(); parsePdf.mockReset();
  fork.mockResolvedValue(null);
  picked.file = null;
  try { sessionStorage.clear(); localStorage.clear(); } catch { /* blocked */ }
});
afterEach(() => { cleanup(); });

// ── The kinds, read from both scanners' answers ─────────────────────────────
describe("every refusal is sorted into one kind", () => {
  const CASES: Array<[string, Parameters<typeof scanRefusalKind>[0], string]> = [
    ["primary: the model gateway's 429, no code", { httpStatus: 429, body: { error: "Service busy. Please try again in a moment." }, errorCode: "AI_BUSY" }, "busy"],
    ["primary: model_busy", { httpStatus: 429, body: { code: "model_busy" } }, "busy"],
    ["primary: a limiter that could not be read", { httpStatus: 503, body: { error: "Service temporarily unavailable. Please try again shortly." }, errorCode: "SERVICE_UNAVAILABLE" }, "busy"],
    ["primary: the network's hourly budget", { httpStatus: 429, body: { rateLimited: true, code: "rate_limited_budget" } }, "budget"],
    ["primary: the daily limit", { httpStatus: 429, body: { rateLimited: true, scansLimit: 7, hoursUntilReset: 5 } }, "daily_limit"],
    ["primary: a too-short résumé", { httpStatus: 400, body: { error: "That doesn't look like a complete resume. Please paste the full text (or upload the file) so there's enough to measure." } }, "too_short"],
    ["primary: too long", { httpStatus: 400, body: { error: "Resume text is too long. Please limit to 50,000 characters." } }, "too_long"],
    ["primary: region", { httpStatus: 403, body: { error: "Service not available in your region." } }, "region"],
    ["primary: the page's own timeout", { errorCode: "CLIENT_TIMEOUT" }, "timeout"],
    ["primary: a 504", { httpStatus: 504, errorCode: "GATEWAY_TIMEOUT" }, "timeout"],
    ["primary: no connection", { errorCode: "NETWORK_ERROR" }, "network"],
    ["primary: an open circuit", { errorCode: "CIRCUIT_OPEN" }, "busy"],
    ["primary: a 500", { httpStatus: 500, errorCode: "SERVER_ERROR" }, "outage"],
    ["fork: the daily limit", { body: { rateLimited: true, code: "daily_scan_limit", scansLimit: 7 } }, "daily_limit"],
    ["fork: an older fork's daily limit (no code)", { body: { rateLimited: true, error: "You've used all 7" } }, "daily_limit"],
    ["fork: the hourly budget", { body: { rateLimited: true, code: "rate_limited_budget", retryAfterSeconds: 1800 } }, "budget"],
    ["fork: busy", { body: { code: "busy", retryable: true } }, "busy"],
    ["fork: too short", { body: { code: "too_short" } }, "too_short"],
    ["fork: the window closed", { body: { code: "deadline_passed" } }, "busy"],
    ["fork: region", { body: { code: "geo_blocked" } }, "region"],
  ];
  it.each(CASES)("%s", (_name, input, kind) => {
    expect(scanRefusalKind(input)).toBe(kind);
  });
});

describe("what each kind says", () => {
  beforeAll(() => {
    i18n.addResourceBundle("de", "translation", readLocale("de.json"), true, true);
  });
  afterAll(async () => { await i18n.changeLanguage("en"); });
  const tEn = (k: string, o?: Record<string, unknown>) => en(k, o);
  const tDe = (k: string, o?: Record<string, unknown>) => i18n.t(k, { lng: "de", ...o });

  it("busy is 'try again in a minute', offers a retry, and never the hourly-upload sentence", () => {
    for (const t of [tEn, tDe]) {
      const c = scanRefusalCopy(t, { httpStatus: 429, body: { error: "Service busy. Please try again in a moment." } }, { signedIn: false });
      expect(c.kind).toBe("busy");
      expect(c.retry).toBe(true);
      expect(c.upsell).toBe(false);
      expect(c.title).toBe(t("freeScanPage.toast.busyTitle"));
      expect(c.description).toContain(t("freeScanPage.toast.busyBody"));
      expect(c.description).toContain(t("freeScanPage.refusal.kept"));
      expect(c.description).not.toBe(t("edgeErrors.status429.description"));
      expect(c.description).not.toMatch(/hourly limit|paste your/i);
      expect(c.title).not.toBe(t("edgeErrors.status429.title"));
    }
  });

  it("the daily limit, signed out: its reset, a free account's real allowance, what stays free; the dialog opens", () => {
    expect(SIGNED_IN_SCANS_PER_DAY).toBeGreaterThan(FREE_SCANS_PER_DAY);
    const c = scanRefusalCopy(tEn, { httpStatus: 429, body: { rateLimited: true, scansLimit: 7, hoursUntilReset: 4.2 } }, { signedIn: false });
    expect(c).toMatchObject({ kind: "daily_limit", upsell: true, resetHours: 5, retry: false });
    expect(c.title).toBe(en("homepage.toast.dailyScanLimitReached"));
    expect(c.description).toContain(en("freeScanPage.refusal.dailyUsed", { limit: 7 }));
    expect(c.description).toContain(en("freeScanPage.refusal.dailyReset", { hours: 5 }));
    expect(c.description).toContain(en("freeScanPage.refusal.dailySignIn", { limit: SIGNED_IN_SCANS_PER_DAY }));
    expect(c.description).toContain(en("freeScanPage.refusal.stillFree"));
    expect(c.description).toMatch(/job board/i);
  });

  it("the daily limit, signed in: no sign-in offer, and a reset it does not know is said as within 24 hours", () => {
    const c = scanRefusalCopy(tDe, { body: { rateLimited: true, code: "daily_scan_limit", scansLimit: 15 } }, { signedIn: true });
    expect(c.kind).toBe("daily_limit");
    expect(c.resetHours).toBeNull();
    expect(c.description).toContain(tDe("freeScanPage.refusal.dailyUsed", { limit: 15 }));
    expect(c.description).toContain(tDe("freeScanPage.refusal.dailyResetUnknown"));
    expect(c.description).not.toContain(tDe("freeScanPage.refusal.dailySignIn", { limit: SIGNED_IN_SCANS_PER_DAY }));
    expect(c.description).not.toMatch(/You've used/);
  });

  it("the hourly budget names its minutes and what stays free, and opens no dialog", () => {
    const c = scanRefusalCopy(tEn, { body: { rateLimited: true, code: "rate_limited_budget", retryAfterSeconds: 1800 } }, { signedIn: false });
    expect(c).toMatchObject({ kind: "budget", upsell: false });
    expect(c.description).toContain(en("freeScanPage.toast.budgetBody", { minutes: 30 }));
    expect(c.description).toContain(en("freeScanPage.refusal.stillFree"));
    // The primary sends no seconds: the hour it counts.
    expect(scanRefusalCopy(tEn, { httpStatus: 429, body: { rateLimited: true, code: "rate_limited_budget" } }, { signedIn: false }).description).toContain("60");
  });

  it("a too-short résumé says the floor and its length; a timeout, a dropped line and an outage offer a retry and keep the résumé", () => {
    const short = scanRefusalCopy(tEn, { body: { code: "too_short" } }, { signedIn: false, resumeLength: 90 });
    expect(short.description).toBe(en("freeScanPage.refusal.tooShortBody", { min: SCAN_MIN_CHARS, count: 90 }));
    for (const [input, kind] of [[{ errorCode: "CLIENT_TIMEOUT" }, "timeout"], [{ errorCode: "NETWORK_ERROR" }, "network"], [{ httpStatus: 500 }, "outage"]] as const) {
      const c = scanRefusalCopy(tDe, input, { signedIn: false });
      expect(c.kind).toBe(kind);
      expect(c.retry).toBe(true);
      expect(c.description).toContain(tDe("freeScanPage.refusal.kept"));
      expect(c.title).not.toMatch(/Taking too long|Connection error|Server error/);
    }
  });

  it("an answer the module does not know never shows the parser's English (review L1)", () => {
    const c = scanRefusalCopy(tEn, { httpStatus: 400, body: { error: "Resume text is required" }, title: "Invalid request", description: "Resume text is required" }, { signedIn: false });
    expect(c.kind).toBe("other");
    expect(c.retry).toBe(false);
    expect(c.title).toBe(en("freeScanPage.refusal.outageTitle"));
    expect(c.description).not.toContain("Resume text is required");
  });

    it("an upload that timed out, dropped, met a busy reader or found no text says what to try, and offers pasting", () => {
    expect(uploadFailureCopy(tEn, { errorCode: "CLIENT_TIMEOUT" })?.title).toBe(en("freeScanPage.upload.timeoutTitle"));
    expect(uploadFailureCopy(tEn, { errorCode: "NETWORK_ERROR" })?.title).toBe(en("freeScanPage.upload.networkTitle"));
    expect(uploadFailureCopy(tEn, { httpStatus: 503 })?.title).toBe(en("freeScanPage.upload.busyTitle"));
    expect(uploadFailureCopy(tEn, { httpStatus: 413 })?.title).toBe(en("homepage.toast.fileTooLarge"));
    expect(uploadFailureCopy(tEn, { httpStatus: 500 })?.title).toBe(en("freeScanPage.upload.failedTitle"));
    expect(uploadFailureCopy(tEn, { noText: true })?.description).toMatch(/paste/i);
    expect(uploadFailureCopy(tEn, { httpStatus: 422 }), "a coded refusal keeps the parser's copy").toBeNull();
  });
});

describe("a résumé file is read by its name, any case", () => {
  it.each([
    [{ name: "CV.DOCX", type: "" }, "docx"],
    [{ name: "cv.Pdf", type: "" }, "pdf"],
    [{ name: "notes.TXT", type: "" }, "txt"],
    [{ name: "resume", type: "application/pdf" }, "pdf"],
    [{ name: "resume.doc", type: "application/msword" }, null],
    [{ name: "resume.pages", type: "" }, null],
    [{ name: "resume.rtf", type: "text/plain" }, null],
    [{ name: "Jane.Doe", type: "application/pdf" }, "pdf"],
    [{ name: "CV.v2", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }, "docx"],
    [{ name: "cv.xlsx", type: "" }, null],
  ])("%j is %s", (file, kind) => {
    expect(resumeFileKind(file)).toBe(kind);
  });
});

// ── The page ────────────────────────────────────────────────────────────────
async function mountWithDraft() {
  render(<HelmetProvider><MemoryRouter><Index /></MemoryRouter></HelmetProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "draft" }, SLOW));
  await waitFor(() => expect(screen.getByTestId("page-resume").textContent).toBe(RESUME), SLOW);
}
const lastToast = () => toast.mock.calls.at(-1)?.[0] as { title?: string; description?: string; action?: { props: { onClick: () => void } } } | undefined;
const answered = (httpStatus: number | undefined, errorBody: Record<string, unknown> | null, error: Record<string, unknown>) =>
  ({ data: null, error: { isRetryable: true, ...error }, httpStatus, errorBody, attempts: 1, totalDuration: 1 });

describe("the homepage scan", () => {
  it("a busy model's 429 is 'busy, try again in a minute' with a retry that scans the same résumé; no dialog", async () => {
    freeScan.mockResolvedValue(answered(429, { error: "Service busy. Please try again in a moment." }, { title: "Too many requests", description: "Service busy. Please try again in a moment.", errorCode: "AI_BUSY" }));
    await mountWithDraft();
    fireEvent.click(screen.getByRole("button", { name: "scan" }));
    await waitFor(() => expect(toast).toHaveBeenCalled(), SLOW);
    const said = lastToast()!;
    expect(said.title).toBe(en("freeScanPage.toast.busyTitle"));
    expect(said.description).not.toMatch(/hourly limit|paste your/i);
    expect(fork, "a refusal is never sent to the backup scanner").not.toHaveBeenCalled();
    expect(screen.queryByTestId("upsell")).toBeNull();
    expect(screen.getByTestId("page-resume").textContent, "the résumé stays").toBe(RESUME);
    expect(said.action, "no Try again").toBeTruthy();
    await act(async () => { said.action!.props.onClick(); });
    await waitFor(() => expect(freeScan).toHaveBeenCalledTimes(2), SLOW);
    expect((freeScan.mock.calls[1][0] as { resumeText: string }).resumeText).toBe(RESUME);
  });

  it("the daily limit is said in the reader's words with its reset, and the dialog opens", async () => {
    freeScan.mockResolvedValue(answered(429, { rateLimited: true, scansUsed: 7, scansLimit: 7, hoursUntilReset: 3, error: "You've used all 7 free scans for today." }, { title: "Too many requests", description: "You've used all 7 free scans for today.", errorCode: "RATE_LIMIT" }));
    await mountWithDraft();
    fireEvent.click(screen.getByRole("button", { name: "scan" }));
    expect(await screen.findByTestId("upsell", {}, SLOW)).toBeTruthy();
    const said = lastToast()!;
    expect(said.title).toBe(en("homepage.toast.dailyScanLimitReached"));
    expect(said.description).toContain(en("freeScanPage.refusal.dailyReset", { hours: 3 }));
    expect(said.description).toContain(en("freeScanPage.refusal.stillFree"));
    expect(said.action).toBeUndefined();
  });

  it("an outage the backup could not cover says so with a retry, never the scanner's English", async () => {
    freeScan.mockResolvedValue(answered(undefined, null, { title: "Taking too long", description: "The request took too long to answer. Please try again.", errorCode: "CLIENT_TIMEOUT" }));
    await mountWithDraft();
    fireEvent.click(screen.getByRole("button", { name: "scan" }));
    await waitFor(() => expect(toast).toHaveBeenCalled(), SLOW);
    const said = lastToast()!;
    expect(said.title).toBe(en("freeScanPage.refusal.timeoutTitle"));
    expect(said.description).toContain(en("freeScanPage.refusal.kept"));
    expect(screen.getByTestId("page-resume").textContent).toBe(RESUME);
  });
});

describe("the backup scanner's refusals reach the page (review M3)", () => {
  const DOWN = answered(503, null, { title: "Service busy", description: "x", errorCode: "SERVICE_UNAVAILABLE" });
  it.each([
    [{ success: false, code: "busy", retryable: true, error: "Our analysers are busy" }, "freeScanPage.toast.busyTitle"],
    [{ success: false, code: "deadline_passed", retryable: true, error: "late" }, "freeScanPage.toast.busyTitle"],
    [{ success: false, code: "too_short", error: "short" }, "freeScanPage.refusal.tooShortTitle"],
    [{ success: false, code: "geo_blocked", error: "region" }, "freeScanPage.refusal.regionTitle"],
  ])("fork %j is said for what it is, not as the primary's outage", async (forkAnswer, titleKey) => {
    freeScan.mockResolvedValue(DOWN);
    fork.mockResolvedValue(forkAnswer);
    await mountWithDraft();
    fireEvent.click(screen.getByRole("button", { name: "scan" }));
    await waitFor(() => expect(fork).toHaveBeenCalledTimes(1), SLOW);
    await waitFor(() => expect(toast).toHaveBeenCalled(), SLOW);
    expect(lastToast()!.title).toBe(en(titleKey));
    expect(screen.queryByTestId("report")).toBeNull();
    expect(screen.queryByTestId("upsell")).toBeNull();
  });
});

describe("a file the page cannot read keeps the résumé it held", () => {
  it("a .doc is refused before anything is cleared", async () => {
    await mountWithDraft();
    picked.file = new File(["x"], "old-cv.doc", { type: "application/msword" });
    fireEvent.click(screen.getByRole("button", { name: "pick" }));
    await waitFor(() => expect(toast).toHaveBeenCalled(), SLOW);
    expect(lastToast()!.title).toBe(en("homepage.toast.unsupportedFileType"));
    expect(screen.getByTestId("page-resume").textContent).toBe(RESUME);
    expect(parsePdf).not.toHaveBeenCalled();
  });

  it("a PDF whose read timed out puts the previous résumé back and says so", async () => {
    parsePdf.mockResolvedValue(answered(undefined, null, { title: "Taking too long", description: "The request took too long to answer. Please try again.", errorCode: "CLIENT_TIMEOUT" }));
    await mountWithDraft();
    picked.file = new File(["%PDF-1.4"], "CV.PDF", { type: "" });
    fireEvent.click(screen.getByRole("button", { name: "pick" }));
    await waitFor(() => expect(parsePdf).toHaveBeenCalledTimes(1), SLOW);
    await waitFor(() => expect(toast).toHaveBeenCalled(), SLOW);
    const said = lastToast()!;
    expect(said.title).toBe(en("freeScanPage.upload.timeoutTitle"));
    expect(said.description).toContain(en("freeScanPage.upload.keptPrevious"));
    await waitFor(() => expect(screen.getByTestId("page-resume").textContent).toBe(RESUME), SLOW);
  });

  it("a read that fails after the person pasted other text never puts the older résumé back (review M2)", async () => {
    let answer: (v: unknown) => void = () => {};
    parsePdf.mockReturnValue(new Promise((r) => { answer = r; }));
    await mountWithDraft();
    picked.file = new File(["%PDF-1.4"], "new.pdf", { type: "application/pdf" });
    fireEvent.click(screen.getByRole("button", { name: "pick" }));
    await waitFor(() => expect(parsePdf).toHaveBeenCalledTimes(1), SLOW);
    // The person edits the draft meanwhile (the draft handler moves the résumé on).
    fireEvent.click(screen.getByRole("button", { name: "draft" }));
    await act(async () => { answer(answered(undefined, null, { title: "x", description: "x", errorCode: "CLIENT_TIMEOUT" })); });
    await waitFor(() => expect(toast).toHaveBeenCalled(), SLOW);
    expect(lastToast()!.description).not.toContain(en("freeScanPage.upload.keptPrevious"));
  });

    it("a PDF answered with no text is said in the reader's words, not 'Failed to parse PDF'", async () => {
    parsePdf.mockResolvedValue({ data: { success: false }, error: null, attempts: 1, totalDuration: 1 });
    await mountWithDraft();
    picked.file = new File(["%PDF-1.4"], "scan.pdf", { type: "application/pdf" });
    fireEvent.click(screen.getByRole("button", { name: "pick" }));
    await waitFor(() => expect(toast).toHaveBeenCalled(), SLOW);
    const said = lastToast()!;
    expect(said.title).toBe(en("freeScanPage.upload.noTextTitle"));
    expect(JSON.stringify(toast.mock.calls)).not.toContain("Failed to parse");
  });
});
