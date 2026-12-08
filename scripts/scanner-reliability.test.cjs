const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(relative, mocks = {}) {
  const source = fs.readFileSync(path.resolve(__dirname, '..', relative), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)(id => Object.hasOwn(mocks, id) ? mocks[id] : require(id), module, module.exports);
  return module.exports;
}

const settle = () => new Promise(resolve => setImmediate(resolve));

function find(tree, predicate) {
  if (!tree || typeof tree !== 'object') return null;
  if (predicate(tree)) return tree;
  for (const child of [tree.props?.children].flat()) {
    const found = find(child, predicate);
    if (found) return found;
  }
  return null;
}

// Exercise the actual component's callbacks; replace camera hardware and React's
// scheduler so races can be reproduced without granting a camera permission.
function scanner(onScan, cameraPromise) {
  let slot = 0;
  let decode;
  let stops = 0;
  const slots = [];
  const effects = [];
  const cleanups = [];
  const controls = { stop: () => { stops++; } };
  const react = {
    useState(initial) {
      const index = slot++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    },
    useRef(initial) { const index = slot++; return slots[index] ??= { current: initial }; },
    useCallback(fn) { slot++; return fn; },
    useEffect(fn) { effects.push(fn); },
  };
  const component = load('src/components/checkin/QRScannerModal.tsx', {
    react,
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    '@zxing/browser': { BrowserMultiFormatReader: class {
      async decodeFromConstraints(_constraints, _video, callback) {
        decode = callback;
        if (cameraPromise) await cameraPromise;
        return controls;
      }
    } },
    '@zxing/library': { NotFoundException: class extends Error {} },
    '@/components/ui/button': { Button: 'button' },
    '@/components/ui/badge': { Badge: 'span' },
    'lucide-react': {},
    '@/lib/utils': { cn: (...args) => args.join(' ') },
  });
  const tree = component.QRScannerModal({ open: true, onClose() {}, onScan });
  slots[0].current = {}; // video element, attached before effects run
  for (const effect of effects) { const cleanup = effect(); if (cleanup) cleanups.push(cleanup); }
  return {
    frame: text => decode({ getText: () => text }),
    close: () => cleanups.forEach(fn => fn()),
    get stops() { return stops; },
    get result() { return slots[6]; },
    render() { slot = 0; return component.QRScannerModal({ open: true, onClose() {}, onScan }); },
    tree,
  };
}

test('camera frames cannot overlap a pending check-in or overwrite its result', async () => {
  let resolve;
  let calls = 0;
  const pending = new Promise(done => { resolve = done; });
  const instance = scanner(() => { calls++; return pending; });
  await settle();
  instance.frame('TKT-A');
  instance.frame('TKT-A');
  instance.frame('TKT-B');
  assert.equal(calls, 1);
  resolve({ status: 'success', attendeeName: 'Demo', ticketType: 'General', barcode: 'TKT-A' });
  await settle();
  instance.frame('TKT-A');
  instance.frame('TKT-B');
  assert.equal(calls, 1, 'result stays visible until explicitly dismissed');
  assert.equal(instance.result.status, 'success');
  instance.close();
  assert.equal(instance.stops, 1);
});

test('closing during camera permission releases the late camera session', async () => {
  let grant;
  const instance = scanner(async () => { throw new Error('unexpected'); }, new Promise(resolve => { grant = resolve; }));
  instance.close();
  grant();
  await settle();
  assert.equal(instance.stops, 1);
});

test('a pending server response cannot update a closed scanner', async () => {
  let resolve;
  const instance = scanner(() => new Promise(done => { resolve = done; }));
  await settle();
  instance.frame('TKT-A');
  instance.close();
  resolve({ status: 'success', barcode: 'TKT-A' });
  await settle();
  assert.equal(instance.result, null);
});

test('a service failure is held for staff acknowledgement instead of auto-rescanning', async () => {
  let calls = 0;
  const instance = scanner(async () => { calls++; throw new Error('offline'); });
  await settle();
  instance.frame('TKT-A');
  await settle();
  instance.frame('TKT-A');
  assert.equal(calls, 1);
  assert.equal(instance.result.status, 'error');
  instance.close();
});

test('opening manual entry pauses camera submissions', async () => {
  let calls = 0;
  const instance = scanner(async () => { calls++; return { status: 'not_found', barcode: 'TKT-A' }; });
  await settle();
  const toggle = find(instance.tree, node => node.props?.children === 'Enter ticket code manually');
  toggle.props.onClick();
  instance.frame('TKT-A');
  await settle();
  assert.equal(calls, 0);
  instance.close();
});

test('explicitly dismissing a result allows the next ticket', async () => {
  let calls = 0;
  const instance = scanner(async barcode => { calls++; return { status: 'not_found', barcode }; });
  await settle();
  instance.frame('TKT-A');
  await settle();
  const next = find(instance.render(), node => node.props?.['aria-label'] === 'Dismiss scan result and scan next ticket');
  next.props.onClick();
  instance.frame('TKT-B');
  await settle();
  assert.equal(calls, 2);
  assert.equal(instance.result.barcode, 'TKT-B');
  instance.close();
});

test('manual entry goes through the same scan callback and holds the result', async () => {
  const submitted = [];
  const instance = scanner(async barcode => { submitted.push(barcode); return { status: 'not_found', barcode }; });
  await settle();
  find(instance.tree, node => node.props?.children === 'Enter ticket code manually').props.onClick();
  find(instance.render(), node => node.type === 'input').props.onChange({ target: { value: ' TKT-MANUAL ' } });
  find(instance.render(), node => node.type === 'form').props.onSubmit({ preventDefault() {} });
  await settle();
  assert.deepEqual(submitted, ['TKT-MANUAL']);
  assert.equal(instance.result.barcode, 'TKT-MANUAL');
  instance.close();
});

function nativeApp() {
  let slot = 0;
  const slots = [];
  const react = {
    useState(initial) {
      const index = slot++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    },
    useRef(initial) { const index = slot++; return slots[index] ??= { current: initial }; },
    useMemo(fn) { const index = slot++; return slots[index] ??= fn(); },
    useEffect() {},
  };
  const { PublicWebsiteScreen } = load('mobile/src/screens/PublicWebsiteScreen.native.tsx', {
    react,
    'react/jsx-runtime': { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }) },
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', ActivityIndicator: 'ActivityIndicator', StyleSheet: { create: value => value } },
    'react-native-webview': { WebView: 'WebView' },
    'expo-constants': { default: { expoConfig: { extra: {} } } },
    '../features/nativeNotifications': { useWebsiteNotifications: () => ({ onLoad() {}, onMessage() {} }) },
  });
  return () => { slot = 0; return PublicWebsiteScreen({}); };
}

test('native network failure offers retry at the last page, without clearing cookies', () => {
  const render = nativeApp();
  let tree = render();
  let web = find(tree, node => node.type === 'WebView');
  web.props.onNavigationStateChange({ url: 'https://www.iticket.info/private-event/portal/demo', canGoBack: true });
  web.props.onError();
  tree = render();
  assert.ok(find(tree, node => node.props?.children === 'Let’s get you back to iTicket'));
  const button = find(tree, node => node.type === 'Pressable');
  button.props.onPress();
  tree = render();
  web = find(tree, node => node.type === 'WebView');
  assert.equal(web.key, 1, 'retry recreates a failed WebView');
  assert.equal(web.props.source.uri, 'https://www.iticket.info/private-event/portal/demo');
  assert.equal(web.props.sharedCookiesEnabled, true);
  assert.equal(find(tree, node => node.props?.children === 'Let’s get you back to iTicket'), null);
});

test('native renderer termination offers recovery instead of a blank screen', () => {
  for (const event of ['onRenderProcessGone', 'onContentProcessDidTerminate']) {
    const render = nativeApp();
    const tree = render();
    find(tree, node => node.type === 'WebView').props[event]();
    assert.ok(find(render(), node => node.type === 'Pressable'));
  }
});

test('a failed image does not hide the app, but a failed main document offers recovery', () => {
  const render = nativeApp();
  const web = find(render(), node => node.type === 'WebView');
  web.props.onHttpError({ nativeEvent: { url: 'https://www.iticket.info/image.jpg', statusCode: 404 } });
  assert.equal(find(render(), node => node.type === 'Pressable'), null);
  web.props.onHttpError({ nativeEvent: { url: web.props.source.uri, statusCode: 503 } });
  assert.ok(find(render(), node => node.type === 'Pressable'));
  web.props.onLoad();
  assert.equal(find(render(), node => node.type === 'Pressable'), null, 'a late successful load removes the recovery screen');
});

test('company scan sends exactly one authenticated request and preserves request identity', async () => {
  const originalFetch = global.fetch;
  const calls = [];
  try {
    global.fetch = async (url, options) => { calls.push({ url, options }); return new Response('{"status":"success"}'); };
    const { requestTicketScan } = load('src/lib/scanner-request.ts');
    const response = await requestTicketScan('/api/scan', { barcode: 'TKT-A', clientMutationId: 'same-request' });
    assert.equal((await response.json()).status, 'success');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.credentials, 'same-origin');
    assert.equal(JSON.parse(calls[0].options.body).clientMutationId, 'same-request');
  } finally { global.fetch = originalFetch; }
});

test('a timeout aborts the request, warns of an uncertain outcome, and never retries a write', async () => {
  const originalFetch = global.fetch;
  const originalTimeout = global.setTimeout;
  let calls = 0;
  try {
    global.setTimeout = callback => originalTimeout(callback, 5);
    global.fetch = async (_url, { signal }) => {
      calls++;
      return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
    };
    const { requestTicketScan } = load('src/lib/scanner-request.ts');
    await assert.rejects(requestTicketScan('/api/scan', {}), /may have been checked in/);
    assert.equal(calls, 1);
  } finally { global.fetch = originalFetch; global.setTimeout = originalTimeout; }
});
