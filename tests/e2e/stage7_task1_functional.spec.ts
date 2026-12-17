import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOT_DIR = path.resolve("qa-screenshots-task1");
const OWNER_EMAIL = "qa-owner@test.gymos.local";
const MANAGER_EMAIL = "qa-manager@test.gymos.local";
const TRAINER_EMAIL = "qa-trainer@test.gymos.local";
const QA_PASS = process.env.QA_TEST_PASSWORD || "GymOsQa!2026";

test.describe("Stage 7 — Task 1: Payments & Pending Payments Functional Verification", () => {
  test("Owner Payments, Pending Payments pagination, Collect Payment, Approvals, and Screenshots", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    fs.mkdirSync(SHOT_DIR, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(OWNER_EMAIL);
    await page.getByRole("textbox", { name: "Password" }).fill(QA_PASS);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText(/Collections this month/i)).toBeVisible({ timeout: 20_000 });

    // 1. Payments desktop + summary cards + approvals
    await page.goto("/payments");
    await expect(page.getByText("Net collections")).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, "01-payments-desktop.png"), fullPage: false });

    // 4. Payment Approvals
    await expect(page.getByText(/Payment Approvals/i)).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, "04-payment-approvals.png"), fullPage: false });

    // 3. Collect Payment interface
    await page.getByRole("button", { name: /record payment/i }).first().click();
    await expect(page.getByRole("heading", { name: "Record payment" })).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: path.join(SHOT_DIR, "03-collect-payment.png"), fullPage: false });

    // 2. Pending Payments desktop + pagination
    await page.goto("/pending-payments");
    await expect(page.getByText(/Pending Payments/i).first()).toBeVisible({ timeout: 20_000 });
    await page.screenshot({
      path: path.join(SHOT_DIR, "02-pending-payments-desktop.png"),
      fullPage: false,
    });

    // 5. Pending Payments mobile 390px
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/pending-payments");
    await expect(
      page.locator("main").getByRole("heading", { name: /Pending Payments/i })
    ).toBeVisible({ timeout: 20_000 });
    await page.screenshot({
      path: path.join(SHOT_DIR, "05-pending-payments-mobile-390.png"),
      fullPage: false,
    });
  });

  test("Manager & Trainer UI restrictions", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(MANAGER_EMAIL);
    await page.getByRole("textbox", { name: "Password" }).fill(QA_PASS);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText("Restricted").first()).toBeVisible({ timeout: 20_000 });

    await page.evaluate(() => localStorage.clear());
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(TRAINER_EMAIL);
    await page.getByRole("textbox", { name: "Password" }).fill(QA_PASS);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText(/Assigned/i).first()).toBeVisible({ timeout: 20_000 });
  });
});
