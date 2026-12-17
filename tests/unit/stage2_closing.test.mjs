import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

function normalizeIndianPhone(raw) {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `+91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  return `+${digits}`;
}

test(
  "Stage 2 Closing Checks: M09 Normalization, M11/M12 Idempotency, Future Paid Lifecycle",
  { skip: !SUPABASE_URL || !PUBLISHABLE_KEY || !SERVICE_ROLE_KEY },
  async () => {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const ownerClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // M09: Phone normalization
    assert.equal(normalizeIndianPhone("98000 00109"), "+919800000109");
    assert.equal(normalizeIndianPhone("+91 98000-00109"), "+919800000109");
    assert.equal(normalizeIndianPhone("09800000109"), "+919800000109");

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = `S2Close!${suffix}`;
    let gymId = null;
    let ownerId = null;

    try {
      const { data: uData } = await admin.auth.admin.createUser({
        email: `s2c-${suffix}@test.gymos.local`,
        password,
        email_confirm: true,
      });
      ownerId = uData.user.id;

      const { data: gym } = await admin
        .from("gyms")
        .insert({ name: `S2C ${suffix}`, slug: `s2c-${suffix}`, status: "active" })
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
      await ownerClient.auth.signInWithPassword({ email: `s2c-${suffix}@test.gymos.local`, password });

      const { data: plan } = await ownerClient
        .from("membership_plans")
        .insert({ gym_id: gymId, name: "Monthly", duration_value: 1, duration_unit: "months", default_price_paise: 200000 })
        .select("id")
        .single();

      // M09: Duplicate phone detection
      await ownerClient.from("members").insert({
        gym_id: gymId,
        full_name: "Existing Member",
        phone_e164: normalizeIndianPhone("98000 00109"),
      });
      const { data: dupCheck } = await ownerClient
        .from("members")
        .select("id")
        .eq("gym_id", gymId)
        .eq("phone_e164", normalizeIndianPhone("+91 9800000109"));
      assert.equal(dupCheck.length, 1, "Normalized phone detects existing member");

      // M11 & M12: Repeated/concurrent registration payment idempotency + Future Paid Membership
      const { data: mFut } = await ownerClient
        .from("members")
        .insert({ gym_id: gymId, full_name: "Future Paid Member", phone_e164: "+919800000110" })
        .select("id")
        .single();
      const { data: msFut } = await ownerClient
        .from("memberships")
        .insert({
          gym_id: gymId,
          member_id: mFut.id,
          plan_id: plan.id,
          plan_name_snapshot: "Monthly",
          agreed_price_paise: 200000,
          start_date: "2027-02-01",
          end_date: "2027-03-01",
          status: "pending_payment",
        })
        .select("id")
        .single();
      await admin.from("payment_obligations").insert({
        gym_id: gymId,
        member_id: mFut.id,
        membership_id: msFut.id,
        total_due_paise: 200000,
        amount_paid_paise: 0,
        status: "pending",
      });

      const idem = `m11-m12-${suffix}`;
      const [p1, p2] = await Promise.all([
        ownerClient.rpc("record_manual_payment", {
          p_gym_id: gymId,
          p_membership_id: msFut.id,
          p_amount_paise: 200000,
          p_method: "cash",
          p_upi_confirmed: false,
          p_payment_date: "2026-12-07",
          p_external_reference: null,
          p_notes: "Future full pay",
          p_idempotency_key: idem,
          p_activate_partial_override: false,
        }),
        ownerClient.rpc("record_manual_payment", {
          p_gym_id: gymId,
          p_membership_id: msFut.id,
          p_amount_paise: 200000,
          p_method: "cash",
          p_upi_confirmed: false,
          p_payment_date: "2026-12-07",
          p_external_reference: null,
          p_notes: "Future full pay",
          p_idempotency_key: idem,
          p_activate_partial_override: false,
        }),
      ]);
      assert.equal(p1.error, null);
      assert.equal(p2.error, null);

      const [{ data: pays }, { data: ob }] = await Promise.all([
        ownerClient.from("payments").select("id").eq("member_id", mFut.id),
        ownerClient.from("payment_obligations").select("balance_paise, status").eq("membership_id", msFut.id).single(),
      ]);
      assert.equal(pays.length, 1, "Repeated/concurrent idempotency_key creates 1 payment");
      assert.equal(ob.balance_paise, 0, "Future paid membership has ₹0 outstanding");
      assert.equal(ob.status, "paid", "Future paid membership has payment status 'paid'");
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      if (ownerId) await admin.auth.admin.deleteUser(ownerId);
    }
  }
);
