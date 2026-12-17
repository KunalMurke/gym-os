import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

test.describe("Stage 7 — Unit F2 Final Closure Evidence", () => {
  test.skip(!SUPABASE_URL || !SERVICE_ROLE_KEY, "Requires live Supabase env");

  test("Verify page 24, search >1000, 1200-row CSV export, 300 pending dues, and timings", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const admin = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: gym } = await admin
      .from("gyms")
      .select("id")
      .eq("slug", "f2-scale-1796687778720")
      .single();
    const gymId = gym!.id;

    const { data: ownerRow } = await admin
      .from("gym_users")
      .select("auth_user_id")
      .eq("gym_id", gymId)
      .eq("role", "owner")
      .single();

    const password = `S7F2Reuse!2026`;
    const { data: uOwner } = await admin.auth.admin.updateUserById(ownerRow!.auth_user_id, {
      password,
    });
    const ownerEmail = uOwner.user!.email!;

    const timings: Record<string, number> = {};

    // Login -> Dashboard
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(ownerEmail);
    await page.getByLabel(/password/i).fill(password);
    const tDash = Date.now();
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText("₹6,00,000").first()).toBeVisible({ timeout: 20_000 });
    timings.dashboardMs = Date.now() - tDash;

    // Members + Member Profile
    const tMem = Date.now();
    await page.goto("/members");
    await expect(page.getByText(/F2 Member \d+/).first()).toBeVisible({ timeout: 20_000 });
    timings.membersMs = Date.now() - tMem;

    const tProf = Date.now();
    await page.getByText(/F2 Member \d+/).first().click();
    await expect(page.getByText("Total Member Outstanding:")).toBeVisible({ timeout: 15_000 });
    timings.memberProfileMs = Date.now() - tProf;

    // Payments: page 1 -> page 24 & search beyond 1000
    const tPay = Date.now();
    await page.goto("/payments");
    await expect(page.getByText("Page 1 / 24 (1200)")).toBeVisible({ timeout: 20_000 });
    timings.paymentsMs = Date.now() - tPay;

    for (let p = 1; p < 24; p++) {
      await page.getByRole("button", { name: "Next" }).click();
    }
    await expect(page.getByText("Page 24 / 24 (1200)")).toBeVisible({ timeout: 15_000 });

    // Search by member name & receipt beyond 1,000 rows
    await page.getByPlaceholder("Search member or receipt...").fill("F2 Member 001");
    await expect(page.getByText(/Page 1 \/ 1 \(4\)/)).toBeVisible({ timeout: 15_000 });
    await page.getByPlaceholder("Search member or receipt...").fill("F2-8720-0001");
    await expect(page.getByText(/Page 1 \/ 1 \(1\)/)).toBeVisible({ timeout: 15_000 });

    // Pending Payments (300 members with dues)
    const tPend = Date.now();
    await page.goto("/pending-payments");
    await expect(page.getByText(/300/).first()).toBeVisible({ timeout: 20_000 });
    timings.pendingPaymentsMs = Date.now() - tPend;

    // Reports & 1,200-row CSV export
    const tRep = Date.now();
    await page.goto("/reports");
    await expect(page.getByText("₹6,00,000").first()).toBeVisible({ timeout: 20_000 });
    timings.reportsMs = Date.now() - tRep;

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /payments/i }).last().click(),
    ]);
    const csvPath = await download.path();
    const csvLines = fs.readFileSync(csvPath!, "utf8").trim().split(/\r?\n/);
    expect(csvLines.length - 1).toBe(1200);

    console.log("F2_CLOSURE_TIMINGS", JSON.stringify({ timings, csvDataRows: csvLines.length - 1 }));
  });
});
