/**
 * THE ROW'S APPLY KIT KEEPS ITS WORK (acct round 1, T1 + T5 + T3). Each case
 * failed before its fix:
 *  T1  a kit already on the row (made here or by the co-pilot) showed
 *      "Generate kit" again, and a made kit was never saved, so a reload lost it
 *      and the next press spent another of the day's five;
 *  T1  the job's title and company were not sent;
 *  T5  every refusal read "Generation failed — try again";
 *  T3  with no posting the row offered nothing; now the posting can be pasted.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const invoke = vi.fn();
const updates: Array<{ patch: Record<string, unknown>; id: unknown }> = [];
const saveWorks = { ok: true };
const toastError = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      update: (patch: Record<string, unknown>) => ({
        eq: (_c: string, id: unknown) => ({
          select: async () => { updates.push({ patch, id }); return saveWorks.ok ? { data: [{ id }], error: null } : { data: [], error: null }; },
        }),
      }),
    }),
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
  },
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: (...a: unknown[]) => toastError(...a), success: vi.fn() }) }));
vi.mock("@/components/ApplyAssistantResults", () => ({
  ApplyAssistantResults: ({ data, coverLetter }: { data: { jobMetadata: { roleTitle: string } }; coverLetter?: string }) => (
    <div data-testid="kit-render">{data.jobMetadata.roleTitle}{coverLetter ? ` + ${coverLetter}` : ""}</div>
  ),
}));
vi.mock("@/types/resume-builder", () => ({ normalizeBuilderResume: (x: unknown) => x }));

import { ApplyKitPanel } from "@/components/account/ApplyKitPanel";

const RESUME = "r".repeat(200);
const POSTING = "p".repeat(200);
const KIT = { success: true, jobMetadata: { company: "Acme", roleTitle: "Analyst", applyMethodHint: "" }, tailoredResume: { name: "A" }, skillGaps: [], checklist: [] };
const refused = (status: number, body: Record<string, unknown>, headers: Record<string, string> = {}) => ({
  data: null,
  error: Object.assign(new Error("Edge Function returned a non-2xx status code"), {
    context: new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } }),
  }),
});
const openPanel = () => fireEvent.click(screen.getByRole("button", { name: /Application kit|Your application kit/ }));

beforeEach(() => { invoke.mockReset(); toastError.mockReset(); updates.length = 0; saveWorks.ok = true; });
afterEach(cleanup);

describe("a kit on the row", () => {
  it("is shown at once, with no Generate button and no call", () => {
    render(<MemoryRouter><ApplyKitPanel jobPosting={POSTING} resumeText={RESUME} proActive appId="app-1" savedKit={{ ...KIT, coverLetter: "Dear Acme" }} /></MemoryRouter>);
    openPanel();
    expect(screen.getByTestId("kit-render").textContent).toBe("Analyst + Dear Acme");
    expect(screen.queryByRole("button", { name: /Generate kit/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Make it again" })).toBeTruthy();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("a new kit is sent with the job's title and company, saved on the row and told to the page", async () => {
    invoke.mockResolvedValueOnce({ data: KIT, error: null });
    const onKit = vi.fn();
    render(<MemoryRouter><ApplyKitPanel jobPosting={POSTING} resumeText={RESUME} proActive appId="app-1" onKit={onKit} jobTitle="Analyst" jobCompany="Acme" /></MemoryRouter>);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: /Generate kit/ }));
    await waitFor(() => expect(onKit).toHaveBeenCalledTimes(1));
    expect(invoke.mock.calls[0][1].body).toMatchObject({ jobTitle: "Analyst", jobCompany: "Acme" });
    expect(updates[0].id).toBe("app-1");
    expect(updates[0].patch.kit).toMatchObject({ jobMetadata: { roleTitle: "Analyst" } });
    expect(onKit.mock.calls[0][0]).toBe("app-1");
  });

  it("making it again keeps the co-pilot's cover letter and answers", async () => {
    invoke.mockResolvedValueOnce({ data: KIT, error: null });
    render(<MemoryRouter><ApplyKitPanel jobPosting={POSTING} resumeText={RESUME} proActive appId="app-1" savedKit={{ ...KIT, coverLetter: "Dear Acme", answers: { answers: [] } }} /></MemoryRouter>);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Make it again" }));
    await waitFor(() => expect(updates.length).toBe(1));
    expect(updates[0].patch.kit).toMatchObject({ coverLetter: "Dear Acme", answers: { answers: [] } });
  });

  it("a save the database refused keeps the kit on screen, marked, with Try saving again", async () => {
    saveWorks.ok = false;
    invoke.mockResolvedValueOnce({ data: KIT, error: null });
    render(<MemoryRouter><ApplyKitPanel jobPosting={POSTING} resumeText={RESUME} proActive appId="app-1" /></MemoryRouter>);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: /Generate kit/ }));
    await screen.findByRole("button", { name: "Try saving again" });
    expect(screen.getByTestId("kit-render")).toBeTruthy();
    saveWorks.ok = true;
    fireEvent.click(screen.getByRole("button", { name: "Try saving again" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Try saving again" })).toBeNull());
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});

describe("a refused kit says why", () => {
  const said = async (answer: unknown) => {
    invoke.mockResolvedValueOnce(answer);
    render(<MemoryRouter><ApplyKitPanel jobPosting={POSTING} resumeText={RESUME} proActive appId="app-1" /></MemoryRouter>);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: /Generate kit/ }));
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    return String(toastError.mock.calls[0][0]);
  };
  it("422: the grounding check refused it", async () => {
    expect(await said(refused(422, { error: "Generation kept inventing details", retryable: true }))).toMatch(/kept adding details your résumé doesn't show/);
  });
  it("402 requiresPurchase: Pro isn't active", async () => {
    expect(await said(refused(402, { error: "x", requiresPurchase: true }))).toMatch(/Pro isn't active/);
  });
  it("503 ai_unavailable: the AI service is down", async () => {
    expect(await said(refused(503, { code: "ai_unavailable" }))).toMatch(/can't take requests right now/);
  });
  it("429 from the busy service: try in a few minutes, not tomorrow", async () => {
    expect(await said(refused(429, { code: "rate_limited_global" }, { "Retry-After": "3600" }))).toMatch(/busy/);
  });
  it("429 with a wait: says the minutes", async () => {
    expect(await said(refused(429, { code: "rate_limited_function" }, { "Retry-After": "600" }))).toMatch(/about 10 minutes/);
  });
});

describe("no posting yet", () => {
  it("offers the paste box, and the saved posting goes to the page", async () => {
    const onPosting = vi.fn(async () => true);
    render(<MemoryRouter><ApplyKitPanel jobPosting="" resumeText={RESUME} proActive appId="app-1" onPosting={onPosting} /></MemoryRouter>);
    openPanel();
    const box = screen.getByRole("textbox", { name: "Paste the job posting" });
    const save = screen.getByRole("button", { name: "Save the posting" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(box, { target: { value: POSTING } });
    fireEvent.click(save);
    await waitFor(() => expect(onPosting).toHaveBeenCalledWith(POSTING));
  });
});
