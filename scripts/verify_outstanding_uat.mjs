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

  // 1. Cross-tenant isolation: qa-owner cannot read Backup Recovery Test (63d356bd-b46f-4b8d-8e55-ee7d0faae542)
  const otherGymId = "63d356bd-b46f-4b8d-8e55-ee7d0faae542";
  const { data: crossMembers } = await owner
    .from("members")
    .select("id")
    .eq("gym_id", otherGymId);
  const { error: crossRpcErr } = await owner.rpc("get_dashboard_metrics", {
    p_gym_id: otherGymId,
  });

  // 2. Concurrent / duplicate payment idempotency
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
    .gt("balance_paise", 100)
    .limit(1)
    .single();

  let concurrentIdempotentPass = false;
  if (ob) {
    const key = `uat-conc-${Date.now()}`;
    const today = new Date().toISOString().slice(0, 10);
    const [r1, r2] = await Promise.all([
      owner.rpc("record_pt_payment", {
        p_gym_id: gym.id,
        p_obligation_id: ob.id,
        p_amount_paise: 100,
        p_method: "cash",
        p_payment_date: today,
        p_external_reference: null,
        p_notes: "UAT concurrent idempotency",
        p_idempotency_key: key,
        p_upi_confirmed: true,
      }),
      owner.rpc("record_pt_payment", {
        p_gym_id: gym.id,
        p_obligation_id: ob.id,
        p_amount_paise: 100,
        p_method: "cash",
        p_payment_date: today,
        p_external_reference: null,
        p_notes: "UAT concurrent idempotency",
        p_idempotency_key: key,
        p_upi_confirmed: true,
      }),
    ]);
    const id1 = r1.data?.[0]?.payment_id;
    const id2 = r2.data?.[0]?.payment_id;
    concurrentIdempotentPass = Boolean(id1 && id1 === id2);
  }

  console.log(
    JSON.stringify(
      {
        crossTenantMembersEmpty: (crossMembers?.length ?? 0) === 0,
        crossTenantRpcDenied: Boolean(crossRpcErr),
        concurrentIdempotentPass,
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
