/**
 * REPLACEMENTS THAT FIT (B6, 2026-12-24).
 *
 * The panel searches the closed titles in the résumé's own place, ranks the
 * candidates by the board's scorer against the matching résumé, offers Save
 * to tracker, leaves tracked jobs out when it draws the rows (the spares
 * fill in), reads again only when the closed titles change (never on a
 * tracker save), and asks the board nothing while its allowance is refused.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { db, resetDb, RESUME } from "./fake-db";

const board = vi.hoisted(() => ({ calls: [] as Array<Record<string, unknown>>, refuse: false }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/integrations/supabase/client", async () => (await import("./fake-db")).supabaseModule);
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => {
    board.calls.push(body);
    if (board.refuse) {
      const res = new Response(JSON.stringify({ error: "board_budget", code: "address", limit: 100, resetAt: new Date(Date.now() + 3_600_000).toISOString() }), { status: 429 });
      return { data: null, error: Object.assign(new Error("429"), { context: res }) };
    }
    const q = String(body.q ?? "");
    return { data: { total: 3, jobs: [1, 2, 3].map((n) => ({ id: `greenhouse:${q.replace(/\W/g, "").toLowerCase()}:${n * 7}`, company: `Co ${q} ${n}`, title: `${q} ${n}`, location: "Chicago, IL", applyUrl: `https://x.example/${q}/${n}` })) }, error: null };
  }),
}));

import { ClosedReplacementsPanel, clearReplacementsCache } from "@/components/account/ClosedReplacementsPanel";
import { resetAccountResumeReads } from "@/lib/account-follow-resume";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";

beforeEach(() => {
  resetDb();
  board.calls = []; board.refuse = false;
  clearReplacementsCache();
  resetAccountResumeReads();
  clearBoardBudgetRefusal();
  sessionStorage.clear();
  db.tables.user_profiles = [{ user_id: "u1", matching_resume_text: RESUME }];
});
afterEach(cleanup);

const panel = (props: Partial<Parameters<typeof ClosedReplacementsPanel>[0]> = {}) => (
  <ClosedReplacementsPanel closedCount={1} rolesKey="Data Analyst" excludeKey="" {...props} />
);

describe("replacements for a closed application", () => {
  it("search the closed title near the résumé's place and rank by fit", async () => {
    render(panel());
    const rows = await screen.findByTestId("closed-replacement-rows");
    expect(board.calls[0]).toMatchObject({ action: "list", q: "Data Analyst", location: "Chicago", country: "US" });
    const batch = db.invokes.find((i) => i.body.action === "fit-batch");
    expect(batch?.body.resumeText).toBe(RESUME.trim());
    const titles = within(rows).getAllByRole("listitem").map((li) => li.querySelector("span")?.textContent);
    expect(titles).toEqual(["Data Analyst 3", "Data Analyst 2", "Data Analyst 1"]);
    expect(within(rows).getAllByText("Strong fit").length).toBeGreaterThan(0);
    expect(screen.getByText(/near Chicago, IL, ranked by how well your résumé fits/)).toBeTruthy();
  });

  it("save to the tracker", async () => {
    const onTracked = vi.fn();
    render(panel({ onTracked }));
    const rows = await screen.findByTestId("closed-replacement-rows");
    fireEvent.click(within(rows).getByRole("button", { name: "Save Data Analyst 3 to your tracker" }));
    await waitFor(() => expect(db.writes.some((w) => w.table === "user_applications" && w.op === "insert")).toBe(true));
    const ins = db.writes.find((w) => w.table === "user_applications" && w.op === "insert")!;
    expect(ins.row).toMatchObject({ user_id: "u1", job_id: "greenhouse:dataanalyst:21", status: "saved", role: "Data Analyst 3" });
    await waitFor(() => expect(onTracked).toHaveBeenCalled());
    expect(within(rows).getByRole("button", { name: "Data Analyst 3 is in your tracker" })).toBeTruthy();
  });

  it("read nothing again when only the tracked ids change, and leave tracked jobs out", async () => {
    const view = render(panel());
    await screen.findByTestId("closed-replacement-rows");
    const before = board.calls.length;
    view.rerender(panel({ excludeKey: "greenhouse:dataanalyst:21" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(board.calls.length).toBe(before);
    expect(screen.queryByText("Data Analyst 3")).toBeNull();
    expect(screen.getByText("Data Analyst 2")).toBeTruthy();
  });

  it("read again when the closed titles change", async () => {
    const view = render(panel());
    await screen.findByTestId("closed-replacement-rows");
    const before = board.calls.length;
    view.rerender(panel({ rolesKey: "Data Analyst|BI Developer" }));
    await waitFor(() => expect(board.calls.length).toBeGreaterThan(before));
    expect(board.calls.some((b) => b.q === "BI Developer")).toBe(true);
  });

  it("say the board's refusal and ask nothing more", async () => {
    board.refuse = true;
    const view = render(panel());
    await waitFor(() => expect(document.querySelector("[data-board-refused]")).toBeTruthy());
    const n = board.calls.length;
    view.unmount();
    clearReplacementsCache();
    render(panel());
    await waitFor(() => expect(document.querySelector("[data-board-refused]")).toBeTruthy());
    expect(board.calls.length).toBe(n);
  });
});
