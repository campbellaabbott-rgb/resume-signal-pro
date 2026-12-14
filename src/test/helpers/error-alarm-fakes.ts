/**
 * An in-memory error log and mail doors for check-error-spikes, run as it
 * ships (loadEdgeHandler) by the ops-alarm lane's tests.
 *
 * The fake answers what the handler asks for and nothing else: the window
 * read (select, gte, order, limit), the baseline's exact counts (select with
 * count and head, eq, in, gte, lt), the spike reader over the same rows with
 * 20251223173908's arithmetic, and mail_door_take / mail_door_give with
 * 20261004100000's and 20261103165000's rules (a door or bucket of 1 to 64
 * characters, or the call raises; a knock counts, a count past p_max is
 * refused, a give never goes below zero). Time does not pass inside a test, so
 * a door's six hours never end unless the test ends them.
 */
export type ErrorRow = {
  id: string;
  created_at: string;
  error_type: string;
  error_code: string;
  error_message: string | null;
  http_status: number | null;
  function_name: string | null;
  visitor_id: string | null;
};

export type Mail = { from: string; to: unknown; subject: string; text: string };

let seq = 0;

/** One error row, `minutesAgo` before now. */
export const errorRow = (o: { type?: string; code: string; fn?: string | null; visitor?: string | null; minutesAgo?: number; message?: string }): ErrorRow => ({
  id: `e-${++seq}`,
  created_at: new Date(Date.now() - (o.minutesAgo ?? 2) * 60_000).toISOString(),
  error_type: o.type ?? "http",
  error_code: o.code,
  error_message: o.message ?? `${o.code} happened`,
  http_status: null,
  function_name: o.fn === undefined ? null : o.fn,
  visitor_id: o.visitor ?? null,
});

/** `n` copies of one row's shape. */
export const many = (n: number, o: Parameters<typeof errorRow>[0]): ErrorRow[] => Array.from({ length: n }, () => errorRow(o));

type Filter = (r: ErrorRow) => boolean;

/** mail_door_take's and mail_door_give's argument check: what they raise 22023 for. */
const doorArgsBad = (a: Record<string, unknown>, take: boolean): boolean => {
  const len = (v: unknown) => (typeof v === "string" ? v.length : 0);
  if (len(a.p_door) < 1 || len(a.p_door) > 64 || len(a.p_bucket) < 1 || len(a.p_bucket) > 64) return true;
  const w = Number(a.p_window_minutes);
  if (!Number.isInteger(w) || w < 1 || w > 43200) return true;
  if (take) {
    const m = Number(a.p_max);
    if (!Number.isInteger(m) || m < 1 || m > 100000) return true;
  }
  return false;
};

class Query implements PromiseLike<{ data: unknown; error: null; count?: number | null }> {
  private filters: Filter[] = [];
  private head = false;
  private counted = false;
  private desc = false;
  private cap = Infinity;
  constructor(private rows: () => ErrorRow[], private onDelete?: (f: Record<string, unknown>) => void) {}
  select(_cols?: string, opts?: { count?: string; head?: boolean }) { this.head = !!opts?.head; this.counted = !!opts?.count; return this; }
  eq(col: string, v: unknown) { this.filters.push((r) => (r as Record<string, unknown>)[col] === v); this.eqs[col] = v; return this; }
  in(col: string, vs: unknown[]) { this.filters.push((r) => vs.includes((r as Record<string, unknown>)[col])); return this; }
  gte(col: string, v: string) { this.filters.push((r) => String((r as Record<string, unknown>)[col]) >= v); return this; }
  lt(col: string, v: string) { this.filters.push((r) => String((r as Record<string, unknown>)[col]) < v); return this; }
  order(_col: string, o?: { ascending?: boolean }) { this.desc = o?.ascending === false; return this; }
  limit(n: number) { this.cap = n; return this; }
  delete() { this.deleting = true; return this; }
  private deleting = false;
  private eqs: Record<string, unknown> = {};
  then<A = { data: unknown; error: null }, B = never>(ok?: ((v: { data: unknown; error: null; count?: number | null }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return Promise.resolve().then(() => {
      if (this.deleting) { this.onDelete?.({ ...this.eqs }); return { data: null, error: null }; }
      let list = this.rows().filter((r) => this.filters.every((f) => f(r)));
      list.sort((a, b) => (this.desc ? b.created_at.localeCompare(a.created_at) : a.created_at.localeCompare(b.created_at)));
      list = list.slice(0, this.cap);
      if (this.head) return { data: null, error: null, count: this.counted ? list.length : null };
      return { data: list.map((r) => ({ ...r })), error: null };
    }).then(ok, no);
  }
}

/** The database and the mail provider check-error-spikes reaches, in memory. */
export class AlarmWorld {
  rows: ErrorRow[] = [];
  /** Hits per `${door}|${bucket}`, as mail_door_counts holds them. */
  doors = new Map<string, number>();
  /** Every knock, in order. */
  knocks: Array<{ bucket: string; max: number; due: boolean }> = [];
  /** Knocks and gives the database would have raised on, as their buckets. */
  refusedArgs: string[] = [];
  given: string[] = [];
  /** main's way of giving its one door back: a delete of the bucket's row. */
  deleted: Array<Record<string, unknown>> = [];
  mails: Mail[] = [];
  /** Senders the provider refuses. */
  refuse = new Set<string>();
  /** Queries other than the window read, so a test can see what a run cost. */
  counts = 0;

  add(...lists: ErrorRow[][]) { for (const l of lists) this.rows.push(...l); return this; }
  /** A door's six hours end. */
  endCooldowns() { this.doors.clear(); }

  client() {
    const world = this;
    return {
      rpc: async (fn: string, a: Record<string, unknown> = {}) => {
        await Promise.resolve();
        if (fn === "alerts_cron_key_matches") return { data: true, error: null };
        if (fn === "detect_user_error_spikes") return { data: world.spikes(Number(a.p_spike_threshold), Number(a.p_recent_minutes), Number(a.p_baseline_hours)), error: null };
        if (fn === "get_error_diagnostics") return { data: [], error: null };
        if ((fn === "mail_door_take" || fn === "mail_door_give") && doorArgsBad(a, fn === "mail_door_take")) {
          world.refusedArgs.push(String(a.p_bucket));
          return { data: null, error: { message: `${fn}: invalid arguments`, code: "22023" } };
        }
        if (fn === "mail_door_take") {
          const key = `${a.p_door}|${a.p_bucket}`;
          const hits = (world.doors.get(key) ?? 0) + 1;
          world.doors.set(key, hits);
          const due = hits <= Number(a.p_max);
          world.knocks.push({ bucket: String(a.p_bucket), max: Number(a.p_max), due });
          return { data: due, error: null };
        }
        if (fn === "mail_door_give") {
          const key = `${a.p_door}|${a.p_bucket}`;
          const hits = world.doors.get(key) ?? 0;
          world.given.push(String(a.p_bucket));
          if (hits > 0) world.doors.set(key, hits - 1);
          return { data: hits > 0, error: null };
        }
        if (fn === "log_error_telemetry") {
          world.rows.push({ ...errorRow({ type: String(a.p_error_type), code: String(a.p_error_code), fn: String(a.p_function_name ?? ""), minutesAgo: 0 }) });
          return { data: true, error: null };
        }
        return { data: null, error: { message: `fake: no rpc ${fn}` } };
      },
      from: (table: string) => {
        if (table === "mail_door_counts") {
          return new Query(() => [], (f) => { world.deleted.push(f); world.doors.delete(`${f.door}|${f.bucket}`); });
        }
        if (table !== "error_telemetry") throw new Error(`fake: no table ${table}`);
        const q = new Query(() => world.rows);
        const select = q.select.bind(q);
        q.select = (cols?: string, opts?: { count?: string; head?: boolean }) => { if (opts?.head) world.counts++; return select(cols, opts); };
        return q;
      },
    };
  }

  /** detect_user_error_spikes (20251223173908) over the rows. */
  spikes(threshold: number, recentMinutes: number, baselineHours: number) {
    const now = Date.now();
    const recentFrom = new Date(now - recentMinutes * 60_000).toISOString();
    const baseFrom = new Date(now - baselineHours * 3_600_000).toISOString();
    const byVisitor = new Map<string, ErrorRow[]>();
    for (const r of this.rows) {
      if (!r.visitor_id || !(r.created_at > recentFrom)) continue;
      byVisitor.set(r.visitor_id, [...(byVisitor.get(r.visitor_id) ?? []), r]);
    }
    return [...byVisitor.entries()].filter(([, rs]) => rs.length >= threshold).map(([visitor, rs]) => {
      const before = this.rows.filter((r) => r.visitor_id === visitor && r.created_at > baseFrom && r.created_at <= recentFrom).length;
      const hourly = before / baselineHours;
      const perHour = rs.length / (recentMinutes / 60);
      return {
        visitor_id: visitor, recent_error_count: rs.length, baseline_hourly_rate: hourly,
        spike_multiplier: hourly === 0 ? rs.length : perHour / hourly,
        recent_error_types: [...new Set(rs.map((r) => r.error_type))], last_error_at: rs[0].created_at,
        is_spike: hourly === 0 ? rs.length >= threshold : perHour > hourly * 3,
      };
    });
  }

  /** The mail provider's raw API, as check-error-spikes calls it. */
  fetch() {
    return async (url: string, init: { body: string }) => {
      if (url !== "https://api.resend.com/emails") throw new Error(`fake: unexpected fetch ${url}`);
      const m = JSON.parse(init.body) as Mail;
      this.mails.push(m);
      return new Response("{}", { status: this.refuse.has(m.from) ? 403 : 200 });
    };
  }
}

export const ALARM_ENV: Record<string, string> = {
  SUPABASE_URL: "https://harness.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service_harness",
  ADMIN_EMAIL: "owner@example.com",
  RESEND_API_KEY: "re_harness",
  ADMIN_API_KEY: "admin-key-harness-0123456789",
};

/** The scheduler's call: the alerts cron key, as 20261008128000 sends it. */
export const cronRun = (handler: (r: Request) => Promise<Response>) => async () =>
  (await handler(new Request("https://harness.supabase.co/functions/v1/check-error-spikes", {
    method: "POST", headers: { "content-type": "application/json", "x-alerts-cron": "a".repeat(64) }, body: "{}",
  }))).json() as Promise<Record<string, unknown>>;
