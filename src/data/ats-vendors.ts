// Vendor parsing-behavior data for /ats/:vendor pages. Pure data module —
// also imported by the build-time prerenderer (scripts/prerender-seo.mjs),
// so keep it free of React/browser imports.

export interface VendorGuide {
  name: string;
  /** The board's own source key for this system, as get_transparency_cache's coverage.by_source names it. */
  source: string;
  headline: string;
  behaviors: Array<{ q: string; a: string }>;
  /**
   * What the system's application form asks, ONLY for a system whose forms
   * the board's form reader reads (see FORM_GUIDE_VENDORS). A system we do
   * not read forms for carries none, so its page says nothing about its form.
   */
  form?: { intro: string; asks: string[]; note: string };
}

/**
 * THE GUIDES THAT DESCRIBE AN APPLICATION FORM: the guide vendors whose forms
 * the board's form reader covers. The reader's own list is FORM_READER_VENDORS
 * in supabase/functions/_shared/application-form.ts (served by /v1 as
 * V1_FORM_VENDORS, supabase/functions/public-api/application.ts). That file is
 * Deno code and is not imported into the browser bundle, so the two guide
 * vendors it covers are named here; the guard
 * src/test/an-ats-guide-prints-its-systems-dated-count.test.tsx fails if this
 * list names a vendor the reader does not cover. Workday and iCIMS are not
 * covered and must not appear.
 */
export const FORM_GUIDE_VENDORS: readonly string[] = ["greenhouse", "lever"];

/** What Greenhouse and Lever application forms commonly ask. General, never a claim about one employer's form. */
const COMMON_FORM_ASKS: string[] = [
  "Your first and last name, email address and, on most forms, a phone number.",
  "A resume file upload. A cover letter field is common and is usually optional.",
  "Links the employer asks for, such as a LinkedIn profile, portfolio or GitHub page.",
  "Questions the employer writes for that role: work authorization, visa sponsorship, location, notice period, salary expectations, or a short written answer.",
  "On many US postings, a voluntary self-identification section (gender, race and ethnicity, veteran and disability status). Answering it is optional.",
];

export const VENDORS: Record<string, VendorGuide> = {
  workday: {
    name: "Workday",
    source: "workday",
    headline: "How Workday parses resumes — and what breaks",
    behaviors: [
      { q: "Does Workday read two-column resumes?", a: "Unreliably. Multi-column layouts frequently scramble Workday's parser — content reads out of order, and experience can end up attached to the wrong role. A single-column layout is the safe format." },
      { q: "Do decorative bullets and symbols survive?", a: "Often not. Non-standard bullet glyphs (✦, ➤, ►) and heavy tab-alignment can merge fields in the parsed preview. Standard round bullets parse cleanly." },
      { q: "Should I check the parsed result?", a: "Yes — Workday shows you the parsed fields before submission. Always review them; if your dates or titles landed in the wrong boxes, fix the source document rather than the form." },
      { q: "Should I upload a PDF or a Word file to Workday?", a: "Either works when the file holds real text. What fails is a scanned or image-only PDF, which has no text for the parser to read, and text placed in text boxes or in the page header and footer, which can be skipped. A quick test: if you cannot select and copy the words in your PDF, the parser cannot read them either." },
      { q: "Why does each company ask me to create a new Workday account?", a: "Each employer runs its own Workday careers site, so an account made on one company's site does not carry over to another's. Expect to create a sign-in per employer, and to re-check the work history Workday fills in from your resume each time, because each site parses your file afresh." },
      { q: "How should I write dates for Workday?", a: "Write a month and a year for each role, in one consistent style, such as Jan 2022 – Mar 2024, on the same line as the job title or directly beneath it. Workday's work-history step asks for a start and end month, so years alone, or dates set apart in a separate column, can leave those fields empty for you to fill in by hand." },
    ],
  },
  greenhouse: {
    name: "Greenhouse",
    source: "greenhouse",
    headline: "How Greenhouse handles your resume file",
    behaviors: [
      { q: "Does Greenhouse keep my original PDF?", a: "Yes — recruiters see your original file. But Greenhouse's keyword search runs on the extracted text, so layout quirks that break extraction still reduce how often you surface in searches." },
      { q: "Do fancy layouts hurt me in Greenhouse?", a: "Less than in form-filling systems, since humans see your original design — but the text layer still needs to extract cleanly for search and screening tools." },
      { q: "Does Greenhouse parse PDF resumes?", a: "Yes. Greenhouse application forms take PDF and Word files, and the text is extracted from either. The exception is a PDF that is really a picture of a page, such as a scan or a design-tool export flattened to an image: it has no text layer, so nothing can be searched. Export from your editor as a text PDF, or upload the Word file." },
      { q: "Can I paste my resume instead of uploading a file?", a: "Many Greenhouse forms offer to enter the resume as text instead of attaching a file. A file is usually the better choice, because the recruiter then sees your formatting; pasted text is worth using only when your file will not upload." },
    ],
    form: {
      intro: "Each employer builds its own Greenhouse form, so the exact questions differ, but most ask for the same core things:",
      asks: COMMON_FORM_ASKS,
      note: "Read every question before you start: the employer's custom questions are where a rushed answer, such as a wrong sponsorship reply, can end an application early.",
    },
  },
  lever: {
    name: "Lever",
    source: "lever",
    headline: "How Lever reads resume structure",
    behaviors: [
      { q: "Does Lever care about section headers?", a: "Yes. Lever's section detection expects standard headers — Experience, Education, Skills. Creative headers ('Where I've Made Impact') can unsort your history in the parsed profile." },
      { q: "What formatting parses best?", a: "Standard headers, single column, conventional bullets. Lever threads your history correctly when the structure is conventional." },
      { q: "Does Lever fill in the form from my resume?", a: "Lever's application form can fill in your name, email, phone and current company from the resume you attach. Check each filled field before you submit: a name or phone number taken from a crowded header can come through wrong, and the employer sees what the form holds." },
      { q: "Will Lever pick up the links in my resume?", a: "Do not rely on it. Lever forms usually have their own fields for LinkedIn, GitHub, a portfolio or another website, and those fields are what the employer's team sees beside your profile. Paste the full addresses into the form as well as keeping them on your resume." },
    ],
    form: {
      intro: "Each employer sets up its own Lever form, so the exact questions differ, but most ask for the same core things:",
      asks: COMMON_FORM_ASKS,
      note: "Read every question before you start: the employer's custom questions are where a rushed answer, such as a wrong sponsorship reply, can end an application early.",
    },
  },
  icims: {
    name: "iCIMS",
    source: "icims",
    headline: "How iCIMS auto-fills applications from your resume",
    behaviors: [
      { q: "Why did my application form fill in wrong?", a: "iCIMS auto-populates application fields from its parse of your resume. Columns plus tab-alignment is the worst case — fields land in the wrong boxes. Always verify the auto-filled form before submitting." },
      { q: "What's the safest format for iCIMS?", a: "Single column, no tables, standard section headers. The parse drives the form, so parse-safety matters more here than almost anywhere." },
      { q: "Should I upload a PDF or a Word file to iCIMS?", a: "iCIMS portals take the common document formats, PDF and Word included. Either parses when it holds real, selectable text. If the auto-filled fields come out scrambled from your PDF, upload the Word version of the same resume and compare: a PDF exported from a design tool can store its text in an order that differs from how the page reads." },
      { q: "Why are my name and contact details missing from the form?", a: "Contact details placed in a Word header or footer, or in a text box, can be skipped by the parse, which leaves the form's contact fields empty. Put your name, email and phone in the body of the first page as plain lines of text, and the auto-fill has them to read." },
      { q: "Do I need a separate account for each employer?", a: "Usually. Each employer runs its own iCIMS careers portal, and the profile you create there belongs to that employer's portal. Expect to sign up and upload your resume again for a different company, and to check the auto-filled fields each time, since every portal reads your file again from the start." },
    ],
  },
};

/** One row of get_transparency_cache's coverage.by_source, as the board writes it. */
export interface SourceCountRow { source?: unknown; total?: unknown }

/**
 * THE DATED COUNT AN /ats GUIDE PRINTS, and the one formatter both the React
 * page and the bake call, so the two print the same sentence with the same
 * date basis. The count is the board's own per-source total from the hourly
 * transparency cache (get_transparency_cache -> coverage.by_source, the
 * figures /pay-transparency's "By hiring system" table prints); the date is
 * the cache's own computed_at, never a build or page-load time. That count is
 * taken over the postings table, which is what the board carries plus the few
 * awaiting removal, and the sentence says so.
 *
 * Returns null — and the page prints no count line at all — when the read
 * failed, the stamp is unreadable, or the system has no row or no positive
 * total. Never a zero, never a guess.
 */
export function atsGuideCountSentence(
  guide: Pick<VendorGuide, "name" | "source">,
  bySource: unknown,
  computedAt: unknown,
): string | null {
  if (!Array.isArray(bySource) || typeof computedAt !== "string") return null;
  const d = new Date(computedAt);
  if (!Number.isFinite(d.getTime())) return null;
  const row = (bySource as SourceCountRow[]).find(
    (r) => !!r && typeof r === "object" && typeof r.source === "string" && r.source.trim().toLowerCase() === guide.source,
  );
  const total = row && typeof row.total === "number" && Number.isFinite(row.total) && row.total > 0 ? Math.round(row.total) : null;
  if (total === null) return null;
  const at = d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  return `Measured ${at}, our jobs board carries ${total.toLocaleString("en-US")} postings from employers' own ${guide.name} job sites — the board's own per-source count, which includes the few postings awaiting removal.`;
}
