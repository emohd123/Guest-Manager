const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const moduleOutput = { exports: {} };
const source = fs.readFileSync(require('node:path').join(__dirname, '../mobile/src/features/nativeMarketplace.ts'), 'utf8');
new Function('exports', 'require', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(moduleOutput.exports, require);
const { appPageUrl, filterEvents, eventPrice, eventTitle, nativeEventDate } = moduleOutput.exports;
const event = { id: 'a', title: 'Bahrain Music', titleAr: 'موسيقى البحرين', venueName: 'Manama', minPrice: 5, currency: 'BHD' };

test('search supports English, Arabic, venues and saved filters', () => {
  assert.equal(filterEvents([event], ' bahrain ').length, 1);
  assert.equal(filterEvents([event], 'البحرين').length, 1);
  assert.equal(filterEvents([event], 'manama').length, 1);
  assert.equal(filterEvents([event], '', []).length, 0);
  assert.equal(filterEvents([event], '', ['a']).length, 1);
  assert.equal(filterEvents([event], 'missing').length, 0);
});
test('embedded links retain anchors and query parameters with explicit locale', () => {
  const url = new URL(appPageUrl('https://www.iticket.info', '/e/company/event?x=1#tickets', 'ar'));
  assert.equal(url.searchParams.get('x'), '1');
  assert.equal(url.searchParams.get('locale'), 'ar');
  assert.equal(url.searchParams.get('mobile_app'), '1');
  assert.equal(url.hash, '#tickets');
});
test('embedded authenticated pages cannot be redirected to external origins', () => {
  for (const path of ['https://evil.example', '//evil.example', 'javascript:alert(1)', 'data:text/html,test']) {
    assert.throws(() => appPageUrl('https://www.iticket.info', path, 'en'));
  }
});
test('price distinguishes free, paid and unavailable pricing', () => {
  assert.match(eventPrice(event, 'en'), /BHD/);
  assert.match(eventPrice({ ...event, minPrice: 12500 }, 'en'), /125\.000/);
  assert.doesNotMatch(eventPrice({ ...event, minPrice: 12500 }, 'en'), /12,500/);
  assert.equal(eventPrice({ ...event, minPrice: 0 }, 'en'), 'Free');
  assert.equal(eventPrice({ ...event, minPrice: null }, 'en'), 'View details');
  assert.equal(eventPrice({ ...event, minPrice: 0 }, 'ar'), 'مجاني');
});
test('Arabic event titles gracefully fall back when translation is unavailable', () => {
  assert.equal(eventTitle(event, 'ar'), event.titleAr);
  assert.equal(eventTitle({ ...event, titleAr: null }, 'ar'), event.title);
  assert.equal(eventTitle(event, 'en'), event.title);
});
test('event dates tolerate invalid timezone settings without crashing the app', () => {
  assert.equal(nativeEventDate('bad-date', 'en'), 'Date to be announced');
  assert.equal(nativeEventDate('2026-11-20T09:00:00Z', 'en', 'Not/AZone'), nativeEventDate('2026-11-20T09:00:00Z', 'en', 'Asia/Bahrain'));
});
