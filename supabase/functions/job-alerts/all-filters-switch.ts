/**
 * AN EMAIL ALERT CARRIES EVERY FILTER THE BOARD CAN SEND (accounts-tools
 * round 4; review H1 of 2026-12-28 named the gap).
 *
 * The no-account alert kept six filters (the words, field, employers, one
 * country, one work mode, the place) and the board's dialog named every other
 * one as "can't include". With this switch on, alert.ts keeps the rest the
 * saved-search digest already forwards (level, years, pay floor and ceiling,
 * pay basis, stated pay, unstated-pay widening, employment type, department,
 * hiring system, no agencies, freshness, several countries or modes, the
 * unsorted widening), the send forwards them to the board, the board link in
 * the mail opens the same search, and /jobs stops naming them as left out.
 *
 * OFF until the owner says so (owner step in docs/accounts-tools-1229/
 * register.md, round 4): it changes what an alert MAILS, so it is a reviewed
 * commit plus a deploy of job-alerts and a site publish, as REMINDER_MAIL_ON
 * and APPLY_AGENT_ON are. Off, every alert is kept, keyed and mailed exactly
 * as before. Typed `boolean`, not its literal, so the dormant branch still
 * type-checks as reachable. Imported by the site (Jobs.tsx) as well.
 */
export const JOB_ALERT_ALL_FILTERS_ON: boolean = false;
