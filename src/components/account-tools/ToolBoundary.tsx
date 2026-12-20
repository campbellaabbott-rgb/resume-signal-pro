/**
 * ONE TOOL'S CRASH STAYS IN THAT TOOL (account tools, 2026-12-19). The
 * shared boundary (components/shared/CardBoundary) with the tool's words: a
 * throw shows "This tool couldn't load" with a Try again that mounts it
 * afresh, and the crash goes to the error log as account-tools:<tool>.
 */
import type { ReactNode } from "react";
import { CardBoundary } from "@/components/shared/CardBoundary";

export function ToolBoundary({ tool, children }: { tool: string; children: ReactNode }) {
  return <CardBoundary name={tool} variant="tool" scope="account-tools">{children}</CardBoundary>;
}
