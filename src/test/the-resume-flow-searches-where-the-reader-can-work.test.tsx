// THE RÉSUMÉ FLOW SEARCHES WHERE THE READER CAN WORK (match bench, 2026-12-19).
//
// The board's "jobs for my résumé" flow typed the résumé's title into the box
// and nothing else: 93.8% of its top-20 rows were in places the person cannot
// work (a Chicago accountant got New Zealand, Tokyo and Riyadh). fit-terms now
// answers the résumé header's place as a board filter; the page applies it as
// one visible, clearable chip when the reader chose no place of their own,
// widens the PLACE (never the occupation) when the pool is thin, leaves
// description-only filler out of the résumé's own search, and sinks postings
// whose title is out of reach for the résumé's years.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, waitFor, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET, SLOW } from "./helpers/mount-budget";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";

const invoke = vi.fn();
const toasts: Array<{ title?: unknown }> = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: () => stubTable(),
    rpc: async () => ({ data: [], error: null }),
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
vi.mock("@/hooks/use-toast", () => ({
  toast: (t: { title?: unknown }) => { toasts.push(t); return { id: "1", dismiss() {}, update() {} }; },
  useToast: () => ({ toast: () => ({}), dismiss() {}, toasts: [] }),
}));
function stubTable() {
  const th: Record<string, unknown> = {};
  const self = () => th;
  for (const k of ["select", "order", "eq", "not", "update", "insert", "in", "gte", "lte", "is"]) th[k] = self;
  th.limit = async () => ({ data: [] });
  th.maybeSingle = async () => ({ data: null });
  th.single = async () => ({ data: null });
  th.then = (ok: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(ok);
  return th;
}

import Jobs, { readerChosePlace, resumeFlowOrder, resumePlaceFrom, seniorityOff } from "@/pages/Jobs";
import { seniorityOff as cardSeniorityOff } from "@/components/LiveMatches";

vi.setConfig(MOUNT_TEST_BUDGET);

type Body = Record<string, unknown>;
const RESUME = "Staff accountant with three years of month-end close and reconciliations. ".repeat(10);
const NEAR_IL = {
  kind: "near", label: "Illinois", filter: { location: "Illinois", country: "US" },
  wider: { kind: "remote", label: "US", filter: { workMode: "remote", country: "US" } },
};
const REMOTE_US = { kind: "remote", label: "US", filter: { workMode: "remote", country: "US" }, wider: null };
const row = (i: number, title = `Accountant ${i}`, matchScope?: string) => ({
  id: `greenhouse:acme:${1000 + i}`, token: "acme", company: "Acme", title, category: "finance",
  location: "Chicago, IL", country: "US", salary: null, applyUrl: `https://x/${i}`, source: "greenhouse",
  postedAt: new Date(Date.now() - 86400000).toISOString(), recheckedAt: new Date(Date.now() - 3600_000).toISOString(),
  ...(matchScope ? { matchScope } : {}),
});
const listBodies = () => invoke.mock.calls
  .filter(([fn, o]) => fn === "job-board" && (o as { body?: Body })?.body?.action === "list" && !(o as { body?: Body }).body?.countOnly && !(o as { body?: Body }).body?.facetCounts)
  .map(([, o]) => (o as { body: Body }).body);

let fitTerms: Record<string, unknown> = {};
let total = 40;
let remoteTotal = 50;
/** Title matches per location, over the one number above. */
let totals: Record<string, number> = {};
const CHICAGO = { city: "Chicago", state: "IL", country: "US" };
beforeEach(() => {
  try { sessionStorage.clear(); localStorage.clear(); } catch { /* blocked */ }
  toasts.length = 0;
  invoke.mockReset();
  clearBoardBudgetRefusal();
  fitTerms = { terms: ["accountant"], placeSearch: NEAR_IL, years: 3 };
  total = 40;
  remoteTotal = 50;
  totals = {};
  invoke.mockImplementation(async (fn: string, o: { body?: Body } | undefined) => {
    const b = o?.body ?? {};
    if (fn === "job-fit" && b.action === "fit-terms") return { data: fitTerms, error: null };
    if (fn === "job-fit" && b.action === "fit-batch") {
      const ids = (b.ids as string[]) ?? [];
      return { data: { fits: Object.fromEntries(ids.map((id) => [id, 40])), missing: {}, matched: {} }, error: null };
    }
    if (fn !== "job-board") return { data: null, error: null };
    if (b.action === "list") {
      const here = totals[String(b.location ?? "")] ?? total;
      if (b.countOnly) return { data: { total: b.workMode === "remote" ? remoteTotal : here }, error: null };
      if (b.facetCounts) return { data: { categories: {} }, error: null };
      return { data: { jobs: [row(0), row(1), row(2)], total: b.workMode === "remote" ? remoteTotal : here, totalAllCompanies: total, companies: [], companiesCount: 0, categories: {}, failedSources: [], failedCount: 0, refreshedAt: null, hasMore: false }, error: null };
    }
    if (b.action === "facets") return { data: { categories: {}, sources: {} }, error: null };
    return { data: null, error: null };
  });
});

const dropResumeAt = async (url: string) => {
  window.history.replaceState({}, "", url);
  render(<MemoryRouter><Jobs /></MemoryRouter>);
  await waitFor(() => expect(document.querySelector('input[type="file"]')).not.toBeNull(), SLOW);
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File([RESUME], "cv.txt", { type: "text/plain" })] } });
  await waitFor(() => expect(invoke.mock.calls.some(([fn, o]) => fn === "job-fit" && (o as { body: Body }).body.action === "fit-batch")).toBe(true), SLOW);
  await act(async () => { await new Promise((r) => setTimeout(r, 150)); });
};
const chip = (text: string) => [...document.querySelectorAll("button")].find((b) => (b.textContent ?? "").includes(text));
const titles = () => toasts.map((t) => String(t.title ?? ""));

describe("the résumé's place reaches the search", () => {
  it("a Chicago résumé searches its title in Illinois, under a chip that says where the place came from", async () => {
    await dropResumeAt("/jobs");
    await waitFor(() => expect(listBodies().some((b) => b.q === "accountant" && b.location === "Illinois" && b.country === "US")).toBe(true), SLOW);
    await waitFor(() => expect(chip("Near Illinois (from your résumé)")).toBeTruthy(), SLOW);
  });

  it("clearing the chip clears the place it set", async () => {
    await dropResumeAt("/jobs");
    await waitFor(() => expect(chip("Near Illinois (from your résumé)")).toBeTruthy(), SLOW);
    fireEvent.click(chip("Near Illinois (from your résumé)")!);
    await waitFor(() => expect(listBodies().at(-1)?.location).toBeUndefined(), SLOW);
    expect(listBodies().at(-1)?.country).toBeUndefined();
    expect(chip("from your résumé")).toBeFalsy();
  });

  it("the reader's own place wins: a location link keeps its location and gets no résumé chip", async () => {
    await dropResumeAt("/jobs?location=Leeds");
    expect(listBodies().some((b) => b.location === "Illinois"), "the résumé's state replaced the reader's place").toBe(false);
    expect(listBodies().at(-1)?.location).toBe("Leeds");
    expect(chip("from your résumé")).toBeFalsy();
  });

  it("a remote seeker searches remote roles in their country", async () => {
    fitTerms = { terms: ["account executive"], placeSearch: REMOTE_US, years: 5 };
    await dropResumeAt("/jobs");
    await waitFor(() => expect(listBodies().some((b) => b.workMode === "remote" && b.country === "US" && !b.location)).toBe(true), SLOW);
    await waitFor(() => expect(chip("Remote in US (from your résumé)")).toBeTruthy(), SLOW);
  });

  it("a thin pool widens the place to remote in the same country, never the occupation", async () => {
    total = 3;
    await dropResumeAt("/jobs");
    await waitFor(() => expect(listBodies().some((b) => b.q === "accountant" && b.workMode === "remote" && b.country === "US" && !b.location)).toBe(true), SLOW);
    expect(listBodies().every((b) => !b.q || b.q === "accountant"), "the occupation changed").toBe(true);
    expect(titles()).toContain("Few openings near Illinois right now, so we widened to remote roles in US.");
  });

  it("a wider place with no more title matches is no widening: the state stays", async () => {
    total = 3;
    remoteTotal = 0;
    await dropResumeAt("/jobs");
    await waitFor(() => expect(invoke.mock.calls.some(([fn, o]) => fn === "job-board" && (o as { body: Body }).body.countOnly && (o as { body: Body }).body.workMode === "remote")).toBe(true), SLOW);
    await act(async () => { await new Promise((r) => setTimeout(r, 150)); });
    expect(listBodies().some((b) => b.workMode === "remote")).toBe(false);
    expect(chip("Near Illinois (from your résumé)")).toBeTruthy();
  });

  it("a résumé that names its city searches the city first, not the whole state", async () => {
    fitTerms = { ...fitTerms, place: CHICAGO };
    await dropResumeAt("/jobs");
    await waitFor(() => expect(listBodies().some((b) => b.q === "accountant" && b.location === "Chicago, IL" && b.country === "US")).toBe(true), SLOW);
    await waitFor(() => expect(chip("Near Chicago, IL (from your résumé)")).toBeTruthy(), SLOW);
    expect(listBodies().some((b) => b.location === "Illinois"), "forty in the city is not thin").toBe(false);
    expect(titles().some((x) => x.includes("widened"))).toBe(false);
  });

  it("a thin city widens to its state and says so; a state with enough stops there", async () => {
    fitTerms = { ...fitTerms, place: CHICAGO };
    totals = { "Chicago, IL": 3, Illinois: 25 };
    await dropResumeAt("/jobs");
    await waitFor(() => expect(chip("Near Illinois (from your résumé)")).toBeTruthy(), SLOW);
    expect(titles()).toContain("Few openings in Chicago, IL right now, so we widened to all of Illinois.");
    await act(async () => { await new Promise((r) => setTimeout(r, 150)); });
    expect(listBodies().some((b) => b.workMode === "remote")).toBe(false);
  });

  it("a thin city in a thin state goes on to remote", async () => {
    fitTerms = { ...fitTerms, place: CHICAGO };
    totals = { "Chicago, IL": 1, Illinois: 4 };
    await dropResumeAt("/jobs");
    await waitFor(() => expect(chip("Remote in US (from your résumé)")).toBeTruthy(), SLOW);
    expect(titles()).toContain("Few openings near Illinois right now, so we widened to remote roles in US.");
    expect(listBodies().every((b) => !b.q || b.q === "accountant")).toBe(true);
  });

  it("a state with no more than the city is skipped, and remote is asked from the city", async () => {
    fitTerms = { ...fitTerms, place: CHICAGO };
    totals = { "Chicago, IL": 3, Illinois: 3 };
    await dropResumeAt("/jobs");
    await waitFor(() => expect(titles()).toContain("Few openings near Chicago, IL right now, so we widened to remote roles in US."), SLOW);
    expect(listBodies().some((b) => b.location === "Illinois")).toBe(false);
  });

  it("positive control: a fit-terms answer with no place sends no place (the old bundle's answer)", async () => {
    fitTerms = { terms: ["accountant"] };
    await dropResumeAt("/jobs");
    await waitFor(() => expect(listBodies().some((b) => b.q === "accountant")).toBe(true), SLOW);
    expect(listBodies().some((b) => b.location || b.country || b.workMode)).toBe(false);
  });
});

describe("the pure parts", () => {
  it("a malformed placeSearch is no place, and a place always carries its country", () => {
    expect(resumePlaceFrom(null)).toBeNull();
    expect(resumePlaceFrom({ kind: "remote", label: "anywhere", filter: { workMode: "remote" } })).toBeNull();
    expect(resumePlaceFrom(NEAR_IL)).toEqual(NEAR_IL);
  });

  it("readerChosePlace: their location, country or remote is theirs; the résumé's applied place is not", () => {
    const off = { location: "", country: "", remoteOnly: false, workMode: "" };
    expect(readerChosePlace(off)).toBe(false);
    expect(readerChosePlace({ ...off, location: "Leeds" })).toBe(true);
    expect(readerChosePlace({ ...off, country: "GB" })).toBe(true);
    expect(readerChosePlace({ ...off, workMode: "remote" })).toBe(true);
    expect(readerChosePlace({ ...off, location: "Illinois", country: "US" }, { location: "Illinois", country: "US" })).toBe(false);
  });

  it("description-only rows leave the résumé's search unless they are all there is", () => {
    const list = [row(0), row(1, "Plasma Table Operator", "description"), row(2, "Accountant II", "title")];
    const out = resumeFlowOrder(list, {}, null);
    expect(out.list.map((j) => j.title)).toEqual(["Accountant 0", "Accountant II"]);
    expect(out.droppedDescriptionOnly).toBe(1);
    const only = [row(1, "Yard Staff", "description")];
    expect(resumeFlowOrder(only, {}, null).list).toHaveLength(1);
  });

  it("seniority reorders, never hides: a new grad's senior posting sinks below a lower-scored one in reach", () => {
    const list = [row(0, "Senior Software Engineer"), row(1, "Software Engineer")];
    const fits = { [list[0].id]: 50, [list[1].id]: 40 };
    expect(resumeFlowOrder(list, fits, 1).list.map((j) => j.title)).toEqual(["Software Engineer", "Senior Software Engineer"]);
    expect(resumeFlowOrder(list, fits, 8).list.map((j) => j.title)).toEqual(["Senior Software Engineer", "Software Engineer"]);
    expect(resumeFlowOrder(list, fits, null).list.map((j) => j.title), "unknown years move nothing").toEqual(["Senior Software Engineer", "Software Engineer"]);
    const interns = [row(2, "Software Engineering Intern"), row(3, "Backend Engineer")];
    const f2 = { [interns[0].id]: 60, [interns[1].id]: 45 };
    expect(resumeFlowOrder(interns, f2, 10).list.map((j) => j.title)).toEqual(["Backend Engineer", "Software Engineering Intern"]);
    expect(resumeFlowOrder(interns, f2, 10).list).toHaveLength(2);
    // The account's rule (lib/card-place outOfReach): a "II" is below a ten-year résumé.
    const grades = [{ id: "a", title: "Software Engineer II" }, { id: "b", title: "Software Engineer" }];
    expect(resumeFlowOrder(grades, { a: 60, b: 50 }, 10, "software engineer").list.map((j) => j.id)).toEqual(["b", "a"]);
  });

  it("a Staff Nurse is not senior and Data Entry is not a grade", () => {
    expect(seniorityOff("Staff Nurse - Med Surg", 1)).toBe(false);
    expect(seniorityOff("Staff Software Engineer", 1)).toBe(true);
    expect(seniorityOff("Data Entry Clerk", 10)).toBe(false);
    expect(seniorityOff("Entry-Level Accountant", 10)).toBe(true);
  });

  it("the board and the report card read seniority the same way", () => {
    const titles = ["Senior Accountant", "Staff Nurse", "Staff Data Scientist", "Accounting Intern", "New Grad RN", "Junior Developer",
      "Warehouse Supervisor", "Director of Nursing", "Apprentice Electrician", "Account Executive", "Entry Level Teller", "Data Entry Clerk", "Lead Teacher"];
    for (const y of [null, 0, 1, 2, 3, 4, 6, 12]) for (const t of titles) expect(cardSeniorityOff(t, y), `${t} @ ${y}`).toBe(seniorityOff(t, y));
  });
});
