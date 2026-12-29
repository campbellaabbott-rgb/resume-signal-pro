/**
 * ROUND 2'S CARDS IN EVERY STATE: Capture health (sent against stored, the
 * refusals, the lag, the census), Visits (the v2 sessions reader), the raw
 * pager on v2's keyset cursor, and sign-up days in the owner's zone. Each is
 * drawn from fixture data that is empty, one row, huge, slow and failed, and
 * every number on the card is the number handed (or "no data" / "failed",
 * never a 0 it was not given).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { ALL, RO, renderAt, server } from "./fixture";
import { DashboardError, type Row } from "@/pages/admin/analytics/api";
import { CENSUS, captureNumbers, REASONS } from "@/pages/admin/analytics/capture";
import { notAppliedYet, RAW_PAGE, signUpDaysOf } from "@/pages/admin/analytics/sections";

beforeEach(() => { (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= RO; });
afterEach(() => cleanup());
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";

const zeroCapture = (): Row => ({
  hours: 0, first_hour: null, last_hour: null, basis: "the writer's hourly tally",
  arrived: { batches: 0, declared_batches: 0, sent: 0, events: 0, recorded: 0, duplicate: 0, limited: 0, invalid: 0, sent_gap: 0 },
  refused: [], refused_final: { batches: 0, events: 0 }, refused_retried: { batches: 0, events: 0 },
  client: { queue_dropped: 0, send_refused_events: 0, send_refused_batches: 0, retries: 0 },
  sent_total: 0, stored: 0, lost: 0, loss_pct: null, lost_by: { invalid: 0, sent_gap: 0, refused: 0, queue_dropped: 0 },
  lag: { events: 0, median_s: null, p90_s: null, p99_s: null, max_s: null, late_1h: 0 }, last_received_at: null, receive_lag_s: null,
});
const oneRow = (): Row => ({
  ...zeroCapture(), hours: 1, first_hour: "2026-12-27T14:00:00Z", last_hour: "2026-12-27T14:00:00Z",
  arrived: { batches: 4, declared_batches: 3, sent: 37, events: 36, recorded: 33, duplicate: 3, limited: 0, invalid: 1, sent_gap: 0 },
  refused: [{ reason: "too_large", batches: 1, events: 40, final: true }, { reason: "minute_limit", batches: 2, events: 9, final: false }],
  refused_final: { batches: 1, events: 40 }, refused_retried: { batches: 2, events: 9 },
  client: { queue_dropped: 2, send_refused_events: 40, send_refused_batches: 1, retries: 1 },
  sent_total: 79, stored: 36, lost: 43, loss_pct: 54.43, lost_by: { invalid: 1, sent_gap: 0, refused: 40, queue_dropped: 2 },
  lag: { events: 36, median_s: 2.4, p90_s: 31, p99_s: 300, max_s: 4000, late_1h: 1 }, last_received_at: "2026-12-27T14:55:00Z", receive_lag_s: 300,
});
const huge = (): Row => ({
  ...oneRow(),
  arrived: { batches: 250_000_000, declared_batches: 250_000_000, sent: 9_876_543_210, events: 9_876_543_210, recorded: 9_876_000_000, duplicate: 543_000, limited: 0, invalid: 210, sent_gap: 0 },
  refused: Object.keys(REASONS).map((reason, i) => ({ reason, batches: 1_000_000 + i, events: 40_000_000 + i, final: !["minute_limit", "write_failed"].includes(reason) })),
  sent_total: 9_876_543_210, stored: 9_876_543_000, lost: 210, loss_pct: 0.000002, lost_by: { invalid: 210, sent_gap: 0, refused: 0, queue_dropped: 0 },
});
const FRESH: Row = { as_of: "2026-12-27T15:00:00Z", status: "ok", rollup: { last_rolled_at: "2026-12-27T14:10:00Z", lag_s: 3000, stale_days: 1, days: 30 } };
const quality = (capture: unknown, extra: Row = {}) => renderAt("?s=quality", server({ all: { ...ALL, capture, freshness: FRESH, ...extra } }));
const tile = (c: HTMLElement, k: string) => c.querySelector(`[data-capture="${k}"]`);

describe("captureNumbers", () => {
  it("takes the server's numbers and checks lost = sent − stored = the sum of its parts", () => {
    const n = captureNumbers(oneRow());
    expect(n).toMatchObject({ sent: 79, stored: 36, lost: 43, lossPct: 54.43, consistent: true });
    expect(n.declaredShare).toBeCloseTo(0.75);
    expect(captureNumbers({ ...oneRow(), lost: 42 }).consistent).toBe(false);
    expect(captureNumbers({ ...oneRow(), lost_by: { invalid: 1, refused: 40, queue_dropped: 1, sent_gap: 0 } }).consistent).toBe(false);
    expect(captureNumbers(zeroCapture())).toMatchObject({ sent: 0, lossPct: null, consistent: true, declaredShare: null });
  });
});

describe("Capture health", () => {
  it("one row: every tile is the number handed, the refusals by reason, the lag and the census", async () => {
    const { container } = quality(oneRow());
    await waitFor(() => expect(text(tile(container, "loss")?.querySelector("[data-kpi-value]"))).toBe("54.43"));
    expect(text(tile(container, "loss"))).toContain("43 lost of 79 sent");
    expect(tile(container, "loss")!.querySelector('[data-capture-check="differ"]')).toBeNull();
    expect(text(tile(container, "stored")?.querySelector("[data-kpi-value]"))).toBe("36");
    expect(text(tile(container, "stored"))).toContain("33 new · 3 sent again");
    expect(text(tile(container, "refused")?.querySelector("[data-kpi-value]"))).toBe("1");
    expect(text(tile(container, "refused"))).toContain("40 events · 2 more sent again");
    expect(text(tile(container, "silent")?.querySelector("[data-kpi-value]"))).toBe(String(CENSUS.silent));
    expect(CENSUS.silent).toBe(0);
    const table = text(container.querySelector('[data-table="capture_refused"]'));
    expect(table).toContain("body over 64 KB");
    expect(table).toContain("one address's minute limit");
    expect(table).toContain("sent again");
    expect(text(container.querySelector('[data-part="refused"]'))).toBe("40");
    expect(text(container.querySelector('[data-part="queue_dropped"]'))).toBe("2");
    expect(text(container.querySelector('[data-lag="median"]'))).toBe("2.4 s");
    expect(text(container.querySelector('[data-lag="late"]'))).toBe("1 of 36");
    expect(text(container.querySelector('[data-lag="status"]'))).toBe("ok");
    expect(text(container.querySelector("[data-capture-basis]"))).toContain("75% of batches declared their count");
    expect(container.querySelectorAll("[data-census-allowlist] li").length).toBe(CENSUS.allowlist.length);
    expect(text(container.querySelector("#capture-health [data-basis]"))).toContain("robots included");
  });

  it("empty: nothing sent reads 'no data' for loss, never 0%, and says why; no refusal reads as such", async () => {
    const { container } = quality(zeroCapture());
    await waitFor(() => expect(container.querySelector('[data-capture-state="nothing-sent"]')).not.toBeNull());
    expect(tile(container, "loss")!.querySelector('[data-stat="absent"]')).not.toBeNull();
    expect(text(tile(container, "stored")?.querySelector("[data-kpi-value]"))).toBe("0");
    expect(text(container.querySelector("#capture-health"))).toContain("No batch was refused in these hours.");
    expect(text(container.querySelector('[data-lag="median"]'))).toBe("—");
    expect(text(container.querySelector('[data-lag="last"]'))).toBe("never");
  });

  it("huge: separators, every reason's row, a tiny loss shown to its digits", async () => {
    const { container } = quality(huge());
    await waitFor(() => expect(text(tile(container, "stored")?.querySelector("[data-kpi-value]"))).toBe("9,876,543,000"));
    expect(text(tile(container, "loss")?.querySelector("[data-kpi-value]"))).toBe("0");
    expect(text(tile(container, "loss"))).toContain("210 lost of 9,876,543,210 sent");
    expect(container.querySelectorAll('[data-table="capture_refused"] tbody tr')).toHaveLength(Object.keys(REASONS).length);
  });

  it("parts that do not add up are flagged on the card", async () => {
    const { container } = quality({ ...oneRow(), lost: 44 });
    await waitFor(() => expect(tile(container, "loss")!.querySelector('[data-capture-check="differ"]')).not.toBeNull());
  });

  it("failed: the capture part's error shows on its tiles and its lists, the census still shows", async () => {
    const { container } = quality(undefined, { errors: { capture: "analytics_capture: canceling statement due to statement timeout" } });
    await waitFor(() => expect(tile(container, "loss")!.querySelector('[data-stat="failed"]')).not.toBeNull());
    expect(tile(container, "stored")!.querySelector('[data-stat="failed"]')).not.toBeNull();
    expect(text(container.querySelector("#capture-health [data-state=error]"))).toContain("statement timeout");
    expect(text(tile(container, "silent")?.querySelector("[data-kpi-value]"))).toBe("0");
  });

  it("absent (a function older than this page): 'no data', not failed and not 0", async () => {
    const { container } = renderAt("?s=quality", server({ all: { ...ALL } }));
    await waitFor(() => expect(tile(container, "loss")!.querySelector('[data-stat="absent"]')).not.toBeNull());
    expect(tile(container, "stored")!.querySelector('[data-stat="absent"]')).not.toBeNull();
    expect(container.querySelector('#capture-health [data-state="error"]')).toBeNull();
    expect(text(container.querySelector("#capture-health"))).toContain("The server sent no capture tally");
    expect(text(container.querySelector('[data-lag="rollup"]'))).toBe("");
  });

  it("slow: the tiles hold a skeleton while the read is under way, never a number", async () => {
    const pending = server({ all: () => new Promise(() => undefined) });
    const { container } = renderAt("?s=quality", pending);
    await waitFor(() => expect(tile(container, "loss")?.querySelector('[data-state="loading"]')).not.toBeNull());
    expect(tile(container, "loss")!.querySelector("[data-kpi-value]")).toBeNull();
    expect(text(tile(container, "silent")?.querySelector("[data-kpi-value]"))).toBe("0");
  });
});

describe("Visits (v2 sessions)", () => {
  const sessions = {
    sessions: 120, with_page_view: 100, bounces: 25, bounce_rate: 0.25,
    by_source: [{ key: "organic", sessions: 70, bounces: 10, median_s: 40.5 }], by_device: [{ key: "mobile", sessions: 50, bounces: 20, median_s: null }],
    distribution: { median_s: 33.3, p90_s: 600, events_per_session_median: 7, buckets: [{ bucket: "10-30s", lo_s: 10, hi_s: 30, sessions: 44 }, { bucket: "30m+", lo_s: 1800, hi_s: null, sessions: 2 }] },
    list: [{ session_id: "s1", actor: "v:1", visitor_id: "11111111-2222-4333-8444-555555555555", user_id: null, started_at: "2026-12-27T14:00:00Z", duration_s: 61.2, events: 9, pages: 3, entry: "/", exit: "/jobs", bounced: false, source_class: "organic", device: "desktop", country: "US" }],
  };
  it("the tiles, the buckets in order with quiet ones at 0, the breakdowns and the latest visits", async () => {
    const { container } = renderAt("?s=overview", server({ all: { ...ALL, sessions } }));
    await waitFor(() => expect(text(container.querySelector('[data-sessions="sessions"] [data-kpi-value]'))).toBe("120"));
    expect(text(container.querySelector('[data-sessions="bounce_rate"] [data-kpi-value]'))).toBe("25");
    expect(text(container.querySelector('[data-sessions="bounce_rate"]'))).toContain("25 of 100 visits with a page");
    expect(text(container.querySelector('[data-sessions="median_s"] [data-kpi-value]'))).toBe("33.3");
    expect(text(container.querySelector('[data-sessions="events_median"] [data-kpi-value]'))).toBe("7");
    const bars = text(container.querySelector('[data-barlist="session_buckets"]'));
    expect(bars).toContain("10-30s");
    expect(text(container.querySelector('[data-table="sessions_by_device"]'))).toContain("—");
    expect(text(container.querySelector('[data-table="sessions_list"]'))).toContain("/jobs");
  });
  it("no visit in range is 0 visits and says so; a null bounce rate is 'no data'", async () => {
    const empty = { ...sessions, sessions: 0, with_page_view: 0, bounces: 0, bounce_rate: null, by_source: [], by_device: [], list: [], distribution: { median_s: null, p90_s: null, events_per_session_median: null, buckets: [] } };
    const { container } = renderAt("?s=overview", server({ all: { ...ALL, sessions: empty } }));
    await waitFor(() => expect(text(container.querySelector('[data-sessions="sessions"] [data-kpi-value]'))).toBe("0"));
    expect(container.querySelector('[data-sessions="bounce_rate"] [data-stat="absent"]')).not.toBeNull();
    expect(text(container.querySelector("#sessions"))).toContain("No visit in this range.");
  });
  it("failed: its own message, the rest of the overview stays", async () => {
    const { container } = renderAt("?s=overview", server({ all: { ...ALL, errors: { sessions: "analytics_sessions: boom" } } }));
    await waitFor(() => expect(container.querySelector('#sessions [data-sessions="sessions"] [data-stat="failed"]')).not.toBeNull());
    expect(text(container.querySelector("#sessions [data-state=error]"))).toContain("boom");
    expect(container.querySelector('[data-kpi="visitors"] [data-kpi-value]')).not.toBeNull();
  });
});

describe("Raw events on the keyset pager", () => {
  const page = (n: number, offset: number) => Array.from({ length: n }, (_, i) => ({ event_id: `e${offset + i}`, at: "2026-12-27T14:00:00Z", name: "click", route: "/jobs", props: {} }));
  it("a full page offers Load older, which asks for the next page by (at, event_id); the last page says so", async () => {
    const asked: Array<Record<string, unknown> | undefined> = [];
    const invoke = server({
      raw_page: (args?: Record<string, unknown>) => {
        asked.push(args);
        return asked.length === 1
          ? { events: page(RAW_PAGE, 0), next: { before_at: "2026-12-27T14:00:00Z", before_id: "e399" } }
          : { events: page(3, RAW_PAGE), next: { before_at: "2026-12-27T14:00:00Z", before_id: "e402" } };
      },
    });
    const { container } = renderAt("?s=raw", invoke);
    await waitFor(() => expect(container.querySelector("[data-raw-more]")).not.toBeNull());
    expect(asked[0]).toMatchObject({ limit: RAW_PAGE / 4 });
    fireEvent.click(container.querySelector("[data-raw-more]")!);
    await waitFor(() => expect(text(container.querySelector("[data-raw-count]"))).toBe(`${RAW_PAGE + 3} row(s) shown, the last page.`));
    expect(asked[1]).toMatchObject({ before_at: "2026-12-27T14:00:00Z", before_id: "e399" });
    expect(container.querySelector("[data-raw-more]")).toBeNull();
    expect(container.querySelector('[data-raw-reader="v1"]')).toBeNull();
  });
  it("a server without raw_page pages by v1's time cursor and says so; a v1 page that is full offers Load older", async () => {
    const invoke = server({ raw: () => page(RAW_PAGE, 0) });
    const { container } = renderAt("?s=raw", invoke);
    await waitFor(() => expect(container.querySelector('[data-raw-reader="v1"]')).not.toBeNull());
    expect(container.querySelector("[data-raw-more]")).not.toBeNull();
  });
  it("a raw_page that fails for another reason is a failure, not a silent fall back to v1", async () => {
    const { container } = renderAt("?s=raw", server({ raw_page: new DashboardError("analytics_raw_page: canceling statement due to statement timeout", 502) }));
    await waitFor(() => expect(container.querySelector('[data-state="error"]')).not.toBeNull());
    expect(container.querySelector('[data-raw-reader="v1"]')).toBeNull();
    expect(notAppliedYet(new Error("analytics_raw_page: Could not find the function public.analytics_raw_page"), "analytics_raw_page")).toBe(true);
    expect(notAppliedYet(new Error("analytics_raw_page: timeout"), "analytics_raw_page")).toBe(false);
  });
});

describe("sign-up days", () => {
  it("v2 sends the owner's days with tz: laid on the zone's days; v1 without tz on UTC days", () => {
    const zoneDays = ["2026-12-21", "2026-12-22"], utc = ["2026-12-21", "2026-12-22", "2026-12-23"];
    expect(signUpDaysOf({ tz: "America/New_York", daily: [{ day: "2026-12-22", n: 4 }] }, zoneDays, utc)).toEqual({ zone: "America/New_York", days: [{ day: "2026-12-21", n: 0, filled: true }, { day: "2026-12-22", n: 4 }] });
    expect(signUpDaysOf({ daily: [] }, zoneDays, utc).days).toHaveLength(3);
  });
  it("the card names the zone it counted in", async () => {
    const all = { ...ALL, existing: { ...(ALL.existing as Row), sign_ups: { total: 500, in_range: 9, tz: "America/New_York", daily: [{ day: "2026-12-22", n: 4 }] } } };
    const { container } = renderAt("?s=overview", server({ all }));
    await waitFor(() => expect(container.querySelector("[data-sign-ups]")).not.toBeNull());
    expect(text(container.querySelector('section[aria-label="Sign-ups"] [data-basis]'))).toContain("America/New_York days");
  });
});
