// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 7: SAID ONCE, NOT UNDER EVERY ANSWER.
 *
 * Walked 2026-12-23 as a returning visitor on a phone: every Check fit ended
 * with "Kept in this browser only, for 7 days. Forget it", a boxed line the
 * reader had already read the day they added the résumé. It is said the time
 * the résumé is kept; after that, "Forget my résumé" sits quietly beside
 * "Use a different résumé", one press, and does what Forget it did.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: null }); return q; } },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import { KEPT_RESUME_KEY, keepOnDevice, type FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Barista and shift lead. Espresso, customer service, cash handling, opening and closing, inventory. ".repeat(3).trim();
const SCORE: FitOutcome = { kind: "score", pct: 22, matched: ["customer service"], missing: ["pos"] };
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(() => cleanup());

const open = (findResume: () => Promise<string | null>) => render(
  <FitCheckPanel job={{ id: "greenhouse:bluebottle:1", title: "Barista", company: "Blue Bottle" }} onClose={vi.fn()} phone
    findResume={findResume} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
    score={vi.fn(async () => SCORE) as never} />,
);

it("a résumé kept on an earlier visit: no kept line, a quiet Forget my résumé", async () => {
  keepOnDevice(RESUME);
  open(vi.fn(async () => RESUME));
  const forget = await screen.findByRole("button", { name: "Forget my résumé" });
  expect(screen.queryByText(/Kept in this browser only/)).toBeNull();
  expect(document.querySelector('[data-fit-kept="device"]'), "the boxed kept line").toBeNull();
  // Beside "Use a different résumé", not in a box of its own.
  expect(forget.parentElement?.contains(screen.getByRole("button", { name: "Use a different résumé" }))).toBe(true);
  fireEvent.click(forget);
  expect(localStorage.getItem(KEPT_RESUME_KEY)).toBeNull();
  expect(await screen.findByRole("button", { name: "Keep it for next time" })).toBeTruthy();
});

it("the time it is first kept: the need screen said it, so the answer has only Forget my résumé (round 9)", async () => {
  render(
    <FitCheckPanel job={{ id: "greenhouse:bluebottle:1", title: "Barista", company: "Blue Bottle" }} onClose={vi.fn()} phone={false}
      findResume={vi.fn(async () => null)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
      score={vi.fn(async () => SCORE) as never} />,
  );
  fireEvent.change(await screen.findByPlaceholderText("Paste your résumé here"), { target: { value: RESUME } });
  fireEvent.click(screen.getByRole("button", { name: "Score this job" }));
  expect(await screen.findByRole("button", { name: "Forget my résumé" })).toBeTruthy();
  expect(screen.getAllByRole("button", { name: /^Forget/ }), "said twice").toHaveLength(1);
  expect(screen.queryByText(/Kept in this browser only/)).toBeNull();
});

it("Forget my résumé is in all nine locales", () => {
  for (const l of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
    const fc = JSON.parse(readFileSync(resolve(__dirname, `../../i18n/locales/${l}.json`), "utf8")).fitCheck;
    expect(typeof fc.forgetResume === "string" && fc.forgetResume.trim().length > 0, l).toBe(true);
  }
});
