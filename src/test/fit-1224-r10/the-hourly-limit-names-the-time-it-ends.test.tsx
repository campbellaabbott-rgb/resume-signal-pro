// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 10: THE HOURLY LIMIT NAMES THE TIME IT ENDS.
 *
 * Read 2026-12-24: a reader whose free checks were spent was told "They come
 * back within the hour", which leaves them to guess when to come back, and
 * the next Check fit in the tab said the same. job-fit's window runs from its
 * first call, so its checks are back at most an hour after the refusal: the
 * panel now says "They come back by 4:15 PM" (the reader's own clock and
 * language), and a later Check fit in the tab names the same time.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: null }); return q; } },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import { heldClickLimit, scoreOneJob, type FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Retail sales associate. POS, cash handling, merchandising, customer service, inventory. ".repeat(3).trim();
beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
afterEach(cleanup);

it("a 429 from job-fit carries the time the hour ends", async () => {
  const before = Date.now();
  const refused = Object.assign(new Error("429"), { context: { status: 429, json: async () => ({ error: "rate_limited", window: "1h" }) } });
  const o = await scoreOneJob({ jobId: "j", resumeText: RESUME, invoke: async () => ({ data: null, error: refused }) });
  expect(o.kind).toBe("limited");
  const at = (o as { resetAt?: number }).resetAt ?? 0;
  expect(at).toBeGreaterThanOrEqual(before + 3_600_000);
  expect(at).toBeLessThanOrEqual(Date.now() + 3_600_000);
});

const open = (id: string, score: (...a: unknown[]) => Promise<FitOutcome>) => render(
  <FitCheckPanel job={{ id, title: "Sales Associate", company: "Target" }} onClose={vi.fn()} phone={false}
    findResume={vi.fn(async () => RESUME)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
    score={score as never} />,
);

it("the refusal says the clock time, and the next Check fit says the same one", async () => {
  const resetAt = Math.ceil((Date.now() + 45 * 60_000) / 60_000) * 60_000;
  const time = new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(new Date(resetAt));
  open("a", vi.fn(async (): Promise<FitOutcome> => ({ kind: "limited", window: "1h", resetAt })));
  await screen.findByText(`You've used this hour's free fit checks. They come back by ${time}; the full report still works now.`);
  expect(screen.queryByText(/within the hour/)).toBeNull();
  expect(heldClickLimit()?.resetAt).toBe(resetAt);
  cleanup();
  const score = vi.fn();
  open("b", score as never);
  await screen.findByText(new RegExp(`come back by ${time.replace(/\s/g, "\\s")}`));
  expect(score).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: /Full report/ }), "never a dead end").toBeTruthy();
});
