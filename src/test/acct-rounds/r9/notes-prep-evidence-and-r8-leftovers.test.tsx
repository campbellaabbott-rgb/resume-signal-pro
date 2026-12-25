/**
 * ACCT ROUND 9: NOTES ON A TRACKER ROW (U10), THE RÉSUMÉ LINE UNDER EACH
 * INTERVIEW QUESTION (T14), AND FOUR SMALL ONES FROM ROUND 8 (r8 #14-#17).
 *
 * BEFORE. A tracker row had nowhere to keep the recruiter's name or the next
 * step. The prep sheet's questions stood alone; the résumé line that answers
 * each sat in the requirements list above. Unpinning a scan was one tap with
 * no Undo, and pinning one dropped a pasted résumé the same way. Saving an
 * edit of a scan's text said only "Saved", though the scan stopped being what
 * matching reads. A quiet Applied row said "Follow-up due" and "quiet for N
 * days" one line apart. An empty mt-6 box sat under Applications.
 * NOW. Details holds "Your notes", saved as you type and on blur with a
 * "Saved" line, kept on reload (the row read), and absent, with no write,
 * until the notes column exists. Each question carries "Start from your
 * résumé: …" where the sheet found a line. Pin and unpin carry Undo; saving
 * over a scan says so and can be undone. The nudge alone says the follow-up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET } from "../../helpers/mount-budget";

type Row = Record<string, unknown>;
type Op = "select" | "update" | "insert" | "upsert" | "delete";

const world = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  reads: [] as Array<{ table: string }>,
  fail: [] as Array<{ table: string; op: string; code?: string }>,
  toasts: { error: [] as string[], success: [] as string[] },
  inserts: 0,
  inserted: null as Row | null,
  fit: null as null | Promise<unknown>,
  posting: null as string | null,
  noRow: [] as string[],
  pinFails: false,
  accountDown: false,
  updated: [] as Array<{ table: string; patch: Row; hit: number }>,
  upserts: [] as Row[],
  lifecycle: null as unknown,
  toastOpts: [] as Array<{ msg: string; opts?: { action?: { label: string; onClick: () => void } } }>,
  plain: [] as Array<{ msg: string; opts?: { action?: { label: string; onClick: () => void } } }>,
}));

vi.mock("sonner", () => ({
  toast: Object.assign((m: string, opts?: { action?: { label: string; onClick: () => void } }) => { world.plain.push({ msg: m, opts }); }, {
    error: (m: string) => { world.toasts.error.push(m); },
    info: (m: string) => { world.toasts.success.push(m); },
    success: (m: string, opts?: { action?: { label: string; onClick: () => void } }) => { world.toasts.success.push(m); world.toastOpts.push({ msg: m, opts }); },
  }),
}));
vi.mock("@/integrations/supabase/client", () => {
  const query = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op: Op = "select";
    let written: Row | null = null; let patch: Row | null = null;
    let limit = Infinity; let from = 0; let to = Infinity; let count = false;
    const refused = () => world.fail.find((f) => f.table === table && f.op === op);
    const rows = () => [...(world.db[table] ?? [])].filter((r) => filters.every((f) => f(r)));
    const run = () => {
      const f = refused();
      if (f) return { data: null, error: { code: f.code ?? "42501", message: "refused" }, count: null };
      if (op === "update" && world.noRow.includes(table)) return { data: [], error: null };
      if (op === "update") {
        const hit = rows();
        world.updated.push({ table, patch: patch!, hit: hit.length });
        return { data: hit.map((r) => ({ ...r, ...patch })), error: null };
      }
      if (op !== "select") return { data: written ? [written] : [], error: null };
      world.reads.push({ table });
      const all = rows();
      return { data: all.slice(from, Math.min(to + 1, from + limit)), error: null, count: count ? all.length : null };
    };
    const impl: Record<string, (...a: unknown[]) => unknown> = {
      select: (_c?: unknown, o?: unknown) => { if ((o as { count?: string } | undefined)?.count) count = true; return chain; },
      eq: (c, v) => { filters.push((r) => !((c as string) in r) || r[c as string] === v); return chain; },
      neq: (c, v) => { filters.push((r) => r[c as string] !== v); return chain; },
      limit: (n) => { limit = n as number; return chain; },
      range: (a, b) => { from = a as number; to = b as number; return chain; },
      update: (r) => { op = "update"; patch = r as Row; return chain; },
      insert: (r) => { op = "insert"; world.inserts++; world.inserted = r as Row; written = { id: "app-new", status: "applied", applied_at: "2026-12-19", ...(r as Row) }; return chain; },
      upsert: (r) => { op = "upsert"; world.upserts.push(r as Row); written = {}; return chain; },
      delete: () => { op = "delete"; written = { id: "x" }; return chain; },
      maybeSingle: async () => { if (table === "user_scans" && world.pinFails) return { data: null, error: { code: "57014" } }; const r = run(); return { ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data }; },
      single: async () => { const r = run(); return { ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data }; },
    };
    const chain: Record<string, unknown> = new Proxy({}, {
      get: (_t, p) => {
        if (p === "then") return (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad);
        if (typeof p === "string" && p in impl) return impl[p];
        return () => chain;
      },
    });
    return chain;
  };
  return {
    supabase: {
      from: (t: string) => query(t),
      rpc: async (fn: string) => ({ data: fn === "get_application_lifecycle" ? world.lifecycle : null, error: null }),
      functions: {
        invoke: async (fn: string) => (fn === "get-account-data"
        ? world.accountDown ? { data: null, error: { message: "down" } } : { data: { credits: 0, purchases: [], passes: [], orders: [], mailboxProven: true }, error: null }
          : fn === "application-fit" && world.fit ? world.fit
          : { data: null, error: null }),
      },
      auth: { getSession: async () => ({ data: { session: null }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    },
  };
});
const auth = vi.hoisted(() => ({
  session: { access_token: "jwt", user: { id: "u1" } } as { access_token: string; user: { id: string } },
  user: { id: "u1", email: "u@example.com", created_at: "2026-01-05T10:00:00Z" },
  loading: false,
  signOut: async () => undefined,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ ...auth }) }));
vi.mock("@/lib/job-link", async (orig) => ({
  ...(await orig<typeof import("@/lib/job-link")>()),
  readJobLink: async () => ({ company: "Acme", role: "Analyst", jobId: "greenhouse:acme:77", location: null, posting: world.posting }),
}));
vi.mock("@/hooks/use-pro-subscription", () => ({ useProSubscription: () => ({ pro: { active: false } }) }));
vi.mock("@/pages/Jobs", async () => ({
  FILL_RATE_MIN_TRACKING_DAYS: (await import("@/lib/hiring-record-gate")).FILL_RATE_MIN_TRACKING_DAYS,
  gatedVerdict: () => "unknown", growthVerdict: () => "unknown", activelyHiringVerdict: () => "unknown",
}));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/ProSubscriptionCard", () => ({ ProSubscriptionCard: () => null }));
vi.mock("@/components/account/ApplyCopilotPanel", () => ({ ApplyCopilotPanel: () => null }));
const JFY_JOB = { jobId: "greenhouse:newco:9", company: "NewCo", title: "Data Analyst", applyUrl: "https://newco.example/jobs/9", location: "Leeds" };
vi.mock("@/components/account/JobsForYouCard", () => ({
  JobsForYouCard: ({ onApplyOpen }: { onApplyOpen?: (j: unknown) => void }) => (
    <section id="jobs-for-you"><a href={JFY_JOB.applyUrl} target="_blank" rel="noreferrer" onClick={(e) => { e.preventDefault(); onApplyOpen?.(JFY_JOB); }}>Open NewCo</a></section>
  ),
}));
vi.mock("@/components/account/MorningQueuePanel", () => ({ MorningQueuePanel: () => null }));
vi.mock("@/components/account/WithdrawalPanel", () => ({ WithdrawalPanel: () => null }));
vi.mock("@/components/account/ClosedReplacementsPanel", () => ({ ClosedReplacementsPanel: () => null }));
vi.mock("@/components/account/LocalHistoryOffer", () => ({ LocalHistoryOffer: () => null }));
vi.mock("@/components/account/SecurityCard", () => ({ SecurityCard: () => null }));

import Account from "@/pages/Account";
import { RowNotes, NOTES_DEBOUNCE_MS, NOTES_MAX } from "@/components/account/RowNotes";
import { questionEvidence } from "@/components/account-tools/InterviewPrepPanel";
import type { PrepItem } from "@/lib/interview-prep";

vi.setConfig(MOUNT_TEST_BUDGET);

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const DAY = 86_400_000;
const SAVED_8 = {
  id: "app-1", company: "Acme", role: "Analyst", status: "saved", scan_id: null, scan_score: null,
  created_at: new Date(Date.now() - 8 * DAY).toISOString(), status_changed_at: new Date(Date.now() - 8 * DAY).toISOString(),
  applied_at: ymd(new Date(Date.now() - 8 * DAY)), job_id: "greenhouse:acme:1", apply_url: "https://acme.example/jobs/1", posting_closed_at: null,
};
const APPLIED_10 = {
  id: "app-2", company: "Beta", role: "Engineer", status: "applied", scan_id: null, scan_score: null, fit_pct: 25,
  created_at: new Date(Date.now() - 12 * DAY).toISOString(), status_changed_at: new Date(Date.now() - 10 * DAY).toISOString(),
  applied_at: ymd(new Date(Date.now() - 10 * DAY)), job_id: "greenhouse:beta:2", apply_url: "https://beta.example/jobs/2", posting_closed_at: null,
};
const SCAN = { id: "s1", ats_score: 70, label: "Analyst CV", industry: "tech", created_at: "2026-12-01T00:00:00Z", resume_text: "Data analyst with SQL and Python. ".repeat(10) };
const PASTED = "Pasted résumé: product designer, Figma, research, prototyping, accessibility. ".repeat(4);
const settle = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const mount = async (path: string) => render(<MemoryRouter initialEntries={[path]}><Account /></MemoryRouter>);
const row = (id: string) => document.getElementById(`app-row-${id}`)!;
const chips = (id: string) => [...row(id).querySelectorAll("[data-row-chips] > li")].map((c) => c.textContent);

let vis: DocumentVisibilityState = "visible";
const leave = async () => { await act(async () => { vis = "hidden"; document.dispatchEvent(new Event("visibilitychange")); }); };
const prompt = () => document.querySelector<HTMLElement>('[data-testid="did-you-apply"]');

beforeEach(() => {
  Element.prototype.scrollIntoView = function () {};
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => { f(0); return 1; });
  window.scrollTo = (() => undefined) as typeof window.scrollTo;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => vis });
  vis = "visible";
  world.db = { user_scans: [SCAN], user_profiles: [], user_applications: [{ ...SAVED_8 }] };
  world.reads = []; world.fail = []; world.toasts = { error: [], success: [] }; world.inserts = 0; world.inserted = null; world.fit = null; world.noRow = []; world.pinFails = false; world.accountDown = false; world.posting = null; world.updated = []; world.toastOpts = []; world.plain = []; world.upserts = []; world.lifecycle = null;
  auth.session = { access_token: "jwt", user: { id: "u1" } };
  auth.user = { ...auth.user, id: "u1", email: "u@example.com" };
  localStorage.clear(); sessionStorage.clear();
  document.addEventListener("click", stopNav, true);
});
const stopNav = (e: Event) => { if ((e.target as Element | null)?.closest?.("a[target='_blank']")) e.preventDefault(); };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.removeEventListener("click", stopNav, true); });


import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const notesBox = (id: string) => row(id).querySelector<HTMLTextAreaElement>('[data-testid="row-notes"] textarea');
const notesUpdates = () => world.updated.filter((u) => u.table === "user_applications" && "notes" in u.patch);

describe("U10: private notes on a tracker row", () => {
  it("before the notes column exists the row shows no box and writes nothing", async () => {
    world.db.user_applications = [{ ...APPLIED_10 }];
    await mount("/account?view=applications");
    await settle();
    expect(row("app-2")).toBeTruthy();
    expect(row("app-2").querySelector('[data-testid="row-notes"]')).toBeNull();
    expect(notesUpdates()).toHaveLength(0);
  });

  it("with the column, saved notes come back in the box and the Details line says the row has notes", async () => {
    world.db.user_applications = [{ ...APPLIED_10, notes: "Recruiter: Jane. Next: send references." }];
    await mount("/account?view=applications");
    await settle();
    expect(notesBox("app-2")!.value).toBe("Recruiter: Jane. Next: send references.");
    expect(row("app-2").querySelector("[data-row-details] summary")!.textContent).toContain("your notes");
  });

  it("an empty box on a row with the column saves on blur, says Saved, and the page keeps the text", async () => {
    world.db.user_applications = [{ ...APPLIED_10, notes: null }];
    await mount("/account?view=applications");
    await settle();
    const box = notesBox("app-2")!;
    expect(box.value).toBe("");
    await act(async () => { fireEvent.change(box, { target: { value: "Called by Sam, 2nd round next week" } }); });
    await act(async () => { fireEvent.blur(box); });
    await settle();
    expect(notesUpdates()).toEqual([expect.objectContaining({ patch: { notes: "Called by Sam, 2nd round next week" }, hit: 1 })]);
    expect(row("app-2").querySelector('[data-notes-state="saved"]')?.textContent).toBe("Saved");
    expect(row("app-2").querySelector("[data-row-details] summary")!.textContent).toContain("your notes");
  });
});

describe("U10: the notes box on its own", () => {
  afterEach(() => { vi.useRealTimers(); });
  it("saves once, a moment after typing stops, and only what changed", async () => {
    vi.useFakeTimers();
    world.db.user_applications = [{ id: "a1", notes: "old" }];
    render(<RowNotes appId="a1" company="Acme" initial="old" />);
    const box = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(box.maxLength).toBe(NOTES_MAX);
    await act(async () => { fireEvent.change(box, { target: { value: "old, n" } }); });
    await act(async () => { fireEvent.change(box, { target: { value: "old, new" } }); });
    expect(notesUpdates()).toHaveLength(0);
    await act(async () => { await vi.advanceTimersByTimeAsync(NOTES_DEBOUNCE_MS + 10); });
    expect(notesUpdates().map((u) => u.patch)).toEqual([{ notes: "old, new" }]);
    await act(async () => { fireEvent.blur(box); await vi.advanceTimersByTimeAsync(10); });
    expect(notesUpdates(), "a blur with nothing new wrote again").toHaveLength(1);
    expect(screen.getByText("Saved")).toBeTruthy();
  });

  it("clearing the box saves null", async () => {
    world.db.user_applications = [{ id: "a1", notes: "x" }];
    render(<RowNotes appId="a1" company="Acme" initial="x" />);
    const box = screen.getByRole("textbox");
    await act(async () => { fireEvent.change(box, { target: { value: "  " } }); fireEvent.blur(box); });
    await settle();
    expect(notesUpdates().map((u) => u.patch)).toEqual([{ notes: null }]);
  });

  it("a refused write says so with Try again, which saves", async () => {
    world.db.user_applications = [{ id: "a1" }];
    world.fail = [{ table: "user_applications", op: "update" }];
    render(<RowNotes appId="a1" company="Acme" initial={null} />);
    const box = screen.getByRole("textbox");
    await act(async () => { fireEvent.change(box, { target: { value: "Ring back Friday" } }); fireEvent.blur(box); });
    await settle();
    expect(screen.getByText("Couldn't save your notes.")).toBeTruthy();
    world.fail = [];
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try again" })); });
    await settle();
    expect(screen.getByText("Saved")).toBeTruthy();
  });

  it("a server without the column hides the box instead of showing an error", async () => {
    world.db.user_applications = [{ id: "a1" }];
    world.fail = [{ table: "user_applications", op: "update", code: "PGRST204" }];
    render(<RowNotes appId="a1" company="Acme" initial={null} />);
    const box = screen.getByRole("textbox");
    await act(async () => { fireEvent.change(box, { target: { value: "x" } }); fireEvent.blur(box); });
    await settle();
    expect(screen.queryByTestId("row-notes")).toBeNull();
    expect(screen.queryByText("Couldn't save your notes.")).toBeNull();
  });
});

describe("U10: the migration", () => {
  const sql = readFileSync(resolve(__dirname, "../../../../supabase/migrations/20261225100000_a_tracker_row_keeps_its_owners_notes.sql"), "utf8");
  const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("adds one nullable text column bounded at the box's own length, and grants nothing", () => {
    expect(sql.split("\n")[0]).toMatch(/^-- lovable-cron-fallback-reviewed: no cron;/);
    expect(code).toMatch(/ADD COLUMN IF NOT EXISTS notes text;/);
    expect(code).toContain(`char_length(notes) <= ${NOTES_MAX}`);
    expect(code).not.toMatch(/\bGRANT\b/i);
    expect(code).toMatch(/REVOKE ALL ON TABLE public\.user_applications FROM PUBLIC, anon;/);
    expect(code).not.toMatch(/CREATE (OR REPLACE )?FUNCTION|CREATE POLICY|cron\./i);
  });
});

describe("T14: the résumé line under each interview question", () => {
  const item = (p: Partial<PrepItem>): PrepItem => ({ kind: "must", text: "", terms: [], evidence: null, missingTerms: [], ...p });
  const must = [
    item({ text: "SQL and dashboards", terms: ["sql"], evidence: "Built SQL dashboards for 40 stores" }),
    item({ text: "Python and Airflow", terms: ["python", "airflow"], evidence: "Python ETL jobs", missingTerms: ["airflow"] }),
    item({ text: "Kubernetes", terms: ["kubernetes"], missingTerms: ["kubernetes"] }),
  ];
  const nice = [item({ kind: "nice", text: "Tableau", terms: ["tableau"], evidence: "Tableau reports for finance" })];
  it.each([
    [{ kind: "evidence", topic: "sql" }, "Built SQL dashboards for 40 stores"],
    [{ kind: "depth", topic: "python" }, "Python ETL jobs"],
    [{ kind: "gap", topic: "airflow" }, "Python ETL jobs"],
    [{ kind: "nice", topic: "tableau" }, "Tableau reports for finance"],
    [{ kind: "gap", topic: "kubernetes" }, null],
    [{ kind: "years", topic: "", years: 5 }, null],
    [{ kind: "why", topic: "" }, null],
  ] as const)("%o → %s", (q, want) => {
    expect(questionEvidence(q as never, { must, nice })).toBe(want);
  });
  it("the panel puts the line under the question and in the copied sheet", () => {
    const panel = readFileSync(resolve(__dirname, "../../../components/account-tools/InterviewPrepPanel.tsx"), "utf8");
    expect(panel.match(/questionEvidence\(q, m(odel)?\)/g)?.length).toBe(2);
    expect(panel).toContain("data-prep-start-from");
  });
});

describe("r8 #15-#17 and #14", () => {
  it("a quiet Applied row says the follow-up once, in the nudge with its days, not again as a chip", async () => {
    world.db.user_applications = [{ ...APPLIED_10 }];
    await mount("/account?view=applications");
    await settle();
    expect(chips("app-2")).not.toContain("Follow-up due");
    expect(row("app-2").querySelector('[data-testid="follow-up-nudge"]')!.textContent).toMatch(/quiet for \d+ days/);
  });

  it("the empty slot under Applications takes no room", async () => {
    await mount("/account?view=applications");
    await settle();
    const slot = document.querySelector("[data-apply-queue-slot]");
    expect(slot, "the slot is gone or unmarked").not.toBeNull();
    expect(slot!.className).toContain("empty:hidden");
    expect(slot!.childElementCount).toBe(0);
  });

  const SCAN2 = { ...SCAN, id: "s2", label: "Older CV", created_at: "2026-11-01T00:00:00Z", resume_text: "Older résumé with Excel and reporting. ".repeat(10) };
  it("unpinning from the scan history has Undo, which pins it again", async () => {
    world.db.user_scans = [SCAN, SCAN2];
    world.db.user_profiles = [{ user_id: "u1", matching_resume_text: null, matching_scan_id: "s2" }];
    await mount("/account?view=resume");
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "✓ matching" })); });
    await settle();
    expect(world.upserts[0]).toMatchObject({ matching_scan_id: null, matching_resume_text: null });
    const t = world.toastOpts.find((x) => x.msg === "Back to your latest scan.");
    expect(t?.opts?.action?.label).toBe("Undo");
    await act(async () => { t!.opts!.action!.onClick(); });
    await settle();
    expect(world.upserts[1]).toMatchObject({ matching_scan_id: "s2" });
  });

  it("pinning a scan over a pasted résumé has Undo, which puts the pasted text back", async () => {
    world.db.user_scans = [SCAN, SCAN2];
    world.db.user_profiles = [{ user_id: "u1", matching_resume_text: PASTED, matching_scan_id: null }];
    await mount("/account?view=resume");
    await settle();
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "pin for matching" })[0]); });
    await settle();
    const t = world.toastOpts.find((x) => x.msg.startsWith("Pinned:"));
    expect(t?.opts?.action?.label).toBe("Undo");
    await act(async () => { t!.opts!.action!.onClick(); });
    await settle();
    expect(world.upserts.at(-1)!.matching_resume_text).toBe(PASTED.slice(0, 50000));
  });

  it("saving an edit of the scan's text says the scan is replaced, with Undo", async () => {
    world.db.user_profiles = [{ user_id: "u1", matching_resume_text: null, matching_scan_id: null }];
    await mount("/account?view=resume");
    await settle();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "View or edit" })); });
    const box = screen.getByRole("textbox", { name: /Paste your résumé text here/ }) as HTMLTextAreaElement;
    expect(box.value).toBe(SCAN.resume_text);
    await act(async () => { fireEvent.change(box, { target: { value: `${SCAN.resume_text} Plus Looker.` } }); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Use this résumé for matching" })); });
    await settle();
    const t = world.toastOpts.find((x) => x.msg.startsWith("Saved. Matching now uses your edited text instead of the scan"));
    expect(t?.opts?.action?.label).toBe("Undo");
  });
});
