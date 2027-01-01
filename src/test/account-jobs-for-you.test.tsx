/**
 * JOBS FOR YOU ON /account (2026-12-19).
 *
 * Mounted with the database and the board faked: with no résumé the card asks
 * for one; with one it reads the occupation and place (fit-terms), lists the
 * board for them, scores the candidates in twenties, sorts by fit and shows
 * six; it says the board did not answer when it did not; Save to tracker
 * writes the row the board's own save writes; Email me saves the search with
 * the daily digest on, in the page's language; and the heading claims "for
 * you" only when the résumé's own occupation found the rows.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({
  invokes: [] as Array<{ fn: string; body: Record<string, unknown> }>,
  board: [] as Array<Record<string, unknown>>,
  inserts: [] as Array<{ table: string; row: Record<string, unknown> }>,
  updates: [] as Array<{ table: string; patch: Record<string, unknown> }>,
  listRows: [] as Array<Record<string, unknown>>,
  listTotal: 40 as number | null,
  boardDown: false,
  terms: ["Registered Nurse"] as string[],
  insertError: null as null | { code: string; message: string },
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    const q: Record<string, unknown> = {};
    let mode: "select" | "insert" | "update" = "select";
    q.select = () => q;
    q.order = () => q;
    q.limit = () => Promise.resolve({ data: table === "user_scans" ? [{ id: "scan-1", ats_score: 71 }] : [], error: null });
    q.insert = (row: Record<string, unknown>) => {
      mode = "insert";
      h.inserts.push({ table, row });
      if (table === "user_job_searches") return Promise.resolve({ data: null, error: h.insertError });
      return q;
    };
    q.maybeSingle = () => Promise.resolve(mode === "insert"
      ? (h.insertError ? { data: null, error: h.insertError } : { data: { id: "app-new", ...h.inserts[h.inserts.length - 1].row }, error: null })
      : { data: null, error: null });
    q.update = (patch: Record<string, unknown>) => { mode = "update"; h.updates.push({ table, patch }); return q; };
    q.eq = () => q;
    q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(res);
    return q;
  };
  return {
    supabase: {
      from,
      functions: {
        invoke: vi.fn(async (fn: string, { body }: { body: Record<string, unknown> }) => {
          h.invokes.push({ fn, body });
          if (fn === "job-fit" && body.action === "fit-terms") {
            return { data: { terms: h.terms, placeSearch: { kind: "near", label: "Chicago, IL", filter: { location: "Chicago", country: "US" }, wider: null }, years: 6 }, error: null };
          }
          if (fn === "job-fit" && body.action === "fit-batch") {
            const ids = body.ids as string[];
            return { data: { fits: Object.fromEntries(ids.map((id) => [id, Number(id.split(":")[2])])) }, error: null };
          }
          return { data: null, error: null };
        }),
      },
      auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    },
  };
});

vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => {
    h.board.push(body);
    if (h.boardDown) return { data: null, error: new Error("down") };
    if (body.action === "list") return { data: { jobs: h.listRows, total: h.listTotal }, error: null };
    if (body.action === "verify") return { data: { live: {} }, error: null };
    return { data: null, error: null };
  }),
}));

import { JobsForYouCard, postedDaysAgo } from "@/components/account/JobsForYouCard";

const RESUME = "Registered Nurse with six years in acute care at Northwestern Memorial, Chicago IL. ".repeat(3);
const row = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `greenhouse:acme:${n}`, company: `Acme ${n}`, title: `Nurse ${n}`, location: "Chicago, IL",
  applyUrl: `https://acme.example/${n}`, postedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), category: "healthcare", ...extra,
});

beforeEach(() => {
  h.invokes = []; h.board = []; h.inserts = []; h.updates = [];
  h.listRows = Array.from({ length: 25 }, (_, i) => row(i + 1));
  h.listTotal = 40; h.boardDown = false; h.terms = ["Registered Nurse"]; h.insertError = null;
  // The last visit's list is kept in localStorage now (acct round 3): each case starts as a first visit.
  sessionStorage.clear(); localStorage.clear();
});
afterEach(cleanup);

const mount = (props: Partial<Parameters<typeof JobsForYouCard>[0]> = {}) => render(
  <MemoryRouter>
    <JobsForYouCard userId="u1" resumeText={RESUME} industry="healthcare" trackedJobIds={new Set()} {...props} />
  </MemoryRouter>,
);

describe("with no résumé", () => {
  it("asks for one and calls nothing", () => {
    mount({ resumeText: null });
    expect(screen.getByText(/Add your résumé and we'll show live jobs/)).toBeTruthy();
    expect(screen.getByText("Add my résumé").getAttribute("href")).toBe("#matching-resume");
    expect(h.invokes).toEqual([]);
    expect(h.board).toEqual([]);
  });
});

describe("with a résumé", () => {
  it("lists the résumé's occupation in its place, scores in twenties, and shows the top six by fit", async () => {
    mount();
    expect(screen.getByText("Finding live jobs for your résumé…")).toBeTruthy();
    const rows = await screen.findByTestId("jobs-for-you-rows");
    const list = h.board.find((b) => b.action === "list")!;
    expect(list).toMatchObject({ action: "list", q: "Registered Nurse", location: "Chicago", country: "US", limit: 30 });
    const batches = h.invokes.filter((i) => i.body.action === "fit-batch").map((i) => (i.body.ids as string[]).length);
    expect(batches).toEqual([20, 5]);
    const titles = within(rows).getAllByRole("listitem").map((li) => li.querySelector("p")!.textContent);
    expect(titles).toEqual(["Nurse 25", "Nurse 24", "Nurse 23", "Nurse 22", "Nurse 21", "Nurse 20"]);
    expect(screen.getByText("Jobs for you")).toBeTruthy();
    expect(screen.getByText("Registered Nurse jobs near Chicago, IL, ranked by how well your résumé fits.")).toBeTruthy();
    expect(within(rows).getAllByText("Strong fit").length).toBe(6);
    // 20 is the bar for strong: a bare "20%" read as a bad score.
    expect(rows.textContent).not.toMatch(/\d ?%/);
    expect(within(rows).getAllByText(/posted 3d ago/).length).toBe(6);
    // The posting's own page, not the employer's link.
    expect(within(rows).getAllByText("Open")[0].closest("a")!.getAttribute("href")).toBe("/jobs/posting/greenhouse/acme/25");
    expect(screen.getByText("See all on the board").closest("a")!.getAttribute("href")).toBe("/jobs?q=Registered+Nurse&location=Chicago&country=US");
  });

  it("says when the board did not answer, and Try again asks again", async () => {
    h.boardDown = true;
    mount();
    expect(await screen.findByText("The job board didn't answer just now.")).toBeTruthy();
    h.boardDown = false;
    fireEvent.click(screen.getByText("Try again"));
    expect(await screen.findByTestId("jobs-for-you-rows")).toBeTruthy();
  });

  it("an empty board says so, with the board still one click away", async () => {
    h.listRows = []; h.listTotal = 0;
    mount({ industry: null });
    expect(await screen.findByText(/No live matches right now/)).toBeTruthy();
    expect(screen.getByText("See all on the board")).toBeTruthy();
  });

  it("does not claim 'for you' when no occupation could be read", async () => {
    h.terms = [];
    mount();
    expect(await screen.findByText("Jobs in your field")).toBeTruthy();
    expect(screen.getByText(/couldn't read a job title from your résumé/)).toBeTruthy();
    // The field's first title was searched, so the copy says the rows were not found by the résumé.
    expect(String(h.board.find((b) => b.action === "list")!.q ?? "")).not.toBe("");
    expect(screen.queryByText("Jobs for you")).toBeNull();
  });

  it("Save to tracker writes the board's tracker row, status saved, with the latest scan", async () => {
    const onTracked = vi.fn();
    mount({ onTracked });
    await screen.findByTestId("jobs-for-you-rows");
    fireEvent.click(screen.getByLabelText("Save Nurse 25 to your tracker"));
    await waitFor(() => expect(h.inserts.some((i) => i.table === "user_applications")).toBe(true));
    expect(h.inserts.find((i) => i.table === "user_applications")!.row).toEqual({
      user_id: "u1", company: "Acme 25", role: "Nurse 25", status: "saved",
      job_id: "greenhouse:acme:25", apply_url: "https://acme.example/25", location: "Chicago, IL",
      scan_id: "scan-1", scan_score: 71,
    });
    await waitFor(() => expect(onTracked).toHaveBeenCalledWith(expect.objectContaining({ id: "app-new", status: "saved" })));
    expect(await screen.findByLabelText("Nurse 25 is in your tracker")).toBeTruthy();
  });

  const titlesOf = () => within(screen.getByTestId("jobs-for-you-rows")).getAllByRole("listitem").map((li) => li.querySelector("p")!.textContent);
  const ids = (...n: number[]) => new Set(n.map((x) => `greenhouse:acme:${x}`));

  it("a posting already tracked is not suggested, and the next best match takes its place", async () => {
    mount({ trackedJobIds: ids(25, 22) });
    await screen.findByTestId("jobs-for-you-rows");
    expect(titlesOf()).toEqual(["Nurse 24", "Nurse 23", "Nurse 21", "Nurse 20", "Nurse 19", "Nurse 18"]);
    expect(h.board.filter((b) => b.action === "list")).toHaveLength(1);
  });

  it("one saved from the card stays put as In tracker, and is gone at the next load, filled from what was read", async () => {
    const props = { userId: "u1", resumeText: RESUME, industry: "healthcare" };
    const card = (t: Set<string>) => <MemoryRouter><JobsForYouCard {...props} trackedJobIds={t} /></MemoryRouter>;
    const view = render(card(new Set()));
    await screen.findByTestId("jobs-for-you-rows");
    fireEvent.click(screen.getByLabelText("Save Nurse 24 to your tracker"));
    await screen.findByLabelText("Nurse 24 is in your tracker");
    view.rerender(card(ids(24)));
    expect(titlesOf()).toEqual(["Nurse 25", "Nurse 24", "Nurse 23", "Nurse 22", "Nurse 21", "Nurse 20"]);
    view.unmount();
    const reads = h.board.length;
    render(card(ids(24)));
    await screen.findByTestId("jobs-for-you-rows");
    expect(titlesOf()).toEqual(["Nurse 25", "Nurse 23", "Nurse 22", "Nurse 21", "Nurse 20", "Nurse 19"]);
    expect(h.board.length, "the board was read again").toBe(reads);
  });

  it("when most of what was kept has since been tracked, the board is read again rather than showing a short list", async () => {
    const first = mount();
    await screen.findByTestId("jobs-for-you-rows");
    first.unmount();
    mount({ trackedJobIds: ids(25, 24, 23, 22, 21, 20, 19) });
    await screen.findByTestId("jobs-for-you-rows");
    expect(titlesOf()).toEqual(["Nurse 18", "Nurse 17", "Nurse 16", "Nurse 15", "Nurse 14", "Nurse 13"]);
  });

  it("every match tracked: one line says so, with the way to the board", async () => {
    h.listRows = [row(1), row(2)];
    mount({ trackedJobIds: ids(1, 2) });
    expect(await screen.findByText("The best matches right now are all in your tracker.")).toBeTruthy();
    expect(screen.getByText("See all on the board")).toBeTruthy();
    expect(screen.queryByText(/No live matches right now/)).toBeNull();
  });

  it("Email me saves this search with the daily digest on, in the page's language", async () => {
    mount();
    await screen.findByTestId("jobs-for-you-rows");
    fireEvent.click(screen.getByText("Email me new matches like these"));
    await waitFor(() => expect(h.inserts.some((i) => i.table === "user_job_searches")).toBe(true));
    expect(h.inserts.find((i) => i.table === "user_job_searches")!.row).toEqual({
      user_id: "u1",
      name: "Registered Nurse · Chicago · US",
      params: { q: "Registered Nurse", location: "Chicago", country: "US" },
      locale: "en",
      digest_opt_in: true,
      digest_cadence: "daily",
    });
    expect(await screen.findByText("Emailing you new matches daily")).toBeTruthy();
  });

  it("Email me on a search saved before switches its alert on instead", async () => {
    h.insertError = { code: "23505", message: "duplicate key" };
    mount();
    await screen.findByTestId("jobs-for-you-rows");
    fireEvent.click(screen.getByText("Email me new matches like these"));
    await waitFor(() => expect(h.updates.some((u) => u.table === "user_job_searches")).toBe(true));
    expect(h.updates.find((u) => u.table === "user_job_searches")!.patch).toEqual({ digest_opt_in: true, digest_cadence: "daily", locale: "en" });
  });

  it("a second mount in the same tab reads the kept result and spends no scoring", async () => {
    const first = mount();
    await screen.findByTestId("jobs-for-you-rows");
    first.unmount();
    h.invokes = [];
    mount();
    expect(await screen.findByTestId("jobs-for-you-rows")).toBeTruthy();
    expect(h.invokes).toEqual([]);
  });
});

describe("posted age", () => {
  it("is the employer's date in whole days, and nothing without one", () => {
    const now = Date.parse("2026-12-19T12:00:00Z");
    expect(postedDaysAgo("2026-12-19T01:00:00Z", now)).toBe(0);
    expect(postedDaysAgo("2026-12-10T12:00:00Z", now)).toBe(9);
    expect(postedDaysAgo(null, now)).toBeNull();
    expect(postedDaysAgo("2026-12-25T00:00:00Z", now)).toBeNull();
  });
});
