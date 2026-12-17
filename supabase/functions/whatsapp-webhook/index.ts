import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const META_WEBHOOK_VERIFY_TOKEN = Deno.env.get("META_WEBHOOK_VERIFY_TOKEN") ?? "";
const META_APP_SECRET = Deno.env.get("META_APP_SECRET") ?? "";

const OPT_OUT_KEYWORDS = new Set(["STOP", "UNSUBSCRIBE", "OPT OUT", "OPTOUT", "CANCEL"]);

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyMetaSignature(rawBody: string, headerSig: string | null): Promise<boolean> {
  if (!META_APP_SECRET || !headerSig || !headerSig.startsWith("sha256=")) {
    return false;
  }
  const expectedHex = headerSig.slice(7).toLowerCase();
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(META_APP_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  const actualHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return timingSafeEqualHex(actualHex, expectedHex);
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);

  // Meta Webhook Verification Challenge
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");
    if (mode === "subscribe" && META_WEBHOOK_VERIFY_TOKEN && token === META_WEBHOOK_VERIFY_TOKEN) {
      return new Response(challenge ?? "", { status: 200 });
    }
    return new Response("Forbidden", { status: 403 });
  }

  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const rawBody = await req.text();
  const sigValid = await verifyMetaSignature(rawBody, req.headers.get("X-Hub-Signature-256"));
  if (!sigValid) {
    return new Response(JSON.stringify({ error: "Invalid signature" }), { status: 401 });
  }

  const payload = JSON.parse(rawBody) as {
    entry?: Array<{
      id?: string;
      changes?: Array<{
        value?: {
          metadata?: { phone_number_id?: string };
          messages?: Array<{
            id: string;
            from: string;
            timestamp: string;
            type: string;
            text?: { body?: string };
          }>;
          statuses?: Array<{
            id: string;
            status: string;
            errors?: Array<{ message?: string }>;
          }>;
        };
      }>;
    }>;
  };

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneNumberId = value?.metadata?.phone_number_id;
      if (!phoneNumberId) continue;

      const { data: gym } = await admin
        .from("gyms")
        .select("id")
        .eq("whatsapp_phone_number_id", phoneNumberId)
        .maybeSingle();

      const gymId = gym?.id ?? null;

      // Inbound messages
      for (const msg of value?.messages ?? []) {
        const { error: dupErr } = await admin.from("webhook_events").insert({
          provider: "meta_whatsapp",
          provider_event_id: `msg:${msg.id}`,
          gym_id: gymId,
          signature_verified: true,
          payload_json: msg,
          processing_status: gymId ? "processed" : "ignored",
        });
        if (dupErr || !gymId) continue;

        const phoneE164 = msg.from.startsWith("+") ? msg.from : `+${msg.from}`;
        const bodyText = msg.text?.body?.trim() ?? `[${msg.type}]`;

        // Match unique member if present (never auto-create or auto-merge)
        const { data: matchedMembers } = await admin
          .from("members")
          .select("id, full_name")
          .eq("gym_id", gymId)
          .eq("phone_e164", phoneE164)
          .eq("is_archived", false)
          .limit(2);

        const matchedMember =
          matchedMembers && matchedMembers.length === 1 ? matchedMembers[0] : null;

        const windowExpires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        const { data: conv } = await admin
          .from("whatsapp_conversations")
          .upsert(
            {
              gym_id: gymId,
              member_id: matchedMember?.id ?? null,
              phone_e164: phoneE164,
              display_name: matchedMember?.full_name ?? phoneE164,
              last_message_at: new Date().toISOString(),
              customer_window_expires_at: windowExpires,
            },
            { onConflict: "gym_id,phone_e164" }
          )
          .select("id, unread_count")
          .single();

        if (conv) {
          await admin
            .from("whatsapp_conversations")
            .update({ unread_count: (conv.unread_count ?? 0) + 1 })
            .eq("id", conv.id);

          await admin.from("whatsapp_messages").insert({
            gym_id: gymId,
            conversation_id: conv.id,
            member_id: matchedMember?.id ?? null,
            direction: "inbound",
            message_type: "text",
            body_text: bodyText,
            wa_message_id: msg.id,
            status: "received",
            is_simulated: false,
          });
        }

        if (matchedMember && OPT_OUT_KEYWORDS.has(bodyText.toUpperCase())) {
          await admin
            .from("members")
            .update({ whatsapp_opt_in: false, whatsapp_opted_out_at: new Date().toISOString() })
            .eq("id", matchedMember.id)
            .eq("gym_id", gymId);
        }
      }

      // Delivery status updates
      for (const st of value?.statuses ?? []) {
        const mappedStatus =
          st.status === "sent" || st.status === "delivered" || st.status === "read" || st.status === "failed"
            ? st.status
            : null;
        if (!mappedStatus) continue;

        await admin
          .from("whatsapp_messages")
          .update({
            status: mappedStatus,
            error_message: st.errors?.[0]?.message ?? null,
          })
          .eq("wa_message_id", st.id);
      }
    }
  }

  return new Response(JSON.stringify({ ok: true }), { status: 200 });
});
