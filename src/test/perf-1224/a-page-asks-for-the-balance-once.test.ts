import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * A FIRST VISIT ASKED scan-credits TWICE, AND THE BOARD READ THE TRACKER AND
 * THE PINNED RÉSUMÉ TWICE (load-time round, 2026-12-24).
 *
 * Measured live: scan-credits at 3,237 ms and again at 3,662 ms for the same
 * answer (the header's counter and the page under it each read as they
 * mount); on /jobs, user_applications and user_profiles twice each (the
 * stored session and its refresh are two session objects for one person).
 */
const session = { user: { id: "u-1" }, access_token: "t" };
const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session } }) },
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
  },
}));

import { CREDITS_UPDATED_EVENT, fetchProvenCredits } from "@/hooks/use-scan-credits";

const answer = { credits: 3, bought: 0, signedIn: true, mailboxProven: false, purchases: 0, email: "a@b.co" };

describe("the balance is read once for readers that ask together", () => {
  beforeEach(() => invoke.mockReset());

  it("two reads asked together share one call and one answer", async () => {
    let release!: (v: unknown) => void;
    invoke.mockReturnValueOnce(new Promise((r) => { release = r; }));
    const a = fetchProvenCredits([]);
    const b = fetchProvenCredits([]);
    await new Promise((r) => setTimeout(r, 0));
    release({ data: answer, error: null });
    const [ra, rb] = await Promise.all([a, b]);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(ra?.credits).toBe(3);
    expect(rb).toEqual(ra);
  });

  it("a read asked after the first answered asks again (a scan may have spent a credit)", async () => {
    invoke.mockResolvedValue({ data: answer, error: null });
    await fetchProvenCredits([]);
    await fetchProvenCredits([]);
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it("a different purchase list is a different read", async () => {
    invoke.mockResolvedValue({ data: answer, error: null });
    await Promise.all([fetchProvenCredits([]), fetchProvenCredits(["cs_test_abcdefghijkl"])]);
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it("once the page says the credits changed, a read asks afresh even while an older one is out", async () => {
    let release!: (v: unknown) => void;
    invoke.mockReturnValueOnce(new Promise((r) => { release = r; }));
    invoke.mockResolvedValueOnce({ data: { ...answer, credits: 2 }, error: null });
    const old = fetchProvenCredits([]);
    await new Promise((r) => setTimeout(r, 0));
    window.dispatchEvent(new CustomEvent(CREDITS_UPDATED_EVENT));
    const fresh = await fetchProvenCredits([]);
    release({ data: answer, error: null });
    await old;
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(fresh?.credits).toBe(2);
  });

  it("a failed read is not kept: the next read asks again", async () => {
    invoke.mockResolvedValueOnce({ data: null, error: new Error("down") });
    invoke.mockResolvedValueOnce({ data: answer, error: null });
    expect(await fetchProvenCredits([])).toBeNull();
    expect((await fetchProvenCredits([]))?.credits).toBe(3);
  });
});

describe("the board reads the tracker and the pinned résumé once per account", () => {
  const JOBS = readFileSync(resolve(__dirname, "../../pages/Jobs.tsx"), "utf8");

  it("the tracker read depends on the account's id, not on the session object", () => {
    const at = JOBS.indexOf('.select("job_id,status")');
    expect(at).toBeGreaterThan(0);
    const effectEnd = JOBS.indexOf("}, [", at);
    expect(JOBS.slice(effectEnd, effectEnd + 24)).toMatch(/^\}, \[trackerUserId\]\);/);
    expect(JOBS).toMatch(/const trackerUserId = session\?\.user\?\.id \?\? null;/);
  });

  it("a résumé lookup asked while one for the same account is out waits for it", () => {
    const i = JOBS.indexOf("const resolveFitResume = async (): Promise<string | null> =>");
    expect(i).toBeGreaterThan(0);
    const body = JOBS.slice(i, JOBS.indexOf("const resolveFitResumeNow", i));
    expect(body).toMatch(/if \(flying && flying\.key === key\) return flying\.p;/);
    expect(body).toMatch(/const key = session\?\.user\?\.id \?\? "";/);
    expect(body).toMatch(/\.finally\(/);
  });

  it("the hiring badges' memo is the tab's, not one board mount's", () => {
    expect(JOBS).toMatch(/curveMemo=\{SESSION_CURVE_MEMO\}/);
    expect(JOBS).not.toMatch(/useRef<CurveMemo>\(new Map\(\)\)/);
  });
});
