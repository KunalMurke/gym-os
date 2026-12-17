import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(process.cwd(), "qa-screenshots-task5e");
fs.mkdirSync(outDir, { recursive: true });

const password = process.env.QA_TEST_PASSWORD || "GymOsQa!2026";
const baseUrl = "http://127.0.0.1:4178";

async function login(page, email) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 20000 });
  await page.waitForTimeout(1200);
}

async function main() {
  const server = spawn("npm", ["run", "preview", "--", "--port", "4178", "--host", "127.0.0.1"], {
    shell: true,
    stdio: "ignore",
  });
  await new Promise((r) => setTimeout(r, 4500));

  const browser = await chromium.launch();
  try {
    // 1. Owner Dashboard Desktop
    const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const ownerPage = await ownerCtx.newPage();
    await login(ownerPage, "qa-owner@test.gymos.local");
    await ownerPage.waitForTimeout(3000);
    await ownerPage.screenshot({ path: path.join(outDir, "owner-dashboard.png") });

    // 2. Staff Management
    await ownerPage.goto(`${baseUrl}/staff`, { waitUntil: "networkidle" });
    await ownerPage.waitForTimeout(1000);
    await ownerPage.screenshot({ path: path.join(outDir, "staff-management.png") });

    // 3. Personal Training
    await ownerPage.goto(`${baseUrl}/personal-training`, { waitUntil: "networkidle" });
    await ownerPage.waitForTimeout(1000);
    await ownerPage.screenshot({ path: path.join(outDir, "personal-training.png") });

    // 4. Owner Mobile Dashboard (390px)
    await ownerPage.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
    await ownerPage.setViewportSize({ width: 390, height: 844 });
    await ownerPage.waitForTimeout(600);
    await ownerPage.screenshot({ path: path.join(outDir, "owner-mobile-dashboard.png") });
    await ownerCtx.close();

    // 5. Trainer Client Workspace
    const trnCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const trnPage = await trnCtx.newPage();
    await login(trnPage, "qa-trainer@test.gymos.local");
    await trnPage.screenshot({ path: path.join(outDir, "trainer-workspace.png") });
    await trnCtx.close();

    console.log("TASK5E_SCREENSHOTS_OK");
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
