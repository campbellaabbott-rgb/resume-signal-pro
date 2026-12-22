/**
 * "KEEP IT FOR NEXT TIME" (Check fit round 2, owner 2026-12-22: "make it as
 * easy as possible ... a couple of clicks").
 *
 * A résumé added in the fit panel lasted only for the tab, so every visit
 * began by asking for it again. After an answer the panel now offers one
 * choice, "Keep it for next time":
 *  - signed out, it is kept in this browser's local storage for the free
 *    report's 7 days (the site's one promise about a free résumé), said in
 *    those words, with "Forget it" one click away; the board's lookups find
 *    it on the next visit; past 7 days it is gone at the first read;
 *  - signed in, it is the account's matching résumé (the row Account.tsx and
 *    the morning queue write), which every device's board reads;
 *  - kept on the device, the panel offers Google sign-in to keep it on every
 *    device, with the Terms line in the same block;
 *  - /trust lists the copy with its clock.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const upserts: Array<Record<string, unknown>> = [];
let accountText: string | null = null;
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: vi.fn(async () => ({ data: null, error: null })) },
    from: () => {
      const q: Record<string, unknown> = {};
      for (const k of ["select", "eq", "not", "order"]) q[k] = () => q;
      q.maybeSingle = async () => ({ data: accountText ? { matching_resume_text: accountText, matching_scan_id: null } : null });
      q.limit = async () => ({ data: [] });
      q.upsert = async (row: Record<string, unknown>) => { upserts.push(row); accountText = row.matching_resume_text as string; return { error: null }; };
      return q;
    },
  },
}));

import { FitCheckPanel, type FitCheckPanelProps } from "@/components/jobs/fit/FitCheckPanel";
import {
  forgetKeptResume, heldBoardResume, keepOnDevice, KEPT_RESUME_DAYS, KEPT_RESUME_KEY, keptResume, lookupFitResume,
  stashFitReturn, takeFitReturn, type FitOutcome,
} from "@/components/jobs/fit/fit-check";
import { REPORT_CACHE_DAYS } from "@/lib/resume-retention";

const RESUME = "Jordan Rivera. Senior data analyst. SQL, Tableau, Python, Snowflake, forecasting, A/B testing. ".repeat(3).trim();
const JOB = { id: "greenhouse:acme:1", title: "Senior Data Analyst", company: "Acme" };
const SCORE: FitOutcome = { kind: "score", pct: 22, matched: ["sql", "tableau"], missing: ["dbt"] };

function panel(over: Partial<FitCheckPanelProps> = {}) {
  const props: FitCheckPanelProps = {
    job: JOB, onClose: vi.fn(), phone: false, findResume: vi.fn(async () => RESUME), onResumeAdded: vi.fn(),
    onTailor: vi.fn(), signedIn: false, onFullReport: vi.fn(async () => true), score: vi.fn(async () => SCORE), ...over,
  };
  render(<FitCheckPanel {...props} />);
  return props;
}

beforeEach(() => { sessionStorage.clear(); localStorage.clear(); upserts.length = 0; accountText = null; });
afterEach(() => cleanup());

describe("signed out: kept on this device, for the free report's 7 days", () => {
  it("one press keeps it, says where and for how long, and Forget it removes it", async () => {
    panel({ onGoogle: vi.fn() });
    const keep = await screen.findByRole("button", { name: "Keep it for next time" });
    expect(screen.getByText("Stays in this browser for 7 days. Forget it any time.")).toBeTruthy();
    expect(localStorage.getItem(KEPT_RESUME_KEY), "nothing is kept before the press").toBeNull();
    fireEvent.click(keep);
    expect(await screen.findByText(/Kept in this browser only, for 7 days\./)).toBeTruthy();
    expect(keptResume()).toBe(RESUME);
    fireEvent.click(screen.getByRole("button", { name: "Forget it" }));
    expect(localStorage.getItem(KEPT_RESUME_KEY)).toBeNull();
    expect(await screen.findByRole("button", { name: "Keep it for next time" })).toBeTruthy();
  });

  it("a résumé already kept says so instead of asking again", async () => {
    keepOnDevice(RESUME);
    panel();
    expect(await screen.findByText(/Kept in this browser only/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Keep it for next time" })).toBeNull();
  });

  it("kept, it offers Google for every device, the Terms line beside it, and hands the page the answer", async () => {
    keepOnDevice(RESUME);
    const onGoogle = vi.fn();
    panel({ onGoogle });
    const google = await screen.findByRole("button", { name: "Sign in with Google to keep it on every device" });
    expect(google.parentElement?.querySelector("[data-testid='purchase-terms']"), "the Terms line covers the press").toBeTruthy();
    fireEvent.click(google);
    expect(onGoogle).toHaveBeenCalledWith(JOB, SCORE);
  });

  it("the board and the posting page find it on the next visit; past 7 days it is gone", async () => {
    expect(KEPT_RESUME_DAYS).toBe(REPORT_CACHE_DAYS);
    expect(KEPT_RESUME_DAYS).toBe(7);
    keepOnDevice(RESUME, 1_000);
    expect(keptResume(1_000 + 6 * 86_400_000)).toBe(RESUME);
    expect(heldBoardResume()).toBeNull(); // real clock: written at t=1000, long expired
    keepOnDevice(RESUME);
    expect(heldBoardResume()).toBe(RESUME);
    expect(await lookupFitResume(null)).toBe(RESUME);
    expect(keptResume(Date.now() + 7 * 86_400_000 + 1)).toBeNull();
    expect(localStorage.getItem(KEPT_RESUME_KEY), "removed at the first read past its clock").toBeNull();
  });

  it("Forget it also drops this tab's copy, and a damaged entry reads as nothing", () => {
    sessionStorage.setItem("rb_board_resume", RESUME);
    keepOnDevice(RESUME);
    forgetKeptResume();
    expect(heldBoardResume()).toBeNull();
    localStorage.setItem(KEPT_RESUME_KEY, "{not json");
    expect(keptResume()).toBeNull();
  });

  it("the board's own lookup reads the kept copy, right after this tab's", () => {
    const jobs = readFileSync(resolve(__dirname, "../../pages/Jobs.tsx"), "utf8");
    const at = jobs.indexOf("const resolveFitResume = async");
    const body = jobs.slice(at, jobs.indexOf("const toggleFitRanking", at));
    expect(body).toMatch(/const kept = keptResume\(\);[\s\S]*adoptFitResume\(kept\)/);
    expect(body.indexOf("keptResume()")).toBeLessThan(body.indexOf("matching_resume_text"));
  });
});

describe("signed in: the account's matching résumé", () => {
  it("one press saves it to the account, which every device reads", async () => {
    panel({ signedIn: true, userId: "u1" });
    fireEvent.click(await screen.findByRole("button", { name: "Keep it for next time" }));
    expect(await screen.findByText("Saved to your account. Every device scores with it.")).toBeTruthy();
    expect(upserts[0]).toMatchObject({ user_id: "u1", matching_resume_text: RESUME });
    expect(localStorage.getItem(KEPT_RESUME_KEY), "not on the device").toBeNull();
  });

  it("an account already matching with this résumé says so", async () => {
    accountText = RESUME;
    panel({ signedIn: true, userId: "u1" });
    expect(await screen.findByText("Saved to your account. Every device scores with it.")).toBeTruthy();
  });
});

describe("the Google round trip and the privacy page", () => {
  it("the answer comes back once, within 15 minutes", () => {
    stashFitReturn(JOB.id, SCORE, 1_000);
    expect(takeFitReturn(1_000 + 60_000)).toEqual({ jobId: JOB.id, outcome: SCORE, at: 1_000 });
    expect(takeFitReturn(1_000 + 60_000)).toBeNull();
    stashFitReturn(JOB.id, SCORE, 0);
    expect(takeFitReturn(16 * 60_000)).toBeNull();
  });

  it("the board reopens the panel with that answer and saves the résumé to the account", () => {
    const jobs = readFileSync(resolve(__dirname, "../../pages/Jobs.tsx"), "utf8");
    expect(jobs).toMatch(/const fitReturn = useRef\(takeFitReturn\(\)\);/);
    expect(jobs).toMatch(/saveMatchingResume\(session\.user\.id, text\)[\s\S]{0,400}setFitCheckReturned\(back\.outcome\);\s*setFitCheckJob\(job\);/);
    expect(jobs).toMatch(/signInWithGoogle\(`\$\{window\.location\.pathname\}\?\$\{params\.toString\(\)\}`, \{ termsShown: true \}\)/);
  });

  it("/trust lists the kept copy with its clock, in all nine locales", () => {
    const trust = readFileSync(resolve(__dirname, "../../pages/Trust.tsx"), "utf8");
    expect(trust).toMatch(/"browserLocal",\s*"boardKept",/);
    for (const l of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const d = JSON.parse(readFileSync(resolve(__dirname, `../../i18n/locales/${l}.json`), "utf8"));
      const row = d.trustPage.retention.rows.boardKept;
      expect(row.howLong, l).toContain("{{reportDays}}");
      for (const k of ["keep", "keepDeviceNote", "keptDevice", "forget", "google", "keptAccount"]) expect(d.fitCheck[k], `${l} fitCheck.${k}`).toBeTruthy();
    }
  });
});
