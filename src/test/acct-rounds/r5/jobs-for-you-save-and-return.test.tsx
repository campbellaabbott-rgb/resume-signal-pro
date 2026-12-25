/**
 * ACCT ROUND 5: JOBS FOR YOU, SAVE AND RETURN (X6, X5).
 *
 * X6 BEFORE. Save said "Saved to your application tracker." and stopped: no
 * Undo, no way to the tracker, the row's button went grey, the title was not
 * a link, every row button was 36px, and "Email me new matches" sat under all
 * six rows.
 * X6 NOW. The toast carries Undo (the row just made is deleted, only while
 * still Saved) and View in tracker; the saved row's next button is a filled
 * Apply; the title opens the posting; row buttons are 44px; the email switch
 * is in the card's header.
 *
 * X5 BEFORE. The next day the card looked the same, and a job the person had
 * no use for held a slot every day.
 * X5 NOW. Jobs first seen today carry a "New" chip and go first within their
 * fit tier, with "N new since yesterday" in the header; "Not for me" hides a
 * job for this account (Undo brings it back), and the next spare fills in.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { db, resetDb, RESUME } from "../../acct-1224-b/fake-db";
import type { ResumeMatch, ResumeMatchResult } from "@/lib/resume-matches";

type ToastOpts = { action?: { label: string; onClick: () => void }; cancel?: { label: string; onClick: () => void } };
const h = vi.hoisted(() => ({
  result: null as unknown,
  skips: [] as Array<ReadonlySet<string> | undefined>,
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/integrations/supabase/client", async () => (await import("../../acct-1224-b/fake-db")).supabaseModule);
vi.mock("@/lib/resume-matches", async (orig) => ({
  ...(await orig<typeof import("@/lib/resume-matches")>()),
  findResumeMatches: async (_t: string, _i: string | null, opts?: { skip?: ReadonlySet<string> }) => {
    h.skips.push(opts?.skip);
    const r = h.result as ResumeMatchResult;
    return { ...r, matches: r.matches.filter((m) => !opts?.skip?.has(m.id)) };
  },
}));

import { toast } from "sonner";
import { JobsForYouCard, newFirstWithinTier } from "@/components/account/JobsForYouCard";
import { resetFollows } from "@/lib/company-follows";
import { resetSavedSearchesRead } from "@/lib/saved-searches-read";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import { jfyHiddenKey, jfySeenKey, localDayOf, writeJfyLast } from "@/lib/jobs-for-you-last";

const job = (n: number, fit = 40): ResumeMatch => ({
  id: `greenhouse:acme:${n}`, company: "Acme", title: `Analyst ${n}`, location: "Chicago, IL", postedAt: null, category: null, salary: null, applyUrl: `https://a.example/${n}`, fit,
});
const result = (ns: number[]): ResumeMatchResult => ({
  matches: ns.map((n) => job(n)),
  retrieval: { by: "resume", role: "Data Analyst" },
  search: { q: "Data Analyst" } as ResumeMatchResult["search"],
  boardTotal: 30, fitFailed: 0, fitLimit: null,
});
const settle = async () => { await act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); }); };
function Where() { const l = useLocation(); return <div data-testid="where">{l.pathname + l.hash}</div>; }
const onUntracked = vi.fn();
const onTracked = vi.fn();
const mount = () => render(
  <MemoryRouter initialEntries={["/account"]}>
    <Routes>
      <Route path="*" element={<><Where /><JobsForYouCard userId="u1" resumeText={RESUME} industry={null} trackedJobIds={new Set()} onTracked={onTracked} onUntracked={onUntracked} /></>} />
    </Routes>
  </MemoryRouter>,
);
const rowsEl = () => within(screen.getByTestId("jobs-for-you-rows")).getAllByRole("listitem");
const titles = () => rowsEl().map((li) => li.querySelector("p")!.textContent);
const rowOf = (n: number) => rowsEl().find((li) => li.querySelector("p")!.textContent === `Analyst ${n}`)!;
const yesterday = () => localDayOf(Date.now() - 86_400_000);

beforeEach(() => {
  resetDb(); resetFollows(); resetSavedSearchesRead(); clearBoardBudgetRefusal();
  sessionStorage.clear(); localStorage.clear();
  h.result = result([1, 2, 3, 4, 5, 6, 7, 8]); h.skips = [];
  vi.mocked(toast).mockClear(); vi.mocked(toast.success).mockClear(); vi.mocked(toast.error).mockClear();
  onUntracked.mockClear(); onTracked.mockClear();
});
afterEach(cleanup);

describe("X6: a save is not a dead end", () => {
  it("the toast offers Undo and View in tracker; the row's next button is a filled Apply", async () => {
    mount(); await settle();
    await act(async () => { fireEvent.click(within(rowOf(1)).getByRole("button", { name: "Save Analyst 1 to your tracker" })); });
    await settle();
    const [msg, opts] = vi.mocked(toast.success).mock.calls.at(-1)! as [string, ToastOpts];
    expect(msg).toBe("Saved to your application tracker.");
    expect(opts.action?.label).toBe("Undo");
    expect(opts.cancel?.label).toBe("View in tracker");
    const apply = rowOf(1).querySelector("[data-jfy-apply]") as HTMLAnchorElement;
    expect(apply).not.toBeNull();
    expect(apply.getAttribute("href")).toBe("https://a.example/1");
    expect(apply.className).toMatch(/\bbg-primary\b/);
    expect(apply).toHaveTextContent("Apply");
    expect(rowOf(1).querySelector("[data-jfy-not-for-me]"), "a saved row is not offered as not for me").toBeNull();
  });

  it("Undo deletes the row just made, only while it is still Saved, and the row can be saved again", async () => {
    mount(); await settle();
    await act(async () => { fireEvent.click(within(rowOf(2)).getByRole("button", { name: "Save Analyst 2 to your tracker" })); });
    await settle();
    const rowId = String(db.tables.user_applications[0].id);
    const [, opts] = vi.mocked(toast.success).mock.calls.at(-1)! as [string, ToastOpts];
    await act(async () => { opts.action!.onClick(); });
    await settle();
    const del = db.writes.find((w) => w.op === "delete" && w.table === "user_applications")!;
    expect(del.filters).toEqual(expect.arrayContaining([["id", rowId], ["user_id", "u1"], ["status", "saved"]]));
    expect(db.tables.user_applications).toHaveLength(0);
    expect(onUntracked).toHaveBeenCalledWith(rowId, "greenhouse:acme:2");
    expect(within(rowOf(2)).getByRole("button", { name: "Save Analyst 2 to your tracker" })).not.toBeDisabled();
  });

  it("Undo after the row moved on from Saved deletes nothing and says it stays", async () => {
    mount(); await settle();
    await act(async () => { fireEvent.click(within(rowOf(3)).getByRole("button", { name: "Save Analyst 3 to your tracker" })); });
    await settle();
    db.tables.user_applications[0].status = "applied";
    const [, opts] = vi.mocked(toast.success).mock.calls.at(-1)! as [string, ToastOpts];
    await act(async () => { opts.action!.onClick(); });
    await settle();
    expect(db.tables.user_applications).toHaveLength(1);
    expect(onUntracked).not.toHaveBeenCalled();
    expect(vi.mocked(toast).mock.calls.at(-1)![0]).toBe("That job has moved on from Saved, so it stays in your tracker.");
  });

  it("View in tracker opens the Applications view at the tracker", async () => {
    mount(); await settle();
    await act(async () => { fireEvent.click(within(rowOf(1)).getByRole("button", { name: "Save Analyst 1 to your tracker" })); });
    await settle();
    const [, opts] = vi.mocked(toast.success).mock.calls.at(-1)! as [string, ToastOpts];
    await act(async () => { opts.cancel!.onClick(); });
    expect(screen.getByTestId("where").textContent).toBe("/account#pipeline");
  });

  it("the title opens the posting, every row button is touch-size, and the email switch is in the header", async () => {
    mount(); await settle();
    const title = rowOf(3).querySelector("[data-jfy-title]") as HTMLAnchorElement;
    expect(title.tagName).toBe("A");
    expect(title).toHaveTextContent("Analyst 3");
    for (const el of rowOf(3).querySelectorAll("[data-testid='jfy-row-actions'] button, [data-testid='jfy-row-actions'] a")) {
      expect(el.className, el.textContent ?? "").toMatch(/\bmin-h-11\b/);
    }
    const alert = document.querySelector("[data-jfy-alert]")!;
    expect(alert.compareDocumentPosition(screen.getByTestId("jobs-for-you-rows")) & Node.DOCUMENT_POSITION_FOLLOWING, "the switch comes before the rows").toBeTruthy();
    expect(alert.className).toMatch(/\bmin-h-11\b/);
  });
});

describe("X5: coming back the next day", () => {
  it("a first visit ever calls nothing new", async () => {
    mount(); await settle();
    expect(document.querySelectorAll("[data-jfy-new]")).toHaveLength(0);
    expect(document.querySelector("[data-jfy-new-count]")).toBeNull();
  });

  it("jobs first seen today carry New, go first within their tier, and the header counts them; a reload keeps it", async () => {
    localStorage.setItem(jfySeenKey("u1"), JSON.stringify({ day: yesterday(), base: [], today: ["greenhouse:acme:1", "greenhouse:acme:2", "greenhouse:acme:3", "greenhouse:acme:4"] }));
    h.result = result([1, 2, 3, 4, 9, 10, 11]);
    mount(); await settle();
    expect(titles()).toEqual(["Analyst 9", "Analyst 10", "Analyst 11", "Analyst 1", "Analyst 2", "Analyst 3"]);
    expect([...document.querySelectorAll("[data-jfy-new]")].map((el) => el.closest("li")!.querySelector("p")!.textContent)).toEqual(["Analyst 9", "Analyst 10", "Analyst 11"]);
    expect(document.querySelector("[data-jfy-new-count]")).toHaveTextContent("3 new since yesterday");
    cleanup(); sessionStorage.clear();
    mount(); await settle();
    expect(document.querySelector("[data-jfy-new-count]"), "the same day, the same count").toHaveTextContent("3 new since yesterday");
  });

  it("an account with only yesterday's kept list starts from it", async () => {
    writeJfyLast("u1", RESUME, null, result([1, 2]), Date.now() - 86_400_000 - 60_000);
    h.result = result([1, 2, 5]);
    mount(); await settle();
    expect(document.querySelector("[data-jfy-new-count]")).toHaveTextContent("1 new since yesterday");
    expect(rowOf(5).querySelector("[data-jfy-new]")).not.toBeNull();
    expect(rowOf(1).querySelector("[data-jfy-new]")).toBeNull();
  });

  it("Not for me hides the job at once, the next spare fills in, Undo brings it back, and it stays hidden on the next visit", async () => {
    mount(); await settle();
    expect(titles()).toHaveLength(6);
    await act(async () => { fireEvent.click(within(rowOf(2)).getByRole("button", { name: "Not for me: hide Analyst 2 at Acme" })); });
    expect(titles()).toEqual(["Analyst 1", "Analyst 3", "Analyst 4", "Analyst 5", "Analyst 6", "Analyst 7"]);
    expect(JSON.parse(localStorage.getItem(jfyHiddenKey("u1"))!)).toEqual(["greenhouse:acme:2"]);
    const [msg, opts] = vi.mocked(toast).mock.calls.at(-1)! as unknown as [string, ToastOpts];
    expect(msg).toBe("We won't show Analyst 2 again.");
    await act(async () => { opts.action!.onClick(); });
    expect(titles()).toContain("Analyst 2");
    // Hidden again, then a new visit (no tab cache): the read skips it.
    await act(async () => { fireEvent.click(within(rowOf(2)).getByRole("button", { name: "Not for me: hide Analyst 2 at Acme" })); });
    cleanup(); sessionStorage.clear();
    mount(); await settle();
    expect(titles()).not.toContain("Analyst 2");
    expect(h.skips.at(-1)?.has("greenhouse:acme:2")).toBe(true);
  });

  it("New goes first only inside one fit tier: a demoted title is never lifted over the ranking", () => {
    const rows = [job(1, 40), job(2, 12), job(3, 12), job(4, 30)];
    const isNew = (id: string) => id.endsWith(":4") || id.endsWith(":3");
    expect(newFirstWithinTier(rows, isNew).map((m) => m.id.split(":")[2])).toEqual(["1", "3", "2", "4"]);
  });
});
