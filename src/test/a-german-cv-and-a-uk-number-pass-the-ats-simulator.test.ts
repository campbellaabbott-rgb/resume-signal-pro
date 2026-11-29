// @vitest-environment node
/**
 * A GERMAN CV AND A UK NUMBER PASS THE ATS SIMULATOR (sweep 2026-11-18, SCAN-03).
 *
 * The parse simulator the free report and the paid ATS Defense report show
 * read section headers in English only and phone numbers with a North
 * American pattern. A good German, Spanish or French CV was failed for "No
 * standard section headers detected", and "07700 900123", "+44 7700
 * 900123", "+91 98765 43210" or "0412 345 678" was "no phone number in a
 * standard format". The Lever row called "Berufserfahrung" and "Ausbildung"
 * creative headers.
 *
 * The simulator now carries the scanners' section tables (SECTION_WORDS) and
 * their phone rule (hasPhoneNumber), and the vendor rows read the same
 * tables. A language's headings count once they name two sections, so an
 * English CV is read exactly as before. Corpus-first, on the public cases in
 * fixtures/phone-and-heading-corpus-2026-11-21.json: every heading
 * origin/main's simulator read correctly is still read correctly, and every
 * number is read exactly as origin/main's scanners read it (the rule the
 * live scanners serve), so the simulator's card and the scan's contact card
 * never disagree. That reads 265 numbers right that main's simulator missed
 * and 56 IDs, ZIP+4 codes and dates that open with 0 the way the scanners
 * already read them in the same report; the scanners' own fix for those
 * (SCAN-06) ships with their new builds, not in this file's ship.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { simulateAtsParse, SECTION_WORDS as SIMULATOR_WORDS, NOT_A_HEADING as SIMULATOR_NOT_A_HEADING } from "@/lib/ats-parse-simulator";
import { computeVendorChecks } from "@/components/ReportInsightCards";
import { SECTION_WORDS } from "../../supabase/functions/free-keyword-scan/resume-structure";

type PhoneCase = { id: string; text: string; phone: boolean; source: string; mainServer: boolean; mainSimulator: boolean };
type Sections = Record<"summary" | "experience" | "education" | "skills", boolean>;
type HeadingCase = { id: string; lang: string; source: string; lines: string[]; sections: Sections; main: Sections };
const CORPUS = JSON.parse(readFileSync(resolve(__dirname, "fixtures/phone-and-heading-corpus-2026-11-21.json"), "utf8")) as { phone: PhoneCase[]; headings: HeadingCase[] };
const IDS = ["summary", "experience", "education", "skills"] as const;
// The scanners' NOT_A_HEADING, read from their source: the set is not
// exported there, and the scanners' files are not this test's to change.
const NOT_A_HEADING = (() => {
  const src = readFileSync(resolve(__dirname, "../../supabase/functions/free-keyword-scan/resume-structure.ts"), "utf8");
  const m = /\bconst NOT_A_HEADING = new Set\(\[([\s\S]*?)\]\);/.exec(src);
  return m ? [...m[1].matchAll(/"([^"]*)"/g)].map((x) => x[1]) : [];
})();

const check = (text: string, id: string) => simulateAtsParse(text).checks.find((c) => c.id === id)!;
const sectionsFound = (text: string): string[] => {
  const c = check(text, "sections");
  if (c.detailKey === "sectionsAll") return [...IDS];
  if (c.detailKey === "sectionsNone") return [];
  return c.vars!.found as string[];
};
const phoneFound = (text: string) => ["contactBoth", "contactBothLinkedIn", "contactPhoneOnly"].includes(check(text, "contact").detailKey);

const GERMAN = [
  "Max Mustermann",
  "max.mustermann@example.de | +49 151 12345678 | Berlin",
  "Profil",
  "Projektleiter mit acht Jahren Erfahrung in der Logistik und im Einkauf.",
  "Berufserfahrung",
  "Projektleiter, Nordwind Logistik GmbH, 03/2019 – heute",
  "- Lieferzeiten um 18 % gesenkt durch einen neuen Tourenplan",
  "Disponent, Contoso Spedition, 09/2015 – 02/2019",
  "Ausbildung",
  "B.A. Betriebswirtschaft, Hochschule Bremen, 2015",
  "Kenntnisse",
  "SAP, Excel, Tourenplanung, Englisch fließend",
].join("\n");
const SPANISH = [
  "Ana García",
  "ana.garcia@example.com | +34 612 345 678 | Madrid",
  "Perfil profesional",
  "Coordinadora de operaciones con seis años en logística y compras.",
  "Experiencia laboral",
  "Coordinadora de operaciones, Logística Norte, 03/2019 – actualidad",
  "Asistente de compras, Contoso Transportes, 09/2015 – 02/2019",
  "Formación académica",
  "Grado en Administración de Empresas, Universidad de Sevilla, 2015",
  "Habilidades",
  "SAP, Excel, planificación de rutas, inglés C1",
].join("\n");
const FRENCH = [
  "Camille Martin",
  "camille.martin@example.fr | +33 6 12 34 56 78 | Lyon",
  "Profil",
  "Coordinatrice logistique, six ans d'expérience en transport et achats.",
  "Expériences professionnelles",
  "Coordinatrice logistique, Transports du Nord, 03/2019 – aujourd'hui",
  "Assistante achats, Contoso Fret, 09/2015 – 02/2019",
  "Formation",
  "Licence professionnelle Logistique, Université Lyon 2, 2015",
  "Compétences",
  "SAP, Excel, planification des tournées, anglais courant",
].join("\n");
const ENGLISH_CV = (contact: string) => [
  "Sam Hart",
  `sam.hart@example.co.uk | ${contact} | Leeds`,
  "PROFESSIONAL SUMMARY",
  "Operations coordinator with six years in logistics and purchasing.",
  "EXPERIENCE",
  "Operations Coordinator, Northwind Logistics, Jan 2020 - Present",
  "EDUCATION",
  "BA Business, University of Leeds, 2015",
  "SKILLS",
  "SAP, Excel, route planning",
].join("\n");

describe("a CV in the report's languages has section headers", () => {
  it.each([["German", GERMAN], ["Spanish", SPANISH], ["French", FRENCH]])("a %s CV passes the sections check", (_lang, cv) => {
    const c = check(cv, "sections");
    expect(c.status).toBe("pass");
    expect(c.detailKey).toBe("sectionsAll");
  });

  it("an English CV with no education header still says so", () => {
    const cv = ENGLISH_CV("07700 900123").replace("EDUCATION\nBA Business, University of Leeds, 2015\n", "Formation Evaluation\nTechnologies\n");
    expect(sectionsFound(cv)).toEqual(["summary", "experience", "skills"]);
  });

  it("the simulator's tables are the scanners' tables", () => {
    expect(SIMULATOR_WORDS).toEqual(SECTION_WORDS);
    expect(NOT_A_HEADING.length).toBeGreaterThan(30);
    expect([...SIMULATOR_NOT_A_HEADING].sort()).toEqual([...NOT_A_HEADING].sort());
  });
});

describe("a phone number outside North America is a phone number", () => {
  it.each(["07700 900123", "+44 7700 900123", "+91 98765 43210", "0412 345 678"])("%s passes the contact check", (phone) => {
    const c = check(ENGLISH_CV(phone), "contact");
    expect(c.status).toBe("pass");
    expect(c.detailKey).toBe("contactBoth");
  });

  it("a UK number beside the driving licence the CV holds passes the contact check", () => {
    const c = check(ENGLISH_CV("Full UK driving licence | 07700 900123"), "contact");
    expect(c.status).toBe("pass");
    expect(c.detailKey).toBe("contactBoth");
  });

  it("control: a North American number still passes", () => {
    expect(check(ENGLISH_CV("(555) 123-4567"), "contact").status).toBe("pass");
  });

  it("control: a CV with no number is still told so", () => {
    expect(check(ENGLISH_CV("Leeds LS1 4AP"), "contact").detailKey).toBe("contactEmailOnly");
  });
});

describe("the vendor rows read the same headings", () => {
  it("Lever does not call a German CV's headings creative", () => {
    const lever = computeVendorChecks({ resumeText: GERMAN, multiColumnDetected: false }).find((v) => v.vendor === "Lever")!;
    expect(lever.status).toBe("pass");
  });

  it("control: Lever still warns about an English CV with no experience header", () => {
    const cv = ENGLISH_CV("07700 900123").replace("EXPERIENCE\n", "WHAT I DID\n").replace("Operations coordinator with six years in logistics and purchasing.", "Coordinator in logistics and purchasing.");
    const lever = computeVendorChecks({ resumeText: cv, multiColumnDetected: false }).find((v) => v.vendor === "Lever")!;
    expect(lever.status).toBe("warn");
  });
});

describe("the corpus: public headings and numbers, read no worse than main read them", () => {
  it("holds at least 300 cases, each with its public source", () => {
    expect(CORPUS.phone.length + CORPUS.headings.length).toBeGreaterThanOrEqual(300);
    for (const c of [...CORPUS.phone, ...CORPUS.headings]) expect(c.source, c.id).toBeTruthy();
  });

  it("every heading main's simulator read correctly is read correctly, and more are read", () => {
    let right = 0;
    let mainRight = 0;
    const worse: string[] = [];
    for (const h of CORPUS.headings) {
      const found = sectionsFound(h.lines.join("\n"));
      for (const id of IDS) {
        const read = found.includes(id);
        if (read === h.sections[id]) right++;
        if (h.main[id] === h.sections[id]) {
          mainRight++;
          if (read !== h.sections[id]) worse.push(`${h.id} ${id}`);
        }
      }
    }
    expect(worse).toEqual([]);
    expect(right).toBeGreaterThan(mainRight);
  });

  it("every number is read as origin/main's scanners read it, and more are read right than main's simulator read", () => {
    const apart = CORPUS.phone.filter((c) => phoneFound(c.text) !== c.mainServer).map((c) => c.id);
    expect(apart).toEqual([]);
    const right = CORPUS.phone.filter((c) => phoneFound(c.text) === c.phone).length;
    const mainRight = CORPUS.phone.filter((c) => c.mainSimulator === c.phone).length;
    expect(right).toBeGreaterThan(mainRight);
  });
});
