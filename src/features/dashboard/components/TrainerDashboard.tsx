import { useEffect, useState } from "react";
import {
  Activity,
  Award,
  CheckCircle2,
  ClipboardList,
  Dumbbell,
  MessageSquare,
  Utensils,
  Users,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useActiveRole } from "@/app/useActiveRole";
import { WhatsAppTemplateModal } from "@/components/whatsapp/WhatsAppTemplateModal";
import {
  addMemberProgress,
  fetchDietPlans,
  fetchMemberProgress,
  fetchPtAgreements,
  fetchPtCommissions,
  fetchTrainerCommissionPayouts,
  fetchWorkoutPlans,
  recordPtSession,
  saveDietPlan,
  saveWorkoutPlan,
  type DietPlan,
  type MemberProgressEntry,
  type PtAgreement,
  type WorkoutPlan,
} from "@/repositories/ptRepository";
const formatINR = (paise: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);

interface AssignedMember {
  member_id: string;
  full_name: string;
  phone_e164: string | null;
  is_archived: boolean;
  notes: string | null;
  is_primary: boolean;
  plan_name: string | null;
  membership_status: string | null;
  membership_end_date: string | null;
}

const DEMO_TRAINER_MEMBERS: AssignedMember[] = [
  {
    member_id: "m-1",
    full_name: "Aarav Sharma",
    phone_e164: null,
    is_archived: false,
    notes: "Strength & hypertrophy program",
    is_primary: true,
    plan_name: "Quarterly Transformation",
    membership_status: "active",
    membership_end_date: "2027-02-15",
  },
  {
    member_id: "m-2",
    full_name: "Priya Nair",
    phone_e164: null,
    is_archived: false,
    notes: "Morning mobility + conditioning",
    is_primary: false,
    plan_name: "Monthly Unlimited",
    membership_status: "active",
    membership_end_date: "2026-12-28",
  },
];

export function TrainerDashboard() {
  const { isLive, activeGymId, activeGymName, hasPermission } =
    useActiveRole();
  const activeGymUserId: string | null = null;
  const [todayMs] = useState(() => Date.now());
  const [members, setMembers] = useState<AssignedMember[]>(
    isLive ? [] : DEMO_TRAINER_MEMBERS,
  );
  const [agreements, setAgreements] = useState<PtAgreement[]>([]);
  const [waTarget, setWaTarget] = useState<AssignedMember | null>(null);
  const [activeMember, setActiveMember] = useState<AssignedMember | null>(null);
  const [activeTool, setActiveTool] = useState<
    "session" | "progress" | "workout" | "diet" | null
  >(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Own commissions (only when permitted)
  const canViewOwnCommissions = hasPermission("view_own_commissions");
  const [ownEarnedPaise, setOwnEarnedPaise] = useState(0);
  const [ownPaidPaise, setOwnPaidPaise] = useState(0);

  // Tool states
  const [sessionNotes, setSessionNotes] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [waistCm, setWaistCm] = useState("");
  const [progressNotes, setProgressNotes] = useState("");
  const [progressHistory, setProgressHistory] = useState<MemberProgressEntry[]>([]);
  const [planTitle, setPlanTitle] = useState("");
  const [planContent, setPlanContent] = useState("");
  const [workoutPlans, setWorkoutPlans] = useState<WorkoutPlan[]>([]);
  const [dietPlans, setDietPlans] = useState<DietPlan[]>([]);

  useEffect(() => {
    const client = supabase;
    if (!isLive || !client || !activeGymId) return;
    let active = true;
    void (async () => {
      const [{ data }, ags] = await Promise.all([
        client.rpc("get_trainer_assigned_members", { p_gym_id: activeGymId }),
        fetchPtAgreements(activeGymId).catch(() => []),
      ]);
      if (!active) return;
      if (data) setMembers(data as AssignedMember[]);
      setAgreements(ags);

      if (canViewOwnCommissions && activeGymUserId) {
        const [comms, pays] = await Promise.all([
          fetchPtCommissions(activeGymId, activeGymUserId).catch(() => []),
          fetchTrainerCommissionPayouts(activeGymId, activeGymUserId).catch(() => []),
        ]);
        if (!active) return;
        setOwnEarnedPaise(
          comms.reduce((acc, c) => acc + c.commission_amount_paise, 0),
        );
        setOwnPaidPaise(
          pays
            .filter((p) => p.status === "paid")
            .reduce((acc, p) => acc + p.amount_paise, 0),
        );
      }
    })();
    return () => {
      active = false;
    };
  }, [isLive, activeGymId, canViewOwnCommissions, activeGymUserId]);

  const openTool = async (
    member: AssignedMember,
    tool: "session" | "progress" | "workout" | "diet",
  ) => {
    setActiveMember(member);
    setActiveTool(tool);
    setFeedback(null);
    if (!isLive || !activeGymId) return;
    if (tool === "progress") {
      const rows = await fetchMemberProgress(activeGymId, member.member_id).catch(
        () => [],
      );
      setProgressHistory(rows);
    } else if (tool === "workout") {
      const rows = await fetchWorkoutPlans(activeGymId, member.member_id).catch(
        () => [],
      );
      setWorkoutPlans(rows);
    } else if (tool === "diet") {
      const rows = await fetchDietPlans(activeGymId, member.member_id).catch(
        () => [],
      );
      setDietPlans(rows);
    }
  };

  const handleLogSession = async (agreement: PtAgreement) => {
    if (!activeGymId || !activeGymUserId || !activeMember) return;
    try {
      const updated = await recordPtSession({
        gymId: activeGymId,
        ptAgreementId: agreement.id,
        memberId: activeMember.member_id,
        trainerUserId: activeGymUserId,
        sessionDate: new Date().toISOString().slice(0, 10),
        notes: sessionNotes.trim() || undefined,
        idempotencyKey: `sess-${agreement.id}-${new Date().toISOString().slice(0, 10)}-${crypto.randomUUID()}`,
      });
      setAgreements((prev) =>
        prev.map((a) =>
          a.id === agreement.id
            ? { ...a, completed_sessions: a.completed_sessions + 1 }
            : a,
        ),
      );
      setSessionNotes("");
      setFeedback(`Session logged (${updated.session_date}).`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to log session");
    }
  };

  const handleSaveProgress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGymId || !activeMember) return;
    try {
      const entry = await addMemberProgress({
        gymId: activeGymId,
        memberId: activeMember.member_id,
        trainerUserId: activeGymUserId,
        recordedDate: new Date().toISOString().slice(0, 10),
        weightKg: weightKg ? Number(weightKg) : null,
        waistCm: waistCm ? Number(waistCm) : null,
        notes: progressNotes.trim() || null,
      });
      setProgressHistory((prev) => [entry, ...prev]);
      setWeightKg("");
      setWaistCm("");
      setProgressNotes("");
      setFeedback("Progress entry saved.");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to save progress");
    }
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGymId || !activeMember || !planTitle.trim() || !planContent.trim())
      return;
    try {
      if (activeTool === "workout") {
        const saved = await saveWorkoutPlan({
          gymId: activeGymId,
          memberId: activeMember.member_id,
          trainerUserId: activeGymUserId,
          title: planTitle.trim(),
          content: planContent.trim(),
          isTemplate: false,
        });
        setWorkoutPlans((prev) => [saved, ...prev]);
      } else if (activeTool === "diet") {
        const saved = await saveDietPlan({
          gymId: activeGymId,
          memberId: activeMember.member_id,
          trainerUserId: activeGymUserId,
          title: planTitle.trim(),
          content: planContent.trim(),
          isTemplate: false,
        });
        setDietPlans((prev) => [saved, ...prev]);
      }
      setPlanTitle("");
      setPlanContent("");
      setFeedback("Plan saved.");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to save plan");
    }
  };

  const assignedIds = new Set(members.map((m) => m.member_id));
  const scopedAgreements = agreements.filter((a) => assignedIds.has(a.member_id));
  const activePtCount = new Set(
    scopedAgreements.filter((a) => a.status === "active").map((a) => a.member_id),
  ).size;
  const totalSessions = scopedAgreements.reduce(
    (acc, a) => acc + (a.completed_sessions ?? 0),
    0,
  );
  const expiringPtCount = scopedAgreements.filter((a) => {
    if (a.status !== "active" || !a.end_date) return false;
    const diffDays =
      (new Date(a.end_date).getTime() - todayMs) / (1000 * 60 * 60 * 24);
    return diffDays >= 0 && diffDays <= 7;
  }).length;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C6FF38]">
          Trainer Workspace · {activeGymName}
        </p>
        <h1 className="text-2xl font-bold text-[#F4F6F1]">
          My Assigned Members
        </h1>
        <p className="text-xs text-[#8C968D]">
          Non-financial training roster. Gym pricing and payment records are hidden for trainer accounts.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#232A24] bg-[#171C18] p-4">
          <p className="text-xs text-[#818B82]">Assigned Members</p>
          <p className="mt-1 text-2xl font-bold text-[#F4F6F1]">{members.length}</p>
        </div>
        <div className="rounded-xl border border-[#232A24] bg-[#171C18] p-4">
          <p className="text-xs text-[#818B82]">Active PT Clients</p>
          <p className="mt-1 text-2xl font-bold text-[#C6FF38]">{activePtCount}</p>
        </div>
        <div className="rounded-xl border border-[#232A24] bg-[#171C18] p-4">
          <p className="text-xs text-[#818B82]">Sessions Completed</p>
          <p className="mt-1 text-2xl font-bold text-[#F4F6F1]">{totalSessions}</p>
        </div>
        <div className="rounded-xl border border-[#232A24] bg-[#171C18] p-4">
          <p className="text-xs text-[#818B82]">Expiring PT (7d)</p>
          <p className="mt-1 text-2xl font-bold text-amber-400">{expiringPtCount}</p>
        </div>
      </div>

      {canViewOwnCommissions && (
        <div className="rounded-xl border border-[#232A24] bg-[#171C18] p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#C6FF38]" />
            <span className="text-sm font-semibold text-[#F4F6F1]">
              My Commission Statement
            </span>
          </div>
          <div className="flex gap-6 text-xs">
            <div>
              <span className="text-[#818B82]">Earned: </span>
              <span className="font-semibold text-[#F4F6F1]">
                {formatINR(ownEarnedPaise)}
              </span>
            </div>
            <div>
              <span className="text-[#818B82]">Paid: </span>
              <span className="font-semibold text-[#F4F6F1]">
                {formatINR(ownPaidPaise)}
              </span>
            </div>
            <div>
              <span className="text-[#818B82]">Payable: </span>
              <span className="font-semibold text-[#C6FF38]">
                {formatINR(ownEarnedPaise - ownPaidPaise)}
              </span>
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-[#C6FF38]/40 bg-[#C6FF38]/10 px-4 py-2 text-xs text-[#F4F6F1]">
          {feedback}
        </div>
      )}

      {/* Assigned Members List */}
      {members.length === 0 ? (
        <div className="rounded-2xl border border-[#232A24] bg-[#171C18] p-8 text-center">
          <Users className="mx-auto mb-2 h-8 w-8 text-[#818B82]" />
          <p className="text-sm text-[#8C968D]">
            No members assigned to you yet. Ask your gym owner or manager to assign members.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {members.map((m) => (
            <div
              key={m.member_id}
              className="rounded-2xl border border-[#232A24] bg-[#171C18] p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#F4F6F1]">{m.full_name}</p>
                  <p className="text-xs text-[#818B82]">
                    {m.plan_name || "No plan"} ·{" "}
                    {m.membership_status || "inactive"}
                    {m.membership_end_date ? ` · Exp ${m.membership_end_date}` : ""}
                  </p>
                  {m.notes && (
                    <p className="mt-1 text-xs text-[#8C968D]">{m.notes}</p>
                  )}
                </div>
                {m.is_primary && (
                  <span className="rounded-full bg-[#C6FF38]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#C6FF38]">
                    Primary
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openTool(m, "session")}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#2A332B] bg-[#0F1310] px-2.5 py-1.5 text-xs text-[#F4F6F1] hover:border-[#C6FF38]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#C6FF38]" />
                  Log Session
                </button>
                <button
                  type="button"
                  onClick={() => openTool(m, "progress")}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#2A332B] bg-[#0F1310] px-2.5 py-1.5 text-xs text-[#F4F6F1] hover:border-[#C6FF38]"
                >
                  <Activity className="h-3.5 w-3.5 text-[#C6FF38]" />
                  Progress
                </button>
                <button
                  type="button"
                  onClick={() => openTool(m, "workout")}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#2A332B] bg-[#0F1310] px-2.5 py-1.5 text-xs text-[#F4F6F1] hover:border-[#C6FF38]"
                >
                  <Dumbbell className="h-3.5 w-3.5 text-[#C6FF38]" />
                  Workout Plan
                </button>
                <button
                  type="button"
                  onClick={() => openTool(m, "diet")}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#2A332B] bg-[#0F1310] px-2.5 py-1.5 text-xs text-[#F4F6F1] hover:border-[#C6FF38]"
                >
                  <Utensils className="h-3.5 w-3.5 text-[#C6FF38]" />
                  Diet Plan
                </button>
                {m.phone_e164 && (
                  <button
                    type="button"
                    onClick={() => setWaTarget(m)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#2A332B] bg-[#0F1310] px-2.5 py-1.5 text-xs text-[#F4F6F1] hover:border-[#C6FF38]"
                  >
                    <MessageSquare className="h-3.5 w-3.5 text-[#C6FF38]" />
                    WhatsApp
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Active Tool Panel */}
      {activeMember && activeTool && (
        <div className="rounded-2xl border border-[#C6FF38]/30 bg-[#171C18] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-[#C6FF38]" />
              <h3 className="text-sm font-semibold text-[#F4F6F1]">
                {activeMember.full_name} —{" "}
                {activeTool === "session"
                  ? "Log PT Session"
                  : activeTool === "progress"
                    ? "Member Progress"
                    : activeTool === "workout"
                      ? "Workout Plans"
                      : "Diet Plans"}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveTool(null)}
              className="text-xs text-[#818B82] hover:text-[#F4F6F1]"
            >
              Close
            </button>
          </div>

          {activeTool === "session" && (
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Session notes (optional)"
                value={sessionNotes}
                onChange={(e) => setSessionNotes(e.target.value)}
                className="w-full rounded-lg border border-[#2A332B] bg-[#0F1310] px-3 py-2 text-xs text-[#F4F6F1]"
              />
              {agreements.filter(
                (a) =>
                  a.member_id === activeMember.member_id &&
                  a.status === "active",
              ).length === 0 ? (
                <p className="text-xs text-[#818B82]">
                  No active PT agreement for this member.
                </p>
              ) : (
                agreements
                  .filter(
                    (a) =>
                      a.member_id === activeMember.member_id &&
                      a.status === "active",
                  )
                  .map((ag) => (
                    <div
                      key={ag.id}
                      className="flex items-center justify-between rounded-xl border border-[#2A332B] bg-[#0F1310] p-3"
                    >
                      <div>
                        <p className="text-xs font-semibold text-[#F4F6F1]">
                          {ag.package_name_snapshot}
                        </p>
                        <p className="text-[11px] text-[#818B82]">
                          {ag.package_type === "session"
                            ? `${ag.completed_sessions} / ${ag.purchased_sessions ?? 0} sessions`
                            : `${ag.completed_sessions} sessions logged`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLogSession(ag)}
                        className="rounded-lg bg-[#C6FF38] px-3 py-1.5 text-xs font-semibold text-[#090B0A]"
                      >
                        Log Completed
                      </button>
                    </div>
                  ))
              )}
            </div>
          )}

          {activeTool === "progress" && (
            <div className="space-y-3">
              <form
                onSubmit={handleSaveProgress}
                className="grid grid-cols-1 gap-2 sm:grid-cols-4"
              >
                <input
                  type="number"
                  step="0.1"
                  placeholder="Weight (kg)"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="rounded-lg border border-[#2A332B] bg-[#0F1310] px-3 py-2 text-xs text-[#F4F6F1]"
                />
                <input
                  type="number"
                  step="0.1"
                  placeholder="Waist (cm)"
                  value={waistCm}
                  onChange={(e) => setWaistCm(e.target.value)}
                  className="rounded-lg border border-[#2A332B] bg-[#0F1310] px-3 py-2 text-xs text-[#F4F6F1]"
                />
                <input
                  type="text"
                  placeholder="Notes"
                  value={progressNotes}
                  onChange={(e) => setProgressNotes(e.target.value)}
                  className="rounded-lg border border-[#2A332B] bg-[#0F1310] px-3 py-2 text-xs text-[#F4F6F1]"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#C6FF38] px-3 py-2 text-xs font-semibold text-[#090B0A]"
                >
                  Save Entry
                </button>
              </form>
              <div className="space-y-1.5">
                {progressHistory.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-lg border border-[#2A332B] bg-[#0F1310] px-3 py-2 text-xs text-[#F4F6F1]"
                  >
                    <span>{p.recorded_date}</span>
                    <span>
                      {p.weight_kg ? `${p.weight_kg} kg` : "—"} ·{" "}
                      {p.waist_cm ? `${p.waist_cm} cm waist` : "—"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(activeTool === "workout" || activeTool === "diet") && (
            <div className="space-y-3">
              <form onSubmit={handleSavePlan} className="space-y-2">
                <input
                  type="text"
                  required
                  placeholder="Plan title"
                  value={planTitle}
                  onChange={(e) => setPlanTitle(e.target.value)}
                  className="w-full rounded-lg border border-[#2A332B] bg-[#0F1310] px-3 py-2 text-xs text-[#F4F6F1]"
                />
                <textarea
                  required
                  rows={3}
                  placeholder="Exercises / meals & instructions..."
                  value={planContent}
                  onChange={(e) => setPlanContent(e.target.value)}
                  className="w-full rounded-lg border border-[#2A332B] bg-[#0F1310] px-3 py-2 text-xs text-[#F4F6F1]"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#C6FF38] px-3 py-1.5 text-xs font-semibold text-[#090B0A]"
                >
                  Save {activeTool === "workout" ? "Workout" : "Diet"} Plan
                </button>
              </form>
              <div className="space-y-2">
                {(activeTool === "workout" ? workoutPlans : dietPlans).map(
                  (pl) => (
                    <div
                      key={pl.id}
                      className="rounded-lg border border-[#2A332B] bg-[#0F1310] p-3 text-xs"
                    >
                      <p className="font-semibold text-[#F4F6F1]">{pl.title}</p>
                      <p className="mt-1 whitespace-pre-wrap text-[#8C968D]">
                        {pl.content}
                      </p>
                    </div>
                  ),
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {waTarget && (
        <WhatsAppTemplateModal
          memberName={waTarget.full_name}
          phoneE164={waTarget.phone_e164}
          onClose={() => setWaTarget(null)}
        />
      )}
    </div>
  );
}
