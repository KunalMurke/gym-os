import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

test.describe("Stage 7 — Unit F2: Isolated 1,200-Row CSV Export", () => {
  test.skip(!SUPABASE_URL || !SERVICE_ROLE_KEY, "Requires live Supabase env");

  test("Export Payment history CSV: 1,200 transaction records and ₹6,00,000 net collections", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const admin = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: gym } = await admin
      .from("gyms")
      .select("id")
      .eq("slug", "f2-scale-1796687778720")
      .single();
    const { data: ownerRow } = await admin
      .from("gym_users")
      .select("auth_user_id")
      .eq("gym_id", gym!.id)
      .eq("role", "owner")
      .single();

    const password = `S7F2Reuse!2026`;
    const { data: uOwner } = await admin.auth.admin.updateUserById(ownerRow!.auth_user_id, {
      password,
    });

    await page.goto("/login");
    await page.getByLabel(/email/i).fill(uOwner.user!.email!);
    await page.getByLabel(/password/i).fill(password);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText("₹6,00,000").first()).toBeVisible({ timeout: 20_000 });

    await page.goto("/reports");
    await expect(page.getByText("₹6,00,000").first()).toBeVisible({ timeout: 20_000 });

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Payment history" }).click(),
    ]);
    const csvPath = await download.path();
    const lines = fs.readFileSync(csvPath!, "utf8").trim().split(/\r?\n/);
    expect(lines.length - 1).toBe(1200);
  });
});
