export interface GymAutomationSettings {
  gym_id: string;
  automation_enabled: boolean;
  reminder_send_hour_ist: number;
  max_reminders_per_member_per_week: number;
  whatsapp_live_sending_enabled: boolean;
}

export interface MessageTemplateRecord {
  id: string;
  gym_id: string;
  template_key: string;
  name: string;
  category: string;
  language: string;
  body_text: string;
  meta_template_name: string | null;
  approval_status: "draft" | "submitted" | "approved" | "rejected";
}

export interface ReminderRuleRecord {
  id: string;
  gym_id: string;
  rule_key: string;
  name: string;
  trigger_type: "pre_expiry" | "expiry_today" | "post_expiry" | "payment_due" | "partial_due";
  offset_days: number;
  is_enabled: boolean;
  template_id: string | null;
}

export interface ReminderJobRecord {
  id: string;
  gym_id: string;
  rule_id: string;
  member_id: string;
  membership_id: string | null;
  obligation_id: string | null;
  scheduled_for: string;
  status: "queued" | "claimed" | "sent" | "skipped" | "failed" | "cancelled";
  skip_or_fail_reason: string | null;
  attempts: number;
  max_attempts: number;
  sent_at: string | null;
  member_name?: string;
  rule_name?: string;
}

export interface WhatsAppConversationRecord {
  id: string;
  gym_id: string;
  member_id: string | null;
  phone_e164: string;
  display_name: string | null;
  unread_count: number;
  last_message_at: string | null;
  customer_window_expires_at: string | null;
  whatsapp_opt_in?: boolean;
  whatsapp_opted_out?: boolean;
}

export interface WhatsAppMessageRecord {
  id: string;
  gym_id: string;
  conversation_id: string;
  member_id: string | null;
  direction: "inbound" | "outbound";
  message_type: "text" | "template";
  body_text: string;
  template_name: string | null;
  status: "queued" | "sent" | "delivered" | "read" | "failed" | "received";
  error_message: string | null;
  is_simulated: boolean;
  created_at: string;
}
