import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOT_DIR = path.resolve("qa-screenshots-task2");
const OWNER_EMAIL = "qa-owner@test.gymos.local";
const QA_PASS = process.env.QA_TEST_PASSWORD || "GymOsQa!2026";

test.describe("Stage 7 — Task 2: Renewals Workspace & Drawer", () => {
  test("Capture Renewals workspace and renewal drawer screenshots", async ({ page }) => {
    test.setTimeout(60_000);
    fs.mkdirSync(SHOT_DIR, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(OWNER_EMAIL);
    await page.getByRole("textbox", { name: "Password" }).fill(QA_PASS);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText(/Collections this month/i)).toBeVisible({ timeout: 20_000 });

    await page.goto("/renewals");
    await expect(page.locator("main").getByRole("heading", { name: /Renewals/i })).toBeVisible({
      timeout: 20_000,
    });
    await page.screenshot({
      path: path.join(SHOT_DIR, "01-renewals-workspace.png"),
      fullPage: false,
    });

    const renewBtn = page.getByRole("button", { name: /renew/i }).first();
    if (await renewBtn.isVisible().catch(() => false)) {
      await renewBtn.click();
      await page.waitForTimeout(500);
    }
    await page.screenshot({
      path: path.join(SHOT_DIR, "02-renewal-drawer.png"),
      fullPage: false,
    });
  });
});
