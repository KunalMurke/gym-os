export type PaymentEntryType = "payment" | "refund" | "correction";
export type PaymentMethod = "cash" | "upi_direct" | "razorpay_link" | "adjustment";

export interface PaymentLinkRecord {
  id: string;
  gym_id: string;
  member_id: string;
  obligation_id: string;
  razorpay_link_id: string;
  short_url: string;
  amount_paise: number;
  status: "created" | "paid" | "expired" | "cancelled";
  created_at: string;
}

export interface PaymentObligationRecord {
  id: string;
  gym_id: string;
  member_id: string;
  membership_id: string;
  total_due_paise: number;
  amount_paid_paise: number;
  balance_paise: number;
  due_date: string | null;
  status: "pending" | "partial" | "paid" | "overdue" | "void";
}

export interface PaymentRecord {
  id: string;
  gym_id: string;
  member_id: string;
  obligation_id: string;
  receipt_number: string;
  entry_type: PaymentEntryType;
  amount_paise: number;
  method: PaymentMethod;
  upi_confirmed: boolean;
  external_reference: string | null;
  notes: string | null;
  payment_date: string;
  related_payment_id: string | null;
  reversal_reason: string | null;
  remaining_balance_after_paise: number;
  created_at: string;
  member_name?: string;
  plan_name_snapshot?: string;
  is_reversed?: boolean;
}

export interface DashboardLiveMetrics {
  netCollectionsMonthPaise: number | null;
  activeMembersCount: number;
  knownOutstandingPaise: number | null;
  expiringWeekCount: number;
  unverifiedCount: number;
  totalMembersCount: number;
}
