const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const exportsObject = {};
new Function('exports', ts.transpileModule(fs.readFileSync('mobile/src/features/walletGroups.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(exportsObject);
const { groupWalletTickets } = exportsObject;
const event = (id, title = 'Same title') => ({ id, title });
const ticket = (id, events) => ({ id, events, barcode: `QR-${id}`, status: 'valid' });

test('tickets for the same event stay together across separate orders and ticket types', () => {
  const input = [ticket('a', event('one')), ticket('b', event('two')), ticket('c', event('one'))];
  const groups = groupWalletTickets(input);
  assert.deepEqual(groups.map(g => g.tickets.map(t => t.id)), [['a', 'c'], ['b']]);
  assert.equal(groups[0].tickets[1], input[2]);
  assert.equal(groups[0].tickets[1].barcode, 'QR-c');
});
test('identically named but distinct events never merge', () => {
  assert.equal(groupWalletTickets([ticket('a', event('one')), ticket('b', event('two'))]).length, 2);
});
test('array and object event relations group identically', () => {
  assert.equal(groupWalletTickets([ticket('a', [event('one')]), ticket('b', event('one'))]).length, 1);
});
test('missing legacy event relations keep their tickets separate', () => {
  const result = groupWalletTickets([ticket('a', null), ticket('b', [])]);
  assert.equal(result.length, 2);
  assert.equal(result[0].event, null);
});
test('empty and frozen offline data are supported without mutation', () => {
  assert.deepEqual(groupWalletTickets([]), []);
  const input = Object.freeze([Object.freeze(ticket('a', Object.freeze(event('one'))))]);
  assert.equal(groupWalletTickets(input)[0].tickets[0].id, 'a');
});

test('wallet UI collapses each event and reveals all individual QR tickets on demand', () => {
  const React = require('react');
  const vm = require('node:vm');
  const fixture = [ticket('a', { ...event('one'), ends_at: '2099-12-31' }), ticket('b', event('two')), ticket('c', event('one'))];
  let groupMode = false;
  let expanded = false;
  const hooks = { ...React, useState: value => groupMode ? [expanded, next => { expanded = typeof next === 'function' ? next(expanded) : next; }] : [Array.isArray(value) ? fixture : value, () => {}], useRef: value => ({ current: value }), useCallback: fn => fn, useEffect() {} };
  const imports = {
    react: hooks, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { ActivityIndicator: 'Loading', Image: 'Image', ScrollView: 'Scroll', View: 'View' },
    '../ui/typography': { Text: 'Text' }, '../ui/BrandWordmark': { BrandWordmark: 'Brand' },
    '../api/nativeCustomer': {}, '../features/customerContext': { useCustomer: () => ({ ready: true, session: { userId: 'qa' } }) },
    '../features/nativeMarketplace': { nativeEventDate: () => 'Date' }, '../features/walletGroups': { groupWalletTickets },
    '../storage/nativeWallet': {}, '../ui/QrCode': { QrCode: 'QR' },
    '../ui/native-kit': { direction: () => ({}), NativeButton: 'Button', NativeField: 'Field', useNativeStyles: () => ({}) },
    '../ui/NativePushSettings': { NativePushSettings: 'Push' },
    '../ui/AccountOverview': { AccountOverview: 'Overview' },
  };
  const output = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('mobile/src/screens/NativeAccountScreen.tsx', 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports: output, require: name => { if (!(name in imports)) throw Error(name); return imports[name]; }, Date });
  const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
  const root = output.NativeAccountScreen({ locale: 'en', wallet: true });
  const groups = nodes(root).filter(node => node.type?.name === 'WalletGroup');
  assert.equal(groups.length, 2);
  groupMode = true;
  const render = () => groups[0].type(groups[0].props);
  assert.equal(nodes(render()).filter(node => node.type?.name === 'WalletCard').length, 0);
  const view = nodes(render()).find(node => node.props?.title === 'View tickets');
  assert.equal(view.props.expanded, false);
  view.props.onPress();
  const cards = nodes(render()).filter(node => node.type?.name === 'WalletCard');
  assert.equal(cards.length, 2);
  const qr = nodes(cards[0].type(cards[0].props)).find(node => node.type === 'QR');
  assert.equal(JSON.parse(qr.props.value).ticket, 'QR-a');
  nodes(render()).find(node => node.props?.title === 'Hide tickets').props.onPress();
  assert.equal(nodes(render()).filter(node => node.type?.name === 'WalletCard').length, 0);
  assert.ok(nodes(groups[0].type({ ...groups[0].props, locale: 'ar' })).some(node => node.props?.title === 'عرض التذاكر'));
});
