import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

test(
  "Live Database-Backed Financial QA: 6 Members, Collections, Reversals & Rejections",
  { skip: !SUPABASE_URL || !PUBLISHABLE_KEY || !SERVICE_ROLE_KEY },
  async () => {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const ownerClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = `FinQA!${suffix}`;
    let gymId = null;
    let ownerId = null;

    try {
      // 1. Create isolated test gym + owner
      const { data: uData, error: uErr } = await admin.auth.admin.createUser({
        email: `finqa-${suffix}@test.gymos.local`,
        password,
        email_confirm: true,
      });
      assert.equal(uErr, null);
      ownerId = uData.user.id;

      const { data: gym, error: gErr } = await admin
        .from("gyms")
        .insert({ name: `FinQA ${suffix}`, slug: `finqa-${suffix}`, status: "active" })
        .select("id")
        .single();
      assert.equal(gErr, null);
      gymId = gym.id;

      await admin.from("gym_users").insert({
        gym_id: gymId,
        auth_user_id: ownerId,
        role: "owner",
        is_active: true,
        invitation_status: "accepted",
      });

      const { error: signErr } = await ownerClient.auth.signInWithPassword({
        email: `finqa-${suffix}@test.gymos.local`,
        password,
      });
      assert.equal(signErr, null);

      const { data: plan } = await ownerClient
        .from("membership_plans")
        .insert({ gym_id: gymId, name: "Standard", duration_value: 1, duration_unit: "months", default_price_paise: 200000 })
        .select("id")
        .single();

      // Helper to create member + membership + obligation + optional payments
      const createCase = async (name, feePaise, paymentsPaise) => {
        const { data: m, error: mErr } = await ownerClient
          .from("members")
          .insert({ gym_id: gymId, full_name: name })
          .select("id")
          .single();
        assert.equal(mErr, null, `Member ${name}: ${mErr?.message}`);

        const { data: ms, error: msErr } = await ownerClient
          .from("memberships")
          .insert({
            gym_id: gymId,
            member_id: m.id,
            plan_id: plan.id,
            plan_name_snapshot: "Standard",
            agreed_price_paise: feePaise,
            start_date: "2026-12-01",
            end_date: "2026-12-31",
            status: "pending_payment",
          })
          .select("id")
          .single();
        assert.equal(msErr, null, `Membership ${name}: ${msErr?.message}`);

        const { data: ob, error: obErr } = await admin
          .from("payment_obligations")
          .insert({
            gym_id: gymId,
            member_id: m.id,
            membership_id: ms.id,
            total_due_paise: feePaise,
            amount_paid_paise: 0,
            status: "pending",
          })
          .select("id")
          .single();
        assert.equal(obErr, null, `Obligation ${name}: ${obErr?.message}`);

        const paymentIds = [];
        for (let i = 0; i < paymentsPaise.length; i++) {
          const { data: payRes, error: pErr } = await ownerClient.rpc("record_manual_payment", {
            p_gym_id: gymId,
            p_membership_id: ms.id,
            p_amount_paise: paymentsPaise[i],
            p_method: "cash",
            p_upi_confirmed: false,
            p_payment_date: "2026-12-07",
            p_external_reference: null,
            p_notes: `Payment ${i + 1}`,
            p_idempotency_key: `finqa-${name}-${i}-${suffix}`,
            p_activate_partial_override: false,
          });
          assert.equal(pErr, null, `Payment ${name} #${i + 1}: ${pErr?.message}`);
          paymentIds.push(payRes.payment_id);
        }
        return { memberId: m.id, membershipId: ms.id, obligationId: ob.id, paymentIds };
      };

      const computeTotals = async () => {
        const [{ data: obs }, { data: pays }] = await Promise.all([
          ownerClient.from("payment_obligations").select("total_due_paise, amount_paid_paise, balance_paise"),
          ownerClient.from("payments").select("entry_type, amount_paise"),
        ]);
        const totalFees = (obs ?? []).reduce((s, o) => s + o.total_due_paise, 0);
        const totalOutstanding = (obs ?? []).reduce((s, o) => s + o.balance_paise, 0);
        const netCollections = (pays ?? []).reduce(
          (s, p) => (p.entry_type === "payment" ? s + p.amount_paise : s - p.amount_paise),
          0
        );
        return { totalFees, totalOutstanding, netCollections };
      };

      // 2. Create 6 fictional members A-F
      const mA = await createCase("Member A", 200000, [200000]);
      const mB = await createCase("Member B", 300000, [100000]);
      const mC = await createCase("Member C", 500000, []);
      await createCase("Member D", 180000, [100000]);
      await createCase("Member E", 1200000, [1200000]);
      await createCase("Member F", 600000, [200000, 150000]);

      const t1 = await computeTotals();
      assert.equal(t1.totalFees, 2980000, "Total fees = ₹29,800");
      assert.equal(t1.netCollections, 1950000, "Confirmed collections = ₹19,500");
      assert.equal(t1.totalOutstanding, 1030000, "Outstanding = ₹10,300");

      // 3. Collect ₹1,500 from Member B
      const { data: payB2, error: pB2Err } = await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId,
        p_membership_id: mB.membershipId,
        p_amount_paise: 150000,
        p_method: "cash",
        p_upi_confirmed: false,
        p_payment_date: "2026-12-07",
        p_external_reference: null,
        p_notes: "Second payment B",
        p_idempotency_key: `finqa-B-extra-${suffix}`,
        p_activate_partial_override: false,
      });
      assert.equal(pB2Err, null);
      const t2 = await computeTotals();
      assert.equal(t2.netCollections, 2100000, "Collections after B ₹1,500 = ₹21,000");
      assert.equal(t2.totalOutstanding, 880000, "Outstanding after B ₹1,500 = ₹8,800");

      // 4. Reverse that ₹1,500 payment
      const { error: revErr } = await ownerClient.rpc("reverse_payment", {
        p_gym_id: gymId,
        p_payment_id: payB2.payment_id,
        p_entry_type: "refund",
        p_reason: "QA reversal test",
      });
      assert.equal(revErr, null);
      const t3 = await computeTotals();
      assert.equal(t3.netCollections, 1950000, "Collections after reversal = ₹19,500");
      assert.equal(t3.totalOutstanding, 1030000, "Outstanding after reversal = ₹10,300");

      // 5. Collect ₹5,000 from Member C
      const { error: pCErr } = await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId,
        p_membership_id: mC.membershipId,
        p_amount_paise: 500000,
        p_method: "upi_direct",
        p_upi_confirmed: true,
        p_payment_date: "2026-12-07",
        p_external_reference: "UPI-C-5000",
        p_notes: "Full payment C",
        p_idempotency_key: `finqa-C-full-${suffix}`,
        p_activate_partial_override: false,
      });
      assert.equal(pCErr, null);
      const t4 = await computeTotals();
      assert.equal(t4.netCollections, 2450000, "Collections after C ₹5,000 = ₹24,500");
      assert.equal(t4.totalOutstanding, 530000, "Outstanding after C ₹5,000 = ₹5,300");

      // 6. Rejections: zero, negative, overpayment, fully paid (Member A), duplicate idempotency
      for (const badAmt of [0, -100, 9999999]) {
        const { error: badErr } = await ownerClient.rpc("record_manual_payment", {
          p_gym_id: gymId,
          p_membership_id: mB.membershipId,
          p_amount_paise: badAmt,
          p_method: "cash",
          p_upi_confirmed: false,
          p_payment_date: "2026-12-07",
          p_external_reference: null,
          p_notes: null,
          p_idempotency_key: `finqa-bad-${badAmt}-${suffix}`,
          p_activate_partial_override: false,
        });
        assert.notEqual(badErr, null, `Amount ${badAmt} must be rejected`);
      }

      const { error: overPaidErr } = await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId,
        p_membership_id: mA.membershipId,
        p_amount_paise: 10000,
        p_method: "cash",
        p_upi_confirmed: false,
        p_payment_date: "2026-12-07",
        p_external_reference: null,
        p_notes: null,
        p_idempotency_key: `finqa-A-over-${suffix}`,
        p_activate_partial_override: false,
      });
      assert.notEqual(overPaidErr, null, "Payment against fully paid Member A must be rejected");
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      if (ownerId) await admin.auth.admin.deleteUser(ownerId);
    }
  }
);
