import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ShieldAlert, ArrowLeft, Lock } from "lucide-react";
import { useSupportMode } from "../app/SupportModeContext";
import { SupportModeBanner } from "../components/support/SupportModeBanner";
import { SUPPORT_MODULES, logSupportSessionEvent, requireSupabase } from "../lib/supportAccess";

function formatInr(paise: unknown): string {
  const num = Number(paise ?? 0);
  if (Number.isNaN(num)) return "₹0";
  return `₹${(num / 100).toLocaleString("en-IN")}`;
}

function formatCell(col: string, val: unknown): string {
  if (val === null || val === undefined) return "—";
  if (col.endsWith("_paise")) return formatInr(val);
  if (col.endsWith("_at") || col.endsWith("_date")) {
    const d = new Date(String(val));
    if (!Number.isNaN(d.getTime())) return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  }
  return String(val);
}

export function SupportWorkspace() {
  const navigate = useNavigate();
  const {
    activeGrant,
    isSupportMode,
    supportTerminationReason,
    clearTerminationReason,
    hasModuleAccess,
  } = useSupportMode();

  const allowedModules = SUPPORT_MODULES.filter((m) => hasModuleAccess(m.id));
  const [selectedModule, setSelectedModule] = useState<string>(allowedModules[0]?.id ?? "dashboard");
  const activeModule = allowedModules.some((m) => m.id === selectedModule)
    ? selectedModule
    : (allowedModules[0]?.id ?? "dashboard");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [kpis, setKpis] = useState<{
    totalMembers: number;
    activeMemberships: number;
    netCollectionsPaise: number;
    confirmedExpensesPaise: number;
    pendingDuesPaise: number;
    activePtAgreements: number;
  } | null>(null);

  useEffect(() => {
    if (!isSupportMode || !activeGrant || !hasModuleAccess(activeModule)) return;
    let cancelled = false;

    const loadModuleData = async () => {
      setLoading(true);
      setError(null);
      try {
        const client = requireSupabase();
        void logSupportSessionEvent(activeGrant.id, "module_accessed", activeModule).catch(() => {});
        const gymId = activeGrant.gym_id;
        let query;
        switch (activeModule) {
          case "members":
            query = client
              .from("members")
              .select("id, full_name, joining_date, record_verification_status, is_archived, created_at")
              .eq("gym_id", gymId)
              .order("created_at", { ascending: false })
              .limit(50);
            break;
          case "plans":
            query = client
              .from("membership_plans")
              .select("id, name, duration_value, duration_unit, default_price_paise, is_archived")
              .eq("gym_id", gymId)
              .order("default_price_paise", { ascending: true });
            break;
          case "payments":
            query = client
              .from("payments")
              .select("id, receipt_number, entry_type, amount_paise, method, payment_date, created_at")
              .eq("gym_id", gymId)
              .order("created_at", { ascending: false })
              .limit(50);
            break;
          case "renewals":
            query = client
              .from("memberships")
              .select("id, member_id, plan_name_snapshot, status, start_date, end_date")
              .eq("gym_id", gymId)
              .order("end_date", { ascending: true })
              .limit(50);
            break;
          case "staff":
            query = client
              .from("gym_users")
              .select("id, display_name, role, is_active, invitation_status, created_at")
              .eq("gym_id", gymId);
            break;
          case "pt":
            query = client
              .from("pt_agreements")
              .select("id, package_name_snapshot, package_type, status, agreed_fee_paise, purchased_sessions, completed_sessions, start_date, end_date")
              .eq("gym_id", gymId)
              .order("created_at", { ascending: false })
              .limit(50);
            break;
          case "reports":
            query = client
              .from("gym_expenses")
              .select("id, expense_name, category, classification, amount_paise, payment_date, status")
              .eq("gym_id", gymId)
              .order("payment_date", { ascending: false })
              .limit(50);
            break;
          case "settings":
            query = client
              .from("gym_settings")
              .select("gym_id, activate_on_partial_payment, automation_enabled, default_template_language, default_due_days_from_start")
              .eq("gym_id", gymId);
            break;
          default: {
            const [mRes, msRes, pRes, eRes, oRes, ptRes, gRes] = await Promise.all([
              client.from("members").select("id", { count: "exact", head: true }).eq("gym_id", gymId),
              client.from("memberships").select("id", { count: "exact", head: true }).eq("gym_id", gymId).eq("status", "active"),
              client.from("payments").select("amount_paise, entry_type").eq("gym_id", gymId),
              client.from("gym_expenses").select("amount_paise, status").eq("gym_id", gymId).eq("status", "confirmed"),
              client.from("payment_obligations").select("balance_paise").eq("gym_id", gymId).gt("balance_paise", 0),
              client.from("pt_agreements").select("id", { count: "exact", head: true }).eq("gym_id", gymId).eq("status", "active"),
              client.from("gyms").select("id, name, slug, status, created_at").eq("id", gymId),
            ]);
            const netCollectionsPaise = (pRes.data ?? []).reduce((sum, p) => {
              const amt = Number(p.amount_paise ?? 0);
              return p.entry_type === "reversal" || p.entry_type === "refund" ? sum - Math.abs(amt) : sum + amt;
            }, 0);
            const confirmedExpensesPaise = (eRes.data ?? []).reduce((sum, e) => sum + Number(e.amount_paise ?? 0), 0);
            const pendingDuesPaise = (oRes.data ?? []).reduce((sum, o) => sum + Number(o.balance_paise ?? 0), 0);
            if (!cancelled) {
              setKpis({
                totalMembers: mRes.count ?? 0,
                activeMemberships: msRes.count ?? 0,
                netCollectionsPaise,
                confirmedExpensesPaise,
                pendingDuesPaise,
                activePtAgreements: ptRes.count ?? 0,
              });
              setRows((gRes.data ?? []) as Record<string, unknown>[]);
            }
            setLoading(false);
            return;
          }
        }
        const { data, error: qErr } = await query;
        if (qErr) throw qErr;
        if (!cancelled) {
          setRows((data ?? []) as Record<string, unknown>[]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load module data.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadModuleData();
    return () => {
      cancelled = true;
    };
  }, [activeGrant, activeModule, hasModuleAccess, isSupportMode]);

  if (!isSupportMode || !activeGrant) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl border border-hairline bg-surface p-6 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-amber-400 mx-auto" />
          <h2 className="text-lg font-display font-semibold text-ink">
            Support Session Ended
          </h2>
          <p className="text-sm text-ink-muted">
            {supportTerminationReason ?? "No active support grant is selected."}
          </p>
          <button
            type="button"
            onClick={() => {
              clearTerminationReason();
              navigate("/super-admin", { replace: true });
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-volt px-4 py-2 text-sm font-semibold text-obsidian"
          >
            <ArrowLeft className="w-4 h-4" />
            Return to Super Admin
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink flex flex-col">
      <SupportModeBanner onExit={() => navigate("/super-admin", { replace: true })} />

      <div className="max-w-7xl w-full mx-auto p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center gap-2 border-b border-hairline pb-3">
          {allowedModules.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => setSelectedModule(mod.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                activeModule === mod.id
                  ? "bg-volt text-obsidian font-semibold"
                  : "bg-surface text-ink-muted border border-hairline hover:text-ink"
              }`}
            >
              {mod.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between text-xs text-ink-muted">
          <span>
            Viewing <strong className="text-ink">{activeModule.toUpperCase()}</strong> for{" "}
            <strong className="text-ink">{activeGrant.gyms?.name ?? activeGrant.gym_id}</strong>
          </span>
          <span className="inline-flex items-center gap-1 text-amber-300">
            <Lock className="w-3.5 h-3.5" />
            Read-only investigation view (mutations & exports disabled)
          </span>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {activeModule === "dashboard" && kpis && !loading && (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <div className="rounded-xl border border-hairline bg-surface p-4">
              <div className="text-[11px] text-ink-muted uppercase">Total Members</div>
              <div className="text-xl font-display font-bold text-ink mt-1">{kpis.totalMembers}</div>
            </div>
            <div className="rounded-xl border border-hairline bg-surface p-4">
              <div className="text-[11px] text-ink-muted uppercase">Active Memberships</div>
              <div className="text-xl font-display font-bold text-volt mt-1">{kpis.activeMemberships}</div>
            </div>
            <div className="rounded-xl border border-hairline bg-surface p-4">
              <div className="text-[11px] text-ink-muted uppercase">Net Collections</div>
              <div className="text-xl font-display font-bold text-ink mt-1">{formatInr(kpis.netCollectionsPaise)}</div>
            </div>
            <div className="rounded-xl border border-hairline bg-surface p-4">
              <div className="text-[11px] text-ink-muted uppercase">Confirmed Expenses</div>
              <div className="text-xl font-display font-bold text-ink mt-1">{formatInr(kpis.confirmedExpensesPaise)}</div>
            </div>
            <div className="rounded-xl border border-hairline bg-surface p-4">
              <div className="text-[11px] text-ink-muted uppercase">Operating Surplus</div>
              <div className="text-xl font-display font-bold text-volt mt-1">
                {formatInr(kpis.netCollectionsPaise - kpis.confirmedExpensesPaise)}
              </div>
            </div>
            <div className="rounded-xl border border-hairline bg-surface p-4">
              <div className="text-[11px] text-ink-muted uppercase">Pending Dues</div>
              <div className="text-xl font-display font-bold text-amber-300 mt-1">{formatInr(kpis.pendingDuesPaise)}</div>
            </div>
          </div>
        )}

        {loading ? (
          <div className="h-40 rounded-xl bg-surface/60 animate-pulse border border-hairline" />
        ) : rows.length === 0 ? (
          <div className="rounded-xl border border-hairline bg-surface p-8 text-center text-sm text-ink-muted">
            No records found in this module.
          </div>
        ) : (
          <div className="rounded-xl border border-hairline bg-surface overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline text-ink-muted uppercase">
                <tr>
                  {Object.keys(rows[0] ?? {})
                    .filter((col) => col !== "id" && col !== "gym_id" && col !== "member_id")
                    .map((col) => (
                    <th key={col} className="px-4 py-3 font-medium">
                      {col.replace(/_paise$/, " (₹)").replace(/_/g, " ")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-white/5">
                    {Object.entries(row)
                      .filter(([col]) => col !== "id" && col !== "gym_id" && col !== "member_id")
                      .map(([col, val], cIdx) => (
                      <td key={cIdx} className="px-4 py-2.5 text-ink/90 whitespace-nowrap">
                        {formatCell(col, val)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
