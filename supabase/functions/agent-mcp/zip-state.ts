/**
 * A U.S. ZIP CODE IS SEARCHED AS ITS STATE (owner, 2026-12-08: "fix all the
 * mcp errors you found"). Live 2026-12-08: search_jobs {query: "teacher",
 * location: "90210"} answered zero jobs and a hint, because the board reads
 * places by name. People and their AIs give a ZIP all the time. The first
 * three digits of a ZIP name its state by the USPS's own allocation, so a ZIP
 * is read as that state and the answer says so; a finer read (the city) would
 * need a ZIP table this function has no room for. Territories, military
 * codes and unassigned prefixes are not read (the hint still answers).
 */

const RANGES: ReadonlyArray<readonly [number, number, string]> = [
  [5, 5, "New York"], [10, 27, "Massachusetts"], [28, 29, "Rhode Island"], [30, 38, "New Hampshire"],
  [39, 49, "Maine"], [50, 54, "Vermont"], [55, 55, "Massachusetts"], [56, 59, "Vermont"], [60, 69, "Connecticut"],
  [70, 89, "New Jersey"], [100, 149, "New York"], [150, 196, "Pennsylvania"], [197, 199, "Delaware"],
  [200, 200, "Washington, DC"], [201, 201, "Virginia"], [202, 205, "Washington, DC"], [206, 219, "Maryland"],
  [220, 246, "Virginia"], [247, 268, "West Virginia"], [270, 289, "North Carolina"], [290, 299, "South Carolina"],
  [300, 319, "Georgia"], [320, 339, "Florida"], [341, 349, "Florida"], [350, 369, "Alabama"], [370, 385, "Tennessee"],
  [386, 397, "Mississippi"], [398, 399, "Georgia"], [400, 427, "Kentucky"], [430, 458, "Ohio"], [460, 479, "Indiana"],
  [480, 499, "Michigan"], [500, 528, "Iowa"], [530, 549, "Wisconsin"], [550, 567, "Minnesota"],
  [569, 569, "Washington, DC"], [570, 577, "South Dakota"], [580, 588, "North Dakota"], [590, 599, "Montana"],
  [600, 629, "Illinois"], [630, 658, "Missouri"], [660, 679, "Kansas"], [680, 693, "Nebraska"],
  [700, 714, "Louisiana"], [716, 729, "Arkansas"], [730, 732, "Oklahoma"], [733, 733, "Texas"], [734, 749, "Oklahoma"],
  [750, 799, "Texas"], [800, 816, "Colorado"], [820, 831, "Wyoming"], [832, 838, "Idaho"], [840, 847, "Utah"],
  [850, 865, "Arizona"], [870, 884, "New Mexico"], [885, 885, "Texas"], [889, 898, "Nevada"], [900, 961, "California"],
  [967, 968, "Hawaii"], [970, 979, "Oregon"], [980, 994, "Washington"], [995, 999, "Alaska"],
];

const US_ZIP = /^\s*(\d{5})(?:-\d{4})?\s*$/;

/** The state a U.S. ZIP code belongs to, or null when the text is not one or its prefix names no state. */
export function zipState(location: unknown): { zip: string; state: string } | null {
  if (typeof location !== "string") return null;
  const m = US_ZIP.exec(location);
  if (!m) return null;
  const p = Number(m[1].slice(0, 3));
  for (const [lo, hi, state] of RANGES) if (p >= lo && p <= hi) return { zip: m[1], state };
  return null;
}

/** Only when no country, or only the U.S., was asked: a five-digit code elsewhere (DE, FR, ES, IT) is that country's own. */
export function readsAsUsZip(country: unknown): boolean {
  if (country === undefined || country === null) return true;
  const codes = String(country).split(",").map((c) => c.trim().toUpperCase()).filter(Boolean);
  return codes.length === 0 || (codes.length === 1 && codes[0] === "US");
}

export const zipNote = (zip: string, state: string, countrySent: boolean): string =>
  `${zip} was read as a U.S. ZIP code and searched as all of ${state}: this board reads places by name, and a ZIP names its state, not a radius. ` +
  `For a closer search send the city and state, e.g. "Austin, TX".` +
  (countrySent ? "" : " If it is a postal code outside the U.S., send the city's name and its country instead.");
