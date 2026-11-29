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
 * mail provider faked in memory (the doors keep 20261004100000's count and
 * argument rules):
 *   - each incident knocks at a door of its own error code, so a second error
 *     mails inside the first one's six hours, and the same incident is mailed
 *     once;
 *   - a visitor's spike and a wave of the same error never share a door: the
 *     résumé upload broken for everyone is mailed even when one visitor's
 *     spike of that error already was, and the reverse;
 *   - a door name never passes the 64 characters mail_door_take accepts, so
 *     no knock is refused for its length;
 *   - a mail nobody accepted hands back only the doors it took;
 *   - nothing caps the alarm across codes (no ceiling was approved): a paid
 *     analysis failing mails after four free-page waves did.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadEdgeHandler, type EdgeHandler } from "./helpers/edge-harness";
import { ALARM_ENV, AlarmWorld, cronRun, many } from "./helpers/error-alarm-fakes";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const OURS = "Resume Booster Alerts <alerts@resumebooster.work>";
const ONBOARDING = "Resume Booster Alerts <onboarding@resend.dev>";
const HELD = "cooldown: a spike mail went out in the last 6 hours";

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
const noisy = (visitor: string, code: string, fn?: string) => many(6, { type: "client_error", code, visitor, fn });

describe("a door per error code", () => {
  it("a second visitor on a different error mails inside the first one's six hours; the same visitor error stays one mail", async () => {
    world.add(noisy("v1", "UPLOAD_FAILED"));
    expect(await run()).toMatchObject({ mailed: true, spikes_found: 1, doors_opened: ["visitor:UPLOAD_FAILED"] });

    // Still noisy a quarter hour later: the same incident, so no second mail.
    expect(await run()).toMatchObject({ mailed: false, mail_skipped: HELD });

    // A different visitor starts failing on a different error.
    world.add(noisy("v2", "API_500"));
    const out = await run();
    expect(out, "the first visitor's six hours held back a different incident").toMatchObject({ mailed: true, mail_skipped: null, spikes_found: 2 });
    expect(world.mails).toHaveLength(2);
    expect(world.mails[1].text).toMatch(/NEW: Visitor v2\.\.\.: 6 errors/);
    expect(world.mails[1].text).toMatch(/ongoing, mailed in the last 6 hours: Visitor v1\.\.\.: 6 errors/);
    expect(out.doors_opened).toEqual(["visitor:API_500"]);

    // Both still noisy: nothing new, so no third mail.
    expect(await run()).toMatchObject({ mailed: false, mail_skipped: HELD, spikes_found: 2 });
    expect(world.mails).toHaveLength(2);
  });

  it("résumé upload breaking for everyone mails after one visitor's spike of the same error already did", async () => {
    // One visitor writes six UPLOAD_FAILED rows: the owner hears about that visitor.
    world.add(noisy("v1", "UPLOAD_FAILED"));
    expect(await run()).toMatchObject({ mailed: true, spikes_found: 1, waves_found: 0 });
    expect(world.mails[0].text).toMatch(/NEW: Visitor v1\.\.\.: 6 errors/);

    // Then forty rows of the same error with no visitor id: the upload is broken for everyone.
    world.add(many(40, { type: "client_error", code: "UPLOAD_FAILED" }));
    const out = await run();
    expect(out, "one visitor's spike held back the outage of the same error for six hours").toMatchObject({
      mailed: true, mail_skipped: null, waves_found: 1, doors_opened: ["code:UPLOAD_FAILED"],
    });
    expect(world.mails).toHaveLength(2);
    expect(world.mails[1].text).toMatch(/NEW: \[client_error\] UPLOAD_FAILED: 46 rows in 15 min/);
    expect(world.mails[1].text).toMatch(/ongoing, mailed in the last 6 hours: Visitor v1\.\.\.: 6 errors/);

    // The outage a quarter hour later is the same wave: held.
    expect(await run()).toMatchObject({ mailed: false, mail_skipped: HELD, waves_found: 1 });
    expect(world.mails).toHaveLength(2);
  });

  it("a visitor's spike mails after a wave of the same error did, and names the wave as ongoing", async () => {
    world.add(many(10, { type: "client_error", code: "UPLOAD_FAILED" }));
    expect(await run()).toMatchObject({ mailed: true, waves_found: 1, doors_opened: ["code:UPLOAD_FAILED"] });
    world.add(noisy("v1", "UPLOAD_FAILED"));
    const out = await run();
    expect(out, "a wave's six hours held back a visitor's spike").toMatchObject({ mailed: true, spikes_found: 1, doors_opened: ["visitor:UPLOAD_FAILED"] });
    expect(world.mails[1].text).toMatch(/NEW: Visitor v1\.\.\.: 6 errors/);
    expect(world.mails[1].text).toMatch(/ongoing, mailed in the last 6 hours: \[client_error\] UPLOAD_FAILED: 16 rows in 15 min/);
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

  it("a spike door's name never passes the 64 characters the database accepts, and a stranger's code is hashed there too", async () => {
    // One of our own words, 56 characters, from a paid function: the wave's door
    // carries it by name, the visitor's spike door would not fit, so it is hashed.
    world.add(noisy("v1", "E".repeat(56), "analyze-resume"));
    const out = await run();
    expect(out).toMatchObject({ mailed: true, mail_skipped: null, waves_found: 1, spikes_found: 1 });
    expect(world.refusedArgs, "a spike's knock was refused for its length, so its door never opened").toEqual([]);
    expect(out.doors_opened).toEqual(expect.arrayContaining([expect.stringMatching(/^visitor-paid:#[0-9a-f]{16}$/)]));
    expect(world.knocks.every((k) => k.bucket.length <= 64)).toBe(true);

    world = new AlarmWorld();
    (globalThis as Record<string, unknown>).__alarmWorld = world;
    (globalThis as Record<string, unknown>).fetch = world.fetch();
    world.add(noisy("v1", "Restore at https://evil.example"));
    const stranger = await run();
    expect(stranger).toMatchObject({ mailed: true });
    expect(stranger.doors_opened).toEqual([expect.stringMatching(/^visitor:#[0-9a-f]{16}$/)]);
    expect(world.knocks.every((k) => k.bucket.length <= 64 && !/evil/.test(k.bucket))).toBe(true);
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
    expect(world.given).toEqual(["visitor:API_500"]);
    expect(world.deleted).toEqual([]);

    world.refuse = new Set();
    const retried = await run();
    expect(retried).toMatchObject({ mailed: true, doors_opened: ["visitor:API_500"] });
    expect(world.mails.at(-1)!.text).toMatch(/NEW: Visitor v2/);
    expect(world.mails.at(-1)!.text).toMatch(/ongoing, mailed in the last 6 hours: Visitor v1/);
  });
});

describe("no cap across codes", () => {
  it("a paid analysis failing mails after four free-page waves mailed in the same six hours", async () => {
    for (const code of ["E_ONE", "E_TWO", "E_THREE", "E_FOUR"]) {
      world.add(many(10, { code, fn: "free-keyword-scan" }));
      expect(await run(), code).toMatchObject({ mailed: true, doors_opened: [`code:${code}`] });
    }
    world.add(many(3, { code: "NON_2XX", fn: "analyze-resume" }));
    const out = await run();
    expect(out, "four free-page mails held back a paid analysis failing").toMatchObject({ mailed: true, mail_skipped: null, doors_opened: ["paid:NON_2XX"] });
    expect(world.mails).toHaveLength(5);
    expect(world.given).toEqual([]);
  });

  it("every new error code mails, however many have in the last six hours, and no knock is at a door for the whole alarm", async () => {
    const codes = ["E_ONE", "E_TWO", "E_THREE", "E_FOUR", "E_FIVE", "E_SIX"];
    const answers: Array<Record<string, unknown>> = [];
    for (const code of codes) {
      world.add(many(10, { code }));
      answers.push(await run());
    }
    expect(answers.map((a) => a.mailed), "a new error code was held back by the ones before it").toEqual(codes.map(() => true));
    expect(answers.map((a) => a.doors_opened)).toEqual(codes.map((c) => [`code:${c}`]));
    expect(world.mails).toHaveLength(codes.length);
    expect(world.knocks.filter((k) => !/^(code|paid|visitor|visitor-paid):/.test(k.bucket))).toEqual([]);
  });
});
