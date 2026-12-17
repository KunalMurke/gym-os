import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RAZORPAY_KEY_ID = Deno.env.get("RAZORPAY_KEY_ID") ?? "";
const RAZORPAY_KEY_SECRET = Deno.env.get("RAZORPAY_KEY_SECRET") ?? "";

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Missing authorization" }), { status: 401 });
  }

  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  }

  const { gym_id, membership_id } = (await req.json()) as {
    gym_id?: string;
    membership_id?: string;
  };
  if (!gym_id || !membership_id) {
    return new Response(JSON.stringify({ error: "gym_id and membership_id are required" }), { status: 400 });
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  const { data: ownerRow } = await admin
    .from("gym_users")
    .select("id")
    .eq("gym_id", gym_id)
    .eq("auth_user_id", userData.user.id)
    .eq("role", "owner")
    .eq("is_active", true)
    .maybeSingle();

  if (!ownerRow) {
    return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
  }

  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    return new Response(
      JSON.stringify({ error: "Razorpay test credentials are not configured on the server." }),
      { status: 503 }
    );
  }

  const { data: ms } = await admin
    .from("memberships")
    .select("id, member_id, plan_name_snapshot, agreed_price_paise")
    .eq("id", membership_id)
    .eq("gym_id", gym_id)
    .single();

  if (!ms || ms.agreed_price_paise === null) {
    return new Response(JSON.stringify({ error: "Membership must have a known agreed price." }), { status: 400 });
  }

  // Ensure obligation exists
  await admin
    .from("payment_obligations")
    .upsert(
      {
        gym_id,
        member_id: ms.member_id,
        membership_id: ms.id,
        total_due_paise: ms.agreed_price_paise,
        amount_paid_paise: 0,
        status: "pending",
      },
      { onConflict: "membership_id", ignoreDuplicates: true }
    );

  const { data: obl } = await admin
    .from("payment_obligations")
    .select("id, balance_paise")
    .eq("membership_id", ms.id)
    .eq("gym_id", gym_id)
    .single();

  if (!obl || obl.balance_paise <= 0) {
    return new Response(JSON.stringify({ error: "No positive balance remaining." }), { status: 400 });
  }

  // Prevent duplicate active link for same obligation
  const { data: existingLink } = await admin
    .from("payment_links")
    .select("*")
    .eq("gym_id", gym_id)
    .eq("obligation_id", obl.id)
    .eq("status", "created")
    .maybeSingle();

  if (existingLink) {
    return new Response(JSON.stringify({ link: existingLink }), { status: 200 });
  }

  const { data: member } = await admin
    .from("members")
    .select("full_name, phone_e164, email")
    .eq("id", ms.member_id)
    .single();

  const authBasic = btoa(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`);
  const rzpRes = await fetch("https://api.razorpay.com/v1/payment_links", {
    method: "POST",
    headers: {
      Authorization: `Basic ${authBasic}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: obl.balance_paise,
      currency: "INR",
      description: `${ms.plan_name_snapshot} - GYM OS`,
      customer: {
        name: member?.full_name ?? "Gym Member",
        contact: member?.phone_e164 ?? undefined,
        email: member?.email ?? undefined,
      },
      notes: {
        gym_id,
        obligation_id: obl.id,
        member_id: ms.member_id,
      },
    }),
  });

  if (!rzpRes.ok) {
    const errText = await rzpRes.text();
    return new Response(JSON.stringify({ error: errText.slice(0, 200) }), { status: 502 });
  }

  const rzpJson = (await rzpRes.json()) as { id: string; short_url: string; expire_by?: number };
  const { data: storedLink, error: storeErr } = await admin
    .from("payment_links")
    .insert({
      gym_id,
      member_id: ms.member_id,
      obligation_id: obl.id,
      razorpay_link_id: rzpJson.id,
      short_url: rzpJson.short_url,
      amount_paise: obl.balance_paise,
      currency: "INR",
      status: "created",
      created_by_user_id: userData.user.id,
    })
    .select()
    .single();

  if (storeErr) {
    return new Response(JSON.stringify({ error: storeErr.message }), { status: 500 });
  }

  return new Response(JSON.stringify({ link: storedLink }), { status: 200 });
});
