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

test('website order: upcoming soonest first, undated last, past newest first, tickets by type then seat', () => {
  const { splitWalletGroups } = exportsObject;
  const now = Date.parse('2026-12-08T12:00:00Z');
  const group = (key, starts_at, ends_at, tickets = []) => ({ key, event: { id: key, title: key, starts_at, ends_at }, tickets });
  const t = (id, name, seat) => ({ id, metadata: { ticketTypeName: name, seat: seat ? { seat } : undefined }, events: null });
  const { upcoming, past } = splitWalletGroups([group('old', '2026-01-01'), group('none', null), group('later', '2027-03-01'), group('recent', '2026-11-01'), group('soon', '2026-12-20', null, [t('b', 'VIP', '2'), t('a', 'GA'), t('c', 'VIP', '10')])], now);
  assert.deepEqual(upcoming.map(g => g.key), ['soon', 'later', 'none']);
  assert.deepEqual(past.map(g => g.key), ['recent', 'old']);
  assert.deepEqual(upcoming[0].tickets.map(x => x.id), ['a', 'b', 'c']);
});

function loadTsx(file, imports) {
  const vm = require('node:vm');
  const output = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports: output, require: name => { if (!(name in imports)) throw Error('Unexpected import ' + name); return imports[name]; }, Date, Number, Error, Intl, JSON, Math });
  return output;
}
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];

test('My tickets shows event sliders; tapping an event opens only its tickets, with a way back', () => {
  const React = require('react');
  const fixture = [ticket('a', { ...event('one'), starts_at: '2099-12-01', ends_at: '2099-12-31' }), ticket('b', { ...event('two'), starts_at: '2099-11-01' }), ticket('c', { ...event('one'), starts_at: '2099-12-01', ends_at: '2099-12-31' }), ticket('d', { ...event('old'), starts_at: '2020-01-01' })];
  let openEvent = null;
  const hooks = { ...React, useState: value => value === null ? [openEvent, next => { openEvent = next; }] : [Array.isArray(value) ? fixture : value, () => {}], useRef: value => ({ current: value }), useCallback: fn => fn, useEffect() {} };
  const output = loadTsx('mobile/src/screens/NativeAccountScreen.tsx', {
    react: hooks, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { ActivityIndicator: 'Loading', BackHandler: { addEventListener: () => ({ remove() {} }) }, ScrollView: 'Scroll', View: 'View' },
    '../ui/typography': { Text: 'Text' }, '../ui/BrandWordmark': { BrandWordmark: 'Brand' },
    '../api/nativeCustomer': {}, '../features/customerContext': { useCustomer: () => ({ ready: true, session: { userId: 'qa' } }) },
    '../features/walletGroups': exportsObject, '../storage/nativeWallet': {},
    '../ui/TicketWallet': { EventSliders: 'EventSliders', EventTicketsDetail: 'EventTicketsDetail' },
    '../ui/native-kit': { direction: () => ({}), NativeButton: 'Button', NativeField: 'Field', useNativeStyles: () => ({}) },
    '../ui/AccountOverview': { AccountOverview: 'Overview' },
    '../ui/NativeAuthForm': { NativeAuthForm: 'AuthForm' }, '../features/appAppearance': { useForcedDark() {} },
  });
  let root = output.NativeAccountScreen({ locale: 'en', wallet: true, onOpenPage() {} });
  const sliders = nodes(root).find(node => node.type === 'EventSliders');
  assert.deepEqual(sliders.props.upcoming.map(g => g.event.id), ['two', 'one']);
  assert.deepEqual(sliders.props.past.map(g => g.event.id), ['old']);
  sliders.props.onOpen('event:one');
  root = output.NativeAccountScreen({ locale: 'en', wallet: true, onOpenPage() {} });
  assert.equal(root.type, 'EventTicketsDetail');
  assert.deepEqual(root.props.group.tickets.map(x => x.id), ['a', 'c']);
  root.props.onBack();
  assert.equal(openEvent, null);
});

test('ticket card matches the website: QR payload and status', () => {
  const React = require('react');
  let enlarged = false;
  const hooks = { ...React, useState: value => typeof value === 'boolean' ? [enlarged, next => { enlarged = next; }] : [value, () => {}], useRef: value => ({ current: value }) };
  const ui = loadTsx('mobile/src/ui/TicketWallet.tsx', {
    react: hooks, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { FlatList: 'FlatList', Image: 'Image', Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'Scroll', View: 'View', useWindowDimensions: () => ({ width: 400 }) },
    '@expo/vector-icons/Feather': 'Icon', '@expo/vector-icons/MaterialCommunityIcons': 'Icon', 'expo-linear-gradient': { LinearGradient: 'Gradient' },
    './typography': { Text: 'Text' }, './QrCode': { QrCode: 'QR' }, '../features/appAppearance': { useAppAppearance: () => ({ dark: false }) },
    '../features/walletGroups': exportsObject,
  });
  const ev = { id: 'one', title: 'Gala', slug: 'gala', starts_at: '2099-12-01T18:00:00Z', ends_at: '2099-12-31T00:00:00Z', companies: { slug: 'acme' }, settings: { publicPage: { venueName: 'Hall' } } };
  const card = ui.ClassicTicketCard({ ticket: { id: 'a', barcode: 'QR-a', status: 'valid', checked_in: false, ticket_types: { name: 'VIP', price: 25000, currency: 'BHD' }, events: ev }, event: ev, expiresAt: ev.ends_at, locale: 'en' });
  const qr = nodes(card).find(node => node.type === 'QR');
  assert.deepEqual(JSON.parse(qr.props.value), { v: 1, ticket: 'QR-a', expiresAt: ev.ends_at });
  const text = nodes(card).filter(n => n.type === 'Text').map(n => [n.props.children].flat().join('')).join('|');
  assert.match(text, /Available ticket/); assert.match(text, /Gala/); assert.match(text, /Hall/); assert.match(text, /VIP/);
  assert.equal(ui.walletEventUrl(ev), '/e/acme/gala');
  assert.ok(!nodes(card).some(n => n.type === 'Text' && [n.props.children].flat().join('') === 'Open event'));
  const used = ui.ClassicTicketCard({ ticket: { id: 'b', barcode: 'QR-b', status: 'valid', checked_in: true, events: ev }, event: ev, expiresAt: ev.ends_at, locale: 'en' });
  assert.match(nodes(used).filter(n => n.type === 'Text').map(n => [n.props.children].flat().join('')).join('|'), /Used ticket/);
});
