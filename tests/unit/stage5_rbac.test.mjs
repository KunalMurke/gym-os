import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

test(
  "Stage 5: Manager Payment Approval (₹5k/₹1k/₹1.5k), Concurrency, Overpay Guard, Trainer Removal & Reactivation",
  { skip: !SUPABASE_URL || !PUBLISHABLE_KEY || !SERVICE_ROLE_KEY },
  async () => {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const newAnon = () =>
      createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = `Stage5!${suffix}`;
    const userIds = [];
    let gymId = null;

    const mkUser = async (prefix) => {
      const { data } = await admin.auth.admin.createUser({
        email: `${prefix}-${suffix}@test.gymos.local`,
        password,
        email_confirm: true,
      });
      userIds.push(data.user.id);
      return data.user;
    };

    try {
      const owner = await mkUser("s5own");
      const mgr = await mkUser("s5mgr");
      const trn = await mkUser("s5trn");

      const { data: gym } = await admin
        .from("gyms")
        .insert({ name: `S5 ${suffix}`, slug: `s5-${suffix}`, status: "active" })
        .select("id")
        .single();
      gymId = gym.id;

      const { data: staffRows } = await admin
        .from("gym_users")
        .insert([
          { gym_id: gymId, auth_user_id: owner.id, role: "owner", is_active: true, invitation_status: "accepted" },
          { gym_id: gymId, auth_user_id: mgr.id, role: "manager", is_active: true, invitation_status: "accepted" },
          { gym_id: gymId, auth_user_id: trn.id, role: "trainer", is_active: true, invitation_status: "accepted" },
        ])
        .select("id, role");
      const trnGymUserId = staffRows.find((r) => r.role === "trainer").id;

      const ownClient = newAnon();
      const mgrClient = newAnon();
      const trnClient = newAnon();
      await ownClient.auth.signInWithPassword({ email: owner.email, password });
      await mgrClient.auth.signInWithPassword({ email: mgr.email, password });
      await trnClient.auth.signInWithPassword({ email: trn.email, password });

      const { data: plan } = await ownClient
        .from("membership_plans")
        .insert({ gym_id: gymId, name: "Standard", duration_value: 1, duration_unit: "months", default_price_paise: 500000 })
        .select("id")
        .single();
      const { data: member } = await ownClient
        .from("members")
        .insert({ gym_id: gymId, full_name: "Approval Member", phone_e164: "+919800000501" })
        .select("id")
        .single();
      const { data: ms } = await ownClient
        .from("memberships")
        .insert({
          gym_id: gymId, member_id: member.id, plan_id: plan.id, plan_name_snapshot: "Standard",
          agreed_price_paise: 500000, start_date: "2026-12-01", end_date: "2027-01-01", status: "pending_payment",
        })
        .select("id")
        .single();
      const { data: ob } = await admin
        .from("payment_obligations")
        .insert({
          gym_id: gymId, member_id: member.id, membership_id: ms.id,
          total_due_paise: 500000, amount_paid_paise: 0, status: "pending",
        })
        .select("id")
        .single();

      // Confirmed ₹1,000 -> Outstanding ₹4,000
      await ownClient.rpc("record_manual_payment", {
        p_gym_id: gymId, p_membership_id: ms.id, p_amount_paise: 100000, p_method: "cash",
        p_upi_confirmed: false, p_payment_date: "2026-12-08", p_external_reference: null,
        p_notes: "Initial 1k", p_idempotency_key: `s5-init-${suffix}`, p_activate_partial_override: false,
      });

      // S09 & S10: Manager submits ₹1,500 cash -> confirmed remains ₹1,000, outstanding remains ₹4,000
      const { data: sub } = await mgrClient
        .from("payment_submissions")
        .insert({
          gym_id: gymId, member_id: member.id, membership_id: ms.id, obligation_id: ob.id,
          submitted_by: mgr.id, amount_paise: 150000, payment_method: "cash",
        })
        .select("id")
        .single();

      const { data: obBefore } = await ownClient
        .from("payment_obligations")
        .select("amount_paid_paise, balance_paise")
        .eq("id", ob.id)
        .single();
      assert.equal(obBefore.amount_paid_paise, 100000, "S10: Confirmed remains ₹1,000");
      assert.equal(obBefore.balance_paise, 400000, "S10: Outstanding remains ₹4,000");

      // S11 & S14: Concurrent owner approval -> exactly 1 succeeds, confirmed ₹2,500, outstanding ₹2,500
      const [a1, a2] = await Promise.all([
        ownClient.rpc("review_payment_submission", { p_submission_id: sub.id, p_action: "approve" }),
        ownClient.rpc("review_payment_submission", { p_submission_id: sub.id, p_action: "approve" }),
      ]);
      assert.equal([a1, a2].filter((r) => r.error === null).length, 1, "S14: Concurrent approval prevented");

      const { data: obAfter } = await ownClient
        .from("payment_obligations")
        .select("amount_paid_paise, balance_paise")
        .eq("id", ob.id)
        .single();
      assert.equal(obAfter.amount_paid_paise, 250000, "S11: Confirmed becomes ₹2,500");
      assert.equal(obAfter.balance_paise, 250000, "S11: Outstanding becomes ₹2,500");

      // S16: Approval cannot overpay when another payment reduced balance
      const { data: subOver } = await mgrClient
        .from("payment_submissions")
        .insert({
          gym_id: gymId, member_id: member.id, membership_id: ms.id, obligation_id: ob.id,
          submitted_by: mgr.id, amount_paise: 250000, payment_method: "cash",
        })
        .select("id")
        .single();
      await ownClient.rpc("record_manual_payment", {
        p_gym_id: gymId, p_membership_id: ms.id, p_amount_paise: 100000, p_method: "cash",
        p_upi_confirmed: false, p_payment_date: "2026-12-08", p_external_reference: null,
        p_notes: "Direct 1k", p_idempotency_key: `s5-dir-${suffix}`, p_activate_partial_override: false,
      });
      const { error: overAppErr } = await ownClient.rpc("review_payment_submission", {
        p_submission_id: subOver.id, p_action: "approve",
      });
      assert.notEqual(overAppErr, null, "S16: Approval cannot overpay obligation");

      // S06: Trainer assignment & removal
      const { data: ta } = await ownClient
        .from("trainer_assignments")
        .insert({ gym_id: gymId, member_id: member.id, trainer_user_id: trnGymUserId, is_primary: true })
        .select("id")
        .single();
      const { data: trnSee1 } = await trnClient.rpc("get_trainer_assigned_members", { p_gym_id: gymId });
      assert.equal(trnSee1.length, 1);
      await ownClient.from("trainer_assignments").delete().eq("id", ta.id);
      const { data: trnSee0 } = await trnClient.rpc("get_trainer_assigned_members", { p_gym_id: gymId });
      assert.equal(trnSee0.length, 0, "S06: Assignment removal immediately restricts trainer");

      // S21: Staff reactivation restores permissions
      await ownClient.from("gym_users").update({ is_active: false }).eq("auth_user_id", mgr.id);
      const { data: mgrSusp } = await mgrClient.from("members").select("id");
      assert.equal(mgrSusp?.length ?? 0, 0);
      await ownClient.from("gym_users").update({ is_active: true }).eq("auth_user_id", mgr.id);
      const { data: mgrRest } = await mgrClient.from("members").select("id");
      assert.equal(mgrRest.length, 1, "S21: Reactivation restores manager access");
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      for (const uid of userIds) await admin.auth.admin.deleteUser(uid);
    }
  }
);
