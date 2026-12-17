import { escapeCsvCell } from "@/lib/csv";
import type { DurationUnit } from "@/lib/dates";
import type {
  DashboardLiveMetrics,
  PaymentEntryType,
  PaymentObligationRecord,
  PaymentRecord,
} from "@/features/payments/types";
import type {
  GymAutomationSettings,
  MessageTemplateRecord,
  ReminderJobRecord,
  ReminderRuleRecord,
  WhatsAppConversationRecord,
  WhatsAppMessageRecord,
} from "@/features/automations/types";
import type {
  MemberRecord,
  MembershipPlanRecord,
  MembershipRecord,
  VerificationStatus,
} from "./types";

interface DemoTenantData {
  plans: MembershipPlanRecord[];
  members: MemberRecord[];
  memberships: MembershipRecord[];
  obligations?: PaymentObligationRecord[];
  payments?: PaymentRecord[];
  automationSettings?: GymAutomationSettings;
  messageTemplates?: MessageTemplateRecord[];
  reminderRules?: ReminderRuleRecord[];
  reminderJobs?: ReminderJobRecord[];
  conversations?: WhatsAppConversationRecord[];
  messages?: WhatsAppMessageRecord[];
}

const STORAGE_PREFIX = "gymos_demo_store_v1:";

function createSeedData(tenantId: string): DemoTenantData {
  const now = "2026-12-01T09:00:00.000Z";
  const isVanguard = tenantId === "demo-vanguard-bom";

  const plans: MembershipPlanRecord[] = [
    {
      id: `${tenantId}-plan-monthly`,
      gym_id: tenantId,
      name: "Monthly Open Gym",
      duration_value: 1,
      duration_unit: "months",
      default_price_paise: isVanguard ? 300000 : 250000,
      is_archived: false,
      created_at: now,
    },
    {
      id: `${tenantId}-plan-quarterly`,
      gym_id: tenantId,
      name: isVanguard ? "Barbell Club Quarterly" : "Quarterly Strength",
      duration_value: 3,
      duration_unit: "months",
      default_price_paise: isVanguard ? 850000 : 750000,
      is_archived: false,
      created_at: now,
    },
    {
      id: `${tenantId}-plan-annual`,
      gym_id: tenantId,
      name: "Annual Performance",
      duration_value: 1,
      duration_unit: "years",
      default_price_paise: isVanguard ? 2200000 : 1800000,
      is_archived: false,
      created_at: now,
    },
  ];

  const members: MemberRecord[] = [
    {
      id: `${tenantId}-m1`,
      gym_id: tenantId,
      full_name: isVanguard ? "Siddharth Joshi" : "Aarav Nair",
      phone_e164: "+919820141209",
      email: "aarav.demo@example.com",
      notes: "Prefers morning strength slot",
      joining_date: "2025-09-01",
      record_verification_status: "verified",
      whatsapp_opt_in: true,
      is_archived: false,
      created_at: now,
    },
    {
      id: `${tenantId}-m2`,
      gym_id: tenantId,
      full_name: isVanguard ? "Ananya Patwardhan" : "Sneha Kulkarni",
      phone_e164: "+919765488214",
      email: null,
      notes: "Agreed annual rate",
      joining_date: "2025-11-19",
      record_verification_status: "verified",
      whatsapp_opt_in: true,
      is_archived: false,
      created_at: now,
    },
    {
      id: `${tenantId}-m3`,
      gym_id: tenantId,
      full_name: isVanguard ? "Farhan Shaikh" : "Kabir Sharma",
      phone_e164: "+919900110455",
      email: null,
      notes: "Imported from physical register",
      joining_date: null,
      record_verification_status: "unverified",
      whatsapp_opt_in: false,
      is_archived: false,
      created_at: now,
    },
    {
      id: `${tenantId}-m4`,
      gym_id: tenantId,
      full_name: isVanguard ? "Riya Deshpande" : "Meera Iyer",
      phone_e164: "+919611255018",
      email: null,
      notes: null,
      joining_date: "2026-06-10",
      record_verification_status: "verified",
      whatsapp_opt_in: true,
      is_archived: false,
      created_at: now,
    },
  ];

  const memberships: MembershipRecord[] = [
    {
      id: `${tenantId}-ms1`,
      gym_id: tenantId,
      member_id: members[0]!.id,
      plan_id: plans[1]!.id,
      plan_name_snapshot: plans[1]!.name,
      duration_value_snapshot: 3,
      duration_unit_snapshot: "months",
      agreed_price_paise: isVanguard ? 780000 : 650000,
      price_override_reason: "Long-term member rate",
      start_date: "2026-09-02",
      end_date: "2026-12-02",
      renewed_from_membership_id: null,
      status: "expired",
      verification_status: "verified",
      created_at: now,
    },
    {
      id: `${tenantId}-ms2`,
      gym_id: tenantId,
      member_id: members[1]!.id,
      plan_id: plans[2]!.id,
      plan_name_snapshot: plans[2]!.name,
      duration_value_snapshot: 1,
      duration_unit_snapshot: "years",
      agreed_price_paise: isVanguard ? 2200000 : 1800000,
      price_override_reason: null,
      start_date: "2026-11-19",
      end_date: "2027-11-19",
      renewed_from_membership_id: null,
      status: "active",
      verification_status: "verified",
      created_at: now,
    },
    {
      id: `${tenantId}-ms3`,
      gym_id: tenantId,
      member_id: members[2]!.id,
      plan_id: null,
      plan_name_snapshot: "Legacy Register",
      duration_value_snapshot: null,
      duration_unit_snapshot: null,
      agreed_price_paise: null,
      price_override_reason: null,
      start_date: null,
      end_date: null,
      renewed_from_membership_id: null,
      status: "pending_payment",
      verification_status: "unverified",
      created_at: now,
    },
    {
      id: `${tenantId}-ms4`,
      gym_id: tenantId,
      member_id: members[3]!.id,
      plan_id: plans[0]!.id,
      plan_name_snapshot: plans[0]!.name,
      duration_value_snapshot: 1,
      duration_unit_snapshot: "months",
      agreed_price_paise: isVanguard ? 300000 : 250000,
      price_override_reason: null,
      start_date: "2026-11-09",
      end_date: "2026-12-09",
      renewed_from_membership_id: null,
      status: "active",
      verification_status: "verified",
      created_at: now,
    },
  ];

  const obligations: PaymentObligationRecord[] = [
    {
      id: `${tenantId}-obl1`,
      gym_id: tenantId,
      member_id: members[0]!.id,
      membership_id: memberships[0]!.id,
      total_due_paise: memberships[0]!.agreed_price_paise!,
      amount_paid_paise: 0,
      balance_paise: memberships[0]!.agreed_price_paise!,
      due_date: memberships[0]!.start_date,
      status: "pending",
    },
    {
      id: `${tenantId}-obl2`,
      gym_id: tenantId,
      member_id: members[1]!.id,
      membership_id: memberships[1]!.id,
      total_due_paise: memberships[1]!.agreed_price_paise!,
      amount_paid_paise: 1200000,
      balance_paise: memberships[1]!.agreed_price_paise! - 1200000,
      due_date: memberships[1]!.start_date,
      status: "partial",
    },
    {
      id: `${tenantId}-obl4`,
      gym_id: tenantId,
      member_id: members[3]!.id,
      membership_id: memberships[3]!.id,
      total_due_paise: memberships[3]!.agreed_price_paise!,
      amount_paid_paise: memberships[3]!.agreed_price_paise!,
      balance_paise: 0,
      due_date: memberships[3]!.start_date,
      status: "paid",
    },
  ];

  const payments: PaymentRecord[] = [
    {
      id: `${tenantId}-pay1`,
      gym_id: tenantId,
      member_id: members[1]!.id,
      obligation_id: obligations[1]!.id,
      receipt_number: `REC-20261201-${isVanguard ? "VBC001" : "IFA001"}`,
      entry_type: "payment",
      amount_paise: 1200000,
      method: "upi_direct",
      upi_confirmed: true,
      external_reference: "UPI-43219876",
      notes: "First instalment",
      payment_date: "2026-12-01",
      related_payment_id: null,
      reversal_reason: null,
      remaining_balance_after_paise: obligations[1]!.balance_paise,
      created_at: now,
    },
    {
      id: `${tenantId}-pay2`,
      gym_id: tenantId,
      member_id: members[3]!.id,
      obligation_id: obligations[2]!.id,
      receipt_number: `REC-20261202-${isVanguard ? "VBC002" : "IFA002"}`,
      entry_type: "payment",
      amount_paise: memberships[3]!.agreed_price_paise!,
      method: "cash",
      upi_confirmed: false,
      external_reference: null,
      notes: "Paid at desk",
      payment_date: "2026-12-02",
      related_payment_id: null,
      reversal_reason: null,
      remaining_balance_after_paise: 0,
      created_at: now,
    },
  ];

  return { plans, members, memberships, obligations, payments };
}

function readStore(tenantId: string): DemoTenantData {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${tenantId}`);
    if (raw) {
      return JSON.parse(raw) as DemoTenantData;
    }
  } catch {
    // Fallback to fresh seed
  }
  const seeded = createSeedData(tenantId);
  writeStore(tenantId, seeded);
  return seeded;
}

function writeStore(tenantId: string, data: DemoTenantData): void {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${tenantId}`, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetDemoTenantStore(tenantId: string): void {
  const seeded = createSeedData(tenantId);
  writeStore(tenantId, seeded);
}

export function getDemoSummaryStats(tenantId: string) {
  const store = readStore(tenantId);
  const activeMembersList = store.members.filter((m) => !m.is_archived);
  const unverifiedCount = activeMembersList.filter(
    (m) => m.record_verification_status !== "verified"
  ).length;
  const activeMembershipsCount = store.memberships.filter(
    (ms) => ms.status === "active"
  ).length;
  const expiredMembershipsCount = store.memberships.filter(
    (ms) => ms.status === "expired"
  ).length;

  const now = new Date();
  const weekOut = new Date(now);
  weekOut.setDate(weekOut.getDate() + 7);
  const todayIso = now.toISOString().slice(0, 10);
  const weekOutIso = weekOut.toISOString().slice(0, 10);

  const expiringThisWeekCount = store.memberships.filter(
    (ms) =>
      ms.status === "active" &&
      ms.end_date !== null &&
      ms.end_date >= todayIso &&
      ms.end_date <= weekOutIso
  ).length;

  return {
    totalMembers: activeMembersList.length,
    activeMembershipsCount,
    expiredMembershipsCount,
    unverifiedCount,
    expiringThisWeekCount,
  };
}

export function listDemoMembers(
  tenantId: string,
  opts: {
    search: string;
    statusFilter: string;
    page: number;
    pageSize: number;
  }
): { rows: MemberRecord[]; totalCount: number } {
  const store = readStore(tenantId);
  let list = store.members.map((m) => ({
    ...m,
    memberships: store.memberships.filter((ms) => ms.member_id === m.id),
  }));

  if (opts.statusFilter === "archived") {
    list = list.filter((m) => m.is_archived);
  } else {
    list = list.filter((m) => !m.is_archived);
    if (opts.statusFilter === "unverified") {
      list = list.filter((m) => m.record_verification_status === "unverified");
    } else if (
      opts.statusFilter === "active" ||
      opts.statusFilter === "expired" ||
      opts.statusFilter === "pending_payment"
    ) {
      list = list.filter((m) =>
        (m.memberships ?? []).some((ms) => ms.status === opts.statusFilter)
      );
    }
  }

  const q = opts.search.trim().toLowerCase();
  if (q) {
    list = list.filter(
      (m) =>
        m.full_name.toLowerCase().includes(q) ||
        (m.phone_e164 ?? "").toLowerCase().includes(q)
    );
  }

  const totalCount = list.length;
  const start = opts.page * opts.pageSize;
  return {
    rows: list.slice(start, start + opts.pageSize),
    totalCount,
  };
}

export function saveDemoMember(
  tenantId: string,
  input: {
    id?: string;
    full_name: string;
    phone_e164: string | null;
    email: string | null;
    joining_date: string | null;
    notes: string | null;
    record_verification_status: VerificationStatus;
  }
): void {
  const store = readStore(tenantId);
  const now = new Date().toISOString();

  if (input.id) {
    store.members = store.members.map((m) =>
      m.id === input.id ? { ...m, ...input } : m
    );
  } else {
    store.members.unshift({
      id: `${tenantId}-m-${crypto.randomUUID().slice(0, 8)}`,
      gym_id: tenantId,
      full_name: input.full_name,
      phone_e164: input.phone_e164,
      email: input.email,
      notes: input.notes,
      joining_date: input.joining_date,
      record_verification_status: input.record_verification_status,
      whatsapp_opt_in: false,
      is_archived: false,
      created_at: now,
    });
  }
  writeStore(tenantId, store);
}

export function toggleDemoMemberArchive(tenantId: string, memberId: string): void {
  const store = readStore(tenantId);
  store.members = store.members.map((m) =>
    m.id === memberId ? { ...m, is_archived: !m.is_archived } : m
  );
  writeStore(tenantId, store);
}

export function listDemoPlans(
  tenantId: string,
  showArchived: boolean
): MembershipPlanRecord[] {
  const store = readStore(tenantId);
  return showArchived
    ? store.plans
    : store.plans.filter((p) => !p.is_archived);
}

export function saveDemoPlan(
  tenantId: string,
  input: {
    id?: string;
    name: string;
    duration_value: number;
    duration_unit: DurationUnit;
    default_price_paise: number;
  }
): void {
  const store = readStore(tenantId);
  if (input.id) {
    store.plans = store.plans.map((p) =>
      p.id === input.id ? { ...p, ...input } : p
    );
  } else {
    store.plans.unshift({
      id: `${tenantId}-plan-${crypto.randomUUID().slice(0, 8)}`,
      gym_id: tenantId,
      name: input.name,
      duration_value: input.duration_value,
      duration_unit: input.duration_unit,
      default_price_paise: input.default_price_paise,
      is_archived: false,
      created_at: new Date().toISOString(),
    });
  }
  writeStore(tenantId, store);
}

export function toggleDemoPlanArchive(tenantId: string, planId: string): void {
  const store = readStore(tenantId);
  store.plans = store.plans.map((p) =>
    p.id === planId ? { ...p, is_archived: !p.is_archived } : p
  );
  writeStore(tenantId, store);
}

export function createDemoMembership(
  tenantId: string,
  input: Omit<MembershipRecord, "id" | "gym_id" | "created_at">
): void {
  const store = readStore(tenantId);
  store.memberships.unshift({
    ...input,
    id: `${tenantId}-ms-${crypto.randomUUID().slice(0, 8)}`,
    gym_id: tenantId,
    created_at: new Date().toISOString(),
  });
  writeStore(tenantId, store);
}

export function importDemoMembersCsv(
  tenantId: string,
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
): number {
  const store = readStore(tenantId);
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  for (const r of rows) {
    const memberId = `${tenantId}-m-${crypto.randomUUID().slice(0, 8)}`;
    store.members.unshift({
      id: memberId,
      gym_id: tenantId,
      full_name: r.full_name,
      phone_e164: r.phone_e164,
      email: r.email,
      notes: r.notes,
      joining_date: null,
      record_verification_status: r.verification_status,
      whatsapp_opt_in: false,
      is_archived: false,
      created_at: now,
    });

    if (r.plan_name || r.agreed_price_paise !== null || r.end_date) {
      store.memberships.unshift({
        id: `${tenantId}-ms-${crypto.randomUUID().slice(0, 8)}`,
        gym_id: tenantId,
        member_id: memberId,
        plan_id: null,
        plan_name_snapshot: r.plan_name ?? "Legacy Register",
        duration_value_snapshot: null,
        duration_unit_snapshot: null,
        agreed_price_paise: r.agreed_price_paise,
        price_override_reason: null,
        start_date: r.start_date,
        end_date: r.end_date,
        renewed_from_membership_id: null,
        status:
          r.end_date && r.end_date < today
            ? "expired"
            : r.end_date && r.end_date >= today
              ? "active"
              : "pending_payment",
        verification_status: r.verification_status,
        created_at: now,
      });
    }
  }

  writeStore(tenantId, store);
  return rows.length;
}

export function listDemoPayments(tenantId: string): {
  payments: PaymentRecord[];
  obligations: PaymentObligationRecord[];
  members: MemberRecord[];
  memberships: MembershipRecord[];
} {
  const store = readStore(tenantId);
  const payments = store.payments ?? [];
  const obligations = store.obligations ?? [];
  const reversedIds = new Set(
    payments.map((p) => p.related_payment_id).filter(Boolean) as string[]
  );

  const enrichedPayments = payments.map((p) => {
    const m = store.members.find((mem) => mem.id === p.member_id);
    const obl = obligations.find((o) => o.id === p.obligation_id);
    const ms = obl
      ? store.memberships.find((x) => x.id === obl.membership_id)
      : undefined;
    return {
      ...p,
      member_name: m?.full_name ?? "Member",
      plan_name_snapshot: ms?.plan_name_snapshot ?? "Membership",
      is_reversed: reversedIds.has(p.id),
    };
  });

  return {
    payments: enrichedPayments,
    obligations,
    members: store.members.filter((m) => !m.is_archived),
    memberships: store.memberships,
  };
}

export function recordDemoPayment(
  tenantId: string,
  input: {
    membershipId: string;
    amountPaise: number;
    method: "cash" | "upi_direct";
    upiConfirmed: boolean;
    paymentDate: string;
    externalReference: string | null;
    notes: string | null;
    activatePartialOverride: boolean;
  }
): { error: string | null; receiptNumber?: string } {
  if (input.amountPaise <= 0) return { error: "Amount must be positive." };
  if (input.method === "upi_direct" && !input.upiConfirmed) {
    return { error: "Confirm that direct UPI funds were received." };
  }

  const store = readStore(tenantId);
  const ms = store.memberships.find((m) => m.id === input.membershipId);
  if (!ms) return { error: "Membership not found." };
  if (ms.agreed_price_paise === null) {
    return { error: "Set an agreed price before recording payment." };
  }

  store.obligations = store.obligations ?? [];
  store.payments = store.payments ?? [];

  let obl = store.obligations.find((o) => o.membership_id === ms.id);
  if (!obl) {
    obl = {
      id: `${tenantId}-obl-${crypto.randomUUID().slice(0, 8)}`,
      gym_id: tenantId,
      member_id: ms.member_id,
      membership_id: ms.id,
      total_due_paise: ms.agreed_price_paise,
      amount_paid_paise: 0,
      balance_paise: ms.agreed_price_paise,
      due_date: ms.start_date,
      status: "pending",
    };
    store.obligations.push(obl);
  }

  if (input.amountPaise > obl.balance_paise) {
    return { error: "Payment exceeds remaining balance." };
  }

  obl.amount_paid_paise += input.amountPaise;
  obl.balance_paise = obl.total_due_paise - obl.amount_paid_paise;
  obl.status = obl.balance_paise === 0 ? "paid" : "partial";

  const receiptNumber = `REC-${input.paymentDate.replace(/-/g, "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  store.payments.unshift({
    id: `${tenantId}-pay-${crypto.randomUUID().slice(0, 8)}`,
    gym_id: tenantId,
    member_id: ms.member_id,
    obligation_id: obl.id,
    receipt_number: receiptNumber,
    entry_type: "payment",
    amount_paise: input.amountPaise,
    method: input.method,
    upi_confirmed: input.upiConfirmed,
    external_reference: input.externalReference,
    notes: input.notes,
    payment_date: input.paymentDate,
    related_payment_id: null,
    reversal_reason: null,
    remaining_balance_after_paise: obl.balance_paise,
    created_at: new Date().toISOString(),
  });

  const today = new Date().toISOString().slice(0, 10);
  if (ms.end_date && ms.end_date < today) {
    ms.status = "expired";
  } else if (ms.start_date && ms.start_date > today) {
    ms.status = "pending_payment";
  } else if (obl.balance_paise === 0 || input.activatePartialOverride) {
    ms.status = "active";
  }

  writeStore(tenantId, store);
  return { error: null, receiptNumber };
}

export function reverseDemoPayment(
  tenantId: string,
  input: {
    paymentId: string;
    entryType: Extract<PaymentEntryType, "refund" | "correction">;
    reason: string;
  }
): { error: string | null } {
  if (!input.reason.trim()) return { error: "Reversal reason is required." };
  const store = readStore(tenantId);
  store.payments = store.payments ?? [];
  store.obligations = store.obligations ?? [];

  const orig = store.payments.find((p) => p.id === input.paymentId);
  if (!orig || orig.entry_type !== "payment") {
    return { error: "Original payment not found." };
  }
  if (store.payments.some((p) => p.related_payment_id === orig.id)) {
    return { error: "Payment has already been reversed." };
  }

  const obl = store.obligations.find((o) => o.id === orig.obligation_id);
  if (obl) {
    obl.amount_paid_paise = Math.max(0, obl.amount_paid_paise - orig.amount_paise);
    obl.balance_paise = obl.total_due_paise - obl.amount_paid_paise;
    obl.status = obl.amount_paid_paise === 0 ? "pending" : "partial";
    const ms = store.memberships.find((m) => m.id === obl.membership_id);
    if (ms && ms.status === "active" && obl.balance_paise > 0) {
      ms.status = "pending_payment";
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  store.payments.unshift({
    id: `${tenantId}-rev-${crypto.randomUUID().slice(0, 8)}`,
    gym_id: tenantId,
    member_id: orig.member_id,
    obligation_id: orig.obligation_id,
    receipt_number: `REV-${today.replace(/-/g, "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
    entry_type: input.entryType,
    amount_paise: orig.amount_paise,
    method: "adjustment",
    upi_confirmed: false,
    external_reference: null,
    notes: null,
    payment_date: today,
    related_payment_id: orig.id,
    reversal_reason: input.reason.trim(),
    remaining_balance_after_paise: obl?.balance_paise ?? 0,
    created_at: new Date().toISOString(),
  });

  writeStore(tenantId, store);
  return { error: null };
}

export function getDemoDashboardMetrics(tenantId: string): DashboardLiveMetrics {
  const store = readStore(tenantId);
  const monthPrefix = new Date().toISOString().slice(0, 7);
  const payments = store.payments ?? [];

  let netCollectionsMonthPaise = 0;
  for (const p of payments) {
    if (p.payment_date.startsWith(monthPrefix)) {
      netCollectionsMonthPaise +=
        p.entry_type === "payment" ? p.amount_paise : -p.amount_paise;
    }
  }

  const activeMembersSet = new Set(
    store.memberships
      .filter((ms) => ms.status === "active")
      .map((ms) => ms.member_id)
  );

  // Known outstanding balances: sum of (agreed_price_paise - amount_paid_paise) for non-null agreed prices
  const oblByMs = new Map(
    (store.obligations ?? []).map((o) => [o.membership_id, o])
  );
  let knownOutstandingPaise = 0;
  for (const ms of store.memberships) {
    if (ms.agreed_price_paise !== null && ms.status !== "cancelled") {
      const obl = oblByMs.get(ms.id);
      knownOutstandingPaise += obl
        ? obl.balance_paise
        : ms.agreed_price_paise;
    }
  }

  const now = new Date();
  const weekOut = new Date(now);
  weekOut.setDate(weekOut.getDate() + 7);
  const todayIso = now.toISOString().slice(0, 10);
  const weekOutIso = weekOut.toISOString().slice(0, 10);

  const expiringWeekCount = store.memberships.filter(
    (ms) =>
      ms.status === "active" &&
      ms.end_date !== null &&
      ms.end_date >= todayIso &&
      ms.end_date <= weekOutIso
  ).length;

  const activeMembersList = store.members.filter((m) => !m.is_archived);
  const unverifiedCount = activeMembersList.filter(
    (m) => m.record_verification_status !== "verified"
  ).length;

  return {
    netCollectionsMonthPaise: Math.max(0, netCollectionsMonthPaise),
    activeMembersCount: activeMembersSet.size,
    knownOutstandingPaise,
    expiringWeekCount,
    unverifiedCount,
    totalMembersCount: activeMembersList.length,
  };
}

function createDefaultAutomation(tenantId: string, members: MemberRecord[]) {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const windowOpen = new Date(Date.now() + 18 * 3600 * 1000).toISOString();

  const automationSettings: GymAutomationSettings = {
    gym_id: tenantId,
    automation_enabled: true,
    reminder_send_hour_ist: 9,
    max_reminders_per_member_per_week: 3,
    whatsapp_live_sending_enabled: false,
  };

  const messageTemplates: MessageTemplateRecord[] = [
    {
      id: `${tenantId}-tpl-1`,
      gym_id: tenantId,
      template_key: "upcoming_renewal",
      name: "Upcoming Membership Renewal",
      category: "utility",
      language: "en",
      body_text:
        "Hi [Member Name], your membership at [Gym Name] expires on [Expiry Date]. Please contact us to renew your membership and continue your training. Thank you!",
      meta_template_name: "gym_upcoming_renewal_en",
      approval_status: "approved",
    },
    {
      id: `${tenantId}-tpl-2`,
      gym_id: tenantId,
      template_key: "membership_expiry",
      name: "Membership Expiry Today",
      category: "utility",
      language: "en",
      body_text:
        "Hi [Member Name], your membership at [Gym Name] expires today ([Expiry Date]). Reach out to us to renew.",
      meta_template_name: null,
      approval_status: "draft",
    },
    {
      id: `${tenantId}-tpl-3`,
      gym_id: tenantId,
      template_key: "outstanding_payment",
      name: "Outstanding Payment Reminder",
      category: "utility",
      language: "en",
      body_text:
        "Hi [Member Name], a payment of [Amount Due] is pending for your [Gym Name] membership.",
      meta_template_name: null,
      approval_status: "draft",
    },
    {
      id: `${tenantId}-tpl-4`,
      gym_id: tenantId,
      template_key: "partial_balance",
      name: "Partial Balance Reminder",
      category: "utility",
      language: "en",
      body_text:
        "Hi [Member Name], your remaining balance of [Amount Due] at [Gym Name] is due.",
      meta_template_name: null,
      approval_status: "draft",
    },
    {
      id: `${tenantId}-tpl-5`,
      gym_id: tenantId,
      template_key: "payment_ack",
      name: "Payment Acknowledgement",
      category: "utility",
      language: "en",
      body_text:
        "Thank you [Member Name]! We received your payment of [Amount Paid] at [Gym Name].",
      meta_template_name: null,
      approval_status: "draft",
    },
  ];

  const reminderRules: ReminderRuleRecord[] = [
    { id: `${tenantId}-r1`, gym_id: tenantId, rule_key: "pre_expiry_7d", name: "7 days before expiry", trigger_type: "pre_expiry", offset_days: -7, is_enabled: true, template_id: messageTemplates[0]!.id },
    { id: `${tenantId}-r2`, gym_id: tenantId, rule_key: "pre_expiry_3d", name: "3 days before expiry", trigger_type: "pre_expiry", offset_days: -3, is_enabled: true, template_id: messageTemplates[0]!.id },
    { id: `${tenantId}-r3`, gym_id: tenantId, rule_key: "expiry_today", name: "On expiry date", trigger_type: "expiry_today", offset_days: 0, is_enabled: true, template_id: messageTemplates[1]!.id },
    { id: `${tenantId}-r4`, gym_id: tenantId, rule_key: "post_expiry_3d", name: "3 days after expiry", trigger_type: "post_expiry", offset_days: 3, is_enabled: true, template_id: messageTemplates[1]!.id },
    { id: `${tenantId}-r5`, gym_id: tenantId, rule_key: "post_expiry_7d", name: "7 days after expiry", trigger_type: "post_expiry", offset_days: 7, is_enabled: false, template_id: messageTemplates[1]!.id },
  ];

  const reminderJobs: ReminderJobRecord[] = [
    { id: `${tenantId}-j1`, gym_id: tenantId, rule_id: reminderRules[1]!.id, member_id: members[3]!.id, membership_id: null, obligation_id: null, scheduled_for: today, status: "queued", skip_or_fail_reason: null, attempts: 0, max_attempts: 3, sent_at: null },
    { id: `${tenantId}-j2`, gym_id: tenantId, rule_id: reminderRules[3]!.id, member_id: members[0]!.id, membership_id: null, obligation_id: null, scheduled_for: today, status: "sent", skip_or_fail_reason: null, attempts: 1, max_attempts: 3, sent_at: now },
    { id: `${tenantId}-j3`, gym_id: tenantId, rule_id: reminderRules[1]!.id, member_id: members[2]!.id, membership_id: null, obligation_id: null, scheduled_for: today, status: "skipped", skip_or_fail_reason: "Unverified register record & no WhatsApp consent", attempts: 0, max_attempts: 3, sent_at: null },
    { id: `${tenantId}-j4`, gym_id: tenantId, rule_id: reminderRules[2]!.id, member_id: members[1]!.id, membership_id: null, obligation_id: null, scheduled_for: today, status: "failed", skip_or_fail_reason: "Simulated provider timeout", attempts: 1, max_attempts: 3, sent_at: null },
  ];

  const conversations: WhatsAppConversationRecord[] = [
    {
      id: `${tenantId}-c1`,
      gym_id: tenantId,
      member_id: members[3]!.id,
      phone_e164: members[3]!.phone_e164 ?? "+919611255018",
      display_name: members[3]!.full_name,
      unread_count: 1,
      last_message_at: now,
      customer_window_expires_at: windowOpen,
    },
    {
      id: `${tenantId}-c2`,
      gym_id: tenantId,
      member_id: members[0]!.id,
      phone_e164: members[0]!.phone_e164 ?? "+919820141209",
      display_name: members[0]!.full_name,
      unread_count: 0,
      last_message_at: now,
      customer_window_expires_at: null, // 24h window closed -> template only!
    },
    {
      id: `${tenantId}-c3`,
      gym_id: tenantId,
      member_id: null,
      phone_e164: "+919811199222",
      display_name: "+919811199222 (Unknown)",
      unread_count: 1,
      last_message_at: now,
      customer_window_expires_at: windowOpen,
    },
  ];

  const messages: WhatsAppMessageRecord[] = [
    {
      id: `${tenantId}-msg1`,
      gym_id: tenantId,
      conversation_id: conversations[0]!.id,
      member_id: members[3]!.id,
      direction: "inbound",
      message_type: "text",
      body_text: "Hi, can I renew my monthly plan this Friday?",
      template_name: null,
      status: "received",
      error_message: null,
      is_simulated: true,
      created_at: now,
    },
    {
      id: `${tenantId}-msg2`,
      gym_id: tenantId,
      conversation_id: conversations[1]!.id,
      member_id: members[0]!.id,
      direction: "outbound",
      message_type: "template",
      body_text: "Hi Aarav, your membership expires on 02 Dec 2026. Please contact us to renew.",
      template_name: "gym_upcoming_renewal_en",
      status: "read",
      error_message: null,
      is_simulated: true,
      created_at: now,
    },
    {
      id: `${tenantId}-msg3`,
      gym_id: tenantId,
      conversation_id: conversations[2]!.id,
      member_id: null,
      direction: "inbound",
      message_type: "text",
      body_text: "Hello, what are your morning gym timings?",
      template_name: null,
      status: "received",
      error_message: null,
      is_simulated: true,
      created_at: now,
    },
  ];

  return {
    automationSettings,
    messageTemplates,
    reminderRules,
    reminderJobs,
    conversations,
    messages,
  };
}

export function getDemoAutomationWorkspace(tenantId: string) {
  const store = readStore(tenantId);
  if (!store.automationSettings) {
    Object.assign(store, createDefaultAutomation(tenantId, store.members));
    writeStore(tenantId, store);
  }
  const jobs = (store.reminderJobs ?? []).map((j) => ({
    ...j,
    member_name: store.members.find((m) => m.id === j.member_id)?.full_name ?? "Member",
    rule_name: store.reminderRules?.find((r) => r.id === j.rule_id)?.name ?? "Rule",
  }));
  return {
    settings: store.automationSettings!,
    rules: store.reminderRules ?? [],
    templates: store.messageTemplates ?? [],
    jobs,
  };
}

export function updateDemoAutomationSettings(
  tenantId: string,
  patch: Partial<GymAutomationSettings>
) {
  const store = readStore(tenantId);
  if (!store.automationSettings) {
    Object.assign(store, createDefaultAutomation(tenantId, store.members));
  }
  store.automationSettings = { ...store.automationSettings!, ...patch };
  writeStore(tenantId, store);
}

export function toggleDemoReminderRule(tenantId: string, ruleId: string, isEnabled: boolean) {
  const store = readStore(tenantId);
  store.reminderRules = (store.reminderRules ?? []).map((r) =>
    r.id === ruleId ? { ...r, is_enabled: isEnabled } : r
  );
  writeStore(tenantId, store);
}

export function retryDemoReminderJob(tenantId: string, jobId: string) {
  const store = readStore(tenantId);
  store.reminderJobs = (store.reminderJobs ?? []).map((j) =>
    j.id === jobId
      ? { ...j, status: "sent", skip_or_fail_reason: null, sent_at: new Date().toISOString() }
      : j
  );
  writeStore(tenantId, store);
}

export function updateDemoMemberConsent(
  tenantId: string,
  memberId: string,
  optIn: boolean
) {
  const store = readStore(tenantId);
  store.members = store.members.map((m) =>
    m.id === memberId ? { ...m, whatsapp_opt_in: optIn } : m
  );
  writeStore(tenantId, store);
}

export function getDemoInboxWorkspace(tenantId: string) {
  const store = readStore(tenantId);
  if (!store.conversations) {
    Object.assign(store, createDefaultAutomation(tenantId, store.members));
    writeStore(tenantId, store);
  }
  const conversations = (store.conversations ?? []).map((c) => {
    const m = c.member_id ? store.members.find((x) => x.id === c.member_id) : null;
    return {
      ...c,
      whatsapp_opt_in: m?.whatsapp_opt_in ?? false,
    };
  });
  return {
    conversations,
    messages: store.messages ?? [],
    templates: store.messageTemplates ?? [],
  };
}

export function sendDemoWhatsAppMessage(
  tenantId: string,
  input: { conversationId: string; bodyText: string; messageType: "text" | "template"; templateName?: string }
) {
  const store = readStore(tenantId);
  const conv = (store.conversations ?? []).find((c) => c.id === input.conversationId);
  if (!conv) return;
  store.messages = store.messages ?? [];
  store.messages.push({
    id: `${tenantId}-msg-${crypto.randomUUID().slice(0, 8)}`,
    gym_id: tenantId,
    conversation_id: conv.id,
    member_id: conv.member_id,
    direction: "outbound",
    message_type: input.messageType,
    body_text: input.bodyText,
    template_name: input.templateName ?? null,
    status: "delivered",
    error_message: null,
    is_simulated: true,
    created_at: new Date().toISOString(),
  });
  conv.unread_count = 0;
  conv.last_message_at = new Date().toISOString();
  writeStore(tenantId, store);
}

export { escapeCsvCell };
