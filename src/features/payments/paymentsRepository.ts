import {
  getDemoDashboardMetrics,
  listDemoPayments,
  recordDemoPayment,
  reverseDemoPayment,
} from "@/features/members/demoStore";
import type { MembersRepositoryContext } from "@/features/members/membersRepository";
import type { MemberRecord, MembershipRecord } from "@/features/members/types";
import { supabase } from "@/lib/supabase";
import type {
  DashboardLiveMetrics,
  PaymentEntryType,
  PaymentObligationRecord,
  PaymentRecord,
} from "./types";

async function fetchAllPaginated<T>(
  queryFactory: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>
): Promise<{ data: T[]; error: string | null }> {
  const pageSize = 1000;
  const all: T[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await queryFactory(from, from + pageSize - 1);
    if (error) return { data: all, error: error.message };
    const rows = (data ?? []) as T[];
    all.push(...rows);
    if (rows.length < pageSize) break;
    from += pageSize;
  }
  return { data: all, error: null };
}

export async function fetchPaymentsWorkspace(
  ctx: MembersRepositoryContext
): Promise<{
  payments: PaymentRecord[];
  obligations: PaymentObligationRecord[];
  members: MemberRecord[];
  memberships: MembershipRecord[];
  error: string | null;
}> {
  if (!ctx.isLive) {
    return { ...listDemoPayments(ctx.gymId), error: null };
  }
  if (!supabase) {
    return {
      payments: [],
      obligations: [],
      members: [],
      memberships: [],
      error: "Supabase not configured.",
    };
  }

  const client = supabase;
  const [payRes, oblRes, memRes, msRes] = await Promise.all([
    fetchAllPaginated<PaymentRecord>((from, to) =>
      client
        .from("payments")
        .select("*")
        .eq("gym_id", ctx.gymId)
        .order("created_at", { ascending: false })
        .range(from, to)
    ),
    fetchAllPaginated<PaymentObligationRecord>((from, to) =>
      client
        .from("payment_obligations")
        .select("*")
        .eq("gym_id", ctx.gymId)
        .range(from, to)
    ),
    fetchAllPaginated<MemberRecord>((from, to) =>
      client
        .from("members")
        .select("*")
        .eq("gym_id", ctx.gymId)
        .eq("is_archived", false)
        .order("full_name")
        .range(from, to)
    ),
    fetchAllPaginated<MembershipRecord>((from, to) =>
      client
        .from("memberships")
        .select("*")
        .eq("gym_id", ctx.gymId)
        .order("created_at", { ascending: false })
        .range(from, to)
    ),
  ]);

  if (payRes.error) {
    return { payments: [], obligations: [], members: [], memberships: [], error: payRes.error };
  }
  if (oblRes.error) {
    return { payments: [], obligations: [], members: [], memberships: [], error: oblRes.error };
  }
  if (memRes.error) {
    return { payments: [], obligations: [], members: [], memberships: [], error: memRes.error };
  }
  if (msRes.error) {
    return { payments: [], obligations: [], members: [], memberships: [], error: msRes.error };
  }

  const members = memRes.data;
  const memberships = msRes.data;
  const obligations = oblRes.data;
  const rawPayments = payRes.data;

  const reversedIds = new Set(
    rawPayments.map((p) => p.related_payment_id).filter(Boolean) as string[]
  );

  const payments = rawPayments.map((p) => {
    const m = members.find((mem) => mem.id === p.member_id);
    const obl = obligations.find((o) => o.id === p.obligation_id);
    const ms = obl
      ? memberships.find((x) => x.id === obl.membership_id)
      : undefined;
    return {
      ...p,
      member_name: m?.full_name ?? "Member",
      plan_name_snapshot: ms?.plan_name_snapshot ?? "Membership",
      is_reversed: reversedIds.has(p.id),
    };
  });

  return { payments, obligations, members, memberships, error: null };
}

export async function submitManualPayment(
  ctx: MembersRepositoryContext,
  input: {
    membershipId: string;
    amountPaise: number;
    method: "cash" | "upi_direct";
    upiConfirmed: boolean;
    paymentDate: string;
    externalReference: string | null;
    notes: string | null;
    idempotencyKey: string;
    activatePartialOverride: boolean;
  }
): Promise<{ error: string | null; receiptNumber?: string }> {
  if (!ctx.isLive) {
    return recordDemoPayment(ctx.gymId, input);
  }
  if (!supabase) return { error: "Supabase not configured." };

  const { data, error } = await supabase.rpc("record_manual_payment", {
    p_gym_id: ctx.gymId,
    p_membership_id: input.membershipId,
    p_amount_paise: input.amountPaise,
    p_method: input.method,
    p_upi_confirmed: input.upiConfirmed,
    p_payment_date: input.paymentDate,
    p_external_reference: input.externalReference,
    p_notes: input.notes,
    p_idempotency_key: input.idempotencyKey,
    p_activate_partial_override: input.activatePartialOverride,
  });

  if (error) return { error: error.message };
  return {
    error: null,
    receiptNumber: (data as { receipt_number?: string } | null)?.receipt_number,
  };
}

export async function submitPaymentReversal(
  ctx: MembersRepositoryContext,
  input: {
    paymentId: string;
    entryType: Extract<PaymentEntryType, "refund" | "correction">;
    reason: string;
  }
): Promise<{ error: string | null }> {
  if (!ctx.isLive) {
    return reverseDemoPayment(ctx.gymId, input);
  }
  if (!supabase) return { error: "Supabase not configured." };

  const { error } = await supabase.rpc("reverse_payment", {
    p_gym_id: ctx.gymId,
    p_payment_id: input.paymentId,
    p_entry_type: input.entryType,
    p_reason: input.reason,
  });

  return { error: error?.message ?? null };
}

export async function createRazorpayPaymentLink(
  ctx: MembersRepositoryContext,
  membershipId: string
): Promise<{ shortUrl?: string; error: string | null }> {
  if (!ctx.isLive) {
    return {
      shortUrl: `https://rzp.io/i/demo-${membershipId.slice(0, 6)}`,
      error: null,
    };
  }
  if (!supabase) return { error: "Supabase not configured." };

  const { data, error } = await supabase.functions.invoke("create-razorpay-link", {
    body: { gym_id: ctx.gymId, membership_id: membershipId },
  });

  if (error) {
    return { error: error.message };
  }
  const link = (data as { link?: { short_url?: string }; error?: string } | null);
  if (link?.error) return { error: link.error };
  return { shortUrl: link?.link?.short_url, error: null };
}

export async function fetchDashboardMetrics(
  ctx: MembersRepositoryContext
): Promise<DashboardLiveMetrics> {
  if (!ctx.isLive) {
    return getDemoDashboardMetrics(ctx.gymId);
  }
  if (!supabase || !ctx.gymId) {
    return {
      netCollectionsMonthPaise: 0,
      activeMembersCount: 0,
      knownOutstandingPaise: 0,
      expiringWeekCount: 0,
      unverifiedCount: 0,
      totalMembersCount: 0,
    };
  }

  const rpcRes = await supabase.rpc("get_dashboard_metrics", {
    p_gym_id: ctx.gymId,
  });
  if (rpcRes.error) {
    throw new Error(`Dashboard metrics RPC failed: ${rpcRes.error.message}`);
  }
  const row = (Array.isArray(rpcRes.data) ? rpcRes.data[0] : null) as {
    net_collections_month_paise?: number | string;
    active_members_count?: number | string;
    known_outstanding_paise?: number | string;
    expiring_week_count?: number | string;
    unverified_count?: number | string;
    total_members_count?: number | string;
  } | null;

  return {
    netCollectionsMonthPaise:
      row?.net_collections_month_paise === null || row?.net_collections_month_paise === undefined
        ? null
        : Number(row.net_collections_month_paise),
    activeMembersCount: Number(row?.active_members_count ?? 0),
    knownOutstandingPaise:
      row?.known_outstanding_paise === null || row?.known_outstanding_paise === undefined
        ? null
        : Number(row.known_outstanding_paise),
    expiringWeekCount: Number(row?.expiring_week_count ?? 0),
    unverifiedCount: Number(row?.unverified_count ?? 0),
    totalMembersCount: Number(row?.total_members_count ?? 0),
  };
}

export interface PaymentsPageFilters {
  page: number;
  pageSize?: number;
  search?: string;
  method?: string;
  dateFrom?: string;
  dateTo?: string;
}

export async function fetchPaymentsPage(
  ctx: MembersRepositoryContext,
  filters: PaymentsPageFilters
): Promise<{
  payments: PaymentRecord[];
  totalCount: number;
  error: string | null;
}> {
  const pageSize = filters.pageSize ?? 50;
  if (!ctx.isLive) {
    const demo = listDemoPayments(ctx.gymId);
    const filtered = demo.payments.filter((p) => {
      if (filters.method && filters.method !== "all" && p.method !== filters.method) {
        return false;
      }
      if (filters.dateFrom && p.payment_date < filters.dateFrom) return false;
      if (filters.dateTo && p.payment_date > filters.dateTo) return false;
      if (filters.search?.trim()) {
        const q = filters.search.trim().toLowerCase();
        return (
          (p.member_name ?? "").toLowerCase().includes(q) ||
          (p.receipt_number ?? "").toLowerCase().includes(q) ||
          (p.notes ?? "").toLowerCase().includes(q)
        );
      }
      return true;
    });
    const start = filters.page * pageSize;
    return {
      payments: filtered.slice(start, start + pageSize),
      totalCount: filtered.length,
      error: null,
    };
  }
  if (!supabase) {
    return { payments: [], totalCount: 0, error: "Supabase not configured." };
  }

  let query = supabase
    .from("payments")
    .select("*, members!inner(full_name)", { count: "exact" })
    .eq("gym_id", ctx.gymId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });

  if (filters.method && filters.method !== "all") {
    query = query.eq("method", filters.method);
  }
  if (filters.dateFrom) {
    query = query.gte("payment_date", filters.dateFrom);
  }
  if (filters.dateTo) {
    query = query.lte("payment_date", filters.dateTo);
  }
  if (filters.search?.trim()) {
    const q = filters.search.trim().replace(/,/g, " ");
    const { data: matchedMembers } = await supabase
      .from("members")
      .select("id")
      .eq("gym_id", ctx.gymId)
      .ilike("full_name", `%${q}%`)
      .limit(100);
    const memberIds = (matchedMembers ?? []).map((m: { id: string }) => m.id);
    if (memberIds.length > 0) {
      query = query.or(
        `receipt_number.ilike.%${q}%,notes.ilike.%${q}%,member_id.in.(${memberIds.join(",")})`
      );
    } else {
      query = query.or(`receipt_number.ilike.%${q}%,notes.ilike.%${q}%`);
    }
  }

  const from = filters.page * pageSize;
  const { data, count, error } = await query.range(from, from + pageSize - 1);
  if (error) {
    return { payments: [], totalCount: 0, error: error.message };
  }

  const rows = ((data ?? []) as Array<PaymentRecord & { members?: { full_name?: string } }>).map(
    (p) => ({
      ...p,
      member_name: p.members?.full_name ?? p.member_name ?? "Member",
    })
  );

  return {
    payments: rows,
    totalCount: count ?? rows.length,
    error: null,
  };
}

export async function fetchMemberCollectibleObligations(
  gymId: string,
  memberId: string
): Promise<Array<{ obligation_id: string; membership_id: string; balance_paise: number; due_date: string; status: string }>> {
  if (!supabase || !gymId || !memberId) return [];
  const { data, error } = await supabase.rpc("get_member_collectible_obligations", {
    p_gym_id: gymId,
    p_member_id: memberId,
  });
  if (error || !Array.isArray(data)) return [];
  return data as Array<{
    obligation_id: string;
    membership_id: string;
    balance_paise: number;
    due_date: string;
    status: string;
  }>;
}
