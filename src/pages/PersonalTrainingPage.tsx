import { useEffect, useState } from "react";
import {
  CheckCircle2,
  IndianRupee,
  Plus,
  Users,
} from "lucide-react";
import { AssignTrainerDrawer } from "@/features/pt/components/AssignTrainerDrawer";
import { supabase } from "@/lib/supabase";
import { useActiveRole } from "@/app/useActiveRole";
import {
  createPtPackage,
  fetchPtAgreements,
  fetchPtCommissions,
  fetchPtPackages,
  fetchPtSessions,
  fetchTrainerCommissionPayouts,
  fetchTrainerCommissionRates,
  recordCommissionPayout,
  recordPtSession,
  upsertTrainerCommissionRate,
  type PtAgreement,
  type PtCommission,
  type PtPackage,
  type PtSession,
  type TrainerCommissionPayout,
  type TrainerCommissionRate,
} from "@/repositories/ptRepository";

const formatINR = (paise: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);

type PtTab = "overview" | "trainers" | "clients" | "packages" | "subscriptions" | "sessions" | "commissions";

interface TrainerRow {
  id: string;
  display_name: string | null;
  invited_email: string | null;
  is_active: boolean;
}

interface MemberOption {
  id: string;
  full_name: string;
}

export function PersonalTrainingPage() {
  const { isLive, activeGymId, hasPermission } = useActiveRole();
  const isOwner = hasPermission("view_financials");
  const canRecordPayments = hasPermission("record_payments");
  const canManage = hasPermission("manage_memberships");

  const [tab, setTab] = useState<PtTab>("overview");
  const [todayMs] = useState(() => Date.now());
  const [showAssignDrawer, setShowAssignDrawer] = useState(false);
  const [clientFilter, setClientFilter] = useState<"all" | "general" | "paid_pt">("all");
  const [generalAssignments, setGeneralAssignments] = useState<Array<{ id: string; member_id: string; trainer_user_id: string; is_primary: boolean; start_date: string; end_date: string | null; fitness_goal: string | null }>>([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [trainers, setTrainers] = useState<TrainerRow[]>([]);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [packages, setPackages] = useState<PtPackage[]>([]);
  const [agreements, setAgreements] = useState<PtAgreement[]>([]);
  const [sessions, setSessions] = useState<PtSession[]>([]);
  const [rates, setRates] = useState<TrainerCommissionRate[]>([]);
  const [commissions, setCommissions] = useState<PtCommission[]>([]);
  const [payouts, setPayouts] = useState<TrainerCommissionPayout[]>([]);

  // New Package form
  const [pkgName, setPkgName] = useState("");
  const [pkgType, setPkgType] = useState<"session" | "duration">("session");
  const [pkgSessions, setPkgSessions] = useState("12");
  const [pkgDuration, setPkgDuration] = useState("30");
  const [pkgFee, setPkgFee] = useState("6000");

  // New Subscription form
  const [subMemberId, setSubMemberId] = useState("");
  const [subPkgId, setSubPkgId] = useState("");
  const [subTrainerId, setSubTrainerId] = useState("");
  const [subFee, setSubFee] = useState("6000");
  const [subStart, setSubStart] = useState(() => new Date().toISOString().slice(0, 10));

  // Collect PT Payment inline
  const [collectAgId, setCollectAgId] = useState("");
  const [collectAmount, setCollectAmount] = useState("");
  const [collectMethod, setCollectMethod] = useState<"cash" | "upi_direct">("cash");

  // Payout form
  const [payoutTrainerId, setPayoutTrainerId] = useState("");
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutMethod, setPayoutMethod] = useState<"cash" | "direct_upi">("cash");

  const loadAll = async () => {
    if (!isLive || !activeGymId || !supabase) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [
        { data: trnData },
        { data: memData },
        { data: taData },
        pkgs,
        ags,
        sess,
        rts,
        comms,
        pays,
      ] = await Promise.all([
        supabase
          .from("gym_users")
          .select("id, display_name, invited_email, is_active")
          .eq("gym_id", activeGymId)
          .eq("role", "trainer")
          .order("display_name", { ascending: true }),
        supabase
          .from("members")
          .select("id, full_name")
          .eq("gym_id", activeGymId)
          .eq("is_archived", false)
          .order("full_name", { ascending: true })
          .limit(200),
        supabase
          .from("trainer_assignments")
          .select("id, member_id, trainer_user_id, is_primary, start_date, end_date, fitness_goal")
          .eq("gym_id", activeGymId)
          .eq("is_active", true),
        fetchPtPackages(activeGymId),
        fetchPtAgreements(activeGymId),
        fetchPtSessions(activeGymId),
        isOwner ? fetchTrainerCommissionRates(activeGymId) : Promise.resolve([]),
        isOwner ? fetchPtCommissions(activeGymId) : Promise.resolve([]),
        isOwner ? fetchTrainerCommissionPayouts(activeGymId) : Promise.resolve([]),
      ]);
      setTrainers((trnData ?? []) as TrainerRow[]);
      setMembers((memData ?? []) as MemberOption[]);
      setGeneralAssignments((taData ?? []) as typeof generalAssignments);
      setPackages(pkgs);
      setAgreements(ags);
      setSessions(sess);
      setRates(rts);
      setCommissions(comms);
      setPayouts(pays);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load PT data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAll();
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGymId, isLive, isOwner]);

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGymId || !pkgName.trim()) return;
    setFeedback(null);
    setErrorMsg(null);
    try {
      await createPtPackage(activeGymId, {
        name: pkgName.trim(),
        package_type: pkgType,
        duration_days: pkgType === "duration" ? Number(pkgDuration || 30) : null,
        session_count: pkgType === "session" ? Number(pkgSessions || 12) : null,
        validity_days: pkgType === "session" ? Number(pkgDuration || 60) : null,
        fee_paise: Math.round(Number(pkgFee || 0) * 100),
        description: null,
      });
      setPkgName("");
      setFeedback("PT package created.");
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create package");
    }
  };

  const handleCreateSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGymId || !supabase || !subMemberId || !subTrainerId) return;
    setFeedback(null);
    setErrorMsg(null);
    try {
      const pkg = packages.find((p) => p.id === subPkgId) ?? null;
      const { error } = await supabase.rpc("create_pt_agreement_with_obligation", {
        p_gym_id: activeGymId,
        p_member_id: subMemberId,
        p_pt_package_id: pkg?.id ?? null,
        p_package_name_snapshot: pkg?.name ?? "Custom PT",
        p_package_type: pkg?.package_type ?? "duration",
        p_primary_trainer_user_id: subTrainerId,
        p_secondary_trainer_user_ids: [],
        p_agreed_fee_paise: Math.round(Number(subFee || 0) * 100),
        p_start_date: subStart,
        p_end_date: null,
        p_purchased_sessions: pkg?.package_type === "session" ? pkg.session_count : null,
        p_commission_rate_override: null,
        p_notes: null,
        p_due_date: subStart,
      });
      if (error) throw error;
      setFeedback("PT subscription created.");
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create PT subscription");
    }
  };

  const handleCollectPtPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGymId || !supabase || !collectAgId || !collectAmount) return;
    setFeedback(null);
    setErrorMsg(null);
    try {
      const { data: ob } = await supabase
        .from("payment_obligations")
        .select("id")
        .eq("gym_id", activeGymId)
        .eq("pt_agreement_id", collectAgId)
        .single();
      if (!ob) throw new Error("PT payment obligation not found");

      const { error } = await supabase.rpc("record_pt_payment", {
        p_gym_id: activeGymId,
        p_obligation_id: ob.id,
        p_amount_paise: Math.round(Number(collectAmount) * 100),
        p_method: collectMethod,
        p_payment_date: new Date().toISOString().slice(0, 10),
        p_external_reference: null,
        p_notes: "PT collection",
        p_idempotency_key: `pt-pay-${collectAgId}-${crypto.randomUUID()}`,
        p_upi_confirmed: true,
      });
      if (error) throw error;
      setCollectAmount("");
      setCollectAgId("");
      setFeedback("PT payment recorded.");
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to record PT payment");
    }
  };

  const handleLogSession = async (ag: PtAgreement) => {
    if (!activeGymId) return;
    setFeedback(null);
    setErrorMsg(null);
    try {
      await recordPtSession({
        gymId: activeGymId,
        ptAgreementId: ag.id,
        memberId: ag.member_id,
        trainerUserId: ag.primary_trainer_user_id,
        sessionDate: new Date().toISOString().slice(0, 10),
        idempotencyKey: `sess-${ag.id}-${crypto.randomUUID()}`,
      });
      setFeedback("PT session logged.");
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to log session");
    }
  };

  const handleRecordPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGymId || !payoutTrainerId || !payoutAmount) return;
    setFeedback(null);
    setErrorMsg(null);
    try {
      await recordCommissionPayout({
        gymId: activeGymId,
        trainerUserId: payoutTrainerId,
        amountPaise: Math.round(Number(payoutAmount) * 100),
        paymentMethod: payoutMethod,
        payoutDate: new Date().toISOString().slice(0, 10),
        idempotencyKey: `payout-${payoutTrainerId}-${crypto.randomUUID()}`,
      });
      setPayoutAmount("");
      setFeedback("Commission payout recorded.");
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to record payout");
    }
  };

  const activeAgreements = agreements.filter((a) => a.status === "active");
  const totalEarnedPaise = commissions.reduce((s, c) => s + c.commission_amount_paise, 0);
  const totalPaidPaise = payouts
    .filter((p) => p.status === "paid")
    .reduce((s, p) => s + p.amount_paise, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent-text">
            Training Workspace
          </p>
          <h1 className="font-display text-2xl font-bold text-ink">
            Personal Training
          </h1>
          <p className="text-xs text-ink-muted">
            Manage trainers, PT packages, subscriptions, sessions, and commissions independently of gym memberships.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowAssignDrawer(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-accent-ink"
          >
            <Plus className="h-4 w-4" />
            Assign Trainer
          </button>
        )}
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-hairline pb-3">
        {(
          [
            ["overview", "Overview"],
            ["trainers", "Trainers"],
            ["clients", "Clients & Assignments"],
            ["packages", "PT Packages"],
            ["subscriptions", "PT Subscriptions"],
            ["sessions", "Sessions"],
            ...(isOwner ? ([["commissions", "Commissions"]] as const) : []),
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === key
                ? "bg-accent text-accent-ink"
                : "bg-surface text-ink-muted hover:text-ink border border-hairline"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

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
      {loading && <p className="text-xs text-ink-muted">Loading personal training data...</p>}

      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <button
              type="button"
              onClick={() => setTab("trainers")}
              className="rounded-xl border border-hairline bg-surface p-4 text-left hover:border-accent transition-colors"
            >
              <p className="text-xs text-ink-muted">Active Trainers</p>
              <p className="mt-1 text-2xl font-bold text-ink">
                {trainers.filter((t) => t.is_active).length}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setTab("clients")}
              className="rounded-xl border border-hairline bg-surface p-4 text-left hover:border-accent transition-colors"
            >
              <p className="text-xs text-ink-muted">General Clients</p>
              <p className="mt-1 text-2xl font-bold text-ink">
                {generalAssignments.length}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setTab("subscriptions")}
              className="rounded-xl border border-hairline bg-surface p-4 text-left hover:border-accent transition-colors"
            >
              <p className="text-xs text-ink-muted">Active PT</p>
              <p className="mt-1 text-2xl font-bold text-accent-text">
                {activeAgreements.length}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setTab("sessions")}
              className="rounded-xl border border-hairline bg-surface p-4 text-left hover:border-accent transition-colors"
            >
              <p className="text-xs text-ink-muted">Sessions Logged</p>
              <p className="mt-1 text-2xl font-bold text-ink">{sessions.length}</p>
            </button>
            <button
              type="button"
              onClick={() => setTab("subscriptions")}
              className="rounded-xl border border-hairline bg-surface p-4 text-left hover:border-accent transition-colors"
            >
              <p className="text-xs text-ink-muted">Expiring (7d)</p>
              <p className="mt-1 text-2xl font-bold text-amber-400">
                {
                  activeAgreements.filter((a) => {
                    if (!a.end_date) return false;
                    const diff = (new Date(a.end_date).getTime() - todayMs) / 86400000;
                    return diff >= 0 && diff <= 7;
                  }).length
                }
              </p>
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={() => setTab("commissions")}
                className="rounded-xl border border-hairline bg-surface p-4 text-left hover:border-accent transition-colors"
              >
                <p className="text-xs text-ink-muted">Commission Payable</p>
                <p className="mt-1 text-xl font-bold text-amber-400">
                  {formatINR(totalEarnedPaise - totalPaidPaise)}
                </p>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-hairline bg-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">Trainer Summary</h2>
                <button
                  type="button"
                  onClick={() => setTab("trainers")}
                  className="text-xs text-accent-text hover:underline"
                >
                  View all
                </button>
              </div>
              <div className="space-y-2">
                {trainers.map((t) => {
                  const ptCount = activeAgreements.filter(
                    (a) => a.primary_trainer_user_id === t.id,
                  ).length;
                  const genCount = generalAssignments.filter(
                    (g) => g.trainer_user_id === t.id,
                  ).length;
                  return (
                    <div
                      key={t.id}
                      className="flex items-center justify-between rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-ink">
                        {t.display_name || t.invited_email || "Trainer"}
                      </span>
                      <span className="text-ink-muted">
                        {ptCount} Paid PT · {genCount} General
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-hairline bg-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">Needs Attention</h2>
                <button
                  type="button"
                  onClick={() => setTab("subscriptions")}
                  className="text-xs text-accent-text hover:underline"
                >
                  Manage PT
                </button>
              </div>
              {activeAgreements.length === 0 ? (
                <p className="text-xs text-ink-muted">No active PT subscriptions yet.</p>
              ) : (
                <div className="space-y-2">
                  {activeAgreements.slice(0, 4).map((ag) => {
                    const mName =
                      members.find((m) => m.id === ag.member_id)?.full_name ?? "Member";
                    return (
                      <div
                        key={ag.id}
                        className="flex items-center justify-between rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs"
                      >
                        <span className="text-ink">
                          {mName} — {ag.package_name_snapshot}
                        </span>
                        <span className="text-ink-muted">
                          {ag.completed_sessions}
                          {ag.purchased_sessions ? ` / ${ag.purchased_sessions} sess` : " sess"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === "trainers" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {trainers.map((t) => {
            const clientCount = activeAgreements.filter(
              (a) => a.primary_trainer_user_id === t.id,
            ).length;
            return (
              <div key={t.id} className="rounded-xl border border-hairline bg-surface p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-ink">
                    {t.display_name || t.invited_email || "Trainer"}
                  </p>
                  <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-semibold text-accent-text">
                    {t.is_active ? "Active" : "Suspended"}
                  </span>
                </div>
                <p className="text-xs text-ink-muted">{t.invited_email}</p>
                <p className="text-xs text-ink">
                  <Users className="inline h-3.5 w-3.5 mr-1 text-accent-text" />
                  {clientCount} active PT clients
                </p>
              </div>
            );
          })}
        </div>
      )}

      {tab === "clients" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["all", "All"],
                ["general", "General Training"],
                ["paid_pt", "Paid PT"],
              ] as const
            ).map(([fKey, fLabel]) => (
              <button
                key={fKey}
                type="button"
                onClick={() => setClientFilter(fKey)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  clientFilter === fKey
                    ? "bg-accent text-accent-ink"
                    : "border border-hairline bg-surface text-ink-muted"
                }`}
              >
                {fLabel}
              </button>
            ))}
          </div>
          <div className="space-y-2">
            {clientFilter !== "paid_pt" &&
              generalAssignments.map((ga) => {
                const mName = members.find((m) => m.id === ga.member_id)?.full_name ?? "Member";
                const tName =
                  trainers.find((t) => t.id === ga.trainer_user_id)?.display_name ?? "Trainer";
                return (
                  <div
                    key={`ga-${ga.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-surface p-3.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-ink">{mName}</p>
                      <p className="text-ink-muted">
                        General Training · Trainer: {tName} ({ga.is_primary ? "Primary" : "Secondary"}) · Start {ga.start_date}
                      </p>
                    </div>
                    <span className="rounded-full border border-hairline bg-canvas px-2.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                      General
                    </span>
                  </div>
                );
              })}
            {clientFilter !== "general" &&
              activeAgreements.map((ag) => {
                const mName = members.find((m) => m.id === ag.member_id)?.full_name ?? "Member";
                const tName =
                  trainers.find((t) => t.id === ag.primary_trainer_user_id)?.display_name ??
                  "Trainer";
                return (
                  <div
                    key={`pt-${ag.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-surface p-3.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-ink">
                        {mName} — {ag.package_name_snapshot}
                      </p>
                      <p className="text-ink-muted">
                        Paid PT · Trainer: {tName} · Sessions: {ag.completed_sessions}
                        {ag.purchased_sessions ? ` / ${ag.purchased_sessions}` : ""}
                      </p>
                    </div>
                    <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-[10px] font-semibold text-accent-text">
                      Paid PT
                    </span>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {tab === "packages" && (
        <div className="space-y-4">
          {canManage && (
            <form
              onSubmit={handleCreatePackage}
              className="grid grid-cols-1 gap-2 rounded-xl border border-hairline bg-surface p-4 sm:grid-cols-5"
            >
              <input
                type="text"
                required
                placeholder="Package name"
                value={pkgName}
                onChange={(e) => setPkgName(e.target.value)}
                className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink sm:col-span-2"
              />
              <select
                value={pkgType}
                onChange={(e) => setPkgType(e.target.value as "session" | "duration")}
                className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
              >
                <option value="session">Session-based</option>
                <option value="duration">Duration-based</option>
              </select>
              <input
                type="number"
                min={1}
                placeholder={pkgType === "session" ? "Sessions" : "Days"}
                value={pkgType === "session" ? pkgSessions : pkgDuration}
                onChange={(e) =>
                  pkgType === "session"
                    ? setPkgSessions(e.target.value)
                    : setPkgDuration(e.target.value)
                }
                className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  placeholder="Fee (INR)"
                  value={pkgFee}
                  onChange={(e) => setPkgFee(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-ink"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            </form>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {packages.map((p) => (
              <div key={p.id} className="rounded-xl border border-hairline bg-surface p-4 flex justify-between">
                <div>
                  <p className="text-sm font-semibold text-ink">{p.name}</p>
                  <p className="text-xs text-ink-muted">
                    {p.package_type === "session"
                      ? `${p.session_count ?? 0} sessions`
                      : `${p.duration_days ?? 30} days`}
                  </p>
                </div>
                <span className="text-sm font-bold text-accent-text">{formatINR(p.fee_paise)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "subscriptions" && (
        <div className="space-y-4">
          {canManage && (
            <form
              onSubmit={handleCreateSubscription}
              className="grid grid-cols-1 gap-2 rounded-xl border border-hairline bg-surface p-4 sm:grid-cols-6"
            >
              <select
                required
                value={subMemberId}
                onChange={(e) => setSubMemberId(e.target.value)}
                className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
              >
                <option value="">Select member...</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </select>
              <select
                value={subPkgId}
                onChange={(e) => {
                  setSubPkgId(e.target.value);
                  const found = packages.find((p) => p.id === e.target.value);
                  if (found) setSubFee(String(found.fee_paise / 100));
                }}
                className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
              >
                <option value="">Custom PT</option>
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                required
                value={subTrainerId}
                onChange={(e) => setSubTrainerId(e.target.value)}
                className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
              >
                <option value="">Select trainer...</option>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.display_name || t.invited_email}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                value={subFee}
                onChange={(e) => setSubFee(e.target.value)}
                placeholder="Fee (INR)"
                className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
              />
              <input
                type="date"
                value={subStart}
                onChange={(e) => setSubStart(e.target.value)}
                className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
              />
              <button
                type="submit"
                className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-ink"
              >
                Assign PT
              </button>
            </form>
          )}

          {canRecordPayments && collectAgId && (
            <form
              onSubmit={handleCollectPtPayment}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-accent/40 bg-surface p-3"
            >
              <span className="text-xs font-semibold text-ink">Collect PT Payment:</span>
              <input
                type="number"
                required
                min={1}
                placeholder="Amount (INR)"
                value={collectAmount}
                onChange={(e) => setCollectAmount(e.target.value)}
                className="rounded-lg border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink"
              />
              <select
                value={collectMethod}
                onChange={(e) => setCollectMethod(e.target.value as "cash" | "upi_direct")}
                className="rounded-lg border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink"
              >
                <option value="cash">Cash</option>
                <option value="upi_direct">Direct UPI</option>
              </select>
              <button
                type="submit"
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink"
              >
                Confirm Payment
              </button>
              <button
                type="button"
                onClick={() => setCollectAgId("")}
                className="text-xs text-ink-muted"
              >
                Cancel
              </button>
            </form>
          )}

          <div className="space-y-2">
            {agreements.map((ag) => {
              const memberName =
                members.find((m) => m.id === ag.member_id)?.full_name ?? "Member";
              return (
                <div
                  key={ag.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-surface p-3.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink">
                      {memberName} — {ag.package_name_snapshot}
                    </p>
                    <p className="text-ink-muted">
                      Status: {ag.status} · Fee: {formatINR(ag.agreed_fee_paise)} · Sessions:{" "}
                      {ag.completed_sessions}
                      {ag.purchased_sessions ? ` / ${ag.purchased_sessions}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {canRecordPayments && (
                      <button
                        type="button"
                        onClick={() => setCollectAgId(ag.id)}
                        className="rounded-lg border border-hairline bg-canvas px-2.5 py-1 text-xs text-ink hover:border-accent"
                      >
                        Collect PT ₹
                      </button>
                    )}
                    {ag.status === "active" && (
                      <button
                        type="button"
                        onClick={() => handleLogSession(ag)}
                        className="rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-accent-ink"
                      >
                        Log Session
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "sessions" && (
        <div className="space-y-2">
          {sessions.length === 0 ? (
            <p className="text-xs text-ink-muted">No PT sessions logged yet.</p>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-xl border border-hairline bg-surface p-3 text-xs"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-accent-text" />
                  <span className="text-ink">{s.session_date}</span>
                  <span className="text-ink-muted">{s.notes || "Completed session"}</span>
                </div>
                <span className="capitalize text-ink-muted">{s.status}</span>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "commissions" && isOwner && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-xl border border-hairline bg-surface p-4">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline text-ink-muted">
                <tr>
                  <th className="py-2 pr-4">Trainer</th>
                  <th className="py-2 pr-4">Default Rate (%)</th>
                  <th className="py-2 pr-4">Earned</th>
                  <th className="py-2 pr-4">Paid</th>
                  <th className="py-2">Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {trainers.map((t) => {
                  const rate =
                    rates.find((r) => r.trainer_user_id === t.id)?.default_rate_pct ?? 0;
                  const earned = commissions
                    .filter((c) => c.trainer_user_id === t.id)
                    .reduce((acc, c) => acc + c.commission_amount_paise, 0);
                  const paid = payouts
                    .filter((p) => p.trainer_user_id === t.id && p.status === "paid")
                    .reduce((acc, p) => acc + p.amount_paise, 0);
                  return (
                    <tr key={t.id} className="text-ink">
                      <td className="py-2 pr-4 font-medium">
                        {t.display_name || t.invited_email}
                      </td>
                      <td className="py-2 pr-4">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          defaultValue={rate}
                          onBlur={(e) => {
                            if (activeGymId) {
                              void upsertTrainerCommissionRate(
                                activeGymId,
                                t.id,
                                Number(e.target.value),
                              );
                            }
                          }}
                          className="w-20 rounded border border-hairline bg-canvas px-2 py-1 text-xs text-ink"
                        />
                      </td>
                      <td className="py-2 pr-4">{formatINR(earned)}</td>
                      <td className="py-2 pr-4">{formatINR(paid)}</td>
                      <td className="py-2 font-semibold text-accent-text">
                        {formatINR(earned - paid)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={handleRecordPayout}
            className="grid grid-cols-1 gap-2 rounded-xl border border-hairline bg-surface p-4 sm:grid-cols-4"
          >
            <select
              required
              value={payoutTrainerId}
              onChange={(e) => setPayoutTrainerId(e.target.value)}
              className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
            >
              <option value="">Select trainer...</option>
              {trainers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.display_name || t.invited_email}
                </option>
              ))}
            </select>
            <input
              type="number"
              required
              min={1}
              placeholder="Amount (INR)"
              value={payoutAmount}
              onChange={(e) => setPayoutAmount(e.target.value)}
              className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
            />
            <select
              value={payoutMethod}
              onChange={(e) => setPayoutMethod(e.target.value as "cash" | "direct_upi")}
              className="rounded-lg border border-hairline bg-canvas px-3 py-2 text-xs text-ink"
            >
              <option value="cash">Cash</option>
              <option value="direct_upi">Direct UPI</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-ink"
            >
              <IndianRupee className="h-3.5 w-3.5" />
              Settle Commission
            </button>
          </form>
        </div>
      )}
      {showAssignDrawer && activeGymId && (
        <AssignTrainerDrawer
          gymId={activeGymId}
          members={members}
          trainers={trainers}
          packages={packages}
          onClose={() => setShowAssignDrawer(false)}
          onSuccess={() => void loadAll()}
        />
      )}
    </div>
  );
}
