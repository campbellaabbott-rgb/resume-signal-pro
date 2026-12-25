/**
 * "SAVE IT" REACHES THE PAGE (acct round 1, T4). Saving the last scan's résumé
 * said "Saved" but the page's scans were never refreshed, so Jobs for you,
 * Your market and the tools behaved as if there were no résumé until a reload.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LocalHistoryOffer } from "@/components/account/LocalHistoryOffer";

afterEach(() => { cleanup(); sessionStorage.clear(); });

describe("the last scan's résumé", () => {
  it("is on the page once saved", async () => {
    const rows = [{ id: "s-1", resume_text: "CV text" }];
    const db = {
      from: () => ({
        insert: async () => ({ error: null }),
        select: () => ({ order: () => ({ limit: async () => ({ data: rows, error: null }) }) }),
      }),
    };
    const onScans = vi.fn();
    render(<LocalHistoryOffer db={db} userId="u1" offeredScans={[]} offeredResume={{ text: "x".repeat(300), score: 71 }} mapRow={(r: never) => r} onScans={onScans} />);
    fireEvent.click(screen.getByRole("button", { name: "Save it" }));
    await waitFor(() => expect(onScans).toHaveBeenCalledWith(rows));
    expect(screen.getByText("Saved to your account as a résumé version.")).toBeTruthy();
  });
});
