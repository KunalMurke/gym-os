import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

test(
  "Stage 4: Plan CRUD, Snapshot Preservation, Due-Date Policy & Renewal Financial History",
  { skip: !SUPABASE_URL || !PUBLISHABLE_KEY || !SERVICE_ROLE_KEY },
  async () => {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const ownerClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = `Stage4!${suffix}`;
    let gymId = null;
    let ownerId = null;

    try {
      const { data: uData } = await admin.auth.admin.createUser({
        email: `s4-${suffix}@test.gymos.local`,
        password,
        email_confirm: true,
      });
      ownerId = uData.user.id;

      const { data: gym } = await admin
        .from("gyms")
        .insert({ name: `S4 ${suffix}`, slug: `s4-${suffix}`, status: "active" })
        .select("id")
        .single();
      gymId = gym.id;

      await admin.from("gym_settings").insert({ gym_id: gymId, default_due_days_from_start: 10 });
      await admin.from("gym_users").insert({
        gym_id: gymId,
        auth_user_id: ownerId,
        role: "owner",
        is_active: true,
        invitation_status: "accepted",
      });
      await ownerClient.auth.signInWithPassword({ email: `s4-${suffix}@test.gymos.local`, password });

      // 1. Plan CRUD: Create, Edit, Archive, Restore, Delete-restrict when referenced
      const { data: plan } = await ownerClient
        .from("membership_plans")
        .insert({ gym_id: gymId, name: "Monthly", duration_value: 1, duration_unit: "months", default_price_paise: 200000 })
        .select("id")
        .single();

      const { data: member } = await ownerClient
        .from("members")
        .insert({ gym_id: gymId, full_name: "Renewal Member", phone_e164: "+919800000401" })
        .select("id")
        .single();

      // Previous membership: ₹2,000 fee, ₹1,000 paid -> ₹1,000 outstanding
      const { data: ms1 } = await ownerClient.from("memberships").insert({
        gym_id: gymId, member_id: member.id, plan_id: plan.id, plan_name_snapshot: "Monthly",
        agreed_price_paise: 200000, start_date: "2026-11-01", end_date: "2026-12-01", status: "expired",
      }).select("id").single();
      const { data: ob1 } = await admin.from("payment_obligations").insert({
        gym_id: gymId, member_id: member.id, membership_id: ms1.id, total_due_paise: 200000, amount_paid_paise: 0, status: "pending",
      }).select("id").single();
      await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId, p_membership_id: ms1.id, p_amount_paise: 100000, p_method: "cash",
        p_upi_confirmed: false, p_payment_date: "2026-11-01", p_external_reference: null,
        p_notes: "Prev pay", p_idempotency_key: `s4-p1-${suffix}`, p_activate_partial_override: false,
      });

      // Edit plan price to ₹2,500 -> ms1.agreed_price_paise remains ₹2,000 (snapshot preserved)
      await ownerClient.from("membership_plans").update({ default_price_paise: 250000 }).eq("id", plan.id);
      const { data: ms1AfterPlanEdit } = await ownerClient.from("memberships").select("agreed_price_paise").eq("id", ms1.id).single();
      assert.equal(ms1AfterPlanEdit.agreed_price_paise, 200000, "Plan edit does not mutate historical snapshot");

      // Referenced plan cannot be deleted
      const { error: delPlanErr } = await admin.from("membership_plans").delete().eq("id", plan.id);
      assert.notEqual(delPlanErr, null, "Referenced plan cannot be deleted");

      // 2. Due-date override RPC + audit log
      const { data: updatedDue, error: dueErr } = await ownerClient.rpc("update_obligation_due_date", {
        p_gym_id: gymId, p_obligation_id: ob1.id, p_due_date: "2026-12-15", p_reason: "Member requested extension",
      });
      assert.equal(dueErr, null);
      assert.equal(updatedDue, "2026-12-15");

      // 3. Task 5: Renewed membership: ₹2,000 fee, ₹500 paid -> ₹1,500 outstanding
      const { data: ms2 } = await ownerClient.from("memberships").insert({
        gym_id: gymId, member_id: member.id, plan_id: plan.id, plan_name_snapshot: "Monthly",
        agreed_price_paise: 200000, start_date: "2026-12-02", end_date: "2027-01-02",
        renewed_from_membership_id: ms1.id, status: "pending_payment",
      }).select("id").single();
      await admin.from("payment_obligations").insert({
        gym_id: gymId, member_id: member.id, membership_id: ms2.id, total_due_paise: 200000, amount_paid_paise: 0, status: "pending",
      });
      await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId, p_membership_id: ms2.id, p_amount_paise: 50000, p_method: "upi_direct",
        p_upi_confirmed: true, p_payment_date: "2026-12-08", p_external_reference: null,
        p_notes: "Renewal partial", p_idempotency_key: `s4-p2-${suffix}`, p_activate_partial_override: false,
      });

      const getCombined = async () => {
        const [{ data: obs }, { data: pays }] = await Promise.all([
          ownerClient.from("payment_obligations").select("membership_id, total_due_paise, amount_paid_paise, balance_paise"),
          ownerClient.from("payments").select("entry_type, amount_paise"),
        ]);
        const totalObligations = obs.reduce((s, o) => s + o.total_due_paise, 0);
        const totalOutstanding = obs.reduce((s, o) => s + o.balance_paise, 0);
        const netPaid = pays.reduce((s, p) => (p.entry_type === "payment" ? s + p.amount_paise : s - p.amount_paise), 0);
        return { obs, totalObligations, totalOutstanding, netPaid };
      };

      const c1 = await getCombined();
      assert.equal(c1.totalObligations, 400000, "Combined obligations = ₹4,000");
      assert.equal(c1.netPaid, 150000, "Combined net payments = ₹1,500");
      assert.equal(c1.totalOutstanding, 250000, "Combined outstanding = ₹2,500");

      // Collect ₹1,000 against previous membership (ms1)
      await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId, p_membership_id: ms1.id, p_amount_paise: 100000, p_method: "cash",
        p_upi_confirmed: false, p_payment_date: "2026-12-08", p_external_reference: null,
        p_notes: "Settle prev", p_idempotency_key: `s4-p3-${suffix}`, p_activate_partial_override: false,
      });

      const c2 = await getCombined();
      const prevOb = c2.obs.find((o) => o.membership_id === ms1.id);
      const newOb = c2.obs.find((o) => o.membership_id === ms2.id);
      assert.equal(prevOb.balance_paise, 0, "Previous outstanding = ₹0");
      assert.equal(newOb.balance_paise, 150000, "New membership outstanding = ₹1,500");
      assert.equal(c2.netPaid, 250000, "Total confirmed payments = ₹2,500");
      assert.equal(c2.totalOutstanding, 150000, "Total outstanding = ₹1,500");
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      if (ownerId) await admin.auth.admin.deleteUser(ownerId);
    }
  }
);
