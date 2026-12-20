/**
 * ONE CARD THAT THROWS IS ONE CARD THAT SAYS SO (owner, 2026-12-19). Each
 * settings card sits in the shared boundary (components/shared/CardBoundary)
 * with the settings words: "Nothing in it was changed", and Try again
 * remounts only that card, so the rest of the page keeps working.
 */
import type { ReactNode } from "react";
import { CardBoundary as SharedBoundary } from "@/components/shared/CardBoundary";

export function CardBoundary({ name, children }: { name: string; children: ReactNode }) {
  return <SharedBoundary name={name} variant="settings" scope="account-settings">{children}</SharedBoundary>;
}
