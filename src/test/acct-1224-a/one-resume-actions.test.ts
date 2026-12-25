// @vitest-environment node
/**
 * ONE RÉSUMÉ EVERYWHERE, IN THE SAVE (acct 2026-12-24): a Jobs-for-you save
 * stamps the matching résumé's version, never just the newest scan; a pasted
 * résumé stamps none; and a row added by its link gets its fit by its id.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const w = vi.hoisted(() => ({
  db: {} as Record<string, Row[]>,
  inserted: [] as Row[],
  updates: [] as Array<{ patch: Row; filters: Array<[string, unknown]> }>,
  fit: { success: true, data: { pct: 42, missing: ["sql"] } } as unknown,
  fitBodies: [] as unknown[],
}));
vi.mock("@/integrations/supabase/client", () => {
  const q = (table: string) => {
    const filters: Array<[string, unknown, string]> = [];
    let op = "select"; let patch: Row = {};
    let order = false;
    const rows = () => (w.db[table] ?? []).filter((r) => filters.every(([c, v, k]) => (k === "notnull" ? r[c] != null : r[c] === v)));
    const run = () => {
      if (op === "insert") { w.inserted.push(patch); return { data: { id: "new", ...patch }, error: null }; }
      if (op === "update") { w.updates.push({ patch, filters: filters.map(([c, v]) => [c, v]) }); return { data: rows().map((r) => ({ id: r.id })), error: null }; }
      let r = rows();
      if (order) r = [...r].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      return { data: r, error: null };
    };
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: (c: string, v: unknown) => { filters.push([c, v, "eq"]); return chain; },
      not: (c: string) => { filters.push([c, null, "notnull"]); return chain; },
      order: () => { order = true; return chain; },
      limit: () => chain,
      insert: (r: Row) => { op = "insert"; patch = r; return chain; },
      update: (r: Row) => { op = "update"; patch = r; return chain; },
      maybeSingle: async () => { const r = run(); return { ...r, data: Array.isArray(r.data) ? r.data[0] ?? null : r.data }; },
      then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
    };
    return chain;
  };
  return { supabase: { from: q, functions: { invoke: async (_fn: string, o: { body: unknown }) => { w.fitBodies.push(o.body); return { data: w.fit, error: null }; } } } };
});
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: async () => ({ data: null, error: null }) }));

import { fitTrackedRow, matchingVersion, saveJobToTracker } from "@/lib/account-job-actions";

const JOB = { id: "greenhouse:acme:1", company: "Acme", title: "Analyst", applyUrl: "https://x", location: null };
const scans = [
  { id: "new-no-text", ats_score: 80, created_at: "2026-12-20", resume_text: null },
  { id: "mid", ats_score: 70, created_at: "2026-12-10", resume_text: "mid text" },
  { id: "old", ats_score: 60, created_at: "2026-11-01", resume_text: "old text" },
];
beforeEach(() => { w.db = { user_scans: scans, user_profiles: [] }; w.inserted = []; w.updates = []; w.fitBodies = []; w.fit = { success: true, data: { pct: 42, missing: ["sql"] } }; });

describe("matchingVersion", () => {
  it("pasted text: no version; pinned: that one; nothing chosen: the newest holding its text", () => {
    expect(matchingVersion({ scanId: null, text: "pasted" }, scans)).toBeNull();
    expect(matchingVersion({ scanId: "old", text: null }, scans)?.id).toBe("old");
    expect(matchingVersion({ scanId: "older", text: null }, scans, { id: "older", resume_text: "x" } as never)?.id).toBe("older");
    expect(matchingVersion({ scanId: null, text: null }, scans)?.id).toBe("mid");
    expect(matchingVersion({ scanId: null, text: null }, [scans[0]])?.id).toBe("new-no-text");
  });
});

describe("a Jobs-for-you save", () => {
  it("stamps the pinned scan, not the newest", async () => {
    w.db.user_profiles = [{ user_id: "u1", matching_scan_id: "old", matching_resume_text: null }];
    await saveJobToTracker("u1", JOB);
    expect(w.inserted[0]).toMatchObject({ scan_id: "old", scan_score: 60 });
  });
  it("stamps no version for a pasted résumé", async () => {
    w.db.user_profiles = [{ user_id: "u1", matching_scan_id: null, matching_resume_text: "pasted CV" }];
    await saveJobToTracker("u1", JOB);
    expect(w.inserted[0]).toMatchObject({ scan_id: null, scan_score: null });
  });
  it("with nothing chosen stamps the newest scan holding its text", async () => {
    await saveJobToTracker("u1", JOB);
    expect(w.inserted[0]).toMatchObject({ scan_id: "mid", scan_score: 70 });
  });
});

describe("fitTrackedRow", () => {
  const POSTING = "We need SQL, Python and dashboards. ".repeat(5);
  it("scores the posting against the résumé and writes the fit on that row", async () => {
    w.db.user_applications = [{ id: "row-9" }];
    expect(await fitTrackedRow("row-9", POSTING, "my CV")).toEqual({ fit_pct: 42, fit_missing: ["sql"] });
    expect(w.fitBodies).toEqual([{ jobPosting: POSTING, resumeText: "my CV" }]);
    expect(w.updates[0]).toEqual({ patch: { fit_pct: 42, fit_missing: ["sql"] }, filters: [["id", "row-9"]] });
  });
  it("asks nothing without a résumé or a real posting, and stores nothing when the check fails", async () => {
    expect(await fitTrackedRow("row-9", POSTING, null)).toBeNull();
    expect(await fitTrackedRow("row-9", "short", "cv")).toBeNull();
    expect(w.fitBodies).toEqual([]);
    w.fit = { success: false };
    expect(await fitTrackedRow("row-9", POSTING, "cv")).toBeNull();
    expect(w.updates).toEqual([]);
  });
});
