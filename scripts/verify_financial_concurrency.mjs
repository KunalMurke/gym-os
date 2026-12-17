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

async function main() {
  const owner = createClient(url, anonKey, { auth: { persistSession: false } });
  const { error: authErr } = await owner.auth.signInWithPassword({
    email: "qa-owner@test.gymos.local",
    password: pw,
  });
  if (authErr) throw authErr;

  const { data: gym } = await owner
    .from("gyms")
    .select("id")
    .eq("slug", "gym-os-functional-qa")
    .single();

  const { data: ob } = await owner
    .from("payment_obligations")
    .select("id, balance_paise")
    .eq("gym_id", gym.id)
    .eq("obligation_type", "pt")
    .gt("balance_paise", 200)
    .limit(1)
    .single();

  if (!ob) {
    console.log(JSON.stringify({ skipped: true, reason: "No open PT obligation" }));
    return;
  }

  // Pay 60% of remaining balance twice simultaneously with DIFFERENT idempotency keys
  const amt = Math.ceil(ob.balance_paise * 0.6);
  const today = new Date().toISOString().slice(0, 10);
  const ts = Date.now();

  const [r1, r2] = await Promise.all([
    owner.rpc("record_pt_payment", {
      p_gym_id: gym.id,
      p_obligation_id: ob.id,
      p_amount_paise: amt,
      p_method: "cash",
      p_payment_date: today,
      p_external_reference: null,
      p_notes: "Concurrent diff-key 1",
      p_idempotency_key: `conc-diff-1-${ts}`,
      p_upi_confirmed: true,
    }),
    owner.rpc("record_pt_payment", {
      p_gym_id: gym.id,
      p_obligation_id: ob.id,
      p_amount_paise: amt,
      p_method: "cash",
      p_payment_date: today,
      p_external_reference: null,
      p_notes: "Concurrent diff-key 2",
      p_idempotency_key: `conc-diff-2-${ts}`,
      p_upi_confirmed: true,
    }),
  ]);

  const successes = [r1, r2].filter((r) => !r.error).length;
  const failures = [r1, r2].filter((r) => Boolean(r.error)).length;

  console.log(
    JSON.stringify(
      {
        simultaneousDifferentKeysOneSucceeded: successes === 1 && failures === 1,
        successes,
        failures,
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
