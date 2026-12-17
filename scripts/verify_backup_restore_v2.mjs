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
  await owner.auth.signInWithPassword({ email: "qa-owner@test.gymos.local", password: pw });

  const { data: gym } = await owner
    .from("gyms")
    .select("id, slug")
    .eq("slug", "gym-os-functional-qa")
    .single();

  const { error: exportDenied } = await owner.rpc("admin_export_gym_backup", {
    p_gym_id: gym.id,
  });
  const { error: restoreDenied } = await owner.rpc("admin_restore_gym", {
    p_backup: { gym: { id: gym.id, slug: gym.slug } },
  });

  console.log(
    JSON.stringify(
      {
        nonAdminExportDenied: Boolean(exportDenied),
        nonAdminRestoreDenied: Boolean(restoreDenied),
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
