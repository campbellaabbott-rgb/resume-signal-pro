/**
 * ONE TOOL'S CRASH STAYS IN THAT TOOL (account tools, 2026-12-19).
 *
 * Owner, 2026-12-19: "Make sure all of these tools for the accounts work
 * anytime someone uses them." A throw inside a tool shows the tool's own
 * "couldn't load" line with a Try again that mounts it afresh, and the rest
 * of the account page carries on. The crash goes to the error log with the
 * tool's name, as CardErrorBoundary's do.
 */
import { Component, Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { reportClientCrash } from "@/lib/client-crash-report";

function Crashed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" data-testid="tool-crashed" className="rounded-xl border border-border bg-card px-3 py-2.5 mb-4">
      <p className="text-sm text-muted-foreground">{t("accountView.toolCrashed", "This tool couldn't load.")}</p>
      <button type="button" onClick={onRetry} className="mt-1 min-h-9 text-xs font-semibold text-primary hover:underline">
        {t("accountView.toolRetry", "Try again")}
      </button>
    </div>
  );
}

interface Props { children: ReactNode; tool: string }
interface State { crashed: boolean; mount: number }

export class ToolBoundary extends Component<Props, State> {
  state: State = { crashed: false, mount: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { crashed: true };
  }

  componentDidCatch(error: Error, info: { componentStack: string }) {
    reportClientCrash({ source: "card", place: `account-tools:${this.props.tool}`, error, componentStack: info?.componentStack });
  }

  private retry = () => this.setState((s) => ({ crashed: false, mount: s.mount + 1 }));

  render() {
    if (this.state.crashed) return <Crashed onRetry={this.retry} />;
    return <Fragment key={this.state.mount}>{this.props.children}</Fragment>;
  }
}
