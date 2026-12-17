import type { GymRole, PermissionKey } from "../app/authContext";

export const ROLE_DEFAULT_PERMISSIONS: Record<GymRole, PermissionKey[]> = {
  owner: [
    "view_members",
    "manage_members",
    "view_memberships",
    "manage_memberships",
    "record_payments",
    "approve_payments",
    "view_financials",
    "view_inbox",
    "send_whatsapp",
    "send_non_financial_whatsapp",
    "view_reports",
    "manage_staff",
    "manage_settings",
    "view_assigned_members",
  ],
  manager: [
    "view_members",
    "manage_members",
    "view_memberships",
    "manage_memberships",
    "record_payments",
    "view_inbox",
    "send_whatsapp",
    "view_reports",
  ],
  trainer: ["view_assigned_members", "send_non_financial_whatsapp"],
};

export function resolveGymPermission(
  role: GymRole | null | undefined,
  overrides: Record<string, boolean> | null | undefined,
  permission: PermissionKey,
): boolean {
  if (!role) return false;
  if (role === "owner") return true;
  // Trainers NEVER get financial permissions regardless of overrides
  if (
    role === "trainer" &&
    (permission === "record_payments" ||
      permission === "allow_direct_payment_confirmation" ||
      permission === "approve_payments" ||
      permission === "view_financials" ||
      permission === "view_reports")
  ) {
    return false;
  }
  if (overrides && typeof overrides[permission] === "boolean") {
    return overrides[permission];
  }
  return ROLE_DEFAULT_PERMISSIONS[role].includes(permission);
}
