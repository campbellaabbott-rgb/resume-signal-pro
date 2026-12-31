/**
 * self-post's numbers, in one place (design §2.2, §4 "Rate limits", §12.1,
 * owner answers 2026-12-31). Every limit is counted through mail_door_take
 * (20261004100000): atomic, service-role only, a fixed window per (door, bucket).
 */

/** The poster terms version the function stores (design §7.1, review L8). Held equal to src/config/terms.ts by a guard test. */
export const SELF_POST_TERMS_VERSION = "2026-12-31";

/** A work-address proof is current for this long; creating, editing or renewing needs a current one. */
export const PROOF_DAYS = 180;
export const CODE_MINUTES = 30;
export const CODE_TRIES = 5;
export const RESEND_AFTER_SEC = 60;

/** The server switches: job_board_meta rows (design §2.1, §12.8). Absent or anything but true = closed. */
export const FLAG_ROLES = "self_post_open";
export const FLAG_PROJECTS = "self_post_projects_open";

/** [door, max, window minutes]. Doors are ≤ 64 chars (mail_door_take's own check). */
export const LIMITS = {
  // verification codes (§2.2)
  codePerAddress: ["sp-code-addr", 3, 60],
  codePerAccount: ["sp-code-acct", 5, 1440],
  codePerNetwork: ["sp-code-net", 20, 60],
  // An alarm-sized ceiling, not the throttle (review 6): 300 let ~60 free accounts stop every verification for a day.
  codeOverall: ["sp-code-all", 5000, 1440],
  // Every code guess, counted atomically before it is compared (review 1), and confirms per account.
  domainTries: ["sp-dom-tries", 5, 30],
  confirmPerAccount: ["sp-confirm-acct", 30, 60],
  // submissions: create/edit/renew (§4)
  submitPerAccount: ["sp-submit-acct", 20, 60],
  submitPerNetwork: ["sp-submit-net", 60, 60],
  // new posts (a first submit of a post never shown before)
  newPerAccountDay: ["sp-new-acct", 10, 1440],
  newPerDomainDayDirect: ["sp-new-dom", 25, 1440],
  newPerDomainDayAgency: ["sp-new-dom-ag", 50, 1440],
  // drafts and reads: generous, there to stop a loop, not a person
  draftPerAccount: ["sp-draft-acct", 240, 60],
  callsPerNetwork: ["sp-calls-net", 900, 60],
  // the owner's test path
  adminTest: ["sp-admin-test", 60, 60],
} as const satisfies Record<string, readonly [string, number, number]>;

/** Live caps per domain (§4): over → "close some first". */
export const LIVE_CAP_DIRECT = 50;
export const LIVE_CAP_AGENCY = 200;
/** Individuals (owner answer Q6): 2 live projects, 4 a month. */
export const INDIVIDUAL_LIVE_CAP = 2;
export const INDIVIDUAL_MONTH_CAP = 4;

export const MAX_BODY_BYTES = 64_000;
export const MAX_DRAFT_BYTES = 40_000;

/** The owner's hidden test employer (design §9 step 6; R1 reserves the token). */
export const TEST_DOMAIN = "rb-test.invalid";
export const TEST_TOKEN = "rb~test";
/** The author of every test post: no account has this id. */
export const TEST_AUTHOR = "00000000-0000-0000-0000-000000000000";

export const SITE = "https://resumebooster.work";
export const MAIL_FROM = "Resume Booster <noreply@notify.resumebooster.work>";
export const MAIL_SENDER_DOMAIN = "notify.resumebooster.work";

/** The controlled project vocabulary (design §12.2): a copy of src/lib/self-post/form.ts, held equal by a guard test. */
export const AI_WORK_TYPES = ["agent_llm_app", "rag_search", "fine_tune_eval", "ml_model", "data_pipeline_labelling", "automation_workflow", "prototype_mvp"] as const;
export const OTHER_WORK_TYPES = ["web", "mobile", "design", "writing", "data_analysis", "other"] as const;
export const PROJECT_SKILLS = [
  "python", "typescript", "javascript", "react", "node", "sql", "llm_apps", "prompt_engineering", "rag", "vector_search",
  "fine_tuning", "evaluation", "agents", "mlops", "computer_vision", "nlp", "data_engineering", "data_labelling",
  "analytics", "automation", "api_integration", "mobile_dev", "ui_design", "technical_writing",
] as const;
export const SKILLS_MAX = 8;
export const FREE_TAGS_MAX = 3;
export const FREE_TAG_MAX_LEN = 30;

/** R3's duration words → R1's rb_projects.duration (r5.md: "R2 maps"). */
export const DURATION_TO_DB: Readonly<Record<string, string>> = {
  lt_1w: "up_to_1_week",
  "1_4w": "1_to_4_weeks",
  "1_3m": "1_to_3_months",
  gt_3m: "3_months_plus",
};
