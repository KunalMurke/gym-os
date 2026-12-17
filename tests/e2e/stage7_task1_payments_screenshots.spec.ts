import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SHOT_DIR = path.resolve("qa-screenshots-ui-v2");

test.describe("Stage 7 — Task 1: Payments & Pending Payments Screenshots", () => {
  test.skip(!SUPABASE_URL || !SERVICE_ROLE_KEY, "Requires live Supabase env");

  test("Capture Payments desktop, Pending Payments desktop, Collect Payment, and 390px mobile", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    fs.mkdirSync(SHOT_DIR, { recursive: true });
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

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(uOwner.user!.email!);
    await page.getByRole("textbox", { name: "Password" }).fill(password);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText(/₹6,00,/).first()).toBeVisible({ timeout: 20_000 });

    // 1. Payments desktop
    await page.goto("/payments");
    await expect(page.getByText(/Page 1 \/ 2[45]/).first()).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, "task1-payments-desktop.png"), fullPage: false });

    // 2. Collect Payment interface
    await page.getByRole("button", { name: /record payment/i }).click();
    await expect(page.getByText("Record payment")).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, "task1-collect-payment.png"), fullPage: false });

    // 3. Pending Payments desktop
    await page.goto("/pending-payments");
    await expect(page.getByText(/Page 1 \//).first()).toBeVisible({ timeout: 20_000 });
    await page.screenshot({
      path: path.join(SHOT_DIR, "task1-pending-payments-desktop.png"),
      fullPage: false,
    });

    // 4. Payments 390px mobile
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/payments");
    await expect(page.getByText(/Page 1 \/ 2[45]/).first()).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, "task1-payments-mobile-390.png"), fullPage: false });
  });
});
