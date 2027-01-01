// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 9: THE FIRST ANSWER SAYS NO MORE THAN IT MUST.
 *
 * Walked 2026-12-23 on a 375px phone as a new visitor: under the answer sat a
 * boxed "Kept in this browser only, for 7 days. Forget it", a "Sign in with
 * Google to keep it on every device" button and its Terms line: 33 of the
 * answer's words, read before the visitor could close it, all of it already
 * said on the screen that asked for the résumé ("Kept in this browser for 7
 * days so you add it once; Forget it any time"). Now the answer ends with
 * "Use a different résumé · Forget my résumé": Forget is still one press, and
 * the need screen still says where it is kept and for how long.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: null }); return q; } },
}));
vi.mock("@/config/auth-providers", () => ({ GOOGLE_SIGN_IN_LIVE: true }));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import { KEPT_RESUME_KEY, keptResume, type FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Backend engineer. Python, Django, PostgreSQL, Docker, AWS, REST APIs, CI/CD. ".repeat(3).trim();
const SCORE: FitOutcome = { kind: "score", pct: 61, matched: ["python", "docker"], missing: ["go"] };
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
afterEach(cleanup);

const newVisitor = async () => {
  render(
    <FitCheckPanel job={{ id: "greenhouse:acme:1", title: "Software Engineer", company: "Acme" }} onClose={vi.fn()} phone
      findResume={vi.fn(async () => null)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
      score={vi.fn(async () => SCORE) as never} addedNote="Close this: every job now shows your fit." />,
  );
  // Before the résumé is added, the visitor is told where it is kept and for how long.
  expect((await screen.findByText(/Kept in this browser for 7 days so you add it once; Forget it any time\./))).toBeTruthy();
  fireEvent.change(screen.getByPlaceholderText("Paste your résumé here"), { target: { value: RESUME } });
  fireEvent.click(screen.getByRole("button", { name: "Score this job" }));
  return screen.findByRole("button", { name: "Forget my résumé" });
};

it("no kept box, no Google, no Terms line under a new visitor's first answer", async () => {
  await newVisitor();
  expect(keptResume(), "still kept without a press (round 5)").toBe(RESUME);
  expect(screen.queryByText(/Kept in this browser only/)).toBeNull();
  expect(screen.queryByRole("button", { name: /Sign in with Google/ })).toBeNull();
  expect(screen.queryByText(/Terms of Service/)).toBeNull();
});

it("Forget my résumé is one press, and then Keep it for next time is back", async () => {
  fireEvent.click(await newVisitor());
  expect(localStorage.getItem(KEPT_RESUME_KEY)).toBeNull();
  await new Promise((r) => setTimeout(r, 30));
  expect(localStorage.getItem(KEPT_RESUME_KEY), "kept again after Forget").toBeNull();
  expect(screen.getByRole("button", { name: "Keep it for next time" })).toBeTruthy();
});

it("the words under the keyword chips are 30 or fewer (62 before)", async () => {
  await newVisitor();
  const panel = document.querySelector("[data-fit-panel]") as HTMLElement;
  const status = panel.querySelector("[data-fit-status]") as HTMLElement;
  const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
  const after: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!status.contains(n) && status.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING && !(n.parentElement?.closest(".sr-only"))) after.push(n.textContent ?? "");
  }
  expect(words(after.join(" "))).toBeLessThanOrEqual(30);
});
