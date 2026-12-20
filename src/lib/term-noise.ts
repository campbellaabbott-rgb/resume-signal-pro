/**
 * TERMS THAT TELL A JOB SEEKER NOTHING (account tools audit, 2026-12-19).
 *
 * The board's scorer recognises a vocabulary of requirement terms, and on 25
 * real postings for five real searches its most-named "requirements" included
 * "education" (every posting has an education line), "requirements",
 * "development", "documentation", "design", "software" in software postings
 * and "patients" in nursing ones. A term every posting of the field names, or
 * one that names a part of the posting rather than a skill, is not something
 * a person can act on. These are left out of "What these postings ask for"
 * and out of the interview-prep topics.
 *
 * Never a skill a person could add or be asked about: "excel", "gaap",
 * "kubernetes", "telemetry", "forklift", "safety" all stay.
 */

export const NOISE_TERMS: ReadonlySet<string> = new Set([
  // Parts of a posting, not things it asks for.
  "education", "requirements", "requirement", "qualifications", "experience", "responsibilities", "job description",
  "benefits", "compensation", "salary", "application", "applications", "applicants", "candidates", "candidate",
  "interviews", "hiring", "recruitment", "employee", "employees", "employer", "culture", "completion",
  "policies", "policy", "program", "programs", "review", "guidance", "materials", "agreement", "partner",
  "locations", "location", "tenure", "coverage", "library", "conferences", "turnover",
  // Words too broad to act on.
  "development", "documentation", "design", "software", "engineering", "performance", "implementation",
  "maintenance", "quality", "testing", "analysis", "research", "equipment", "industrial", "materials",
  "government", "investigative", "transmission", "contract", "contracts", "framework", "metrics",
  "strategy", "creative", "medical", "healthcare", "hospital", "clinical", "patients", "patient", "nursing",
  "physician", "students", "teaching", "judgment", "code", "deployed", "deployment", "infosec", "system", "systems",
]);

/** A term to leave out: generic, or the searched role itself (how the rows were found). */
export function isNoiseTerm(term: string, role = ""): boolean {
  const t = term.trim().toLowerCase();
  if (!t) return true;
  if (NOISE_TERMS.has(t)) return true;
  const r = role.trim().toLowerCase();
  return !!r && (t === r || r.includes(t));
}
