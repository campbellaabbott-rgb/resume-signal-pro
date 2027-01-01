/**
 * USE THIS JOB IN YOUR OWN AI, FROM THE POSTING'S OWN PAGE (owner, 2026-12-08:
 * "promote agent activity on the site but also be safe and secure"; "continue
 * with our plg motion").
 *
 * The board's pane has offered this since the apply pivot (Jobs.tsx
 * JobAgentHandoff); the standalone posting page, where search visitors land,
 * offered nothing. This is the same hand-off, in the board's own words
 * (jobsPage.* keys, already translated): copy a prompt that names the posting
 * and our connector, pick which AI, open it prefilled (desktop, after a pick,
 * never sent), or set the connector up.
 *
 * SAFE BY CONSTRUCTION:
 *   - the prompt is agentPrompt(), the board's: it asks the reader's AI to read
 *     the employer's form, ask the reader what only they can answer, show every
 *     draft and stop before Submit. Nothing is sent anywhere by this page;
 *   - nothing is drawn for a system the connector withholds (isWithheldSource,
 *     S14X-054), so the AI is never handed an id it would be refused;
 *   - the deep link is built only from a host the reader chose, and never on a
 *     touch screen (S14X-174), as on the board.
 *
 * Loaded lazily by JobPosting.tsx: agent-handoff reads the connector's tool
 * table, which the page's first paint does not need.
 *
 * Counted as the board counts it: job_board views agent_handoff_job and
 * agent_deeplink_job, with surface "page".
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Bot } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { MCP_CHOOSER_HOSTS } from "@/config/mcp-tools";
import {
  agentDeepLink, agentPrompt, copyText, isWithheldSource, rememberHostName, rememberedHostChoice, rememberedHostName, setupPath,
  type HandoffJob,
} from "@/lib/agent-handoff";
import { getVisitorId, postTrackEvent } from "@/lib/track-transport";

const track = (variant: string, metadata: Record<string, unknown>) =>
  postTrackEvent({ testName: "job_board", variant, eventType: "view", visitorId: getVisitorId(), metadata: { ...metadata, surface: "page" } });

export default function PostingAgentHandoff({ job, source }: { job: HandoffJob; source: string | null }) {
  const { t } = useTranslation();
  const [host, setHost] = useState<string>(() => rememberedHostName());
  const [picked, setPicked] = useState<string | null>(() => rememberedHostChoice());
  if (isWithheldSource(source)) return null;
  const coarse = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  const prompt = agentPrompt(job);
  const deep = picked && !coarse ? agentDeepLink(picked, prompt) : null;
  const copy = () => {
    track("agent_handoff_job", { host, id: job.id });
    void copyText(prompt).then((ok) => toast(ok
      ? {
          title: t("jobsPage.agentPromptCopied", "Prompt copied — paste it to your agent. It names this posting and our MCP server."),
          description: (
            <a href={setupPath(host)} className="underline underline-offset-2">
              {t("jobsPage.agentNotConnected", "Not connected yet? Set it up")}
            </a>
          ),
        }
      : { title: t("jobsPage.agentPromptFailed", "Couldn't copy the prompt") }));
  };
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" data-posting-handoff="">
      <button
        type="button"
        onClick={copy}
        className="inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
        title={t("jobsPage.openInAgentTip", "Copy a prompt for your own AI: it names this posting and our MCP server, and asks your AI to read the employer's application form, ask you what only you can answer, show you every draft and stop before Submit. You submit it yourself.")}
      >
        <Bot aria-hidden="true" className="h-3.5 w-3.5" />
        {t("jobsPage.openInAgent", "Open in your agent")}
      </button>
      <select
        value={host}
        onChange={(e) => { setHost(e.target.value); setPicked(e.target.value); rememberHostName(e.target.value); }}
        aria-label={t("jobsPage.whichAgent", "Which agent?")}
        className="rounded-md border border-border bg-background px-1.5 py-0.5 text-meta text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
      >
        {MCP_CHOOSER_HOSTS.map((h) => <option key={h.name} value={h.name}>{h.name}</option>)}
      </select>
      {deep && (
        <a
          href={deep}
          onClick={() => track("agent_deeplink_job", { host, id: job.id })}
          className="text-primary hover:underline"
          title={t("jobsPage.agentOpenThereTip", "Opens a new conversation there with the prompt filled in. Nothing is sent until you press send.")}
        >
          {t("jobsPage.agentOpenThere", "Open there (prefilled, not sent)")}
        </a>
      )}
      <Link to={setupPath(host)} className="text-muted-foreground underline underline-offset-2 hover:text-foreground">
        {t("jobsPage.agentNotConnected", "Not connected yet? Set it up")}
      </Link>
    </div>
  );
}
