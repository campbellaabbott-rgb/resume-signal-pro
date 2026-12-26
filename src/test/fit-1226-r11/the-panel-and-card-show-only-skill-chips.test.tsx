// @vitest-environment jsdom
/**
 * THE PANEL AND THE CARD SHOW ONLY SKILL CHIPS (round 11), whatever build of
 * job-fit answered: the live one before 2026-12-26.1 still sends "client",
 * "accountant" and "reporting", so the page applies the same filter
 * (job-fit/chip-filter.ts) to what it prints.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: null }); return q; } },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import type { FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Staff accountant: general ledger, account reconciliation, month-end close, accounts payable, GAAP, Excel. ".repeat(3).trim();
afterEach(cleanup);

const open = (o: FitOutcome) => render(
  <FitCheckPanel job={{ id: "workday:acme:1", title: "Staff Accountant", company: "Acme" }} onClose={vi.fn()} phone={false}
    findResume={vi.fn(async () => RESUME)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
    score={vi.fn(async () => o) as never} />,
);
const chips = (attr: string) => [...document.querySelectorAll(`[${attr}] li`)].map((li) => li.textContent);

it("the screenshot's answer: the words go, the skills stay", async () => {
  open({ kind: "score", pct: 15, matched: ["client", "accountant", "reporting", "general ledger", "gaap"], missing: ["development", "sage 300", "initiative", "internal controls"] });
  await screen.findByText("Possible match");
  expect(chips("data-fit-have")).toEqual(["general ledger", "gaap"]);
  expect(chips("data-fit-missing")).toEqual(["sage 300", "internal controls"]);
});

it("when only words matched, it does not say none of the posting's keywords are in the résumé", async () => {
  open({ kind: "score", pct: 5, matched: ["client", "reporting"], missing: ["sage 300"] });
  await screen.findByText("Stretch");
  expect(document.querySelector("[data-fit-have]")).toBeNull();
  expect(screen.queryByText(/None of this posting's keywords/)).toBeNull();
});

it("the card's 'You already have' and 'Add to compete' line goes through it too", () => {
  const src = readFileSync(resolve(__dirname, "../../pages/Jobs.tsx"), "utf8");
  expect(src).toContain("const gaps = shownFit ? chipsWorthShowing(misses[job.id] ?? [], job.title) : [];");
  expect(src).toContain("const strengths = shownFit ? chipsWorthShowing(hits[job.id] ?? [], job.title) : [];");
});
