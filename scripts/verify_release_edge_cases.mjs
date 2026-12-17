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
  const manager = await loginAs("qa-manager@test.gymos.local");
  const trainer = await loginAs("qa-trainer@test.gymos.local");

  const { data: gym } = await owner
    .from("gyms")
    .select("id")
    .eq("slug", "gym-os-functional-qa")
    .single();

  // 1. Overpayment prevention on record_pt_payment
  const { data: ob } = await owner
    .from("payment_obligations")
    .select("id, balance_paise")
    .eq("gym_id", gym.id)
    .eq("obligation_type", "pt")
    .gt("balance_paise", 0)
    .limit(1)
    .single();

  let overpaymentRejected = false;
  if (ob) {
    const { error: overErr } = await owner.rpc("record_pt_payment", {
      p_gym_id: gym.id,
      p_obligation_id: ob.id,
      p_amount_paise: ob.balance_paise + 50000,
      p_method: "cash",
      p_payment_date: new Date().toISOString().slice(0, 10),
      p_external_reference: null,
      p_notes: "Overpayment test",
      p_idempotency_key: `overpay-${Date.now()}`,
      p_upi_confirmed: true,
    });
    overpaymentRejected = Boolean(overErr);
  }

  // 2. Manager & Trainer cannot read gym_expenses
  const { data: mgrExp } = await manager.from("gym_expenses").select("id").eq("gym_id", gym.id);
  const { data: trnExp } = await trainer.from("gym_expenses").select("id").eq("gym_id", gym.id);

  // 3. Cross-tenant Trainer isolation
  const { data: trnCross } = await trainer
    .from("members")
    .select("id")
    .eq("gym_id", "63d356bd-b46f-4b8d-8e55-ee7d0faae542");

  console.log(
    JSON.stringify(
      {
        overpaymentRejected,
        managerExpensesBlocked: (mgrExp?.length ?? 0) === 0,
        trainerExpensesBlocked: (trnExp?.length ?? 0) === 0,
        trainerCrossTenantBlocked: (trnCross?.length ?? 0) === 0,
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
