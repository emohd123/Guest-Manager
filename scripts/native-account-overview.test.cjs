const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const nodes = node => !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)];
function account(locale = 'en', dark = false, access = null) {
  let panel = ''; const calls = [];
  const imports = {
    react: { ...React, useState: () => [panel, fn => { panel = typeof fn === 'function' ? fn(panel) : fn; }] },
    'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { Pressable: 'Pressable', ScrollView: 'Scroll', View: 'View' },
    '@expo/vector-icons/Feather': { default: 'Icon' }, 'expo-constants': { default: { expoConfig: { version: 'test-version' } } },
    './typography': { Text: 'Text' }, './native-kit': { NativeButton: 'Button', direction: x => ({ writingDirection: x === 'ar' ? 'rtl' : 'ltr' }), useNativeStyles: () => ({ card: { borderColor: 'gray' }, muted: { color: 'gray' }, body: { color: 'white' } }) },
    './NativePushSettings': { NativePushSettings: 'Push' }, '../features/appAppearance': { useAppAppearance: () => ({ dark, toggle: () => calls.push('appearance') }) },
    '../api/nativeCustomer': { nativeRequest: async () => ({ emailChangeRequested: false }) },
    '../features/organizerAccess': { hasOrganizerAccess: data => Boolean(data?.adminAccess?.companyId && data.adminAccess.readOnly && data.adminAccess.customerCompanyId) },
  };
  const output = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('mobile/src/ui/AccountOverview.tsx', 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports: output, require: key => { if (!(key in imports)) throw Error(key); return imports[key]; } });
  const props = { locale, name: 'Demo Buyer', email: 'demo@example.com', tickets: 3, busy: false, offline: false, error: '', data: { adminAccess: access, orders: [], notifications: [], messages: [] }, token: async () => 'unused', onTickets: () => calls.push('tickets'), onStaff: () => calls.push('staff'), onSignOut: () => calls.push('signout'), onLocale: () => calls.push('locale'), onOpenPage: path => calls.push(path), onRefresh: () => calls.push('refresh') };
  return { calls, render: () => output.AccountOverview(props) };
}
test('profile has direct tickets and working settings without a fabricated wallet balance', () => {
  const app = account(); const tree = app.render();
  const row = label => nodes(tree).find(n => n.props?.label === label);
  assert.equal(row('My tickets').props.value, '3'); row('My tickets').props.onPress();
  row('Language').props.onPress(); row('Appearance').props.onPress();
  assert.deepEqual(app.calls, ['tickets', 'locale', 'appearance']);
  assert.equal(row('Staff scanner'), undefined);
  assert.equal(row('Orders'), undefined);
  assert.equal(row('Notifications'), undefined);
  assert.equal(row('Region & currency').props.onPress, undefined);
  assert.equal(nodes(tree).some(n => n.props?.children === 'Wallet'), false);
  assert.equal(nodes(tree).some(n => n.type === 'Push'), false);
});
test('organiser tools are limited to linked customers, while scanner permission is independent', () => {
  for (const access of [null, { companyId: 'company', readOnly: true }, { companyId: 'company', readOnly: false }]) {
    const tree = account('en', false, access).render();
    assert.equal(nodes(tree).some(n => n.props?.label === 'Organiser dashboard'), false);
    assert.equal(nodes(tree).some(n => n.props?.children === 'Activity'), false);
  }
  const app = account('en', false, { companyId: 'company', readOnly: true, customerCompanyId: 'customer', canScan: true });
  const tree = app.render();
  nodes(tree).find(n => n.props?.label === 'Organiser dashboard').props.onPress();
  nodes(tree).find(n => n.props?.label === 'Staff scanner').props.onPress();
  assert.deepEqual(app.calls, ['/dashboard', 'staff']);
});
test('Arabic and dark mode preserve ticket access, support and signout', () => {
  const app = account('ar', true); const tree = app.render();
  nodes(tree).find(n => n.props?.label === 'تذاكري').props.onPress();
  nodes(tree).find(n => n.props?.title === 'مركز الدعم').props.onPress();
  const signout = nodes(tree).find(n => n.type === 'Pressable' && nodes(n).some(c => c.props?.children === 'تسجيل الخروج'));
  signout.props.onPress(); assert.deepEqual(app.calls, ['tickets', '/contact', 'signout']);
  assert.ok(nodes(tree).some(n => n.props?.label === 'المظهر' && n.props.value === 'داكن'));
});
