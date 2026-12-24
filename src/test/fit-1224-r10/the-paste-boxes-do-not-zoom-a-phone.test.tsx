// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 10: THE PASTE BOXES DO NOT ZOOM A PHONE.
 *
 * Measured 2026-12-24: both of the panel's text boxes ("Paste your résumé
 * here" and "Paste the job description here") were 12px. iPhone Safari zooms
 * the whole page into any field under 16px when it takes focus, so pasting a
 * résumé on a phone left the sheet zoomed and cut off at both sides. Under a
 * finger both are now 16px (`coarse:text-base`).
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: null }); return q; } },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";

const RESUME = "Warehouse associate. Forklift, inventory, shipping and receiving, RF scanner, OSHA. ".repeat(3).trim();
beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
afterEach(cleanup);

const panel = (findResume: () => Promise<string | null>, noDescription = false) => render(
  <FitCheckPanel job={{ id: "workday:acme:1", title: "Warehouse Associate", company: "Acme" }} onClose={vi.fn()} phone
    findResume={findResume} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
    noDescription={noDescription} postingUrl="https://example.com/job" />,
);

it("the résumé box is 16px under a finger", async () => {
  panel(async () => null);
  const box = await screen.findByPlaceholderText("Paste your résumé here");
  expect(box.className.split(/\s+/)).toContain("coarse:text-base");
});

it("the description box is 16px under a finger", async () => {
  panel(async () => RESUME, true);
  const box = await screen.findByPlaceholderText("Paste the job description here");
  expect(box.className.split(/\s+/)).toContain("coarse:text-base");
});
