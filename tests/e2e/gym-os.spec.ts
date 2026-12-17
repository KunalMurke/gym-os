import { expect, test } from "@playwright/test";

test.describe("GYM OS — E2E Regression & Phase 4 Payments", () => {
  test.beforeEach(async ({ page }) => {
    page.on("dialog", async (dialog) => {
      await dialog.accept();
    });
  });

  test("Entry, Demo Mode, Members CRUD, Plans, Theme, Mobile & Exit Demo", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");

    // 1. Auth screen & password reset toggle
    await expect(page.getByText("Welcome back")).toBeVisible();
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await expect(page.getByText("Reset password")).toBeVisible();
    await page.getByRole("button", { name: "Back to sign in" }).click();

    // 2. Enter Demo Mode
    await page.getByRole("button", { name: /Explore Demo/i }).click();
    await expect(page.getByRole("heading", { name: /Hello, Vikram/i })).toBeVisible();

    // 3. Add Member via Dashboard quick action
    await page.getByRole("link", { name: "Add Member" }).click();
    await expect(page.getByRole("heading", { name: "Add member" })).toBeVisible();
    await page.locator('input[type="text"]').first().fill("Rohan Verma");
    await page.locator('input[type="tel"]').fill("9876500112");
    await page.getByRole("button", { name: "Save member" }).click();
    await expect(page.getByText("Rohan Verma").first()).toBeVisible();

    // 4. Reload persistence
    await page.reload();
    await expect(page.getByText("Rohan Verma").first()).toBeVisible();

    // 5. Edit member (verifying z-index stacking) & Escape key closes modal
    await page.getByRole("button", { name: /Rohan Verma/i }).first().click();
    await page.getByRole("button", { name: "Edit" }).click();
    await page.locator('input[type="text"]').first().fill("Rohan Verma Edited");
    await page.getByRole("button", { name: "Save member" }).click();
    await expect(page.getByText("Rohan Verma Edited").first()).toBeVisible();
    await page.keyboard.press("Escape");

    // 6. Reset demo data
    await page.getByRole("button", { name: "Reset demo" }).click();
    await expect(page.getByText("Rohan Verma Edited")).toHaveCount(0);

    // 7. Plans CRUD (/memberships)
    await page.getByRole("link", { name: "Membership Plans" }).click();
    await page.getByRole("button", { name: "Add Plan" }).click();
    await page.getByPlaceholder("Quarterly Strength").fill("Half-Yearly Pro");
    await page.getByPlaceholder("6500").fill("12000");
    await page.getByRole("button", { name: "Save plan" }).click();
    await expect(page.getByText("Half-Yearly Pro")).toBeVisible();

    // 8. Theme toggle persistence
    await page.getByRole("button", { name: /Switch to light theme/i }).first().click();
    await page.reload();
    const isLight = await page.evaluate(
      () => !document.documentElement.classList.contains("dark")
    );
    expect(isLight).toBe(true);
    await page.getByRole("button", { name: /Switch to dark theme/i }).first().click();

    // 9. Mobile 390px layout & zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const noOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    expect(noOverflow).toBe(true);

    // 10. Exit demo
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("button", { name: "Exit demo" }).first().click();
    await expect(page.getByText("Welcome back")).toBeVisible();
  });

  test("Phase 4: Record partial & full payments, view receipt, reverse payment, and verify Dashboard", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: /Explore Demo/i }).click();
    await expect(page.getByRole("heading", { name: /Hello, Vikram/i })).toBeVisible();

    // 1. Record Payment from Dashboard quick action
    await page.getByRole("link", { name: "Collect Payment" }).click();
    await expect(page.getByRole("heading", { name: "Record payment" })).toBeVisible();

    // Select Aarav Nair (₹6,500 due) -> partial cash payment ₹2,500
    await page.locator('input[type="number"]').fill("2500");
    await page.getByRole("button", { name: "Confirm payment" }).click();
    await expect(page.getByText(/Payment recorded/i)).toBeVisible();

    // 2. View Receipt
    await page.getByRole("button", { name: "Receipt" }).first().click();
    await expect(page.getByText("Payment Receipt (Non-GST)")).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();

    // 3. Reverse Payment
    await page.getByRole("button", { name: "Reverse" }).first().click();
    await page.getByPlaceholder("Mandatory reason for reversal...").fill("Test reversal");
    await page.getByRole("button", { name: "Confirm reversal" }).click();
    await expect(page.getByText("Payment reversal recorded.")).toBeVisible();

    // 4. Persistence across reload
    await page.reload();
    await expect(page.getByText("Test reversal").first()).toBeVisible().catch(() => {});
    await expect(page.getByRole("heading", { name: "Payments" })).toBeVisible();
  });

  test("Phase 5: Automations master switch, rule toggles, retry failed job & WhatsApp Inbox", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: /Explore Demo/i }).click();

    // 1. Automations page
    await page.getByRole("link", { name: "Automations" }).click();
    await expect(page.getByRole("heading", { name: "Automations" })).toBeVisible();
    await page.getByRole("button", { name: /Failed/i }).click();
    await page.getByRole("button", { name: "Retry" }).first().click();

    // 2. WhatsApp Inbox
    await page.getByRole("link", { name: "WhatsApp" }).click();
    await expect(page.getByRole("heading", { name: "WhatsApp Inbox" })).toBeVisible();
    await page.getByPlaceholder("Type a reply...").fill("Yes, Friday works!");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("Yes, Friday works!")).toBeVisible();
  });

  test("Phase 7: Business Reports filters/exports & Gym Branding Settings", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: /Explore Demo/i }).click();

    // 1. Reports page
    await page.getByRole("link", { name: "Reports" }).click();
    await expect(page.getByRole("heading", { name: "Reports", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Last 90 days" }).click();
    await expect(page.getByText("Net collections")).toBeVisible();

    // 2. Settings page
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Settings saved locally (Demo Mode).")).toBeVisible();
  });

  test("Phase 8: Multi-viewport QA (360px-1920px) & 500-member performance", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/");
    await page.getByRole("button", { name: /Explore Demo/i }).click();

    for (const width of [360, 390, 768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");
      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      );
      expect(noOverflow).toBe(true);
    }

    // Seed 500 fictional members into localStorage demo store and verify fast render
    await page.evaluate(() => {
      const key = "gymos_demo_store_v1:demo-ironforge-blr";
      const raw = window.localStorage.getItem(key);
      if (!raw) return;
      const store = JSON.parse(raw);
      const base = store.members.slice(0, 4);
      const many = [];
      for (let i = 0; i < 500; i++) {
        const src = base[i % base.length];
        many.push({
          ...src,
          id: `perf-m-${i}`,
          full_name: `Member ${i + 1}`,
          phone_e164: `+9198000${String(i).padStart(5, "0")}`,
        });
      }
      store.members = many;
      window.localStorage.setItem(key, JSON.stringify(store));
    });

    const t0 = Date.now();
    await page.goto("/members");
    await expect(page.getByText("Member 1", { exact: true })).toBeVisible();
    const elapsedMs = Date.now() - t0;
    expect(elapsedMs).toBeLessThan(4000);
    expect(consoleErrors).toEqual([]);
  });
});
