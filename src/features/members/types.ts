import type { DurationUnit } from "@/lib/dates";

export type VerificationStatus = "verified" | "unverified" | "needs_review";
export type MembershipStatus =
  | "active"
  | "expired"
  | "pending_payment"
  | "cancelled";

export interface MembershipPlanRecord {
  id: string;
  gym_id: string;
  name: string;
  duration_value: number;
  duration_unit: DurationUnit;
  default_price_paise: number;
  is_archived: boolean;
  created_at: string;
}

export interface MembershipRecord {
  id: string;
  gym_id: string;
  member_id: string;
  plan_id: string | null;
  plan_name_snapshot: string;
  duration_value_snapshot: number | null;
  duration_unit_snapshot: DurationUnit | null;
  agreed_price_paise: number | null;
  price_override_reason: string | null;
  start_date: string | null;
  end_date: string | null;
  renewed_from_membership_id: string | null;
  status: MembershipStatus;
  verification_status: VerificationStatus;
  created_at: string;
}

export interface MemberRecord {
  id: string;
  gym_id: string;
  full_name: string;
  phone_e164: string | null;
  email: string | null;
  notes: string | null;
  joining_date: string | null;
  record_verification_status: VerificationStatus;
  whatsapp_opt_in: boolean;
  is_archived: boolean;
  created_at: string;
  memberships?: MembershipRecord[];
}
