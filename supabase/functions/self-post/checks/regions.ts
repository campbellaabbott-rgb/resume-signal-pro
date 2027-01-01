/** ISO-3166 alpha-2 codes (L2) and the EU/EEA set the launch keeps out (owner answer Q5, 2026-12-31). */
export const ISO_COUNTRIES: ReadonlySet<string> = new Set((
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR " +
  "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO " +
  "JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR " +
  "MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO " +
  "RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV " +
  "TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" "));

/** EU-27 plus the EEA's IS, LI, NO, and the EU outermost regions that carry their own ISO code. */
export const EU_EEA: ReadonlySet<string> = new Set((
  "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GF GP MQ RE YT MF AX"
).split(" "));

/** M10 pay-law table: jurisdictions as rows. `benefitsLine` = a "benefits and other pay" line is required. */
export interface PayLawRow {
  country: string;
  region: string;
  benefitsLine?: boolean;
  /** Ontario (2026-01-01): spread cap in CAD while the top is at or under `spreadCapUntilTop`. */
  spreadCapCad?: number;
  spreadCapUntilTop?: number;
  vacancyAndAiAnswers?: boolean;
  /** Text that is unlawful to require there → F. */
  flagPhrases?: RegExp[];
}
export const PAY_LAW: readonly PayLawRow[] = [
  { country: "US", region: "CO", benefitsLine: true },
  { country: "US", region: "WA", benefitsLine: true },
  { country: "US", region: "IL", benefitsLine: true },
  {
    country: "CA", region: "ON", spreadCapCad: 50_000, spreadCapUntilTop: 200_000, vacancyAndAiAnswers: true,
    flagPhrases: [/\bcanadian (work )?experience\b/],
  },
];
