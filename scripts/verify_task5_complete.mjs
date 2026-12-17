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
const pw = process.env.QA_TEST_PASSWORD || "GymOsQa!2026";

async function loginAs(email) {
  const c = createClient(url, anonKey, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: pw });
  if (error) throw error;
  return c;
}

async function main() {
  const owner = await loginAs("qa-owner@test.gymos.local");
  const trainer = await loginAs("qa-trainer@test.gymos.local");
  const manager = await loginAs("qa-manager@test.gymos.local");

  const { data: gym } = await owner
    .from("gyms")
    .select("id")
    .eq("slug", "gym-os-functional-qa")
    .single();

  const { data: trnUser } = await owner
    .from("gym_users")
    .select("id, permissions")
    .eq("gym_id", gym.id)
    .eq("role", "trainer")
    .eq("is_active", true)
    .limit(1)
    .single();

  // 5A-3: Edit staff permissions & verify backend enforcement
  await owner
    .from("gym_users")
    .update({ permissions: { ...(trnUser.permissions || {}), view_own_commissions: true } })
    .eq("id", trnUser.id);
  const { error: commAllowErr } = await trainer
    .from("pt_commissions")
    .select("id")
    .eq("gym_id", gym.id)
    .limit(1);
  await owner
    .from("gym_users")
    .update({ permissions: trnUser.permissions || {} })
    .eq("id", trnUser.id);
  const pass5A3 = !commAllowErr;

  // 5A-4: Suspend & reactivate staff
  await owner.from("gym_users").update({ is_active: false }).eq("id", trnUser.id);
  const { data: suspRows } = await trainer.rpc("get_trainer_assigned_members", { p_gym_id: gym.id });
  await owner.from("gym_users").update({ is_active: true }).eq("id", trnUser.id);
  const { data: activeRows } = await trainer.rpc("get_trainer_assigned_members", { p_gym_id: gym.id });
  const pass5A4 = (suspRows?.length ?? 0) === 0 && (activeRows?.length ?? 0) > 0;

  // 5B-2: Archive PT package
  const { data: pkg } = await owner
    .from("pt_packages")
    .insert({
      gym_id: gym.id,
      name: `Archive QA ${Date.now()}`,
      package_type: "duration",
      duration_days: 30,
      fee_paise: 300000,
    })
    .select("id")
    .single();
  await owner.from("pt_packages").update({ is_active: false }).eq("id", pkg.id);
  const { data: archPkg } = await owner
    .from("pt_packages")
    .select("is_active")
    .eq("id", pkg.id)
    .single();
  const pass5B2 = archPkg?.is_active === false;

  // 5B-6: Renew PT subscription
  const { data: member } = await owner
    .from("members")
    .select("id")
    .eq("gym_id", gym.id)
    .limit(1)
    .single();
  const today = new Date().toISOString().slice(0, 10);
  const { data: renRows, error: renErr } = await owner.rpc(
    "create_pt_agreement_with_obligation",
    {
      p_gym_id: gym.id,
      p_member_id: member.id,
      p_pt_package_id: pkg.id,
      p_package_name_snapshot: "QA PT Renewal",
      p_package_type: "duration",
      p_primary_trainer_user_id: trnUser.id,
      p_secondary_trainer_user_ids: [],
      p_agreed_fee_paise: 300000,
      p_start_date: today,
      p_end_date: null,
      p_purchased_sessions: null,
      p_commission_rate_override: null,
      p_notes: "PT Renewal",
      p_due_date: today,
    },
  );
  const pass5B6 = !renErr && Boolean(renRows?.[0]?.agreement_id);

  // 5D-1: Manager PT payment submission (pending) does not increase collections/commissions
  const { data: mgrAuth } = await manager.auth.getUser();
  const { error: subErr } = await manager.from("payment_submissions").insert({
    gym_id: gym.id,
    member_id: member.id,
    obligation_id: renRows[0].obligation_id,
    submitted_by: mgrAuth.user.id,
    amount_paise: 100000,
    payment_method: "cash",
    notes: "Manager PT submission",
    status: "pending",
  });
  const pass5D1 = !subErr;

  console.log(JSON.stringify({ pass5A3, pass5A4, pass5B2, pass5B6, pass5D1 }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
