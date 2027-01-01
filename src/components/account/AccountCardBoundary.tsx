/**
 * ONE CARD THROWING NEVER BLANKS THE ACCOUNT (owner 2026-12-19: "make sure
 * all of these tools for the accounts work anytime someone uses them").
 *
 * Every card on /account sits inside one of these: the shared boundary
 * (components/shared/CardBoundary) with the page card's words. A card that
 * throws shows its own "couldn't load" line with Try again, which mounts the
 * card afresh; `quiet` renders nothing in place of a row's inline piece.
 */
import type { ReactNode } from "react";
import { CardBoundary } from "@/components/shared/CardBoundary";

export function AccountCardBoundary({ name, quiet, children }: { name: string; quiet?: boolean; children: ReactNode }) {
  return <CardBoundary name={name} quiet={quiet} variant="card" scope="account">{children}</CardBoundary>;
}
