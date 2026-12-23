/**
 * THE JOB YOU CLICKED STAYS, AND THE TIER IS THE WAY IN (Check fit round 2).
 *
 * The whole board, mounted.
 *  - Adding a résumé in the fit panel used to run the résumé's search at once
 *    (retrieveForResume swaps in its role on a plain browse), so the card the
 *    reader had clicked left the page under the open panel. Now nothing
 *    behind the panel changes until it closes; then the search runs, and the
 *    posting they checked is first in the list while that search is on.
 *  - With "For you" on, a card shows its tier where "Check fit" was. The tier
 *    itself opens the same panel, with the answer the board already holds (no
 *    second call), so every card has a one-click way in.
 *  - "Tailor my résumé for this" never opens Prepare (whose answers panel
 *    starts a second AI draft): signed out it is the sign-in with the click
 *    kept, and the board finishes it as the tailored résumé alone.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null, signInWithGoogle: vi.fn(async () => ({ error: null })) }) }));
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
const row = (i: number, title = `Analyst ${i}`) => ({
  id: `greenhouse:acme:${1000 + i}`, token: "acme", company: "Acme", title,
  location: "Austin, Texas, United States", salary: null, applyUrl: `https://x/${i}`, source: "greenhouse",
  postedAt: new Date(Date.now() - 86400000).toISOString(), recheckedAt: new Date(Date.now() - 3600_000).toISOString(),
});
const calls = () => invoke.mock.calls.map(([fn, o]) => ({ fn: fn as string, body: ((o as { body?: Body } | undefined)?.body ?? {}) as Body }));
function Where() {
  const loc = useLocation();
  return <p data-testid="where">{loc.pathname}{loc.search}</p>;
}
function mount() {
  window.history.replaceState({}, "", "/jobs");
  render(
    <MemoryRouter initialEntries={["/jobs"]}>
      <Routes>
        <Route path="/jobs" element={<><Jobs /><Where /></>} />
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
      // The résumé's role: a plain browse becomes a search for it.
      if (b.action === "fit-terms") return { data: { terms: ["data scientist"], place: null, placeSearch: null, years: null }, error: null };
      const ids = (b.ids as string[]) ?? [];
      return { data: { fits: Object.fromEntries(ids.map((id) => [id, 24])), matched: Object.fromEntries(ids.map((id) => [id, ["sql", "tableau"]])), missing: Object.fromEntries(ids.map((id) => [id, ["dbt"]])) }, error: null };
    }
    if (fn !== "job-board") return { data: null, error: null };
    if (b.action === "list") {
      if (b.countOnly) return { data: { total: 2 }, error: null };
      if (b.facetCounts) return { data: { categories: {} }, error: null };
      // The résumé's search finds other postings, never the one clicked on the browse.
      const rows = String(b.q ?? "") === "data scientist" ? [row(7, "Data Scientist 7"), row(8, "Data Scientist 8")] : [row(0), row(1)];
      return { data: { jobs: rows, total: 2, totalAllCompanies: 2, companies: [], companiesCount: 0, categories: {}, failedSources: [], failedCount: 0, refreshedAt: null, hasMore: false }, error: null };
    }
    if (b.action === "facets") return { data: { categories: {}, sources: {} }, error: null };
    return { data: null, error: null };
  });
});

const titlesInOrder = () => screen.getAllByRole("listitem").map((li) => li.querySelector("h3, h2, [data-card-title]")?.textContent ?? li.textContent ?? "").filter((x) => /Analyst \d|Data Scientist \d/.test(x));

describe("adding a résumé in the panel never loses the job you clicked", () => {
  it("nothing behind the panel changes while it is open; on close the search runs and the checked job is first", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Check fit: Analyst 1" }, SLOW));
    const dialog = await screen.findByRole("dialog", { name: "Your fit for this job" }, SLOW);
    fireEvent.change(await within(dialog).findByLabelText("Your résumé text", undefined, SLOW), { target: { value: RESUME } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Score this job" }));
    await waitFor(() => expect(within(dialog).getByRole("status").textContent).toContain("Strong match"), SLOW);
    expect(dialog.textContent, "the note follows the buttons since round 5").toContain("Close this and every job on the board shows your fit");
    expect(calls().some((c) => c.fn === "job-fit" && c.body.action === "fit-terms"), "no search swap under the open panel").toBe(false);
    expect(screen.getAllByText("Analyst 1").length).toBeGreaterThan(0);

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(calls().some((c) => c.fn === "job-fit" && c.body.action === "fit-terms")).toBe(true), SLOW);
    await waitFor(() => expect(calls().some((c) => c.fn === "job-board" && c.body.action === "list" && c.body.q === "data scientist")).toBe(true), SLOW);
    await waitFor(() => expect(screen.getAllByText("Data Scientist 7").length).toBeGreaterThan(0), SLOW);
    const order = titlesInOrder();
    expect(order[0], order.join(" | ")).toContain("Analyst 1");
    expect(order.some((x) => x.includes("Analyst 0")), "the rest of the old page is gone, as the search says").toBe(false);
  });
});

describe("the tier opens the panel", () => {
  it("with For you on, a card's tier is a button that opens the answer the board holds, with no second call", async () => {
    sessionStorage.setItem("rb_board_resume", RESUME);
    mount();
    const chip = await screen.findByRole("button", { name: /^Strong match · Check fit: Data Scientist 7$/ }, SLOW);
    expect(screen.queryByRole("button", { name: "Check fit: Data Scientist 7" }), "the tier replaced the link").toBeNull();
    const batches = calls().filter((c) => c.fn === "job-fit" && c.body.action === "fit-batch").length;
    fireEvent.click(chip);
    const dialog = await screen.findByRole("dialog", { name: "Your fit for this job" }, SLOW);
    await waitFor(() => expect(within(dialog).getByRole("status").querySelector("[data-fit-tier]")?.getAttribute("title")).toMatch(/^Keyword fit score 24 out of 100:/), SLOW);
    expect(within(dialog).getByRole("status").textContent).toContain("dbt");
    expect(calls().filter((c) => c.fn === "job-fit" && c.body.action === "fit-batch").length, "the board's own answer, not a new call").toBe(batches);
  });
});

describe("Tailor is the tailored résumé alone", () => {
  it("signed out: the sign-in, with the click kept; the board finishes it with tailorOnly, never Prepare", async () => {
    sessionStorage.setItem("rb_board_resume", RESUME);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /^Strong match · Check fit: Data Scientist 7$/ }, SLOW));
    const dialog = await screen.findByRole("dialog", { name: "Your fit for this job" }, SLOW);
    fireEvent.click(await within(dialog).findByRole("button", { name: "Tailor my résumé for this" }, SLOW));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toMatch(/^\/auth\?next=%2Fjobs/), SLOW);
    expect(JSON.parse(localStorage.getItem("rb_board_pending_action") ?? "null")).toMatchObject({ kind: "prepare", jobId: "greenhouse:acme:1007", tailor: true });

    const jobs = readFileSync(resolve(__dirname, "../../pages/Jobs.tsx"), "utf8");
    expect(jobs).toContain("else if (preparing && kept.kind === \"prepare\" && kept.tailor === true) void tailorOnly(preparing);");
    const tailorOnly = jobs.slice(jobs.indexOf("const tailorOnly = async"), jobs.indexOf("const tailorFromFit"));
    expect(tailorOnly).toContain("await tailorForRole(target);");
    expect(tailorOnly, "no Prepare, so no answers draft").not.toMatch(/prepareApplication|setPrepareJob/);
  });
});
