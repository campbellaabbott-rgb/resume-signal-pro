// @vitest-environment node
/**
 * ONE NOISY VISITOR DOES NOT HOLD BACK A DIFFERENT INCIDENT (bug sweep of
 * 2026-11-18, OPS-2).
 *
 * WHAT WAS WRONG. check-error-spikes kept one six-hour door for every mail it
 * sends: mail_door_take(door, 'all', 1, 360). The first spike of the day took
 * it, so one visitor hammering one broken button kept every other incident --
 * a second visitor on another error, a wave of crashes, a paid page failing --
 * out of the owner's inbox for six hours.
 *
 * WHAT HOLDS NOW, by running the shipped handler with its database and the
 * mail provider faked in memory (the doors keep 20261004100000's count rules):
 *   - each incident knocks at the door of its own error code, so a second
 *     error mails inside the first one's six hours, and the same error, from a
 *     visitor or from a wave, is mailed once;
 *   - a mail nobody accepted hands back only the doors it took;
 *   - since anyone holding the publishable key can write error rows, the whole
 *     alarm still stops at four mails in six hours, and a code the ceiling
 *     held back mails once the ceiling's window ends.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import { ALARM_ENV, AlarmWorld, cronRun, many } from "./helpers/error-alarm-fakes";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const OURS = "Resume Booster Alerts <alerts@resumebooster.work>";
const ONBOARDING = "Resume Booster Alerts <onboarding@resend.dev>";

let handler: EdgeHandler;
let world: AlarmWorld;
let run: () => Promise<Record<string, unknown>>;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  g.Deno = { env: { get: (k: string) => ALARM_ENV[k] }, serve: (h: unknown) => { g.__edgeHandler = h; } };
  handler = await loadEdgeHandler("check-error-spikes", {
    "https://esm.sh/@supabase/supabase-js@2": "export function createClient() { return globalThis.__alarmWorld.client(); }",
  });
  run = cronRun(handler);
});

beforeEach(() => {
  world = new AlarmWorld();
  const g = globalThis as Record<string, unknown>;
  g.__alarmWorld = world;
  g.fetch = world.fetch();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

/** One visitor hammering one error: six rows in the window, none before. */
const noisy = (visitor: string, code: string) => many(6, { type: "client_error", code, visitor });

describe("a door per error code", () => {
  it("a second visitor on a different error mails inside the first one's six hours; the same error stays one mail", async () => {
    world.add(noisy("v1", "UPLOAD_FAILED"));
    expect(await run()).toMatchObject({ mailed: true, spikes_found: 1 });

    // Still noisy a quarter hour later: the same error, so no second mail.
    expect(await run()).toMatchObject({ mailed: false, mail_skipped: "cooldown: a spike mail went out in the last 6 hours" });

    // A different visitor starts failing on a different error.
    world.add(noisy("v2", "API_500"));
    const out = await run();
    expect(out, "the first visitor's six hours held back a different incident").toMatchObject({ mailed: true, mail_skipped: null, spikes_found: 2 });
    expect(world.mails).toHaveLength(2);
    expect(world.mails[1].text).toMatch(/NEW: Visitor v2\.\.\.: 6 errors/);
    expect(world.mails[1].text).toMatch(/ongoing, mailed in the last 6 hours: Visitor v1\.\.\.: 6 errors/);
    expect(out.doors_opened).toEqual(["code:API_500"]);

    // A wave of the first visitor's error is the same error: held.
    world.add(many(10, { type: "client_error", code: "UPLOAD_FAILED" }));
    expect(await run()).toMatchObject({ mailed: false, mail_skipped: "cooldown: a spike mail went out in the last 6 hours" });
    expect(world.mails).toHaveLength(2);
  });

  it("a wave with no visitor id mails inside a visitor's six hours, and names that visitor as ongoing", async () => {
    world.add(noisy("v1", "UPLOAD_FAILED"));
    expect(await run()).toMatchObject({ mailed: true });
    world.add(many(3, { type: "client", code: "CRASH_PAGE", fn: "/scan" }));
    const out = await run();
    expect(out, "a crash wave waited behind one visitor's six hours").toMatchObject({ mailed: true, waves_found: 1, spikes_found: 1 });
    expect(world.mails[1].subject).toMatch(/^\[Error spike\] 1 visitor\(s\), 1 error wave\(s\)/);
    expect(world.mails[1].text).toMatch(/NEW: \[client\] CRASH_PAGE: 3 rows in 15 min/);
    expect(world.mails[1].text).toMatch(/ongoing, mailed in the last 6 hours: Visitor v1/);
  });

  it("a paid function's failures and the same error on a free page have doors of their own", async () => {
    world.add(many(10, { code: "NON_2XX", fn: "free-keyword-scan" }));
    expect(await run()).toMatchObject({ mailed: true, doors_opened: ["code:NON_2XX"] });
    world.add(many(3, { code: "NON_2XX", fn: "analyze-resume" }));
    const out = await run();
    expect(out, "a paid analysis failing waited behind the free scan's six hours").toMatchObject({ mailed: true, doors_opened: ["paid:NON_2XX"] });
  });
});

describe("a mail nobody accepted", () => {
  it("hands back only the doors it took: another code's six hours stay closed", async () => {
    world.add(noisy("v1", "UPLOAD_FAILED"));
    expect(await run()).toMatchObject({ mailed: true });

    world.refuse = new Set([OURS, ONBOARDING]);
    world.add(noisy("v2", "API_500"));
    const refused = await run();
    expect(refused, "the second incident was never tried").toMatchObject({ mailed: false, mail_skipped: "send refused: HTTP 403" });
    expect(world.given.sort()).toEqual(["all", "code:API_500"]);
    expect(world.deleted).toEqual([]);

    world.refuse = new Set();
    const retried = await run();
    expect(retried).toMatchObject({ mailed: true, doors_opened: ["code:API_500"] });
    expect(world.mails.at(-1)!.text).toMatch(/NEW: Visitor v2/);
    expect(world.mails.at(-1)!.text).toMatch(/ongoing, mailed in the last 6 hours: Visitor v1/);
  });
});

describe("the whole alarm's ceiling", () => {
  it("stops at four mails in six hours however many codes, and a code it held back mails once the window ends", async () => {
    const codes = ["E_ONE", "E_TWO", "E_THREE", "E_FOUR", "E_FIVE"];
    const answers: Array<Record<string, unknown>> = [];
    for (const code of codes) {
      world.add(many(10, { code }));
      answers.push(await run());
    }
    expect(answers.map((a) => a.mailed), "every new code mailed, or only the first did").toEqual([true, true, true, true, false]);
    expect(answers[4].mail_skipped).toBe("ceiling: 4 alarm mails went out in the last 6 hours");
    expect(world.mails).toHaveLength(4);
    // The fifth code was not mailed, so its door was handed back.
    expect(world.given).toEqual(["code:E_FIVE"]);

    world.endCooldowns();
    const after = await run();
    expect(after.mailed).toBe(true);
    expect((after.doors_opened as string[])).toEqual(expect.arrayContaining(["code:E_FIVE"]));
  });
});
