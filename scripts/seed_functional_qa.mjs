import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

function loadEnvLocal() {
  const p = path.resolve(".env.local");
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([^=]+)=(.*)$/);
    if (m && !process.env[m[1].trim()]) {
      process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, "");
    }
  }
}

loadEnvLocal();

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error("Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const SLUG = "gym-os-functional-qa";
const QA_PASS = process.env.QA_TEST_PASSWORD || "GymOsQa!2026";

async function ensureUser(email, fullName) {
  const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  const existing = (list?.users ?? []).find((u) => u.email === email);
  if (existing) {
    await admin.auth.admin.updateUserById(existing.id, { password: QA_PASS });
    return existing.id;
  }
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: QA_PASS,
    email_confirm: true,
    user_metadata: { full_name: fullName, password_set: true },
  });
  if (error || !data.user) throw new Error(`createUser ${email}: ${error?.message}`);
  return data.user.id;
}

async function main() {
  let { data: gym } = await admin.from("gyms").select("id, name, slug").eq("slug", SLUG).maybeSingle();
  if (!gym) {
    const { data: created, error } = await admin
      .from("gyms")
      .insert({ name: "GYM OS Functional QA", slug: SLUG, status: "active", timezone: "Asia/Kolkata" })
      .select("id, name, slug")
      .single();
    if (error) throw new Error(`gym insert: ${error.message}`);
    gym = created;
    await admin.from("gym_settings").insert({ gym_id: gym.id, default_due_days_from_start: 7 });
  }

  const ownerId = await ensureUser("qa-owner@test.gymos.local", "QA Owner");
  const managerId = await ensureUser("qa-manager@test.gymos.local", "QA Manager");
  const trainerId = await ensureUser("qa-trainer@test.gymos.local", "QA Trainer");

  await admin.from("gym_users").upsert(
    [
      {
        gym_id: gym.id,
        auth_user_id: ownerId,
        role: "owner",
        display_name: "QA Owner",
        invited_email: "qa-owner@test.gymos.local",
        invitation_status: "accepted",
        is_active: true,
        permissions: {},
      },
      {
        gym_id: gym.id,
        auth_user_id: managerId,
        role: "manager",
        display_name: "QA Manager",
        invited_email: "qa-manager@test.gymos.local",
        invitation_status: "accepted",
        is_active: true,
        permissions: { record_payments: true, manage_members: true },
      },
      {
        gym_id: gym.id,
        auth_user_id: trainerId,
        role: "trainer",
        display_name: "QA Trainer",
        invited_email: "qa-trainer@test.gymos.local",
        invitation_status: "accepted",
        is_active: true,
        permissions: {},
      },
    ],
    { onConflict: "gym_id,auth_user_id" }
  );

  const { count: existingMembers } = await admin
    .from("members")
    .select("id", { count: "exact", head: true })
    .eq("gym_id", gym.id);

  if ((existingMembers ?? 0) >= 60) {
    console.log(JSON.stringify({ status: "reused", gymId: gym.id, slug: gym.slug, members: existingMembers }));
    return;
  }

  const { data: plans } = await admin
    .from("membership_plans")
    .insert([
      { gym_id: gym.id, name: "Monthly", duration_value: 1, duration_unit: "months", default_price_paise: 200000 },
      { gym_id: gym.id, name: "Quarterly", duration_value: 3, duration_unit: "months", default_price_paise: 500000 },
      { gym_id: gym.id, name: "Half-Yearly", duration_value: 6, duration_unit: "months", default_price_paise: 900000 },
      { gym_id: gym.id, name: "Yearly", duration_value: 1, duration_unit: "years", default_price_paise: 1500000 },
    ])
    .select("id, name, default_price_paise");

  const today = new Date().toISOString().slice(0, 10);
  const pastDue = new Date(Date.now() - 5 * 86400_000).toISOString().slice(0, 10);
  const upcomingDue = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10);
  const activeEnd = new Date(Date.now() + 25 * 86400_000).toISOString().slice(0, 10);
  const expiredStart = new Date(Date.now() - 35 * 86400_000).toISOString().slice(0, 10);
  const expiredEnd = new Date(Date.now() - 3 * 86400_000).toISOString().slice(0, 10);

  const memberPayload = Array.from({ length: 60 }, (_, i) => ({
    gym_id: gym.id,
    full_name: `QA Member ${String(i + 1).padStart(2, "0")}`,
    phone_e164: `+9197${String(10000000 + i + 1).slice(-8)}`,
    is_archived: i === 58 || i === 59,
    record_verification_status: i === 56 || i === 57 ? "unverified" : "verified",
  }));
  const { data: members, error: mErr } = await admin.from("members").insert(memberPayload).select("id");
  if (mErr) throw new Error(`members: ${mErr.message}`);

  // 55 members get plans (5 members have No Plan: indices 50..54); members 0..4 get 2 obligations
  const msPayload = [];
  for (let i = 0; i < 60; i++) {
    if (i >= 50 && i <= 54) continue;
    const plan = plans[i % plans.length];
    const isExpired = i >= 45 && i <= 49;
    msPayload.push({
      gym_id: gym.id,
      member_id: members[i].id,
      plan_id: plan.id,
      plan_name_snapshot: plan.name,
      agreed_price_paise: 200000,
      start_date: isExpired ? expiredStart : today,
      end_date: isExpired ? expiredEnd : activeEnd,
      status: isExpired ? "expired" : "active",
      verification_status: i === 56 || i === 57 ? "unverified" : "verified",
    });
    if (i < 5) {
      msPayload.push({
        gym_id: gym.id,
        member_id: members[i].id,
        plan_id: plans[1].id,
        plan_name_snapshot: "Quarterly",
        agreed_price_paise: 200000,
        start_date: isExpired ? expiredStart : today,
        end_date: activeEnd,
        status: "active",
        verification_status: "verified",
      });
    }
  }
  const { data: memberships, error: msErr } = await admin
    .from("memberships")
    .insert(msPayload)
    .select("id, member_id");
  if (msErr) throw new Error(`memberships: ${msErr.message}`);

  const obPayload = memberships.map((ms, idx) => {
    const isPaid = idx < 15;
    const isPartial = idx >= 15 && idx < 45;
    const dueDate =
      idx % 4 === 0 ? pastDue : idx % 4 === 1 ? today : idx % 4 === 2 ? upcomingDue : null;
    return {
      gym_id: gym.id,
      member_id: ms.member_id,
      membership_id: ms.id,
      total_due_paise: 200000,
      amount_paid_paise: isPaid ? 200000 : isPartial ? 100000 : 0,
      due_date: dueDate,
      status: isPaid ? "paid" : isPartial ? (dueDate === pastDue ? "overdue" : "partial") : "pending",
    };
  });
  const { data: obligations, error: obErr } = await admin
    .from("payment_obligations")
    .insert(obPayload)
    .select("id, member_id, amount_paid_paise");
  if (obErr) throw new Error(`obligations: ${obErr.message}`);

  const payPayload = [];
  let tx = 0;
  for (const ob of obligations) {
    const count = ob.amount_paid_paise === 200000 ? 4 : ob.amount_paid_paise === 100000 ? 2 : 0;
    for (let k = 0; k < count; k++) {
      tx++;
      payPayload.push({
        gym_id: gym.id,
        member_id: ob.member_id,
        obligation_id: ob.id,
        entry_type: "payment",
        amount_paise: 50000,
        method: tx % 2 === 0 ? "cash" : "upi_direct",
        payment_date: today,
        receipt_number: `QA-${String(tx).padStart(4, "0")}`,
        idempotency_key: `qa-seed-${tx}`,
        payload_hash: `qa-hash-${tx}`,
        remaining_balance_after_paise: 200000 - (k + 1) * 50000,
        recorded_by_user_id: ownerId,
      });
    }
  }
  const { error: pErr } = await admin.from("payments").insert(payPayload);
  if (pErr) throw new Error(`payments: ${pErr.message}`);

  await admin.from("payment_submissions").insert([
    {
      gym_id: gym.id,
      member_id: members[20].id,
      membership_id: memberships[20].id,
      obligation_id: obligations[20].id,
      submitted_by: managerId,
      amount_paise: 50000,
      payment_method: "cash",
      notes: "QA pending submission",
      status: "pending",
    },
    {
      gym_id: gym.id,
      member_id: members[21].id,
      membership_id: memberships[21].id,
      obligation_id: obligations[21].id,
      submitted_by: managerId,
      amount_paise: 50000,
      payment_method: "upi",
      notes: "QA rejected submission",
      status: "rejected",
      rejection_reason: "UTR mismatch",
    },
  ]);

  console.log(
    JSON.stringify({
      status: "seeded",
      gymId: gym.id,
      slug: gym.slug,
      members: members.length,
      memberships: memberships.length,
      obligations: obligations.length,
      payments: payPayload.length,
    })
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
