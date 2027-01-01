/**
 * CHIPS THAT NAME A SKILL, NOT A WORD (Check fit round 11, 2026-12-26).
 *
 * Seen live on a Staff Accountant posting: "You already have: client,
 * accountant, reporting"; "Add to compete: development, initiative,
 * portfolio" beside real gaps (sage 300, internal controls, accounts
 * receivable). The dictionary in _shared/fit-score.ts recognises those words
 * for real reasons and the SCORE counts them as it always has; this only
 * decides which recognised terms are worth printing as a chip. Two kinds are
 * not:
 *
 *   1. GENERIC words any posting uses ("development", "client", "reporting",
 *      "quality", "stakeholders"): nothing a reader could add to a résumé.
 *   2. NAMES OF JOBS ("accountant", "controller", "data analyst"): the
 *      posting's own title, or a colleague's ("reports to the Controller").
 *      A licence that reads like one ("registered nurse", "master
 *      electrician", "professional engineer") stays, unless it is only the posting's own title.
 *
 * Corpus first: src/test/fit-1226-r11/chip-corpus.json, 2,514 chips that
 * main's skillsToName named on 131 real postings (72 from 2026-12-22, 59 read
 * from the live board 2026-12-26, 15 hiring systems), each labelled by hand.
 * The test holds this filter to dropping no chip labelled a skill.
 *
 * Pure and import-free, so the Node tests import it.
 */

/** Generic words the scorer recognises that name no skill (reviewed on the corpus). */
export const GENERIC_CHIPS: ReadonlySet<string> = new Set([
  "academic", "activation", "adoption", "advise", "advisory", "agreements", "alpha", "amenities", "analysis",
  "beneficiaries", "bookings", "booz allen", "boutique", "brief", "business model", "buyers", "calculations",
  "caseload", "circulation", "classification", "client", "clients", "clinic", "code", "college", "color",
  "combines", "concept", "conferences", "confidentiality", "contract", "contracts", "correspondence", "court",
  "covers", "creative", "dairy", "deadline", "deal", "deals", "deliveries", "dental", "deploy", "deployed",
  "development", "dining", "discovery", "documentation", "draft", "emergency", "engagement", "engineering",
  "equipment", "event", "exploration", "feature", "feed", "fellow", "filing", "fiscal", "fluent", "fluid",
  "framework", "funding", "government", "grid", "guidance", "headcount", "healthcare", "hospital", "hotel",
  "ids", "implementation", "impressions", "ind", "industrial", "initiative", "injection", "insights",
  "interpretation", "investigative", "job posting", "job site", "judgment", "layout", "learning", "legal",
  "legislation", "liability", "library", "load", "marketplace", "materials", "mckinsey", "medical", "menu",
  "messaging", "methodology", "metrics", "mobility", "monitoring", "motion", "new business", "nonprofit",
  "optimization", "ordination", "oversight", "partner", "patient", "patients", "patrons", "performance",
  "pitches", "portfolio", "positioning", "principal", "principle", "privilege", "production", "program",
  "promotional", "protocol", "quality", "recommendation", "record keeping", "referral", "regulation",
  "reporting", "research", "residential", "resort", "restaurant", "retention", "revenue", "review", "routes",
  "safety", "season tickets", "self-service", "sellers", "server", "settlement", "ship", "shop", "signal",
  "software", "sources", "specialist", "specifications", "stakeholder", "stakeholders", "stewardship", "store",
  "strategic", "strategy", "stress", "student", "students", "system", "talent", "tenants", "tolerance",
  "transaction", "transformation", "treatment", "turnover", "underground", "united way", "university",
  "verification", "visual", "weddings", "workforce", "workstream", "yield"
]);

/** The last word of a job's name: "accountant", "data analyst", "line cook". */
const ROLE_WORD = /(?:^|\s)(?:accountant|analyst|engineer|developer|manager|director|officer|assistant|associate|representative|specialist|generalist|technician|teacher|controller|auditor|recruiter|receptionist|cashier|dispatcher|pharmacist|physician|doctor|copywriter|phlebotomist|electrician|bookkeeper|worker|cook|guard|driver|executive|counsel|nurse|practitioner|people)$/;
/** Licences that read like a job's name: kept unless they are only the posting's own title. */
const CREDENTIALS = new Set(["registered nurse", "chartered accountant", "master electrician", "journeyman", "lpn", "cdl driver", "nurse practitioner", "professional engineer"]);

const words = (s: string): string[] =>
  (String(s ?? "").toLowerCase().match(/[a-z0-9+#&.']+/g) ?? []).map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));

/** Whether every word of the term is in the posting's own title. */
function echoesTitle(term: string, title: string): boolean {
  const t = new Set(words(title));
  const w = words(term);
  return w.length > 0 && t.size > 0 && w.every((x) => t.has(x));
}

/** Whether a recognised term is worth a chip on this posting. */
export function chipWorthShowing(term: string, title: string | null | undefined): boolean {
  const t = String(term ?? "").trim().toLowerCase();
  if (!t || GENERIC_CHIPS.has(t)) return false;
  if (CREDENTIALS.has(t)) return !echoesTitle(t, title ?? "");
  if (ROLE_WORD.test(t)) return false;
  return true;
}

/** The chips of one posting, in the order given, without generic words and job names. */
export function chipsWorthShowing(terms: readonly string[], title: string | null | undefined): string[] {
  return terms.filter((t) => chipWorthShowing(t, title));
}
