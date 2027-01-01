// THE BOARD SAYS WHY A RÉSUMÉ FILE WAS REFUSED (2026-12-20). parse-pdf and
// parse-docx answer 422 with a code (locked PDF, old .doc, damaged file). The
// board read the status alone and said "We couldn't read enough text from that
// file — try the full scanner instead", which refuses the same file.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET, SLOW } from "./helpers/mount-budget";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";

const invoke = vi.fn();
const toasts: Array<{ title?: unknown }> = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: () => stubTable(),
    rpc: async () => ({ data: [], error: null }),
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
vi.mock("@/hooks/use-toast", () => ({
  toast: (t: { title?: unknown }) => { toasts.push(t); return { id: "1", dismiss() {}, update() {} }; },
  useToast: () => ({ toast: () => ({}), dismiss() {}, toasts: [] }),
}));
function stubTable() {
  const th: Record<string, unknown> = {};
  const self = () => th;
  for (const k of ["select", "order", "eq", "not", "update", "insert", "in", "gte", "lte", "is"]) th[k] = self;
  th.limit = async () => ({ data: [] });
  th.maybeSingle = async () => ({ data: null });
  th.single = async () => ({ data: null });
  th.then = (ok: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(ok);
  return th;
}

import Jobs from "@/pages/Jobs";

vi.setConfig(MOUNT_TEST_BUDGET);

type Body = Record<string, unknown>;

let refusal: Record<string, unknown> = {};
let status = 422;
beforeEach(() => {
  try { sessionStorage.clear(); localStorage.clear(); } catch { /* blocked */ }
  toasts.length = 0;
  status = 422;
  invoke.mockReset();
  clearBoardBudgetRefusal();
  invoke.mockImplementation(async (fn: string, o: { body?: Body } | undefined) => {
    if (fn === "parse-pdf" || fn === "parse-docx") {
      return { data: null, error: Object.assign(new Error("Edge Function returned a non-2xx status code"), { context: new Response(JSON.stringify(refusal), { status }) }) };
    }
    if (fn === "job-board" && o?.body?.action === "list") return { data: { jobs: [], total: 0, companies: [], categories: {}, failedSources: [], hasMore: false }, error: null };
    return { data: null, error: null };
  });
});
const drop = async (name: string, type: string) => {
  window.history.replaceState({}, "", "/jobs");
  render(<MemoryRouter><Jobs /></MemoryRouter>);
  await waitFor(() => expect(document.querySelector('input[type="file"]')).not.toBeNull(), SLOW);
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["x".repeat(500)], name, { type })] } });
  await waitFor(() => expect(toasts.length).toBeGreaterThan(0), SLOW);
  return String(toasts.at(-1)?.title ?? "");
};

describe("a refused résumé file on /jobs", () => {
  it("a locked PDF is said to be locked", async () => {
    refusal = { success: false, code: "password_protected" };
    expect(await drop("cv.pdf", "application/pdf")).toBe("This PDF is password-protected");
  });
  it("an old .doc is said to be one we cannot open", async () => {
    refusal = { success: false, code: "legacy_doc_or_encrypted" };
    expect(await drop("cv.doc", "application/msword")).toBe("We can't open this Word file");
  });
  it("a refusal with no code keeps the old words, and so does the rate limit", async () => {
    refusal = {};
    expect(await drop("cv.pdf", "application/pdf")).toContain("couldn't read enough text");
  });
  it("the rate limit is still the rate limit", async () => {
    status = 429; refusal = { code: "rate_limited_function" };
    expect(await drop("cv.pdf", "application/pdf")).toContain("Too many scans from this network");
  });
});
