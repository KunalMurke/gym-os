import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SHOT_DIR = path.resolve("qa-screenshots");

test.describe("Stage 7 — Unit E: Visual, Screenshot & Responsive Acceptance", () => {
  test.skip(!SUPABASE_URL || !SERVICE_ROLE_KEY, "Requires live Supabase env");

  test("Capture QA screenshots & verify responsive no-overflow across viewports", async ({
    page,
  }) => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const admin = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const email = `s7ue-${suffix}@test.gymos.local`;
    const password = `S7UnitE!${suffix}`;
    let gymId: string | null = null;
    let ownerId: string | null = null;

    try {
      const { data: uData } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      ownerId = uData.user!.id;

      const { data: gym } = await admin
        .from("gyms")
        .insert({ name: `S7UE ${suffix}`, slug: `s7ue-${suffix}`, status: "active" })
        .select("id")
        .single();
      gymId = gym!.id;

      await admin.from("gym_users").insert({
        gym_id: gymId,
        auth_user_id: ownerId,
        role: "owner",
        is_active: true,
        invitation_status: "accepted",
      });

      // 01 Common Login
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/");
      await expect(page.getByText("Welcome back")).toBeVisible();
      await page.screenshot({ path: path.join(SHOT_DIR, "01-login.png") });

      await page.locator('input[type="email"]').fill(email);
      await page.locator('input[type="password"]').fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByText(/Gym Setup Checklist|Collections this month/i).first()).toBeVisible({
        timeout: 15000,
      });

      const routes: [string, string][] = [
        ["/", "04-dashboard.png"],
        ["/members", "05-members.png"],
        ["/plans", "10-plans.png"],
        ["/renewals", "11-renewals.png"],
        ["/payments", "13-payments.png"],
        ["/pending-payments", "16-pending-payments.png"],
        ["/staff", "17-staff.png"],
        ["/reports", "18-reports.png"],
        ["/settings", "19-settings.png"],
        ["/inbox", "20-inbox.png"],
        ["/automations", "21-automations.png"],
      ];

      for (const [route, file] of routes) {
        await page.goto(route);
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(SHOT_DIR, file) });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth
        );
        expect(overflow, `Desktop overflow on ${route}`).toBe(false);
      }

      // Mobile 360px overflow check
      await page.setViewportSize({ width: 360, height: 800 });
      for (const route of ["/", "/members", "/pending-payments", "/payments"]) {
        await page.goto(route);
        await page.waitForTimeout(300);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth
        );
        expect(overflow, `Mobile 360px overflow on ${route}`).toBe(false);
      }
      await page.screenshot({ path: path.join(SHOT_DIR, "22-mobile-360-payments.png") });
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      if (ownerId) await admin.auth.admin.deleteUser(ownerId);
    }
  });
});
