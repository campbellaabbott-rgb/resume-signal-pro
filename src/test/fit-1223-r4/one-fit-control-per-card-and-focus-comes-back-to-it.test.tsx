// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 4: ONE FIT CONTROL PER CARD, AND FOCUS COMES BACK TO IT.
 *
 * Seen on the live board 2026-12-23: a posting without a description, once
 * checked, showed "Not scored" (a button) and "Check fit" (a button) side by
 * side, both opening the same panel: two tab stops, two names, one action.
 * The chip is now a label and "Check fit" the one control.
 *
 * And with the keyboard: Escape after a first check sent focus to the card's
 * title link (measured: document.activeElement was the <a> title), because the
 * Check fit button that opened the panel had been replaced by the tier and the
 * fallback took the first of "[data-fit-chip], a[href]" in document order,
 * the title. Focus now goes to the card's fit control first.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useState } from "react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => ({}) },
}));

import i18n from "@/i18n";
import enListing from "@/i18n/shards/listing/en.json";
import { JobCard, type CardContext } from "@/components/jobs/listing/JobCard";
import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import { setLanderManifestForTests } from "@/lib/seo/lander-manifest";
import type { ListingJob } from "@/lib/listing/types";

const BOARD: CardContext = { surface: "board", density: "comfortable", hideEmployer: false, selected: false };
const JOB = {
  id: "workday:davita:1", title: "Registered Nurse", company: "DaVita", token: "davita", source: "workday", location: "Andover, MA", country: "US",
  postedAt: "2026-12-22T10:00:00Z", recheckedAt: "2026-12-23T10:00:00Z", missingSince: null, applyUrl: "https://davita.wd1.myworkdayjobs.com/x/job/1",
} as unknown as ListingJob;
const RESUME = "Jordan Rivera. Registered nurse, telemetry, Epic, BLS, ACLS, IV therapy, patient education. ".repeat(3).trim();

beforeAll(() => {
  i18n.addResourceBundle("en", "translation", enListing, true, true);
  (globalThis as Record<string, unknown>).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});
beforeEach(() => { setLanderManifestForTests("*"); });
afterEach(() => cleanup());

describe("a card that could not be scored", () => {
  it("says Not scored as a label, beside one Check fit button", () => {
    const onCheckFit = vi.fn();
    render(<MemoryRouter><ul><JobCard job={JOB} ctx={BOARD} href="/jobs/posting/1" fit={{ kind: "unscored", reason: "no_description" }} onCheckFit={onCheckFit} /></ul></MemoryRouter>);
    const label = screen.getByText("Not scored");
    expect(label.tagName).toBe("SPAN");
    expect(label.getAttribute("title")).toMatch(/no stored description/);
    const fitButtons = screen.getAllByRole("button").filter((b) => /Check fit|Not scored/.test(b.getAttribute("aria-label") ?? b.textContent ?? ""));
    expect(fitButtons.map((b) => b.getAttribute("aria-label"))).toEqual(["Check fit: Registered Nurse"]);
    fireEvent.click(fitButtons[0]);
    expect(onCheckFit).toHaveBeenCalledTimes(1);
  });
});

describe("Escape after a first check", () => {
  it("returns focus to the card's fit control, not its title link", async () => {
    function Board() {
      const [open, setOpen] = useState(false);
      const [scored, setScored] = useState(false);
      return (
        <MemoryRouter>
          <ul>
            <JobCard job={JOB} ctx={BOARD} href="/jobs/posting/1" onCheckFit={() => setOpen(true)}
              fit={scored ? { kind: "score", pct: 24 } : null} />
          </ul>
          <FitCheckPanel job={open ? { id: JOB.id, title: JOB.title, company: "DaVita" } : null} onClose={() => setOpen(false)} phone={false}
            findResume={async () => RESUME} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={async () => true}
            score={async () => ({ kind: "score" as const, pct: 24, matched: ["registered nurse"], missing: [] })}
            onScored={() => setScored(true)} />
        </MemoryRouter>
      );
    }
    render(<Board />);
    const check = screen.getByRole("button", { name: "Check fit: Registered Nurse" });
    check.focus();
    fireEvent.click(check);
    await screen.findByRole("dialog");
    await waitFor(() => expect(document.querySelector("[data-fit-tier]")).toBeTruthy());
    // The card's tier replaced the Check fit button that opened the panel.
    expect(check.isConnected).toBe(false);
    await act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" }); });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement?.getAttribute("aria-label")).toBe("Strong match · Check fit: Registered Nurse"));
  });
});
