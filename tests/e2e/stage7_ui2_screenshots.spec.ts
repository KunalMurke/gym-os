import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SHOT_DIR = path.resolve("qa-screenshots-ui-v2");

test.describe("Stage 7 — Members Redesign Screenshots", () => {
  test.skip(!SUPABASE_URL || !SERVICE_ROLE_KEY, "Requires live Supabase env");

  test("Capture registration drawer, Members directory, and Member Profile drawer", async ({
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

    // 1. Members directory
    await page.goto("/members");
    await expect(page.locator("table").getByText(/F2 Member \d+/).first()).toBeVisible({
      timeout: 20_000,
    });
    await page.screenshot({
      path: path.join(SHOT_DIR, "redesign-members-directory.png"),
      fullPage: false,
    });

    // 2. Member Profile drawer
    await page.locator("table").getByText(/F2 Member \d+/).first().click();
    await expect(page.getByText("Total Member Outstanding:")).toBeVisible({ timeout: 15_000 });
    await page.screenshot({
      path: path.join(SHOT_DIR, "redesign-member-profile-drawer.png"),
      fullPage: false,
    });
    await page.keyboard.press("Escape").catch(() => {});
    await page.goto("/members");
    await expect(page.locator("table").getByText(/F2 Member \d+/).first()).toBeVisible({
      timeout: 20_000,
    });

    // 3. Registration drawer
    await page.getByRole("button", { name: /add member/i }).click();
    await expect(page.getByText("Add Plan Now")).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: path.join(SHOT_DIR, "redesign-registration-drawer.png"),
      fullPage: false,
    });
  });
});
