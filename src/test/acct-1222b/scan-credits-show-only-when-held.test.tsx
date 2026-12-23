/**
 * THE SCAN-CREDITS TILE SHOWS ONLY WHEN THE ACCOUNT HOLDS CREDITS (acct 2026-12-22).
 *
 * Scan packs have not been sold since 2026-10-12, yet every account saw a big
 * "Scan credits 0" tile beside Purchases: a number about something nobody can
 * buy. The tile shows only when the account still holds credits; otherwise
 * Purchases takes the whole row.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CreditsAndPurchases } from "@/components/account/CreditsAndPurchases";

const mount = (credits: number, fetching = false) => render(
  <MemoryRouter><CreditsAndPurchases fetching={fetching} email="m@example.com" account={{ credits, purchases: [], passes: [], orders: [], mailboxProven: true }} /></MemoryRouter>,
);
const grid = () => document.getElementById("orders")!;
afterEach(cleanup);

describe("Scan credits", () => {
  it("is not shown at zero, and Purchases takes the whole row", () => {
    mount(0);
    expect(screen.queryByText("Scan credits")).toBeNull();
    expect(grid().getAttribute("data-credits-tile")).toBe("hidden");
    expect(grid().className).not.toMatch(/grid-cols-2/);
    expect(screen.getByText("Purchases")).toBeTruthy();
  });

  it("is not shown while the account is still loading", () => {
    mount(3, true);
    expect(screen.queryByText("Scan credits")).toBeNull();
  });

  it("positive control: an account holding credits sees them beside Purchases", () => {
    mount(3);
    expect(screen.getByText("Scan credits")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(grid().className).toMatch(/sm:grid-cols-2/);
  });
});
