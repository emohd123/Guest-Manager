const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, imports) {
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, Intl, Date, require: (name) => imports[name] ?? require(name) });
  return exports;
}
const filters = load('mobile/src/features/discoveryFilters.ts', {});
test('date filters use Bahrain midnight rather than UTC', () => {
  const event = { startsAt: '2026-11-10T21:30:00Z' };
  assert.equal(filters.discoveryMatches(event, '', '2026-11-11'), true);
  assert.equal(filters.discoveryMatches(event, '', '2026-11-10'), false);
  assert.equal(filters.discoveryMatches(event, '', 'tomorrow', new Date('2026-11-10T12:00:00Z')), true);
});
test('category and date filters combine and reset without losing events', () => {
  const event = { categorySlug: 'sports', startsAt: '2026-11-20T12:00:00Z' };
  assert.equal(filters.discoveryMatches(event, 'sports', '2026-11-20'), true);
  assert.equal(filters.discoveryMatches(event, 'comedy', '2026-11-20'), false);
  assert.equal(filters.discoveryMatches(event, '', ''), true);
  assert.equal(filters.discoveryMatches({ startsAt: 'invalid' }, '', 'today'), false);
});
const flatten = (style) => Array.isArray(style) ? Object.assign({}, ...style.map(flatten)) : style ?? {};
const typography = load('mobile/src/ui/typography.tsx', { 'react-native': { Text: 'Text', TextInput: 'TextInput', StyleSheet: { flatten } } });
test('Latin headings use matching Inter font weights', () => {
  const result = typography.Text({ style: { fontWeight: '900' }, children: 'Tickets' });
  assert.equal(flatten(result.props.style).fontFamily, 'InterBlack');
  assert.equal(flatten(result.props.style).fontWeight, 'normal');
});
test('Arabic selects connected Noto Sans Arabic with no Latin letter spacing', () => {
  const result = typography.Text({ style: { fontWeight: '900', letterSpacing: 3 }, children: 'التذاكر' });
  assert.equal(flatten(result.props.style).fontFamily, 'NotoArabicBold');
  assert.equal(flatten(result.props.style).letterSpacing, 0);
});
test('matching font assets are packaged locally for offline startup', () => {
  const app = fs.readFileSync('mobile/App.tsx', 'utf8');
  for (const match of app.matchAll(/require\("(@expo-google-fonts\/[^\"]+)"\)/g)) assert.ok(fs.existsSync(`mobile/node_modules/${match[1]}`));
  assert.ok(app.includes('!fontsLoaded && !fontError'));
});
test('event mobile sections keep ticket and policy links before gallery and recommendations last', () => {
  const source = fs.readFileSync('mobile/src/screens/NativeEventScreen.tsx', 'utf8');
  const sections = ['tr("Important information"', 'tr("Tickets"', '<PolicyRow title={tr("Terms', '<PolicyRow title={tr("Refund', 'tr("Event gallery"', 'tr("Location"', 'tr("Lineup"', 'tr("MORE TO EXPLORE"'];
  const offsets = sections.map((section) => source.indexOf(section));
  assert.ok(offsets.every((offset) => offset >= 0));
  assert.deepEqual(offsets, [...offsets].sort((a, b) => a - b));
  assert.ok(source.includes('gallery.slice(0, 4)'));
  assert.ok(source.includes('cart.length === 0 ? money(0)'));
});
test('the account and ticket screens share the marketplace navigation', () => {
  const source = fs.readFileSync('mobile/src/screens/NativeMarketplaceScreen.tsx', 'utf8').replace(/\r\n/g, '\n');
  assert.ok(source.includes('<MarketplaceDock s={s} rtl={rtl} active="tickets"'));
  assert.ok(source.includes('setScreen(null);\n    setTab(target);'));
  assert.ok(source.includes('function MarketplaceDock('));
});
