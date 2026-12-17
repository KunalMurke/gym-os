import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const META_WHATSAPP_TOKEN = Deno.env.get("META_WHATSAPP_TOKEN") ?? "";
const META_GRAPH_API_VERSION = Deno.env.get("META_GRAPH_API_VERSION") ?? "v21.0";

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!SUPABASE_SERVICE_ROLE_KEY || authHeader !== `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  const { data: settingsRows } = await admin
    .from("gym_settings")
    .select("gym_id, automation_enabled, whatsapp_live_sending_enabled")
    .eq("automation_enabled", true);

  let processed = 0;

  for (const cfg of settingsRows ?? []) {
    if (!cfg.whatsapp_live_sending_enabled || !META_WHATSAPP_TOKEN) {
      continue;
    }

    const { data: gym } = await admin
      .from("gyms")
      .select("id, name, whatsapp_phone_number_id")
      .eq("id", cfg.gym_id)
      .single();

    if (!gym?.whatsapp_phone_number_id) continue;

    const { data: jobs } = await admin.rpc("claim_due_reminder_jobs", {
      p_gym_id: cfg.gym_id,
      p_limit: 20,
    });

    for (const job of jobs ?? []) {
      const { data: member } = await admin
        .from("members")
        .select("id, full_name, phone_e164, whatsapp_opt_in, whatsapp_opted_out_at, record_verification_status, is_archived")
        .eq("id", job.member_id)
        .single();

      if (
        !member ||
        member.is_archived ||
        !member.phone_e164 ||
        !member.whatsapp_opt_in ||
        member.whatsapp_opted_out_at ||
        member.record_verification_status !== "verified"
      ) {
        await admin
          .from("reminder_jobs")
          .update({ status: "skipped", skip_or_fail_reason: "Failed pre-send eligibility check" })
          .eq("id", job.id);
        continue;
      }

      const { data: rule } = await admin
        .from("reminder_rules")
        .select("template_id, message_templates(meta_template_name, approval_status, language)")
        .eq("id", job.rule_id)
        .single();

      const tpl = (rule as unknown as {
        message_templates?: { meta_template_name: string | null; approval_status: string; language: string } | null;
      })?.message_templates;

      if (!tpl || tpl.approval_status !== "approved" || !tpl.meta_template_name) {
        await admin
          .from("reminder_jobs")
          .update({ status: "skipped", skip_or_fail_reason: "Template not approved by Meta" })
          .eq("id", job.id);
        continue;
      }

      try {
        const res = await fetch(
          `https://graph.facebook.com/${META_GRAPH_API_VERSION}/${gym.whatsapp_phone_number_id}/messages`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${META_WHATSAPP_TOKEN}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              to: member.phone_e164.replace("+", ""),
              type: "template",
              template: {
                name: tpl.meta_template_name,
                language: { code: tpl.language || "en" },
              },
            }),
          }
        );

        if (!res.ok) {
          const errText = await res.text();
          const canRetry = job.attempts < job.max_attempts;
          await admin
            .from("reminder_jobs")
            .update({
              status: canRetry ? "queued" : "failed",
              skip_or_fail_reason: errText.slice(0, 200),
              next_retry_at: canRetry
                ? new Date(Date.now() + job.attempts * 15 * 60 * 1000).toISOString()
                : null,
            })
            .eq("id", job.id);
        } else {
          const json = (await res.json()) as { messages?: Array<{ id?: string }> };
          await admin
            .from("reminder_jobs")
            .update({
              status: "sent",
              sent_at: new Date().toISOString(),
              wa_message_id: json.messages?.[0]?.id ?? null,
            })
            .eq("id", job.id);
        }
        processed++;
      } catch (err) {
        // Conservative timeout handling: do not blindly resend
        await admin
          .from("reminder_jobs")
          .update({
            status: "failed",
            skip_or_fail_reason: err instanceof Error ? err.message : "Network timeout",
          })
          .eq("id", job.id);
      }
    }
  }

  return new Response(JSON.stringify({ ok: true, processed }), { status: 200 });
});
