import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SHOT_DIR = path.resolve("qa-screenshots-ui-v2");

test.describe("Stage 7 — Consolidated UI/UX Screenshots", () => {
  test.skip(!SUPABASE_URL || !SERVICE_ROLE_KEY, "Requires live Supabase env");

  test("Capture populated dark, light, and 390px mobile screenshots", async ({ page }) => {
    test.setTimeout(120_000);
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
    await page.screenshot({ path: path.join(SHOT_DIR, "01-login-dark.png"), fullPage: false });

    await page.getByLabel(/email/i).fill(uOwner.user!.email!);
    await page.getByRole("textbox", { name: "Password" }).fill(password);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText(/₹6,00,/).first()).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, "02-dashboard-dark.png"), fullPage: false });

    await page.goto("/members");
    await expect(page.getByText(/F2 Member \d+/).first()).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, "03-members-dark.png"), fullPage: false });

    await page.getByText(/F2 Member \d+/).first().click();
    await expect(page.getByText("Total Member Outstanding:")).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, "04-member-profile-dark.png"), fullPage: false });

    await page.goto("/renewals");
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(SHOT_DIR, "05-renewals-dark.png"), fullPage: false });

    await page.goto("/payments");
    await expect(page.getByText(/Page 1 \/ 2[45]/).first()).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, "06-payments-dark.png"), fullPage: false });

    await page.goto("/pending-payments");
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(SHOT_DIR, "07-pending-payments-dark.png"), fullPage: false });

    await page.goto("/staff");
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(SHOT_DIR, "08-staff-dark.png"), fullPage: false });

    // Light mode Dashboard
    await page.goto("/");
    await expect(page.getByText(/₹6,00,/).first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /light/i }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOT_DIR, "09-dashboard-light.png"), fullPage: false });

    // 390px Mobile Dashboard
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(SHOT_DIR, "10-dashboard-mobile-390.png"), fullPage: false });
  });
});
