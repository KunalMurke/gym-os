import { useEffect, useState } from "react";
import { ShieldCheck, KeyRound, CheckCircle2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useActiveRole } from "@/app/useActiveRole";

export function MfaSettingsCard() {
  const { isLive } = useActiveRole();
  const [factors, setFactors] = useState<{ id: string; friendly_name?: string; status: string }[]>([]);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [enrollFactorId, setEnrollFactorId] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!isLive || !client) return;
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
  }, [isLive]);

  const handleEnroll = async () => {
    if (!supabase) return;
    setStatusMsg(null);
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "GYM OS Authenticator",
    });
    if (error || !data) {
      setStatusMsg(error?.message ?? "Failed to start MFA enrolment.");
      return;
    }
    setEnrollFactorId(data.id);
    setQrSvg(data.totp.qr_code);
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !enrollFactorId || !totpCode.trim()) return;
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId: enrollFactorId,
      code: totpCode.trim(),
    });
    if (error) {
      setStatusMsg(`Verification failed: ${error.message}`);
      return;
    }
    const { data } = await supabase.auth.mfa.listFactors();
    if (data?.totp) setFactors(data.totp);
    setQrSvg(null);
    setEnrollFactorId(null);
    setTotpCode("");
    setStatusMsg("Two-factor authentication (TOTP) is now active on your account.");
  };

  const verifiedCount = factors.filter((f) => f.status === "verified").length;

  return (
    <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-accent-text" />
          <h3 className="text-sm font-semibold text-ink">
            Two-Factor Authentication (TOTP MFA)
          </h3>
        </div>
        {verifiedCount > 0 ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-500">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Enabled
          </span>
        ) : (
          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-500">
            Not Enrolled
          </span>
        )}
      </div>

      <p className="text-xs text-ink-muted">
        Protect your Gym Owner or Super Admin account with an authenticator app (Google Authenticator, Authy, or 1Password).
      </p>

      {statusMsg && (
        <div className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-xs text-ink">
          {statusMsg}
        </div>
      )}

      {!isLive ? (
        <p className="text-xs text-ink-muted">
          MFA enrolment is available in Live Mode.
        </p>
      ) : qrSvg ? (
        <form onSubmit={handleVerify} className="space-y-3">
          <div
            className="inline-block rounded-xl bg-white p-3"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
          <p className="text-xs text-ink-muted">
            Scan this QR code with your authenticator app, then enter the 6-digit code below:
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              required
              maxLength={6}
              placeholder="123456"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              className="w-36 rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink"
            />
            <button
              type="submit"
              className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink"
            >
              Verify &amp; Activate
            </button>
          </div>
        </form>
      ) : (
        verifiedCount === 0 && (
          <button
            type="button"
            onClick={handleEnroll}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Set Up Authenticator App
          </button>
        )
      )}
    </div>
  );
}
