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

const client = createClient(url, anonKey, { auth: { persistSession: false } });

async function main() {
  const { error: authErr } = await client.auth.signInWithPassword({
    email: "qa-owner@test.gymos.local",
    password: process.env.QA_TEST_PASSWORD || "GymOsQa!2026",
  });
  if (authErr) throw authErr;

  const { data: gym } = await client
    .from("gyms")
    .select("id")
    .eq("slug", "gym-os-functional-qa")
    .single();
  if (!gym) throw new Error("GYM OS Functional QA not found");

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const today = now.toISOString().slice(0, 10);
  const tag = `t4-${Date.now()}`;

  // 1. Baseline summary
  const { data: baseRows, error: baseErr } = await client.rpc(
    "get_monthly_revenue_profit_summary",
    { p_gym_id: gym.id, p_year: year, p_month: month },
  );
  if (baseErr) throw baseErr;
  const base = baseRows[0];

  // 2. Get trainer & member
  const { data: trainer } = await client
    .from("gym_users")
    .select("id")
    .eq("gym_id", gym.id)
    .eq("role", "trainer")
    .eq("is_active", true)
    .limit(1)
    .single();
  const { data: member } = await client
    .from("members")
    .select("id")
    .eq("gym_id", gym.id)
    .limit(1)
    .single();

  // Set trainer rate to 40%
  await client.from("trainer_commission_rates").upsert(
    { gym_id: gym.id, trainer_user_id: trainer.id, default_rate_pct: 40 },
    { onConflict: "gym_id,trainer_user_id" },
  );

  // Create PT agreement ₹10,000 + collect ₹6,000
  const { data: agRows, error: agErr } = await client.rpc(
    "create_pt_agreement_with_obligation",
    {
      p_gym_id: gym.id,
      p_member_id: member.id,
      p_pt_package_id: null,
      p_package_name_snapshot: `QA T4 PT (${tag})`,
      p_package_type: "duration",
      p_primary_trainer_user_id: trainer.id,
      p_secondary_trainer_user_ids: [],
      p_agreed_fee_paise: 1000000,
      p_start_date: today,
      p_end_date: null,
      p_purchased_sessions: null,
      p_commission_rate_override: 40,
      p_notes: "Task 4 verification",
      p_due_date: today,
    },
  );
  if (agErr) throw agErr;

  const { error: payErr } = await client.rpc("record_pt_payment", {
    p_gym_id: gym.id,
    p_obligation_id: agRows[0].obligation_id,
    p_amount_paise: 600000,
    p_method: "cash",
    p_payment_date: today,
    p_external_reference: null,
    p_notes: "Task 4 PT ₹6,000",
    p_idempotency_key: `t4-pay-${tag}`,
    p_upi_confirmed: true,
  });
  if (payErr) throw payErr;

  // Authorised commission payout ₹1,500
  const { error: payoutErr } = await client.from("trainer_commission_payouts").insert({
    gym_id: gym.id,
    trainer_user_id: trainer.id,
    amount_paise: 150000,
    payment_method: "cash",
    payout_date: today,
    idempotency_key: `t4-payout-${tag}`,
    status: "paid",
  });
  if (payoutErr) throw payoutErr;

  // Fixed expense ₹2,000 + Variable expense ₹500
  const { error: exp1Err } = await client.from("gym_expenses").insert({
    gym_id: gym.id,
    expense_name: `QA Fixed Rent (${tag})`,
    category: "Rent",
    classification: "fixed",
    amount_paise: 200000,
    payment_date: today,
    payment_method: "bank_transfer",
    idempotency_key: `t4-exp1-${tag}`,
    status: "confirmed",
  });
  if (exp1Err) throw exp1Err;

  const { error: exp2Err } = await client.from("gym_expenses").insert({
    gym_id: gym.id,
    expense_name: `QA Var Supplies (${tag})`,
    category: "Supplies",
    classification: "variable",
    amount_paise: 50000,
    payment_date: today,
    payment_method: "cash",
    idempotency_key: `t4-exp2-${tag}`,
    status: "confirmed",
  });
  if (exp2Err) throw exp2Err;

  // Duplicate idempotency check
  const { error: dupExpErr } = await client.from("gym_expenses").insert({
    gym_id: gym.id,
    expense_name: `QA Var Supplies (${tag})`,
    category: "Supplies",
    classification: "variable",
    amount_paise: 50000,
    payment_date: today,
    payment_method: "cash",
    idempotency_key: `t4-exp2-${tag}`,
    status: "confirmed",
  });

  // After summary
  const { data: afterRows, error: afterErr } = await client.rpc(
    "get_monthly_revenue_profit_summary",
    { p_gym_id: gym.id, p_year: year, p_month: month },
  );
  if (afterErr) throw afterErr;
  const after = afterRows[0];

  // 6-month series
  const { data: seriesRows, error: seriesErr } = await client.rpc(
    "get_six_month_revenue_profit_series",
    { p_gym_id: gym.id, p_end_year: year, p_end_month: month },
  );
  if (seriesErr) throw seriesErr;

  // Manager restriction check
  const mgrClient = createClient(url, anonKey, { auth: { persistSession: false } });
  await mgrClient.auth.signInWithPassword({
    email: "qa-manager@test.gymos.local",
    password: process.env.QA_TEST_PASSWORD || "GymOsQa!2026",
  });
  const { error: mgrRpcErr } = await mgrClient.rpc(
    "get_monthly_revenue_profit_summary",
    { p_gym_id: gym.id, p_year: year, p_month: month },
  );

  console.log(
    JSON.stringify(
      {
        deltaPtCollectionsPaise: after.net_pt_collections_paise - base.net_pt_collections_paise,
        deltaFixedExpensesPaise: after.fixed_expenses_paid_paise - base.fixed_expenses_paid_paise,
        deltaVariableExpensesPaise: after.variable_expenses_paid_paise - base.variable_expenses_paid_paise,
        deltaCommissionPayoutsPaise: after.commission_payouts_paise - base.commission_payouts_paise,
        deltaCommissionEarnedPaise: after.commission_earned_period_paise - base.commission_earned_period_paise,
        deltaOutstandingCommissionPaise: after.outstanding_commission_liability_paise - base.outstanding_commission_liability_paise,
        deltaCashSurplusPaise: after.cash_operating_surplus_paise - base.cash_operating_surplus_paise,
        duplicateExpenseBlocked: Boolean(dupExpErr),
        sixMonthSeriesCount: seriesRows?.length ?? 0,
        managerDeniedFinancials: Boolean(mgrRpcErr),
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
