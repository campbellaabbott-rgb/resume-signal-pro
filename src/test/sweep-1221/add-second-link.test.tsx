/**
 * A SECOND LINK DOES NOT KEEP THE FIRST ONE'S ROLE (sweep 2026-12-21). With
 * link A filled in, putting link B in its place took B's company and posting
 * but kept A's role, so the tracker held a job that does not exist.
 */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/job-link", async (orig) => ({
  ...(await orig<typeof import("@/lib/job-link")>()),
  readJobLink: async (url: string) => (url.endsWith("/a")
    ? { company: "Acme", role: "Engineer", jobId: null, location: null, posting: null }
    : url.endsWith("/b") ? { company: "Beta", role: "Nurse", jobId: null, location: null, posting: null } : null),
}));
import { AddApplication } from "@/components/account/AddApplication";

afterEach(cleanup);
const box = () => screen.getByRole("textbox", { name: /^(Job link or company|Company)$/ }) as HTMLInputElement;
const role = () => screen.getByRole("textbox", { name: "Role" }) as HTMLInputElement;
const note = () => document.querySelector("[data-add-note]")!.getAttribute("data-add-note");
const put = (s: string) => { fireEvent.change(box(), { target: { value: "" } }); fireEvent.paste(box(), { clipboardData: { getData: () => s } }); };

it("the second link's own role is filled in", async () => {
  render(<AddApplication onAdd={async () => true} />);
  put("https://jobs.example.com/a");
  await waitFor(() => expect(note()).toBe("filled"));
  put("https://jobs.example.com/b");
  await waitFor(() => expect([box().value, role().value]).toEqual(["Beta", "Nurse"]));
});

it("a second link nobody can read leaves the role to be typed", async () => {
  render(<AddApplication onAdd={async () => true} />);
  put("https://jobs.example.com/a");
  await waitFor(() => expect(note()).toBe("filled"));
  put("https://jobs.example.com/zzz");
  await waitFor(() => expect(note()).toBe("unread"));
  expect(role().value).toBe("");
});

it("a role the person typed stays", async () => {
  render(<AddApplication onAdd={async () => true} />);
  put("https://jobs.example.com/a");
  await waitFor(() => expect(note()).toBe("filled"));
  fireEvent.change(role(), { target: { value: "Night nurse" } });
  put("https://jobs.example.com/b");
  await waitFor(() => expect(box().value).toBe("Beta"));
  expect(role().value).toBe("Night nurse");
});
