/**
 * THE DELETE CARD NAMES THE ACTIVITY RECORD, AND THE EXPORT SAYS WHEN IT IS
 * CAPPED (accounts-tools round 2, H1, H2 and L5). The server half:
 * src/test/download-all-my-data-holds-the-activity-record.test.ts.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DataPrivacyCard } from "@/components/account/DataPrivacyCard";
import en from "../i18n/shards/account-activity/en.json";

afterEach(cleanup);

describe("the data card", () => {
  it("says how many events the file holds when it cannot hold them all", async () => {
    render(<DataPrivacyCard onExport={async () => ({ gaps: 0, activityCapped: 10_000 })} onDelete={async () => null} />);
    fireEvent.click(screen.getByRole("button", { name: /Download all my data/ }));
    await waitFor(() => expect(document.querySelector("[data-export-capped]")).not.toBeNull());
    expect(document.querySelector("[data-export-capped]")!.textContent).toMatch(/newest 10,000 events/);
  });

  it("says nothing of a cap when the whole record is in the file, and the delete terms name the activity record", async () => {
    render(<DataPrivacyCard onExport={async () => ({ gaps: 0, activityCapped: null })} onDelete={async () => null} />);
    fireEvent.click(screen.getByRole("button", { name: /Download all my data/ }));
    await waitFor(() => expect(document.querySelector('[data-export-msg="ok"]')).not.toBeNull());
    expect(document.querySelector("[data-export-capped]")).toBeNull();
    expect(document.querySelector("[data-delete-terms]")!.textContent).toContain(en.accountActivity.deletedActivity);
  });

  it("a failed export says nothing of a cap", async () => {
    render(<DataPrivacyCard onExport={async () => { throw new Error("read failed"); }} onDelete={async () => null} />);
    fireEvent.click(screen.getByRole("button", { name: /Download all my data/ }));
    await waitFor(() => expect(document.querySelector('[data-export-msg="failed"]')).not.toBeNull());
    expect(document.querySelector("[data-export-capped]")).toBeNull();
  });
});
