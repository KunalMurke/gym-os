import { chromium } from "playwright";
import { spawn } from "node:child_process";

const password = process.env.QA_TEST_PASSWORD || "GymOsQa!2026";
const baseUrl = "http://127.0.0.1:4176";

async function login(page, email) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 20000 });
  await page.waitForTimeout(1200);
}

async function main() {
  const server = spawn("npm", ["run", "preview", "--", "--port", "4176", "--host", "127.0.0.1"], {
    shell: true,
    stdio: "ignore",
  });
  await new Promise((r) => setTimeout(r, 4500));

  const results = [];
  const browser = await chromium.launch();
  try {
    const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ownerCtx.newPage();
    await login(page, "qa-owner@test.gymos.local");

    await page.goto(`${baseUrl}/personal-training`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);

    // 1. Open Assign Trainer drawer -> General Training
    await page.click('button:has-text("Assign Trainer")');
    await page.waitForSelector('h2:has-text("Assign Trainer")');
    const drawerSelects = page.locator("form select");
    await drawerSelects.nth(0).selectOption({ index: 1 });
    await drawerSelects.nth(1).selectOption({ index: 1 });
    await page.fill('input[placeholder="e.g. Fat loss, Strength"]', "QA General Goal");
    await page.click('button:has-text("Save General Assignment")');
    await page.waitForTimeout(1200);
    await page.click('button:has-text("Clients & Assignments")');
    await page.waitForTimeout(600);
    const generalVisible = await page.locator("text=General Training").first().isVisible();
    results.push({ workflow: "Unified Assign Trainer (General)", pass: generalVisible });

    // 2. Open Assign Trainer drawer -> Paid Personal Training
    await page.click('button:has-text("Assign Trainer")');
    await page.click('button:has-text("Paid Personal Training")');
    const ptSelects = page.locator("form select");
    await ptSelects.nth(0).selectOption({ index: 1 });
    await ptSelects.nth(1).selectOption({ index: 1 });
    await page.click('button:has-text("Create Paid PT Subscription")');
    await page.waitForTimeout(1200);
    await page.click('button:has-text("Clients & Assignments")');
    await page.waitForTimeout(600);
    const paidVisible = await page.locator("text=Paid PT").first().isVisible();
    results.push({ workflow: "Unified Assign Trainer (Paid PT)", pass: paidVisible });
    await ownerCtx.close();

    // 3. Trainer Workspace: deduplicated My Clients
    const trnCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const trnPage = await trnCtx.newPage();
    await login(trnPage, "qa-trainer@test.gymos.local");
    const trnHeading = await trnPage.locator("h1").first().textContent();
    results.push({
      workflow: "Trainer Workspace deduplicated My Clients",
      pass: Boolean(trnHeading && trnHeading.includes("My Assigned Members")),
    });
    await trnCtx.close();

    console.log(JSON.stringify(results, null, 2));
    if (results.some((r) => !r.pass)) process.exit(1);
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
