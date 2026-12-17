import {
  getDemoInboxWorkspace,
  sendDemoWhatsAppMessage,
} from "@/features/members/demoStore";
import type { MembersRepositoryContext } from "@/features/members/membersRepository";
import { supabase } from "@/lib/supabase";
import type {
  MessageTemplateRecord,
  WhatsAppConversationRecord,
  WhatsAppMessageRecord,
} from "@/features/automations/types";

export async function fetchInboxWorkspace(
  ctx: MembersRepositoryContext
): Promise<{
  conversations: WhatsAppConversationRecord[];
  messages: WhatsAppMessageRecord[];
  templates: MessageTemplateRecord[];
  error: string | null;
}> {
  if (!ctx.isLive) {
    return { ...getDemoInboxWorkspace(ctx.gymId), error: null };
  }
  if (!supabase || !ctx.gymId) {
    return { conversations: [], messages: [], templates: [], error: "Not configured" };
  }

  const [convRes, msgRes, tplRes] = await Promise.all([
    supabase
      .from("whatsapp_conversations")
      .select("*")
      .eq("gym_id", ctx.gymId)
      .order("last_message_at", { ascending: false }),
    supabase
      .from("whatsapp_messages")
      .select("*")
      .eq("gym_id", ctx.gymId)
      .order("created_at", { ascending: true })
      .limit(200),
    supabase.from("message_templates").select("*").eq("gym_id", ctx.gymId),
  ]);

  if (convRes.error) {
    return { conversations: [], messages: [], templates: [], error: convRes.error.message };
  }

  return {
    conversations: (convRes.data ?? []) as WhatsAppConversationRecord[],
    messages: (msgRes.data ?? []) as WhatsAppMessageRecord[],
    templates: (tplRes.data ?? []) as MessageTemplateRecord[],
    error: null,
  };
}

export async function sendWhatsAppReply(
  ctx: MembersRepositoryContext,
  input: {
    conversationId: string;
    bodyText: string;
    messageType: "text" | "template";
    templateName?: string;
  }
): Promise<{ error: string | null }> {
  if (!ctx.isLive) {
    sendDemoWhatsAppMessage(ctx.gymId, input);
    return { error: null };
  }
  return {
    error:
      "Live Meta WhatsApp sending is disabled until Meta credentials and approved templates are configured.",
  };
}
