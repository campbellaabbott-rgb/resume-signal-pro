/**
 * A PAID UPLOAD THAT IS REFUSED IS TOLD WHY (2026-12-20). Someone who had just
 * paid and picked a locked PDF read "Edge Function returned a non-2xx status
 * code"; the paid scan's own upload box and Freelance Boost's gave no reason.
 * The parser names the problem in the answer's body, and each box now says it.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET, SLOW } from "./helpers/mount-budget";
import i18n from "@/i18n";

const h = vi.hoisted(() => ({ invoke: vi.fn(), toast: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => h.invoke(...a) },
    rpc: async () => ({ data: null, error: null }),
    auth: { getSession: async () => ({ data: { session: null }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));
vi.mock("@/hooks/use-toast", () => ({ toast: h.toast, useToast: () => ({ toast: h.toast, toasts: [] }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
vi.mock("@/hooks/useAgentSender", () => ({ useAgentSender: () => ({ online: false }) }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/LiveMatches", () => ({ LiveMatches: () => null }));
vi.mock("@/components/seo/SEO", () => ({ SEO: () => null }));

import ProductSuccess from "../pages/ProductSuccess";
import FreelanceBoost from "../pages/FreelanceBoost";
import { ResumeRecovery } from "@/components/ResumeRecovery";
vi.setConfig(MOUNT_TEST_BUDGET);

const refused = (code: string) => ({ data: null, error: { message: "Edge Function returned a non-2xx status code", context: new Response(JSON.stringify({ code }), { status: 422 }) } });
const lockedPdf = () => new File(["%PDF"], "resume.pdf", { type: "application/pdf" });
const said = () => h.toast.mock.calls.map((c) => c[0] as { title: string; description: string });
let code = "password_protected";

beforeEach(() => {
  code = "password_protected";
  sessionStorage.clear(); localStorage.clear();
  h.toast.mockReset(); h.invoke.mockReset();
  h.invoke.mockImplementation(async (fn: string) => {
    if (fn === "parse-pdf" || fn === "parse-docx") return refused(code);
    if (fn === "verify-product-purchase") return { data: { success: true, verified: true, productType: "cover_letter" }, error: null };
    return { data: {}, error: null };
  });
});
afterEach(() => cleanup());

const locked = () => ({ title: i18n.t("ingestParsers.refusal.passwordProtected"), description: i18n.t("ingestParsers.refusal.passwordProtectedDescription") });

it("the page a buyer lands on", async () => {
  const { container } = render(<MemoryRouter initialEntries={["/product-success?session_id=cs_live_refusedfile001&product=coverLetter"]}><ProductSuccess /></MemoryRouter>);
  await waitFor(() => expect(container.querySelector("#product-success-recovery-file")).toBeTruthy(), SLOW);
  const box = container.querySelector("#product-success-recovery-file") as HTMLInputElement;
  fireEvent.change(box, { target: { files: [lockedPdf()] } });
  await waitFor(() => expect(said()).toContainEqual(expect.objectContaining(locked())), SLOW);
  expect(JSON.stringify(said())).not.toMatch(/non-2xx/);
  // A reason the page has no words for is still not the library's sentence.
  code = "something_new";
  fireEvent.change(box, { target: { files: [lockedPdf()] } });
  await waitFor(() => expect(said()).toContainEqual(expect.objectContaining({ title: i18n.t("homepage.toast.docParsingFailed") })), SLOW);
  expect(JSON.stringify(said())).not.toMatch(/non-2xx/);
});

it("the paid scan's upload box", async () => {
  const { container } = render(<ResumeRecovery onResumeTextReady={vi.fn()} />);
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [lockedPdf()] } });
  await waitFor(() => expect(said()).toContainEqual(expect.objectContaining(locked())), SLOW);
});

it("Freelance Boost's import box", async () => {
  const { container } = render(<MemoryRouter initialEntries={["/freelance-boost?session_id=cs_live_refusedfile002"]}><FreelanceBoost /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Import" }, SLOW));
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [lockedPdf()] } });
  await waitFor(() => expect(said()).toContainEqual(expect.objectContaining(locked())), SLOW);
});
