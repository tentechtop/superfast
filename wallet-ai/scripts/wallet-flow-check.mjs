import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const base = process.env.PREVIEW_URL || 'http://127.0.0.1:5173';
const cache = path.join(homedir(), 'AppData/Local/ms-playwright');
const installed = existsSync(cache)
  ? readdirSync(cache)
    .filter((item) => /^chromium-\d+$/.test(item))
    .sort()
    .reverse()
    .map((item) => path.join(cache, item, 'chrome-win64/chrome.exe'))
    .find(existsSync)
  : undefined;
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || installed });
const context = await browser.newContext({ viewport: { width: 430, height: 871 }, isMobile: true, hasTouch: true, locale: 'zh-CN', reducedMotion: 'reduce' });
const page = await context.newPage();
const errors = [];
const failedRequests = [];
const checks = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('requestfailed', (request) => failedRequests.push(request.url()));

async function closeDialog() {
  await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).click();
}

async function waitForAssets() {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
  });
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await waitForAssets();
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForAssets();

  await page.getByRole('button', { name: '切换钱包', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '创建钱包', exact: true }).click();
  await page.getByLabel('钱包名称').fill('测试钱包');
  await page.getByLabel('演示口令（可选）').fill('demo');
  await page.getByRole('dialog').getByRole('button', { name: '创建钱包', exact: true }).click();
  assert.match(await page.locator('.simple-wallet-switch').innerText(), /测试钱包/);
  checks.push('create wallet');

  await page.getByRole('button', { name: '未配置网络', exact: true }).click();
  await page.locator('.network-list-item').first().click();
  assert.match(await page.locator('.simple-network').innerText(), /Superfast 测试网/);
  checks.push('select network');

  await page.getByRole('button', { name: '查看我的资产', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '领取测试网 SFAST', exact: true }).click();
  assert.match(await page.locator('.simple-balance-number').innerText(), /100\s*SFAST/);
  checks.push('claim testnet faucet');

  await page.getByRole('navigation', { name: '钱包操作' }).getByRole('button', { name: '转账', exact: true }).click();
  await page.getByLabel('收款地址').fill('sf1recipientdemo');
  await page.getByLabel('转账金额（SFAST）').fill('12');
  await page.getByRole('dialog').getByRole('button', { name: '确认转账', exact: true }).click();
  assert.match(await page.locator('.simple-balance-number').innerText(), /88\s*SFAST/);
  checks.push('validate and send transfer');

  await page.getByRole('navigation', { name: '钱包操作' }).getByRole('button', { name: '质押', exact: true }).click();
  await page.getByLabel('质押金额（SFAST）').fill('20');
  await page.getByRole('dialog').getByRole('button', { name: '确认质押', exact: true }).click();
  assert.match(await page.locator('.simple-stake-card').innerText(), /20\s*SFAST/);
  checks.push('stake asset');

  await page.getByRole('navigation', { name: '底部导航' }).getByRole('button', { name: '记录', exact: true }).click();
  assert.match(await page.getByRole('dialog', { name: '交易记录' }).innerText(), /收款/);
  assert.match(await page.getByRole('dialog', { name: '交易记录' }).innerText(), /转账/);
  await closeDialog();
  checks.push('view transaction records');

  await page.getByRole('navigation', { name: '钱包操作' }).getByRole('button', { name: '收款', exact: true }).click();
  assert.equal(await page.getByLabel('收款二维码预览').count(), 1);
  assert.match(await page.getByRole('dialog', { name: '收款' }).innerText(), /sf1/);
  await closeDialog();
  checks.push('show receive address and QR preview');

  await page.getByRole('navigation', { name: '底部导航' }).getByRole('button', { name: '我的', exact: true }).click();
  await page.getByRole('dialog', { name: '我的' }).getByText('安全中心', { exact: true }).click();
  await page.getByRole('dialog', { name: '安全中心' }).getByRole('button', { name: '立即锁定', exact: true }).click();
  assert.match(await page.locator('.simple-wallet-switch').innerText(), /钱包已锁定/);
  checks.push('lock wallet from security center');

  assert.deepEqual(errors, []);
  const unexpectedFailedRequests = failedRequests.filter((url) => !url.endsWith('.woff2'));
  assert.deepEqual(unexpectedFailedRequests, []);
  console.log(JSON.stringify({ passed: true, checks, errors, failedRequests: unexpectedFailedRequests }, null, 2));
} finally {
  await browser.close();
}
