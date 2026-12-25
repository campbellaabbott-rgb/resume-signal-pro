/**
 * JOBS FOR YOU SHOWS THE LAST VISIT'S LIST AT ONCE (acct round 3, X1).
 *
 * BEFORE. The card's only cache was this tab's sessionStorage for 30 minutes,
 * so a visit the next day or in a new tab showed a one-line spinner for up to
 * a minute, then six rows at once that pushed the page down.
 *
 * NOW. A first visit shows three skeleton rows under a named status. The last
 * complete list is kept in localStorage for the account (with when it was
 * read and for which résumé): the next visit shows it at once, marked as
 * updating, and the fresh list takes its place. A failed update keeps the
 * list and says how old it is. Another résumé's list is never shown, a list
 * with unscored rows is never kept, and sign-out clears it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { resetDb, RESUME } from "../../acct-1224-b/fake-db";
import type { ResumeMatch, ResumeMatchResult } from "@/lib/resume-matches";

const h = vi.hoisted(() => ({
  calls: 0,
  next: null as null | { resolve: (r: unknown) => void; reject: (e: unknown) => void },
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/integrations/supabase/client", async () => (await import("../../acct-1224-b/fake-db")).supabaseModule);
vi.mock("@/lib/resume-matches", async (orig) => ({
  ...(await orig<typeof import("@/lib/resume-matches")>()),
  findResumeMatches: () => { h.calls++; return new Promise((resolve, reject) => { h.next = { resolve, reject }; }); },
}));

import { JobsForYouCard } from "@/components/account/JobsForYouCard";
import { resetFollows } from "@/lib/company-follows";
import { resetSavedSearchesRead } from "@/lib/saved-searches-read";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import { jfyLastKey, readJfyLast, writeJfyLast } from "@/lib/jobs-for-you-last";
import { clearPersonalBrowserData } from "@/contexts/AuthContext";

const job = (n: number, title = `Data Analyst ${n}`): ResumeMatch => ({
  id: `greenhouse:acme:${n}`, company: "Acme", title, location: "Chicago, IL", postedAt: null, category: null, salary: null, applyUrl: `https://a.example/${n}`, fit: 40,
});
const result = (titles: string[], over: Partial<ResumeMatchResult> = {}): ResumeMatchResult => ({
  matches: titles.map((t, i) => job(i + 1, t)),
  retrieval: { by: "resume", role: "Data Analyst" },
  search: { q: "Data Analyst" } as ResumeMatchResult["search"],
  boardTotal: 30, fitFailed: 0, fitLimit: null, ...over,
});
const settle = async () => { await act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const mount = (resume = RESUME) => render(<MemoryRouter><JobsForYouCard userId="u1" resumeText={resume} industry={null} trackedJobIds={new Set()} /></MemoryRouter>);
const titles = () => within(screen.getByTestId("jobs-for-you-rows")).getAllByRole("listitem").map((li) => li.querySelector("p")!.textContent);

beforeEach(() => {
  resetDb(); resetFollows(); resetSavedSearchesRead(); clearBoardBudgetRefusal();
  sessionStorage.clear(); localStorage.clear();
  h.calls = 0; h.next = null;
});
afterEach(cleanup);

describe("a first visit", () => {
  it("shows three skeleton rows under a named status, then the list, and keeps it", async () => {
    mount();
    const sk = document.querySelector("[data-jfy-skeleton]")!;
    expect(sk.getAttribute("role")).toBe("status");
    expect(sk).toHaveTextContent("Finding live jobs for your résumé…");
    expect(sk.querySelectorAll("li")).toHaveLength(3);
    await act(async () => { h.next!.resolve(result(["Analyst A", "Analyst B"])); });
    await settle();
    expect(titles()).toEqual(["Analyst A", "Analyst B"]);
    expect(document.querySelector("[data-jfy-skeleton]")).toBeNull();
    expect(readJfyLast("u1", RESUME, null)?.result.matches.map((m) => m.title)).toEqual(["Analyst A", "Analyst B"]);
  });
});

describe("the next visit", () => {
  it("shows the last list at once, marked as updating, then the fresh one in its place", async () => {
    writeJfyLast("u1", RESUME, null, result(["Yesterday 1", "Yesterday 2"]), Date.now() - 30 * 3600_000); // always a previous local day, so the New rule applies at any hour
    mount();
    expect(titles()).toEqual(["Yesterday 1", "Yesterday 2"]);
    expect(document.querySelector("[data-jfy-skeleton]")).toBeNull();
    const note = document.querySelector("[data-jfy-updating]")!;
    expect(note.getAttribute("data-jfy-updating")).toBe("running");
    expect(note.getAttribute("role")).toBe("status");
    expect(note.textContent).toMatch(/Updating: these are from /);
    expect(h.calls, "it still reads fresh").toBe(1);
    await act(async () => { h.next!.resolve(result(["Today 1", "Today 2", "Today 3"])); });
    await settle();
    // Round 5: a job the last visit never showed (Today 3, id 3) leads its fit tier as New.
    expect(titles()).toEqual(["Today 3", "Today 1", "Today 2"]);
    expect(document.querySelector("[data-jfy-updating]")).toBeNull();
  });

  it("a failed update keeps the list, says how old it is, and offers Try again", async () => {
    writeJfyLast("u1", RESUME, null, result(["Yesterday 1"]), Date.now() - 3600_000);
    mount();
    await act(async () => { h.next!.reject(new Error("timeout")); });
    await settle();
    expect(titles()).toEqual(["Yesterday 1"]);
    const note = document.querySelector("[data-jfy-updating]")!;
    expect(note.getAttribute("data-jfy-updating")).toBe("failed");
    expect(note.textContent).toMatch(/couldn't update these just now/);
    within(note as HTMLElement).getByRole("button", { name: "Try again" }).click();
    await settle();
    expect(h.calls).toBe(2);
    expect(titles(), "still shown while it tries again").toEqual(["Yesterday 1"]);
  });

  it("another résumé's list is never shown", async () => {
    writeJfyLast("u1", "A different résumé entirely. ".repeat(6), null, result(["Not yours"]));
    mount();
    expect(screen.queryByTestId("jobs-for-you-rows")).toBeNull();
    expect(document.querySelector("[data-jfy-skeleton]")).not.toBeNull();
  });

  it("another account's list is never shown", async () => {
    writeJfyLast("u2", RESUME, null, result(["Someone else's"]));
    mount();
    expect(screen.queryByTestId("jobs-for-you-rows")).toBeNull();
  });
});

describe("what is kept", () => {
  it("a list with unscored rows is not kept", () => {
    writeJfyLast("u1", RESUME, null, result(["Half scored"], { fitFailed: 2 }));
    expect(localStorage.getItem(jfyLastKey("u1"))).toBeNull();
  });

  it("a week-old list is not shown", () => {
    writeJfyLast("u1", RESUME, null, result(["Old"]), Date.now() - 8 * 86_400_000);
    expect(readJfyLast("u1", RESUME, null)).toBeNull();
  });

  it("a sign-out clears it with the other résumé copies", () => {
    writeJfyLast("u1", RESUME, null, result(["Mine"]));
    clearPersonalBrowserData();
    expect(localStorage.getItem(jfyLastKey("u1"))).toBeNull();
  });
});
