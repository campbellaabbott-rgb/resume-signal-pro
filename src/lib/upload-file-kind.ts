/**
 * WHAT KIND OF RÉSUMÉ FILE THIS IS, ONE RULE FOR THE DROP, THE PICKER AND THE
 * PAGE (accounts round 5, audit L18 and L19).
 *
 * The drop zone read the MIME type and a lower-case ".docx", so "CV.DOCX"
 * from a phone (often an empty MIME) was refused, and a ".txt" with no
 * text/plain MIME was neither read nor refused: the page cleared the old
 * résumé and report and then said "unsupported". Now the name decides,
 * case-insensitively, and the MIME type is the fallback for a file with no
 * extension. Pure.
 */
export type ResumeFileKind = "pdf" | "docx" | "txt";

const BY_MIME: Record<string, ResumeFileKind> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/plain": "txt",
};

const BY_EXT: Record<string, ResumeFileKind> = { pdf: "pdf", docx: "docx", txt: "txt", text: "txt" };
const REFUSED_EXT = new Set(["doc", "rtf", "pages", "odt", "wps", "wpd", "xls", "xlsx", "csv", "ppt", "pptx", "jpg", "jpeg", "png", "heic", "gif", "zip"]);

export function resumeFileKind(file: { name?: string | null; type?: string | null }): ResumeFileKind | null {
  const name = String(file.name ?? "").trim().toLowerCase();
  const dot = name.lastIndexOf(".");
  const ext = dot >= 0 ? name.slice(dot + 1) : "";
  // A known extension decides; a known unreadable one (.doc, .rtf, .pages,
  // .odt) is refused whatever the MIME says.
  if (BY_EXT[ext]) return BY_EXT[ext];
  if (REFUSED_EXT.has(ext)) return null;
  // No extension, or a name like "Jane.Doe" or "CV.v2": the MIME type, if any.
  return BY_MIME[String(file.type ?? "").toLowerCase()] ?? null;
}
