const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('mobile/src/features/legalPolicies.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: exportsObject });
for (const [key, route] of [['terms', 'terms-of-service'], ['refund', 'refund-policy']]) {
  test(`${key} policy preserves complete website copy in English and Arabic`, () => {
    const source = fs.readFileSync(`src/app/(marketing)/${route}/page.tsx`, 'utf8');
    const english = Function('return ' + source.match(/const sections = (\[[\s\S]*?\n\]);/)[1])();
    const arabic = JSON.parse(source.match(/const arabicSections = (\[.*\]);/)[1]);
    assert.deepEqual(JSON.parse(JSON.stringify(exportsObject.legalPolicies[key])), { en: english, ar: arabic });
  });
}
test('native privacy policy retains website sections and both language versions', () => {
  const output = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('mobile/src/features/privacyPolicy.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: output });
  const source = fs.readFileSync('src/app/(marketing)/privacy-policy/page.tsx', 'utf8');
  const en = Function('return ' + source.match(/const sections = (\[[\s\S]*?\n\]);/)[1])();
  const ar = JSON.parse(source.match(/const arabicSections = (\[.*\]);/)[1]);
  for (const [locale, expected] of [['en', en], ['ar', ar]]) {
    const actual = JSON.parse(JSON.stringify(output.privacyPolicy[locale]));
    assert.deepEqual(actual.slice(1, 6), expected);
    assert.equal(actual.length, 8);
    assert.ok(actual[7].body.includes('info@onestonead.com'));
  }
  const app = fs.readFileSync('mobile/src/screens/NativeMarketplaceScreen.tsx', 'utf8');
  assert.ok(app.includes('["/terms-of-service", "/refund-policy", "/privacy-policy"]'));
});
