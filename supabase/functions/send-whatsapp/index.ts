import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const metaToken = Deno.env.get("META_WHATSAPP_ACCESS_TOKEN");
    const authHeader = req.headers.get("Authorization") ?? "";

    const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const {
      data: { user: caller },
      error: callerError,
    } = await userClient.auth.getUser();
    if (callerError || !caller) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { gymId, memberId, templateKey, isFinancial } = await req.json();
    if (!gymId || !memberId || !templateKey) {
      return new Response(JSON.stringify({ error: "Missing required fields" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: canFull } = await userClient.rpc("has_gym_permission", {
      p_gym_id: gymId,
      p_permission: "send_whatsapp",
    });
    const { data: canNonFin } = await userClient.rpc("has_gym_permission", {
      p_gym_id: gymId,
      p_permission: "send_non_financial_whatsapp",
    });

    if (!canFull && !(canNonFin && !isFinancial)) {
      return new Response(
        JSON.stringify({ error: "Forbidden: Insufficient messaging permissions" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: member } = await adminClient
      .from("members")
      .select("id, full_name, phone_e164, whatsapp_opt_in")
      .eq("id", memberId)
      .eq("gym_id", gymId)
      .maybeSingle();

    if (!member || !member.whatsapp_opt_in || !member.phone_e164) {
      return new Response(
        JSON.stringify({
          sent: false,
          reason: "Member has not opted in to WhatsApp or has no phone number.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!metaToken) {
      return new Response(
        JSON.stringify({
          sent: false,
          pendingExternalConfig: true,
          reason:
            "Meta Cloud API credentials are not configured. Use manual WhatsApp or configure Meta Cloud API.",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        sent: false,
        pendingExternalConfig: true,
        reason: "External customer messaging is disabled in development mode.",
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
