import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

const envPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([^#=]+?)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const url = process.env.VITE_SUPABASE_URL;
const anonKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !anonKey) {
  console.error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY");
  process.exit(1);
}

const admin = createClient(url, anonKey, { auth: { persistSession: false } });

async function main() {
  const { error: authErr } = await admin.auth.signInWithPassword({
    email: "qa-owner@test.gymos.local",
    password: process.env.QA_TEST_PASSWORD || "GymOsQa!2026",
  });
  if (authErr) throw authErr;
  const { data: gym } = await admin
    .from("gyms")
    .select("id, name")
    .eq("slug", "gym-os-functional-qa")
    .single();
  if (!gym) throw new Error("GYM OS Functional QA not found");

  const { data: trainer } = await admin
    .from("gym_users")
    .select("id, auth_user_id")
    .eq("gym_id", gym.id)
    .eq("role", "trainer")
    .eq("is_active", true)
    .limit(1)
    .single();
  if (!trainer) throw new Error("No active trainer in QA gym");

  const { data: owner } = await admin
    .from("gym_users")
    .select("auth_user_id")
    .eq("gym_id", gym.id)
    .eq("role", "owner")
    .limit(1)
    .single();

  const { data: member } = await admin
    .from("members")
    .select("id, full_name")
    .eq("gym_id", gym.id)
    .limit(1)
    .single();
  if (!member) throw new Error("No member in QA gym");

  const tag = `qa-pt-${Date.now()}`;

  // 1. Set trainer default commission rate to 40%
  await admin.from("trainer_commission_rates").upsert(
    { gym_id: gym.id, trainer_user_id: trainer.id, default_rate_pct: 40 },
    { onConflict: "gym_id,trainer_user_id" },
  );

  // 2. Create PT package & agreement (₹10,000 = 1,000,000 paise, 2 sessions)
  const { data: pkg, error: pkgErr } = await admin
    .from("pt_packages")
    .insert({
      gym_id: gym.id,
      name: `QA PT 2-Session (${tag})`,
      package_type: "session",
      session_count: 2,
      validity_days: 30,
      fee_paise: 1000000,
    })
    .select("id")
    .single();
  if (pkgErr) throw pkgErr;

  // 2 & 3. Create PT agreement + typed PT payment obligation atomically via RPC
  const today = new Date().toISOString().slice(0, 10);
  const { data: agRows, error: agErr } = await admin.rpc(
    "create_pt_agreement_with_obligation",
    {
      p_gym_id: gym.id,
      p_member_id: member.id,
      p_pt_package_id: pkg.id,
      p_package_name_snapshot: `QA PT 2-Session (${tag})`,
      p_package_type: "session",
      p_primary_trainer_user_id: trainer.id,
      p_secondary_trainer_user_ids: [],
      p_agreed_fee_paise: 1000000,
      p_start_date: today,
      p_end_date: null,
      p_purchased_sessions: 2,
      p_commission_rate_override: null,
      p_notes: "QA PT verification",
      p_due_date: today,
    },
  );
  if (agErr) throw agErr;
  const ag = { id: agRows[0].agreement_id };
  const ob = { id: agRows[0].obligation_id };

  // 4. Record confirmed collection ₹6,000 (600,000 paise) via record_pt_payment RPC
  const { data: p1Data, error: p1Err } = await admin.rpc("record_pt_payment", {
    p_gym_id: gym.id,
    p_obligation_id: ob.id,
    p_amount_paise: 600000,
    p_method: "cash",
    p_payment_date: today,
    p_external_reference: null,
    p_notes: "QA PT ₹6,000 collection",
    p_idempotency_key: `idem-${tag}-1`,
    p_upi_confirmed: true,
  });
  if (p1Err) throw p1Err;
  const pay1 = { id: p1Data?.[0]?.payment_id ?? p1Data?.payment_id };

  const { data: commAfterPay } = await admin
    .from("pt_commissions")
    .select("commission_amount_paise, commission_rate_pct, entry_type")
    .eq("pt_agreement_id", ag.id);
  const earned1 = (commAfterPay ?? []).reduce((s, r) => s + r.commission_amount_paise, 0);

  // 5. Change trainer default rate to 30%
  await admin.from("trainer_commission_rates").upsert(
    { gym_id: gym.id, trainer_user_id: trainer.id, default_rate_pct: 30 },
    { onConflict: "gym_id,trainer_user_id" },
  );

  // 6. Refund against original payment via reverse_payment RPC
  const { error: refErr } = await admin.rpc("reverse_payment", {
    p_gym_id: gym.id,
    p_payment_id: pay1.id,
    p_entry_type: "refund",
    p_reason: "QA partial refund",
  });
  if (refErr) throw refErr;

  const { data: commAfterRef } = await admin
    .from("pt_commissions")
    .select("commission_amount_paise, commission_rate_pct, entry_type")
    .eq("pt_agreement_id", ag.id);
  const netComm = (commAfterRef ?? []).reduce((s, r) => s + r.commission_amount_paise, 0);

  // 7. Record commission payout ₹1,500 (150,000 paise)
  const { error: payoutErr } = await admin.from("trainer_commission_payouts").insert({
    gym_id: gym.id,
    trainer_user_id: trainer.id,
    amount_paise: 150000,
    payment_method: "cash",
    payout_date: new Date().toISOString().slice(0, 10),
    idempotency_key: `payout-${tag}`,
    status: "paid",
  });
  if (payoutErr) throw payoutErr;

  // 8. Verify excess payout blocked
  const { error: excessPayoutErr } = await admin.from("trainer_commission_payouts").insert({
    gym_id: gym.id,
    trainer_user_id: trainer.id,
    amount_paise: 100000,
    payment_method: "cash",
    payout_date: new Date().toISOString().slice(0, 10),
    idempotency_key: `payout-excess-${tag}`,
    status: "paid",
  });

  // 9. Session limit & duplicate protection
  await admin.from("pt_sessions").insert({
    gym_id: gym.id,
    pt_agreement_id: ag.id,
    member_id: member.id,
    trainer_user_id: trainer.id,
    session_date: new Date().toISOString().slice(0, 10),
    idempotency_key: `sess-${tag}-1`,
  });
  await admin.from("pt_sessions").insert({
    gym_id: gym.id,
    pt_agreement_id: ag.id,
    member_id: member.id,
    trainer_user_id: trainer.id,
    session_date: new Date().toISOString().slice(0, 10),
    idempotency_key: `sess-${tag}-2`,
  });
  const { error: sess3Err } = await admin.from("pt_sessions").insert({
    gym_id: gym.id,
    pt_agreement_id: ag.id,
    member_id: member.id,
    trainer_user_id: trainer.id,
    session_date: new Date().toISOString().slice(0, 10),
    idempotency_key: `sess-${tag}-3`,
  });

  // 10. Destructive gym deletion guard
  const { error: gymDelErr } = await admin.from("gyms").delete().eq("id", gym.id);

  console.log(
    JSON.stringify(
      {
        earnedAfter6000Paise: earned1,
        netCommissionAfter1000RefundPaise: netComm,
        remainingPayableAfter1500PayoutPaise: netComm - 150000,
        excessPayoutBlocked: Boolean(excessPayoutErr),
        thirdSessionBlocked: Boolean(sess3Err),
        destructiveGymDeleteBlocked: Boolean(gymDelErr),
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
