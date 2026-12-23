// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 8: THE FIRST ANSWER IS SHORT.
 *
 * Walked 2026-12-23 on a 375px phone as a new visitor: under the tier and the
 * keyword chips the first answer carried 86 words of notes and buttons. The
 * Tailor note alone was 24 words ("Rewrites your summary and bullets toward
 * this posting's keywords, never inventing experience. Free with an account:
 * sign in and it starts.") and showed under every answer; the board's "added"
 * note was 17. Now the Tailor note says only what the button does not
 * (free with an account; it never invents experience), the added note is one
 * short line, and Tailor is offered only when the résumé already has at least
 * one of the posting's keywords.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: null }); return q; } },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import type { FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Backend engineer. Python, Django, PostgreSQL, Docker, AWS, REST APIs, CI/CD. ".repeat(3).trim();
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
afterEach(cleanup);

const open = (outcome: FitOutcome, signedIn = false) => render(
  <FitCheckPanel job={{ id: "greenhouse:acme:1", title: "Software Engineer", company: "Acme" }} onClose={vi.fn()} phone={false}
    findResume={vi.fn(async () => RESUME)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={signedIn} onFullReport={vi.fn(async () => true)}
    score={vi.fn(async () => outcome) as never} />,
);

it("signed out, the Tailor note is a few words: free with an account, never invents", async () => {
  open({ kind: "score", pct: 31, matched: ["python"], missing: ["go"] });
  await screen.findByRole("button", { name: /Tailor my résumé/ });
  const note = screen.getByText(/Free with an account/);
  expect(note.textContent).toBe("Free with an account. Never invents experience.");
  expect(words(note.textContent!)).toBeLessThanOrEqual(8);
});

it("signed in, the note is the one promise", async () => {
  open({ kind: "score", pct: 31, matched: ["python"], missing: ["go"] }, true);
  await screen.findByRole("button", { name: /Tailor my résumé/ });
  expect(screen.getByText("Never invents experience.")).toBeTruthy();
});

it("no keyword in common: no Tailor, Full report is the one step", async () => {
  open({ kind: "score", pct: 4, matched: [], missing: ["nursing", "epic"] });
  await screen.findByText(/None of this posting's keywords/);
  expect(screen.queryByRole("button", { name: /Tailor my résumé/ })).toBeNull();
  expect(screen.queryByText(/Never invents experience/)).toBeNull();
  expect(screen.getByRole("button", { name: "Full report" })).toBeTruthy();
});

it("the 'added' notes are one short line in every locale, and the pages say the English", () => {
  for (const l of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
    const f = JSON.parse(readFileSync(resolve(__dirname, `../../i18n/locales/${l}.json`), "utf8")).fitCheck;
    expect(words(f.addedBoardLater), `${l} addedBoardLater`).toBeLessThanOrEqual(11);
    expect(words(f.addedPage), `${l} addedPage`).toBeLessThanOrEqual(12);
    expect(words(f.tailorNoteSignedOut), `${l} tailorNoteSignedOut`).toBeLessThanOrEqual(10);
  }
  const en = JSON.parse(readFileSync(resolve(__dirname, "../../i18n/locales/en.json"), "utf8")).fitCheck;
  const jobs = readFileSync(resolve(__dirname, "../../pages/Jobs.tsx"), "utf8");
  const page = readFileSync(resolve(__dirname, "../../pages/JobPosting.tsx"), "utf8");
  expect(jobs).toContain(`t("fitCheck.addedBoardLater", ${JSON.stringify(en.addedBoardLater)})`);
  expect(page).toContain(`t("fitCheck.addedPage", ${JSON.stringify(en.addedPage)})`);
});
