/**
 * ONE BOUNDARY FOR EVERY ACCOUNT CARD, SETTINGS CARD AND TOOL (account debug,
 * 2026-12-19; owner: "make sure all of these tools for the accounts work
 * anytime someone uses them").
 *
 * Three copies of this grew in one week (account/AccountCardBoundary,
 * account-settings/CardBoundary, account-tools/ToolBoundary), each catching
 * the same way and each logging differently: the settings one only wrote to
 * the console, so its crashes never reached the error log. They are now this
 * one class, and the three old names are thin wrappers over it.
 *
 * A card that throws while rendering shows its own "couldn't load" line with
 * Try again, which mounts the card afresh (a new key), so its reads run again;
 * every other card stays as it was. The crash goes to the error log with the
 * card's place. `quiet` renders nothing in place of a small inline piece (a
 * tracker row's line). `variant` picks only the words: a page card, a
 * settings card (nothing in it was changed) or a tool.
 */
import { Component, Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RefreshCw } from "lucide-react";
import { reportClientCrash } from "@/lib/client-crash-report";

export type CardBoundaryVariant = "card" | "settings" | "tool";

export interface CardBoundaryProps {
  /** The card's name: on the fallback as data-card-failed, and in the log's place. */
  name: string;
  children: ReactNode;
  /** A row's inline piece: a throw renders nothing rather than a card. */
  quiet?: boolean;
  variant?: CardBoundaryVariant;
  /** The log's place prefix ("account" unless said). */
  scope?: string;
}

interface State { failed: boolean; attempt: number }

function Fallback({ name, variant, onRetry }: { name: string; variant: CardBoundaryVariant; onRetry: () => void }) {
  const { t } = useTranslation();
  if (variant === "tool") {
    return (
      <div role="alert" data-testid="tool-crashed" data-card-failed={name} className="rounded-xl border border-border bg-card px-3 py-2.5 mb-4">
        <p className="text-sm text-muted-foreground">{t("accountTools.toolCrashed", "This tool couldn't load.")}</p>
        <button type="button" onClick={onRetry} className="mt-1 min-h-9 text-xs font-semibold text-primary hover:underline">
          {t("accountTools.toolRetry", "Try again")}
        </button>
      </div>
    );
  }
  const settings = variant === "settings";
  return (
    <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 mb-6" role="alert" data-card-failed={name}>
      <p className="text-sm text-muted-foreground mb-2">
        {settings
          ? t("settingsCards.boundary.failed", "This part of your account couldn't load. Nothing in it was changed.")
          : t("accountView.cardFailed", "This part of your account couldn't load. Nothing is lost.")}
      </p>
      <button type="button" onClick={onRetry} className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-secondary/40">
        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
        {settings ? t("settingsCards.boundary.retry", "Try again") : t("accountView.jfyRetry", "Try again")}
      </button>
    </div>
  );
}

export class CardBoundary extends Component<CardBoundaryProps, State> {
  state: State = { failed: false, attempt: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    try {
      reportClientCrash({ source: "card", place: `${this.props.scope ?? "account"}:${this.props.name}`, error, componentStack: info?.componentStack ?? undefined });
    } catch { /* the log is best effort */ }
  }

  private retry = () => this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }));

  render() {
    if (this.state.failed) {
      return this.props.quiet ? null : <Fallback name={this.props.name} variant={this.props.variant ?? "card"} onRetry={this.retry} />;
    }
    // A new key on Try again mounts the card afresh, so its reads run again.
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}
