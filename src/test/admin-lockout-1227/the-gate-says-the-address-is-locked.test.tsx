/**
 * THE GATE SAYS SO WHEN THE ADDRESS IS LOCKED (fix/1227-admin-lockout).
 *
 * AdminAuthGate asks admin-ops before it keeps a password. A 429 shows the
 * server's plain message and keeps the dashboard shut; a 401 says the
 * password is not right; an accepted key (admin-ops answers 400 to a call
 * that names no reader) opens it. A panel's own 429 reads the same message.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));

import { AdminAuthGate } from "@/components/dashboard/AdminAuthGate";
import { adminRpc, ADMIN_LOCKED_MESSAGE, getStoredAdminKey } from "@/lib/admin-auth";

const httpError = (status: number) => ({ data: null, error: { message: "Edge Function returned a non-2xx status code", context: new Response("{}", { status }) } });

function submit(value: string) {
  render(<AdminAuthGate><p>the dashboard</p></AdminAuthGate>);
  fireEvent.change(screen.getByLabelText("Admin password"), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
}

beforeEach(() => {
  invoke.mockReset();
  sessionStorage.clear();
});

describe("the admin gate and the lockout", () => {
  it("a 429 shows the locked message and keeps the dashboard shut", async () => {
    invoke.mockResolvedValue(httpError(429));
    submit("a-guess");
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many wrong tries. Try again in 15 minutes.");
    expect(screen.queryByText("the dashboard")).toBeNull();
    expect(getStoredAdminKey()).toBeNull();
    expect(invoke).toHaveBeenCalledWith("admin-ops", { body: { fn: "", args: {} }, headers: { "x-admin-key": "a-guess" } });
  });

  it("a 401 says the password is not right and keeps nothing", async () => {
    invoke.mockResolvedValue(httpError(401));
    submit("a-guess");
    expect(await screen.findByRole("alert")).toHaveTextContent("That password is not right.");
    expect(getStoredAdminKey()).toBeNull();
  });

  it("an accepted key (400: no reader named) opens the dashboard", async () => {
    invoke.mockResolvedValue(httpError(400));
    submit("the-key");
    await waitFor(() => expect(screen.getByText("the dashboard")).toBeInTheDocument());
    expect(getStoredAdminKey()).toBe("the-key");
  });

  it("a panel refused 429 reads the locked message", async () => {
    invoke.mockResolvedValue(httpError(429));
    const r = await adminRpc("get_delivery_health" as never, {} as never);
    expect(r.error?.message).toBe(ADMIN_LOCKED_MESSAGE);
  });
});
