// Add a job to the tracker: paste its link, or type the company. A link is
// read by what already reads postings (lib/job-link) and fills in the company
// and role for the person to check; one we cannot read is kept, and two words
// are asked for. Nothing is added until Add is pressed.

import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link2, Loader2, Plus, X } from "lucide-react";
import { readJobLink, readLinkInput, type LinkedJob } from "@/lib/job-link";

export interface NewApplication {
  company: string;
  role: string;
  status: "applied" | "saved";
  link: string | null;
  job: LinkedJob | null;
}

type Note = "reading" | "filled" | "unread" | "bad" | null;

/** `onAdd` answers false when the add was refused: what was typed stays. */
export function AddApplication({ onAdd }: { onAdd: (a: NewApplication) => Promise<boolean> }) {
  const { t } = useTranslation();
  const [box, setBox] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState<NewApplication["status"]>("applied");
  const [link, setLink] = useState<string | null>(null);
  const [job, setJob] = useState<LinkedJob | null>(null);
  const [note, setNote] = useState<Note>(null);
  const seq = useRef(0);
  const boxRef = useRef<HTMLInputElement>(null);
  // The role the last link filled in: the next link takes it away again, but never one the person typed.
  const filledRole = useRef("");

  const clearLink = () => { seq.current++; setLink(null); setJob(null); setNote(null); };

  /** Takes a link out of the box and reads it; true when the text was a link (or one we refuse). */
  const takeLink = (raw: string): boolean => {
    const typed = readLinkInput(raw);
    if (typed.kind === "text") return false;
    if (typed.kind === "bad") { setNote("bad"); return true; }
    const mine = ++seq.current;
    setLink(typed.url);
    setJob(null);
    setBox("");
    const old = filledRole.current;
    filledRole.current = "";
    if (old) setRole((v) => (v === old ? "" : v));
    setNote("reading");
    void readJobLink(typed.url).then((found) => {
      if (mine !== seq.current) return;
      setJob(found);
      setNote(found?.company && found.role ? "filled" : "unread");
      // What the person typed while it was read is theirs.
      if (found?.company) setBox((v) => v || found.company);
      if (found?.role) { filledRole.current = found.role; setRole((v) => v || found.role); }
      if (!found?.company) boxRef.current?.focus();
    });
    return true;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (takeLink(box) || !box.trim()) return;
    if (!(await onAdd({ company: box.trim(), role: role.trim(), status, link, job }))) return;
    setBox("");
    setRole("");
    clearLink();
  };

  const boxLabel = link ? t("accountPage.phCompany", "Company") : t("accountView.addBox", "Job link or company");
  const field = "min-w-0 px-3 py-2 rounded-lg bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 coarse:text-base";
  return (
    <form onSubmit={(e) => void submit(e)} className="mb-4" data-testid="add-application">
      {link && (
        <p className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground" data-add-link>
          <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{link}</span>
          <button type="button" onClick={clearLink} aria-label={t("accountView.addLinkRemove", "Remove the link")} className="shrink-0 inline-flex min-h-11 min-w-11 items-center justify-center rounded hover:text-foreground">
            <X className="w-3.5 h-3.5" />
          </button>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <input
          ref={boxRef}
          value={box}
          onChange={(e) => { setBox(e.target.value); if (note === "bad") setNote(null); }}
          onPaste={(e) => { if (!box.trim() && takeLink(e.clipboardData.getData("text"))) e.preventDefault(); }}
          placeholder={boxLabel}
          aria-label={boxLabel}
          aria-describedby="add-application-note"
          className={`${field} basis-full sm:basis-0 sm:flex-[2]`}
        />
        <input
          value={role}
          onChange={(e) => setRole(e.target.value)}
          placeholder={t("accountPage.phRole", "Role")}
          aria-label={t("accountPage.phRole", "Role")}
          className={`${field} basis-full sm:basis-0 sm:flex-[2]`}
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value === "saved" ? "saved" : "applied")}
          aria-label={t("accountPage.statusLabel", "Application status")}
          className={`${field} flex-1 sm:flex-none`}
        >
          <option value="applied">{t("accountPage.status.applied", "Applied")}</option>
          <option value="saved">{t("accountPage.status.saved", "Saved")}</option>
        </select>
        <button
          type="submit"
          disabled={!box.trim()}
          className="shrink-0 inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 disabled:opacity-50 transition-colors"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> {t("accountPage.trackerAdd", "Add")}
        </button>
      </div>
      <p id="add-application-note" role="status" className={`mt-1.5 flex items-center gap-1.5 text-xs ${note === "bad" ? "text-destructive" : "text-muted-foreground"}`} data-add-note={note ?? "idle"}>
        {note === "reading" && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
        {note === "reading" ? t("accountView.addReading", "Reading the link…")
          : note === "filled" ? t("accountView.addFilled", "Check the company and role, then press Add.")
            : note === "unread" ? t("accountView.addUnread", "We can't read that page. The link is kept: type the company and role.")
              : note === "bad" ? t("accountView.addBad", "That isn't a web link. Paste one that starts with https://, or type the company.")
                : t("accountView.addHint", "Paste a job's link and we fill in the rest.")}
      </p>
    </form>
  );
}
