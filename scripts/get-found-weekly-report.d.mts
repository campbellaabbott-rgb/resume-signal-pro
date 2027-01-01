// Types for scripts/get-found-weekly-report.mjs (get-found round 41: the weekly report as text).

export type GetFoundAnswer = Record<string, any>;
export interface ReportWindow { key: "week" | "prev" | "month"; label: string; from: string; to: string }

export const DAY_MS: number;
/** The reader's answer inside whatever wrapped it (the function's {data}, a psql or SQL-editor row, or the answer itself). */
export function answerOf(raw: unknown): GetFoundAnswer;
/** The last 7 days, the 7 before them and the last 28 days, each ending at `now`. */
export function windowsAt(now: number): ReportWindow[];
/** Columns as wide as their widest cell; the first left-aligned, the rest right. */
export function table(head: string[], body: Array<Array<string | number>>): string;
/** The report's text. */
export function formatReport(parts: { week: unknown; prev?: unknown; month?: unknown; wow?: unknown; wowError?: string | null }, opts?: { tz?: string; hostRows?: number }): string;
/** The smallest week-before count a percent is given on (get-found round 43). */
export const MIN_BASE: number;
/** Two counts' change: a percent on a base of MIN_BASE or more, else a count. */
export function change(a: unknown, b: unknown): string;
/** One of get_found_week's compared numbers: the count change, then the server's percent when it gave one. */
export function changeOf(c: unknown): string;
/** get_found_week's answer inside whatever wrapped it, or null. */
export function weekAnswerOf(raw: unknown): GetFoundAnswer | null;
/** A by_path row's page (get-found round 42): the rest row says how many pages it folds. */
export function pathLabelOf(row: Record<string, unknown>): string;
/** A postgres:// URL as libpq's PG* variables. */
export function pgEnvOf(url: string): Record<string, string>;
