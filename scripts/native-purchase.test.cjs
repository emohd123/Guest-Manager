const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
function load(file, imports, globals = {}) {
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, require: (key) => { if (!(key in imports)) throw Error(`Unexpected dependency: ${key}`); return imports[key]; }, URL, Date, Intl, Error, ...globals });
  return exports;
}
const marketplace = load('mobile/src/features/nativeMarketplace.ts', {});
const event = { id: 'e5000000-0000-4000-8000-000000000001', title: 'Demo event', publicUrl: '/e/demo/test', currency: 'BHD', startsAt: '2026-12-01T12:00:00Z', companyName: 'Demo', ticketTypes: [{ id: 'ticket', name: 'General Admission', price: 10000, currency: 'BHD', minPerOrder: 1, maxPerOrder: 2, quantityTotal: 2, quantitySold: 0, available: true }], galleryImages: [] };
function harness(options = {}) {
  const states = [], refs = [], dependencies = [], cleanups = [];
  let cursor, refCursor, effectCursor, effects = [], tree;
  let quantities = options.quantities || {};
  let seating = options.seating;
  const calls = [], opened = [], pageVisits = [], signedIn = [];
  const session = options.signedOut ? null : { name: 'Demo', email: 'demo@iticket.example' };
  const customer = { session, token: async () => 'test-bearer' };
  const fakeReact = { ...React,
    useState(initial) { const index = cursor++; if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial; return [states[index], (value) => { states[index] = typeof value === 'function' ? value(states[index]) : value; }]; },
    useRef(initial) { const index = refCursor++; return refs[index] ||= { current: initial }; },
    useEffect(work, deps) { const index = effectCursor++; if (!dependencies[index] || deps.some((value, pos) => value !== dependencies[index][pos])) { dependencies[index] = deps; effects.push(() => { cleanups[index]?.(); cleanups[index] = work(); }); } },
  };
  const { NativeEventScreen } = load('mobile/src/screens/NativeEventScreen.tsx', {
    react: fakeReact, 'react-native': { Image: 'Image', Linking: { openURL: async (url) => opened.push(url) }, Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Share: { share: async () => {} }, View: 'View' },
    'expo-web-browser': { openBrowserAsync: async (url) => { opened.push(url); return { type: 'dismiss' }; } },
    '../ui/typography': { Text: 'Text' }, '@expo/vector-icons/Feather': 'Icon',
    '../api/nativeCustomer': { nativeRequest: async (path, token, init) => { calls.push({ path, token, init }); if (path === '/api/payments/benefit/status') return options.paymentStatus || { enabled: false, stripeEnabled: true, mpgsEnabled: false }; if (path.endsWith('/booking-options')) { if (seating instanceof Error) throw seating; return { hasReservedSeating: seating }; } if (options.order instanceof Error) throw options.order; return options.order || { checkoutUrl: 'https://checkout.stripe.com/c/pay/test' }; } },
    '../config': { getApiBaseUrl: () => 'https://www.iticket.info' }, '../features/customerContext': { useCustomer: () => customer }, '../features/nativeMarketplace': marketplace,
    '../ui/InAppPaymentSheet': { InAppPaymentSheet: 'PaymentSheet' },
    '../ui/native-kit': { direction: () => ({}), NativeButton: 'Button', useNativeStyles: () => ({ root: {}, content: {}, card: {}, title: {}, body: {}, heading: {}, row: {}, muted: {}, error: {}, header: { borderColor: '#eee' } }) },
  });
  const props = { event: { ...event, ...(options.event || {}) }, locale: options.locale || 'en', saved: false, onSave() {}, onSignIn: () => signedIn.push(true), onTickets() {}, onOpenPage: (url) => pageVisits.push(url), onQuantitiesChange: (value) => { quantities = value; } };
  function render() { cursor = refCursor = effectCursor = 0; effects = []; tree = NativeEventScreen({ ...props, quantities }); effects.splice(0).forEach((work) => work()); return tree; }
  function elements(node) { if (!node || typeof node !== 'object') return []; if (Array.isArray(node)) return node.flatMap((item) => elements(item)); return [node, ...elements(node.props?.children)]; }
  function button(title) { return elements(tree).find((node) => node.type === 'Button' && (typeof title === 'string' ? node.props.title === title : title.test(node.props.title))); }
  function strings(node) { if (typeof node === 'string' || typeof node === 'number') return String(node); if (!node || typeof node !== 'object') return ''; if (Array.isArray(node)) return node.map(strings).join(' '); return strings(node.props?.children); }
  function pressRadio(label) { const node = elements(tree).find((item) => item.type === 'Pressable' && item.props.accessibilityRole === 'radio' && strings(item).includes(label)); if (!node) throw Error(`No payment option ${label}`); node.props.onPress(); }
  function sheetUrl() { const sheet = elements(tree).find((node) => node.type === 'PaymentSheet'); return sheet?.props.url ? [sheet.props.url] : []; }
  return { pressRadio, render, button, strings: () => strings(tree), calls, get opened() { return [...opened, ...sheetUrl()]; }, pageVisits, signedIn, setSeating: (value) => { seating = value; }, unmount: () => cleanups.forEach((work) => work?.()) };
}
const flush = () => new Promise(setImmediate);
async function settled(options) { const app = harness(options); app.render(); await flush(); app.render(); return app; }

test('checkout groups the event, ticket holder, item prices, fees and total without duplicate policy text', async () => {
  const app = await settled({ quantities: { ticket: 1 } });
  app.button('Proceed to checkout').props.onPress(); app.render();
  assert.match(app.strings(), /Order summary/);
  assert.match(app.strings(), /Ticket holder/);
  assert.match(app.strings(), /per ticket/);
  assert.match(app.strings(), /Subtotal/);
  assert.match(app.strings(), /Service fee \(10%\)/);
  assert.doesNotMatch(app.strings(), /Tickets are refundable only/);
  assert.equal(app.button('Read terms and conditions'), undefined);
  assert.equal(app.button('Read refund policy'), undefined);
  assert.ok(app.button('Accept terms and refund policy'));
  assert.equal(app.button('Continue to secure payment').props.disabled, true);
});
test('ordinary events, unknown configuration, errors and malformed flags never offer seats', async () => {
  for (const seating of [undefined, false, 'true', new Error('offline')]) {
    const app = await settled({ seating });
    assert.equal(app.button('Choose reserved seats'), undefined);
    assert.equal(app.button(/Check payment status/), undefined);
  }
});
test('seat option stays hidden while loading and appears only after a true capability response', async () => {
  const app = harness({ seating: true });
  app.render(); assert.equal(app.button('Choose reserved seats'), undefined);
  await flush(); app.render(); assert.ok(app.button('Choose reserved seats'));
  await app.button('Choose reserved seats').props.onPress();
  await flush();
  assert.deepEqual(app.pageVisits, ['/e/demo/test#tickets']);
});
test('disabled or failed seating recheck never opens an obsolete map', async () => {
  for (const result of [false, new Error('offline')]) {
    const app = await settled({ seating: true }); app.setSeating(result);
    await app.button('Choose reserved seats').props.onPress(); await flush(); app.render();
    assert.equal(app.pageVisits.length, 0);
    assert.equal(app.button('Choose reserved seats'), undefined);
  }
});
test('unmounted seating request cannot change component state', async () => {
  const app = harness({ seating: true }); app.render(); app.unmount();
  await flush(); app.render(); assert.equal(app.button('Choose reserved seats'), undefined);
});
test('zero total, quantity limits and required terms work before purchase', async () => {
  const app = await settled({});
  assert.match(app.strings(), /BHD\s*0\.000/);
  assert.equal(app.button('Continue to secure payment').props.disabled, true);
  app.button('+').props.onPress(); app.render(); assert.match(app.strings(), /BHD\s*110\.000/);
  assert.equal(app.button('Continue to secure payment').props.disabled, true);
  app.button('+').props.onPress(); app.render(); assert.equal(app.button('+').props.disabled, true);
  app.button('−').props.onPress(); app.render(); app.button('−').props.onPress(); app.render();
  assert.match(app.strings(), /BHD\s*0\.000/);
});
test('paid checkout sends verified identity and opens only trusted Stripe; return is not confirmation', async () => {
  const app = await settled({ quantities: { ticket: 1 } });
  app.button('Proceed to checkout').props.onPress(); app.render();
  assert.equal(app.calls.some((call) => call.path === '/api/orders'), false);
  app.button('Accept terms and refund policy').props.onPress(); app.render();
  await app.button('Continue to secure payment').props.onPress(); await flush(); app.render();
  const order = app.calls.find((call) => call.path === '/api/orders');
  assert.equal(order.token, 'test-bearer');
  assert.equal(JSON.parse(order.init.body).eventId, event.id);
  assert.deepEqual(app.opened, ['https://checkout.stripe.com/c/pay/test']);
  assert.doesNotMatch(app.strings(), /Booking confirmed/);
});
test('BENEFIT checkout opens in the in-app browser without treating return as payment proof', async () => {
  const app = await settled({ quantities: { ticket: 1 }, order: { checkoutUrl: 'https://test.benefit-gateway.bh/payment/hosted.htm?PaymentID=test' } });
  app.button('Proceed to checkout').props.onPress(); app.render();
  app.button('Accept terms and refund policy').props.onPress(); app.render();
  await app.button('Continue to secure payment').props.onPress(); await flush(); app.render();
  assert.equal(app.opened.length, 1);
  assert.match(app.opened[0], /^https:\/\/test\.benefit-gateway\.bh\//);
  assert.doesNotMatch(app.strings(), /Booking confirmed/);
});
test('free booking confirms only after server success', async () => {
  const app = await settled({ quantities: { ticket: 1 }, event: { ticketTypes: [{ ...event.ticketTypes[0], price: 0 }] }, order: { success: true } });
  app.button('Proceed to checkout').props.onPress(); app.render();
  assert.equal(app.calls.some((call) => call.path === '/api/orders'), false);
  app.button('Accept terms and refund policy').props.onPress(); app.render();
  await app.button('Continue to secure payment').props.onPress(); await flush(); app.render();
  assert.match(app.strings(), /Booking confirmed/); assert.equal(app.opened.length, 0);
  assert.equal(app.button('Proceed to checkout').props.disabled, true);
});
test('malicious payment URL and order errors cannot produce false confirmations', async () => {
  for (const order of [{ checkoutUrl: 'https://evil.example/pay' }, new Error('sold out')]) {
    const app = await settled({ quantities: { ticket: 1 }, order });
    app.button('Proceed to checkout').props.onPress(); app.render();
  assert.equal(app.calls.some((call) => call.path === '/api/orders'), false);
  app.button('Accept terms and refund policy').props.onPress(); app.render();
    await app.button('Continue to secure payment').props.onPress(); await flush(); app.render();
    assert.equal(app.opened.length, 0); assert.doesNotMatch(app.strings(), /Booking confirmed/);
    assert.match(app.strings(), /Invalid payment destination|sold out/);
  }
});
test('signed-out checkout opens sign-in without creating an order', async () => {
  const app = await settled({ quantities: { ticket: 1 }, signedOut: true });
  app.button('Proceed to checkout').props.onPress(); app.render();
  assert.equal(app.calls.some((call) => call.path === '/api/orders'), false);
  app.button('Accept terms and refund policy').props.onPress(); app.render();
  await app.button('Sign in to book').props.onPress();
  assert.equal(app.signedIn.length, 1); assert.equal(app.calls.some((call) => call.path === '/api/orders'), false);
});
test('rapid repeated checkout taps create only one request', async () => {
  const app = await settled({ quantities: { ticket: 1 } });
  app.button('Proceed to checkout').props.onPress(); app.render();
  assert.equal(app.calls.some((call) => call.path === '/api/orders'), false);
  app.button('Accept terms and refund policy').props.onPress(); app.render();
  const press = app.button('Continue to secure payment').props.onPress;
  await Promise.all([press(), press()]);
  await flush();
  assert.equal(app.calls.filter((call) => call.path === '/api/orders').length, 1);
});

async function payWith(options, methodLabel) {
  const app = await settled({ quantities: { ticket: 1 }, ...options });
  app.button('Proceed to checkout').props.onPress(); app.render();
  if (methodLabel) { app.pressRadio(methodLabel); app.render(); }
  app.button('Accept terms and refund policy').props.onPress(); app.render();
  await app.button('Continue to secure payment').props.onPress(); await flush(); app.render();
  return app;
}
test('checkout offers BENEFIT first and sends the chosen payment method like the website', async () => {
  const app = await payWith({ paymentStatus: { enabled: true, mpgsEnabled: true, stripeEnabled: false }, order: { checkoutUrl: 'https://www.benefit-gateway.bh/payment/hosted.htm?PaymentID=1' } });
  assert.match(app.strings(), /BENEFIT debit card/); assert.match(app.strings(), /Visa \/ Mastercard/);
  assert.equal(JSON.parse(app.calls.find((call) => call.path === '/api/orders').init.body).paymentMethod, 'benefit');
  assert.deepEqual(app.opened, ['https://www.benefit-gateway.bh/payment/hosted.htm?PaymentID=1']);
  assert.ok(app.button('Open my tickets')); assert.match(app.strings(), /Finish paying/); assert.doesNotMatch(app.strings(), /Booking confirmed/);
});
test('Visa / Mastercard opens the site card-pay page in the in-app browser', async () => {
  const app = await payWith({ paymentStatus: { enabled: true, mpgsEnabled: true, stripeEnabled: false }, order: { checkoutUrl: '/checkout/card-pay?session=SESSION0001' } }, 'Visa / Mastercard');
  assert.equal(JSON.parse(app.calls.find((call) => call.path === '/api/orders').init.body).paymentMethod, 'mpgs');
  assert.deepEqual(app.opened, ['https://www.iticket.info/checkout/card-pay?session=SESSION0001']);
});
test('other pages on the site are not accepted as payment destinations', async () => {
  const app = await payWith({ paymentStatus: { enabled: false, mpgsEnabled: true, stripeEnabled: false }, order: { checkoutUrl: '/account/login' } });
  assert.equal(app.opened.length, 0); assert.match(app.strings(), /Invalid payment destination/);
});
test('no order is created when no online payment method is available', async () => {
  const app = await payWith({ paymentStatus: { enabled: false, mpgsEnabled: false, stripeEnabled: false } });
  assert.equal(app.calls.some((call) => call.path === '/api/orders'), false); assert.equal(app.opened.length, 0);
  assert.match(app.strings(), /Online payment is not available/);
});
