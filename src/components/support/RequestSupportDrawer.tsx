import React, { useState } from "react";
import { X, ShieldAlert, Clock, Layers } from "lucide-react";
import { SUPPORT_DURATIONS, SUPPORT_MODULES, requestSupportAccess } from "../../lib/supportAccess";

interface GymOption {
  id: string;
  name: string;
  slug: string;
}

interface RequestSupportDrawerProps {
  open: boolean;
  onClose: () => void;
  gyms: GymOption[];
  defaultGymId?: string;
  onSuccess: () => void;
}

export function RequestSupportDrawer({
  open,
  onClose,
  gyms,
  defaultGymId,
  onSuccess,
}: RequestSupportDrawerProps) {
  const [gymId, setGymId] = useState(defaultGymId ?? gyms[0]?.id ?? "");
  const effectiveGymId = gymId || defaultGymId || gyms[0]?.id || "";
  const [reason, setReason] = useState("");
  const [selectedScope, setSelectedScope] = useState<string[]>(["dashboard"]);
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const toggleScope = (id: string) => {
    setSelectedScope((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const effectiveGymId = gymId || defaultGymId || gyms[0]?.id || "";
    if (!effectiveGymId) {
      setError("Please select a gym.");
      return;
    }
    if (!reason.trim()) {
      setError("Please provide a reason for support access.");
      return;
    }
    if (selectedScope.length === 0) {
      setError("Select at least one module scope.");
      return;
    }
    setSubmitting(true);
    try {
      await requestSupportAccess(effectiveGymId, reason.trim(), selectedScope, durationMinutes);
      setReason("");
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit support request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-lg bg-surface border-l border-hairline h-full overflow-y-auto p-6 flex flex-col gap-5 text-ink">
        <div className="flex items-center justify-between border-b border-hairline pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-volt" />
            <h2 className="text-lg font-display font-semibold">Request Support Access</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-white/5"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-ink-muted leading-relaxed">
          Support access is <strong className="text-ink">read-only</strong>, requires explicit
          approval from the gym Owner, and automatically expires after the approved duration (max
          24 hours).
        </p>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1.5">Target Gym</label>
            <select
              value={effectiveGymId}
              onChange={(e) => setGymId(e.target.value)}
              disabled={Boolean(defaultGymId)}
              className="w-full rounded-lg bg-canvas border border-hairline px-3 py-2 text-sm text-ink focus:border-volt focus:outline-none disabled:opacity-70"
            >
              {gyms.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.slug})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1.5">
              Reason for Investigation <span className="text-red-400">*</span>
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Investigating payment ledger discrepancy reported by owner"
              className="w-full rounded-lg bg-canvas border border-hairline px-3 py-2 text-sm text-ink focus:border-volt focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-ink-muted mb-2">
              <Layers className="w-3.5 h-3.5 text-volt" />
              Requested Module Scope (minimum practical)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SUPPORT_MODULES.map((mod) => {
                const checked = selectedScope.includes(mod.id);
                return (
                  <label
                    key={mod.id}
                    className={`flex items-start gap-2.5 rounded-lg border p-2.5 cursor-pointer transition ${
                      checked
                        ? "border-volt/60 bg-volt/10"
                        : "border-hairline bg-canvas/60 hover:border-white/20"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleScope(mod.id)}
                      className="mt-0.5 accent-[#C6FF38]"
                    />
                    <div>
                      <div className="text-xs font-medium text-ink">{mod.label}</div>
                      <div className="text-[11px] text-ink-muted">{mod.description}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-ink-muted mb-1.5">
              <Clock className="w-3.5 h-3.5 text-volt" />
              Requested Duration (Max 24 hours)
            </label>
            <select
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="w-full rounded-lg bg-canvas border border-hairline px-3 py-2 text-sm text-ink focus:border-volt focus:outline-none"
            >
              {SUPPORT_DURATIONS.map((d) => (
                <option key={d.minutes} value={d.minutes}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-hairline">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm text-ink-muted hover:text-ink hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-volt text-obsidian hover:brightness-105 disabled:opacity-50"
            >
              {submitting ? "Submitting..." : "Send Support Request"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
