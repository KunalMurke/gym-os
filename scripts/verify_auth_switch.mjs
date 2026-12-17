import { chromium } from "playwright";
import { spawn } from "node:child_process";

const password = process.env.QA_TEST_PASSWORD || "GymOsQa!2026";
const baseUrl = "http://127.0.0.1:4179";

async function login(page, email) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 20000 });
  await page.waitForTimeout(1500);
}

async function signOut(page) {
  await page.locator('button:has-text("Sign out")').first().click();
  await page.waitForSelector('input[type="email"]', { timeout: 15000 });
  await page.waitForTimeout(800);
}

async function main() {
  const server = spawn("npm", ["run", "preview", "--", "--port", "4179", "--host", "127.0.0.1"], {
    shell: true,
    stdio: "ignore",
  });
  await new Promise((r) => setTimeout(r, 4500));

  const results = [];
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    // 1. Owner
    await login(page, "qa-owner@test.gymos.local");
    const ownerText = await page.locator("body").innerText();
    results.push({ step: "Owner login", pass: ownerText.includes("Collections") });
    await signOut(page);

    // 2. Manager (same browser context, no manual storage clear)
    await login(page, "qa-manager@test.gymos.local");
    const mgrText = await page.locator("body").innerText();
    results.push({ step: "Owner -> SignOut -> Manager", pass: !mgrText.includes("Total Collections") });
    await signOut(page);

    // 3. Trainer (same browser context)
    await login(page, "qa-trainer@test.gymos.local");
    const trnHeading = await page.locator("h1").first().textContent();
    results.push({ step: "Manager -> SignOut -> Trainer", pass: Boolean(trnHeading && trnHeading.includes("My Assigned Members")) });
    await signOut(page);

    // 4. Back to Owner
    await login(page, "qa-owner@test.gymos.local");
    const ownerText2 = await page.locator("body").innerText();
    results.push({ step: "Trainer -> SignOut -> Owner", pass: ownerText2.includes("Collections") });

    await ctx.close();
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
