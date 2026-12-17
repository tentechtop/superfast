'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const acceptance = process.argv[2] === 'acceptance';
const variant = acceptance ? 'superfastAcceptance' : 'superfastPreview';
const file = path.resolve(__dirname, '../rabby-mobile/apps/mobile/android/app/build/generated/sourcemaps/react', variant, 'index.android.bundle.map');
const bytes = fs.readFileSync(file);
const map = JSON.parse(bytes);
function sources(value) {
  return [...(value.sources || []), ...(value.sections || []).flatMap(section => sources(section.map))];
}
const graph = sources(map).map(source => source.replace(/\\/g, '/'));
const regression = graph.filter(source => source.includes('devtools/regressionScenarios/'));
const nonprod = regression.filter(source => source.includes('.nonprod.') || source.includes('/scenarios/'));
const expectedRuntime = `runtime.${acceptance ? 'nonprod' : 'prod'}.ts`;
if (!regression.some(source => source.endsWith(expectedRuntime))) throw new Error('Expected regression runtime alias missing from bundle graph');
if (!acceptance && nonprod.length) throw new Error('Production bundle contains non-production regression implementations');
if (acceptance && !regression.some(source => source.endsWith('fixture.nonprod.ts'))) throw new Error('Acceptance bundle has no fixture implementation');
console.log(JSON.stringify({ variant, sourceMapSha256: crypto.createHash('sha256').update(bytes).digest('hex'), modules: graph.length, regressionImplementation: expectedRuntime, nonproductionRegressionModules: nonprod.length, result: 'PASS' }));
