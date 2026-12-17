import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

test.describe("Stage 7 — Unit D: Authenticated 4-Role Browser Acceptance", () => {
  test.skip(!SUPABASE_URL || !SERVICE_ROLE_KEY, "Requires live Supabase env");

  test("Common login routes Super Admin, Owner, Manager, and Trainer to correct workspaces", async ({
    page,
  }) => {
    const admin = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = `S7UnitD!${suffix}`;
    const userIds: string[] = [];
    let gymId: string | null = null;

    const mkUser = async (prefix: string) => {
      const email = `${prefix}-${suffix}@test.gymos.local`;
      const { data } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      userIds.push(data.user!.id);
      return { id: data.user!.id, email };
    };

    try {
      const sa = await mkUser("s7ud-sa");
      const own = await mkUser("s7ud-own");
      const mgr = await mkUser("s7ud-mgr");
      const trn = await mkUser("s7ud-trn");

      await admin.from("platform_admins").insert({
        auth_user_id: sa.id,
        email: sa.email,
        display_name: "QA Super Admin",
        is_active: true,
      });

      const { data: gym } = await admin
        .from("gyms")
        .insert({ name: `S7UD ${suffix}`, slug: `s7ud-${suffix}`, status: "active" })
        .select("id")
        .single();
      gymId = gym!.id;

      await admin.from("gym_users").insert([
        { gym_id: gymId, auth_user_id: own.id, role: "owner", is_active: true, invitation_status: "accepted" },
        { gym_id: gymId, auth_user_id: mgr.id, role: "manager", is_active: true, invitation_status: "accepted" },
        { gym_id: gymId, auth_user_id: trn.id, role: "trainer", is_active: true, invitation_status: "accepted" },
      ]);

      const loginAs = async (email: string) => {
        await page.goto("/");
        await page.locator('input[type="email"]').fill(email);
        await page.locator('input[type="password"]').fill(password);
        await page.getByRole("button", { name: "Sign in" }).click();
      };

      const signOut = async () => {
        await page.getByRole("button", { name: /Sign out/i }).first().click();
        await expect(page.getByText("Welcome back")).toBeVisible({ timeout: 10000 });
      };

      // 1. Super Admin
      await loginAs(sa.email);
      await expect(page.getByText("Multi-Tenant Control Plane")).toBeVisible({ timeout: 15000 });
      await signOut();

      // 2. Owner
      await loginAs(own.email);
      await expect(page.getByText(/Gym Setup Checklist|Collections this month/i).first()).toBeVisible({ timeout: 15000 });
      await page.goto("/staff");
      await expect(page.getByRole("heading", { name: /Staff & Permissions/i })).toBeVisible();
      await signOut();

      // 3. Manager
      await loginAs(mgr.email);
      await expect(page.getByText(/Collections this month/i).first()).toBeVisible({ timeout: 15000 });
      await page.goto("/staff");
      await expect(page).toHaveURL(/\/$/);
      await signOut();

      // 4. Trainer (isolated from /payments and /reports)
      await loginAs(trn.email);
      await expect(page.getByText("My Assigned Members")).toBeVisible({ timeout: 15000 });
      await page.goto("/payments");
      await expect(page).toHaveURL(/\/$/);
      await signOut();
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      for (const uid of userIds) {
        await admin.from("platform_admins").delete().eq("auth_user_id", uid);
        await admin.auth.admin.deleteUser(uid);
      }
    }
  });
});
