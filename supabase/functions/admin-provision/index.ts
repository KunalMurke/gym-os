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

    const body = await req.json();
    const action = body.action as string;

    if (action === "list_gyms_with_owners") {
      const { data: adminRow } = await adminClient
        .from("platform_admins")
        .select("id")
        .eq("auth_user_id", caller.id)
        .eq("is_active", true)
        .maybeSingle();

      if (!adminRow) {
        return new Response(JSON.stringify({ error: "Forbidden: Super Admin required" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const [{ data: gyms }, { data: owners }] = await Promise.all([
        adminClient
          .from("gyms")
          .select("id, name, slug, location_label, status, suspended_reason, created_at")
          .order("created_at", { ascending: false }),
        adminClient
          .from("gym_users")
          .select("gym_id, display_name, invited_email, invitation_status, is_active")
          .eq("role", "owner"),
      ]);

      const ownerByGym = Object.fromEntries((owners ?? []).map((o) => [o.gym_id, o]));
      const enriched = (gyms ?? []).map((g) => ({
        ...g,
        owner: ownerByGym[g.id] ?? null,
      }));

      return new Response(JSON.stringify({ gyms: enriched }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "resend_owner_invite") {
      const { data: adminRow } = await adminClient
        .from("platform_admins")
        .select("id")
        .eq("auth_user_id", caller.id)
        .eq("is_active", true)
        .maybeSingle();

      if (!adminRow) {
        return new Response(JSON.stringify({ error: "Forbidden: Super Admin required" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { gymId, ownerEmail, ownerName, redirectTo } = body;
      if (!gymId || !ownerEmail) {
        return new Response(JSON.stringify({ error: "Missing gymId or ownerEmail" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const cleanEmail = String(ownerEmail).trim().toLowerCase();
      const { data: inviteData, error: inviteErr } =
        await adminClient.auth.admin.inviteUserByEmail(cleanEmail, {
          redirectTo,
          data: { full_name: ownerName ? String(ownerName).trim() : cleanEmail },
        });

      if (inviteErr || !inviteData.user) {
        const msg = inviteErr?.message ?? "";
        if (msg.toLowerCase().includes("already") && msg.toLowerCase().includes("registered")) {
          const { error: otpErr } = await adminClient.auth.signInWithOtp({
            email: cleanEmail,
            options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
          });
          if (otpErr) {
            return new Response(
              JSON.stringify({ error: otpErr.message }),
              { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
            );
          }
          return new Response(
            JSON.stringify({ ok: true, mode: "activation_email_sent" }),
            { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({ error: msg || "Failed to send owner invitation" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      await adminClient.from("gym_users").upsert(
        {
          gym_id: gymId,
          auth_user_id: inviteData.user.id,
          role: "owner",
          display_name: ownerName ? String(ownerName).trim() : cleanEmail,
          invited_email: cleanEmail,
          invited_by: caller.id,
          invitation_status: "accepted",
          is_active: true,
        },
        { onConflict: "gym_id,auth_user_id" }
      );

      return new Response(
        JSON.stringify({
          sent: true,
          owner: {
            gym_id: gymId,
            display_name: ownerName ? String(ownerName).trim() : cleanEmail,
            invited_email: cleanEmail,
            invitation_status: "accepted",
            is_active: true,
          },
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (action === "create_gym_and_invite_owner") {
      const { data: adminRow } = await adminClient
        .from("platform_admins")
        .select("id")
        .eq("auth_user_id", caller.id)
        .eq("is_active", true)
        .maybeSingle();

      if (!adminRow) {
        return new Response(JSON.stringify({ error: "Forbidden: Super Admin required" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { gymName, gymSlug, locationLabel, ownerEmail, ownerName, redirectTo } = body;
      if (!gymName || !gymSlug || !ownerEmail) {
        return new Response(JSON.stringify({ error: "Missing required fields" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: gym, error: gymErr } = await adminClient
        .from("gyms")
        .insert({
          name: String(gymName).trim(),
          slug: String(gymSlug).trim().toLowerCase().replace(/[^a-z0-9-]/g, "-"),
          location_label: locationLabel ? String(locationLabel).trim() : null,
          status: "active",
        })
        .select("id, name, slug, location_label, status, created_at")
        .single();

      if (gymErr || !gym) {
        return new Response(JSON.stringify({ error: gymErr?.message ?? "Failed to create gym" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      await adminClient.from("gym_settings").insert({ gym_id: gym.id });

      const { data: inviteData, error: inviteErr } =
        await adminClient.auth.admin.inviteUserByEmail(String(ownerEmail).trim(), {
          redirectTo,
          data: { full_name: ownerName ?? ownerEmail },
        });

      if (inviteErr || !inviteData.user) {
        return new Response(
          JSON.stringify({
            gym,
            warning: inviteErr?.message ?? "Gym created, but owner email invite failed.",
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      await adminClient.from("gym_users").insert({
        gym_id: gym.id,
        auth_user_id: inviteData.user.id,
        role: "owner",
        display_name: ownerName ? String(ownerName).trim() : String(ownerEmail).trim(),
        invited_email: String(ownerEmail).trim(),
        invited_by: caller.id,
        invitation_status: "accepted",
        is_active: true,
      });

      return new Response(JSON.stringify({ gym, invitedUserId: inviteData.user.id }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "invite_staff" || action === "resend_invite") {
      const { gymId, email, displayName, role, permissions, redirectTo } = body;
      if (!gymId || !email) {
        return new Response(JSON.stringify({ error: "Missing gymId or email" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: ownerRow } = await adminClient
        .from("gym_users")
        .select("id")
        .eq("gym_id", gymId)
        .eq("auth_user_id", caller.id)
        .eq("role", "owner")
        .eq("is_active", true)
        .maybeSingle();

      if (!ownerRow) {
        return new Response(JSON.stringify({ error: "Forbidden: Owner access required" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const targetRole = role === "trainer" ? "trainer" : "manager";
      const { data: inviteData, error: inviteErr } =
        await adminClient.auth.admin.inviteUserByEmail(String(email).trim(), {
          redirectTo,
          data: { full_name: displayName ?? email },
        });

      if (inviteErr || !inviteData.user) {
        return new Response(
          JSON.stringify({ error: inviteErr?.message ?? "Failed to send staff invite" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (action === "invite_staff") {
        const { data: staffRow, error: staffErr } = await adminClient
          .from("gym_users")
          .upsert(
            {
              gym_id: gymId,
              auth_user_id: inviteData.user.id,
              role: targetRole,
              display_name: displayName ? String(displayName).trim() : String(email).trim(),
              invited_email: String(email).trim(),
              invited_by: caller.id,
              invitation_status: "accepted",
              permissions: permissions ?? {},
              is_active: true,
            },
            { onConflict: "gym_id,auth_user_id" }
          )
          .select("id, display_name, invited_email, role, is_active, invitation_status, permissions")
          .single();

        if (staffErr) {
          return new Response(JSON.stringify({ error: staffErr.message }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ staff: staffRow }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ resent: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Unknown action" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
