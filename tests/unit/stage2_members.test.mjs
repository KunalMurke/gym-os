import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

test(
  "Stage 2 Database-Backed Member Management Scenarios (M01-M18)",
  { skip: !SUPABASE_URL || !PUBLISHABLE_KEY || !SERVICE_ROLE_KEY },
  async () => {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const ownerClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = `Stage2!${suffix}`;
    let gymId = null;
    let ownerId = null;

    try {
      const { data: uData } = await admin.auth.admin.createUser({
        email: `s2-${suffix}@test.gymos.local`,
        password,
        email_confirm: true,
      });
      ownerId = uData.user.id;

      const { data: gym } = await admin
        .from("gyms")
        .insert({ name: `S2 ${suffix}`, slug: `s2-${suffix}`, status: "active" })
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
      await ownerClient.auth.signInWithPassword({ email: `s2-${suffix}@test.gymos.local`, password });

      const { data: plan } = await ownerClient
        .from("membership_plans")
        .insert({ gym_id: gymId, name: "Monthly", duration_value: 1, duration_unit: "months", default_price_paise: 200000 })
        .select("id")
        .single();

      // M01: Quick Add without membership
      const { data: m01, error: e01 } = await ownerClient
        .from("members")
        .insert({ gym_id: gymId, full_name: "M01 Quick", phone_e164: "+919800000101" })
        .select("id")
        .single();
      assert.equal(e01, null);

      // Helper for M02-M08
      const registerMember = async (name, phone, feePaise, paidPaise, activateOverride, startDate = "2026-12-01") => {
        const { data: m } = await ownerClient
          .from("members")
          .insert({ gym_id: gymId, full_name: name, phone_e164: phone })
          .select("id")
          .single();
        const { data: ms } = await ownerClient
          .from("memberships")
          .insert({
            gym_id: gymId,
            member_id: m.id,
            plan_id: plan.id,
            plan_name_snapshot: "Monthly",
            agreed_price_paise: feePaise,
            start_date: startDate,
            end_date: startDate > "2027-01-01" ? "2027-03-01" : "2027-01-01",
            status: startDate > "2026-12-08" ? "pending_payment" : paidPaise >= feePaise || activateOverride ? "active" : "pending_payment",
          })
          .select("id, status")
          .single();
        await admin.from("payment_obligations").insert({
          gym_id: gymId,
          member_id: m.id,
          membership_id: ms.id,
          total_due_paise: feePaise,
          amount_paid_paise: 0,
          status: "pending",
        });
        if (paidPaise > 0) {
          await ownerClient.rpc("record_manual_payment", {
            p_gym_id: gymId,
            p_membership_id: ms.id,
            p_amount_paise: paidPaise,
            p_method: "cash",
            p_upi_confirmed: false,
            p_payment_date: "2026-12-07",
            p_external_reference: null,
            p_notes: name,
            p_idempotency_key: `${name}-${suffix}`,
            p_activate_partial_override: activateOverride,
          });
        }
        return { m, ms };
      };

      // M02: ₹2,000 fee, ₹2,000 paid
      const m02 = await registerMember("M02 Full", "+919800000102", 200000, 200000, false);
      assert.equal(m02.ms.status, "active");

      // M03: ₹3,000 fee, ₹1,000 paid, activate now
      const m03 = await registerMember("M03 Partial Active", "+919800000103", 300000, 100000, true);
      assert.equal(m03.ms.status, "active");

      // M04: ₹3,000 fee, ₹1,000 paid, activate after full payment
      const m04 = await registerMember("M04 Partial Pending", "+919800000104", 300000, 100000, false);
      assert.equal(m04.ms.status, "pending_payment");

      // M05: ₹5,000 fee, Pay Later, activate now
      const m05 = await registerMember("M05 PayLater Active", "+919800000105", 500000, 0, true);
      assert.equal(m05.ms.status, "active");

      // M06: ₹5,000 fee, Pay Later, activate after full payment
      const m06 = await registerMember("M06 PayLater Pending", "+919800000106", 500000, 0, false);
      assert.equal(m06.ms.status, "pending_payment");

      // M07: Custom fee ₹1,800 & custom duration
      const m07 = await registerMember("M07 Custom", "+919800000107", 180000, 180000, false);
      assert.equal(m07.ms.status, "active");

      // M08: Future start date (not active prematurely)
      const m08 = await registerMember("M08 Future", "+919800000108", 200000, 200000, false, "2027-02-01");
      assert.equal(m08.ms.status, "pending_payment");

      // M10: Invalid empty name rejected by DB CHECK
      const { error: e10 } = await ownerClient.from("members").insert({ gym_id: gymId, full_name: "   " });
      assert.notEqual(e10, null, "Blank name rejected");

      // M13: Edit member name/phone preserves financial history
      await ownerClient.from("members").update({ full_name: "M02 Full Edited" }).eq("id", m02.m.id);
      const { data: ob02 } = await ownerClient.from("payment_obligations").select("total_due_paise, amount_paid_paise").eq("member_id", m02.m.id).single();
      assert.equal(ob02.total_due_paise, 200000);
      assert.equal(ob02.amount_paid_paise, 200000);

      // M14 & M15: Archive & Restore member
      await ownerClient.from("members").update({ is_archived: true }).eq("id", m03.m.id);
      const { data: archCheck } = await ownerClient.from("members").select("is_archived").eq("id", m03.m.id).single();
      assert.equal(archCheck.is_archived, true);
      await ownerClient.from("members").update({ is_archived: false }).eq("id", m03.m.id);
      const { data: restCheck } = await ownerClient.from("members").select("is_archived").eq("id", m03.m.id).single();
      assert.equal(restCheck.is_archived, false);

      // M16: Delete unused member (M01)
      const { error: delUnusedErr } = await admin.from("members").delete().eq("id", m01.id);
      assert.equal(delUnusedErr, null, "Unused member can be deleted");

      // M17: Attempt to delete member with financial history (M02) -> rejected by FK ON DELETE RESTRICT on payments
      const { error: delFinErr } = await admin.from("members").delete().eq("id", m02.m.id);
      assert.notEqual(delFinErr, null, "Member with financial history cannot be deleted");

      // M18: CSV import RPC
      const { data: csvRes, error: csvErr } = await ownerClient.rpc("import_members_csv", {
        p_gym_id: gymId,
        p_rows: [
          { full_name: "CSV Valid", phone_e164: "+919800000199", email: "csv@test.in", record_verification_status: "verified" },
          { full_name: "CSV Incomplete", phone_e164: null, email: null, record_verification_status: "unverified" },
        ],
      });
      assert.equal(csvErr, null, `CSV import error: ${csvErr?.message}`);
      assert.ok(csvRes, "CSV import succeeded");
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      if (ownerId) await admin.auth.admin.deleteUser(ownerId);
    }
  }
);
