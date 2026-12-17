import { expect, test } from "@playwright/test";

test.describe("GYM OS — Consolidated Redesign & RBAC Workflows", () => {
  test("Demo Role Switcher, 3-Step Full Registration, Pending Payments & Renewals", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Explore Demo/i }).click();

    // 1. Demo Role Switcher: Trainer hides financial nav, Super Admin shows Platform Console
    await page.getByRole("button", { name: "Trainer", exact: true }).click();
    await expect(page.getByText("My Assigned Members")).toBeVisible();

    await page.getByRole("button", { name: "Super Admin", exact: true }).click();
    await expect(page.getByText("Multi-Tenant Control Plane")).toBeVisible();

    await page.getByRole("button", { name: "Gym Owner", exact: true }).click();

    // 2. Navigate to Pending Payments & Renewals
    await page.goto("/pending-payments");
    await expect(page.getByRole("heading", { name: "Pending Payments" })).toBeVisible();

    await page.goto("/renewals");
    await expect(page.getByRole("heading", { name: "Renewals" })).toBeVisible();

    // 3. 3-Step Full Registration on Members page
    await page.goto("/members");
    await page.getByRole("button", { name: "Add Member" }).first().click();
    await page.getByRole("button", { name: /Full Registration/i }).click();

    await page.getByPlaceholder("Full Name *").fill("Riya Deshmukh");
    await page.getByPlaceholder(/Mobile Number/i).fill("9822001122");
    await page.getByRole("button", { name: "Next" }).click();

    // Step 2 -> Step 3
    await page.getByRole("button", { name: "Next" }).click();

    // Step 3: Pay Later
    await page.getByRole("button", { name: "Pay Later" }).click();
    await page.getByRole("button", { name: "Complete Registration" }).click();

    await expect(page.getByText("Riya Deshmukh")).toBeVisible();
  });
});
