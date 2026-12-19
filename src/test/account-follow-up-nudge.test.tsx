/**
 * THE FOLLOW-UP CHIP (account tracker, 2026-12-19).
 *
 * A row in Applied that has not moved for seven days (no stage change, no
 * follow-up recorded) carries "Follow up", which opens the follow-up draft
 * (accountView.followUpDraft, with the row's company, role and date) ready to
 * copy. Six days is not enough, a row in any other stage gets none, and a
 * recorded follow-up resets the clock. Nothing is sent.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { daysQuiet, needsFollowUp, QUIET_NUDGE_DAYS } from "@/lib/follow-up";
import { FollowUpNudge } from "@/components/account/FollowUpNudge";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const NOW = Date.parse("2026-12-19T12:00:00Z");
const ago = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const app = (over: Record<string, unknown> = {}) => ({ id: "a1", company: "Acme", role: "Staff Nurse", status: "applied", applied_at: ago(10).slice(0, 10), status_changed_at: ago(10), followed_up_at: null, ...over });

afterEach(cleanup);

describe("the threshold", () => {
  it("is seven quiet days in Applied", () => {
    expect(QUIET_NUDGE_DAYS).toBe(7);
    expect(needsFollowUp(app({ status_changed_at: ago(7) }), NOW)).toBe(true);
    expect(needsFollowUp(app({ status_changed_at: ago(6.5), applied_at: null }), NOW)).toBe(false);
    expect(needsFollowUp(app({ status: "interviewing" }), NOW)).toBe(false);
    expect(needsFollowUp(app({ status: "saved" }), NOW)).toBe(false);
  });

  it("a recorded follow-up resets the clock, and the newest date wins", () => {
    expect(needsFollowUp(app({ followed_up_at: ago(2) }), NOW)).toBe(false);
    expect(daysQuiet(app({ followed_up_at: ago(2) }), NOW)).toBe(2);
    expect(daysQuiet({ status: "applied" }, NOW)).toBe(0);
  });
});

describe("the chip", () => {
  it("opens the draft with the row's company and role, ready to copy", async () => {
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    render(<FollowUpNudge app={app()} onMarked={vi.fn()} now={NOW} />);
    expect(screen.getByText("quiet for 10 days")).toBeTruthy();
    expect(screen.queryByTestId("follow-up-draft")).toBeNull();
    fireEvent.click(screen.getByText("Follow up"));
    const box = screen.getByLabelText("Follow-up email draft for Acme") as HTMLTextAreaElement;
    expect(box.readOnly).toBe(true);
    expect(box.value).toMatch(/^Subject: Following up on my Staff Nurse application/);
    expect(box.value).toContain("Hi Acme team");
    expect(box.value).toMatch(/role on \S/);
    fireEvent.click(screen.getByText("Copy follow-up draft"));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(box.value));
  });

  it("Mark followed up hands the row back", () => {
    const onMarked = vi.fn();
    render(<FollowUpNudge app={app()} onMarked={onMarked} now={NOW} />);
    fireEvent.click(screen.getByText("Mark followed up"));
    expect(onMarked).toHaveBeenCalledWith("a1");
  });

  it("a row under the threshold shows nothing", () => {
    const { container } = render(<FollowUpNudge app={app({ status_changed_at: ago(3), applied_at: ago(3).slice(0, 10) })} onMarked={vi.fn()} now={NOW} />);
    expect(container.innerHTML).toBe("");
  });

  it("is the tracker row's chip, not a second one beside it", () => {
    const account = readFileSync(resolve(__dirname, "../pages/Account.tsx"), "utf8");
    expect(account).toContain("<FollowUpNudge app={a} onMarked={markFollowedUp} />");
    expect(account.match(/accountPage\.quietChip/g) ?? []).toHaveLength(0);
  });
});
