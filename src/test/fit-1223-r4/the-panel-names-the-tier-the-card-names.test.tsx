// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 4: THE PANEL NAMES THE TIER, AS THE CARD DOES.
 *
 * Measured on the live board 2026-12-23 (375px phone, a nurse résumé): the
 * panel said "Strong match  Keyword fit 28 out of 100", and on a desktop
 * NVIDIA posting "Strong match  Keyword fit 31 out of 100". 28 out of 100
 * reads as a fail beside a word that says strong. The card says the tier
 * alone and keeps the number in its tooltip; the panel now does the same.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => ({}) },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";

const RESUME = "Jordan Rivera. Registered nurse, telemetry, Epic, BLS, ACLS, IV therapy, patient education. ".repeat(3).trim();
afterEach(() => cleanup());

describe("the answer's first line", () => {
  it("is the tier, with the score out of 100 in its tooltip and nowhere in the text", async () => {
    render(<FitCheckPanel job={{ id: "g:1", title: "Home Health Nurse", company: "BAYADA" }} onClose={vi.fn()} phone={false}
      findResume={vi.fn(async () => RESUME)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
      score={vi.fn(async () => ({ kind: "score" as const, pct: 28, matched: ["registered nurse"], missing: ["documentation"] }))} />);
    const status = within(await screen.findByRole("dialog")).getByRole("status");
    await waitFor(() => expect(status.textContent).toContain("Strong match"));
    expect(status.textContent).not.toMatch(/out of 100/);
    expect(status.textContent).not.toMatch(/\b28\b/);
    const tier = status.querySelector("[data-fit-tier]") as HTMLElement;
    expect(tier.textContent).toBe("Strong match");
    expect(tier.getAttribute("title")).toMatch(/^Keyword fit score 28 out of 100:/);
  });
});
