// @vitest-environment node
/**
 * A CHICAGO ACCOUNTANT WAS SHOWN TOKYO (match bench, 2026-12-19).
 *
 * The site's "jobs for my résumé" flow searched the résumé's title with no
 * place: 93.8% of its top-20 rows were in places the person cannot work, and
 * P@10 was 5.8%. The same search with the résumé's own place was 64.2%.
 *
 * This is the reader that supplies the place, held to a corpus of real-shaped
 * headers: US, UK, Canada, elsewhere, remote seekers, headers with no place,
 * and — the case that decides whether it may ship — résumés whose only city
 * is a PAST EMPLOYER's, which must answer nothing rather than a wrong place.
 */
import { describe, expect, it } from "vitest";
import { placeSearch, readResumePlace, type ResumePlace } from "../../supabase/functions/_shared/resume-place";

type Want = Partial<Omit<ResumePlace, "source">> | null;
const BODY = "\n\nExperience\nStaff Accountant, Grant Thornton, Tokyo, Japan, 2022 - Present\n- Month-end close\nAnalyst, Acme Corp, Riyadh, Saudi Arabia, 2019 - 2022\n\nEducation\nB.S. Accounting, University of Auckland, Auckland, New Zealand, 2015 - 2019\n";

const CASES: Array<[string, string, Want]> = [
  // ---- US, "City, ST" with zip, phone, email
  ["us zip pipe", "Maria Lopez\nColumbus, OH 43215 | maria.lopez@example.com | (614) 555-0142\nRegistered Nurse", { city: "Columbus", state: "OH", country: "US" }],
  ["us state name", "James Carter\nHouston, Texas | james@example.com\nCharge Nurse", { city: "Houston", state: "TX", country: "US" }],
  ["us zip+4", "Darnell Brooks\nMemphis, TN 38118-1234 • darnell@example.com\nWarehouse Lead", { city: "Memphis", state: "TN", country: "US" }],
  ["us street first", "Priya Shah\n1200 W Madison St, Chicago, IL 60606\npriya@example.com\nStaff Accountant", { city: "Chicago", state: "IL", country: "US" }],
  ["us label", "Rachel Kim\nLocation: Phoenix, AZ\nrachel@example.com\nMath Teacher", { city: "Phoenix", state: "AZ", country: "US" }],
  ["us based in", "Samantha Reed\nBased in Charlotte, NC · samantha@example.com\nData Analyst", { city: "Charlotte", state: "NC", country: "US" }],
  ["us two-word city", "Daniel Okafor\nNew York, NY 10001 | daniel@example.com\nSenior Data Scientist", { city: "New York", state: "NY", country: "US" }],
  ["us dc", "Ana Ruiz\nWashington, DC 20001 | ana@example.com\nPolicy Analyst", { city: "Washington", state: "DC", country: "US" }],
  ["us with USA", "Kim Ng\nSan Jose, CA, USA | kim@example.com\nSoftware Engineer", { city: "San Jose", state: "CA", country: "US" }],
  ["us dotted", "Lee Park\nSan Antonio, Texas, U.S.A. | lee@example.com\nElectrician", { city: "San Antonio", state: "TX", country: "US" }],
  ["us phone first", "(303) 555-0100 | Denver, CO 80216 | mike@example.com\nMike Alvarez\nJourneyman Electrician", { city: "Denver", state: "CO", country: "US" }],
  ["us tabbed", "Jo Smith\tAtlanta, GA\tjo@example.com\nRecruiter", { city: "Atlanta", state: "GA", country: "US" }],
  ["us dash sep", "Chris Lane - Boise, ID - chris@example.com\nWelder", { city: "Boise", state: "ID", country: "US" }],
  ["us header line alone", "Tom Reyes\nSalt Lake City, UT\n(801) 555-0199\ntom@example.com\nPlumber", { city: "Salt Lake City", state: "UT", country: "US" }],
  // ---- remote seekers
  ["remote paren", "Jordan Patel\nAustin, TX (remote) | jordan@example.com\nSenior Software Engineer", { city: "Austin", state: "TX", country: "US", remote: true }],
  ["open to remote", "Tyler Nguyen\nDenver, CO (open to remote) | tyler@example.com\nAccount Executive", { city: "Denver", state: "CO", country: "US", remote: true }],
  ["remote us only", "Sam Hill\nRemote (US) | sam@example.com\nCustomer Success Manager", { country: "US", remote: true }],
  ["remote united states", "Pat Kay\nRemote - United States | pat@example.com\nTechnical Writer", { country: "US", remote: true }],
  ["remote uk", "Amy Fox\nRemote, UK | amy@example.co.uk\nProduct Designer", { country: "GB", remote: true }],
  ["remote no country", "Ravi Das\nRemote | ravi@example.com\nData Engineer", null],
  ["remote sensing is not remote", "Lin Wu\nBoulder, CO | lin@example.com\nRemote Sensing Analyst", { city: "Boulder", state: "CO", country: "US" }],
  ["not open to remote", "Bo Diaz\nTampa, FL | bo@example.com | Not open to remote\nNurse", { city: "Tampa", state: "FL", country: "US" }],
  // ---- UK
  ["uk country", "Oliver Hughes\nManchester, United Kingdom | oliver@example.co.uk\nSoftware Developer", { city: "Manchester", country: "GB" }],
  ["uk short", "Emma Brown\nLondon, UK | emma@example.co.uk | 07700 900123\nMarketing Manager", { city: "London", country: "GB" }],
  ["uk england", "Harry Webb\nBristol, England | harry@example.co.uk\nCivil Engineer", { city: "Bristol", country: "GB" }],
  ["uk postcode", "Sophie Hall\nLeeds LS1 4AP | sophie@example.co.uk\nPharmacist", { city: "Leeds", country: "GB" }],
  ["uk postcode comma", "Jack Hill\n12 High Street, Birmingham B1 1AA | jack@example.co.uk\nAccountant", { city: "Birmingham", country: "GB" }],
  ["uk scotland", "Isla Reid\nGlasgow, Scotland | isla@example.co.uk\nNurse", { city: "Glasgow", country: "GB" }],
  ["uk greater manchester", "Tom Ash\nStockport, Greater Manchester | tom@example.co.uk\nElectrician", { city: "Stockport", country: "GB" }],
  // ---- Canada
  ["ca province code", "Liam Tremblay\nToronto, ON M5V 2T6 | liam@example.ca\nFinancial Analyst", { city: "Toronto", state: "ON", country: "CA" }],
  ["ca province name", "Noah Roy\nVancouver, British Columbia, Canada | noah@example.ca\nDeveloper", { city: "Vancouver", state: "BC", country: "CA" }],
  ["ca quebec", "Léa Côté\nMontréal, QC | lea@example.ca\nGraphic Designer", { city: "Montréal", state: "QC", country: "CA" }],
  ["toronto, canada", "Ava Singh\nToronto, Canada | ava@example.ca\nProject Manager", { city: "Toronto", country: "CA" }],
  // ---- elsewhere
  ["germany", "Jonas Weber\nBerlin, Germany | jonas@example.de\nBackend Engineer", { city: "Berlin", country: "DE" }],
  ["australia", "Mia Clark\nSydney, Australia | mia@example.com.au\nRegistered Nurse", { city: "Sydney", country: "AU" }],
  ["ireland", "Sean Byrne\nDublin, Ireland | sean@example.ie\nSupport Engineer", { city: "Dublin", country: "IE" }],
  // ---- no place
  ["no place", "Alex Chen\nalex.chen@example.com | github.com/alexchen\nSoftware Engineer", null],
  ["city without region", "Grace Lee\nChicago | grace@example.com\nAccountant", null],
  ["name only", "Morgan Blake\nSales Manager\nmorgan@example.com", null],
  ["phone only", "Casey Jordan\n+1 555 010 0199\nRetail Associate", null],
  // ---- past-job places that must NOT be taken
  ["job line only", "Priya Shah\npriya@example.com\nStaff Accountant\n\nExperience\nStaff Accountant, Grant Thornton, Chicago, IL, 2022 - Present", null],
  ["dated line before heading", "Leo Grant\nleo@example.com\nWarehouse Associate, Amazon, Memphis, TN, 2019 - 2021\nForklift operator", null],
  ["summary place after heading", "Kai Moss\nkai@example.com\nSummary\nNurse with ten years at hospitals in Houston, TX.\nExperience\nRN, Memorial Hermann, Houston, TX, 2015 - Present", null],
  ["education city", "Uma Patel\numa@example.com\nData Analyst\nEducation\nB.S. Statistics, UNC Charlotte, Charlotte, NC, 2016 - 2020", null],
];

const strip = (p: ResumePlace) => {
  const { source, ...rest } = p;
  return source === "none" ? null : rest;
};

describe("the place a résumé header states, and only that", () => {
  it("the corpus is big enough to mean something", () => {
    expect(CASES.length).toBeGreaterThanOrEqual(40);
  });

  it.each(CASES)("%s", (_name, header, want) => {
    const got = readResumePlace(header + BODY);
    expect(strip(got)).toEqual(want);
  });

  it("a header with no place never borrows a job-history city (the body names Tokyo, Riyadh and Auckland)", () => {
    for (const [, header, want] of CASES) {
      const got = readResumePlace(header + BODY);
      if (want === null) expect(got.source).toBe("none");
      expect(["JP", "SA", "NZ"]).not.toContain(got.country);
    }
  });

  it("the twelve bench résumés' headers, read the way the bench recorded them", () => {
    const head = (s: string) => readResumePlace(s);
    expect(head("Maria Lopez\nColumbus, OH 43215 | maria.lopez@example.com | (614) 555-0142\n\nRegistered Nurse (New Graduate)\n\nNewly licensed...\n\nEducation\nBachelor of Science in Nursing, The Ohio State University, 2021 - 2025")).toMatchObject({ state: "OH", country: "US", source: "header" });
    expect(head("Alex Chen\nSeattle, WA 98105 | alex.chen@example.com | github.com/alexchen\n\nSoftware Engineer (New Grad)")).toMatchObject({ state: "WA", country: "US" });
  });
});

describe("the board filter a place becomes", () => {
  it("a US city searches its state, with the country, and widens to remote in the same country", () => {
    const s = placeSearch({ city: "Chicago", state: "IL", country: "US", source: "header" });
    expect(s).toEqual({
      kind: "near", label: "Illinois", filter: { location: "Illinois", country: "US" },
      wider: { kind: "remote", label: "US", filter: { workMode: "remote", country: "US" } },
    });
  });

  it("a remote seeker searches remote roles in their country, with nothing wider", () => {
    expect(placeSearch({ city: "Austin", state: "TX", country: "US", remote: true, source: "header" }))
      .toEqual({ kind: "remote", label: "US", filter: { workMode: "remote", country: "US" }, wider: null });
  });

  it("a UK city searches the city in GB", () => {
    expect(placeSearch({ city: "Manchester", country: "GB", source: "header" })?.filter).toEqual({ location: "Manchester", country: "GB" });
  });

  it("a Canadian city searches its province", () => {
    expect(placeSearch({ city: "Toronto", state: "ON", country: "CA", source: "header" })?.filter).toEqual({ location: "Ontario", country: "CA" });
  });

  it("no place, no search", () => {
    expect(placeSearch({ source: "none" })).toBeNull();
    expect(placeSearch(null)).toBeNull();
  });
});
