import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const output = path.resolve('docs/design-comparison');
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:5173';
mkdirSync(output, { recursive: true });
const cache = path.join(homedir(), 'AppData/Local/ms-playwright');
const installed = existsSync(cache) ? readdirSync(cache).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse().map((x) => path.join(cache, x, 'chrome-win64/chrome.exe')).find(existsSync) : undefined;
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || installed });
const context = await browser.newContext({ viewport: { width: 430, height: 871 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'zh-CN', reducedMotion: 'reduce' });
const page = await context.newPage();
const errors = [], failed = [], checks = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('requestfailed', (request) => failed.push(request.url()));

async function load() {
  await page.goto(`${base}/design-preview/?style=c`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((image) => image.decode().catch(() => {}))); });
}
async function capture(name) {
  const image = await page.screenshot();
  await sharp(image).png().toFile(path.join(output, `c-${name}@3x.png`));
  await sharp(image).resize(430, 871).png().toFile(path.join(output, `c-${name}.png`));
}
try {
  await load();
  await capture('home');
  assert.equal(await page.locator('[data-c-region]').count(), 8);
  assert.equal(await page.getByRole('navigation', { name: '钱包操作' }).getByRole('button').count(), 4);
  assert.equal(await page.getByRole('navigation', { name: '钱包服务' }).getByRole('button').count(), 8);
  assert.equal(await page.getByRole('navigation', { name: '底部导航' }).getByRole('button').count(), 4);
  for (const word of ['交易平台', '借钱', '贷款', '保险', '理财', '股票', '活动', '红包']) assert.equal(await page.getByText(word, { exact: true }).count(), 0, word);
  assert.match(await page.locator('.c-balance-value').innerText(), /--\s*SFAST/);
  assert.equal(await page.getByRole('button', { name: /未配置网络/ }).count(), 1);
  assert.equal(await page.locator('.c-stake-secondary button').count(), 2);
  assert.ok(await page.locator('.c-asset-card').evaluate((el) => el.getBoundingClientRect().bottom) < await page.locator('.c-bottom-nav').evaluate((el) => el.getBoundingClientRect().top));
  checks.push('Home renders four actions, eight services and unknown on-chain values');
  const broken = await page.locator('img').evaluateAll((imgs) => imgs.filter((image) => !image.complete || image.naturalWidth === 0).map((image) => image.src));
  assert.deepEqual(broken, []);

  for (const [button, dialog] of [['收款', '收款'], ['领收益', '领取收益'], ['网络管理', '网络管理'], ['验证者', '验证者'], ['解绑进度', '解绑进度']]) {
    await page.getByRole('button', { name: button, exact: true }).first().click();
    assert.equal(await page.getByRole('dialog', { name: dialog, exact: true }).count(), 1);
    await page.keyboard.press('Escape');
  }
  await page.getByRole('button', { name: '隐藏余额' }).click();
  assert.match(await page.locator('.c-balance-value').innerText(), /••••/);
  await page.getByRole('button', { name: '显示余额' }).click();
  checks.push('Wallet actions open preview sheets and balance visibility toggles');

  await page.getByRole('navigation', { name: '底部导航' }).getByRole('button', { name: '我的' }).click();
  assert.equal(await page.getByRole('heading', { name: '我的', exact: true }).count(), 1);
  assert.equal(await page.getByText('创建或恢复钱包后使用').count(), 1);
  await capture('profile');
  await page.getByRole('button', { name: '隐藏余额' }).click();
  assert.equal(await page.locator('.c-profile-metrics strong').first().innerText(), '••••');
  await page.getByRole('button', { name: '显示余额' }).click();
  await page.getByRole('navigation', { name: '底部导航' }).getByRole('button', { name: '首页' }).click();
  assert.equal(await page.getByRole('heading', { name: '钱包', exact: true }).count(), 1);
  checks.push('Home and profile views switch without claiming an existing wallet');

  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 740 }]) {
    await page.setViewportSize(viewport);
    await load();
    const geometry = await page.evaluate(() => ({ width: innerWidth, document: document.documentElement.scrollWidth, services: document.querySelector('.c-services').scrollWidth, serviceWidth: document.querySelector('.c-services').clientWidth }));
    assert.ok(geometry.document <= geometry.width && geometry.services <= geometry.serviceWidth, JSON.stringify(geometry));
    const labels = await page.locator('.c-services button').evaluateAll((buttons) => buttons.map((button) => ({ scroll: button.scrollWidth, width: button.clientWidth })));
    assert.ok(labels.every((x) => x.scroll <= x.width), JSON.stringify(labels));
    const initial = await page.screenshot();
    await sharp(initial).resize(viewport.width, viewport.height).png().toFile(path.join(output, `c-${viewport.width}.png`));
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    assert.ok(await page.locator('.c-asset-card').evaluate((element) => element.getBoundingClientRect().bottom) < await page.locator('.c-bottom-nav').evaluate((element) => element.getBoundingClientRect().top));
    const image = await page.screenshot();
    await sharp(image).resize(viewport.width, viewport.height).png().toFile(path.join(output, `c-${viewport.width}-scrolled.png`));
    await page.getByRole('navigation', { name: '底部导航' }).getByRole('button', { name: '我的' }).click();
    const profileLabels = await page.locator('.c-profile-services nav button').evaluateAll((buttons) => buttons.map((button) => ({ scroll: button.scrollWidth, width: button.clientWidth })));
    assert.ok(profileLabels.every((x) => x.scroll <= x.width), JSON.stringify(profileLabels));
    checks.push(`${viewport.width}px: no horizontal overflow, clipped service labels or bottom-nav overlap`);
  }

  await page.setViewportSize({ width: 430, height: 871 });
  await page.goto(`${base}/design-preview/?style=c&screen=profile`, { waitUntil: 'domcontentloaded' });
  assert.equal(await page.getByRole('heading', { name: '我的', exact: true }).count(), 1);
  await page.goto(`${base}/design-preview/?style=c&screen=startup`, { waitUntil: 'domcontentloaded' });
  assert.equal(await page.getByLabel('启动页设计预览').count(), 1);
  await capture('startup');
  const header = Buffer.from(`<svg width="920" height="52" xmlns="http://www.w3.org/2000/svg"><text x="20" y="34" font-family="Microsoft YaHei, Arial, sans-serif" font-size="19" font-weight="700" fill="#172033">C · 钱包首页</text><text x="470" y="34" font-family="Microsoft YaHei, Arial, sans-serif" font-size="19" font-weight="700" fill="#172033">C · 我的</text></svg>`);
  await sharp({ create: { width: 920, height: 935, channels: 4, background: '#eef0f4' } }).composite([{ input: header, left: 0, top: 0 }, { input: path.join(output, 'c-home.png'), left: 20, top: 52 }, { input: path.join(output, 'c-profile.png'), left: 470, top: 52 }]).png().toFile(path.join(output, 'c-overview.png'));
  checks.push('Startup screenshot captured and home/profile comparison generated');
  assert.deepEqual(errors, []);
  assert.deepEqual(failed, []);
  checks.push('No uncaught browser exceptions or failed requests');
  writeFileSync(path.join(output, 'c-verification.json'), JSON.stringify({ passed: true, checks }, null, 2));
  console.log(JSON.stringify({ passed: true, checks }, null, 2));
} finally { await browser.close(); }
