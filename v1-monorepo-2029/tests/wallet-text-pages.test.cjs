const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const dir = path.resolve(`.build/text-pages-${Date.now()}-${process.pid}`);
fs.mkdirSync(dir, { recursive: true });
const modulePath = path.join(dir, 'textPages.js');
fs.writeFileSync(
  modulePath,
  babel.transformFileSync('packages/wallet-ui/src/textPages.ts', {
    babelrc: false,
    configFile: false,
    presets: ['module:@react-native/babel-preset'],
  }).code,
  { flag: 'wx' },
);
const { textPages } = require(modulePath);
test('every part of a large Unicode reply is navigable without truncation or split surrogate pairs', () => {
  const text = 'PUBLIC 汉🌐\n'.repeat(100000);
  const pages = textPages(text);
  assert.ok(pages.length > 60);
  assert.equal(pages.join(''), text);
  for (const page of pages) assert.ok(!/[\uD800-\uDBFF]$/.test(page));
});
test('empty, exact boundary and one-past-boundary remain lossless', () => {
  for (const text of ['', 'a'.repeat(12000), 'a'.repeat(12001), 'abc🌐def'])
    assert.equal(textPages(text, 4).join(''), text);
  assert.throws(() => textPages('x', 1), /PAGE_SIZE/);
});
