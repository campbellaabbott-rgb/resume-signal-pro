/**
 * A KIT THAT DID NOT SAVE IS NEVER LOST QUIETLY (2026-12-21). The co-pilot
 * ignored the failed write: the row read "Prepped" and the paid-for kit was
 * gone on reload. It now stays on screen, says it is not saved, and Try
 * saving again sends the same kit; nothing is written a second time.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET, SLOW } from "../helpers/mount-budget";

const h = vi.hoisted(() => ({ invoke: vi.fn(), toasts: [] as string[], writes: [] as Array<{ id: string; kit: unknown }>, save: (_id: string): unknown => null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ update: (patch: Record<string, unknown>) => ({ eq: (_c: string, id: string) => ({ select: async () => { h.writes.push({ id, kit: patch.kit }); return h.save(id); } }) }) }),
    functions: { invoke: (...a: unknown[]) => h.invoke(...a) },
  },
}));
vi.mock("sonner", () => {
  const toast = (m: string) => { h.toasts.push(String(m)); };
  toast.success = (m: string) => { h.toasts.push(String(m)); };
  toast.error = (m: string) => { h.toasts.push(String(m)); };
  return { toast };
});
vi.mock("@/components/ApplyAssistantResults", () => ({ ApplyAssistantResults: () => <div data-testid="kit-render" /> }));
vi.mock("@/types/resume-builder", () => ({ normalizeBuilderResume: (x: unknown) => x }));

import { ApplyCopilotPanel, type CopilotApp } from "../../components/account/ApplyCopilotPanel";

vi.setConfig(MOUNT_TEST_BUDGET);

const KIT = { success: true, tailoredResume: { contact: {} }, jobMetadata: { company: "Acme", roleTitle: "Engineer", applyMethodHint: "" }, skillGaps: [], checklist: [] };
const app = (id: string): CopilotApp => ({
  id, company: `Acme ${id}`, role: "Engineer", status: "saved", job_posting: "Acme is hiring an engineer to build payments. ".repeat(5), apply_url: "https://acme.example/apply",
});
const saves = (id: string) => ({ data: [{ id }], error: null });
const resumeFor = () => "Senior engineer who built payments platforms in TypeScript. ".repeat(5);

beforeEach(() => { h.invoke.mockReset(); h.toasts.length = 0; h.writes.length = 0; h.save = saves; });
afterEach(() => cleanup());

const LETTER = "Dear team, I build payments.";
const writes = async (fn: string) => (fn === "generate-apply-package" ? { data: KIT, error: null } : { data: { data: { coverLetter: LETTER } }, error: null });
const prep = (apps: CopilotApp[]) => {
  const onKit = vi.fn();
  render(<MemoryRouter><ApplyCopilotPanel apps={apps} resumeFor={resumeFor} proActive onKit={onKit} onStatus={() => {}} /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: /prep \d+ tailored application/i }));
  return onKit;
};
const unsaved = () => document.querySelector("[data-kit-unsaved]");
const leaving = () => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };

describe("a kit whose save fails", () => {
  it.each([
    ["the database refuses it", () => ({ data: null, error: { message: "refused" } })],
    ["the write changed no row", () => ({ data: [], error: null })],
    ["the network fails", () => { throw new TypeError("Failed to fetch"); }],
  ])("%s: stays on screen, says so, stops the batch, and only the save is retried", async (_n, fail) => {
    h.invoke.mockImplementation(writes);
    h.save = fail;
    const onKit = prep([app("1"), app("2")]);
    await waitFor(() => expect(unsaved()).not.toBeNull(), SLOW);
    expect(unsaved()!.getAttribute("role")).toBe("alert");
    expect(unsaved()!.textContent).toMatch(/isn't saved yet\. Copy or download it now/);
    expect(screen.getByTestId("kit-render")).toBeTruthy();
    expect(onKit).not.toHaveBeenCalled();
    expect(h.toasts.join(" | ")).not.toMatch(/Prepped/);
    expect(h.invoke, "the second job is not written against a database refusing saves").toHaveBeenCalledTimes(2);
    // The leave warning is added by a passive effect after the alert commits, so it can land a tick after the alert shows
    // (CI 53064880071 saw the alert first, the "changed no row" case, 38 ms).
    await waitFor(() => expect(leaving(), "leaving the page warns").toBe(true), SLOW);

    // Still failing: still there, still said.
    fireEvent.click(screen.getByRole("button", { name: "Try saving again" }));
    await waitFor(() => expect(h.toasts.at(-1)).toMatch(/Still not saved/), SLOW);
    expect(unsaved()).not.toBeNull();

    h.save = saves;
    fireEvent.click(screen.getByRole("button", { name: "Try saving again" }));
    await waitFor(() => expect(unsaved()).toBeNull(), SLOW);
    expect(onKit).toHaveBeenCalledTimes(1);
    expect(onKit.mock.calls[0]).toEqual(["1", { ...KIT, coverLetter: LETTER }]);
    expect(h.writes).toHaveLength(3);
    for (const w of h.writes) expect(w).toEqual(h.writes[0]);
    expect(h.invoke, "nothing was generated again").toHaveBeenCalledTimes(2);
    // The leave warning is removed by the effect that runs after the alert goes, a tick later.
    await waitFor(() => expect(leaving()).toBe(false), SLOW);
  });
});

describe("positive control", () => {
  it("a kit that saves shows no warning", async () => {
    h.invoke.mockImplementation(writes);
    const onKit = prep([app("1")]);
    await waitFor(() => expect(onKit).toHaveBeenCalledTimes(1), SLOW);
    expect(unsaved()).toBeNull();
    expect(leaving()).toBe(false);
  });
});
