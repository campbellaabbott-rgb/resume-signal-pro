// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 5: THE NEXT STEP COMES BEFORE THE NOTE.
 *
 * Walked 2026-12-23 (a Wegmans Workday posting with no description, a résumé
 * added in the panel): "Close this and every job on the board shows your fit.
 * This one stays at the top." sat between "there's nothing to score yet" and
 * "Open the posting", the one thing to do. The note now follows the actions.
 */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: null }); return q; } },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import type { FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Jordan Lee. Store associate, cashier, customer service, inventory, merchandising, POS. ".repeat(3).trim();
afterEach(() => cleanup());

const CASES: Array<[string, FitOutcome]> = [
  ["no description", { kind: "unscored", reason: "no_description" }],
  ["a score", { kind: "score", pct: 22, matched: ["customer service"], missing: ["pos"] }],
];
for (const [name, outcome] of CASES) {
  it(`${name}: the note sits after the panel's buttons`, async () => {
    render(<FitCheckPanel job={{ id: "workday:wegmans:R0303537", title: "Store Associate", company: "Wegmans" }} onClose={vi.fn()} phone={false}
      findResume={vi.fn(async () => null)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
      postingUrl="https://wegmans.wd1.myworkdayjobs.com/x" addedNote="Close this and every job on the board shows your fit. This one stays at the top."
      score={vi.fn(async (): Promise<FitOutcome> => outcome)} />);
    fireEvent.change(await screen.findByPlaceholderText("Paste your résumé here"), { target: { value: RESUME } });
    fireEvent.click(screen.getByRole("button", { name: "Score this job" }));
    const note = await screen.findByText(/Close this and every job/);
    const step = name === "a score" ? screen.getByRole("button", { name: /Tailor my résumé/ }) : screen.getByRole("link", { name: /Open the posting/ });
    expect(step.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING, "the note comes first").toBeTruthy();
  });
}

it("over the hour's limit the note is not said: every job does not show its fit then", async () => {
  render(<FitCheckPanel job={{ id: "workday:fib:1", title: "Associate Community Banker", company: "FIB" }} onClose={vi.fn()} phone={false}
    findResume={vi.fn(async () => null)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
    addedNote="Close this and every job on the board shows your fit. This one stays at the top."
    score={vi.fn(async () => ({ kind: "limited" as const, window: "1h" as const }))} />);
  fireEvent.change(await screen.findByPlaceholderText("Paste your résumé here"), { target: { value: RESUME } });
  fireEvent.click(screen.getByRole("button", { name: "Score this job" }));
  await screen.findByText(/used this hour's free fit checks/);
  expect(screen.queryByText(/Close this and every job/)).toBeNull();
});
