/**
 * SELF-POSTING: THE SWITCHES (design 2026-12-31 §2.1, §12.8).
 *
 * Employers, recruiters and, for projects only, individuals post roles and
 * projects on Resume Booster. The poster pages (/post-a-job, /employer,
 * /employer/post) ship DARK: while SELF_POST_OPEN is false every one of them
 * shows the "posting opens soon" state and makes no call at all, and the
 * entry links ("Post a job or project — free") render nothing.
 *
 * Two switches, as the design names them:
 *   SELF_POST_OPEN           roles (and the whole poster area). The server's
 *                            own switch is job_board_meta k='self_post_open';
 *                            the function refuses create while it is closed.
 *   SELF_POST_PROJECTS_OPEN  projects, so they can open after roles
 *                            (server: self_post_projects_open).
 * The owner flips them in a follow-up publish, after the smoke test on the
 * admin-only test employer (design §9 deploy step 6).
 *
 * Even with a switch on, the pages ask the self-post function's `status`
 * first and fall back to the same "opens soon" state when the function is not
 * deployed or answers closed: a switch flipped before the function serves
 * never shows a broken form.
 */
export const SELF_POST_OPEN = false;
export const SELF_POST_PROJECTS_OPEN = false;

/** The poster pages. One list, read by the entry links, the routes and the tests. */
export const SELF_POST_PATHS = {
  /** The public explainer and the type picker (design §2.1). */
  explainer: "/post-a-job",
  /** The poster's own dashboard: identities and posts (signed in). */
  dashboard: "/employer",
  /** Create or edit one post: ?kind=role|project, ?edit=<post id>. */
  editor: "/employer/post",
} as const;

/** The edge function the pages talk to (R2 builds it). */
export const SELF_POST_FUNCTION = "self-post";

/** The terms version the poster accepts with the tick box (R9 owns the Terms text; R2 stores it). */
export const SELF_POST_TERMS_PATH = "/terms#posting";
