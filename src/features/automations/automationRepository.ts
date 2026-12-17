import {
  getDemoAutomationWorkspace,
  retryDemoReminderJob,
  toggleDemoReminderRule,
  updateDemoAutomationSettings,
  updateDemoMemberConsent,
} from "@/features/members/demoStore";
import type { MembersRepositoryContext } from "@/features/members/membersRepository";
import { supabase } from "@/lib/supabase";
import type {
  GymAutomationSettings,
  MessageTemplateRecord,
  ReminderJobRecord,
  ReminderRuleRecord,
} from "./types";

export async function fetchAutomationWorkspace(
  ctx: MembersRepositoryContext
): Promise<{
  settings: GymAutomationSettings | null;
  rules: ReminderRuleRecord[];
  templates: MessageTemplateRecord[];
  jobs: ReminderJobRecord[];
  error: string | null;
}> {
  if (!ctx.isLive) {
    return { ...getDemoAutomationWorkspace(ctx.gymId), error: null };
  }
  if (!supabase || !ctx.gymId) {
    return { settings: null, rules: [], templates: [], jobs: [], error: "Not configured" };
  }

  await supabase.rpc("seed_default_gym_automation", { p_gym_id: ctx.gymId });

  const [setRes, rulesRes, tplRes, jobsRes] = await Promise.all([
    supabase
      .from("gym_settings")
      .select("gym_id, automation_enabled, reminder_send_hour_ist, max_reminders_per_member_per_week, whatsapp_live_sending_enabled")
      .eq("gym_id", ctx.gymId)
      .single(),
    supabase.from("reminder_rules").select("*").eq("gym_id", ctx.gymId).order("offset_days"),
    supabase.from("message_templates").select("*").eq("gym_id", ctx.gymId).order("name"),
    supabase
      .from("reminder_jobs")
      .select("*")
      .eq("gym_id", ctx.gymId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  if (setRes.error) {
    return { settings: null, rules: [], templates: [], jobs: [], error: setRes.error.message };
  }

  return {
    settings: setRes.data as GymAutomationSettings,
    rules: (rulesRes.data ?? []) as ReminderRuleRecord[],
    templates: (tplRes.data ?? []) as MessageTemplateRecord[],
    jobs: (jobsRes.data ?? []) as ReminderJobRecord[],
    error: null,
  };
}

export async function saveAutomationSettings(
  ctx: MembersRepositoryContext,
  patch: Partial<GymAutomationSettings>
): Promise<void> {
  if (!ctx.isLive) {
    updateDemoAutomationSettings(ctx.gymId, patch);
    return;
  }
  if (!supabase) return;
  await supabase.from("gym_settings").update(patch).eq("gym_id", ctx.gymId);
}

export async function setReminderRuleEnabled(
  ctx: MembersRepositoryContext,
  ruleId: string,
  isEnabled: boolean
): Promise<void> {
  if (!ctx.isLive) {
    toggleDemoReminderRule(ctx.gymId, ruleId, isEnabled);
    return;
  }
  if (!supabase) return;
  await supabase
    .from("reminder_rules")
    .update({ is_enabled: isEnabled })
    .eq("id", ruleId)
    .eq("gym_id", ctx.gymId);
}

export async function retryFailedReminderJob(
  ctx: MembersRepositoryContext,
  jobId: string
): Promise<void> {
  if (!ctx.isLive) {
    retryDemoReminderJob(ctx.gymId, jobId);
    return;
  }
  if (!supabase) return;
  await supabase
    .from("reminder_jobs")
    .update({ status: "queued", skip_or_fail_reason: null })
    .eq("id", jobId)
    .eq("gym_id", ctx.gymId);
}

export async function setMemberWhatsAppConsent(
  ctx: MembersRepositoryContext,
  memberId: string,
  optIn: boolean
): Promise<void> {
  if (!ctx.isLive) {
    updateDemoMemberConsent(ctx.gymId, memberId, optIn);
    return;
  }
  if (!supabase) return;
  await supabase.rpc("update_member_whatsapp_consent", {
    p_gym_id: ctx.gymId,
    p_member_id: memberId,
    p_opt_in: optIn,
    p_source: "owner_manual",
  });
}
