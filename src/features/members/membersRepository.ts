import type { DurationUnit } from "@/lib/dates";
import { supabase } from "@/lib/supabase";
import {
  createDemoMembership,
  importDemoMembersCsv,
  listDemoMembers,
  listDemoPlans,
  saveDemoMember,
  saveDemoPlan,
  toggleDemoMemberArchive,
  toggleDemoPlanArchive,
} from "./demoStore";
import type {
  MemberRecord,
  MembershipPlanRecord,
  MembershipRecord,
  VerificationStatus,
} from "./types";

export interface MembersRepositoryContext {
  isLive: boolean;
  gymId: string;
}

export async function fetchMembersList(
  ctx: MembersRepositoryContext,
  opts: {
    search: string;
    statusFilter: string;
    page: number;
    pageSize: number;
  }
): Promise<{
  rows: MemberRecord[];
  plans: MembershipPlanRecord[];
  totalCount: number;
  error: string | null;
}> {
  if (!ctx.isLive) {
    const res = listDemoMembers(ctx.gymId, opts);
    const plans = listDemoPlans(ctx.gymId, false);
    return { rows: res.rows, plans, totalCount: res.totalCount, error: null };
  }

  if (!supabase) {
    return { rows: [], plans: [], totalCount: 0, error: "Supabase not configured." };
  }

  let query = supabase
    .from("members")
    .select("*, memberships(*)", { count: "exact" })
    .eq("gym_id", ctx.gymId)
    .order("created_at", { ascending: false })
    .range(opts.page * opts.pageSize, opts.page * opts.pageSize + opts.pageSize - 1);

  if (opts.statusFilter === "archived") {
    query = query.eq("is_archived", true);
  } else {
    query = query.eq("is_archived", false);
    if (opts.statusFilter === "unverified") {
      query = query.eq("record_verification_status", "unverified");
    }
  }

  const q = opts.search.trim();
  if (q) {
    query = query.or(`full_name.ilike.%${q}%,phone_e164.ilike.%${q}%`);
  }

  const [membersRes, plansRes] = await Promise.all([
    query,
    supabase
      .from("membership_plans")
      .select("*")
      .eq("gym_id", ctx.gymId)
      .eq("is_archived", false)
      .order("name"),
  ]);

  if (membersRes.error) {
    return { rows: [], plans: [], totalCount: 0, error: membersRes.error.message };
  }

  let rows = (membersRes.data ?? []) as MemberRecord[];
  if (
    opts.statusFilter === "active" ||
    opts.statusFilter === "expired" ||
    opts.statusFilter === "pending_payment"
  ) {
    rows = rows.filter((m) =>
      (m.memberships ?? []).some((ms) => ms.status === opts.statusFilter)
    );
  }

  return {
    rows,
    plans: (plansRes.data ?? []) as MembershipPlanRecord[],
    totalCount: membersRes.count ?? rows.length,
    error: null,
  };
}

export async function saveMemberRecord(
  ctx: MembersRepositoryContext,
  input: {
    id?: string;
    full_name: string;
    phone_e164: string | null;
    email: string | null;
    joining_date: string | null;
    notes: string | null;
    record_verification_status: VerificationStatus;
  }
): Promise<{ error: string | null }> {
  if (!ctx.isLive) {
    saveDemoMember(ctx.gymId, input);
    return { error: null };
  }
  if (!supabase) return { error: "Supabase not configured." };

  const payload = {
    gym_id: ctx.gymId,
    full_name: input.full_name,
    phone_e164: input.phone_e164,
    email: input.email,
    joining_date: input.joining_date,
    notes: input.notes,
    record_verification_status: input.record_verification_status,
  };

  const res = input.id
    ? await supabase
        .from("members")
        .update(payload)
        .eq("id", input.id)
        .eq("gym_id", ctx.gymId)
    : await supabase.from("members").insert(payload);

  return { error: res.error?.message ?? null };
}

export async function toggleMemberArchiveStatus(
  ctx: MembersRepositoryContext,
  member: MemberRecord
): Promise<void> {
  if (!ctx.isLive) {
    toggleDemoMemberArchive(ctx.gymId, member.id);
    return;
  }
  if (!supabase) return;
  await supabase
    .from("members")
    .update({ is_archived: !member.is_archived })
    .eq("id", member.id)
    .eq("gym_id", ctx.gymId);
}

export async function createMembershipAgreement(
  ctx: MembersRepositoryContext,
  input: Omit<MembershipRecord, "id" | "gym_id" | "created_at">
): Promise<{ error: string | null }> {
  if (!ctx.isLive) {
    createDemoMembership(ctx.gymId, input);
    return { error: null };
  }
  if (!supabase) return { error: "Supabase not configured." };

  const { error } = await supabase.from("memberships").insert({
    ...input,
    gym_id: ctx.gymId,
  });
  return { error: error?.message ?? null };
}

export async function importMembersCsvBatch(
  ctx: MembersRepositoryContext,
  rows: Array<{
    full_name: string;
    phone_e164: string | null;
    email: string | null;
    plan_name: string | null;
    agreed_price_paise: number | null;
    start_date: string | null;
    end_date: string | null;
    notes: string | null;
    verification_status: VerificationStatus;
  }>
): Promise<{ insertedCount: number; error: string | null }> {
  if (!ctx.isLive) {
    const insertedCount = importDemoMembersCsv(ctx.gymId, rows);
    return { insertedCount, error: null };
  }
  if (!supabase) return { insertedCount: 0, error: "Supabase not configured." };

  const { data, error } = await supabase.rpc("import_members_csv", {
    p_gym_id: ctx.gymId,
    p_rows: rows,
  });

  if (error) return { insertedCount: 0, error: error.message };
  const insertedCount =
    (data as { inserted_count?: number } | null)?.inserted_count ?? rows.length;
  return { insertedCount, error: null };
}

export async function fetchPlansList(
  ctx: MembersRepositoryContext,
  showArchived: boolean
): Promise<{ plans: MembershipPlanRecord[]; error: string | null }> {
  if (!ctx.isLive) {
    return { plans: listDemoPlans(ctx.gymId, showArchived), error: null };
  }
  if (!supabase) return { plans: [], error: "Supabase not configured." };

  let query = supabase
    .from("membership_plans")
    .select("*")
    .eq("gym_id", ctx.gymId)
    .order("created_at", { ascending: false });

  if (!showArchived) {
    query = query.eq("is_archived", false);
  }

  const { data, error } = await query;
  if (error) return { plans: [], error: error.message };
  return { plans: (data ?? []) as MembershipPlanRecord[], error: null };
}

export async function savePlanRecord(
  ctx: MembersRepositoryContext,
  input: {
    id?: string;
    name: string;
    duration_value: number;
    duration_unit: DurationUnit;
    default_price_paise: number;
  }
): Promise<{ error: string | null }> {
  if (!ctx.isLive) {
    saveDemoPlan(ctx.gymId, input);
    return { error: null };
  }
  if (!supabase) return { error: "Supabase not configured." };

  const payload = {
    gym_id: ctx.gymId,
    name: input.name,
    duration_value: input.duration_value,
    duration_unit: input.duration_unit,
    default_price_paise: input.default_price_paise,
  };

  const res = input.id
    ? await supabase
        .from("membership_plans")
        .update(payload)
        .eq("id", input.id)
        .eq("gym_id", ctx.gymId)
    : await supabase.from("membership_plans").insert(payload);

  return { error: res.error?.message ?? null };
}

export async function togglePlanArchiveStatus(
  ctx: MembersRepositoryContext,
  plan: MembershipPlanRecord
): Promise<void> {
  if (!ctx.isLive) {
    toggleDemoPlanArchive(ctx.gymId, plan.id);
    return;
  }
  if (!supabase) return;
  await supabase
    .from("membership_plans")
    .update({ is_archived: !plan.is_archived })
    .eq("id", plan.id)
    .eq("gym_id", ctx.gymId);
}
