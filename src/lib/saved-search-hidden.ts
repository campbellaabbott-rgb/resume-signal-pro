/**
 * SAVED SEARCHES WAITING OUT THEIR UNDO (acct round 3).
 *
 * Deleting a saved search hides it at once and sends the delete only after a
 * six-second Undo (SavedSearchesCard, T9). The other cards that list saved
 * searches (Today's "new since" line, Companies you follow) re-read only once
 * the delete is written, so for those six seconds they still showed what the
 * person had just deleted. The card says here which ids are hidden; the
 * others leave them out until Undo puts them back or the delete lands.
 */
import { useSyncExternalStore } from "react";

let hidden: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
const set = (next: ReadonlySet<string>) => { hidden = next; listeners.forEach((l) => l()); };

/** The search leaves every list on the page while its delete waits. */
export function hideSavedSearch(id: string): void {
  if (hidden.has(id)) return;
  set(new Set([...hidden, id]));
}

/** Undo, a refused delete, or a delete that has landed (the lists re-read without it). */
export function unhideSavedSearch(id: string): void {
  if (!hidden.has(id)) return;
  const next = new Set(hidden);
  next.delete(id);
  set(next);
}

export function hiddenSavedSearches(): ReadonlySet<string> { return hidden; }

/** The ids hidden right now; re-renders when one is hidden or comes back. */
export function useHiddenSavedSearches(): ReadonlySet<string> {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => hidden,
    () => hidden,
  );
}

/** For tests: forget every hidden id. */
export function resetHiddenSavedSearches(): void { set(new Set()); }
