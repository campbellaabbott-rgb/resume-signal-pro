/**
 * WHAT THE POSTER SENT, READ AS DATA AND NOTHING MORE (self-post R2; design
 * §2.3 "The server is the only judge").
 *
 * The form's PostFields (R3's type, plus R5's `project` extras) are rebuilt
 * here key by key: a field of the wrong type is dropped (so the rule that
 * needs it refuses or flags), every string is clipped, unknown keys never
 * reach storage. The post's kind comes from the post row, never the body.
 */
import type { PostFields, PostKind } from "../checks/types.ts";
import { AI_WORK_TYPES, FREE_TAGS_MAX, FREE_TAG_MAX_LEN, OTHER_WORK_TYPES, PROJECT_SKILLS, SKILLS_MAX } from "./config.ts";

export interface ProjectExtras {
  workType?: string;
  skills: string[];
  freeTags: string[];
  startDate?: string;
  timezone?: string;
}
export type ServerFields = PostFields & { project?: ProjectExtras };

const str = (v: unknown, max: number): string | undefined => (typeof v === "string" ? v.slice(0, max) : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const bool = (v: unknown): boolean | undefined => (typeof v === "boolean" ? v : undefined);
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : undefined);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const compact = <T extends Record<string, unknown>>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export function readFields(raw: unknown, kind: PostKind, opts: { keepReviewRequest?: boolean } = {}): ServerFields {
  const f = obj(raw) ?? {};
  const pay = obj(f.pay);
  const budget = obj(f.budget);
  const apply = obj(f.apply) ?? {};
  const rr = obj(f.reviewRequest);
  const project = obj(f.project);
  const countries = Array.isArray(f.applicantCountries)
    ? [...new Set(f.applicantCountries.filter((c): c is string => typeof c === "string" && /^[A-Za-z]{2}$/.test(c)).map((c) => c.toUpperCase()))].slice(0, 80)
    : undefined;
  const out = compact({
    kind,
    title: str(f.title, 300) ?? "",
    description: str(f.description, 12_000) ?? "",
    workMode: oneOf(f.workMode, ["onsite", "hybrid", "remote"] as const),
    country: typeof f.country === "string" && /^[A-Za-z]{2}$/.test(f.country) ? f.country.toUpperCase() : undefined,
    city: str(f.city, 200),
    regionCode: typeof f.regionCode === "string" && /^[A-Za-z0-9]{1,3}$/.test(f.regionCode) ? f.regionCode.toUpperCase() : undefined,
    applicantCountries: countries,
    employmentType: kind === "role" ? oneOf(f.employmentType, ["full_time", "part_time", "contract", "temporary", "internship"] as const) : undefined,
    pay: kind === "role" && pay ? compact({
      min: num(pay.min) as number, max: num(pay.max) as number,
      currency: typeof pay.currency === "string" ? pay.currency.trim().toUpperCase().slice(0, 3) : (undefined as unknown as string),
      period: oneOf(pay.period, ["hour", "day", "week", "month", "year"] as const) as "year",
      plusCommission: bool(pay.plusCommission), note: str(pay.note, 200),
    }) : undefined,
    benefitsLine: kind === "role" ? str(f.benefitsLine, 300) : undefined,
    existingVacancy: kind === "role" ? bool(f.existingVacancy) : undefined,
    aiScreening: kind === "role" ? bool(f.aiScreening) : undefined,
    budget: kind === "project" && budget ? compact({
      type: oneOf(budget.type, ["fixed", "rate"] as const) as "fixed",
      min: num(budget.min) as number,
      max: (num(budget.max) ?? num(budget.min)) as number,
      currency: typeof budget.currency === "string" ? budget.currency.trim().toUpperCase().slice(0, 3) : (undefined as unknown as string),
      per: oneOf(budget.per, ["hour", "day"] as const),
      deliveryBonus: bool(budget.deliveryBonus), note: str(budget.note, 250),
    }) : undefined,
    duration: kind === "project" ? oneOf(f.duration, ["lt_1w", "1_4w", "1_3m", "gt_3m"] as const) : undefined,
    hoursPerWeek: kind === "project" ? num(f.hoursPerWeek) : undefined,
    apply: compact({ url: str(apply.url, 2_000), email: str(apply.email, 254) }),
    expiryDays: num(f.expiryDays) ?? 30,
    reviewRequest: opts.keepReviewRequest && rr ? {
      rules: Array.isArray(rr.rules) ? rr.rules.filter((r): r is string => typeof r === "string" && /^[A-Z0-9]{1,8}$/.test(r)).slice(0, 20) : [],
      note: str(rr.note, 1_000) ?? "",
    } : undefined,
    project: kind === "project" ? compact({
      workType: oneOf(project?.workType, [...AI_WORK_TYPES, ...OTHER_WORK_TYPES] as readonly string[]),
      skills: Array.isArray(project?.skills) ? [...new Set((project!.skills as unknown[]).filter((s): s is string => typeof s === "string" && (PROJECT_SKILLS as readonly string[]).includes(s)))].slice(0, SKILLS_MAX) : [],
      freeTags: Array.isArray(project?.freeTags) ? (project!.freeTags as unknown[]).filter((s): s is string => typeof s === "string").map((s) => s.replace(/\s+/g, " ").trim().slice(0, FREE_TAG_MAX_LEN)).filter(Boolean).slice(0, FREE_TAGS_MAX) : [],
      startDate: typeof project?.startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(project.startDate) && Number.isFinite(Date.parse(project.startDate)) ? project.startDate : undefined,
      timezone: str(project?.timezone, 60),
    }) as ProjectExtras : undefined,
  }) as unknown as ServerFields;
  return out;
}

/** What a submitted project needs beyond R3's rules (rb_projects' own CHECKs): a kind of work and 1-8 skills. */
export function projectExtrasProblem(f: ServerFields): string | null {
  if (f.kind !== "project") return null;
  if (!f.project?.workType) return "workType";
  if (!f.project.skills.length) return "skills";
  return null;
}

/** The four pay columns of a revision, or none when the values would break R1's CHECKs (a refused revision). */
export function payColumns(f: ServerFields): { pay_min: number; pay_max: number; pay_currency: string; pay_period: string } | null {
  const p = f.kind === "role"
    ? (f.pay ? { min: f.pay.min, max: f.pay.max, currency: f.pay.currency, period: f.pay.period as string } : null)
    : (f.budget ? { min: f.budget.min, max: f.budget.max, currency: f.budget.currency, period: f.budget.type === "fixed" ? "fixed" : (f.budget.per as string) } : null);
  if (!p) return null;
  const periods = f.kind === "role" ? ["hour", "day", "week", "month", "year"] : ["fixed", "hour", "day"];
  if (typeof p.min !== "number" || typeof p.max !== "number" || !(p.min > 0) || !(p.max >= p.min) || !(p.max <= 1e9)) return null;
  if (typeof p.currency !== "string" || !/^[A-Z]{3}$/.test(p.currency) || !periods.includes(p.period)) return null;
  return { pay_min: p.min, pay_max: p.max, pay_currency: p.currency, pay_period: p.period };
}
