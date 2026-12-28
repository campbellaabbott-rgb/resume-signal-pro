/**
 * REVIEW OF GROWTH ROUND 4 (2026-12-28).
 *
 * M1: postings saved on this device move to the tracker one awaited insert at
 *     a time; a row that already exists (23505) counts as moved; a failed one
 *     stays on the device; only moved ids leave it.
 * M2: nothing moves without the reader's "Add"; "Not now" keeps them here, and
 *     a deliberate sign-out forgets them (PERSONAL_LOCAL_KEYS).
 * L4: signed out, the bookmark is a toggle, and another tab's change is heard.
 * H1: a signed-out alert is the no-account email, which carries the words,
 *     fields, employers, one country, one mode and the place; any other active
 *     filter is named in the dialog before the address is asked for.
 * L1/L2: the dialog is named and described by the alert's own heading and
 *     lede (no second heading), and counts as its own surface.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET, SLOW } from "./helpers/mount-budget";

const h = vi.hoisted(() => ({
  invoke: vi.fn(async () => ({ data: { jobs: [], total: 0 }, error: null })),
  user: null as null | { id: string },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: h.invoke },
    rpc: async () => ({ data: [] }),
    from: () => { const c: Record<string, unknown> = {}; for (const m of ["select", "eq", "in", "order", "limit", "gte", "is", "not", "insert"]) c[m] = () => c; c.maybeSingle = async () => ({ data: null, error: null }); c.then = (r: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(r); return c; },
  },
}));
vi.mock("@/contexts/AuthContext", async (o) => ({
  ...(await o<typeof import("@/contexts/AuthContext")>()),
  useAuth: () => ({ user: h.user, session: h.user ? { user: h.user, access_token: "t" } : null }),
}));
vi.mock("@/lib/invoke-job-board", async (o) => ({ ...(await o<typeof import("@/lib/invoke-job-board")>()), invokeJobBoard: h.invoke }));

import { PERSONAL_LOCAL_KEYS } from "@/contexts/AuthContext";
import {
  DEVICE_SAVED_JOBS_KEY, addDeviceSavedJob, moveDeviceSavesToTracker, readDeviceSavedJobs, removeDeviceSavedJob, subscribeDeviceSavedJobs,
} from "@/lib/device-saved-jobs";
import { DeviceSavesPrompt } from "@/components/jobs/DeviceSavesPrompt";
import { jobAlertVariant } from "@/components/jobs/JobAlertSignup";
import { admits } from "../../supabase/functions/track-ab-event/allowlist";
import Jobs from "@/pages/Jobs";

vi.setConfig(MOUNT_TEST_BUDGET);

const job = (id: string) => ({ id, company: "Acme", title: `Role ${id}`, applyUrl: `https://x/${id}`, location: "Austin" });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); h.user = null; });
afterEach(() => { cleanup(); });

describe("M1: the move into the tracker", () => {
  it("awaits each insert, counts 23505 as moved, keeps a failed one on the device", async () => {
    ["a", "b", "c", "d"].forEach((id) => addDeviceSavedJob(job(id)));
    const rows: Array<Record<string, unknown>> = [];
    const insert = async (row: Record<string, unknown>) => {
      rows.push(row);
      if (row.job_id === "b") return { error: { code: "23505" } };
      if (row.job_id === "c") return { error: { code: "42501" } };
      if (row.job_id === "d") throw new Error("offline");
      return { error: null };
    };
    const moved = await moveDeviceSavesToTracker("u1", insert);
    expect(moved).toEqual(["a", "b"]);
    expect(rows.map((r) => r.job_id)).toEqual(["a", "b", "c", "d"]);
    expect(rows[0]).toMatchObject({ user_id: "u1", status: "saved", role: "Role a", company: "Acme" });
    expect(readDeviceSavedJobs().map((j) => j.id), "only the moved ids leave the device").toEqual(["c", "d"]);
  });
});

describe("M2: asked, not imported, and forgotten on a deliberate sign-out", () => {
  it("the device list is a personal key a sign-out removes", () => {
    expect(PERSONAL_LOCAL_KEYS).toContain(DEVICE_SAVED_JOBS_KEY);
  });

  it("'Not now' keeps the postings on the device and hides the question for this tab session", async () => {
    addDeviceSavedJob(job("a"));
    h.user = { id: "u1" };
    render(<MemoryRouter><DeviceSavesPrompt /></MemoryRouter>);
    expect(screen.getByText(/Jobs saved on this device while signed out: 1/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
    expect(readDeviceSavedJobs().map((j) => j.id)).toEqual(["a"]);
  });

  it("is never shown signed out or with nothing kept", () => {
    addDeviceSavedJob(job("a"));
    const { unmount } = render(<MemoryRouter><DeviceSavesPrompt /></MemoryRouter>);
    expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
    unmount();
    localStorage.clear();
    h.user = { id: "u1" };
    render(<MemoryRouter><DeviceSavesPrompt /></MemoryRouter>);
    expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
  });
});

describe("L4: a toggle, heard across tabs", () => {
  it("remove takes one posting off, and a storage event from another tab reaches subscribers", () => {
    addDeviceSavedJob(job("a"));
    addDeviceSavedJob(job("b"));
    removeDeviceSavedJob("a");
    expect(readDeviceSavedJobs().map((j) => j.id)).toEqual(["b"]);
    const heard = vi.fn();
    const off = subscribeDeviceSavedJobs(heard);
    window.dispatchEvent(new StorageEvent("storage", { key: DEVICE_SAVED_JOBS_KEY }));
    window.dispatchEvent(new StorageEvent("storage", { key: "something_else" }));
    expect(heard).toHaveBeenCalledTimes(1);
    addDeviceSavedJob(job("c"));
    expect(heard).toHaveBeenCalledTimes(2);
    off();
  });
});

describe("H1, L1, L2: the signed-out alert dialog", () => {
  it("names the filters the alert cannot carry, and is labelled by its own heading and lede", async () => {
    window.history.replaceState({}, "", "/jobs?q=nurse&maxYears=3");
    render(<MemoryRouter initialEntries={["/jobs?q=nurse&maxYears=3"]}><Jobs /></MemoryRouter>);
    const save = await screen.findAllByRole("button", { name: "Save this search" }, SLOW);
    fireEvent.click(save[0]);
    const dialog = await screen.findByRole("dialog", undefined, SLOW);
    expect(dialog.getAttribute("aria-labelledby")).toBeTruthy();
    const title = document.getElementById(dialog.getAttribute("aria-labelledby")!);
    expect(title?.textContent).toBe("Get new “nurse” jobs by email");
    const desc = document.getElementById(dialog.getAttribute("aria-describedby")!);
    expect(desc?.textContent).toContain("This alert can't include: Asks 3 yrs or fewer.");
    expect(desc?.textContent, "the search words are carried, so they are not listed").not.toContain("“nurse”");
    expect(dialog.querySelectorAll("h2").length, "one heading names the dialog").toBe(1);
  });

  it("says nothing extra when every filter is one the alert carries", async () => {
    window.history.replaceState({}, "", "/jobs?q=nurse&mode=remote");
    render(<MemoryRouter initialEntries={["/jobs?q=nurse&mode=remote"]}><Jobs /></MemoryRouter>);
    fireEvent.click((await screen.findAllByRole("button", { name: "Save this search" }, SLOW))[0]);
    const dialog = await screen.findByRole("dialog", undefined, SLOW);
    expect(dialog.querySelector("[data-alert-note]")).toBeNull();
  });

  it("the dialog is its own counted surface, which the event writer admits", () => {
    for (const step of ["shown", "submit", "sent", "failed"] as const) {
      expect(admits("job_board", jobAlertVariant(step, "dialog"), "view")).toBe(true);
    }
  });
});
