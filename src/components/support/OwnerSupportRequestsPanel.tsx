import { useCallback, useEffect, useState } from "react";
import { ShieldAlert, CheckCircle2, XCircle, Ban, History } from "lucide-react";
import {
  requireSupabase,
  SUPPORT_DURATIONS,
  SUPPORT_MODULES,
  isGrantCurrentlyActive,
  reviewSupportRequest,
  revokeSupportAccess,
  type SupportAccessGrant,
  type SupportAuditLog,
} from "../../lib/supportAccess";

export function OwnerSupportRequestsPanel({ gymId }: { gymId: string }) {
  const [grants, setGrants] = useState<SupportAccessGrant[]>([]);
  const [logs, setLogs] = useState<SupportAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customScope, setCustomScope] = useState<string[]>([]);
  const [customDuration, setCustomDuration] = useState<number>(60);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const client = requireSupabase();
      const [{ data: grantData, error: gErr }, { data: logData, error: lErr }] = await Promise.all([
        client
          .from("support_access_grants")
          .select("*")
          .eq("gym_id", gymId)
          .order("created_at", { ascending: false }),
        client
          .from("support_audit_logs")
          .select("*")
          .eq("gym_id", gymId)
          .order("created_at", { ascending: false })
          .limit(30),
      ]);
      if (gErr) throw gErr;
      if (lErr) throw lErr;
      setGrants((grantData ?? []) as SupportAccessGrant[]);
      setLogs((logData ?? []) as SupportAuditLog[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load support requests.");
    } finally {
      setLoading(false);
    }
  }, [gymId]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const client = requireSupabase();
        const [{ data: grantData, error: gErr }, { data: logData, error: lErr }] = await Promise.all([
          client
            .from("support_access_grants")
            .select("*")
            .eq("gym_id", gymId)
            .order("created_at", { ascending: false }),
          client
            .from("support_audit_logs")
            .select("*")
            .eq("gym_id", gymId)
            .order("created_at", { ascending: false })
            .limit(30),
        ]);
        if (gErr) throw gErr;
        if (lErr) throw lErr;
        if (!cancelled) {
          setGrants((grantData ?? []) as SupportAccessGrant[]);
          setLogs((logData ?? []) as SupportAuditLog[]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load support requests.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [gymId]);

  const startCustomize = (g: SupportAccessGrant) => {
    setEditingId(g.id);
    setCustomScope(g.requested_scope ?? ["dashboard"]);
    setCustomDuration(g.requested_duration_minutes ?? 60);
  };

  const handleApprove = async (g: SupportAccessGrant, useCustom: boolean) => {
    setBusyId(g.id);
    setError(null);
    try {
      await reviewSupportRequest(
        g.id,
        "approve",
        useCustom ? customScope : g.requested_scope,
        useCustom ? customDuration : g.requested_duration_minutes
      );
      setEditingId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (g: SupportAccessGrant) => {
    setBusyId(g.id);
    setError(null);
    try {
      await reviewSupportRequest(g.id, "reject", undefined, undefined, "Declined by Owner");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rejection failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await revokeSupportAccess(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Revocation failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="rounded-xl border border-hairline bg-surface p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-display font-semibold text-ink flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-volt" />
            Platform Support Access Requests
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
            Support access is strictly read-only, time-limited, and can be revoked immediately.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-16 rounded-lg bg-canvas/60 animate-pulse" />
      ) : grants.length === 0 ? (
        <div className="text-xs text-ink-muted py-2">No support access requests for this gym.</div>
      ) : (
        <div className="space-y-3">
          {grants.map((g) => {
            const active = isGrantCurrentlyActive(g);
            const isEditing = editingId === g.id;
            return (
              <div
                key={g.id}
                className="rounded-lg border border-hairline bg-canvas/60 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-ink">
                        Platform Support Request
                      </span>
                      <span className="text-[11px] uppercase px-2 py-0.5 rounded-full border border-hairline text-ink-muted">
                        {g.status === "active" && !active ? "expired" : g.status}
                      </span>
                    </div>
                    <p className="text-xs text-ink/90">{g.reason}</p>
                    <div className="text-[11px] text-ink-muted flex flex-wrap gap-3">
                      <span>Modules: {(g.approved_scope ?? g.requested_scope ?? []).join(", ")}</span>
                      <span>Duration: {g.approved_duration_minutes ?? g.requested_duration_minutes} min</span>
                      <span>Requested: {new Date(g.created_at).toLocaleString()}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {g.status === "pending" && !isEditing && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === g.id}
                          onClick={() => handleApprove(g, false)}
                          className="inline-flex items-center gap-1 rounded-lg bg-volt px-3 py-1.5 text-xs font-semibold text-obsidian hover:brightness-105"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => startCustomize(g)}
                          className="rounded-lg border border-hairline px-3 py-1.5 text-xs text-ink hover:bg-white/5"
                        >
                          Reduce Scope/Duration
                        </button>
                        <button
                          type="button"
                          disabled={busyId === g.id}
                          onClick={() => handleReject(g)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </>
                    )}
                    {active && (
                      <button
                        type="button"
                        disabled={busyId === g.id}
                        onClick={() => handleRevoke(g.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-400/40 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/25"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Revoke Now
                      </button>
                    )}
                  </div>
                </div>

                {isEditing && (
                  <div className="border-t border-hairline pt-3 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      {SUPPORT_MODULES.filter((m) => g.requested_scope.includes(m.id)).map((m) => (
                        <label key={m.id} className="inline-flex items-center gap-1.5 text-xs text-ink">
                          <input
                            type="checkbox"
                            checked={customScope.includes(m.id)}
                            onChange={() =>
                              setCustomScope((prev) =>
                                prev.includes(m.id)
                                  ? prev.filter((x) => x !== m.id)
                                  : [...prev, m.id]
                              )
                            }
                            className="accent-[#C6FF38]"
                          />
                          {m.label}
                        </label>
                      ))}
                    </div>
                    <div className="flex items-center gap-3">
                      <select
                        value={customDuration}
                        onChange={(e) => setCustomDuration(Number(e.target.value))}
                        className="rounded-lg bg-surface border border-hairline px-2.5 py-1.5 text-xs text-ink"
                      >
                        {SUPPORT_DURATIONS.filter(
                          (d) => d.minutes <= g.requested_duration_minutes
                        ).map((d) => (
                          <option key={d.minutes} value={d.minutes}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busyId === g.id || customScope.length === 0}
                        onClick={() => handleApprove(g, true)}
                        className="rounded-lg bg-volt px-3 py-1.5 text-xs font-semibold text-obsidian"
                      >
                        Approve Reduced Access
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="text-xs text-ink-muted hover:text-ink"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {logs.length > 0 && (
        <div className="border-t border-hairline pt-3">
          <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted mb-2">
            <History className="w-3.5 h-3.5" />
            Recent Support Audit History
          </div>
          <div className="space-y-1 max-h-36 overflow-y-auto">
            {logs.slice(0, 8).map((l) => (
              <div key={l.id} className="flex items-center justify-between text-[11px] text-ink-muted">
                <span>
                  <strong className="text-ink uppercase">{l.event_type}</strong> ({l.actor_role})
                </span>
                <span>{new Date(l.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
