/**
 * ROUND 6: EVERY OUTCOME THE DASHBOARD SHOWS, AGAINST ITS OWN TABLE.
 *
 * analytics_outcomes_reconcile (20261230150000) puts each outcome's dashboard
 * number (read from the dashboard's own readers) beside a recount from the
 * outcome's own table, with the difference and what each side counts. These
 * cases hold every row to rows written here by hand: empty, a full range with
 * known differences (a second tab's sign_up, a robot's apply, a Stripe
 * redelivery, a test-mode session, an alert asked for twice), a reader that
 * fails, a capped table, and the client roles refused. R6-01: a refused,
 * failed or unscored check is not a Check fit in any reader. R6-03: the
 * writer's day marker never inserts one day twice.
 */
import { describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { freshDb, ingest, one } from "./db";
import type { Row as EventRow } from "./oracle";

const id = (k: number, n: number) => `${k.toString(16).padStart(8, "0")}-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const FROM = "2026-03-02T05:00:00.000Z", TO = "2026-03-09T05:00:00.000Z";
const IN = (h: number) => new Date(Date.parse(FROM) + h * 3_600_000).toISOString();
const BEFORE = "2026-02-20T12:00:00.000Z";
let n = 0;
const ev = (at: string, name: string, extra: Partial<EventRow> = {}): EventRow => ({
  event_id: id(2, ++n), at, name, route: "/jobs", element: null, target_kind: null, target_id: null, search_id: null, position: null, props: {},
  visitor_id: id(1, 1), user_id: null, session_id: id(4, 1), seq: n, source_class: "direct", referrer: null, utm_source: null, utm_medium: null, utm_campaign: null,
  country: "US", language: null, timezone: null, device: "desktop", browser: "Chrome", os: null, screen: null, is_bot: false, bot_reason: null, consent: "automatic", ...extra,
});

interface Outcome { key: string; kind: "card" | "events"; status: string; dashboard_n: number | null; source_n: number | null; diff: number | null; error?: string | null; extra: Record<string, number | null>; basis: { dashboard: string | null; source: string | null } }
interface Answer { outcomes: Outcome[]; summary: Record<string, number> }
const KEYS = ["sign_ups_card", "sign_ups_days", "sign_up_events", "checkouts_card", "purchases", "upgrades", "purchases_in_visits", "fits", "applies",
  "tracker_card", "tracker_from_postings", "email_alerts_card", "alert_requests", "alert_confirmations", "saved_searches_card", "saved_search_events"];

const reconcile = (db: PGlite, from = FROM, to = TO) => one<Answer>(db, "SELECT public.analytics_outcomes_reconcile($1::timestamptz, $2::timestamptz) AS x", [from, to]);
const byKey = (a: Answer) => Object.fromEntries(a.outcomes.map((o) => [o.key, o])) as Record<string, Outcome>;
const pair = (o: Outcome) => [o.status, o.dashboard_n, o.source_n, o.diff];

/** The production tables the stand-ins lack, as their own migrations shape them (the columns read here). */
const MORE = `
  CREATE TABLE public.webhook_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(), event_type text NOT NULL,
    event_id text NOT NULL UNIQUE, payload jsonb, processed boolean DEFAULT false);
  CREATE TABLE public.payment_revocations (payment_intent_id text PRIMARY KEY, reason text NOT NULL, stripe_session_id text, created_at timestamptz NOT NULL DEFAULT now());
  ALTER TABLE public.job_alerts ADD COLUMN confirmed_at timestamptz;
`;

async function seeded(): Promise<PGlite> {
  const db = await freshDb();
  await db.exec(MORE);
  const U = [id(9, 1), id(9, 2), id(9, 3), id(9, 4)];
  // Accounts: three made in the range, one before it.
  await db.query(`INSERT INTO auth.users (id, created_at) VALUES ($1, $5), ($2, $6), ($3, $7), ($4, $8)`, [...U, IN(1), IN(30), IN(100), BEFORE]);
  await ingest(db, [
    // U1 signed up and the confirm link signed them in again in a second tab: two sign_up events, one person.
    ev(IN(1.01), "sign_up", { user_id: U[0] }), ev(IN(1.05), "sign_up", { user_id: U[0], session_id: id(4, 2) }),
    ev(IN(30.01), "sign_up", { user_id: U[1], visitor_id: id(1, 2), session_id: id(4, 3) }),
    // U3 made an account where the site was not recording: no event. A robot's sign_up is never a person's.
    ev(IN(31), "sign_up", { user_id: id(9, 9), visitor_id: id(1, 9), session_id: id(4, 9), is_bot: true, bot_reason: "ua" }),
    // Apply clicks: two people, one robot (the board's own table holds all three).
    ev(IN(2), "apply_click", { target_kind: "job", target_id: "p1" }), ev(IN(3), "apply_click", { target_kind: "job", target_id: "p2" }),
    ev(IN(4), "apply_click", { visitor_id: id(1, 8), session_id: id(4, 8), is_bot: true, bot_reason: "ua" }),
    // Check fits: two scores and one the allowance refused.
    ev(IN(5), "check_fit_scored", { user_id: U[0] }), ev(IN(5.1), "check_fit_scored", { user_id: U[0] }), ev(IN(5.2), "check_fit_limited", { visitor_id: id(1, 3), session_id: id(4, 4) }),
    // The tracker: one saved, one marked Applied as it was saved.
    ev(IN(6), "job_saved", { user_id: U[0] }), ev(IN(6.1), "applied_marked", { user_id: U[0] }),
    // Purchases: the success page loaded twice for one session.
    ev(IN(7), "funnel:conversion_funnel.purchase_completed", { props: { stripeSessionId: "cs_test_A" } }),
    ev(IN(7.01), "funnel:conversion_funnel.purchase_completed", { props: { stripeSessionId: "cs_test_A" } }),
    // Alerts: the same address asked twice (one row), another once; one confirmed.
    ev(IN(8), "funnel:job_board.alert_sent_board"), ev(IN(8.5), "funnel:job_board.alert_sent_board"), ev(IN(9), "funnel:job_board.alert_sent_posting"),
    ev(IN(10), "funnel:job_board.alert_confirmed"),
    ev(IN(11), "saved_search_created", { user_id: U[1], visitor_id: id(1, 2), session_id: id(4, 3) }),
  ]);
  await db.query(`INSERT INTO public.job_board_search_clicks (posting_id, kind, at) VALUES ('p1', 'apply', $1), ('p2', 'apply', $2), ('p3', 'apply', $3), ('p4', 'open', $3), ('p5', 'apply', $4)`,
    [IN(2), IN(3), IN(4), BEFORE]);
  await db.query(`INSERT INTO public.user_applications (user_id, job_id, status, created_at) VALUES ($1, 'p1', 'saved', $2), ($1, 'p2', 'applied', $3), ($1, NULL, 'applied', $4), ($1, 'p0', 'saved', $5)`,
    [U[0], IN(6), IN(6.1), IN(6.2), BEFORE]);
  await db.query(`INSERT INTO public.job_alerts (email, status, created_at, confirmed_at) VALUES ('a@x.test', 'confirmed', $1, $2), ('b@x.test', 'pending', $3, NULL), ('c@x.test', 'confirmed', $4, $5)`,
    [IN(8), IN(10), IN(9), BEFORE, BEFORE]);
  await db.query(`INSERT INTO public.user_job_searches (user_id, name, created_at) VALUES ($1, 'nurse', $2), ($1, 'old', $3)`, [U[1], IN(11), BEFORE]);
  await db.query(`INSERT INTO public.checkout_starts (stripe_session_id, product_type, created_at) VALUES ('cs_test_A', 'full_analysis', $1), ('cs_test_B', 'pro_subscription', $2), ('cs_test_X', 'full_analysis', $3)`,
    [IN(6.9), IN(12), IN(13)]);
  const hook = (eid: string, type: string, at: string, payload: Record<string, unknown>) =>
    db.query(`INSERT INTO public.webhook_events (event_id, event_type, created_at, payload) VALUES ($1, $2, $3, $4::jsonb)`, [eid, type, at, JSON.stringify(payload)]);
  // A paid, then a second paid event for the same session (Stripe's retry of a failed delivery is the same event id, so
  // one row; two events naming one session must still be one purchase); B a paid Pro subscription named only by checkout_starts; C test mode;
  // D completed unpaid; E paid before the range, its async event inside it (not a purchase of this range).
  await hook("evt_1", "checkout.session.completed", IN(7), { id: "cs_test_A", payment_status: "paid", livemode: true, mode: "payment" });
  await hook("evt_2", "checkout.session.completed", IN(7.5), { id: "cs_test_A", payment_status: "paid", livemode: true, mode: "payment" });
  await hook("evt_3", "checkout.session.completed", IN(12.1), { id: "cs_test_B", payment_status: "paid", livemode: true, mode: "subscription" });
  await hook("evt_4", "checkout.session.completed", IN(14), { id: "cs_test_C", payment_status: "paid", livemode: false, mode: "payment" });
  await hook("evt_5", "checkout.session.completed", IN(15), { id: "cs_test_D", payment_status: "unpaid", livemode: true, mode: "payment" });
  await hook("evt_6", "checkout.session.completed", BEFORE, { id: "cs_test_E", payment_status: "paid", livemode: true, mode: "payment" });
  await hook("evt_7", "checkout.session.async_payment_succeeded", IN(16), { id: "cs_test_E", payment_status: "paid", livemode: true, mode: "payment" });
  await db.query(`INSERT INTO public.payment_revocations (payment_intent_id, reason, stripe_session_id) VALUES ('pi_1', 'refunded', 'cs_test_A')`);
  // The funnel table, as the webhook and the success page write it: one per paid session.
  await db.query(`INSERT INTO public.ab_test_events (test_name, variant, event_type, visitor_id, created_at) VALUES
    ('conversion_funnel', 'purchase_completed', 'conversion', 'v1', $1), ('conversion_funnel', 'purchase_completed', 'conversion', 'v2', $2),
    ('product_conversion', 'pro', 'conversion', 'v2', $2), ('product_conversion', 'full_analysis', 'conversion', 'v1', $1)`, [IN(7), IN(12.1)]);
  return db;
}

describe("analytics_outcomes_reconcile", () => {
  it("answers all sixteen outcomes on an empty database: every card 0 against 0, Check fits with no table, nothing failed", { timeout: 60_000 }, async () => {
    const db = await freshDb();
    const a = await reconcile(db);
    expect(a.outcomes.map((o) => o.key)).toEqual(KEYS);
    const o = byKey(a);
    for (const k of ["sign_ups_card", "sign_ups_days", "checkouts_card", "tracker_card", "email_alerts_card", "saved_searches_card"]) expect(pair(o[k]), k).toEqual(["match", 0, 0, 0]);
    expect(o.fits.status).toBe("no_source");
    expect(o.fits.basis.source).toMatch(/no row per score/);
    // The stand-in database has no webhook_events: said as no table, never as 0.
    for (const k of ["purchases", "upgrades", "purchases_in_visits"]) expect([o[k].status, o[k].source_n], k).toEqual(["no_source", null]);
    expect(o.purchases.basis.source).toMatch(/not in this database/);
    expect(a.summary.failed).toBe(0);
    expect(a.summary.checked).toBe(16);
    await db.close();
  });

  it("puts each outcome beside its own table, with each difference the bases explain", { timeout: 60_000 }, async () => {
    const db = await seeded();
    const o = byKey(await reconcile(db));
    // Sign-ups: the card is auth.users; the site recorded two of the three, once each.
    expect(pair(o.sign_ups_card)).toEqual(["match", 3, 3, 0]);
    expect(pair(o.sign_ups_days)).toEqual(["match", 3, 3, 0]);
    expect(pair(o.sign_up_events)).toEqual(["differ", 2, 3, -1]);
    expect(o.sign_up_events.extra).toMatchObject({ events: 3, accounts_with_an_event: 2, accounts_without_an_event: 1 });
    // Checkouts and purchases.
    expect(pair(o.checkouts_card)).toEqual(["match", 3, 3, 0]);
    expect(pair(o.purchases)).toEqual(["match", 2, 2, 0]);
    expect(o.purchases.extra).toMatchObject({ test_mode_left_out: 1, refunded_or_disputed_later: 1, one_time: 1, shown_in_funnel_table: 2, test_session_rows: 0 });
    expect(pair(o.upgrades)).toEqual(["match", 1, 1, 0]);
    expect(pair(o.purchases_in_visits)).toEqual(["match", 1, 1, 0]);
    // Check fits: two scores (the refused one is not a fit), and no table to recount.
    expect([o.fits.status, o.fits.dashboard_n, o.fits.source_n, o.fits.diff]).toEqual(["no_source", 2, null, null]);
    // Applies: the robot's click is in the board's table, not on the Humans-only card.
    expect(pair(o.applies)).toEqual(["differ", 2, 3, -1]);
    // The tracker: three rows added, two from a posting; the events are one save and one marked Applied.
    expect(pair(o.tracker_card)).toEqual(["match", 3, 3, 0]);
    expect(pair(o.tracker_from_postings)).toEqual(["match", 2, 2, 0]);
    expect(o.tracker_from_postings.extra).toMatchObject({ jobs_saved_card: 1, job_saved: 1, applied_marked: 1 });
    // Alerts: an address that asked twice is one row.
    expect(pair(o.email_alerts_card)).toEqual(["match", 2, 2, 0]);
    expect(pair(o.alert_requests)).toEqual(["differ", 3, 2, 1]);
    expect(pair(o.alert_confirmations)).toEqual(["match", 1, 1, 0]);
    expect(pair(o.saved_searches_card)).toEqual(["match", 1, 1, 0]);
    expect(pair(o.saved_search_events)).toEqual(["match", 1, 1, 0]);
    // Every row says what both sides count.
    for (const x of Object.values(o)) { expect(x.basis.dashboard, x.key).toBeTruthy(); expect(x.basis.source, x.key).toBeTruthy(); }
    await db.close();
  });

  it("returns counts only: no address, account id or payment detail", { timeout: 60_000 }, async () => {
    const db = await seeded();
    const text = JSON.stringify(await reconcile(db));
    expect(text).not.toMatch(/@x\.test|cs_test_|pi_1|0{8}9-0000/);
    await db.close();
  });

  it("a reader that fails marks its own rows failed with its message; the rest still answer", { timeout: 60_000 }, async () => {
    const db = await seeded();
    // analytics_existing reads user_job_searches.created_at: without it, every card it feeds cannot be read.
    await db.exec("ALTER TABLE public.user_job_searches RENAME COLUMN created_at TO made_at");
    const a = await reconcile(db);
    const o = byKey(a);
    expect(a.outcomes.map((x) => x.key)).toEqual(KEYS);
    for (const k of ["sign_ups_card", "sign_ups_days", "checkouts_card", "tracker_card", "email_alerts_card", "saved_searches_card"]) {
      expect(o[k].status, k).toBe("failed");
      expect(o[k].error, k).toMatch(/analytics_existing/);
    }
    expect(o.saved_search_events.status).toBe("failed");
    expect(pair(o.applies)).toEqual(["differ", 2, 3, -1]);
    expect(pair(o.sign_up_events)).toEqual(["differ", 2, 3, -1]);
    // Purchases and upgrades count ab_test_events themselves, so they still answer.
    expect(pair(o.purchases)).toEqual(["match", 2, 2, 0]);
    expect(o.purchases.extra.shown_in_funnel_table).toBeNull();
    expect(a.summary.failed).toBe(7);
    await db.close();
  });

  it("a table the card caps shows its difference plainly (Checkouts started lists at most 200 rows)", { timeout: 60_000 }, async () => {
    const db = await freshDb();
    await db.query(`INSERT INTO public.checkout_starts (stripe_session_id, product_type, origin_path, created_at)
      SELECT 'cs_' || g, 'p' || g, '/x' || g, $1::timestamptz FROM generate_series(1, 205) g`, [IN(3)]);
    const o = byKey(await reconcile(db));
    expect(pair(o.checkouts_card)).toEqual(["differ", 200, 205, -5]);
    expect(o.checkouts_card.extra.list_cap).toBe(200);
    await db.close();
  });

  it("purchases are counted from the funnel table itself, not from its 500-group list where a few purchases sort last; test-session rows are named", { timeout: 60_000 }, async () => {
    const db = await freshDb();
    await db.query(`INSERT INTO public.ab_test_events (test_name, variant, event_type, created_at)
      SELECT 'client_error', 'e' || g, 'view', $1::timestamptz FROM generate_series(1, 510) g, generate_series(1, 2) k`, [IN(2)]);
    await db.query(`INSERT INTO public.ab_test_events (test_name, variant, event_type, metadata, created_at) VALUES
      ('conversion_funnel', 'purchase_completed', 'conversion', '{"stripeSessionId": "cs_live_1"}', $1),
      ('conversion_funnel', 'purchase_completed', 'conversion', '{"stripeSessionId": "cs_test_2"}', $1)`, [IN(3)]);
    const o = byKey(await reconcile(db));
    expect(o.purchases.dashboard_n).toBe(2);
    expect(o.purchases.extra).toMatchObject({ test_session_rows: 1, shown_in_funnel_table: null });
    await db.close();
  });

  it("refuses a range that ends before it starts", { timeout: 60_000 }, async () => {
    const db = await freshDb();
    await expect(reconcile(db, TO, FROM)).rejects.toThrow(/from must be before to/);
    await db.close();
  });

  it("is the service role's alone: anon and authenticated cannot call it or its row builders", { timeout: 60_000 }, async () => {
    const db = await freshDb();
    for (const fn of ["analytics_outcomes_reconcile(timestamptz,timestamptz)", "analytics_outcome_row(text,text,text,bigint,bigint,text,text,jsonb)", "analytics_outcome_failed(text,text,text,text)"]) {
      for (const role of ["anon", "authenticated"]) expect(await one<boolean>(db, `SELECT has_function_privilege('${role}', 'public.${fn}', 'EXECUTE') AS x`), `${role} ${fn}`).toBe(false);
      expect(await one<boolean>(db, `SELECT has_function_privilege('service_role', 'public.${fn}', 'EXECUTE') AS x`), fn).toBe(true);
    }
    await db.close();
  });
});

describe("R6-03: a batch with many events on one day never fails the writer", () => {
  it("marks the day once per call, however the clock moves between rows (v2 failed about one run in seven)", { timeout: 60_000 }, async () => {
    const db = await freshDb();
    for (let k = 0; k < 30; k++) {
      await db.query("SELECT public.analytics_mark_days(ARRAY(SELECT $1::timestamptz + g * interval '1 second' FROM generate_series(1, 2000) g))", [IN(1)]);
    }
    expect(await one<number>(db, "SELECT dirty_n AS x FROM public.analytics_rollup_days WHERE day = '2026-03-02'")).toBe(30);
    // And through the writer: forty events of one visit on one day, ten batches.
    for (let k = 0; k < 10; k++) {
      const r = await ingest(db, Array.from({ length: 40 }, (_, j) => ev(IN(1 + k * 0.01 + j * 0.0001), "page_view")));
      expect(r.recorded).toBe(40);
    }
    await db.close();
  });
});

describe("R6-01: a Check fit is a score that came back, in every reader", () => {
  it("the search terms, conversion and insights tables leave out a refused, failed or unscored check", { timeout: 60_000 }, async () => {
    const db = await freshDb();
    const sid = id(7, 1), A = id(1, 21), B = id(1, 22);
    await ingest(db, [
      ev(IN(1), "board_search", { visitor_id: A, session_id: id(4, 21), search_id: sid, props: { kind: "search", q: "nurse", results: 5 } }),
      ev(IN(1.1), "check_fit_limited", { visitor_id: A, session_id: id(4, 21), search_id: sid }),
      ev(IN(1.2), "check_fit_failed", { visitor_id: A, session_id: id(4, 21), search_id: sid }),
      ev(IN(1.3), "check_fit_unscored", { visitor_id: A, session_id: id(4, 21), search_id: sid }),
      ev(IN(2), "board_search", { visitor_id: B, session_id: id(4, 22), search_id: id(7, 2), props: { kind: "search", q: "nurse", results: 5 } }),
      ev(IN(2.1), "check_fit_scored", { visitor_id: B, session_id: id(4, 22), search_id: id(7, 2) }),
    ]);
    const s = await one<{ site: { terms: Array<{ q: string; fits: number }> } }>(db, "SELECT public.analytics_searches($1, $2, '{}'::jsonb, 50) AS x", [FROM, TO]);
    expect(s.site.terms.find((t) => t.q === "nurse")?.fits).toBe(1);
    const c = await one<{ rows: Array<{ actors: number; fitted: number }> }>(db, "SELECT public.analytics_conversion($1, $2, '{}'::jsonb, 'source_class', 50) AS x", [FROM, TO]);
    expect([c.rows[0].actors, c.rows[0].fitted]).toEqual([2, 1]);
    const i = await one<{ conversion: { by_source: Array<{ fitted: number }> }; time_to_value: { actors: number; reached: number } }>(db,
      "SELECT public.analytics_insights($1, $2, '{}'::jsonb) AS x", [FROM, TO]);
    expect(i.conversion.by_source[0].fitted).toBe(1);
    expect([i.time_to_value.actors, i.time_to_value.reached]).toEqual([2, 1]);
    await db.close();
  });
});
