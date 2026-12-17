import { supabase } from "@/lib/supabase";

export interface PtPackage {
  id: string;
  gym_id: string;
  name: string;
  package_type: "duration" | "session";
  duration_days: number | null;
  session_count: number | null;
  validity_days: number | null;
  fee_paise: number;
  description: string | null;
  is_active: boolean;
}

export interface PtAgreement {
  id: string;
  gym_id: string;
  member_id: string;
  pt_package_id: string | null;
  package_name_snapshot: string;
  package_type: "duration" | "session";
  primary_trainer_user_id: string;
  secondary_trainer_user_ids: string[];
  agreed_fee_paise: number;
  start_date: string;
  end_date: string | null;
  purchased_sessions: number | null;
  completed_sessions: number;
  status: "scheduled" | "active" | "expired" | "completed" | "cancelled";
  commission_rate_override: number | null;
  notes: string | null;
  created_at: string;
}

export interface PtSession {
  id: string;
  gym_id: string;
  pt_agreement_id: string;
  member_id: string;
  trainer_user_id: string;
  session_date: string;
  status: "completed" | "corrected";
  notes: string | null;
  idempotency_key: string | null;
  correction_reason: string | null;
  created_at: string;
}

export interface TrainerCommissionRate {
  id: string;
  gym_id: string;
  trainer_user_id: string;
  default_rate_pct: number;
}

export interface PtCommission {
  id: string;
  gym_id: string;
  pt_agreement_id: string;
  payment_id: string | null;
  trainer_user_id: string;
  commission_rate_pct: number;
  base_amount_paise: number;
  commission_amount_paise: number;
  entry_type: "earned" | "adjustment";
  is_secondary_split: boolean;
  notes: string | null;
  created_at: string;
}

export interface TrainerCommissionPayout {
  id: string;
  gym_id: string;
  trainer_user_id: string;
  amount_paise: number;
  payment_method: "cash" | "direct_upi";
  payout_date: string;
  reference: string | null;
  notes: string | null;
  status: "paid" | "corrected";
  created_at: string;
}

export interface WorkoutPlan {
  id: string;
  gym_id: string;
  member_id: string | null;
  trainer_user_id: string | null;
  title: string;
  goal: string | null;
  content: string;
  revision: number;
  is_template: boolean;
  created_at: string;
  updated_at: string;
}

export interface DietPlan {
  id: string;
  gym_id: string;
  member_id: string | null;
  trainer_user_id: string | null;
  title: string;
  content: string;
  revision: number;
  is_template: boolean;
  created_at: string;
  updated_at: string;
}

export interface MemberProgressEntry {
  id: string;
  gym_id: string;
  member_id: string;
  trainer_user_id: string | null;
  recorded_date: string;
  weight_kg: number | null;
  waist_cm: number | null;
  chest_cm: number | null;
  arms_cm: number | null;
  thighs_cm: number | null;
  notes: string | null;
  created_at: string;
}

export async function fetchPtPackages(gymId: string): Promise<PtPackage[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("pt_packages")
    .select("*")
    .eq("gym_id", gymId)
    .order("name", { ascending: true });
  if (error) throw error;
  return (data ?? []) as PtPackage[];
}

export async function createPtPackage(
  gymId: string,
  payload: Omit<PtPackage, "id" | "gym_id" | "is_active">,
): Promise<PtPackage> {
  if (!supabase) throw new Error("Supabase not initialized");
  const { data, error } = await supabase
    .from("pt_packages")
    .insert({ ...payload, gym_id: gymId, is_active: true })
    .select("*")
    .single();
  if (error) throw error;
  return data as PtPackage;
}

export async function fetchPtAgreements(
  gymId: string,
  memberId?: string,
): Promise<PtAgreement[]> {
  if (!supabase) return [];
  let q = supabase
    .from("pt_agreements")
    .select("*")
    .eq("gym_id", gymId)
    .order("created_at", { ascending: false });
  if (memberId) q = q.eq("member_id", memberId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as PtAgreement[];
}

export async function createPtAgreementWithObligation(params: {
  gymId: string;
  memberId: string;
  ptPackageId: string | null;
  packageNameSnapshot: string;
  packageType: "duration" | "session";
  primaryTrainerUserId: string;
  secondaryTrainerUserIds?: string[];
  agreedFeePaise: number;
  startDate: string;
  endDate: string | null;
  purchasedSessions: number | null;
  commissionRateOverride?: number | null;
  notes?: string | null;
  dueDate?: string | null;
}): Promise<{ agreement: PtAgreement; obligationId: string }> {
  if (!supabase) throw new Error("Supabase not initialized");
  const { data: agreement, error: agErr } = await supabase
    .from("pt_agreements")
    .insert({
      gym_id: params.gymId,
      member_id: params.memberId,
      pt_package_id: params.ptPackageId,
      package_name_snapshot: params.packageNameSnapshot,
      package_type: params.packageType,
      primary_trainer_user_id: params.primaryTrainerUserId,
      secondary_trainer_user_ids: params.secondaryTrainerUserIds ?? [],
      agreed_fee_paise: params.agreedFeePaise,
      start_date: params.startDate,
      end_date: params.endDate,
      purchased_sessions: params.purchasedSessions,
      status: params.startDate > new Date().toISOString().slice(0, 10) ? "scheduled" : "active",
      commission_rate_override: params.commissionRateOverride ?? null,
      notes: params.notes ?? null,
    })
    .select("*")
    .single();
  if (agErr) throw agErr;

  const { data: obligation, error: obErr } = await supabase
    .from("payment_obligations")
    .insert({
      gym_id: params.gymId,
      member_id: params.memberId,
      obligation_type: "pt",
      pt_agreement_id: agreement.id,
      membership_id: null,
      total_due_paise: params.agreedFeePaise,
      amount_paid_paise: 0,
      due_date: params.dueDate ?? params.startDate,
      status: params.agreedFeePaise === 0 ? "paid" : "pending",
    })
    .select("id")
    .single();
  if (obErr) throw obErr;

  return { agreement: agreement as PtAgreement, obligationId: obligation.id };
}

export async function recordPtSession(params: {
  gymId: string;
  ptAgreementId: string;
  memberId: string;
  trainerUserId: string;
  sessionDate: string;
  notes?: string;
  idempotencyKey: string;
}): Promise<PtSession> {
  if (!supabase) throw new Error("Supabase not initialized");
  const { data, error } = await supabase
    .from("pt_sessions")
    .insert({
      gym_id: params.gymId,
      pt_agreement_id: params.ptAgreementId,
      member_id: params.memberId,
      trainer_user_id: params.trainerUserId,
      session_date: params.sessionDate,
      status: "completed",
      notes: params.notes ?? null,
      idempotency_key: params.idempotencyKey,
    })
    .select("*")
    .single();
  if (error) throw error;

  // Increment completed_sessions on agreement
  const { data: ag } = await supabase
    .from("pt_agreements")
    .select("completed_sessions, purchased_sessions, package_type")
    .eq("id", params.ptAgreementId)
    .single();
  if (ag) {
    const nextCompleted = (ag.completed_sessions ?? 0) + 1;
    const nextStatus =
      ag.package_type === "session" &&
      ag.purchased_sessions &&
      nextCompleted >= ag.purchased_sessions
        ? "completed"
        : undefined;
    await supabase
      .from("pt_agreements")
      .update({
        completed_sessions: nextCompleted,
        ...(nextStatus ? { status: nextStatus } : {}),
      })
      .eq("id", params.ptAgreementId);
  }
  return data as PtSession;
}

export async function fetchPtSessions(
  gymId: string,
  ptAgreementId?: string,
): Promise<PtSession[]> {
  if (!supabase) return [];
  let q = supabase
    .from("pt_sessions")
    .select("*")
    .eq("gym_id", gymId)
    .order("session_date", { ascending: false });
  if (ptAgreementId) q = q.eq("pt_agreement_id", ptAgreementId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as PtSession[];
}

export async function fetchTrainerCommissionRates(
  gymId: string,
): Promise<TrainerCommissionRate[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("trainer_commission_rates")
    .select("*")
    .eq("gym_id", gymId);
  if (error) throw error;
  return (data ?? []) as TrainerCommissionRate[];
}

export async function upsertTrainerCommissionRate(
  gymId: string,
  trainerUserId: string,
  defaultRatePct: number,
): Promise<void> {
  if (!supabase) throw new Error("Supabase not initialized");
  const { error } = await supabase.from("trainer_commission_rates").upsert(
    {
      gym_id: gymId,
      trainer_user_id: trainerUserId,
      default_rate_pct: defaultRatePct,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "gym_id,trainer_user_id" },
  );
  if (error) throw error;
}

export async function fetchPtCommissions(
  gymId: string,
  trainerUserId?: string,
): Promise<PtCommission[]> {
  if (!supabase) return [];
  let q = supabase
    .from("pt_commissions")
    .select("*")
    .eq("gym_id", gymId)
    .order("created_at", { ascending: false });
  if (trainerUserId) q = q.eq("trainer_user_id", trainerUserId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as PtCommission[];
}

export async function fetchTrainerCommissionPayouts(
  gymId: string,
  trainerUserId?: string,
): Promise<TrainerCommissionPayout[]> {
  if (!supabase) return [];
  let q = supabase
    .from("trainer_commission_payouts")
    .select("*")
    .eq("gym_id", gymId)
    .order("payout_date", { ascending: false });
  if (trainerUserId) q = q.eq("trainer_user_id", trainerUserId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as TrainerCommissionPayout[];
}

export async function recordCommissionPayout(params: {
  gymId: string;
  trainerUserId: string;
  amountPaise: number;
  paymentMethod: "cash" | "direct_upi";
  payoutDate: string;
  reference?: string;
  notes?: string;
  idempotencyKey: string;
}): Promise<TrainerCommissionPayout> {
  if (!supabase) throw new Error("Supabase not initialized");
  const { data, error } = await supabase
    .from("trainer_commission_payouts")
    .insert({
      gym_id: params.gymId,
      trainer_user_id: params.trainerUserId,
      amount_paise: params.amountPaise,
      payment_method: params.paymentMethod,
      payout_date: params.payoutDate,
      reference: params.reference ?? null,
      notes: params.notes ?? null,
      idempotency_key: params.idempotencyKey,
      status: "paid",
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as TrainerCommissionPayout;
}

export async function fetchWorkoutPlans(
  gymId: string,
  memberId?: string,
): Promise<WorkoutPlan[]> {
  if (!supabase) return [];
  let q = supabase
    .from("workout_plans")
    .select("*")
    .eq("gym_id", gymId)
    .order("updated_at", { ascending: false });
  if (memberId) q = q.or(`member_id.eq.${memberId},is_template.eq.true`);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as WorkoutPlan[];
}

export async function saveWorkoutPlan(params: {
  gymId: string;
  memberId: string | null;
  trainerUserId: string | null;
  title: string;
  goal?: string;
  content: string;
  isTemplate: boolean;
}): Promise<WorkoutPlan> {
  if (!supabase) throw new Error("Supabase not initialized");
  const { data, error } = await supabase
    .from("workout_plans")
    .insert({
      gym_id: params.gymId,
      member_id: params.memberId,
      trainer_user_id: params.trainerUserId,
      title: params.title,
      goal: params.goal ?? null,
      content: params.content,
      is_template: params.isTemplate,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as WorkoutPlan;
}

export async function fetchDietPlans(
  gymId: string,
  memberId?: string,
): Promise<DietPlan[]> {
  if (!supabase) return [];
  let q = supabase
    .from("diet_plans")
    .select("*")
    .eq("gym_id", gymId)
    .order("updated_at", { ascending: false });
  if (memberId) q = q.or(`member_id.eq.${memberId},is_template.eq.true`);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as DietPlan[];
}

export async function saveDietPlan(params: {
  gymId: string;
  memberId: string | null;
  trainerUserId: string | null;
  title: string;
  content: string;
  isTemplate: boolean;
}): Promise<DietPlan> {
  if (!supabase) throw new Error("Supabase not initialized");
  const { data, error } = await supabase
    .from("diet_plans")
    .insert({
      gym_id: params.gymId,
      member_id: params.memberId,
      trainer_user_id: params.trainerUserId,
      title: params.title,
      content: params.content,
      is_template: params.isTemplate,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as DietPlan;
}

export async function fetchMemberProgress(
  gymId: string,
  memberId: string,
): Promise<MemberProgressEntry[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("member_progress_entries")
    .select("*")
    .eq("gym_id", gymId)
    .eq("member_id", memberId)
    .order("recorded_date", { ascending: false });
  if (error) throw error;
  return (data ?? []) as MemberProgressEntry[];
}

export async function addMemberProgress(params: {
  gymId: string;
  memberId: string;
  trainerUserId: string | null;
  recordedDate: string;
  weightKg?: number | null;
  waistCm?: number | null;
  chestCm?: number | null;
  armsCm?: number | null;
  thighsCm?: number | null;
  notes?: string | null;
}): Promise<MemberProgressEntry> {
  if (!supabase) throw new Error("Supabase not initialized");
  const { data, error } = await supabase
    .from("member_progress_entries")
    .insert({
      gym_id: params.gymId,
      member_id: params.memberId,
      trainer_user_id: params.trainerUserId,
      recorded_date: params.recordedDate,
      weight_kg: params.weightKg ?? null,
      waist_cm: params.waistCm ?? null,
      chest_cm: params.chestCm ?? null,
      arms_cm: params.armsCm ?? null,
      thighs_cm: params.thighsCm ?? null,
      notes: params.notes ?? null,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as MemberProgressEntry;
}
