/**
 * THE BOARD'S CHECK FIT SCORES WITHOUT LEAVING THE BOARD (owner, 2026-12-22).
 *
 * The whole board, mounted. Check fit on a card used to verify the posting,
 * fetch its description, and navigate to the scanner, which asked for the
 * résumé again; four of its steps toasted "Couldn't load that posting". Now:
 *  - with no résumé, the click opens the fit panel on the board; nothing is
 *    verified, nothing is fetched, the address does not change; a pasted
 *    résumé scores the posting at once (job-fit fit-batch, this id), the
 *    card shows the tier, and the résumé is kept where the board looks first;
 *  - with a résumé the board holds, one click: a posting the list's batch
 *    could not score (no stored description) is scored from its own text and
 *    the answer is on the card and in the panel.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { MOUNT_TEST_BUDGET, SLOW } from "../helpers/mount-budget";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: () => stubTable(),
    rpc: async () => ({ data: [], error: null }),
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
function stubTable() {
  const th: Record<string, unknown> = {};
  for (const k of ["select", "order", "eq", "not", "update", "in", "gte", "lte", "is", "upsert", "delete", "insert"]) th[k] = () => th;
  th.limit = async () => ({ data: [] });
  th.maybeSingle = async () => ({ data: null });
  th.single = async () => ({ data: null, error: null });
  th.then = (ok: (v: unknown) => void, bad?: (e: unknown) => void) => Promise.resolve({ data: [], error: null }).then(ok, bad);
  return th;
}

import Jobs from "@/pages/Jobs";

vi.setConfig(MOUNT_TEST_BUDGET);

type Body = Record<string, unknown>;
const RESUME = "Jordan Rivera. Senior data analyst. SQL, Tableau, Python, Snowflake, forecasting, A/B testing. ".repeat(3);
const DESCRIPTION = "Senior data analyst. SQL, Tableau and Python for clinical dashboards and forecasting. ".repeat(4);
const row = (i: number) => ({
  id: `workday:acme:${1000 + i}`, token: "acme", company: "Acme", title: `Analyst ${i}`,
  location: "Austin, Texas, United States", salary: null, applyUrl: `https://x/${i}`, source: "workday",
  postedAt: new Date(Date.now() - 86400000).toISOString(), recheckedAt: new Date(Date.now() - 3600_000).toISOString(),
});
const calls = () => invoke.mock.calls.map(([fn, o]) => ({ fn: fn as string, body: ((o as { body?: Body } | undefined)?.body ?? {}) as Body }));
function Where() {
  const loc = useLocation();
  return <p data-testid="where">{loc.pathname}{loc.hash}</p>;
}

function mount() {
  window.history.replaceState({}, "", "/jobs");
  render(
    <MemoryRouter initialEntries={["/jobs"]}>
      <Routes>
        <Route path="/jobs" element={<><Jobs /><Where /></>} />
        <Route path="/resume-checker" element={<Where />} />
        <Route path="/auth" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  try { sessionStorage.clear(); localStorage.clear(); } catch { /* blocked */ }
  invoke.mockReset();
  clearBoardBudgetRefusal();
  invoke.mockImplementation(async (fn: string, o: { body?: Body } | undefined) => {
    const b = o?.body ?? {};
    if (fn === "job-fit") {
      if (b.action === "fit-terms") return { data: { terms: [], place: null, placeSearch: null, years: null }, error: null };
      const ids = (b.ids as string[]) ?? [];
      // The stored rows hold no description for Analyst 1: the list's batch scores it null.
      const fits: Record<string, number | null> = {};
      const unscored: Record<string, string> = {};
      for (const id of ids) { if (id.endsWith("1001")) { fits[id] = null; unscored[id] = "no_description"; } else fits[id] = 24; }
      return { data: { fits, unscored, matched: Object.fromEntries(ids.map((id) => [id, ["sql", "tableau"]])), missing: Object.fromEntries(ids.map((id) => [id, ["dbt"]])) }, error: null };
    }
    if (fn === "application-fit") return { data: { success: true, data: { pct: 13, matched: ["python"], missing: ["looker"] } }, error: null };
    if (fn !== "job-board") return { data: null, error: null };
    if (b.action === "list") {
      if (b.countOnly) return { data: { total: 2 }, error: null };
      if (b.facetCounts) return { data: { categories: {} }, error: null };
      return { data: { jobs: [row(0), row(1)], total: 2, totalAllCompanies: 2, companies: [], companiesCount: 0, categories: {}, failedSources: [], failedCount: 0, refreshedAt: null, hasMore: false }, error: null };
    }
    if (b.action === "detail") return { data: { job: row(1), description: DESCRIPTION }, error: null };
    if (b.action === "facets") return { data: { categories: {}, sources: {} }, error: null };
    return { data: null, error: null };
  });
});

const cardOf = (title: string) => screen.getAllByRole("listitem").find((li) => li.textContent?.includes(title) && li.querySelector("[aria-label^='Check fit'], [data-card-age]")) as HTMLElement;

describe("Check fit on the board", () => {
  it("with no résumé: the panel opens on the board, a paste scores this posting, the card shows it", async () => {
    mount();
    const check = await screen.findByRole("button", { name: "Check fit: Analyst 0" }, SLOW);
    fireEvent.click(check);
    const dialog = await screen.findByRole("dialog", { name: "Your fit for this job" }, SLOW);
    await within(dialog).findByText("Add your résumé once", undefined, SLOW);
    expect(screen.getByTestId("where").textContent).toBe("/jobs");
    expect(calls().some((c) => c.fn === "job-board" && (c.body.action === "verify" || c.body.action === "detail")), "nothing is verified or fetched for a fit check").toBe(false);

    fireEvent.change(within(dialog).getByLabelText("Your résumé text"), { target: { value: RESUME } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Score this job" }));
    await waitFor(() => expect(within(dialog).getByRole("status").textContent).toContain("Strong match"), SLOW);
    expect(calls().some((c) => c.fn === "job-fit" && c.body.action === "fit-batch" && JSON.stringify(c.body.ids) === JSON.stringify(["workday:acme:1000"]))).toBe(true);
    expect(sessionStorage.getItem("rb_board_resume"), "kept where the board looks first").toBe(RESUME.trim());
    expect(screen.getByTestId("where").textContent).toBe("/jobs");

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Your fit for this job" })).toBeNull(), SLOW);
    await waitFor(() => expect(cardOf("Analyst 0").textContent).toContain("Strong match"), SLOW);
  });

  it("with a résumé held: one click scores a posting the list could not, from its own text", async () => {
    sessionStorage.setItem("rb_board_resume", RESUME);
    mount();
    const check = await screen.findByRole("button", { name: "Check fit: Analyst 1" }, SLOW);
    fireEvent.click(check);
    const dialog = await screen.findByRole("dialog", { name: "Your fit for this job" }, SLOW);
    await waitFor(() => expect(within(dialog).getByRole("status").textContent).toContain("Possible match"), SLOW);
    expect(within(dialog).getByRole("status").textContent).toContain("looker");
    expect(within(dialog).queryByText("Add your résumé once")).toBeNull();
    expect(calls().some((c) => c.fn === "application-fit" && c.body.jobId === "workday:acme:1001")).toBe(true);
    expect(screen.getByTestId("where").textContent).toBe("/jobs");
    fireEvent.click(within(dialog).getByRole("button", { name: "Full report" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/resume-checker#upload"), SLOW);
    const handoff = JSON.parse(sessionStorage.getItem("rb_jd_handoff") ?? "null");
    expect(handoff?.jd).toBe(DESCRIPTION);
    expect(handoff?.resumeText).toBe(RESUME.trim());
  });

  it("Tailor my résumé for this, signed out: the sign-in, with the click kept for the board to finish", async () => {
    sessionStorage.setItem("rb_board_resume", RESUME);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Check fit: Analyst 1" }, SLOW));
    const dialog = await screen.findByRole("dialog", { name: "Your fit for this job" }, SLOW);
    fireEvent.click(await within(dialog).findByRole("button", { name: "Tailor my résumé for this" }, SLOW));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/auth"), SLOW);
    const kept = JSON.parse(localStorage.getItem("rb_board_pending_action") ?? "null");
    expect(kept).toMatchObject({ kind: "prepare", jobId: "workday:acme:1001", tailor: true, path: "/jobs" });
  });
});
