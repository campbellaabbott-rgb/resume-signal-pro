import { useState } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ADMIN_LOCKED_MESSAGE, checkAdminKey, getStoredAdminKey, setStoredAdminKey, clearStoredAdminKey } from "@/lib/admin-auth";

interface AdminAuthGateProps {
  children: React.ReactNode;
}

// Gates internal dashboards (analytics, errors) behind the owner's server-side
// secrets: ADMIN_DASHBOARD_PASSWORD, the owner's own password, or the
// ADMIN_API_KEY the dashboards asked for first. This is a UI-level gate, not a
// backend security boundary by itself — the actual enforcement is the edge
// function checking the x-admin-key header against those two secrets. Without
// this gate the dashboards simply failed silently with no way to ever provide
// that key, since nothing in the frontend ever sent it.
//
// The gate asks the server before it keeps a password (checkAdminKey): a wrong
// one is said so, and after five wrong tries from one address the server
// refuses that address for 15 minutes (429), which the gate says plainly.
export function AdminAuthGate({ children }: AdminAuthGateProps) {
  const [storedKey, setStoredKeyState] = useState<string | null>(() => getStoredAdminKey());
  const [draft, setDraft] = useState("");
  const [refusal, setRefusal] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = draft.trim();
    if (!key || checking) return;
    setChecking(true);
    setRefusal(null);
    const verdict = await checkAdminKey(key).catch(() => "ok" as const);
    setChecking(false);
    if (verdict === "locked") return setRefusal(ADMIN_LOCKED_MESSAGE);
    if (verdict === "wrong") return setRefusal("That password is not right.");
    setStoredAdminKey(key);
    setStoredKeyState(key);
  };

  const handleSignOut = () => {
    clearStoredAdminKey();
    setStoredKeyState(null);
    setDraft("");
    setRefusal(null);
  };

  if (!storedKey) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4">
        <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-4 p-6 rounded-2xl border border-border bg-card">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-full bg-primary/10">
              <Lock className="w-4 h-4 text-primary" />
            </div>
            <div>
              <h2 className="font-semibold">Admin Access Required</h2>
              <p className="text-xs text-muted-foreground">Enter your admin password</p>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="admin-key" className="text-xs">Admin password</Label>
            <Input
              id="admin-key"
              type="password"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="••••••••••••"
              autoFocus
            />
          </div>
          {refusal && (
            <p role="alert" className="text-xs text-destructive">
              {refusal}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={!draft.trim() || checking}>
            {checking ? "Checking…" : "Unlock"}
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-end px-4 pt-2">
        <Button variant="ghost" size="sm" onClick={handleSignOut} className="text-xs h-7">
          Lock dashboard
        </Button>
      </div>
      {children}
    </div>
  );
}
