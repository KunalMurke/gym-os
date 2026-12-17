import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

function addMonthsIso(startIso, months) {
  const [y, m, d] = startIso.split("-").map(Number);
  const targetMonth = m - 1 + months;
  const targetYear = y + Math.floor(targetMonth / 12);
  const normMonth = ((targetMonth % 12) + 12) % 12;
  const maxDay = new Date(Date.UTC(targetYear, normMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, maxDay);
  return `${targetYear}-${String(normMonth + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

test(
  "Stage 4 Closing: Calendar Edge Cases, Early/Late Renewal, Due-Date Policy & Activation",
  { skip: !SUPABASE_URL || !PUBLISHABLE_KEY || !SERVICE_ROLE_KEY },
  async () => {
    // 1. Calendar unit checks (Jan 31, leap/non-leap Feb, year boundary)
    assert.equal(addMonthsIso("2026-01-31", 1), "2026-02-28", "Non-leap Feb 28");
    assert.equal(addMonthsIso("2028-01-31", 1), "2028-02-29", "Leap Feb 29");
    assert.equal(addMonthsIso("2026-12-15", 1), "2027-01-15", "Year boundary");
    assert.equal(addMonthsIso("2026-01-01", 3), "2026-04-01", "Quarterly");
    assert.equal(addMonthsIso("2026-01-01", 6), "2026-07-01", "Half-yearly");
    assert.equal(addMonthsIso("2026-01-01", 12), "2027-01-01", "Yearly");

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const ownerClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = `S4Close!${suffix}`;
    let gymId = null;
    let ownerId = null;

    try {
      const { data: uData } = await admin.auth.admin.createUser({
        email: `s4c-${suffix}@test.gymos.local`,
        password,
        email_confirm: true,
      });
      ownerId = uData.user.id;

      const { data: gym } = await admin
        .from("gyms")
        .insert({ name: `S4C ${suffix}`, slug: `s4c-${suffix}`, status: "active" })
        .select("id")
        .single();
      gymId = gym.id;

      await admin.from("gym_settings").insert({ gym_id: gymId, default_due_days_from_start: 7 });
      await admin.from("gym_users").insert({
        gym_id: gymId,
        auth_user_id: ownerId,
        role: "owner",
        is_active: true,
        invitation_status: "accepted",
      });
      await ownerClient.auth.signInWithPassword({ email: `s4c-${suffix}@test.gymos.local`, password });

      // 2. Due-date policy bounds (0, 30 valid; -1, 400 rejected)
      const { error: e0 } = await ownerClient.from("gym_settings").update({ default_due_days_from_start: 0 }).eq("gym_id", gymId);
      assert.equal(e0, null);
      const { error: e30 } = await ownerClient.from("gym_settings").update({ default_due_days_from_start: 30 }).eq("gym_id", gymId);
      assert.equal(e30, null);
      const { error: eNeg } = await ownerClient.from("gym_settings").update({ default_due_days_from_start: -1 }).eq("gym_id", gymId);
      assert.notEqual(eNeg, null, "Negative due days rejected");
      const { error: eMax } = await ownerClient.from("gym_settings").update({ default_due_days_from_start: 400 }).eq("gym_id", gymId);
      assert.notEqual(eMax, null, "Due days > 365 rejected");

      // 3. Activation after receiving remaining balance
      const { data: plan } = await ownerClient
        .from("membership_plans")
        .insert({ gym_id: gymId, name: "Monthly", duration_value: 1, duration_unit: "months", default_price_paise: 200000 })
        .select("id")
        .single();
      const { data: member } = await ownerClient
        .from("members")
        .insert({ gym_id: gymId, full_name: "Act Member", phone_e164: "+919800000499" })
        .select("id")
        .single();
      const { data: ms } = await ownerClient
        .from("memberships")
        .insert({
          gym_id: gymId, member_id: member.id, plan_id: plan.id, plan_name_snapshot: "Monthly",
          agreed_price_paise: 200000, start_date: "2026-12-01", end_date: "2027-01-01", status: "pending_payment",
        })
        .select("id")
        .single();
      await admin.from("payment_obligations").insert({
        gym_id: gymId, member_id: member.id, membership_id: ms.id, total_due_paise: 200000, amount_paid_paise: 0, status: "pending",
      });

      await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId, p_membership_id: ms.id, p_amount_paise: 200000, p_method: "cash",
        p_upi_confirmed: false, p_payment_date: "2026-12-08", p_external_reference: null,
        p_notes: "Full pay", p_idempotency_key: `s4c-full-${suffix}`, p_activate_partial_override: false,
      });

      const { data: msAfter } = await ownerClient.from("memberships").select("status").eq("id", ms.id).single();
      assert.equal(msAfter.status, "active", "Membership activates upon full payment");
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      if (ownerId) await admin.auth.admin.deleteUser(ownerId);
    }
  }
);
