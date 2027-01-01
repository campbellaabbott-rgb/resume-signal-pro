/**
 * Pay and budget rules: P1-P4 (roles, §4), M10 pay-law rows (§11), PB1-PB2 and the individual
 * limits PJ11 (projects, §12.1/§12.3). Pure: FX comes from the static table in money.ts.
 */
import { annualFloorUsd, annualise, knownCurrency, type PayPeriod, PERIOD_FACTOR, toUsd } from "./money.ts";
import { PAY_LAW } from "./regions.ts";
import type { Evidence, PostFields, PosterKind, RuleResult } from "./types.ts";

const ok = (rule: string): RuleResult => ({ rule, outcome: "pass", evidence: [] });
const PERIODS: readonly PayPeriod[] = ["hour", "day", "week", "month", "year"];
const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** Is the structured role pay in the P2 bait band? (Also read by M8.) */
export function rolePayBait(f: PostFields): boolean {
  const p = f.pay;
  if (!p || !num(p.max) || !knownCurrency(p.currency) || !PERIODS.includes(p.period)) return false;
  const maxUsd = toUsd(p.max, p.currency)!;
  const annualMax = maxUsd * PERIOD_FACTOR[p.period];
  return annualMax > 1_000_000 || annualMax / 2080 > 500;
}

export function rolePayRules(f: PostFields): RuleResult[] {
  const p = f.pay;
  const ev: Evidence[] = [];
  if (!p) return [{ rule: "P1", outcome: "refuse", evidence: [{ detail: "no pay range" }] }];
  if (!num(p.min) || !num(p.max)) ev.push({ detail: "min and max must be numbers" });
  else {
    if (p.min <= 0) ev.push({ detail: "min must be above 0 (unpaid and volunteer roles are not posted)" });
    if (p.max < p.min) ev.push({ detail: "max is below min" });
  }
  if (!knownCurrency(p.currency)) ev.push({ detail: `unsupported currency ${String(p.currency)}` });
  if (!PERIODS.includes(p.period)) ev.push({ detail: `unknown period ${String(p.period)}` });
  if (ev.length) return [{ rule: "P1", outcome: "refuse", evidence: ev }];

  const out: RuleResult[] = [ok("P1")];
  const minUsd = toUsd(p.min, p.currency)!;
  const maxUsd = toUsd(p.max, p.currency)!;
  const hourlyMax = (maxUsd * PERIOD_FACTOR[p.period]) / 2080;
  out.push(rolePayBait(f)
    ? { rule: "P2", outcome: "flag", evidence: [{ detail: `max ≈ USD ${Math.round(annualise(maxUsd, p.period)).toLocaleString("en-US")} a year (${Math.round(hourlyMax)}/h)` }] }
    : ok("P2"));
  out.push(p.max / p.min > 3 ? { rule: "P3", outcome: "flag", evidence: [{ detail: `range spread ${(p.max / p.min).toFixed(1)}×` }] } : ok("P3"));
  const floor = annualFloorUsd(p.currency);
  const annualMin = annualise(minUsd, p.period);
  const lowAnnual = f.employmentType === "full_time" && annualMin < floor;
  const lowHourly = p.period === "hour" && minUsd < Math.min(2, floor / 2080);
  out.push(lowAnnual || lowHourly
    ? { rule: "P4", outcome: "flag", evidence: [{ detail: `min ≈ USD ${Math.round(annualMin).toLocaleString("en-US")} a year, under the ${p.currency} floor` }] }
    : ok("P4"));
  return out;
}

/** M10: jurisdiction rows (CO/WA/IL benefits line; Ontario spread cap, vacancy + AI answers, "Canadian experience"). */
export function payLawRules(f: PostFields, foldedText: string): RuleResult {
  if (f.kind !== "role") return ok("M10");
  const country = (f.country ?? "").toUpperCase();
  const region = (f.regionCode ?? "").toUpperCase().replace(/^[A-Z]{2}-/, "");
  if (f.workMode === "remote") {
    // Colorado, Washington and Illinois pay-transparency rules reach remote roles that could be filled there.
    const usRemote = (f.applicantCountries ?? []).map((c) => String(c).toUpperCase()).includes("US");
    if (usRemote && !(f.benefitsLine ?? "").trim()) return { rule: "M10", outcome: "flag", evidence: [{ detail: "remote role open to US applicants: CO/WA/IL ask for a benefits line" }] };
    return ok("M10");
  }
  // Where the law differs by state/province, a missing region cannot be judged (fail closed).
  if ((country === "US" || country === "CA") && !region) return { rule: "M10", outcome: "flag", evidence: [{ detail: `no state/province given for a ${country} role (pay-law rows cannot be checked)` }] };
  const row = PAY_LAW.find((r) => r.country === country && r.region === region);
  if (!row) return ok("M10");
  const refuse: Evidence[] = [];
  const flag: Evidence[] = [];
  if (row.benefitsLine && !(f.benefitsLine ?? "").trim()) refuse.push({ detail: `${country}-${region} requires a "benefits and other pay" line` });
  if (row.spreadCapCad && f.pay && knownCurrency(f.pay.currency)) {
    const cad = (x: number) => (toUsd(annualise(x, f.pay!.period), f.pay!.currency)! / (toUsd(1, "CAD")!));
    const spread = cad(f.pay.max) - cad(f.pay.min);
    if (cad(f.pay.max) <= (row.spreadCapUntilTop ?? Infinity) && spread > row.spreadCapCad) refuse.push({ detail: `Ontario: the range spans CAD ${Math.round(spread).toLocaleString("en-US")} (cap ${row.spreadCapCad.toLocaleString("en-US")})` });
  }
  if (row.vacancyAndAiAnswers) {
    if (typeof f.existingVacancy !== "boolean") refuse.push({ detail: "Ontario: answer whether this is an existing vacancy" });
    if (typeof f.aiScreening !== "boolean") refuse.push({ detail: "Ontario: answer whether AI is used to screen applicants" });
  }
  for (const re of row.flagPhrases ?? []) { const m = re.exec(foldedText); if (m) flag.push({ detail: `${country}-${region}: may not require it`, match: m[0] }); }
  if (refuse.length) return { rule: "M10", outcome: "refuse", evidence: [...refuse, ...flag] };
  return flag.length ? { rule: "M10", outcome: "flag", evidence: flag } : ok("M10");
}

const DURATION_WEEKS: Record<string, number> = { lt_1w: 1, "1_4w": 4, "1_3m": 13, gt_3m: 26 };

/** USD per hour of a project rate. */
function rateHourlyUsd(b: NonNullable<PostFields["budget"]>, amount: number): number {
  const usd = toUsd(amount, b.currency)!;
  return b.per === "day" ? usd / 8 : usd;
}

/** Rough USD total of a project budget (fixed: max; rate: max × hours/week × weeks). */
export function projectTotalUsd(f: PostFields): number | null {
  const b = f.budget;
  if (!b || !knownCurrency(b.currency) || !num(b.max)) return null;
  if (b.type === "fixed") return toUsd(b.max, b.currency);
  // Hours outside 1-80 are refused by Q1; here they are clamped so the total is never shrunk.
  const hours = num(f.hoursPerWeek) && f.hoursPerWeek! >= 1 ? Math.min(f.hoursPerWeek!, 80) : 40;
  return rateHourlyUsd(b, b.max) * hours * (DURATION_WEEKS[f.duration ?? "gt_3m"] ?? 26);
}

export function projectBudgetRules(f: PostFields, poster: { kind: PosterKind; priorProjects?: number; budgetCapUsd?: number }): RuleResult[] {
  const b = f.budget;
  const ev: Evidence[] = [];
  if (!b) return [{ rule: "PB1", outcome: "refuse", evidence: [{ detail: "no budget" }] }];
  if (b.type !== "fixed" && b.type !== "rate") ev.push({ detail: "budget type must be fixed or rate" });
  if (!num(b.min) || !num(b.max)) ev.push({ detail: "budget amounts must be numbers" });
  else {
    if (b.min <= 0) ev.push({ detail: "budget must be above 0" });
    if (b.max < b.min) ev.push({ detail: "max is below min" });
  }
  if (!knownCurrency(b.currency)) ev.push({ detail: `unsupported currency ${String(b.currency)}` });
  if (b.type === "rate" && b.per !== "hour" && b.per !== "day") ev.push({ detail: "a rate is per hour or per day" });
  if (ev.length) return [{ rule: "PB1", outcome: "refuse", evidence: ev }];

  const out: RuleResult[] = [{ rule: "PB1", outcome: "pass", evidence: [] }];
  const pb2: Evidence[] = [];
  if (b.type === "fixed" && toUsd(b.min, b.currency)! < 50) pb2.push({ detail: "fixed budget under USD 50" });
  if (b.type === "rate") {
    if (rateHourlyUsd(b, b.min) < 8) pb2.push({ detail: "rate under USD 8 an hour" });
    if (rateHourlyUsd(b, b.max) > 500) pb2.push({ detail: "rate over USD 500 an hour" });
  }
  if (b.max / b.min > 5) pb2.push({ detail: `budget spread ${(b.max / b.min).toFixed(1)}×` });
  out.push(pb2.length ? { rule: "PB2", outcome: "flag", evidence: pb2 } : { rule: "PB2", outcome: "pass", evidence: [] });

  // PJ11 / §12.1: individuals.
  if (poster.kind === "individual") {
    const cap = num(poster.budgetCapUsd) ? poster.budgetCapUsd! : 25_000;
    const total = projectTotalUsd(f) ?? 0;
    const fixedMaxUsd = b.type === "fixed" ? toUsd(b.max, b.currency)! : 0;
    if (b.type === "fixed" && fixedMaxUsd > cap) out.push({ rule: "PJ11", outcome: "refuse", evidence: [{ detail: `an individual's fixed budget over USD ${cap.toLocaleString("en-US")} (owner can raise it for the account)` }] });
    else if (b.type === "rate" && total > cap) out.push({ rule: "PJ11", outcome: "refuse", evidence: [{ detail: `an individual's rate budget totals ≈ USD ${Math.round(total).toLocaleString("en-US")}, over ${cap.toLocaleString("en-US")} (owner can raise it for the account)` }] });
    else {
      const f11: Evidence[] = [];
      if ((poster.priorProjects ?? 0) < 2) f11.push({ detail: "one of an individual's first 2 projects (N1i)" });
      if (total > 5_000) f11.push({ detail: `budget ≈ USD ${Math.round(total).toLocaleString("en-US")}, over 5,000` });
      out.push(f11.length ? { rule: "PJ11", outcome: "flag", evidence: f11 } : { rule: "PJ11", outcome: "pass", evidence: [] });
    }
  }
  return out;
}

/** Form nudge (§12.2): a 3+ month, 30+ h/week, rate-paid project looks like a contract job. */
export function looksLikeContractJob(f: PostFields): boolean {
  return f.kind === "project" && f.duration === "gt_3m" && (f.hoursPerWeek ?? 0) >= 30 && f.budget?.type === "rate";
}
