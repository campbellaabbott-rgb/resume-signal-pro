/**
 * THE ACCOUNT PAGE'S NEW JOB LOOP, DEBUGGED (2026-12-19).
 *
 * WHAT WAS WRONG, and what holds now, with the database and the board faked:
 *
 *  1. "Email me new matches like these" on a name another search already held
 *     switched on THAT search's mail (the board's NB-4 / BOARD-05 rule was not
 *     followed). Now the other row is left alone and this search is saved as
 *     "name (2)", or its alert goes on the numbered row that holds it.
 *  2. A successful alert says so to the page (SEARCHES_CHANGED_EVENT), so the
 *     Saved searches card the toast names lists it without a reload.
 *  3. A tracker save read the whole résumé text of the latest scan for
 *     nothing: it reads only the id and score the row carries.
 *  4. When the title search was thin and the field's list took over, the
 *     card's "N live" was still the title search's count, and a field list
 *     that failed threw away the title rows already found.
 *  5. "Emailing you new matches daily" stayed on after the résumé changed and
 *     the card showed another search with no alert.
 *  6. The follow-up draft dated the application by the last stage change, not
 *     the day the person applied; a browser with no clipboard threw.
 *  7. A refused save of the résumé read from a file dropped the checked text.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  searches: [] as Array<{ name: string; params: Record<string, unknown> }>,
  inserts: [] as Array<{ table: string; row: Row }>,
  updates: [] as Array<{ table: string; patch: Row; eqs: Array<[string, unknown]> }>,
  selects: [] as Array<{ table: string; cols: string }>,
  listByCategory: [] as Row[],
  listByTitle: [] as Row[],
  titleTotal: 3 as number | null,
  categoryTotal: 900 as number | null,
  categoryDown: false,
  terms: ["Registered Nurse"] as string[],
  toasts: { error: [] as string[], success: [] as string[] },
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn((m: string) => { h.toasts.success.push(m); }),
    error: vi.fn((m: string) => { h.toasts.error.push(m); }),
  }),
}));

vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    const eqs: Array<[string, unknown]> = [];
    let mode: "select" | "insert" | "update" = "select";
    let patch: Row | null = null;
    const q: Record<string, unknown> = {};
    q.select = (cols?: string) => { if (mode === "select") h.selects.push({ table, cols: String(cols ?? "") }); return q; };
    q.order = () => q;
    q.limit = () => Promise.resolve({ data: table === "user_scans" ? [{ id: "scan-1", ats_score: 71 }] : [], error: null });
    q.eq = (c: string, v: unknown) => { eqs.push([c, v]); return q; };
    q.insert = (row: Row) => {
      mode = "insert";
      h.inserts.push({ table, row });
      if (table === "user_job_searches") {
        const taken = h.searches.some((s) => s.name === row.name);
        if (!taken) h.searches.push({ name: String(row.name), params: row.params as Record<string, unknown> });
        return Promise.resolve({ data: null, error: taken ? { code: "23505", message: "duplicate key" } : null });
      }
      return q;
    };
    q.update = (p: Row) => { mode = "update"; patch = p; return q; };
    q.maybeSingle = () => {
      if (mode === "insert") return Promise.resolve({ data: { id: "app-new", ...h.inserts[h.inserts.length - 1].row }, error: null });
      if (table === "user_job_searches") {
        const name = eqs.find(([c]) => c === "name")?.[1];
        const hit = h.searches.find((s) => s.name === name);
        return Promise.resolve({ data: hit ? { params: hit.params } : null, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    };
    q.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => {
      if (mode === "update" && patch) h.updates.push({ table, patch, eqs: [...eqs] });
      return Promise.resolve({ data: null, error: null }).then(ok, bad);
    };
    return q;
  };
  return {
    supabase: {
      from,
      functions: {
        invoke: vi.fn(async (fn: string, { body }: { body: Row }) => {
          if (fn === "job-fit" && body.action === "fit-terms") {
            return { data: { terms: h.terms, placeSearch: { kind: "near", label: "Chicago, IL", filter: { location: "Chicago", country: "US" }, wider: null }, years: 6 }, error: null };
          }
          if (fn === "job-fit" && body.action === "fit-batch") {
            return { data: { fits: Object.fromEntries((body.ids as string[]).map((id) => [id, 25])) }, error: null };
          }
          return { data: null, error: null };
        }),
      },
      auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    },
  };
});

vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Row }) => {
    if (body.action === "list" && body.category) {
      if (h.categoryDown) throw new Error("down");
      return { data: { jobs: h.listByCategory, total: h.categoryTotal }, error: null };
    }
    if (body.action === "list") return { data: { jobs: h.listByTitle, total: h.titleTotal }, error: null };
    if (body.action === "verify") return { data: { live: {} }, error: null };
    return { data: null, error: null };
  }),
}));

import { saveJobToTracker, saveSearchWithAlert, SEARCHES_CHANGED_EVENT } from "@/lib/account-job-actions";
import { findResumeMatches } from "@/lib/resume-matches";
import { JobsForYouCard } from "@/components/account/JobsForYouCard";
import { FollowUpNudge } from "@/components/account/FollowUpNudge";
import { ResumeFileImport } from "@/components/account/ResumeFileImport";

const RESUME = "Registered Nurse with six years in acute care at Northwestern Memorial, Chicago IL. ".repeat(3);
const job = (src: string, n: number) => ({
  id: `greenhouse:${src}:${n}`, company: `${src} ${n}`, title: `Nurse ${n}`, location: "Chicago, IL",
  applyUrl: `https://${src}.example/${n}`, postedAt: null, category: "healthcare",
});

beforeEach(() => {
  h.searches = []; h.inserts = []; h.updates = []; h.selects = [];
  h.listByTitle = [job("title", 1), job("title", 2), job("title", 3)];
  h.listByCategory = Array.from({ length: 12 }, (_, i) => job("field", i + 1));
  h.titleTotal = 3; h.categoryTotal = 900; h.categoryDown = false;
  h.terms = ["Registered Nurse"];
  h.toasts = { error: [], success: [] };
  sessionStorage.clear();
});
afterEach(cleanup);

const PARAMS = { q: "Registered Nurse", location: "Chicago", country: "US" };
const NAME = "Registered Nurse · Chicago · US";

describe("1-2. Email me on a name another search holds", () => {
  it("leaves the other search's mail alone and saves this one beside it", async () => {
    h.searches = [{ name: NAME, params: { q: "Registered Nurse", location: "Chicago", country: "US", salaryFloor: 90000 } }];
    const heard = vi.fn();
    window.addEventListener(SEARCHES_CHANGED_EVENT, heard);
    const out = await saveSearchWithAlert("u1", PARAMS, "en");
    window.removeEventListener(SEARCHES_CHANGED_EVENT, heard);
    expect(out).toBe("created");
    expect(h.updates.filter((u) => u.table === "user_job_searches")).toEqual([]);
    expect(h.inserts.filter((i) => i.table === "user_job_searches").map((i) => i.row.name)).toEqual([NAME, `${NAME} (2)`]);
    expect(h.searches.find((s) => s.name === `${NAME} (2)`)!.params).toEqual(PARAMS);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("switches the alert on where this very search is already saved, numbered or not", async () => {
    h.searches = [{ name: NAME, params: { ...PARAMS } }];
    expect(await saveSearchWithAlert("u1", PARAMS, "en")).toBe("alertOn");
    expect(h.updates.map((u) => u.eqs.find(([c]) => c === "name")?.[1])).toEqual([NAME]);

    h.updates = [];
    h.searches = [{ name: NAME, params: { q: "Registered Nurse", location: "Chicago", country: "US", remote: true } }, { name: `${NAME} (2)`, params: { ...PARAMS } }];
    expect(await saveSearchWithAlert("u1", PARAMS, "en")).toBe("alertOn");
    expect(h.updates.map((u) => u.eqs.find(([c]) => c === "name")?.[1])).toEqual([`${NAME} (2)`]);
    expect(h.updates[0].patch).toEqual({ digest_opt_in: true, digest_cadence: "daily", locale: "en" });
  });

  it("with every numbered name another search's, nothing is switched on and it says failed", async () => {
    const other = { q: "Registered Nurse", location: "Chicago", country: "US", remote: true };
    h.searches = [NAME, ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${NAME} (${n})`)].map((name) => ({ name, params: other }));
    const heard = vi.fn();
    window.addEventListener(SEARCHES_CHANGED_EVENT, heard);
    expect(await saveSearchWithAlert("u1", PARAMS, "en")).toBe("failed");
    window.removeEventListener(SEARCHES_CHANGED_EVENT, heard);
    expect(h.updates).toEqual([]);
    expect(heard).not.toHaveBeenCalled();
  });
});

describe("3. a tracker save", () => {
  it("reads the latest scan's id and score, not its résumé text", async () => {
    await saveJobToTracker("u1", { id: "greenhouse:acme:1", company: "Acme", title: "Nurse", applyUrl: "https://a.example", location: null });
    const scanRead = h.selects.find((s) => s.table === "user_scans")!;
    expect(scanRead.cols).not.toContain("resume_text");
    expect(h.inserts.find((i) => i.table === "user_applications")!.row).toMatchObject({ scan_id: "scan-1", scan_score: 71 });
  });
});

describe("4. the field's list taking over", () => {
  it("brings its own count and link with its rows", async () => {
    h.terms = [];
    const r = await findResumeMatches(RESUME, "healthcare");
    expect(r.search).toMatchObject({ category: "healthcare" });
    expect(r.matches[0].company).toMatch(/^field /);
    expect(r.boardTotal).toBe(900);
  });

  it("a field list that fails keeps the rows the title search found", async () => {
    h.terms = [];
    h.categoryDown = true;
    const r = await findResumeMatches(RESUME, "healthcare");
    expect(r.matches.map((m) => m.company).sort()).toEqual(["title 1", "title 2", "title 3"]);
    expect(r.boardTotal).toBe(3);
    expect(r.search).not.toHaveProperty("category");
  });
});

describe("5. the alert button speaks for the search on screen", () => {
  it("goes back to Email me when another résumé brings another search", async () => {
    h.listByTitle = Array.from({ length: 8 }, (_, i) => job("title", i + 1));
    h.titleTotal = 8;
    const view = render(<MemoryRouter><JobsForYouCard userId="u1" resumeText={RESUME} industry="healthcare" trackedJobIds={new Set()} /></MemoryRouter>);
    await screen.findByTestId("jobs-for-you-rows");
    fireEvent.click(screen.getByText("Email me new matches like these"));
    expect(await screen.findByText("Emailing you new matches daily")).toBeTruthy();
    h.terms = ["Charge Nurse"];
    view.rerender(<MemoryRouter><JobsForYouCard userId="u1" resumeText={`${RESUME} Charge nurse since 2024.`} industry="healthcare" trackedJobIds={new Set()} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText(/Charge Nurse jobs near Chicago/)).toBeTruthy());
    expect(screen.queryByText("Emailing you new matches daily")).toBeNull();
    expect(screen.getByText("Email me new matches like these")).toBeTruthy();
  });
});

describe("6. the follow-up draft", () => {
  const NOW = Date.parse("2026-12-19T12:00:00Z");
  const row = { id: "a1", company: "Acme", role: "Staff Nurse", status: "applied", applied_at: "2026-11-02", status_changed_at: "2026-12-05T09:00:00Z", followed_up_at: null };

  it("names the day the person applied, not the last stage change", () => {
    render(<FollowUpNudge app={row} onMarked={vi.fn()} now={NOW} />);
    fireEvent.click(screen.getByText("Follow up"));
    const box = screen.getByLabelText("Follow-up email draft for Acme") as HTMLTextAreaElement;
    expect(box.value).toContain("role on 2 Nov 2026");
    expect(box.value).not.toContain("5 Dec");
  });

  it("with no clipboard says to copy it by hand instead of throwing", () => {
    const had = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    try {
      render(<FollowUpNudge app={row} onMarked={vi.fn()} now={NOW} />);
      fireEvent.click(screen.getByText("Follow up"));
      expect(() => fireEvent.click(screen.getByText("Copy follow-up draft"))).not.toThrow();
      expect(h.toasts.error).toContain("Couldn't copy — select and copy manually.");
    } finally {
      if (had) Object.defineProperty(navigator, "clipboard", had); else delete (navigator as { clipboard?: unknown }).clipboard;
    }
  });
});

describe("7. a refused save of a résumé read from a file", () => {
  it("keeps the checked text on screen to try again", async () => {
    const TEXT = "Jane Doe, Registered Nurse. Six years in acute care, Chicago IL. Skills: triage, IV therapy, Epic charting, education.";
    const onUse = vi.fn(async () => false);
    render(<ResumeFileImport onUse={onUse} />);
    fireEvent.change(screen.getByTestId("resume-file-input"), { target: { files: [new File([TEXT], "jane.txt", { type: "text/plain" })] } });
    const box = await screen.findByLabelText("Text read from your résumé file") as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: `${TEXT} Fixed by hand.` } });
    fireEvent.click(screen.getByText("Use this résumé for matching"));
    await waitFor(() => expect(onUse).toHaveBeenCalled());
    expect((screen.getByLabelText("Text read from your résumé file") as HTMLTextAreaElement).value).toContain("Fixed by hand.");
  });
});
