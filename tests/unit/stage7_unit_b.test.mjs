import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

test(
  "Stage 7 — Unit B: 10-Member Realistic Gym Financial Simulation",
  { skip: !SUPABASE_URL || !PUBLISHABLE_KEY || !SERVICE_ROLE_KEY },
  async () => {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const ownerClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = `S7UnitB!${suffix}`;
    let gymId = null;
    let ownerId = null;

    try {
      const { data: uData } = await admin.auth.admin.createUser({
        email: `s7ub-${suffix}@test.gymos.local`,
        password,
        email_confirm: true,
      });
      ownerId = uData.user.id;

      const { data: gym } = await admin
        .from("gyms")
        .insert({ name: `S7UB ${suffix}`, slug: `s7ub-${suffix}`, status: "active" })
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
      await ownerClient.auth.signInWithPassword({ email: `s7ub-${suffix}@test.gymos.local`, password });

      const { data: plan } = await ownerClient
        .from("membership_plans")
        .insert({ gym_id: gymId, name: "Standard", duration_value: 1, duration_unit: "months", default_price_paise: 200000 })
        .select("id")
        .single();

      const createMemberWithObligation = async (name, feePaise, paidPaise) => {
        const { data: m } = await ownerClient.from("members").insert({ gym_id: gymId, full_name: name }).select("id").single();
        const { data: ms } = await ownerClient.from("memberships").insert({
          gym_id: gymId, member_id: m.id, plan_id: plan.id, plan_name_snapshot: "Standard",
          agreed_price_paise: feePaise, start_date: "2026-12-01", end_date: "2027-01-01", status: "pending_payment",
        }).select("id").single();
        await admin.from("payment_obligations").insert({
          gym_id: gymId, member_id: m.id, membership_id: ms.id, total_due_paise: feePaise, amount_paid_paise: 0, status: "pending",
        });
        let paymentId = null;
        if (paidPaise > 0) {
          const { data: pRes } = await ownerClient.rpc("record_manual_payment", {
            p_gym_id: gymId, p_membership_id: ms.id, p_amount_paise: paidPaise, p_method: "cash",
            p_upi_confirmed: false, p_payment_date: "2026-12-08", p_external_reference: null,
            p_notes: `Init ${name}`, p_idempotency_key: `s7ub-${name}-${suffix}`, p_activate_partial_override: false,
          });
          paymentId = pRes.payment_id;
        }
        return { memberId: m.id, membershipId: ms.id, paymentId };
      };

      const mA = await createMemberWithObligation("A", 200000, 200000);
      const mB = await createMemberWithObligation("B", 300000, 100000);
      const mC = await createMemberWithObligation("C", 500000, 0);
      const mD = await createMemberWithObligation("D", 180000, 100000);
      await createMemberWithObligation("E", 1200000, 1200000);
      const mF = await createMemberWithObligation("F", 600000, 350000);
      await createMemberWithObligation("G", 900000, 500000);
      const mH = await createMemberWithObligation("H", 250000, 250000);
      await createMemberWithObligation("I", 400000, 50000);
      await createMemberWithObligation("J", 150000, 0);

      const getTotals = async () => {
        const [{ data: obs }, { data: pays }] = await Promise.all([
          ownerClient.from("payment_obligations").select("total_due_paise, balance_paise, status"),
          ownerClient.from("payments").select("entry_type, amount_paise"),
        ]);
        const obligations = obs.reduce((s, o) => s + o.total_due_paise, 0);
        const outstanding = obs.reduce((s, o) => s + o.balance_paise, 0);
        const netPaid = pays.reduce((s, p) => (p.entry_type === "payment" ? s + p.amount_paise : s - p.amount_paise), 0);
        const paidCount = obs.filter((o) => o.status === "paid").length;
        const partialCount = obs.filter((o) => o.status === "partial").length;
        const unpaidCount = obs.filter((o) => o.status === "pending").length;
        return { obligations, outstanding, netPaid, paidCount, partialCount, unpaidCount };
      };

      // Baseline
      let t = await getTotals();
      assert.equal(t.obligations, 4680000, "Baseline obligations = ₹46,800");
      assert.equal(t.netPaid, 2750000, "Baseline net payments = ₹27,500");
      assert.equal(t.outstanding, 1930000, "Baseline outstanding = ₹19,300");
      assert.equal(t.paidCount, 3);
      assert.equal(t.partialCount, 5);
      assert.equal(t.unpaidCount, 2);

      // 1. Member B pays ₹1,500
      await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId, p_membership_id: mB.membershipId, p_amount_paise: 150000, p_method: "cash",
        p_upi_confirmed: false, p_payment_date: "2026-12-08", p_external_reference: null,
        p_notes: "B+1500", p_idempotency_key: `s7ub-1-${suffix}`, p_activate_partial_override: false,
      });
      t = await getTotals();
      assert.equal(t.netPaid, 2900000);
      assert.equal(t.outstanding, 1780000);

      // 2. Member C pays ₹2,000
      await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId, p_membership_id: mC.membershipId, p_amount_paise: 200000, p_method: "upi_direct",
        p_upi_confirmed: true, p_payment_date: "2026-12-08", p_external_reference: "UPI-C",
        p_notes: "C+2000", p_idempotency_key: `s7ub-2-${suffix}`, p_activate_partial_override: false,
      });
      t = await getTotals();
      assert.equal(t.netPaid, 3100000);
      assert.equal(t.outstanding, 1580000);

      // 3. Correct Member F's payment downward by ₹500 (₹3,500 -> ₹3,000)
      await ownerClient.rpc("edit_manual_payment", {
        p_gym_id: gymId, p_payment_id: mF.paymentId, p_new_amount_paise: 300000,
        p_new_method: "cash", p_new_payment_date: "2026-12-08", p_reason: "Step 3 correction",
        p_idempotency_key: `s7ub-3-${suffix}`,
      });
      t = await getTotals();
      assert.equal(t.netPaid, 3050000);
      assert.equal(t.outstanding, 1630000);

      // 4. Cancel Member H's incorrect ₹2,500 payment
      await ownerClient.rpc("reverse_payment", {
        p_gym_id: gymId, p_payment_id: mH.paymentId, p_entry_type: "correction", p_reason: "Step 4 cancel",
      });
      t = await getTotals();
      assert.equal(t.netPaid, 2800000);
      assert.equal(t.outstanding, 1880000);

      // 5. Member D clears ₹800 outstanding
      await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId, p_membership_id: mD.membershipId, p_amount_paise: 80000, p_method: "cash",
        p_upi_confirmed: false, p_payment_date: "2026-12-08", p_external_reference: null,
        p_notes: "D+800", p_idempotency_key: `s7ub-5-${suffix}`, p_activate_partial_override: false,
      });
      t = await getTotals();
      assert.equal(t.netPaid, 2880000);
      assert.equal(t.outstanding, 1800000);

      // 6. Member A renews for ₹2,000 and pays ₹1,000
      const { data: msA2 } = await ownerClient.from("memberships").insert({
        gym_id: gymId, member_id: mA.memberId, plan_id: plan.id, plan_name_snapshot: "Standard",
        agreed_price_paise: 200000, start_date: "2027-01-02", end_date: "2027-02-02",
        renewed_from_membership_id: mA.membershipId, status: "pending_payment",
      }).select("id").single();
      await admin.from("payment_obligations").insert({
        gym_id: gymId, member_id: mA.memberId, membership_id: msA2.id, total_due_paise: 200000, amount_paid_paise: 0, status: "pending",
      });
      await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId, p_membership_id: msA2.id, p_amount_paise: 100000, p_method: "cash",
        p_upi_confirmed: false, p_payment_date: "2026-12-08", p_external_reference: null,
        p_notes: "A renew 1k", p_idempotency_key: `s7ub-6-${suffix}`, p_activate_partial_override: false,
      });

      t = await getTotals();
      assert.equal(t.obligations, 4880000, "Final obligations = ₹48,800");
      assert.equal(t.netPaid, 2980000, "Final net payments = ₹29,800");
      assert.equal(t.outstanding, 1900000, "Final outstanding = ₹19,000");
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      if (ownerId) await admin.auth.admin.deleteUser(ownerId);
    }
  }
);
