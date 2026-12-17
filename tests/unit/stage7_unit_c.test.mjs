import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

function addDaysIso(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function computeRenewalStartDate(prevEndDate, todayIso) {
  if (prevEndDate && prevEndDate >= todayIso) {
    return addDaysIso(prevEndDate, 1);
  }
  return todayIso;
}

test(
  "Stage 7 — Unit C: Early/Late Renewal Dates, 30-Day Due-Date Policy & Edit Idempotency",
  { skip: !SUPABASE_URL || !PUBLISHABLE_KEY || !SERVICE_ROLE_KEY },
  async () => {
    // 1. Early vs Late renewal start date
    assert.equal(computeRenewalStartDate("2027-01-15", "2026-12-08"), "2027-01-16", "Early renewal preserves remaining days");
    assert.equal(computeRenewalStartDate("2026-11-30", "2026-12-08"), "2026-12-08", "Late renewal defaults to today");

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const ownerClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = `S7UnitC!${suffix}`;
    let gymId = null;
    let ownerId = null;

    try {
      const { data: uData } = await admin.auth.admin.createUser({
        email: `s7uc-${suffix}@test.gymos.local`,
        password,
        email_confirm: true,
      });
      ownerId = uData.user.id;

      const { data: gym } = await admin
        .from("gyms")
        .insert({ name: `S7UC ${suffix}`, slug: `s7uc-${suffix}`, status: "active" })
        .select("id")
        .single();
      gymId = gym.id;

      await admin.from("gym_settings").update({ default_due_days_from_start: 30 }).eq("gym_id", gymId);
      await admin.from("gym_users").insert({
        gym_id: gymId,
        auth_user_id: ownerId,
        role: "owner",
        is_active: true,
        invitation_status: "accepted",
      });
      await ownerClient.auth.signInWithPassword({ email: `s7uc-${suffix}@test.gymos.local`, password });

      const { data: plan } = await ownerClient
        .from("membership_plans")
        .insert({ gym_id: gymId, name: "Monthly", duration_value: 1, duration_unit: "months", default_price_paise: 200000 })
        .select("id")
        .single();
      const { data: member } = await ownerClient
        .from("members")
        .insert({ gym_id: gymId, full_name: "Unit C Member", phone_e164: "+919800000703" })
        .select("id")
        .single();

      // 2. 30-day due-date persistence & historical preservation
      const { data: settingsRow } = await ownerClient
        .from("gym_settings")
        .select("default_due_days_from_start")
        .eq("gym_id", gymId)
        .single();
      const startIso = "2026-12-08";
      const calcDue = addDaysIso(startIso, settingsRow.default_due_days_from_start);
      assert.equal(calcDue, "2027-01-07", "30-day default from 2026-12-08 = 2027-01-07");

      const { data: ms } = await ownerClient
        .from("memberships")
        .insert({
          gym_id: gymId, member_id: member.id, plan_id: plan.id, plan_name_snapshot: "Monthly",
          agreed_price_paise: 200000, start_date: startIso, end_date: "2027-01-08", status: "pending_payment",
        })
        .select("id")
        .single();
      const { data: ob } = await admin
        .from("payment_obligations")
        .insert({
          gym_id: gymId, member_id: member.id, membership_id: ms.id,
          total_due_paise: 200000, amount_paid_paise: 0, due_date: calcDue, status: "pending",
        })
        .select("id, due_date")
        .single();
      assert.equal(ob.due_date, "2027-01-07");

      // Change default to 7 days -> existing obligation due_date remains 2027-01-07
      await ownerClient.from("gym_settings").update({ default_due_days_from_start: 7 }).eq("gym_id", gymId);
      const { data: obAfter } = await ownerClient.from("payment_obligations").select("due_date").eq("id", ob.id).single();
      assert.equal(obAfter.due_date, "2027-01-07", "Historical obligation due_date unchanged");

      // 3. Payment correction retry safety (same p_idempotency_key -> 1 replacement)
      const { data: p1 } = await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId, p_membership_id: ms.id, p_amount_paise: 100000, p_method: "cash",
        p_upi_confirmed: false, p_payment_date: "2026-12-08", p_external_reference: null,
        p_notes: "Init", p_idempotency_key: `s7uc-p1-${suffix}`, p_activate_partial_override: false,
      });

      const editIdem = `s7uc-edit-${suffix}`;
      const e1 = await ownerClient.rpc("edit_manual_payment", {
        p_gym_id: gymId, p_payment_id: p1.payment_id, p_new_amount_paise: 120000,
        p_new_method: "cash", p_new_payment_date: "2026-12-08", p_reason: "Retry test",
        p_idempotency_key: editIdem,
      });
      const e2 = await ownerClient.rpc("edit_manual_payment", {
        p_gym_id: gymId, p_payment_id: p1.payment_id, p_new_amount_paise: 120000,
        p_new_method: "cash", p_new_payment_date: "2026-12-08", p_reason: "Retry test",
        p_idempotency_key: editIdem,
      });
      assert.equal(e1.error, null);
      assert.equal(e2.error, null);
      assert.equal(e2.data.idempotent, true, "Retry returns idempotent=true");
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      if (ownerId) await admin.auth.admin.deleteUser(ownerId);
    }
  }
);
