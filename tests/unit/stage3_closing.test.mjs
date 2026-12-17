import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

test(
  "Stage 3 Closing: P12-P16, P18 Concurrency, P20 Multi-Obligation, P21 Archived Member",
  { skip: !SUPABASE_URL || !PUBLISHABLE_KEY || !SERVICE_ROLE_KEY },
  async () => {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const ownerClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = `S3Close!${suffix}`;
    let gymId = null;
    let ownerId = null;

    try {
      const { data: uData } = await admin.auth.admin.createUser({
        email: `s3c-${suffix}@test.gymos.local`,
        password,
        email_confirm: true,
      });
      ownerId = uData.user.id;

      const { data: gym } = await admin
        .from("gyms")
        .insert({ name: `S3C ${suffix}`, slug: `s3c-${suffix}`, status: "active" })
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
      await ownerClient.auth.signInWithPassword({ email: `s3c-${suffix}@test.gymos.local`, password });

      const { data: plan } = await ownerClient
        .from("membership_plans")
        .insert({ gym_id: gymId, name: "Standard", duration_value: 1, duration_unit: "months", default_price_paise: 300000 })
        .select("id")
        .single();

      const { data: member } = await ownerClient
        .from("members")
        .insert({ gym_id: gymId, full_name: "Multi Obl Member", phone_e164: "+919800000399" })
        .select("id")
        .single();

      // Create 2 memberships & 2 obligations (P20)
      const { data: ms1 } = await ownerClient.from("memberships").insert({
        gym_id: gymId, member_id: member.id, plan_id: plan.id, plan_name_snapshot: "Plan 1",
        agreed_price_paise: 300000, start_date: "2026-11-01", end_date: "2026-12-01", status: "expired",
      }).select("id").single();
      const { data: ms2 } = await ownerClient.from("memberships").insert({
        gym_id: gymId, member_id: member.id, plan_id: plan.id, plan_name_snapshot: "Plan 2",
        agreed_price_paise: 200000, start_date: "2026-12-01", end_date: "2027-01-01", status: "pending_payment",
      }).select("id").single();

      await admin.from("payment_obligations").insert([
        { gym_id: gymId, member_id: member.id, membership_id: ms1.id, total_due_paise: 300000, amount_paid_paise: 0, status: "pending" },
        { gym_id: gymId, member_id: member.id, membership_id: ms2.id, total_due_paise: 200000, amount_paid_paise: 0, status: "pending" },
      ]);

      // Pay ₹1,000 cash on ms1
      const { data: p1 } = await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId, p_membership_id: ms1.id, p_amount_paise: 100000, p_method: "cash",
        p_upi_confirmed: false, p_payment_date: "2026-12-07", p_external_reference: null,
        p_notes: "Initial", p_idempotency_key: `s3c-p1-${suffix}`, p_activate_partial_override: false,
      });

      // P12 & P14 & P15: Increase ₹1,000 -> ₹1,500, change cash -> upi_direct, change date -> 2026-12-08
      const { data: editRes, error: editErr } = await ownerClient.rpc("edit_manual_payment", {
        p_gym_id: gymId, p_payment_id: p1.payment_id, p_new_amount_paise: 150000,
        p_new_method: "upi_direct", p_new_payment_date: "2026-12-08", p_reason: "P12+P14+P15",
        p_idempotency_key: `s3c-e1-${suffix}`,
      });
      assert.equal(editErr, null);

      // P13 & P16: Reject edit exceeding available balance -> original unchanged
      const { error: overEditErr } = await ownerClient.rpc("edit_manual_payment", {
        p_gym_id: gymId, p_payment_id: editRes.payment_id, p_new_amount_paise: 9999999,
        p_new_method: "cash", p_new_payment_date: "2026-12-08", p_reason: "Over",
        p_idempotency_key: `s3c-over-${suffix}`,
      });
      assert.notEqual(overEditErr, null, "P13: Over-balance edit rejected");
      const { data: ob1After } = await ownerClient
        .from("payment_obligations")
        .select("balance_paise")
        .eq("membership_id", ms1.id)
        .single();
      assert.equal(ob1After.balance_paise, 150000, "P16: Balance unchanged after failed edit");

      // P18: Concurrent edit + cancel on same payment -> exactly 1 succeeds
      const [cEdit, cCancel] = await Promise.all([
        ownerClient.rpc("edit_manual_payment", {
          p_gym_id: gymId, p_payment_id: editRes.payment_id, p_new_amount_paise: 160000,
          p_new_method: "cash", p_new_payment_date: "2026-12-08", p_reason: "Conc edit",
          p_idempotency_key: `s3c-ce-${suffix}`,
        }),
        ownerClient.rpc("reverse_payment", {
          p_gym_id: gymId, p_payment_id: editRes.payment_id, p_entry_type: "correction", p_reason: "Conc cancel",
        }),
      ]);
      const concSuccess = [cEdit, cCancel].filter((r) => r.error === null);
      assert.equal(concSuccess.length, 1, "P18: Exactly 1 concurrent edit/cancel succeeds");

      // P21: Archive member & collect legitimate due on ms2
      await ownerClient.from("members").update({ is_archived: true }).eq("id", member.id);
      const { error: archPayErr } = await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId, p_membership_id: ms2.id, p_amount_paise: 200000, p_method: "cash",
        p_upi_confirmed: false, p_payment_date: "2026-12-08", p_external_reference: null,
        p_notes: "Archived due", p_idempotency_key: `s3c-arch-${suffix}`, p_activate_partial_override: false,
      });
      assert.equal(archPayErr, null, "P21: Archived member legitimate due collected");
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      if (ownerId) await admin.auth.admin.deleteUser(ownerId);
    }
  }
);
