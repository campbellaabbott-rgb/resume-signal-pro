// @vitest-environment node
/**
 * A WORKDAY PERMISSION-DENIED ANSWER CLOSES A POSTING ONLY WHEN A SECOND READ AGREES (job-board .105, BUILD-QUEUE 1g).
 *
 * WHAT HAPPENED. Workday's CXS posting read answers 403 {"errorCode":"S22","message":"permission denied"} for a
 * posting the employer took down (3 of 3 in one check, 7 of 10 fresh closures in another), and checkLive read
 * every 403 as unknown, so those postings stayed listed until the lap's sweep.
 *
 * THE PROPERTY. checkLive reads the errorCode. With WORKDAY_S22_CLOSES on, a 403 S22 is read once more and the
 * posting is closed (false) only when that second read is also 403 S22. Anything else (a Cloudflare challenge's
 * HTML 403, a second read that answers 200, a 403 with another code) stays unknown (null).
 *
 * THE FLAG SHIPS OFF. The build queue asks for a 300-row corpus of S22 answers checked against the employer's
 * own page before one closes a posting; no such corpus exists offline, so WORKDAY_S22_CLOSES is false and with
 * it off no second read is made and checkLive answers what .104 answered.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { transformSync } from "esbuild";
import { cxsAnswer, s22Verdict, WORKDAY_S22_CLOSES } from "../../supabase/functions/job-board/workday-s22";
import { codeOf } from "./helpers/strip-comments";

const RAW = readFileSync(resolve(__dirname, "../../supabase/functions/job-board/index.ts"), "utf8");
const json = (status: number, v: unknown) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
const S22 = () => json(403, { errorCode: "S22", message: "permission denied" });
const CHALLENGE = () => new Response("<html>Just a moment...</html>", { status: 403, headers: { "content-type": "text/html" } });

/** The shipped checkLive, lifted from index.ts; an unstubbed identifier names itself. */
function checkLive(cxsReads: Array<() => Response>, on: boolean) {
  const i = RAW.indexOf("\nasync function checkLive(");
  const js = transformSync(RAW.slice(i + 1, RAW.indexOf("\n}\n", i) + 2), { loader: "ts" }).code;
  const asked: string[] = [];
  const deps: Record<string, unknown> = {
    fetchWithTimeout: async (u: string) => {
      asked.push(u);
      if (u.endsWith("/jobs")) return json(200, { jobPostings: [] }); // the search does not hold it
      const next = cxsReads.shift();
      if (!next) throw new Error("a read nobody expected");
      return next();
    },
    workdayCxsUrl: () => "https://acme.wd1.myworkdayjobs.com/wday/cxs/acme/External/job/Austin/Engineer_R-1",
    cxsAnswer,
    s22Verdict: (a: Parameters<typeof s22Verdict>[0], b: Parameters<typeof s22Verdict>[1]) => s22Verdict(a, b, on),
  };
  const env = new Proxy(deps, {
    has: () => true,
    get: (t, k) => {
      if (typeof k === "symbol") return undefined;
      if (k in t) return t[k as string];
      if (k in globalThis) return (globalThis as Record<string, unknown>)[k as string];
      throw new Error(`checkLive reached an unstubbed dependency: ${String(k)}`);
    },
  });
  const fn = new Function("__env", `with (__env) { ${js}\n return checkLive; }`)(env) as
    (s: { source: string; token: string; name: string }, id: string, applyUrl?: string | null) => Promise<boolean | null>;
  return { run: () => fn({ source: "workday", token: "acme~wd1~External", name: "Acme" }, "R-1", "https://acme.wd1.myworkdayjobs.com/External/job/Austin/Engineer_R-1"), asked };
}
const cxsCount = (asked: string[]) => asked.filter((u) => u.includes("/job/")).length;

describe("the flag ships off", () => {
  it("WORKDAY_S22_CLOSES is false", () => {
    expect(WORKDAY_S22_CLOSES).toBe(false);
  });

  it("off, a 403 S22 stays unknown and no second read is made", async () => {
    const c = checkLive([S22], false);
    expect(await c.run()).toBeNull();
    expect(cxsCount(c.asked)).toBe(1);
  });
});

describe("on, two reads must agree", () => {
  it("403 S22 twice closes the posting", async () => {
    const c = checkLive([S22, S22], true);
    expect(await c.run()).toBe(false);
    expect(cxsCount(c.asked)).toBe(2);
  });

  it("a second read that answers the posting keeps it unknown", async () => {
    expect(await checkLive([S22, () => json(200, { jobPostingInfo: { id: "R-1" } })], true).run()).toBeNull();
  });

  it("a challenge page is never S22, first or second", async () => {
    const c = checkLive([CHALLENGE], true);
    expect(await c.run()).toBeNull();
    expect(cxsCount(c.asked), "no second read after a challenge").toBe(1);
    expect(await checkLive([S22, CHALLENGE], true).run()).toBeNull();
  });

  it("another 403 code stays unknown, and a 404 is still closed on one read", async () => {
    expect(await checkLive([() => json(403, { errorCode: "S1" })], true).run()).toBeNull();
    const c = checkLive([() => new Response("", { status: 404 })], true);
    expect(await c.run()).toBe(false);
    expect(cxsCount(c.asked)).toBe(1);
  });
});

describe("the answer is read, not guessed", () => {
  it("cxsAnswer reads errorCode on a 403 only", async () => {
    expect(await cxsAnswer(S22())).toEqual({ status: 403, code: "S22" });
    expect(await cxsAnswer(CHALLENGE())).toEqual({ status: 403, code: null });
    expect(await cxsAnswer(json(200, { errorCode: "S22" }))).toEqual({ status: 200, code: null });
  });

  it("s22Verdict asks again only when on and the first read is S22", async () => {
    let n = 0;
    const again = async () => { n++; return { status: 403, code: "S22" }; };
    expect(await s22Verdict({ status: 403, code: "S22" }, again, false)).toBeNull();
    expect(await s22Verdict({ status: 403, code: null }, again, true)).toBeNull();
    expect(n).toBe(0);
    expect(await s22Verdict({ status: 403, code: "S22" }, again, true)).toBe(false);
    expect(n).toBe(1);
  });

  it("checkLive's Workday branch sends every 403 through s22Verdict", () => {
    expect(codeOf(RAW)).toMatch(/if \(det\.status === 403\) return await s22Verdict\(await cxsAnswer\(det\), async \(\) => cxsAnswer\(await fetchWithTimeout\(cxs\)\)\);/);
  });
});
