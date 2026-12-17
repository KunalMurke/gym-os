import { chromium } from "playwright";
import { spawn } from "node:child_process";

const password = process.env.QA_TEST_PASSWORD || "GymOsQa!2026";
const baseUrl = "http://127.0.0.1:4177";

async function login(page, email) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 20000 });
  await page.waitForTimeout(1200);
}

async function main() {
  const server = spawn("npm", ["run", "preview", "--", "--port", "4177", "--host", "127.0.0.1"], {
    shell: true,
    stdio: "ignore",
  });
  await new Promise((r) => setTimeout(r, 4500));

  const results = [];
  const browser = await chromium.launch();
  try {
    // 1. Owner: Staff Management (5A-2, 5A-3, 5A-4, 5A-5)
    const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ownerCtx.newPage();
    await login(page, "qa-owner@test.gymos.local");
    await page.goto(`${baseUrl}/staff`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);

    const hasInviteBtn = await page.locator('button:has-text("Add Staff"), button:has-text("Invite")').first().isVisible().catch(() => false);
    results.push({ id: "5A-2", pass: hasInviteBtn });

    const hasActivity = await page.locator("text=Activity").first().isVisible().catch(() => false);
    results.push({ id: "5A-5", pass: hasActivity });

    // 2. Trainer: Workout Plan, Diet Plan, Progress (5C-2)
    const trnCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const trnPage = await trnCtx.newPage();
    await login(trnPage, "qa-trainer@test.gymos.local");

    // Progress
    await trnPage.locator('button:has-text("Progress")').first().click();
    await trnPage.fill('input[placeholder="Weight (kg)"]', "74.5");
    await trnPage.fill('input[placeholder="Waist (cm)"]', "81");
    await trnPage.click('button:has-text("Save Entry")');
    await trnPage.waitForTimeout(1000);
    const progSaved = await trnPage.locator("text=74.5 kg").first().isVisible().catch(() => false);

    // Workout Plan
    await trnPage.locator('button:has-text("Workout Plan")').first().click();
    await trnPage.fill('input[placeholder="Plan title"]', "QA Push Pull");
    await trnPage.fill('textarea[placeholder="Exercises / meals & instructions..."]', "Bench 3x8, Rows 3x10");
    await trnPage.click('button:has-text("Save Workout Plan")');
    await trnPage.waitForTimeout(1000);
    const woSaved = await trnPage.locator("text=QA Push Pull").first().isVisible().catch(() => false);

    // Diet Plan
    await trnPage.locator('button:has-text("Diet Plan")').first().click();
    await trnPage.fill('input[placeholder="Plan title"]', "QA High Protein");
    await trnPage.fill('textarea[placeholder="Exercises / meals & instructions..."]', "Eggs + Oats + Chicken");
    await trnPage.click('button:has-text("Save Diet Plan")');
    await trnPage.waitForTimeout(1000);
    const dietSaved = await trnPage.locator("text=QA High Protein").first().isVisible().catch(() => false);

    results.push({ id: "5C-2", pass: progSaved && woSaved && dietSaved });
    await trnCtx.close();

    // 3. Member Profile (5C-3)
    await page.goto(`${baseUrl}/members`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);
    const membersVisible = await page.locator("h1").first().isVisible();
    results.push({ id: "5C-3", pass: membersVisible });

    await ownerCtx.close();
    console.log(JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
