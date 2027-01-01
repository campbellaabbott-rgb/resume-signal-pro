/**
 * A small in-memory Supabase for the acct-1224-b tests: the tables the
 * account cards read and write, job-fit's fit-terms and fit-batch, the
 * fill-curve RPC and a signed-in session. Every write is recorded.
 */
type Row = Record<string, unknown>;

export const db = {
  tables: {} as Record<string, Row[]>,
  writes: [] as Array<{ table: string; op: string; row?: Row; patch?: Row; filters: Array<[string, unknown]> }>,
  reads: [] as Array<{ table: string; filters: Array<[string, unknown]> }>,
  invokes: [] as Array<{ fn: string; body: Row }>,
  terms: ["Data Analyst"] as string[],
  place: { kind: "near", label: "Chicago, IL", filter: { location: "Chicago", country: "US" }, wider: null } as unknown,
  fitOf: (id: string): number | null => Number(id.split(":")[2]) || 0,
  /** An update or delete matches no row (RLS hid it, another tab deleted it). */
  zeroRows: false,
  curves: [] as Row[],
  uid: "u1" as string | null,
};

export function resetDb() {
  db.tables = { user_profiles: [], user_scans: [], user_applications: [], user_job_searches: [] };
  db.writes = []; db.reads = []; db.invokes = [];
  db.terms = ["Data Analyst"];
  db.place = { kind: "near", label: "Chicago, IL", filter: { location: "Chicago", country: "US" }, wider: null };
  db.fitOf = (id: string) => Number(id.split(":")[2]) || 0;
  db.zeroRows = false;
  db.curves = [];
  db.uid = "u1";
}
resetDb();

let nextId = 1;
function query(table: string) {
  const st = { op: "select", filters: [] as Array<[string, unknown]>, patch: null as Row | null, row: null as Row | null, readBack: false, single: false };
  const rows = () => (db.tables[table] ?? []).filter((r) => st.filters.every(([k, v]) => !(k in r) || r[k] === v));
  const run = (): { data: unknown; error: unknown } => {
    if (st.op === "select") {
      db.reads.push({ table, filters: st.filters });
      const r = rows();
      return { data: st.single ? r[0] ?? null : r, error: null };
    }
    if (st.op === "insert") {
      const row = { id: `row-${nextId++}`, ...st.row };
      db.writes.push({ table, op: "insert", row: st.row!, filters: [] });
      (db.tables[table] ??= []).push(row);
      return { data: st.single ? row : null, error: null };
    }
    const hit = db.zeroRows ? [] : rows();
    db.writes.push({ table, op: st.op, patch: st.patch ?? undefined, filters: st.filters });
    if (st.op === "update") for (const r of hit) Object.assign(r, st.patch);
    if (st.op === "delete") db.tables[table] = (db.tables[table] ?? []).filter((r) => !hit.includes(r));
    return { data: st.readBack ? hit.map((r) => ({ id: r.id })) : null, error: null };
  };
  const q = {
    select: () => { if (st.op !== "select") st.readBack = true; return q; },
    eq: (k: string, v: unknown) => { st.filters.push([k, v]); return q; },
    not: () => q,
    in: () => q,
    is: () => q,
    order: () => q,
    limit: () => q,
    maybeSingle: () => { st.single = true; return Promise.resolve(run()); },
    insert: (row: Row) => { st.op = "insert"; st.row = row; return q; },
    update: (patch: Row) => { st.op = "update"; st.patch = patch; return q; },
    delete: () => { st.op = "delete"; return q; },
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
  };
  return q;
}

export const supabaseModule = {
  supabase: {
    from: (t: string) => query(t),
    rpc: async (fn: string) => (fn === "get_company_fill_curve" ? { data: db.curves, error: null } : { data: [], error: null }),
    functions: {
      invoke: async (fn: string, { body }: { body: Row }) => {
        db.invokes.push({ fn, body });
        if (fn === "job-fit" && body.action === "fit-terms") return { data: { terms: db.terms, placeSearch: db.place, years: 5 }, error: null };
        if (fn === "job-fit" && body.action === "fit-batch") {
          const ids = body.ids as string[];
          return { data: { fits: Object.fromEntries(ids.map((id) => [id, db.fitOf(id)])) }, error: null };
        }
        return { data: null, error: null };
      },
    },
    auth: {
      getSession: async () => ({ data: { session: db.uid ? { user: { id: db.uid } } : null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  },
};

export const RESUME = "Data Analyst with five years of SQL, Python and Tableau reporting for retail and logistics teams in Chicago, IL. ".repeat(2);
