/**
 * FOLLOW (round 11): one button per company that asks the board's existing
 * machinery for that employer's new roles (src/lib/follow-company.ts).
 * Signed in, it saves the same watch the company page's Watch button saves
 * and says so in a toast; signed out, it opens the no-account email alert set
 * to the employer's boards (JobAlertSignup, its heading and lede as the
 * dialog's title and description). Nothing is written until the reader acts:
 * the signed-out box asks for an address and mails a confirmation link first.
 *
 * A board name two hiring systems share (collided) is no employer: it gets
 * no Follow button, as it gets no employer-level fact.
 */
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BellPlus, Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { JobAlertSignup, type JobAlertSurface } from "@/components/jobs/JobAlertSignup";
import { followParams, followSignedIn } from "@/lib/follow-company";
import type { DirectoryRow } from "./directory-model";

// Not in JobAlertSurface (JobAlertSignup.tsx is held by another branch): the
// funnel counts these as alert_*_companies, a word the event writer admits.
export const COMPANIES_SURFACE = "companies" as string as JobAlertSurface;

export function FollowCompany({ row, variant = "icon" }: { row: DirectoryRow; variant?: "icon" | "text" }) {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  // Signed out, the alert dialog mounts on the first open and stays for its
  // close animation (round 16; round 11 review L7: every tile on the page
  // mounted a closed dialog no one opened).
  const [opened, setOpened] = useState(false);
  // The dialog opens from state, with no trigger of its own: on close, focus
  // goes back to the button that opened it, not to the page (round 16 review L7).
  const btnRef = useRef<HTMLButtonElement>(null);
  if (row.collided) return null;
  const label = t("companyProfile.directory.followLabel", "Follow {{company}}: get its new roles", { company: row.name });
  const follow = async () => {
    if (!session) { setOpened(true); setOpen(true); return; }
    if (busy) return;
    setBusy(true);
    const outcome = await followSignedIn(supabase as never, {
      userId: session.user.id,
      name: t("jobsPage.watchName", "New roles at {{company}}", { company: row.name }),
      row,
      language: i18n.language,
    });
    setBusy(false);
    if (outcome === "saved") {
      toast({
        title: t("jobsPage.watchSaved", "Watching {{company}}", { company: row.name }),
        description: t("jobsPage.watchSavedDescAlert", "We'll email you when they post new roles (daily at most — unsubscribe any time), and your account shows the new-since-last-look count."),
      });
    } else if (outcome === "exists") {
      toast({ title: t("jobsPage.watchExists", "You're already watching {{company}}.", { company: row.name }) });
    } else {
      toast({ title: t("jobsPage.saveFailed", "Couldn't save — try again."), variant: "destructive" });
    }
  };
  const params = followParams(row);
  const icon = busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <BellPlus className="h-4 w-4" aria-hidden="true" />;
  return (
    <>
      {variant === "icon" ? (
        <button
          ref={btnRef}
          type="button"
          onClick={() => { void follow(); }}
          aria-label={label}
          aria-busy={busy || undefined}
          title={t("companyProfile.directory.follow", "Follow")}
          className="relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:h-11 coarse:w-11"
          data-follow-company={row.token}
        >
          {icon}
        </button>
      ) : (
        <button
          ref={btnRef}
          type="button"
          onClick={() => { void follow(); }}
          aria-label={label}
          aria-busy={busy || undefined}
          className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11"
          data-follow-company={row.token}
        >
          {icon}
          {t("companyProfile.directory.follow", "Follow")}
        </button>
      )}
      {!session && opened ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-w-lg overflow-hidden p-0" data-follow-dialog="" onCloseAutoFocus={(e) => { e.preventDefault(); btnRef.current?.focus(); }}>
            {open ? (
              <JobAlertSignup
                params={{ companies: params.companies ?? [params.company] }}
                label={t("jobAlerts.labelCompany", "jobs at {{company}}", { company: row.name })}
                surface={COMPANIES_SURFACE}
                inDialog={{ Heading: DialogTitle, Description: DialogDescription }}
                page="/companies"
              />
            ) : null}
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
