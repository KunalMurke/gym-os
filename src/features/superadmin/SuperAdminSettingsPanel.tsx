import { useState } from "react";
import { Download, Shield, Upload, Server, Mail, Globe, User } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { MfaSettingsCard } from "@/features/auth/MfaSettingsCard";

interface GymOption {
  id: string;
  name: string;
  slug: string;
}

interface SuperAdminSettingsPanelProps {
  adminEmail: string | null;
  gyms: GymOption[];
  isLive: boolean;
  onRestored: () => void;
}

export function SuperAdminSettingsPanel({
  adminEmail,
  gyms,
  isLive,
  onRestored,
}: SuperAdminSettingsPanelProps) {
  const [selectedGymId, setSelectedGymId] = useState(gyms[0]?.id ?? "");
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [preview, setPreview] = useState<{
    id: string;
    name: string;
    slug: string;
    membersCount: number;
    paymentsCount: number;
    hasConflict: boolean;
    raw: Record<string, unknown>;
  } | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleExport = async () => {
    const targetId = selectedGymId || gyms[0]?.id;
    if (!isLive || !supabase || !targetId) return;
    setExporting(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase.rpc("admin_export_gym_backup", {
        p_gym_id: targetId,
      });
      if (error) throw error;
      const gymSlug = gyms.find((g) => g.id === targetId)?.slug ?? "gym";
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${gymSlug}-backup-v2-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback(`Exported v2 backup for ${gymSlug}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to export backup");
    } finally {
      setExporting(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setFeedback(null);
    setErrorMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const gym = parsed.gym as Record<string, unknown> | undefined;
      if (parsed.schema_version !== 2 || !gym?.id || !gym?.slug) {
        setPreview(null);
        setErrorMsg("Incompatible or incomplete backup file. Expected schema_version 2.");
        return;
      }
      const id = String(gym.id);
      const slug = String(gym.slug);
      const hasConflict = gyms.some((g) => g.id === id || g.slug === slug);
      setRestoreError(null);
      setPreview({
        id,
        name: String(gym.name ?? slug),
        slug,
        membersCount: Array.isArray(parsed.members) ? parsed.members.length : 0,
        paymentsCount: Array.isArray(parsed.payments) ? parsed.payments.length : 0,
        hasConflict,
        raw: parsed,
      });
    } catch {
      setPreview(null);
      setErrorMsg("Invalid JSON backup file.");
    }
  };

  const handleConfirmRestore = async () => {
    if (!isLive || !supabase || !preview) return;
    setRestoring(true);
    setFeedback(null);
    setErrorMsg(null);
    setRestoreError(null);
    try {
      const { error } = await supabase.rpc("admin_restore_gym", {
        p_backup: preview.raw,
      });
      if (error) {
        const code = (error as { code?: string }).code;
        const rawMsg = error.message || "Restore failed";
        if (rawMsg.toLowerCase().includes("restore conflict")) {
          throw new Error("Gym already exists: a gym with this ID or slug already exists. Restore was blocked to prevent overwriting existing records.");
        }
        throw new Error(code ? `${rawMsg} (SQLSTATE ${code})` : rawMsg);
      }
      setFeedback(`Restored ${preview.name} (${preview.slug}) successfully.`);
      setPreview(null);
      onRestored();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
            ? String((err as { message: unknown }).message)
            : "Restore failed";
      setRestoreError(msg);
      setErrorMsg(msg);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-xl border border-accent/40 bg-accent/10 px-4 py-2 text-xs text-ink">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-400">
          {errorMsg}
        </div>
      )}

      {/* A. My Account */}
      <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-2">
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 text-accent-text" />
          <h3 className="text-sm font-semibold text-ink">My Account</h3>
        </div>
        <p className="text-xs text-ink-muted">
          Signed in as Platform Super Admin: <span className="font-medium text-ink">{adminEmail ?? "Authenticated Admin"}</span>
        </p>
      </div>

      {/* B. Security */}
      <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-accent-text" />
          <h3 className="text-sm font-semibold text-ink">Security & Support Access</h3>
        </div>
        <p className="text-xs text-ink-muted">
          Support access is owner-approved, read-only, and automatically expires after 24 hours.
        </p>
        <MfaSettingsCard />
      </div>

      {/* C. Backup & Recovery */}
      <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Download className="h-4 w-4 text-accent-text" />
          <h3 className="text-sm font-semibold text-ink">Backup & Recovery (v2)</h3>
        </div>
        <p className="text-xs text-ink-muted">
          Export complete gym data (core, staff, PT, commissions, coaching, expenses) without deleting the gym, or restore from a v2 JSON backup.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedGymId || gyms[0]?.id || ""}
            onChange={(e) => setSelectedGymId(e.target.value)}
            className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
          >
            {gyms.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.slug})
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={exporting || gyms.length === 0}
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? "Exporting..." : "Export Backup"}
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-hairline bg-canvas px-4 py-2 text-xs font-medium text-ink">
            <Upload className="h-3.5 w-3.5" />
            Select Backup File
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleFileSelect}
              className="hidden"
            />
          </label>
        </div>

        {preview && (
          <div className="rounded-xl border border-accent/40 bg-canvas p-4 space-y-2 text-xs">
            <p className="font-semibold text-ink">
              Restore Preview: {preview.name} ({preview.slug})
            </p>
            <p className="text-ink-muted">
              {preview.membersCount} members · {preview.paymentsCount} payments · schema_version 2
            </p>
            {preview.hasConflict && (
              <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-amber-300">
                Conflict detected: A gym with this ID or slug already exists. Delete or rename the conflicting gym before restoring.
              </p>
            )}
            {restoreError && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-rose-400">
                {restoreError}
              </p>
            )}
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={restoring || preview.hasConflict}
                onClick={handleConfirmRestore}
                className="rounded-lg bg-accent px-3 py-1.5 font-semibold text-accent-ink disabled:opacity-50"
              >
                {restoring ? "Restoring..." : "Confirm Restore"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  setRestoreError(null);
                }}
                className="rounded-lg border border-hairline px-3 py-1.5 text-ink-muted"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* D. Email & Invitations */}
      <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-2">
        <div className="flex items-center gap-2">
          <Mail className="h-4 w-4 text-accent-text" />
          <h3 className="text-sm font-semibold text-ink">Email & Invitations</h3>
        </div>
        <p className="text-xs text-ink-muted">
          Owner invitations use Supabase Auth via <code className="text-ink">admin-provision</code> with automatic recovery-link fallback for existing accounts.
        </p>
      </div>

      {/* E. Platform Defaults */}
      <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-2">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-accent-text" />
          <h3 className="text-sm font-semibold text-ink">Platform Defaults</h3>
        </div>
        <p className="text-xs text-ink-muted">
          Default Timezone: <span className="text-ink">Asia/Kolkata</span> · Default Currency: <span className="text-ink">INR (₹)</span> · Theme: <span className="text-ink">Volt Black / Ice Lime</span>
        </p>
      </div>

      {/* F. System Information */}
      <div className="rounded-2xl border border-hairline bg-surface p-5 space-y-2">
        <div className="flex items-center gap-2">
          <Server className="h-4 w-4 text-accent-text" />
          <h3 className="text-sm font-semibold text-ink">System Information</h3>
        </div>
        <p className="text-xs text-ink-muted">
          Backup Format: <span className="text-ink">schema_version 2 (20 tables)</span> · WhatsApp & Razorpay: <span className="text-ink">Disabled (Sandbox/Dev)</span>
        </p>
      </div>
    </div>
  );
}
