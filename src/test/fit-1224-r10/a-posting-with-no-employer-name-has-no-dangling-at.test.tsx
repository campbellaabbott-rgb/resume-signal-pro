// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 10: A POSTING WITH NO EMPLOYER NAME HAS NO DANGLING "AT".
 *
 * Walked 2026-12-24 in Hindi: an Oracle posting whose board names no employer
 * opened the panel under "में Nurse Practitioner" ("Nurse Practitioner at",
 * with nothing after it, in English). With no employer name the subtitle is
 * the title alone, in every language.
 */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: null }); return q; } },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";

afterEach(cleanup);

const open = (company: string) => render(
  <FitCheckPanel job={{ id: "oracle:x:1", title: "Nurse Practitioner", company }} onClose={vi.fn()} phone={false}
    findResume={vi.fn(async () => null)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)} />,
);

it("no employer: the title alone", async () => {
  open("  ");
  await screen.findByText("Add your résumé once");
  expect(screen.getByText("Nurse Practitioner")).toBeTruthy();
  expect(screen.queryByText(/Nurse Practitioner at/)).toBeNull();
});

it("an employer: title at employer, as before", async () => {
  open("Chenmed");
  expect(await screen.findByText("Nurse Practitioner at Chenmed")).toBeTruthy();
});
