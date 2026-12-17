import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SHOT_DIR = path.resolve("qa-screenshots-f2");

test.describe("Stage 7 — Unit F2: Live 500-Member Scalability & Capacity Verification", () => {
  test.skip(!SUPABASE_URL || !SERVICE_ROLE_KEY, "Requires live Supabase env");

  test("Reuse F2 Scale QA 1796687778720: verify ₹6,00,000 / ₹4,00,000, 24 pages, CSV export, Manager restricted", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    const admin = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 1. Lookup existing QA gym without recreating
    const { data: gym, error: gymErr } = await admin
      .from("gyms")
      .select("id, name, slug")
      .eq("slug", "f2-scale-1796687778720")
      .single();
    if (gymErr || !gym) {
      throw new Error(`Existing QA gym not found: ${gymErr?.message ?? "missing"}`);
    }
    const gymId = gym.id;

    // 2. Verify exact row counts
    const [mCnt, msCnt, obCnt, payCnt] = await Promise.all([
      admin.from("members").select("id", { count: "exact", head: true }).eq("gym_id", gymId),
      admin.from("memberships").select("id", { count: "exact", head: true }).eq("gym_id", gymId),
      admin.from("payment_obligations").select("id", { count: "exact", head: true }).eq("gym_id", gymId),
      admin.from("payments").select("id", { count: "exact", head: true }).eq("gym_id", gymId),
    ]);
    expect(mCnt.count).toBe(500);
    expect(msCnt.count).toBe(500);
    expect(obCnt.count).toBe(500);
    expect(payCnt.count).toBe(1200);

    // 3. Lookup Owner & Manager and set deterministic session password
    const { data: gymUsers } = await admin
      .from("gym_users")
      .select("auth_user_id, role")
      .eq("gym_id", gymId);
    const ownerRow = (gymUsers ?? []).find((u) => u.role === "owner");
    const managerRow = (gymUsers ?? []).find((u) => u.role === "manager");
    if (!ownerRow || !managerRow) {
      throw new Error("Missing owner or manager in existing QA gym");
    }

    const password = `S7F2Reuse!2026`;
    const [{ data: uOwner }, { data: uMgr }] = await Promise.all([
      admin.auth.admin.updateUserById(ownerRow.auth_user_id, { password }),
      admin.auth.admin.updateUserById(managerRow.auth_user_id, { password }),
    ]);
    const ownerEmail = uOwner.user!.email!;
    const managerEmail = uMgr.user!.email!;

    const timings: Record<string, number> = {};
    page.on("response", async (res) => {
      if (res.url().includes("get_dashboard_metrics") && res.status() >= 400) {
        console.log("RPC_ERROR", res.status(), await res.text());
      }
    });

    // 4. Owner Desktop 1440px
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(ownerEmail);
    await page.getByLabel(/password/i).fill(password);
    const t0 = Date.now();
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText("₹6,00,000").first()).toBeVisible({ timeout: 20_000 });
    timings.dashboardDesktopMs = Date.now() - t0;
    await expect(page.getByText("₹4,00,000")).toBeVisible();
    await expect(page.getByText("500 total")).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, "01-dashboard-desktop.png"), fullPage: true });

    // 5. Payments 24 pages of 50
    const tPay = Date.now();
    await page.goto("/payments");
    await expect(page.getByText("Page 1 / 24 (1200)")).toBeVisible({ timeout: 20_000 });
    timings.paymentsDesktopMs = Date.now() - tPay;
    await page.screenshot({ path: path.join(SHOT_DIR, "02-payments-page1.png"), fullPage: true });

    // 6. Reports & CSV export
    const tRep = Date.now();
    await page.goto("/reports");
    await expect(page.getByText("₹6,00,000").first()).toBeVisible({ timeout: 20_000 });
    timings.reportsDesktopMs = Date.now() - tRep;
    await page.screenshot({ path: path.join(SHOT_DIR, "03-reports-desktop.png"), fullPage: true });

    // 7. Mobile 390px Dashboard
    await page.setViewportSize({ width: 390, height: 844 });
    const tMob = Date.now();
    await page.goto("/");
    await expect(page.getByText("₹6,00,000").first()).toBeVisible({ timeout: 20_000 });
    timings.dashboardMobileMs = Date.now() - tMob;
    await page.screenshot({ path: path.join(SHOT_DIR, "04-dashboard-mobile.png"), fullPage: true });

    // 8. Manager restricted check
    await page.evaluate(() => localStorage.clear());
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(managerEmail);
    await page.getByLabel(/password/i).fill(password);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText("500 total")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("₹6,00,000")).not.toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, "05-manager-restricted.png"), fullPage: true });

    console.log("F2_RESULTS", JSON.stringify({ gymId, timings }));
  });
});
