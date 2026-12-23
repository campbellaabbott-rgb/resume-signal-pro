// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 5: A RÉSUMÉ ADDED SIGNED OUT IS KEPT WITHOUT A PRESS.
 *
 * Walked 2026-12-23 on a 375px phone, a new visitor: Check fit, choose the
 * file, read the answer, then find "Keep it for next time" under the tailor
 * note and press it, or add the résumé again on the next visit. The press is
 * gone: signed out, the résumé the panel scores with is kept in this browser
 * for 7 days at once, said in one line beside "Forget it"; Google is offered
 * the time it is first kept, not on every later check. Signed in, nothing is
 * written to the account without the reader's press.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const upserts: unknown[] = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: vi.fn(async () => ({ data: null, error: null })) },
    from: () => {
      const q: Record<string, unknown> = {};
      for (const k of ["select", "eq"]) q[k] = () => q;
      q.maybeSingle = async () => ({ data: null });
      q.upsert = async (row: unknown) => { upserts.push(row); return { error: null }; };
      return q;
    },
  },
}));

import { FitCheckPanel, type FitCheckPanelProps } from "@/components/jobs/fit/FitCheckPanel";
import { KEPT_RESUME_KEY, keepOnDevice, keptResume, type FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Jordan Lee. Senior accountant, CPA. GAAP, SOX, SAP, month-end close, reconciliations, audit, tax. ".repeat(3).trim();
const JOB = { id: "workday:capitalone:R247703", title: "Accounting, Audit and Tax Manager", company: "Capital One" };
const SCORE: FitOutcome = { kind: "score", pct: 14, matched: ["audit"], missing: ["ifrs"] };

function panel(over: Partial<FitCheckPanelProps> = {}) {
  const props: FitCheckPanelProps = {
    job: JOB, onClose: vi.fn(), phone: false, findResume: vi.fn(async () => null), onResumeAdded: vi.fn(),
    onTailor: vi.fn(), signedIn: false, onFullReport: vi.fn(async () => true), score: vi.fn(async () => SCORE), onGoogle: vi.fn(), ...over,
  };
  render(<FitCheckPanel {...props} />);
  return props;
}
const pasteResume = async () => {
  fireEvent.change(await screen.findByPlaceholderText("Paste your résumé here"), { target: { value: RESUME } });
  fireEvent.click(screen.getByRole("button", { name: "Score this job" }));
};

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); upserts.length = 0; });
afterEach(() => cleanup());

describe("signed out", () => {
  it("the panel says up front the résumé is kept in this browser for 7 days", async () => {
    panel();
    const line = await waitFor(() => { const el = document.querySelector("[data-fit-privacy]"); if (!el) throw new Error("no privacy line"); return el as HTMLElement; });
    expect(line.textContent).toBe("Used only to score jobs. Kept in this browser for 7 days so you add it once; Forget it any time.");
  });

  it("the résumé added is kept with no press, and there is no Keep button to find", async () => {
    panel();
    await pasteResume();
    expect(await screen.findByText(/Kept in this browser only, for 7 days\./)).toBeTruthy();
    expect(keptResume()).toBe(RESUME);
    expect(screen.queryByRole("button", { name: "Keep it for next time" })).toBeNull();
    // First kept now: Google for every device is offered once.
    expect(screen.getByRole("button", { name: "Sign in with Google to keep it on every device" })).toBeTruthy();
  });

  it("a returning visitor is not told again, nor offered Google and Terms again; Forget stays one press away", async () => {
    keepOnDevice(RESUME);
    panel({ findResume: vi.fn(async () => RESUME) });
    expect(await screen.findByRole("button", { name: "Forget my résumé" })).toBeTruthy();
    expect(screen.queryByText(/Kept in this browser only/), "said once, when kept (round 7)").toBeNull();
    expect(screen.queryByRole("button", { name: "Sign in with Google to keep it on every device" })).toBeNull();
  });

  it("Forget it removes it and it stays forgotten in this panel", async () => {
    panel();
    await pasteResume();
    fireEvent.click(await screen.findByRole("button", { name: "Forget it" }));
    expect(localStorage.getItem(KEPT_RESUME_KEY)).toBeNull();
    await new Promise((r) => setTimeout(r, 30));
    expect(localStorage.getItem(KEPT_RESUME_KEY), "the forgotten résumé was kept again").toBeNull();
    expect(screen.getByRole("button", { name: "Keep it for next time" })).toBeTruthy();
  });
});

describe("signed in", () => {
  it("nothing goes to the account or the device without the reader's press", async () => {
    panel({ signedIn: true, userId: "u1" });
    expect((await waitFor(() => { const el = document.querySelector("[data-fit-privacy]"); if (!el) throw new Error("no privacy line"); return el as HTMLElement; })).textContent)
      .toBe("Used only to score jobs, and kept in this tab unless you choose to keep it.");
    await pasteResume();
    expect(await screen.findByRole("button", { name: "Keep it for next time" })).toBeTruthy();
    expect(localStorage.getItem(KEPT_RESUME_KEY)).toBeNull();
    expect(upserts).toHaveLength(0);
  });
});

describe("the words in every locale", () => {
  it("each of the nine locales says it, /trust's row says it, and the unused scoreLine is gone", () => {
    for (const l of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const d = JSON.parse(readFileSync(resolve(__dirname, `../../i18n/locales/${l}.json`), "utf8"));
      expect(d.fitCheck.privacyKept, l).toContain("{{days}}");
      expect(d.fitCheck.scoreLine, l).toBeUndefined();
      expect(d.trustPage.retention.rows.boardKept.what, l).not.toMatch(/Keep it for next time|Für das nächste Mal|próxima vez|prochaine fois|अगली बार|volgende keer|para susunod/);
    }
  });
});
