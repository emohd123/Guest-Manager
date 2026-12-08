const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
function banner(locale = 'en', count = 3, dark = false) {
  const slots = []; let cursor = 0; let tree; let gesture; let effects = []; let cleanup = []; let timer; const opened = [];
  const hooks = { ...React,
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }]; },
    useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
    useMemo(fn) { return fn(); }, useEffect(fn) { effects.push(fn); },
  };
  const imports = { react: hooks, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { Image: 'Image', Modal: 'Modal', Pressable: 'Pressable', View: 'View', PanResponder: { create: handlers => { gesture = handlers; return { panHandlers: {} }; } } },
    '@expo/vector-icons/Feather': 'Icon', '@expo/vector-icons/MaterialCommunityIcons': { default: 'CategoryIcon' }, 'expo-linear-gradient': { LinearGradient: 'Gradient' }, './typography': { Text: 'Text' },
    './native-kit': { useNativeStyles: () => ({ body: {}, title: {} }) }, '../features/appAppearance': { useAppAppearance: () => ({ dark }) },
    '../features/discoveryFilters': { homeCategorySections: () => [{ key: 'concerts', title: 'Concerts' }, { key: 'sports', title: 'Sports' }, { key: 'comedy', title: 'Comedy' }, { key: 'nightlife', title: 'Nightlife' }] }, '../features/nativeMarketplace': { eventPrice: () => 'BHD 1', eventTitle: e => e.title, nativeEventDate: () => 'Date' },
  };
  const output = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('mobile/src/ui/NativeDiscoveryHeader.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports: output, require: name => { if (name.endsWith('.png')) return 'local-atlas'; if (!(name in imports)) throw Error(name); return imports[name]; }, Date, setInterval: (fn, delay) => { assert.equal(delay, 7000); timer = fn; return 1; }, clearInterval: () => { timer = null; } });
  const events = Array.from({ length: count }, (_, i) => ({ id: String(i), title: `Event ${i}`, startsAt: '2026-12-01' }));
  const nodes = node => !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)];
  function render() { cleanup.forEach(fn => fn?.()); effects = []; cursor = 0; tree = output.NativeDiscoveryHeader({ events, locale, day: '', category: '', onOpen: event => opened.push(event.id) }); cleanup = effects.map(fn => fn()); }
  render();
  return { render, opened, get categoryCircles() { return nodes(tree).filter(n => n.type === 'Gradient' && n.props.style?.borderRadius === 26); }, get categoryIcons() { return nodes(tree).filter(n => n.props?.testID === 'category-icon'); }, get gesture() { return gesture; }, get hero() { return nodes(tree).find(n => n.props?.testID === 'discovery-hero'); }, get title() { return nodes(tree).find(n => /^Event /.test(n.props?.children))?.props.children; }, tick() { timer?.(); }, unmount() { cleanup.forEach(fn => fn?.()); }, get timer() { return timer; } };
}

test('category circles use the coordinated brand palette and highlight the selection in both themes', () => {
  for (const dark of [false, true]) {
    const app = banner('en', 3, dark);
    assert.equal(app.categoryIcons.length, 5);
    assert.ok(app.categoryIcons.every(icon => icon.props.children));
    assert.equal(app.categoryIcons[2].props.children.props.value, 'sports');
    assert.equal(app.categoryIcons[3].props.children.props.value, 'comedy');
    assert.equal(app.categoryIcons[4].props.children.props.value, 'nightlife');
    for (const [index, cell] of [[2, 4], [3, 2], [4, 5]]) {
      const component = app.categoryIcons[index].props.children;
      const artwork = component.type(component.props);
      assert.equal(artwork.props.testID, 'realistic-category-artwork');
      assert.equal(artwork.props.children.props.style.left, -(cell % 4) * 40);
      assert.equal(artwork.props.children.props.style.top, -Math.floor(cell / 4) * 40);
    }
    assert.equal(new Set(app.categoryCircles.map(circle => circle.props.colors.join(','))).size, 2);
    assert.equal(app.categoryCircles[0].props.style.borderWidth, 1);
    assert.equal(app.categoryCircles[0].props.style.borderColor, '#67E8F9');
    assert.ok(app.categoryCircles.slice(1).every(circle => circle.props.style.borderWidth === 1));
  }
});
test('left and right swipes move featured events and wrap at both ends', () => {
  const app = banner();
  for (const [dx, title] of [[-100, 'Event 1'], [100, 'Event 0'], [100, 'Event 2'], [-100, 'Event 0']]) {
    assert.equal(app.gesture.onMoveShouldSetPanResponder({}, { dx, dy: 5 }), true);
    app.gesture.onPanResponderGrant(); app.gesture.onPanResponderRelease({}, { dx, dy: 5 }); app.render(); assert.equal(app.title, title);
  }
  assert.equal(app.opened.length, 0);
});
test('vertical scrolling and small movements never switch the banner', () => {
  const app = banner();
  for (const [dx, dy] of [[10, 0], [70, 100], [25, 2]]) {
    if (dx !== 25) assert.equal(app.gesture.onMoveShouldSetPanResponder({}, { dx, dy }), false);
    app.gesture.onPanResponderRelease({}, { dx, dy }); app.render(); assert.equal(app.title, 'Event 0');
  }
});
test('automatic rotation pauses during touch, resumes afterwards and cleans up', () => {
  const app = banner(); app.hero.props.onTouchStart(); app.tick(); assert.equal(app.title, 'Event 0');
  app.hero.props.onTouchEnd(); app.tick(); app.render(); assert.equal(app.title, 'Event 1');
  app.gesture.onPanResponderGrant(); app.tick(); app.gesture.onPanResponderTerminate(); app.render(); assert.equal(app.title, 'Event 1');
  app.tick(); app.render(); assert.equal(app.title, 'Event 2'); app.unmount(); assert.equal(app.timer, null);
});
test('Arabic swiping follows RTL direction', () => {
  const app = banner('ar'); app.gesture.onPanResponderRelease({}, { dx: 100, dy: 0 }); app.render(); assert.equal(app.title, 'Event 1');
  app.gesture.onPanResponderRelease({}, { dx: -100, dy: 0 }); app.render(); assert.equal(app.title, 'Event 0');
});
test('empty and single-event lists never capture swipes or start a timer', () => {
  for (const count of [0, 1]) { const app = banner('en', count); assert.equal(app.gesture.onMoveShouldSetPanResponder({}, { dx: 100, dy: 0 }), false); assert.equal(app.timer, undefined); app.gesture.onPanResponderRelease({}, { dx: 100, dy: 0 }); app.render(); assert.equal(app.title, count ? 'Event 0' : undefined); }
});
