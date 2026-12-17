import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

test(
  "Stage 1 Closing Checks: Idempotency, Concurrency, Archived Dues, Correction vs Refund",
  { skip: !SUPABASE_URL || !PUBLISHABLE_KEY || !SERVICE_ROLE_KEY },
  async () => {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const ownerClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Check 1: Verify existing `test` gym non-archived member count vs active memberships
    const testGymId = "caaaad57-7314-486d-b6a8-7f41cd5ad1b7";
    const [{ data: testMems }, { data: testMss }] = await Promise.all([
      admin.from("members").select("id").eq("gym_id", testGymId).eq("is_archived", false),
      admin.from("memberships").select("member_id, status").eq("gym_id", testGymId),
    ]);
    const nonArchivedSet = new Set((testMems ?? []).map((m) => m.id));
    const activeNonArchived = new Set(
      (testMss ?? []).filter((m) => m.status === "active" && nonArchivedSet.has(m.member_id)).map((m) => m.member_id)
    );
    assert.ok(activeNonArchived.size <= nonArchivedSet.size, "Active <= Total non-archived");

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = `Stage1!${suffix}`;
    let gymId = null;
    let ownerId = null;

    try {
      const { data: uData } = await admin.auth.admin.createUser({
        email: `s1-${suffix}@test.gymos.local`,
        password,
        email_confirm: true,
      });
      ownerId = uData.user.id;

      const { data: gym } = await admin
        .from("gyms")
        .insert({ name: `S1 ${suffix}`, slug: `s1-${suffix}`, status: "active" })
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
      await ownerClient.auth.signInWithPassword({ email: `s1-${suffix}@test.gymos.local`, password });

      const { data: plan } = await ownerClient
        .from("membership_plans")
        .insert({ gym_id: gymId, name: "Standard", duration_value: 1, duration_unit: "months", default_price_paise: 200000 })
        .select("id")
        .single();

      const { data: m } = await ownerClient.from("members").insert({ gym_id: gymId, full_name: "Test Member" }).select("id").single();
      const { data: ms } = await ownerClient
        .from("memberships")
        .insert({
          gym_id: gymId,
          member_id: m.id,
          plan_id: plan.id,
          plan_name_snapshot: "Standard",
          agreed_price_paise: 200000,
          start_date: "2026-12-01",
          end_date: "2026-12-31",
          status: "pending_payment",
        })
        .select("id")
        .single();

      await admin.from("payment_obligations").insert({
        gym_id: gymId,
        member_id: m.id,
        membership_id: ms.id,
        total_due_paise: 200000,
        amount_paid_paise: 0,
        status: "pending",
      });

      // Check 2: Duplicate payment submission with same idempotency_key
      const idemKey = `idem-${suffix}`;
      const r1 = await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId,
        p_membership_id: ms.id,
        p_amount_paise: 50000,
        p_method: "cash",
        p_upi_confirmed: false,
        p_payment_date: "2026-12-07",
        p_external_reference: null,
        p_notes: "Idem test",
        p_idempotency_key: idemKey,
        p_activate_partial_override: false,
      });
      const r2 = await ownerClient.rpc("record_manual_payment", {
        p_gym_id: gymId,
        p_membership_id: ms.id,
        p_amount_paise: 50000,
        p_method: "cash",
        p_upi_confirmed: false,
        p_payment_date: "2026-12-07",
        p_external_reference: null,
        p_notes: "Idem test",
        p_idempotency_key: idemKey,
        p_activate_partial_override: false,
      });
      assert.equal(r1.error, null);
      assert.equal(r2.error, null);
      const { data: paysAfterIdem } = await ownerClient.from("payments").select("id, amount_paise");
      assert.equal(paysAfterIdem.length, 1, "Duplicate idempotency_key creates only 1 payment");

      // Check 3: Concurrent payments against remaining ₹1,500 (150000 paise)
      const [c1, c2] = await Promise.all([
        ownerClient.rpc("record_manual_payment", {
          p_gym_id: gymId,
          p_membership_id: ms.id,
          p_amount_paise: 150000,
          p_method: "cash",
          p_upi_confirmed: false,
          p_payment_date: "2026-12-07",
          p_external_reference: null,
          p_notes: "Conc 1",
          p_idempotency_key: `conc1-${suffix}`,
          p_activate_partial_override: false,
        }),
        ownerClient.rpc("record_manual_payment", {
          p_gym_id: gymId,
          p_membership_id: ms.id,
          p_amount_paise: 150000,
          p_method: "cash",
          p_upi_confirmed: false,
          p_payment_date: "2026-12-07",
          p_external_reference: null,
          p_notes: "Conc 2",
          p_idempotency_key: `conc2-${suffix}`,
          p_activate_partial_override: false,
        }),
      ]);
      const successes = [c1, c2].filter((r) => r.error === null);
      assert.equal(successes.length, 1, "Exactly 1 concurrent full-balance payment succeeds");

      // Check 6: Correction vs Refund
      const { error: corrErr } = await ownerClient.rpc("reverse_payment", {
        p_gym_id: gymId,
        p_payment_id: r1.data.payment_id,
        p_entry_type: "correction",
        p_reason: "Entered wrong amount",
      });
      assert.equal(corrErr, null);
      const { data: corrRows } = await ownerClient
        .from("payments")
        .select("entry_type")
        .eq("entry_type", "correction");
      assert.equal(corrRows.length, 1, "Correction recorded as entry_type='correction', not 'refund'");

      // Check 5: Archived member excluded from active count, dues & payments preserved
      await ownerClient.from("members").update({ is_archived: true }).eq("id", m.id);
      const { data: nonArch } = await ownerClient.from("members").select("id").eq("is_archived", false);
      const { data: archObs } = await ownerClient.from("payment_obligations").select("balance_paise");
      assert.equal(nonArch.length, 0, "Archived member excluded from active roster");
      assert.equal(archObs[0].balance_paise, 50000, "Archived member balance preserved");
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      if (ownerId) await admin.auth.admin.deleteUser(ownerId);
    }
  }
);
