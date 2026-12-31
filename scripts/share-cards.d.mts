// Types for scripts/share-cards.mjs (get-found round 29: the share card each page family carries).

export interface ShareCard {
  id: string;
  kicker: string;
  title: string;
  sub: string;
  shown: string;
  alt: string;
}

export interface ShareCardHead {
  /** The card's id, or null when the address keeps the default card. */
  id: string | null;
  /** Absolute URL of the image. */
  image: string;
  alt: string;
  width: number;
  height: number;
  type: string;
}

export const SITE: string;
export const SHARE_CARD_WIDTH: number;
export const SHARE_CARD_HEIGHT: number;
export const SHARE_CARD_TYPE: string;
export const SHARE_CARD_DIR: string;
export const SHARE_CARD_MAX_BYTES: number;
export const SHARE_CARDS_MAX_TOTAL_BYTES: number;
export const DEFAULT_SHARE_CARD: Readonly<{ image: string; alt: string }>;
export const SHARE_CARD_FIELDS: ReadonlyArray<readonly [string, string]>;
export const SHARE_CARDS: ReadonlyArray<ShareCard>;
export function shareCardPath(id: string): string;
export function shareCardKey(path: string): string;
export function shareCardIdFor(path: string): string | null;
export function shareCardFor(path: string, opts?: { live?: boolean }): ShareCardHead;
