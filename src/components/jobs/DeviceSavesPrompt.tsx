/**
 * ASKED, NOT IMPORTED (review M2, 2026-12-28). Postings a reader saved on the
 * job board while signed out stay in this browser (lib/device-saved-jobs).
 * Once they are signed in, on the board or on their account page, this card
 * asks once per tab session whether to add them to the application tracker.
 * "Not now" keeps them on the device; nothing is written without "Add".
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { BookmarkCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { moveDeviceSavesToTracker, readDeviceSavedJobs, subscribeDeviceSavedJobs } from "@/lib/device-saved-jobs";

const NOT_NOW_KEY = "rb_device_saves_not_now";

export function DeviceSavesPrompt({ onMoved, className }: { onMoved?: (ids: string[]) => void; className?: string }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [count, setCount] = useState(() => readDeviceSavedJobs().length);
  const [notNow, setNotNow] = useState(() => {
    try { return sessionStorage.getItem(NOT_NOW_KEY) === "1"; } catch { return false; }
  });
  const [busy, setBusy] = useState(false);
  useEffect(() => subscribeDeviceSavedJobs(() => setCount(readDeviceSavedJobs().length)), []);

  if (!user || count === 0 || notNow) return null;

  const add = async () => {
    setBusy(true);
    try {
      const moved = await moveDeviceSavesToTracker(user.id);
      setCount(readDeviceSavedJobs().length);
      if (moved.length) onMoved?.(moved);
    } finally { setBusy(false); }
  };
  const later = () => {
    try { sessionStorage.setItem(NOT_NOW_KEY, "1"); } catch { /* asked again next render only */ }
    setNotNow(true);
  };

  return (
    <div
      role="region"
      aria-label={t("jobsPage.deviceSavesAsk", "Jobs saved on this device while signed out: {{n}}. Add them to your application tracker?", { n: count })}
      data-device-saves-prompt=""
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-primary/30 bg-primary-tint px-3 py-2 text-sm shadow-highlight ${className ?? ""}`}
    >
      <BookmarkCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-foreground">
        {t("jobsPage.deviceSavesAsk", "Jobs saved on this device while signed out: {{n}}. Add them to your application tracker?", { n: count })}
      </p>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => void add()} disabled={busy}>
          {t("jobsPage.deviceSavesAdd", "Add")}
        </Button>
        <Button size="sm" variant="outline" onClick={later} disabled={busy}>
          {t("jobsPage.deviceSavesNotNow", "Not now")}
        </Button>
      </div>
    </div>
  );
}
