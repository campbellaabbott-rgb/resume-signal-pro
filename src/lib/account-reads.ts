/**
 * EVERY ACCOUNT READ HAS A CLOCK (owner 2026-12-19: "make sure all of these
 * tools for the accounts work anytime someone uses them").
 *
 * A read that has not answered in READ_TIMEOUT_MS is treated as failed: the
 * card shows its own Try again. The request itself may still land later; every
 * caller ignores an answer that arrives after it gave up (its own cancel flag
 * or sequence number), so a late answer never overwrites a newer screen.
 */
export const READ_TIMEOUT_MS = 15_000;

export class ReadTimeout extends Error {
  constructor() { super("timeout"); this.name = "ReadTimeout"; }
}

/** The promise, or a ReadTimeout rejection after `ms`. */
export function withTimeout<T>(p: PromiseLike<T>, ms: number = READ_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new ReadTimeout()), ms);
    Promise.resolve(p).then(
      (v) => { clearTimeout(id); resolve(v); },
      (e) => { clearTimeout(id); reject(e); },
    );
  });
}

export const isTimeout = (e: unknown): boolean => e instanceof ReadTimeout;
