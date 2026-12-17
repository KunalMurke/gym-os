import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(process.cwd(), "qa-screenshots-task5");
fs.mkdirSync(outDir, { recursive: true });

const password = process.env.QA_TEST_PASSWORD || "GymOsQa!2026";
const baseUrl = "http://127.0.0.1:4173";

async function login(page, email) {
  await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 20000 });
  await page.waitForTimeout(1500);
}

async function main() {
  const server = spawn("npm", ["run", "preview", "--", "--port", "4173", "--host", "127.0.0.1"], {
    shell: true,
    stdio: "ignore",
  });

  await new Promise((r) => setTimeout(r, 2500));

  const browser = await chromium.launch();
  try {
    // 1. Owner Dashboard Desktop
    const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const ownerPage = await ownerCtx.newPage();
    await login(ownerPage, "qa-owner@test.gymos.local");
    await ownerPage.screenshot({ path: path.join(outDir, "owner-dashboard-desktop.png") });

    // 2. Owner Dashboard Mobile (390px)
    await ownerPage.setViewportSize({ width: 390, height: 844 });
    await ownerPage.waitForTimeout(500);
    await ownerPage.screenshot({ path: path.join(outDir, "owner-dashboard-mobile.png") });
    await ownerCtx.close();

    // 3. Trainer Dashboard Desktop
    const trainerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const trainerPage = await trainerCtx.newPage();
    await login(trainerPage, "qa-trainer@test.gymos.local");
    await trainerPage.screenshot({ path: path.join(outDir, "trainer-dashboard-desktop.png") });
    await trainerCtx.close();
  } finally {
    await browser.close();
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
