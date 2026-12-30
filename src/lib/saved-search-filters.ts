/**
 * WHAT A SAVED SEARCH OR AN EMAIL ALERT CARRIES, SAID ONE FILTER AT A TIME
 * (accounts-tools round 4).
 *
 * The account listed each search by its name only. A name is a summary the
 * board wrote once ("nurse · Healthcare · remote") and can now be renamed, so
 * the filters the mail really asks the board for were nowhere on the page.
 * Each row now lists them, in the page's language, from the stored params:
 * the same fields saveCurrentSearch writes (lib/job-search-params) and the
 * ones an email alert keeps (job-alerts/alert.ts). An unknown field is not
 * shown; an empty set says "every job on the board".
 *
 * Pure: tests pass a t() that returns its default.
 */
import type { TFunction } from "i18next";
import { count as fmtCount } from "@/lib/format";
import { companiesOf, type JobSearchParams } from "@/lib/job-search-params";

export type FilterChip = { key: string; text: string };

type Params = JobSearchParams & Record<string, unknown>;

const words = (v: unknown): string[] => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);
const pos = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** The filters in `raw`, one chip each, in the order the board's filter bar shows them. */
export function describeSearchFilters(raw: unknown, t: TFunction): FilterChip[] {
  const p = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Params;
  const out: FilterChip[] = [];
  const add = (key: string, text: string) => { if (text) out.push({ key, text }); };

  if (str(p.q)) add("q", t("accountView.ssFWords", "Words: {{v}}", { v: str(p.q) }));
  if (str(p.category)) {
    add("category", t("accountView.ssFField", "Field: {{v}}", { v: t(`jobsPage.categories.${str(p.category)}`, str(p.category)) }));
    if (p.includeUncategorised === true) add("inclUncat", t("accountView.ssFUnsorted", "Also roles with no field"));
  }
  if (str(p.location)) add("location", t("accountView.ssFPlace", "Place: {{v}}", { v: str(p.location) }));
  const countries = words(p.country).map((c) => c.toUpperCase());
  if (countries.length) add("country", t("accountView.ssFCountry", "Country: {{v}}", { v: countries.join(", ") }));
  const modes = words(p.workMode).filter((m) => m === "remote" || m === "hybrid" || m === "onsite");
  if (!modes.length && p.remote === true) modes.push("remote");
  if (modes.length) {
    const name = (m: string) => (m === "remote" ? t("accountView.ssFRemote", "remote") : m === "hybrid" ? t("accountView.ssFHybrid", "hybrid") : t("accountView.ssFOnsite", "on-site"));
    add("workMode", t("accountView.ssFMode", "Work: {{v}}", { v: modes.map(name).join(", ") }));
  }
  const boards = companiesOf(p) ?? [];
  if (boards.length === 1) add("companies", t("accountView.ssFEmployer", "Employer: {{v}}", { v: boards[0].slice(boards[0].indexOf(":") + 1) }));
  else if (boards.length > 1) add("companies", t("accountView.ssFEmployers", "{{count}} employers", { count: boards.length }));
  const bands = words(p.experience);
  if (bands.length) add("experience", t("accountView.ssFLevel", "Level: {{v}}", { v: bands.map((b) => t(`jobsPage.experience.${b}`, b)).join(", ") }));
  const years = pos(p.maxYears);
  if (years) add("maxYears", t("accountView.ssFYears", "Asks up to {{count}} years' experience", { count: years }));
  const floor = pos(p.salaryFloor);
  if (floor) add("salaryFloor", t("accountView.ssFPayFrom", "Pay from {{v}}", { v: fmtCount(floor) }));
  const ceiling = pos(p.salaryCeiling);
  if (ceiling) add("salaryCeiling", t("accountView.ssFPayTo", "Pay up to {{v}}", { v: fmtCount(ceiling) }));
  if (p.payBasis === "hourly") add("payBasis", t("accountView.ssFHourly", "Hourly pay"));
  else if (p.payBasis === "salaried") add("payBasis", t("accountView.ssFSalaried", "Salaried"));
  if (p.hasStatedPay === true) add("hasStatedPay", t("accountView.ssFStatedPay", "States its pay"));
  if (p.includeUnstatedPay === true) add("includeUnstatedPay", t("accountView.ssFUnstatedPay", "Also roles that state no pay"));
  const types = words(p.employmentType);
  if (types.length) {
    const name = (et: string) => ({
      full_time: t("accountView.ssFFullTime", "full-time"),
      part_time: t("accountView.ssFPartTime", "part-time"),
      contract: t("accountView.ssFContract", "contract"),
      temporary: t("accountView.ssFTemporary", "temporary"),
      internship: t("accountView.ssFInternship", "internship"),
    } as Record<string, string>)[et] ?? et;
    add("employmentType", t("accountView.ssFType", "Type: {{v}}", { v: types.map(name).join(", ") }));
  }
  if (str(p.department)) add("department", t("accountView.ssFDepartment", "Department: {{v}}", { v: str(p.department) }));
  const vendors = words(p.vendor);
  if (vendors.length) add("vendor", t("accountView.ssFVendor", "Hiring system: {{v}}", { v: vendors.join(", ") }));
  if (p.excludeAgencies === true) add("excludeAgencies", t("accountView.ssFNoAgencies", "No staffing agencies"));
  const days = pos(p.maxAgeDays);
  if (days) add("maxAgeDays", t("accountView.ssFFresh", "Posted in the last {{count}} days", { count: days }));
  return out;
}

/** The chips, or one chip saying the search is the whole board. */
export function searchFilterChips(raw: unknown, t: TFunction): FilterChip[] {
  const chips = describeSearchFilters(raw, t);
  return chips.length ? chips : [{ key: "all", text: t("accountView.ssFAll", "Every job on the board") }];
}
