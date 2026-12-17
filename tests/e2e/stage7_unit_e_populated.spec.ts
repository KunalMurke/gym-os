import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SHOT_DIR = path.resolve("qa-screenshots-populated");

test.describe("Stage 7 — Unit E: Populated 10-Member Application Verification", () => {
  test.skip(!SUPABASE_URL || !SERVICE_ROLE_KEY, "Requires live Supabase env");

  test("Verify ₹29,800 / ₹19,000 across Dashboard, Pending Payments, Payments & capture populated screenshots", async ({
    page,
  }) => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const admin = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const email = `s7uep-${suffix}@test.gymos.local`;
    const password = `S7Pop!${suffix}`;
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
        .insert({ name: `S7Pop ${suffix}`, slug: `s7pop-${suffix}`, status: "active" })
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

      const { data: plan } = await admin
        .from("membership_plans")
        .insert({ gym_id: gymId, name: "Standard Monthly", duration_value: 1, duration_unit: "months", default_price_paise: 200000 })
        .select("id")
        .single();

      // Seed ₹48,800 obligations, ₹29,800 net paid, ₹19,000 outstanding (same reporting month)
      const seed = async (name: string, feePaise: number, paidPaise: number) => {
        const { data: m } = await admin.from("members").insert({ gym_id: gymId, full_name: name }).select("id").single();
        const { data: ms } = await admin
          .from("memberships")
          .insert({
            gym_id: gymId,
            member_id: m!.id,
            plan_id: plan!.id,
            plan_name_snapshot: "Standard Monthly",
            agreed_price_paise: feePaise,
            start_date: "2026-12-01",
            end_date: "2027-01-01",
            status: paidPaise >= feePaise ? "active" : "pending_payment",
          })
          .select("id")
          .single();
        const { data: ob } = await admin
          .from("payment_obligations")
          .insert({
            gym_id: gymId,
            member_id: m!.id,
            membership_id: ms!.id,
            total_due_paise: feePaise,
            amount_paid_paise: paidPaise,
            status: paidPaise >= feePaise ? "paid" : paidPaise > 0 ? "partial" : "pending",
          })
          .select("id")
          .single();
        if (paidPaise > 0) {
          await admin.from("payments").insert({
            gym_id: gymId,
            member_id: m!.id,
            obligation_id: ob!.id,
            receipt_number: `POP-${name.replace(/\s+/g, "")}-${suffix}`,
            entry_type: "payment",
            amount_paise: paidPaise,
            method: "cash",
            upi_confirmed: false,
            payment_date: "2026-12-08",
            idempotency_key: `pop-${name}-${suffix}`,
            payload_hash: `hash-${name}-${suffix}`,
            remaining_balance_after_paise: Math.max(0, feePaise - paidPaise),
            recorded_by_user_id: ownerId,
          });
        }
      };

      await seed("Member A", 400000, 300000);
      await seed("Member B", 300000, 250000);
      await seed("Member C", 500000, 200000);
      await seed("Member D", 180000, 180000);
      await seed("Member E", 1200000, 1200000);
      await seed("Member F", 600000, 300000);
      await seed("Member G", 900000, 500000);
      await seed("Member H", 250000, 0);
      await seed("Member I", 400000, 50000);
      await seed("Member J", 150000, 0);

      // Login
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/");
      await page.locator('input[type="email"]').fill(email);
      await page.locator('input[type="password"]').fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();

      // 1. Dashboard: wait for ₹29,800 & ₹19,000
      await expect(page.getByText("₹29,800").first()).toBeVisible({ timeout: 15000 });
      await expect(page.getByText("₹19,000").first()).toBeVisible({ timeout: 15000 });
      await page.screenshot({ path: path.join(SHOT_DIR, "01-dashboard.png") });

      // 2. Members + 3-Tab Member Profile
      await page.goto("/members");
      await expect(page.getByText("Member A").first()).toBeVisible({ timeout: 15000 });
      await page.screenshot({ path: path.join(SHOT_DIR, "02-members.png") });

      await page.getByRole("button", { name: /Member A/i }).first().click();
      await expect(page.getByRole("button", { name: "Overview" })).toBeVisible();
      await expect(page.getByText("Partially Paid")).toBeVisible({ timeout: 10000 });
      await expect(page.getByText(/Total Member Outstanding: ₹1,000/)).toBeVisible();
      await page.screenshot({ path: path.join(SHOT_DIR, "03-member-profile-overview.png") });
      await page.getByRole("button", { name: "Membership History" }).click();
      await page.screenshot({ path: path.join(SHOT_DIR, "04-member-profile-memberships.png") });
      await page.getByRole("button", { name: "Payment History" }).click();
      await expect(page.getByText(/₹3,000/).first()).toBeVisible();
      await page.screenshot({ path: path.join(SHOT_DIR, "05-member-profile-payments.png") });
      await page.keyboard.press("Escape");

      // 3. Plans, Renewals, Payments, Pending Payments, Reports, Settings
      for (const [route, file, waitText] of [
        ["/plans", "06-plans.png", "Standard Monthly"],
        ["/renewals", "07-renewals.png", "Member A"],
        ["/payments", "08-payments.png", "Member A"],
        ["/pending-payments", "09-pending-payments.png", "₹19,000"],
        ["/reports", "10-reports.png", "₹29,800"],
        ["/settings", "11-settings.png", "Payment Settings"],
      ] as const) {
        await page.goto(route);
        await expect(page.getByText(waitText).first()).toBeVisible({ timeout: 15000 });
        await page.screenshot({ path: path.join(SHOT_DIR, file) });
      }

      // 4. Mobile 390px populated screenshots (assert exact ₹29,800 on Dashboard)
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/");
      await expect(page.getByText("₹29,800").first()).toBeVisible({ timeout: 15000 });
      await page.screenshot({ path: path.join(SHOT_DIR, "12-mobile-390-dashboard.png") });
      for (const [route, file] of [
        ["/members", "13-mobile-390-members.png"],
        ["/payments", "14-mobile-390-payments.png"],
      ] as const) {
        await page.goto(route);
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(SHOT_DIR, file) });
      }
    } finally {
      if (gymId) await admin.from("gyms").delete().eq("id", gymId);
      if (ownerId) await admin.auth.admin.deleteUser(ownerId);
    }
  });
});
