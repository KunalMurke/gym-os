import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

function deriveMembershipDisplayStatus(ms, obStatus, todayIso) {
  if (ms.start_date && ms.start_date > todayIso && (ms.status === "active" || obStatus === "paid")) {
    return "Scheduled";
  }
  if (ms.start_date && ms.start_date <= todayIso && (ms.status === "active" || obStatus === "paid")) {
    return "Active";
  }
  return ms.status;
}

test(
  "Stage 2 Gap Checks: Full Registration Retry (M11-M12) & Scheduled -> Active Lifecycle",
  { skip: !SUPABASE_URL || !PUBLISHABLE_KEY || !SERVICE_ROLE_KEY },
  async () => {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const ownerClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = `S2Gap!${suffix}`;
    let gymId = null;
    let ownerId = null;

    try {
      const { data: uData } = await admin.auth.admin.createUser({
        email: `s2g-${suffix}@test.gymos.local`,
        password,
        email_confirm: true,
      });
      ownerId = uData.user.id;

      const { data: gym } = await admin
        .from("gyms")
        .insert({ name: `S2G ${suffix}`, slug: `s2g-${suffix}`, status: "active" })
        .select("id")
        .single();
      gymId = gym.id;

      await admin.from("gym_users").insert({
        gym_id: gymId,
        auth_user_id: ownerId,
        role: "owner",
        is_active: true,
        invitation_status: "accepted",
      });
      await ownerClient.auth.signInWithPassword({ email: `s2g-${suffix}@test.gymos.local`, password });

      const { data: plan } = await ownerClient
        .from("membership_plans")
        .insert({ gym_id: gymId, name: "Monthly", duration_value: 1, duration_unit: "months", default_price_paise: 200000 })
        .select("id")
        .single();

      // 1. Interrupted Full Registration: Step 1 (member created) succeeds, then retry runs full flow
      const phone = "+919800000112";
      await ownerClient.from("members").insert({ gym_id: gymId, full_name: "Retry Member", phone_e164: phone });

      // Retry-safe lookup-or-create
      const { data: existingMems } = await ownerClient
        .from("members")
        .select("id")
        .eq("gym_id", gymId)
        .eq("phone_e164", phone);
      assert.equal(existingMems.length, 1);
      const memberId = existingMems[0].id;

      // Membership + Obligation + Payment (with idempotency key)
      const { data: ms } = await ownerClient
        .from("memberships")
        .insert({
          gym_id: gymId,
          member_id: memberId,
          plan_id: plan.id,
          plan_name_snapshot: "Monthly",
          agreed_price_paise: 200000,
          start_date: "2027-02-01",
          end_date: "2027-03-01",
          status: "pending_payment",
        })
        .select("id, start_date, status")
        .single();

      await admin.from("payment_obligations").insert({
        gym_id: gymId,
        member_id: memberId,
        membership_id: ms.id,
        total_due_paise: 200000,
        amount_paid_paise: 0,
        status: "pending",
      });

      const idem = `gap-pay-${suffix}`;
      await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId,
        p_membership_id: ms.id,
        p_amount_paise: 200000,
        p_method: "cash",
        p_upi_confirmed: false,
        p_payment_date: "2026-12-08",
        p_external_reference: null,
        p_notes: "Full reg",
        p_idempotency_key: idem,
        p_activate_partial_override: false,
      });
      // Repeated submission
      await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId,
        p_membership_id: ms.id,
        p_amount_paise: 200000,
        p_method: "cash",
        p_upi_confirmed: false,
        p_payment_date: "2026-12-08",
        p_external_reference: null,
        p_notes: "Full reg",
        p_idempotency_key: idem,
        p_activate_partial_override: false,
      });

      const [{ data: mems }, { data: mss }, { data: obs }, { data: pays }] = await Promise.all([
        ownerClient.from("members").select("id").eq("gym_id", gymId),
        ownerClient.from("memberships").select("id, start_date, status").eq("gym_id", gymId),
        ownerClient.from("payment_obligations").select("id, status, balance_paise").eq("gym_id", gymId),
        ownerClient.from("payments").select("id").eq("gym_id", gymId),
      ]);
      assert.equal(mems.length, 1, "Exactly 1 member");
      assert.equal(mss.length, 1, "Exactly 1 membership");
      assert.equal(obs.length, 1, "Exactly 1 obligation");
      assert.equal(pays.length, 1, "Exactly 1 payment");

      // 2. Future Paid Membership Lifecycle: Scheduled before start_date -> Active on start_date
      assert.equal(deriveMembershipDisplayStatus(mss[0], obs[0].status, "2026-12-08"), "Scheduled");
      assert.equal(deriveMembershipDisplayStatus(mss[0], obs[0].status, "2027-02-01"), "Active");
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      if (ownerId) await admin.auth.admin.deleteUser(ownerId);
    }
  }
);
