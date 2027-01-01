// The job board's serving window in days: a posting is served while its effective_posted is inside it.
// WINDOW-90 (owner 2026-12-31, "Let's do 90 days") moves it; until the round that moves it, it is 30.
// The database reads the same number from public.serving_window_days() (20261231210000). The census
// src/test/window-90-the-serving-window-is-one-number-everywhere.test.ts requires this, the SQL helper,
// the posting page's window and every other copy to agree, so a change here alone fails it.
export const SERVING_WINDOW_DAYS = 30;
export const SERVING_WINDOW_MS = SERVING_WINDOW_DAYS * 86_400_000;
