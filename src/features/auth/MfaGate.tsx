import { useEffect, useState } from "react";
import { LogOut, ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/app/authContext";
import { MfaSettingsCard } from "./MfaSettingsCard";

export function MfaGate() {
  const { user, refreshMfa, signOut } = useAuth();
  const [factors, setFactors] = useState<{ id: string; status: string }[]>([]);
  const [code, setCode] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      const { data } = await client.auth.mfa.listFactors();
      if (active && data?.totp) {
        setFactors(data.totp);
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const verifiedFactor = factors.find((f) => f.status === "verified");

  const handleChallengeVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !verifiedFactor || !code.trim()) return;
    setVerifying(true);
    setErrorMsg(null);
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId: verifiedFactor.id,
      code: code.trim(),
    });
    setVerifying(false);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    await refreshMfa();
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas p-4 text-ink">
      <div className="w-full max-w-md space-y-5 rounded-2xl border border-hairline bg-surface p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-accent-text" />
            <h1 className="font-display text-lg font-bold text-ink">
              Two-Factor Verification Required
            </h1>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>

        <p className="text-xs text-ink-muted">
          Signed in as <span className="font-medium text-ink">{user?.email}</span>.
          Gym Owners and Super Admins must complete TOTP MFA before accessing the workspace.
        </p>

        {verifiedFactor ? (
          <form onSubmit={handleChallengeVerify} className="space-y-3">
            {errorMsg && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-500">
                {errorMsg}
              </div>
            )}
            <label className="block text-xs font-medium text-ink-muted">
              Enter 6-digit authenticator code
            </label>
            <input
              type="text"
              required
              maxLength={6}
              placeholder="123456"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
            />
            <button
              type="submit"
              disabled={verifying}
              className="w-full rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-accent-ink disabled:opacity-50"
            >
              {verifying ? "Verifying..." : "Verify & Continue"}
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <MfaSettingsCard />
            <button
              type="button"
              onClick={() => void refreshMfa()}
              className="w-full rounded-xl border border-hairline bg-canvas px-4 py-2 text-xs font-medium text-ink hover:bg-surface"
            >
              I have completed MFA setup — Continue
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
