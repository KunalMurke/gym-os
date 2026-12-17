import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ShieldCheck,
  Search,
  Plus,
  ExternalLink,
  XCircle,
  RotateCcw,
  History,
  Ban,
} from "lucide-react";
import {
  requireSupabase,
  cancelSupportRequest,
  closeSupportAccess,
  isGrantCurrentlyActive,
  type SupportAccessGrant,
  type SupportAuditLog,
} from "../../lib/supportAccess";
import { RequestSupportDrawer } from "./RequestSupportDrawer";

interface GymOption {
  id: string;
  name: string;
  slug: string;
}

interface SupportCentrePanelProps {
  gyms: GymOption[];
  onEnterSupportMode: (grant: SupportAccessGrant) => void;
}

const STATUS_TABS = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "active", label: "Active" },
  { id: "rejected", label: "Rejected" },
  { id: "cancelled", label: "Cancelled" },
  { id: "expired", label: "Expired" },
  { id: "revoked", label: "Revoked" },
  { id: "closed", label: "Closed" },
] as const;

export function SupportCentrePanel({ gyms, onEnterSupportMode }: SupportCentrePanelProps) {
  const [grants, setGrants] = useState<SupportAccessGrant[]>([]);
  const [auditLogs, setAuditLogs] = useState<SupportAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerGymId, setDrawerGymId] = useState<string | undefined>(undefined);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const client = requireSupabase();
      const [{ data: grantRows, error: grantErr }, { data: logRows, error: logErr }] =
        await Promise.all([
          client
            .from("support_access_grants")
            .select("*, gyms(name, slug)")
            .order("created_at", { ascending: false }),
          client
            .from("support_audit_logs")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(50),
        ]);
      if (grantErr) throw grantErr;
      if (logErr) throw logErr;
      setGrants((grantRows ?? []) as SupportAccessGrant[]);
      setAuditLogs((logRows ?? []) as SupportAuditLog[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load support requests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const client = requireSupabase();
        const [{ data: grantRows, error: grantErr }, { data: logRows, error: logErr }] =
          await Promise.all([
            client
              .from("support_access_grants")
              .select("*, gyms(name, slug)")
              .order("created_at", { ascending: false }),
            client
              .from("support_audit_logs")
              .select("*")
              .order("created_at", { ascending: false })
              .limit(50),
          ]);
        if (grantErr) throw grantErr;
        if (logErr) throw logErr;
        if (!cancelled) {
          setGrants((grantRows ?? []) as SupportAccessGrant[]);
          setAuditLogs((logRows ?? []) as SupportAuditLog[]);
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
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return grants.filter((g) => {
      const effectiveStatus =
        g.status === "active" && !isGrantCurrentlyActive(g) ? "expired" : g.status;
      if (statusFilter !== "all" && effectiveStatus !== statusFilter) return false;
      if (q) {
        const gymName = g.gyms?.name?.toLowerCase() ?? "";
        const reason = g.reason.toLowerCase();
        return gymName.includes(q) || reason.includes(q);
      }
      return true;
    });
  }, [grants, search, statusFilter]);

  const handleCancel = async (id: string) => {
    setBusyId(id);
    try {
      await cancelSupportRequest(id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel request.");
    } finally {
      setBusyId(null);
    }
  };

  const handleClose = async (id: string) => {
    setBusyId(id);
    try {
      await closeSupportAccess(id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to close grant.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-semibold text-ink flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-volt" />
            Support Centre
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Request Owner-approved, time-limited, read-only access to investigate gym issues.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-2 text-xs font-medium text-ink hover:bg-white/5"
          >
            <History className="w-4 h-4 text-ink-muted" />
            {showHistory ? "View Requests" : "Audit History"}
          </button>
          <button
            type="button"
            onClick={() => {
              setDrawerGymId(undefined);
              setDrawerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-volt px-3.5 py-2 text-xs font-semibold text-obsidian hover:brightness-105"
          >
            <Plus className="w-4 h-4" />
            Request Access
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {!showHistory ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    statusFilter === tab.id
                      ? "bg-volt text-obsidian font-semibold"
                      : "bg-surface text-ink-muted border border-hairline hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by gym or reason..."
                className="w-full rounded-lg bg-surface border border-hairline pl-9 pr-3 py-1.5 text-xs text-ink focus:border-volt focus:outline-none"
              />
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-24 rounded-xl bg-surface/60 animate-pulse border border-hairline" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-xl border border-hairline bg-surface/60 p-8 text-center text-sm text-ink-muted">
              No support requests match the current filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((g) => {
                const active = isGrantCurrentlyActive(g);
                const effectiveStatus = g.status === "active" && !active ? "expired" : g.status;
                const scope = g.approved_scope ?? g.requested_scope ?? [];
                const duration = g.approved_duration_minutes ?? g.requested_duration_minutes;

                return (
                  <div
                    key={g.id}
                    className="rounded-xl border border-hairline bg-surface p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink text-sm">
                          {g.gyms?.name ?? "Unknown Gym"}
                        </span>
                        <span className="text-[11px] uppercase tracking-wider px-2 py-0.5 rounded-full border border-hairline bg-canvas text-ink-muted">
                          {effectiveStatus}
                        </span>
                        <span className="text-xs text-ink-muted">
                          {duration} min
                        </span>
                      </div>
                      <p className="text-xs text-ink/90">{g.reason}</p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-muted">
                        <span>Scope: {scope.join(", ")}</span>
                        <span>Requested: {new Date(g.created_at).toLocaleString()}</span>
                        {g.approved_at && <span>Approved: {new Date(g.approved_at).toLocaleString()}</span>}
                        {g.expires_at && <span>Expires: {new Date(g.expires_at).toLocaleString()}</span>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {effectiveStatus === "pending" && (
                        <button
                          type="button"
                          disabled={busyId === g.id}
                          onClick={() => handleCancel(g.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-hairline px-3 py-1.5 text-xs text-ink-muted hover:text-ink hover:bg-white/5"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Cancel Request
                        </button>
                      )}
                      {active && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEnterSupportMode(g)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-volt px-3.5 py-1.5 text-xs font-semibold text-obsidian hover:brightness-105"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Enter Support Mode
                          </button>
                          <button
                            type="button"
                            disabled={busyId === g.id}
                            onClick={() => handleClose(g.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Close Access
                          </button>
                        </>
                      )}
                      {["rejected", "cancelled", "expired", "revoked", "closed", "denied"].includes(
                        effectiveStatus
                      ) && (
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerGymId(g.gym_id);
                            setDrawerOpen(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-hairline px-3 py-1.5 text-xs text-ink hover:bg-white/5"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Request Again
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="rounded-xl border border-hairline bg-surface overflow-hidden">
          {auditLogs.length === 0 ? (
            <div className="p-6 text-center text-sm text-ink-muted">No audit events recorded yet.</div>
          ) : (
            <div className="divide-y divide-hairline">
              {auditLogs.map((log) => (
                <div key={log.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-semibold text-ink uppercase">{log.event_type}</span>
                    {log.module_scope && (
                      <span className="ml-2 text-volt">({log.module_scope})</span>
                    )}
                    <span className="ml-2 text-ink-muted">by {log.actor_role}</span>
                  </div>
                  <span className="text-ink-muted">{new Date(log.created_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <RequestSupportDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        gyms={gyms}
        defaultGymId={drawerGymId}
        onSuccess={() => void loadData()}
      />
    </div>
  );
}
