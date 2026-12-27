/**
 * FOLLOW-UPS TO SEND (account round 12, the round's new tool).
 *
 * Do next carries at most three things, and a quiet application is only one
 * kind of them: someone with eight applications gone quiet saw one or two
 * follow-ups and the row-by-row "Follow up" chips further down. This is the
 * whole queue in one place on Today: every application at Applied quiet for
 * QUIET_NUDGE_DAYS or more, in Do next's order (the 7–21 day window first),
 * each with its draft ready to copy and "Mark followed up" beside it.
 *
 * THE RECRUITER'S NAME, FROM THE PERSON'S OWN NOTES. A draft that opens
 * "Hi Acme team" is the one a recruiter skims past. When the row's notes say
 * who the contact is, in a labelled line ("Recruiter: Jane Doe", "Hiring
 * manager - Sam Lee", "Kontakt: Anna Schmidt", "spoke with Priya Patel"),
 * the draft greets that person. Only a labelled line counts, and only words
 * that look like a name (each capitalised, at most three): nothing is guessed
 * from free text, and without such a line the draft is the team greeting it
 * always was. Nothing is sent: the person pastes the draft into their own
 * email. No AI call, no new read: the rows are the tracker's own.
 */
import { byFollowUpValue, daysQuiet, followUpDraft, needsFollowUp, type FollowUpRow } from "@/lib/follow-up";

/** How many the Today card lists before "N more on Applications". */
export const FOLLOW_UP_QUEUE_SHOWN = 5;

const LABEL = String.raw`(?:recruiter|recruiterin|recruiting|talent partner|hiring manager|contact|kontakt|ansprechpartner(?:in)?|contacto|contato|reclutador(?:a)?|recrutador(?:a)?|recruteur|recruteuse|r[eé]f[eé]rent(?:e)?|spoke (?:with|to)|talked (?:with|to)|interviewer)`;
// A name word: a capital letter, then letters, with an inner apostrophe or hyphen ("O'Neil", "Jean-Luc").
const WORD = String.raw`\p{Lu}[\p{L}\p{M}]*(?:['’-]\p{L}[\p{L}\p{M}]*)*`;
const LINE = new RegExp(String.raw`(?:^|[\n;•·|]|\.\s)\s*[-*]?\s*${LABEL}(?![\p{L}])\s*(?:is\s+|was\s+)?(?:[:=\-–—]\s*)?(${WORD}(?:\s+${WORD}){0,2})`, "iu");
/** Words a label can be followed by that are not a name. */
const NOT_A_NAME = new Set(["tbd", "none", "unknown", "n/a", "na", "no", "not", "yet", "the", "a", "an", "they", "he", "she", "them", "him", "her", "hr", "linkedin", "email", "phone", "via", "on", "at", "from"]);

/**
 * The contact's name from the row's notes, or null. The label is matched in
 * any case; the name's own words must be capitalised as written (the label
 * regex is case-insensitive, so each word is checked again here).
 */
export function recruiterFromNotes(notes: string | null | undefined): string | null {
  const text = String(notes ?? "");
  if (!text.trim()) return null;
  const m = LINE.exec(text);
  if (!m) return null;
  const words = m[1].split(/\s+/).filter(Boolean);
  const kept: string[] = [];
  for (const w of words) {
    if (!/^\p{Lu}/u.test(w) || NOT_A_NAME.has(w.toLowerCase())) break;
    kept.push(w);
  }
  if (kept.length === 0) return null;
  const name = kept.join(" ");
  return name.length >= 2 && name.length <= 60 ? name : null;
}

type Tr = (key: string, fallback: string, opts?: Record<string, unknown>) => string;

/**
 * The follow-up draft (lib/follow-up's, in the person's language), greeting
 * the contact by name when the notes name one. Every locale's draft has the
 * greeting as its second paragraph (subject, greeting, body, thanks), so the
 * named greeting replaces that paragraph and nothing else.
 */
export function namedFollowUpDraft(t: Tr, app: { company: string | null; role: string | null; notes?: string | null }, whenPart: string): { draft: string; name: string | null } {
  const draft = followUpDraft(t, app, whenPart);
  const name = recruiterFromNotes(app.notes);
  if (!name) return { draft, name: null };
  const parts = draft.split("\n\n");
  if (parts.length < 3) return { draft, name: null };
  parts[1] = t("accountView.followUpHiName", "Hi {{name}},", { name });
  return { draft: parts.join("\n\n"), name };
}

export interface QueueRow extends FollowUpRow { id: string; company: string; role?: string | null; notes?: string | null }

/** Every application due a follow-up, in Do next's order, less the ones Do next already shows. */
export function followUpQueue<T extends QueueRow>(rows: ReadonlyArray<T>, shownAbove: ReadonlySet<string>, now: number = Date.now()): T[] {
  return rows
    .filter((a) => needsFollowUp(a, now) && !shownAbove.has(a.id))
    .sort(byFollowUpValue(now));
}

export { daysQuiet };
