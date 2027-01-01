/**
 * READY-MADE CITY BOARDS (get-found round 27, 2026-12-31). A job centre in
 * Houston or a library in Denver should not have to work out how our place
 * filter spells their city: /job-board-widget offers each of twelve US metros
 * as a finished board, plus that city's board for each demand field where the
 * board really has the openings, every one a single Copy button.
 *
 * ONLY FILTERS THE BOARD APPLIES. A ready-made board sets nothing but `location`
 * (and, for a field board, `field`): src/lib/job-widget.ts widgetListBody sends
 * them as `location` and `category`. The proof reads (12-31, the widget's own
 * request: newest, 30 days, no staffing agencies) came back with no
 * ignoredFilters and no filterIntegrity, an appliedSignature naming the place,
 * and every row in the city or the nearby towns the board said it searched
 * (~/.config/resumebooster/get-found-1230/round27.md). A ready-made board
 * never sets q, remote or a list, so nothing a partner pastes leans on a filter
 * the board could drop silently.
 *
 * WHICH CITIES. Round 5's twelve metros (src/data/field-city-landers.ts on
 * feat/1230-get-found-r5), each spelled as the board's place filter reads it.
 * Washington and Portland stay out: the place match is a substring of the
 * posting's stated place, and each of those names more than one city.
 *
 * WHICH FIELDS. Round 5's six demand fields (the searches people typed), each
 * offered in a city only when the widget's own request counted at least
 * READY_CITY_MIN_OPENINGS openings there (round 5's opening bar) on
 * READY_CITY_COUNTED_ON. The counts are data below, so the bar is a test, not
 * a hand-picked list. A pasted board lives on someone else's page for years;
 * if a city's field thins out later the board shows fewer rows, never another
 * city's jobs or a general board.
 *
 * Pure data and pure functions: no React, no I/O.
 */
import { DEFAULT_WIDGET, type WidgetConfig } from "@/lib/job-widget";
import type { BoardCategorySlug } from "@/lib/job-board-categories";

export interface ReadyMetro {
  /** Lower case, hyphens, the state last ("chicago-il"), as round 5's pages. */
  slug: string;
  city: string;
  state: string;
  /** What the board's place filter is sent, verbatim. */
  location: string;
}

const metro = (city: string, state: string): ReadyMetro => ({
  slug: `${city.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${state.toLowerCase()}`,
  city,
  state,
  location: `${city}, ${state}`,
});

/** Round 5's twelve metros, in its order. */
export const READY_METROS: readonly ReadyMetro[] = [
  metro("New York", "NY"),
  metro("Los Angeles", "CA"),
  metro("Chicago", "IL"),
  metro("Houston", "TX"),
  metro("Phoenix", "AZ"),
  metro("Dallas", "TX"),
  metro("Atlanta", "GA"),
  metro("Boston", "MA"),
  metro("Seattle", "WA"),
  metro("Austin", "TX"),
  metro("Denver", "CO"),
  metro("San Francisco", "CA"),
];

/** Round 5's demand fields, most searched first. */
export const READY_CITY_FIELDS = ["healthcare", "engineering", "operations", "finance", "data_ai", "design"] as const satisfies readonly BoardCategorySlug[];
export type ReadyCityField = (typeof READY_CITY_FIELDS)[number];

/** At least this many openings in the widget's own count, or the city gets no board for that field (round 5's bar). */
export const READY_CITY_MIN_OPENINGS = 50;
/** The day of the counts below. */
export const READY_CITY_COUNTED_ON = "2026-12-31";

/**
 * The widget's own count per metro and field on READY_CITY_COUNTED_ON: one
 * facetCounts read per metro with the widget's filters (place, 30 days, no
 * staffing agencies), r27/reads.jsonl.
 */
export const READY_CITY_COUNTS: Readonly<Record<string, Readonly<Record<ReadyCityField, number>>>> = {
  "new-york-ny": { healthcare: 536, engineering: 559, operations: 532, finance: 640, data_ai: 136, design: 116 },
  "los-angeles-ca": { healthcare: 484, engineering: 201, operations: 407, finance: 144, data_ai: 14, design: 37 },
  "chicago-il": { healthcare: 1101, engineering: 551, operations: 993, finance: 551, data_ai: 101, design: 59 },
  "houston-tx": { healthcare: 470, engineering: 339, operations: 974, finance: 214, data_ai: 17, design: 24 },
  "phoenix-az": { healthcare: 329, engineering: 189, operations: 630, finance: 101, data_ai: 15, design: 7 },
  "dallas-tx": { healthcare: 382, engineering: 238, operations: 658, finance: 228, data_ai: 24, design: 17 },
  "atlanta-ga": { healthcare: 175, engineering: 264, operations: 548, finance: 185, data_ai: 45, design: 21 },
  "boston-ma": { healthcare: 551, engineering: 220, operations: 238, finance: 180, data_ai: 36, design: 24 },
  "seattle-wa": { healthcare: 268, engineering: 236, operations: 257, finance: 79, data_ai: 19, design: 16 },
  "austin-tx": { healthcare: 422, engineering: 698, operations: 1098, finance: 223, data_ai: 33, design: 26 },
  "denver-co": { healthcare: 561, engineering: 494, operations: 747, finance: 190, data_ai: 27, design: 27 },
  "san-francisco-ca": { healthcare: 232, engineering: 485, operations: 338, finance: 212, data_ai: 55, design: 32 },
};

/** The fields a metro gets a ready-made board for: those whose count cleared the bar, in demand order. */
export function readyCityFields(slug: string): ReadyCityField[] {
  const counts = READY_CITY_COUNTS[slug];
  if (!counts) return [];
  return READY_CITY_FIELDS.filter((f) => (counts[f] ?? 0) >= READY_CITY_MIN_OPENINGS);
}

/** A city's general board: every field, in that place. */
export function readyCityBoard(m: ReadyMetro): WidgetConfig {
  return { ...DEFAULT_WIDGET, location: m.location };
}

/** A city's field board: one field, in that place. */
export function readyCityFieldBoard(m: ReadyMetro, field: ReadyCityField): WidgetConfig {
  return { ...DEFAULT_WIDGET, field, location: m.location };
}

/** Every ready-made board for a metro: its general board first, then each field that cleared the bar. */
export function readyCityBoards(m: ReadyMetro): WidgetConfig[] {
  return [readyCityBoard(m), ...readyCityFields(m.slug).map((f) => readyCityFieldBoard(m, f))];
}
