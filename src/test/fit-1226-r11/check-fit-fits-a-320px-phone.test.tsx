// @vitest-environment jsdom
/**
 * CHECK FIT FITS A 320 PX PHONE (round 11).
 *
 * At 320 px the bottom sheet leaves about 272 px for its buttons. The Button
 * component's plain form is whitespace-nowrap, so a full-width label longer
 * than that pushed the sheet sideways: "Adaptar mi currículum a esta oferta"
 * (es) and "Adaptar o meu currículo a esta vaga" (pt) are 35 characters plus
 * an icon, about 310 px. Every full-width button in the panel now wraps.
 * And the board's two list dividers ("Exact matches end here — below
 * matched in posting text only") were nowrap labels between two rules: at
 * 320 px the label alone is wider than the screen. They wrap now
 * (r10's ready patch, applied).
 *
 * jsdom lays nothing out, so this is held at the class level, as the 375 px
 * posting page test does.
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
const SCORED: FitOutcome = { kind: "score", pct: 71, matched: ["general ledger", "gaap"], missing: ["sage 300", "internal controls"] };
afterEach(cleanup);

const classes = (el: Element) => el.className.split(/\s+/);

it("every full-width button in the scored panel wraps instead of pushing the sheet sideways", async () => {
  render(
    <FitCheckPanel job={{ id: "greenhouse:acme:1", title: "Staff Accountant", company: "Northwestern Memorial Healthcare Corporation" }} onClose={vi.fn()} phone
      findResume={vi.fn(async () => RESUME)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
      score={vi.fn(async () => SCORED) as never} />,
  );
  await screen.findByText(/Tailor my résumé for this/);
  const sheet = document.querySelector("[data-fit-panel]")!;
  const wide = [...sheet.querySelectorAll("button, a")].filter((b) => classes(b).includes("w-full"));
  expect(wide.length).toBeGreaterThanOrEqual(2);
  for (const b of wide) {
    expect(classes(b), b.textContent ?? "").toContain("whitespace-normal");
    expect(classes(b), b.textContent ?? "").not.toContain("whitespace-nowrap");
  }
});

it("the no-description panel's Open the posting link wraps too", async () => {
  render(
    <FitCheckPanel job={{ id: "workday:x:1", title: "Cashier", company: "Circle K" }} onClose={vi.fn()} phone
      findResume={vi.fn(async () => RESUME)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
      postingUrl="https://circlek.wd3.myworkdayjobs.com/x" noDescription score={vi.fn() as never} />,
  );
  const link = await screen.findByRole("link", { name: /Open the posting/ });
  expect(classes(link)).toContain("whitespace-normal");
});

it("the longest full-width labels are the ones that needed it (es/pt), so the guard has teeth", () => {
  const len = (l: string) => (JSON.parse(readFileSync(resolve(__dirname, `../../i18n/locales/${l}.json`), "utf8")).fitCheck.tailor as string).length;
  // ~7.3 px a character at 14 px, 24 px of icon and gap, 32 px of padding: past 272 px.
  expect(Math.max(len("es"), len("pt")) * 7.3 + 56).toBeGreaterThan(272);
});

it("the board's list dividers wrap their label at 320 px", () => {
  const src = readFileSync(resolve(__dirname, "../../pages/Jobs.tsx"), "utf8");
  for (const key of ["jobsPage.relatedSeam", "jobsPage.seenLastVisit"]) {
    const at = src.indexOf(`t("${key}"`);
    const span = src.slice(src.lastIndexOf("<span", at), at);
    expect(span, key).toContain("min-w-0 text-center");
    expect(span, key).not.toContain("whitespace-nowrap");
  }
});
