// @vitest-environment jsdom
/**
 * THE COMPANY DIRECTORY SAYS WHEN IT COULD NOT LOAD (2026-12-21). A failed
 * read was swallowed: the page said "The largest boards are below." over
 * nothing, which reads as a board with no employers, and offered no retry.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) }, rpc: async () => ({ data: [] }) },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

import Companies from "@/pages/Companies";

const SLOW = { timeout: 4000 } as const;
const OK = { data: { companies: [{ token: "dominos", name: "Domino's", open: 3 }] }, error: null };

beforeEach(() => { invoke.mockReset(); clearBoardBudgetRefusal(); });
afterEach(() => { cleanup(); });

it.each([
  ["an error reply", () => Promise.resolve({ data: null, error: new Error("boom") })],
  ["a reply with no list", () => Promise.resolve({ data: {}, error: null })],
  ["a dropped connection", () => Promise.reject(new Error("offline"))],
])("%s is said, and Try again reads it again", async (_name, reply) => {
  invoke.mockImplementationOnce(reply).mockResolvedValue(OK);
  render(<MemoryRouter><Companies /></MemoryRouter>);
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("couldn't load"), SLOW);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(document.body.textContent).toContain("Domino's"), SLOW);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("a list that loaded shows no error", async () => {
  invoke.mockResolvedValue(OK);
  render(<MemoryRouter><Companies /></MemoryRouter>);
  await waitFor(() => expect(document.body.textContent).toContain("Domino's"), SLOW);
  expect(screen.queryByRole("alert")).toBeNull();
});
