import { chromium } from 'playwright';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const baseURL = process.env.PREVIEW_URL || 'http://127.0.0.1:5173';
const captureOnly = process.argv.includes('--capture-only');
const name = process.argv.find((arg) => arg.startsWith('--name='))?.split('=')[1] || 'final';
const output = path.resolve('docs/visual');
mkdirSync(output, { recursive: true });
const cache = path.join(homedir(), 'AppData/Local/ms-playwright');
const installed = existsSync(cache) ? readdirSync(cache).filter((item) => /^chromium-\d+$/.test(item)).sort().reverse().map((item) => path.join(cache, item, 'chrome-win64/chrome.exe')).find(existsSync) : undefined;
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || installed });
const context = await browser.newContext({ viewport: { width: 430, height: 871 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'zh-CN', reducedMotion: 'reduce' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const failedRequests = [];
page.on('requestfailed', (request) => failedRequests.push(request.url()));
const checks = [];

async function ready() {
  await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((image) => image.decode().catch(() => {}))); });
}
async function closeSheet() { await page.getByRole('button', { name: '关闭', exact: true }).click(); }
try {
  await ready();
  await page.screenshot({ path: path.join(output, `${name}-430@3x.png`) });
  await sharp(path.join(output, `${name}-430@3x.png`)).resize(430, 871).png().toFile(path.join(output, `${name}-430.png`));
  await page.screenshot({ path: path.join(output, `${name}-430-full.png`), fullPage: true });
  const metrics = await page.locator('[data-region]').evaluateAll((elements) => elements.map((element) => { const r = element.getBoundingClientRect(); return { region: element.getAttribute('data-region'), x: r.x, y: r.y, width: r.width, height: r.height }; }));
  writeFileSync(path.join(output, `${name}-layout.json`), JSON.stringify(metrics, null, 2));
  const reference = await sharp(path.join(output, 'reference-430.png')).toBuffer();
  const actual = await sharp(path.join(output, `${name}-430.png`)).toBuffer();
  await sharp({ create: { width: 876, height: 871, channels: 4, background: '#d3d5d7' } }).composite([{ input: reference, left: 0, top: 0 }, { input: actual, left: 446, top: 0 }]).png().toFile(path.join(output, `${name}-comparison.png`));
  checks.push('430 × 871 screenshot and regional geometry captured');
  if (!captureOnly) {
    assert.equal(await page.locator('[data-region]').count(), 8);
    assert.equal(await page.getByRole('navigation', { name: '底部导航' }).getByRole('button').count(), 5);
    assert.equal(await page.getByRole('navigation', { name: '快捷入口' }).getByRole('button').count(), 5);
    const brokenImages = await page.locator('img').evaluateAll((images) => images.filter((image) => !image.complete || image.naturalWidth === 0).map((image) => image.src));
    assert.deepEqual(brokenImages, []);
    checks.push('Eight regions, five shortcuts, five navigation items and all image assets present');

    await page.getByRole('button', { name: '交易平台', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: '交易平台', exact: true }).getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: '钱包', exact: true }).click();
    checks.push('Top segmented control changes selection');

    await page.getByRole('button', { name: '菜单', exact: true }).click();
    assert.equal(await page.getByRole('dialog', { name: '菜单', exact: true }).count(), 1);
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog').count(), 0);
    await page.getByRole('button', { name: '接收', exact: true }).click();
    assert.equal(await page.getByRole('dialog', { name: '接收资产', exact: true }).count(), 1);
    await closeSheet();
    await page.getByRole('button', { name: '复制钱包地址', exact: true }).click();
    assert.match(await page.getByRole('status').innerText(), /尚未连接钱包/);
    checks.push('Menu/receive sheets open and dismiss; copy refuses nonexistent address');

    await page.getByRole('button', { name: '切换收益统计周期', exact: true }).click();
    assert.match(await page.getByRole('button', { name: '切换收益统计周期', exact: true }).innerText(), /1W/);
    await page.getByRole('button', { name: '活动 2', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: '活动 2', exact: true }).getAttribute('aria-pressed'), 'true');
    checks.push('Performance period and carousel indicators change selection');

    await page.getByRole('searchbox').count();
    await page.getByRole('textbox', { name: '搜索币种' }).fill('SOL');
    assert.equal(await page.locator('.token-row').count(), 1);
    assert.match(await page.locator('.token-row').innerText(), /Solana|SOL/);
    await page.getByRole('button', { name: '清除搜索' }).click();
    await page.getByRole('tab', { name: '股票', exact: true }).click();
    assert.match(await page.locator('.token-row').innerText(), /HOOD/);
    await page.getByRole('tab', { name: '热门', exact: true }).click();
    await page.getByRole('button', { name: 'BSC', exact: true }).click();
    assert.equal(await page.locator('.token-row').count(), 1);
    await page.getByRole('button', { name: '全部', exact: true }).click();
    await page.locator('.time-selector > button').click();
    await page.getByRole('menuitemradio', { name: '24小时' }).click();
    assert.match(await page.locator('.time-selector > button').innerText(), /24小时/);
    checks.push('Search, category, chain and period controls operate');

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const rowBottom = await page.locator('.token-row').last().evaluate((element) => element.getBoundingClientRect().bottom);
    const navTop = await page.locator('.bottom-nav').evaluate((element) => element.getBoundingClientRect().top);
    assert.ok(rowBottom < navTop, `Last row bottom ${rowBottom} overlaps navigation ${navTop}`);
    checks.push('Last market row scrolls completely above fixed navigation');

    for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 800 }, { width: 320, height: 740 }]) {
      await page.setViewportSize(viewport);
      await ready();
      const sizes = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: innerWidth }));
      assert.ok(sizes.document <= sizes.viewport, JSON.stringify(sizes));
      const toolbar = await page.locator('.toolbar').evaluate((element) => ({ client: element.clientWidth, scroll: element.scrollWidth }));
      assert.ok(toolbar.scroll <= toolbar.client, `Toolbar overflow at ${viewport.width}`);
      const screenshot = await page.screenshot();
      await sharp(screenshot).resize(viewport.width, viewport.height).png().toFile(path.join(output, `${name}-${viewport.width}.png`));
      checks.push(`${viewport.width} × ${viewport.height}: no page/toolbar overflow; screenshot captured`);
    }
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(failedRequests, []);
  checks.push('No browser exceptions or failed requests');
  writeFileSync(path.join(output, `${name}-results.json`), JSON.stringify({ baseURL, passed: true, checks, errors, failedRequests }, null, 2));
  console.log(JSON.stringify({ passed: true, checks, metrics }, null, 2));
} finally { await browser.close(); }
