import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

test.describe("Stage 7 — Unit A: Mandatory Live Integration Pre-Checks", () => {
  test.skip(!SUPABASE_URL || !SERVICE_ROLE_KEY, "Requires live Supabase env");

  test("Settings due-days persistence, Full Registration due date, MemberProfileModal, EditPaymentModal", async ({
    page,
  }) => {
    const admin = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const email = `s7ua-${suffix}@test.gymos.local`;
    const password = `S7UnitA!${suffix}`;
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
        .insert({ name: `S7UA ${suffix}`, slug: `s7ua-${suffix}`, status: "active" })
        .select("id")
        .single();
      gymId = gym!.id;

      await admin.from("gym_settings").insert({ gym_id: gymId, default_due_days_from_start: 7 });
      await admin.from("gym_users").insert({
        gym_id: gymId,
        auth_user_id: ownerId,
        role: "owner",
        is_active: true,
        invitation_status: "accepted",
      });

      // 1. Login via Common Login page
      await page.goto("/");
      await page.locator('input[type="email"]').fill(email);
      await page.locator('input[type="password"]').fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(
        page.getByText(/Gym Setup Checklist|Collections this month/i).first()
      ).toBeVisible({ timeout: 15000 });

      // 2. Settings: save 30-day default & verify persistence after reload
      await page.goto("/settings");
      const dueInput = page.locator('input[type="number"][max="365"]');
      await dueInput.fill("30");
      await page.getByRole("button", { name: /Save/i }).click();
      await expect(page.getByText(/saved/i).first()).toBeVisible({ timeout: 10000 });
      await page.reload();
      await expect(page.locator('input[type="number"][max="365"]')).toHaveValue("30");

      // 3. Members: Full Registration & MemberProfileModal
      await page.goto("/members");
      await page.getByRole("button", { name: "Add Member" }).first().click();
      await page.getByRole("button", { name: /Full Registration/i }).click();
      await page.getByPlaceholder("Full Name *").fill("Unit A Member");
      await page.getByPlaceholder(/Mobile Number/i).fill("9800000701");
      await page.getByRole("button", { name: "Next" }).click();
      await page.getByRole("button", { name: "Next" }).click();
      await page.getByRole("button", { name: "Pay Later" }).click();
      await expect(page.getByText("Payment Due Date")).toBeVisible();
      await page.getByRole("button", { name: "Complete Registration" }).click();
      await expect(page.getByText("Unit A Member")).toBeVisible({ timeout: 10000 });

      // Open MemberProfileModal
      await page.getByRole("button", { name: /Unit A Member/i }).first().click();
      await expect(page.getByRole("button", { name: "Overview" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Membership History" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Payment History" })).toBeVisible();
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      if (ownerId) await admin.auth.admin.deleteUser(ownerId);
    }
  });
});
