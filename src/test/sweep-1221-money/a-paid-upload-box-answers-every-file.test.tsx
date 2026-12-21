/**
 * THE PAID ANALYSIS'S UPLOAD BOX ANSWERS EVERY FILE (2026-12-21). A dropped
 * .doc, or a PDF the system hands over with no type, did nothing at all: no
 * file, no message. And a file removed or replaced while it was being read
 * still filled the box when its answer came, so the one paid analysis could be
 * made from the wrong résumé.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET, SLOW } from "../helpers/mount-budget";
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
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/seo/SEO", () => ({ SEO: () => null }));

import { ResumeRecovery } from "@/components/ResumeRecovery";
import FreelanceBoost from "@/pages/FreelanceBoost";
vi.setConfig(MOUNT_TEST_BUDGET);

const said = () => h.toast.mock.calls.map((c) => c[0] as { title: string; description: string });
const zone = (c: HTMLElement) => c.querySelector('input[type="file"]')!.closest(".border-dashed") as HTMLElement;
const drop = (c: HTMLElement, file: File) => fireEvent.drop(zone(c), { dataTransfer: { files: [file] } });
const analyze = () => screen.getByRole("button", { name: i18n.t("resumeRecovery.generateAnalysis") }) as HTMLButtonElement;

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); h.toast.mockReset(); h.invoke.mockReset(); });
afterEach(() => cleanup());

it("a dropped .doc is refused in words", () => {
  const { container } = render(<ResumeRecovery onResumeTextReady={vi.fn()} />);
  drop(container, new File(["x"], "cv.doc", { type: "application/msword" }));
  expect(said()).toEqual([expect.objectContaining({ title: i18n.t("homepage.toast.unsupportedFileType") })]);
  expect(h.invoke).not.toHaveBeenCalled();
});

it("a PDF handed over with no type is read as a PDF", async () => {
  h.invoke.mockResolvedValue({ data: { success: true, text: "The résumé", pages: 1 }, error: null });
  const { container } = render(<ResumeRecovery onResumeTextReady={vi.fn()} />);
  drop(container, new File(["%PDF"], "cv.PDF", { type: "" }));
  await waitFor(() => expect(analyze().disabled).toBe(false), SLOW);
  expect(h.invoke.mock.calls[0][0]).toBe("parse-pdf");
});

it("a file removed while it is read never fills the box", async () => {
  const answers: Array<(v: unknown) => void> = [];
  h.invoke.mockImplementation(() => new Promise((r) => answers.push(r)));
  const ready = vi.fn();
  const { container } = render(<ResumeRecovery onResumeTextReady={ready} />);
  const pdf = (n: string) => new File(["%PDF"], n, { type: "application/pdf" });
  drop(container, pdf("old.pdf"));
  fireEvent.click(screen.getByRole("button", { name: i18n.t("resumeRecovery.removeFile") }));
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [pdf("new.pdf")] } });
  answers[1]({ data: { success: true, text: "NEW" }, error: null });
  await waitFor(() => expect(analyze().disabled).toBe(false), SLOW);
  answers[0]({ data: { success: true, text: "OLD" }, error: null });
  await new Promise((r) => setTimeout(r, 20));
  fireEvent.click(analyze());
  expect(ready).toHaveBeenCalledWith("NEW");
});

it("the profile importer says the server's own reason, never the library's", async () => {
  h.invoke.mockImplementation(async (fn: string) => fn === "import-freelance-profile"
    ? { data: null, error: { message: "Edge Function returned a non-2xx status code", context: new Response(JSON.stringify({ error: "Paste your full profile text (at least a few lines)." }), { status: 400 }) } }
    : { data: {}, error: null });
  const { container } = render(<MemoryRouter initialEntries={["/freelance-boost?session_id=cs_live_sweep1221"]}><FreelanceBoost /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Import" }, SLOW));
  const box = Array.from(container.querySelectorAll("textarea")).find((x) => /profile|paste/i.test(x.placeholder))!;
  fireEvent.change(box, { target: { value: "A freelance profile long enough for the button to be pressed, with projects and clients in it." } });
  const go = screen.getAllByRole("button").find((b) => /import|extract|fill/i.test(b.textContent ?? "") && b !== screen.queryByRole("button", { name: "Import" }) && !(b as HTMLButtonElement).disabled)!;
  fireEvent.click(go);
  await waitFor(() => expect(said()).toContainEqual(expect.objectContaining({ description: "Paste your full profile text (at least a few lines)." })), SLOW);
  expect(JSON.stringify(said())).not.toMatch(/non-2xx/);
});
