import { supabase } from "./supabase";

export function requireSupabase() {
  if (!supabase) throw new Error("Supabase client is not configured.");
  return supabase;
}

export type SupportGrantStatus =
  | "pending"
  | "active"
  | "rejected"
  | "denied"
  | "cancelled"
  | "expired"
  | "revoked"
  | "closed";

export interface SupportModuleDef {
  id: string;
  label: string;
  route: string;
  description: string;
}

export const SUPPORT_MODULES: SupportModuleDef[] = [
  { id: "dashboard", label: "Dashboard", route: "/dashboard", description: "Gym KPIs & overview" },
  { id: "members", label: "Members", route: "/members", description: "Member directory & history" },
  { id: "plans", label: "Plans", route: "/plans", description: "Membership plans" },
  { id: "payments", label: "Payments", route: "/payments", description: "Ledger & pending dues" },
  { id: "renewals", label: "Renewals", route: "/renewals", description: "Upcoming & overdue renewals" },
  { id: "staff", label: "Staff", route: "/staff", description: "Staff roles & permissions" },
  { id: "pt", label: "Personal Training", route: "/personal-training", description: "PT packages, sessions & commissions" },
  { id: "reports", label: "Reports", route: "/reports", description: "Revenue & expense reports" },
  { id: "settings", label: "Settings", route: "/settings", description: "Non-sensitive gym config & reminders" },
];

export const SUPPORT_DURATIONS = [
  { minutes: 30, label: "30 minutes" },
  { minutes: 60, label: "1 hour" },
  { minutes: 240, label: "4 hours" },
  { minutes: 720, label: "12 hours" },
  { minutes: 1440, label: "24 hours" },
];

export interface SupportAccessGrant {
  id: string;
  gym_id: string;
  requested_by: string;
  approved_by: string | null;
  reason: string;
  status: SupportGrantStatus;
  requested_scope: string[];
  approved_scope: string[] | null;
  requested_duration_minutes: number;
  approved_duration_minutes: number | null;
  expires_at: string | null;
  approved_at: string | null;
  rejected_at: string | null;
  cancelled_at: string | null;
  closed_at: string | null;
  revoked_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
  gyms?: { name: string; slug: string } | null;
}

export interface SupportAuditLog {
  id: string;
  grant_id: string;
  gym_id: string;
  actor_id: string;
  actor_role: "super_admin" | "owner" | "system";
  event_type: string;
  module_scope: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export async function requestSupportAccess(
  gymId: string,
  reason: string,
  scope: string[],
  durationMinutes: number
): Promise<SupportAccessGrant> {
  const client = requireSupabase();
  const { data, error } = await client.rpc("request_support_access", {
    p_gym_id: gymId,
    p_reason: reason,
    p_scope: scope,
    p_duration_minutes: durationMinutes,
  });
  if (error) throw new Error(error.message);
  return data as SupportAccessGrant;
}

export async function cancelSupportRequest(grantId: string): Promise<SupportAccessGrant> {
  const client = requireSupabase();
  const { data, error } = await client.rpc("cancel_support_request", {
    p_grant_id: grantId,
  });
  if (error) throw new Error(error.message);
  return data as SupportAccessGrant;
}

export async function reviewSupportRequest(
  grantId: string,
  decision: "approve" | "reject",
  approvedScope?: string[],
  approvedDurationMinutes?: number,
  rejectionReason?: string
): Promise<SupportAccessGrant> {
  const client = requireSupabase();
  const { data, error } = await client.rpc("review_support_request", {
    p_grant_id: grantId,
    p_decision: decision,
    p_approved_scope: approvedScope ?? null,
    p_approved_duration_minutes: approvedDurationMinutes ?? null,
    p_rejection_reason: rejectionReason ?? null,
  });
  if (error) throw new Error(error.message);
  return data as SupportAccessGrant;
}

export async function revokeSupportAccess(grantId: string): Promise<SupportAccessGrant> {
  const client = requireSupabase();
  const { data, error } = await client.rpc("revoke_support_access", {
    p_grant_id: grantId,
  });
  if (error) throw new Error(error.message);
  return data as SupportAccessGrant;
}

export async function closeSupportAccess(grantId: string): Promise<SupportAccessGrant> {
  const client = requireSupabase();
  const { data, error } = await client.rpc("close_support_access", {
    p_grant_id: grantId,
  });
  if (error) throw new Error(error.message);
  return data as SupportAccessGrant;
}

export async function logSupportSessionEvent(
  grantId: string,
  eventType: "entered" | "module_accessed" | "exited",
  moduleScope?: string
): Promise<void> {
  if (!supabase) return;
  await supabase.rpc("log_support_session_event", {
    p_grant_id: grantId,
    p_event_type: eventType,
    p_module_scope: moduleScope ?? null,
  });
}

export function isGrantCurrentlyActive(grant: SupportAccessGrant | null | undefined): boolean {
  if (!grant) return false;
  if (grant.status !== "active") return false;
  if (grant.revoked_at || grant.closed_at) return false;
  if (!grant.expires_at) return false;
  return new Date(grant.expires_at).getTime() > Date.now();
}
