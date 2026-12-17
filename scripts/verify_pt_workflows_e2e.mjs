import { chromium } from "playwright";
import { spawn } from "node:child_process";

const password = process.env.QA_TEST_PASSWORD || "GymOsQa!2026";
const baseUrl = "http://127.0.0.1:4175";
const tag = Date.now();

async function login(page, email) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 20000 });
  await page.waitForTimeout(1200);
}

async function main() {
  const server = spawn("npm", ["run", "preview", "--", "--port", "4175", "--host", "127.0.0.1"], {
    shell: true,
    stdio: "ignore",
  });
  await new Promise((r) => setTimeout(r, 2500));

  const results = [];
  const browser = await chromium.launch();
  try {
    const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ownerCtx.newPage();
    await login(page, "qa-owner@test.gymos.local");

    // 1. Staff Management: Search & directory
    await page.goto(`${baseUrl}/staff`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);
    const staffHeading = await page.locator("h1").first().textContent();
    results.push({
      workflow: "Staff Management directory",
      pass: Boolean(staffHeading && staffHeading.includes("Staff")),
    });

    // 2. Personal Training: Create Session PT Package & verify after reload
    await page.goto(`${baseUrl}/personal-training`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);
    await page.click('button:has-text("PT Packages")');
    const pkgName = `E2E 5-Sess ${tag}`;
    await page.fill('input[placeholder="Package name"]', pkgName);
    await page.selectOption("select", "session");
    await page.fill('input[placeholder="Sessions"]', "5");
    await page.fill('input[placeholder="Fee (INR)"]', "5000");
    await page.click('button:has-text("Add")');
    await page.waitForTimeout(1000);
    await page.reload({ waitUntil: "networkidle" });
    await page.click('button:has-text("PT Packages")');
    await page.waitForTimeout(800);
    const pkgVisible = await page.locator(`text=${pkgName}`).isVisible();
    results.push({ workflow: "Create PT Package + reload persistence", pass: pkgVisible });

    // 3. PT Subscriptions: Assign PT & verify after reload
    await page.click('button:has-text("PT Subscriptions")');
    await page.waitForTimeout(500);
    const selects = page.locator("form select");
    await selects.nth(0).selectOption({ index: 1 });
    await selects.nth(1).selectOption({ label: pkgName });
    await selects.nth(2).selectOption({ index: 1 });
    await page.click('button:has-text("Assign PT")');
    await page.waitForSelector('text=PT subscription created.', { timeout: 10000 });
    await page.reload({ waitUntil: "networkidle" });
    await page.click('button:has-text("PT Subscriptions")');
    await page.waitForTimeout(1000);
    const subVisible = await page.locator("p", { hasText: pkgName }).first().isVisible();
    results.push({ workflow: "Create PT Subscription + reload persistence", pass: subVisible });

    // 4. Collect PT Payment (₹2,500)
    await page.locator('button:has-text("Collect PT ₹")').first().click();
    await page.fill('input[placeholder="Amount (INR)"]', "2500");
    await page.click('button:has-text("Confirm Payment")');
    await page.waitForTimeout(1200);
    const payFeedback = await page.locator("text=PT payment recorded.").isVisible();
    results.push({ workflow: "Collect PT Payment (₹2,500)", pass: payFeedback });

    // 5. Log PT Session & verify in Sessions tab after reload
    await page.locator('button:has-text("Log Session")').first().click();
    await page.waitForTimeout(1200);
    await page.reload({ waitUntil: "networkidle" });
    await page.click('button:has-text("Sessions")');
    await page.waitForTimeout(800);
    const sessCount = await page.locator("text=Completed session").count();
    results.push({ workflow: "Log PT Session + reload persistence", pass: sessCount > 0 });

    // 6. Mobile 390px overflow check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    );
    results.push({ workflow: "Mobile 390px no horizontal overflow", pass: !overflow });
    await ownerCtx.close();

    // 7. Trainer Workspace
    const trnCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const trnPage = await trnCtx.newPage();
    await login(trnPage, "qa-trainer@test.gymos.local");
    const trnHeading = await trnPage.locator("h1").first().textContent();
    results.push({
      workflow: "Trainer Workspace dedicated view",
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
