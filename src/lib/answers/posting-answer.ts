/**
 * A POSTING PAGE'S OPENING ANSWER (SEO + GEO round 52, 2027-01-01).
 *
 * Round 51 (seo-geo-0101/r51.md section 3, item 2): the baked posting page
 * named the employer, the place and the pay, while the page a person sees
 * after JS also said whether the employer's feed still served the role, its
 * work mode, its job type, the hiring system it is listed on and how many more
 * roles the employer has on the board. This builds those sentences once, for
 * the bake (English, ANSWER_EN) and for the React page (the board-ui shard).
 *
 * Rules it keeps:
 *   - dates are days, never "N hours ago": a baked page is read for days after
 *     it is built, and a relative age would go false on the page;
 *   - a posting the feed stopped serving says so first, with the day, and then
 *     nothing that reads as open (no "open on", no "the application happens
 *     there", no count of more roles);
 *   - the job type is not repeated here: the page's own "Job type" line
 *     (postingEmploymentTypeLine) already prints it from the markup;
 *   - remote is said only where the posting page may say it (postingRemoteBasis,
 *     SEO-003); hybrid and on-site are the board's own reading, and the sentence
 *     says it is the board's reading;
 *   - the employer's count is the board's count with its counted day, printed
 *     only above one role (this one), never as a grade of the employer.
 */
import type { AnswerPart } from "./company-answer";

/** Sources that are not an employer's own hiring system: the federal listing site and a career-site platform. */
export const NOT_AN_EMPLOYERS_SYSTEM: ReadonlySet<string> = new Set(["usajobs", "appvault"]);

const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const dayOf = (iso: unknown): string | null => {
  if (typeof iso !== "string") return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
};

export interface PostingAnswerInput {
  /** The board's missing_since: the feed stopped serving it. */
  missingSince?: string | null;
  /** "open" when this build's read at the employer's own system said open. */
  read?: string | null;
  /** The day the page was built (the bake's); null on a live page. */
  builtOn?: string | null;
  /** The board's last read of the posting in the employer's feed (recheckedAt). */
  recheckedAt?: string | null;
  workMode?: string | null;
  /** Whether the page may say Remote (postingRemoteBasis is not null). */
  remoteShown?: boolean;
  /** The named hiring system the posting is listed on, or null. */
  system?: string | null;
  /** The row's source key: a listing site or a career-site platform is no employer's own hiring system. */
  source?: string | null;
  /** The board's staffing-agency flag: an agency's posting is not on its client's own system. */
  agency?: boolean | null;
  /** The employer's open roles on the board and the day they were counted. */
  employerOpen?: number | null;
  employerCountedOn?: string | null;
}

/**
 * The sentences, in order. The first says where the posting stands, on the
 * strongest dated read there is: no longer listed (missing_since), open at the
 * employer when the page was built (the bake's own read), the board's last
 * read of the feed (recheckedAt), or the build's check against the board.
 */
export function postingAnswer(input: PostingAnswerInput | null | undefined): AnswerPart[] {
  if (!input) return [];
  const parts: AnswerPart[] = [];
  const closedOn = dayOf(input.missingSince);
  const built = isDay(input.builtOn) ? input.builtOn : null;
  const readOn = dayOf(input.recheckedAt);
  if (closedOn) parts.push({ key: "postingClosed", vars: { date: closedOn } });
  else if (input.read === "open" && built) parts.push({ key: "postingOpen", vars: { date: built } });
  else if (readOn) parts.push({ key: "postingRead", vars: { date: readOn } });
  else if (built) parts.push({ key: "postingChecked", vars: { date: built } });
  const mode = input.workMode === "remote" ? (input.remoteShown ? "modeRemote" : null)
    : input.workMode === "hybrid" ? "modeHybrid"
    : input.workMode === "onsite" ? "modeOnsite"
    : null;
  if (mode) parts.push({ key: "postingMode", vars: { mode: `@${mode}` } });
  if (!closedOn && input.agency !== true && !NOT_AN_EMPLOYERS_SYSTEM.has(String(input.source ?? "")) && typeof input.system === "string" && input.system.trim()) parts.push({ key: "postingSystem", vars: { system: input.system.trim() } });
  const n = input.employerOpen;
  if (!closedOn && typeof n === "number" && Number.isInteger(n) && n > 1 && isDay(input.employerCountedOn)) {
    parts.push({ key: "postingMore", vars: { n, date: input.employerCountedOn } });
  }
  return parts;
}
