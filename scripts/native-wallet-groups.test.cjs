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

test('upcoming events come first, soonest first, then past events, newest first', () => {
  const { sortWalletGroups, walletGroupEnded } = exportsObject;
  const now = Date.parse('2026-12-08T12:00:00Z');
  const group = (id, starts_at, ends_at) => ({ key: id, event: starts_at ? { id, title: id, starts_at, ends_at } : null, tickets: [] });
  const sorted = sortWalletGroups([group('old', '2026-01-01T10:00:00Z'), group('none'), group('later', '2027-03-01T10:00:00Z'), group('recent', '2026-11-01T10:00:00Z'), group('soon', '2026-12-20T10:00:00Z'), group('running', '2026-12-08T10:00:00Z', '2026-12-08T22:00:00Z')], now);
  assert.deepEqual(sorted.map(g => g.key), ['running', 'soon', 'later', 'recent', 'old', 'none']);
  assert.equal(walletGroupEnded(group('recent', '2026-11-01T10:00:00Z'), now), true);
  assert.equal(walletGroupEnded(group('running', '2026-12-08T10:00:00Z', '2026-12-08T22:00:00Z'), now), false);
});

test('wallet shows one card per event; tapping opens only that event\'s QR tickets with a way back', () => {
  const React = require('react');
  const vm = require('node:vm');
  const fixture = [ticket('a', { ...event('one'), starts_at: '2099-12-01', ends_at: '2099-12-31' }), ticket('b', { ...event('two'), starts_at: '2099-11-01' }), ticket('c', { ...event('one'), starts_at: '2099-12-01', ends_at: '2099-12-31' })];
  let openEvent = null;
  const hooks = { ...React, useState: value => value === null ? [openEvent, next => { openEvent = next; }] : [Array.isArray(value) ? fixture : value, () => {}], useRef: value => ({ current: value }), useCallback: fn => fn, useEffect() {} };
  const imports = {
    react: hooks, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { ActivityIndicator: 'Loading', BackHandler: { addEventListener: () => ({ remove() {} }) }, Image: 'Image', Pressable: 'Pressable', ScrollView: 'Scroll', View: 'View' },
    '@expo/vector-icons/Feather': 'Icon',
    '../ui/typography': { Text: 'Text' }, '../ui/BrandWordmark': { BrandWordmark: 'Brand' },
    '../api/nativeCustomer': {}, '../features/customerContext': { useCustomer: () => ({ ready: true, session: { userId: 'qa' } }) },
    '../features/nativeMarketplace': { nativeEventDate: () => 'Date' }, '../features/walletGroups': exportsObject,
    '../storage/nativeWallet': {}, '../ui/QrCode': { QrCode: 'QR' },
    '../ui/native-kit': { direction: () => ({}), NativeButton: 'Button', NativeField: 'Field', useNativeStyles: () => ({}) },
    '../ui/NativePushSettings': { NativePushSettings: 'Push' },
    '../ui/AccountOverview': { AccountOverview: 'Overview' },
  };
  const output = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('mobile/src/screens/NativeAccountScreen.tsx', 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports: output, require: name => { if (!(name in imports)) throw Error('Unexpected import ' + name); return imports[name]; }, Date, Number, Error });
  const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
  const expand = tree => nodes(tree).flatMap(node => typeof node.type === 'function' ? [node, ...expand(node.type(node.props))] : [node]);
  let root = output.NativeAccountScreen({ locale: 'en', wallet: true });
  const groups = nodes(root).filter(node => node.type?.name === 'WalletGroup');
  assert.deepEqual(groups.map(g => g.props.group.event.id), ['two', 'one']);
  assert.equal(expand(root).filter(node => node.type === 'QR').length, 0);
  groups[1].props.onOpen();
  assert.equal(openEvent, 'event:one');
  root = output.NativeAccountScreen({ locale: 'en', wallet: true });
  const qrs = expand(root).filter(node => node.type === 'QR');
  assert.deepEqual(qrs.map(q => JSON.parse(q.props.value).ticket), ['QR-a', 'QR-c']);
  const back = nodes(root.type(root.props)).find(node => node.type === 'Pressable');
  back.props.onPress();
  assert.equal(openEvent, null);
});
