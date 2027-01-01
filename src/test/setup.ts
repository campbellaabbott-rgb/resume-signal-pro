import "@testing-library/jest-dom/vitest";
import { afterAll, afterEach, vi } from "vitest";

// JOB MARKUP IS ON IN TESTS UNLESS A TEST SAYS OTHERWISE (2026-11-29). The
// owner's STOP rule fired and src/config/seo-switches.ts ships
// JOB_POSTING_MARKUP = false, so production writes no JobPosting until the
// owner turns it back on. The markup tests still check what the markup says
// when it is on (that path comes back on re-enable), so every test sees it on.
// The switch as shipped is judged elsewhere: the-job-markup-switch test mocks
// it off and checks every writer goes quiet; the closure check, verify 98-r2
// G1/G2 and 5v read the file itself; and the live ledger says markupWithheld
// "switch" on every page once it is published.
vi.mock("@/config/seo-switches", () => ({ JOB_POSTING_MARKUP: true }));

// The Claude Code harness passes --localstorage-file without a valid path,
// which causes jsdom to replace window.localStorage with a broken stub that
// lacks standard methods (clear, key, length). Install a working in-memory
// implementation unconditionally so all tests get a reliable localStorage.
if (typeof window !== "undefined") {
  const store: Record<string, string> = {};
  const localStorageMock: Storage = {
    getItem: (k) => store[k] ?? null,
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
    clear: () => { Object.keys(store).forEach((k) => delete store[k]); },
    get length() { return Object.keys(store).length; },
    key: (i) => Object.keys(store)[i] ?? null,
  };
  Object.defineProperty(window, "localStorage", { value: localStorageMock, writable: true });
}
import { strayPdfSweeper } from "./helpers/stray-test-pdfs";
import { forgetSessionCurves } from "@/lib/board-curve-memo";

// Initialize i18n with the bundled English resources so components using
// useTranslation() render real English text in tests instead of raw keys.
// Placed after the localStorage mock above — the language detector reads it.
import "@/i18n";

// jsdom doesn't implement window.matchMedia at all — any component using the
// standard useIsMobile()-style hook (matchMedia-based responsive detection)
// throws without this shim. Always reports "not mobile" by default.
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }) as unknown as MediaQueryList;
}

// jsPDF's .save() apparently has a Node-specific file-write fallback that
// writes a real PDF to the working directory when it doesn't detect a true
// browser — confirmed by these files actually appearing after a test run,
// even with HTMLAnchorElement.click() and URL.createObjectURL mocked in the
// individual export test files. They got committed once before this was
// caught (see git history). Belt-and-suspenders cleanup here, independent of
// whatever the exact mechanism turns out to be, plus a /*.pdf .gitignore
// entry as a second safety net if cleanup itself ever fails. It deletes only
// PDFs that appeared after this file loaded: a PDF someone keeps in the
// project root is theirs (helpers/stray-test-pdfs.ts).
const cleanupStrayTestPdfs = strayPdfSweeper(".");

afterEach(cleanupStrayTestPdfs);
// The board's hiring-badge memo is the tab's (src/lib/board-curve-memo.ts):
// each test starts with none, as a fresh tab does.
afterEach(forgetSessionCurves);
afterAll(cleanupStrayTestPdfs);

// A Radix focus scope dispatches its unmount event from a setTimeout(0). After
// a file's last test, testing-library's cleanup unmounts the dialog and the file
// can end, and jsdom close, before that timer runs: on a loaded machine it then
// fires on a closed window and Vitest fails the run on an uncaught "parameter 1
// is not of type 'Event'" with every test green (pre-push 2026-11-15). One
// macrotask after the last cleanup lets it run while the window is open. Under
// fake timers that tick would never come, and neither would Radix's.
afterAll(() => (vi.isFakeTimers() ? undefined : new Promise<void>((resolve) => setTimeout(resolve, 0))));

// ---------------------------------------------------------------------------
// Keep marketing components off the network.
//
// AtsCoverage sits on the front page and asks the database one question on
// mount: is the apply worker live? Any suite that renders Index therefore fired
// a real RPC, and the answer arrived — or didn't — at an unpredictable moment
// relative to the assertions. Adding that component turned a green suite into
// one that failed a different test on each run.
//
// Intercepted here rather than branched around in the component. Production
// code that checks `is this a test` drifts from production behaviour, and the
// thing worth testing is what real users get.
//
// Deliberately narrow: only this one endpoint, and only to answer "offline",
// which is the component's safe default and what a fresh environment sees
// anyway. Every other request still hits whatever the suite has arranged.
// ---------------------------------------------------------------------------
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url && url.includes("/rest/v1/rpc/agent_sender_public_status")) {
    return Promise.resolve(new Response("false", {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
  }
  // A crash a test renders on purpose is written to the error log
  // (src/lib/client-crash-report.ts, NB-42), and the checked-in .env names
  // production: answered here, so no run writes a row to the owner's /errors.
  if (url && url.includes("/rest/v1/rpc/log_error_telemetry")) {
    return Promise.resolve(new Response("true", {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
  }
  // Every Terms line asks create-checkout once whether the EU/UK switch is on
  // (S11-142). The same narrow rule: answered "off", the switch's default.
  if (url && url.includes("/functions/v1/create-checkout") && (init?.method ?? "GET").toUpperCase() === "GET") {
    return Promise.resolve(new Response(JSON.stringify({ euUkSales: false, withdrawalDays: 14, waiverVersion: "2026-10-09" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
  }
  return realFetch(input as RequestInfo, init);
}) as typeof globalThis.fetch;
