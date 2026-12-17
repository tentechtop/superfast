const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
let strings = 0;
function compare(before, after, location) {
  if (typeof before === 'string') {
    assert.equal(after, before.replace(/\bRabby\b/g, 'superfast'), location);
    strings += 1;
  } else if (before && typeof before === 'object') {
    assert.deepEqual(Object.keys(after), Object.keys(before), `Locale keys changed: ${location}`);
    for (const key of Object.keys(before)) {
      if (key === '__skip_translation') assert.deepEqual(after[key], before[key]);
      else compare(before[key], after[key], location + '.' + key);
    }
  } else assert.equal(after, before, location);
}
for (const locale of fs.readdirSync(path.join(root, '_raw/locales'))) {
  const file = `_raw/locales/${locale}/messages.json`;
  if (!fs.existsSync(path.join(root, file))) continue;
  const original = JSON.parse(execFileSync('git', ['show', `bae583c63ea45ffad1cb5a40ce46e9e17db85218:${file}`], { cwd: root, encoding: 'utf8', windowsHide: true }));
  const current = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  compare(original, current, locale);
}
console.log(`Verified ${strings} locale strings: only product name changed; keys/placeholders/markup preserved.`);
