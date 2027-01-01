/**
 * THE FEW DATABASE SHAPES self-post USES, BEHIND ONE SMALL INTERFACE
 * (self-post R2).
 *
 * Every read and write goes through the service-role client (design §3: no
 * table is readable or writable by a client role; R1's triggers are the second
 * line). Production adapts supabase-js (`supabaseDb`); the tests adapt PGlite
 * running R1's own migration, so the triggers judge every write the code makes.
 *
 * A database error is THROWN as DbError (supabase-js returns errors; this
 * adapter never lets one pass unread -- project_lovable_deploys "supabase-js
 * RETURNS errors, never throws").
 */

export type Op = "eq" | "neq" | "in" | "gt" | "gte" | "lt" | "lte" | "is" | "ilike" | "fts";
export type Filter = [col: string, op: Op, val: unknown];

export interface SelectOpts {
  order?: { col: string; asc?: boolean };
  limit?: number;
}

export class DbError extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}

export interface Db {
  select<T = Row>(table: string, cols: string, filters: Filter[], opts?: SelectOpts): Promise<T[]>;
  /** Insert one row and return it; `ignoreConflictOn` makes a duplicate key a no-op that returns null. */
  insert<T = Row>(table: string, row: Row, opts?: { ignoreConflictOn?: string }): Promise<T | null>;
  update<T = Row>(table: string, patch: Row, filters: Filter[]): Promise<T[]>;
  upsert<T = Row>(table: string, row: Row, onConflict: string): Promise<T | null>;
  delete(table: string, filters: Filter[]): Promise<number>;
  rpc<T = unknown>(name: string, args: Record<string, unknown>): Promise<T>;
}

// deno-lint-ignore no-explicit-any
export type Row = Record<string, any>;

// deno-lint-ignore no-explicit-any
type Sb = any;

function applyFilters(q: Sb, filters: Filter[]): Sb {
  for (const [col, op, val] of filters) {
    if (op === "fts") q = q.textSearch(col, String(val), { config: "simple", type: "plain" });
    else if (op === "is") q = q.is(col, val);
    else q = q[op](col, val);
  }
  return q;
}

function check(error: { code?: string; message?: string } | null | undefined): void {
  if (error) throw new DbError(String(error.code ?? "db"), String(error.message ?? "database error").slice(0, 300));
}

/** supabase-js (service role) as a Db. */
export function supabaseDb(client: Sb): Db {
  return {
    async select(table, cols, filters, opts) {
      let q = applyFilters(client.from(table).select(cols), filters);
      if (opts?.order) q = q.order(opts.order.col, { ascending: opts.order.asc !== false });
      if (opts?.limit) q = q.limit(opts.limit);
      const { data, error } = await q;
      check(error);
      return (data ?? []) as never[];
    },
    async insert(table, row, opts) {
      if (opts?.ignoreConflictOn) {
        const { data, error } = await client.from(table).upsert(row, { onConflict: opts.ignoreConflictOn, ignoreDuplicates: true }).select("*");
        check(error);
        return (Array.isArray(data) ? data[0] ?? null : data ?? null) as never;
      }
      const { data, error } = await client.from(table).insert(row).select("*");
      check(error);
      return (Array.isArray(data) ? data[0] ?? null : data ?? null) as never;
    },
    async update(table, patch, filters) {
      const { data, error } = await applyFilters(client.from(table).update(patch), filters).select("*");
      check(error);
      return (data ?? []) as never[];
    },
    async upsert(table, row, onConflict) {
      const { data, error } = await client.from(table).upsert(row, { onConflict }).select("*");
      check(error);
      return (Array.isArray(data) ? data[0] ?? null : data ?? null) as never;
    },
    async delete(table, filters) {
      const { data, error } = await applyFilters(client.from(table).delete(), filters).select("*");
      check(error);
      return Array.isArray(data) ? data.length : 0;
    },
    async rpc(name, args) {
      const { data, error } = await client.rpc(name, args);
      check(error);
      return data as never;
    },
  };
}
