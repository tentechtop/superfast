const { test: it } = require('node:test');
const assert = require('node:assert/strict');
const configureBabel = require('../babel.config');

function aliases(channel) {
  const previous = process.env.RABBY_MOBILE_BUILD_CHANNEL;
  const previousAlias = process.env.buildchannel;
  process.env.RABBY_MOBILE_BUILD_CHANNEL = channel;
  delete process.env.buildchannel;
  try {
    const config = configureBabel({
      caller: read => read({ name: 'metro', dev: false }),
      cache: { using: () => {} },
    });
    return config.plugins.find(plugin => plugin[0] === 'module-resolver')[1]
      .alias;
  } finally {
    if (previous === undefined) delete process.env.RABBY_MOBILE_BUILD_CHANNEL;
    else process.env.RABBY_MOBILE_BUILD_CHANNEL = previous;
    if (previousAlias === undefined) delete process.env.buildchannel;
    else process.env.buildchannel = previousAlias;
  }
}
it('excludes fixture screens and automatic approval from production aliases', () => {
  const result = aliases('selfhost');
  assert.match(
    result['^@/screens/Testkits/DevWatchAddressFixtureImport$'],
    /\.prod$/,
  );
  assert.match(
    result['^@/devtools/regressionScenarios/superfastApproval$'],
    /\.prod$/,
  );
  assert.match(result['^@/devtools/regressionScenarios/runtime$'], /\.prod$/);
});
it('selects the real non-production scenarios only for the acceptance channel', () => {
  const result = aliases('selfhost-reg');
  assert.equal(
    result['^@/screens/Testkits/DevWatchAddressFixtureImport$'],
    undefined,
  );
  assert.match(
    result['^@/devtools/regressionScenarios/superfastApproval$'],
    /\.nonprod$/,
  );
});
