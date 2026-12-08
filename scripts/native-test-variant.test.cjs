const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const configFile = require.resolve('../mobile/app.config.js');
function config(variant) {
  const previous = process.env.ITICKET_APP_VARIANT;
  try {
    if (variant) process.env.ITICKET_APP_VARIANT = variant;
    else delete process.env.ITICKET_APP_VARIANT;
    delete require.cache[configFile];
    return require(configFile).expo;
  } finally {
    if (previous === undefined) delete process.env.ITICKET_APP_VARIANT;
    else process.env.ITICKET_APP_VARIANT = previous;
    delete require.cache[configFile];
  }
}
test('test app is isolated and has push disabled without production Firebase JSON', () => {
  const value = config('nativeTest');
  assert.equal(value.name, 'iTicket Test');
  assert.equal(value.android.package, 'iticket.info.test');
  assert.equal(value.scheme, 'iticket-test');
  assert.equal(value.extra.pushConfigured, false);
  assert.equal(value.android.googleServicesFile, undefined);
});
test('production identity remains unchanged', () => {
  const value = config();
  assert.equal(value.name, 'iTicket');
  assert.equal(value.android.package, 'iticket.info');
  assert.equal(value.extra.appVariant, 'production');
});
test('disabled push rejects before accessing credentials or notification APIs', async () => {
  const source = ts.transpileModule(fs.readFileSync('mobile/src/features/nativePush.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  vm.runInNewContext(source, { exports, require: (name) => name === '../config' ? { isPushConfigured: () => false } : {}, setTimeout, clearTimeout });
  await assert.rejects(exports.connectNativePush(), /disabled in this test build/);
});
