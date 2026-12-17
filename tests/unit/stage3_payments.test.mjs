import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

test(
  "Stage 3 Database-Backed Payment CRUD, Atomic Edit & Edge Cases (P01-P25)",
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
    const password = `Stage3!${suffix}`;
    const userIds = [];
    const gymIds = [];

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
      const ownerA = await mkUser("s3ownA");
      const mgrA = await mkUser("s3mgrA");
      const trnA = await mkUser("s3trnA");
      const ownerB = await mkUser("s3ownB");

      const { data: gymA } = await admin.from("gyms").insert({ name: `S3A ${suffix}`, slug: `s3a-${suffix}`, status: "active" }).select("id").single();
      const { data: gymB } = await admin.from("gyms").insert({ name: `S3B ${suffix}`, slug: `s3b-${suffix}`, status: "active" }).select("id").single();
      gymIds.push(gymA.id, gymB.id);

      await admin.from("gym_users").insert([
        { gym_id: gymA.id, auth_user_id: ownerA.id, role: "owner", is_active: true, invitation_status: "accepted" },
        { gym_id: gymA.id, auth_user_id: mgrA.id, role: "manager", is_active: true, invitation_status: "accepted" },
        { gym_id: gymA.id, auth_user_id: trnA.id, role: "trainer", is_active: true, invitation_status: "accepted" },
        { gym_id: gymB.id, auth_user_id: ownerB.id, role: "owner", is_active: true, invitation_status: "accepted" },
      ]);

      const ownClient = newAnon();
      const mgrClient = newAnon();
      const trnClient = newAnon();
      const ownBClient = newAnon();
      await ownClient.auth.signInWithPassword({ email: ownerA.email, password });
      await mgrClient.auth.signInWithPassword({ email: mgrA.email, password });
      await trnClient.auth.signInWithPassword({ email: trnA.email, password });
      await ownBClient.auth.signInWithPassword({ email: ownerB.email, password });

      const { data: plan } = await ownClient
        .from("membership_plans")
        .insert({ gym_id: gymA.id, name: "Standard", duration_value: 1, duration_unit: "months", default_price_paise: 500000 })
        .select("id")
        .single();

      const { data: member } = await ownClient
        .from("members")
        .insert({ gym_id: gymA.id, full_name: "P01 Member", phone_e164: "+919800000301" })
        .select("id")
        .single();

      const { data: ms } = await ownClient
        .from("memberships")
        .insert({
          gym_id: gymA.id,
          member_id: member.id,
          plan_id: plan.id,
          plan_name_snapshot: "Standard",
          agreed_price_paise: 500000,
          start_date: "2026-12-01",
          end_date: "2027-01-01",
          status: "pending_payment",
        })
        .select("id")
        .single();

      const { data: ob } = await admin
        .from("payment_obligations")
        .insert({
          gym_id: gymA.id,
          member_id: member.id,
          membership_id: ms.id,
          total_due_paise: 500000,
          amount_paid_paise: 0,
          status: "pending",
        })
        .select("id")
        .single();

      const getSummary = async (obId = ob.id) => {
        const [{ data: obRow }, { data: pays }] = await Promise.all([
          ownClient.from("payment_obligations").select("amount_paid_paise, balance_paise, status").eq("id", obId).single(),
          ownClient.from("payments").select("entry_type, amount_paise, method").eq("obligation_id", obId),
        ]);
        const net = (pays ?? []).reduce(
          (s, p) => (p.entry_type === "payment" ? s + p.amount_paise : s - p.amount_paise),
          0
        );
        return { obRow, net, pays };
      };

      // P01: Initial Pay Later -> Net ₹0, Outstanding ₹5,000
      let s = await getSummary();
      assert.equal(s.net, 0);
      assert.equal(s.obRow.balance_paise, 500000);

      // P02: Collect ₹2,000 cash -> Net ₹2,000, Outstanding ₹3,000
      const { data: pCash } = await ownClient.rpc("record_manual_payment", {
        p_gym_id: gymA.id, p_membership_id: ms.id, p_amount_paise: 200000, p_method: "cash",
        p_upi_confirmed: false, p_payment_date: "2026-12-07", p_external_reference: null,
        p_notes: "P02", p_idempotency_key: `p02-${suffix}`, p_activate_partial_override: false,
      });
      s = await getSummary();
      assert.equal(s.net, 200000);
      assert.equal(s.obRow.balance_paise, 300000);

      // P03: Collect ₹1,500 Direct UPI -> Net ₹3,500, Outstanding ₹1,500
      const { data: pUpi } = await ownClient.rpc("record_manual_payment", {
        p_gym_id: gymA.id, p_membership_id: ms.id, p_amount_paise: 150000, p_method: "upi_direct",
        p_upi_confirmed: true, p_payment_date: "2026-12-07", p_external_reference: "UPI-3",
        p_notes: "P03", p_idempotency_key: `p03-${suffix}`, p_activate_partial_override: false,
      });
      s = await getSummary();
      assert.equal(s.net, 350000);
      assert.equal(s.obRow.balance_paise, 150000);

      // P04: Edit UPI payment from ₹1,500 to ₹1,200 -> Net ₹3,200, Outstanding ₹1,800
      const { error: e04 } = await ownClient.rpc("edit_manual_payment", {
        p_gym_id: gymA.id, p_payment_id: pUpi.payment_id, p_new_amount_paise: 120000,
        p_new_method: "upi_direct", p_new_payment_date: "2026-12-07", p_reason: "P04 edit",
        p_idempotency_key: `p04-${suffix}`,
      });
      assert.equal(e04, null, `P04 error: ${e04?.message}`);
      s = await getSummary();
      assert.equal(s.net, 320000);
      assert.equal(s.obRow.balance_paise, 180000);

      // P05: Cancel original ₹2,000 cash as recording correction -> Net ₹1,200, Outstanding ₹3,800
      const { error: e05 } = await ownClient.rpc("reverse_payment", {
        p_gym_id: gymA.id, p_payment_id: pCash.payment_id, p_entry_type: "correction", p_reason: "P05 cancel",
      });
      assert.equal(e05, null);
      s = await getSummary();
      assert.equal(s.net, 120000);
      assert.equal(s.obRow.balance_paise, 380000);

      // P06: Collect full remaining ₹3,800 -> Net ₹5,000, Outstanding ₹0
      await ownClient.rpc("record_manual_payment", {
        p_gym_id: gymA.id, p_membership_id: ms.id, p_amount_paise: 380000, p_method: "cash",
        p_upi_confirmed: false, p_payment_date: "2026-12-08", p_external_reference: null,
        p_notes: "P06", p_idempotency_key: `p06-${suffix}`, p_activate_partial_override: false,
      });
      s = await getSummary();
      assert.equal(s.net, 500000);
      assert.equal(s.obRow.balance_paise, 0);
      assert.equal(s.obRow.status, "paid");

      // P09 & P17: Fully paid obligation rejects payment; repeated cancellation rejected
      const { error: e09 } = await ownClient.rpc("record_manual_payment", {
        p_gym_id: gymA.id, p_membership_id: ms.id, p_amount_paise: 10000, p_method: "cash",
        p_upi_confirmed: false, p_payment_date: "2026-12-08", p_external_reference: null,
        p_notes: null, p_idempotency_key: `p09-${suffix}`, p_activate_partial_override: false,
      });
      assert.notEqual(e09, null, "P09: Fully paid obligation rejects payment");

      const { error: e17 } = await ownClient.rpc("reverse_payment", {
        p_gym_id: gymA.id, p_payment_id: pCash.payment_id, p_entry_type: "correction", p_reason: "P17 dup",
      });
      assert.notEqual(e17, null, "P17: Repeated cancellation rejected");

      // P19: Decimal precision ₹999.99 (99999 paise)
      const { data: ms2 } = await ownClient.from("memberships").insert({
        gym_id: gymA.id, member_id: member.id, plan_id: plan.id, plan_name_snapshot: "Decimal",
        agreed_price_paise: 99999, start_date: "2026-12-01", end_date: "2027-01-01", status: "pending_payment",
      }).select("id").single();
      await admin.from("payment_obligations").insert({
        gym_id: gymA.id, member_id: member.id, membership_id: ms2.id, total_due_paise: 99999, amount_paid_paise: 0, status: "pending",
      });
      await ownClient.rpc("record_manual_payment", {
        p_gym_id: gymA.id, p_membership_id: ms2.id, p_amount_paise: 99999, p_method: "upi_direct",
        p_upi_confirmed: true, p_payment_date: "2026-12-08", p_external_reference: null,
        p_notes: "P19", p_idempotency_key: `p19-${suffix}`, p_activate_partial_override: false,
      });

      // P24 & P25: Manager/Trainer cannot edit/cancel; Cross-tenant denied
      const { error: e24Mgr } = await mgrClient.rpc("edit_manual_payment", {
        p_gym_id: gymA.id, p_payment_id: pUpi.payment_id, p_new_amount_paise: 100000,
        p_new_method: "cash", p_new_payment_date: "2026-12-08", p_reason: "Unauth",
      });
      assert.notEqual(e24Mgr, null, "P24: Manager cannot edit payment");

      const { error: e24Trn } = await trnClient.rpc("reverse_payment", {
        p_gym_id: gymA.id, p_payment_id: pUpi.payment_id, p_entry_type: "correction", p_reason: "Unauth",
      });
      assert.notEqual(e24Trn, null, "P24: Trainer cannot reverse payment");

      const { data: crossPays } = await ownBClient.from("payments").select("id").eq("gym_id", gymA.id);
      assert.equal(crossPays?.length ?? 0, 0, "P25: Cross-tenant payment access denied");
    } finally {
      for (const gid of gymIds) await admin.from("gyms").delete().eq("id", gid);
      for (const uid of userIds) await admin.auth.admin.deleteUser(uid);
    }
  }
);
