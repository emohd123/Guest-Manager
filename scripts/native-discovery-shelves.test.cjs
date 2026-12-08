const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const filters = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('mobile/src/features/discoveryFilters.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: filters, Date, Intl });
const nodes = node => !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)];
function render(locale = 'en', dark = true, events = []) {
  const opened = [], saved = []; let viewed = 0;
  const imports = {
    react: require('react'), 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { FlatList: 'FlatList', Image: 'Image', Pressable: 'Pressable', View: 'View', StyleSheet: { create: x => x }, useWindowDimensions: () => ({ width: 360 }) },
    '@expo/vector-icons/Feather': 'Icon', './typography': { Text: 'Text' },
    '../features/appAppearance': { useAppAppearance: () => ({ dark }) },
    '../features/discoveryFilters': filters,
    '../features/nativeMarketplace': { eventTitle: e => e.title, eventPrice: () => 'BHD 5.000', nativeEventDate: () => '20 Nov' },
  };
  const output = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('mobile/src/ui/DiscoveryShelves.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports: output, require: name => imports[name], Date });
  const tree = output.DiscoveryShelves({ events, locale, saved: ['one'], onOpen: e => opened.push(e.id), onSave: id => saved.push(id), onViewAll: () => viewed++ });
  return { tree, opened, saved, get viewed() { return viewed; } };
}
test('three demo shelves are populated and preserve event navigation', () => {
  const events = [{ id: 'one', title: 'Bahrain event', categorySlug: 'concerts', startsAt: new Date(Date.now() + 86400000).toISOString() }];
  const app = render('en', true, events);
  const rails = nodes(app.tree).filter(n => n.type === 'FlatList');
  assert.equal(rails.length, 3);
  assert.ok(rails.every(n => n.props.horizontal));
  assert.equal(rails[0].props.data[0], events[0]);
  const card = rails[0].props.renderItem({ item: events[0] });
  assert.equal(card.props.style[1].width, 360 * 0.76);
  assert.ok(nodes(card).some(node => node.props?.style?.aspectRatio === 1.8));
  assert.ok(nodes(card).some(node => node.props?.children === 'BHD 5.000'));
  const buttons = nodes(card).filter(n => n.type === 'Pressable');
  buttons[0].props.onPress(); buttons[1].props.onPress();
  assert.deepEqual(app.opened, ['one']); assert.deepEqual(app.saved, ['one']);
  assert.equal(buttons[1].props.accessibilityState.selected, true);
  nodes(app.tree).find(n => n.type === 'Pressable').props.onPress(); assert.equal(app.viewed, 1);
});
test('Arabic rails reverse direction and light mode remains supported', () => {
  const app = render('ar', false, [{ id: 'one', title: 'فعالية', startsAt: '2099-12-01' }]);
  assert.ok(nodes(app.tree).filter(n => n.type === 'FlatList').every(n => n.props.inverted));
  assert.ok(nodes(app.tree).some(n => n.props?.children === 'عرض الكل'));
});
test('empty event feed does not render blank shelves; circle catalogue stays complete', () => {
  const rails = nodes(render().tree).filter(n => n.type === 'FlatList');
  assert.equal(rails.length, 0);
  const sections = filters.homeCategorySections([{ id: 'uncategorized' }], 'en');
  assert.equal(sections.length, 10);
  assert.ok(sections.every(s => s.key !== 'uncategorized' && s.title !== 'Other events'));
});

test('preview starts with Popular events and Whats new, uses only real events and never mutates categories', () => {
  const events = Object.freeze([Object.freeze({ id: 'a', categorySlug: 'sports', startsAt: '2026-12-01' }), Object.freeze({ id: 'b', categorySlug: 'concerts', startsAt: '2026-11-20' })]);
  const sections = filters.previewHomeSections(events, 'en');
  assert.deepEqual(Array.from(sections, section => section.title), ['Popular events', "What's new", 'Coming up']);
  assert.ok(sections.every(section => section.items.length > 0 && section.items.every(item => events.includes(item))));
  assert.equal(sections[1].items[0].id, 'b');
  assert.equal(sections[2].items[0].id, 'b');
  assert.equal(events[0].categorySlug, 'sports');
  assert.equal(filters.homeCategorySections(events, 'en').length, 10);
});

test('dashboard category changes move an event between shelves; custom categories work', () => {
  const events = [{ id: 'a', categorySlug: 'concerts', category: 'Concerts' }, { id: 'b', categorySlug: 'sports', category: 'Sports' }, { id: 'c', categorySlug: 'corporate', category: 'Corporate', categoryAr: 'شركات' }];
  const sections = filters.eventCategorySections(events, 'en');
  assert.equal(sections.length, 3);
  assert.equal(sections.find(s => s.key === 'concerts').items[0].id, 'a');
  assert.equal(filters.eventCategorySections(events, 'ar').find(s => s.key === 'corporate').title, 'شركات');
  events[0].categorySlug = 'sports'; events[0].category = 'Sports';
  const changed = filters.eventCategorySections(events, 'en');
  assert.equal(changed.length, 2);
  assert.equal(changed.find(s => s.key === 'sports').items.length, 2);
  assert.equal(filters.discoveryMatches(events[0], 'concerts', ''), false);
  assert.equal(filters.discoveryMatches(events[0], 'sports', ''), true);
});
