/** The spellings job-board's placeTerms searches a "City, ST" as (2026-12-21), written out once for the tests that pin them. */
export const spellingsOf = (city: string, code: string, state: string): string[] => [
  `${city}, ${code}`, `${city}, ${state}`, `${city},${code}`,
  `${code} - ${city}`, `${code}-${city}`, `${code}, ${city}`, `${city}-${code}`, `${city} ${code}`,
];
