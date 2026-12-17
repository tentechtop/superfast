import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const target = path.resolve('docs/design-comparison');
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:5173';
mkdirSync(target, { recursive: true });
const cache = path.join(homedir(), 'AppData/Local/ms-playwright');
const installed = existsSync(cache) ? readdirSync(cache).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse().map((x) => path.join(cache, x, 'chrome-win64/chrome.exe')).find(existsSync) : undefined;
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || installed });
const context = await browser.newContext({ viewport: { width: 430, height: 871 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'zh-CN', reducedMotion: 'reduce' });
const page = await context.newPage();
const errors = [];
const failed = [];
const checks = [];
const prefix = process.env.DESIGN_TEST_PREFIX || 'balanced-';
page.on('pageerror', (error) => errors.push(error.message));
page.on('requestfailed', (request) => failed.push(request.url()));

async function load(variant, screen = 'home') {
  await page.goto(`${base}/design-preview/?style=${variant}&screen=${screen}`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((image) => image.decode().catch(() => {}))); });
}

try {
  for (const style of ['a', 'b']) {
    for (const screen of ['startup', 'home']) {
      await load(style, screen);
      const buffer = await page.screenshot();
      await sharp(buffer).resize(430, 871).png().toFile(path.join(target, `${prefix}${style}-${screen}.png`));
      await sharp(buffer).png().toFile(path.join(target, `${prefix}${style}-${screen}@3x.png`));
      if (screen === 'startup') {
        assert.equal(await page.getByLabel('启动页设计预览').count(), 1);
        assert.equal(await page.locator('.startup-brand img').evaluate((image) => image.naturalWidth > 0), true);
      } else {
        assert.equal(await page.locator('[data-region]').count(), 7);
        assert.equal(await page.getByRole('navigation', { name: '钱包操作' }).getByRole('button').count(), 4);
        assert.equal(await page.getByRole('navigation', { name: '底部导航' }).getByRole('button').count(), 4);
        for (const term of ['交易平台', 'Alpha', '股票', '理财', '邀请好友', '行情', '交易足球预测', 'NBA']) {
          assert.equal(await page.getByText(term, { exact: true }).count(), 0, `Unexpected ${term}`);
        }
        assert.equal(await page.getByRole('button', { name: '未配置网络', exact: true }).count(), 1);
        assert.match(await page.locator('.simple-balance-number').innerText(), /--\s*SFAST/);
        assert.equal(await page.locator('.simple-stake-item').count(), 3);
        assert.equal(await page.getByText('委托奖励', { exact: true }).count(), 1);
        assert.equal(await page.locator('.simple-asset-card').count(), 1);
        const broken = await page.locator('img').evaluateAll((imgs) => imgs.filter((image) => !image.complete || image.naturalWidth === 0).map((image) => image.src));
        assert.deepEqual(broken, []);
        await page.getByRole('button', { name: '收款', exact: true }).click();
        assert.equal(await page.getByRole('dialog', { name: '收款' }).count(), 1);
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: '未配置网络', exact: true }).click();
        assert.equal(await page.getByRole('dialog', { name: '网络管理' }).count(), 1);
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: '领取收益', exact: true }).click();
        assert.equal(await page.getByRole('dialog', { name: '领取收益' }).count(), 1);
        assert.match(await page.getByRole('dialog', { name: '领取收益' }).innerText(), /可领取委托奖励/);
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: '查看我的资产', exact: true }).click();
        assert.equal(await page.getByRole('dialog', { name: 'SFAST 资产' }).count(), 1);
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: '隐藏余额' }).click();
        assert.equal(await page.getByRole('button', { name: '显示余额' }).count(), 1);
        assert.match(await page.locator('.simple-balance-number').innerText(), /••••••/);
        await page.getByRole('button', { name: '显示余额' }).click();
      }
      checks.push(`${style.toUpperCase()} ${screen}: screenshot captured and ${screen === 'startup' ? 'brand image' : 'regions and interaction'} verified`);
    }
    for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 740 }]) {
      await page.setViewportSize(viewport);
      await load(style);
      const geometry = await page.evaluate(() => ({ width: innerWidth, document: document.documentElement.scrollWidth, toolbar: document.querySelector('.simple-header').scrollWidth, toolbarClient: document.querySelector('.simple-header').clientWidth }));
      assert.ok(geometry.document <= geometry.width && geometry.toolbar <= geometry.toolbarClient, JSON.stringify(geometry));
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      assert.ok(await page.locator('.simple-recent-card').evaluate((el) => el.getBoundingClientRect().bottom) < await page.locator('.simple-bottom-nav').evaluate((el) => el.getBoundingClientRect().top));
      checks.push(`${style.toUpperCase()} ${viewport.width}px: no horizontal overflow or bottom-nav overlap`);
    }
    await page.setViewportSize({ width: 430, height: 871 });
  }
  for (const screen of ['home', 'startup']) {
    const header = Buffer.from(`<svg width="920" height="52" xmlns="http://www.w3.org/2000/svg"><text x="20" y="34" font-family="Microsoft YaHei, Arial, sans-serif" font-size="19" font-weight="700" fill="#172033">A · 原钱包风格</text><text x="470" y="34" font-family="Microsoft YaHei, Arial, sans-serif" font-size="19" font-weight="700" fill="#172033">B · 富途参考风格</text></svg>`);
    await sharp({ create: { width: 920, height: 935, channels: 4, background: '#eef0f4' } }).composite([{ input: header, left: 0, top: 0 }, { input: path.join(target, `${prefix}a-${screen}.png`), left: 20, top: 52 }, { input: path.join(target, `${prefix}b-${screen}.png`), left: 470, top: 52 }]).png().toFile(path.join(target, `${prefix}compare-${screen}.png`));
  }
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  assert.equal(await page.getByText('交易平台', { exact: true }).count(), 0);
  assert.equal(await page.getByRole('navigation', { name: '钱包操作' }).getByRole('button').count(), 4);
  checks.push('Default entry opens the wallet-only preview');
  assert.deepEqual(errors, []);
  assert.deepEqual(failed, []);
  checks.push('No uncaught browser exceptions or failed requests');
  writeFileSync(path.join(target, `${prefix}verification.json`), JSON.stringify({ passed: true, checks }, null, 2));
  console.log(JSON.stringify({ passed: true, checks }, null, 2));
} finally { await browser.close(); }
