const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, imports, globals = {}) {
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, require: (name) => { if (!(name in imports)) throw new Error(`Unexpected import ${name}`); return imports[name]; }, console, Date, URL, FormData, AbortController, setTimeout, clearTimeout, ...globals }, { filename: file });
  return exports;
}
const response = { NextResponse: { json: (data, init) => new Response(JSON.stringify(data), init) } };

test('native refresh endpoint passes only supplied refresh token to Supabase', async () => {
  let supplied;
  const route = load('src/app/api/mobile/v1/visitor/refresh/route.ts', { 'next/server': response, zod: require('zod'), '@/server/supabase/admin': { createSupabaseAdminClient: () => ({ auth: { refreshSession: async (input) => { supplied = input; return { data: { session: { access_token: 'new', refresh_token: 'rotated', expires_at: 123 }, user: { id: 'user-a', email: 'a@test.example', user_metadata: {} } } }; } } }) } });
  const result = await route.POST({ json: async () => ({ refreshToken: 'valid-refresh' }) });
  assert.equal(supplied.refresh_token, 'valid-refresh');
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal((await result.json()).token, 'new');
});
test('native refresh rejects invalid credentials and never returns token data', async () => {
  const route = load('src/app/api/mobile/v1/visitor/refresh/route.ts', { 'next/server': response, zod: require('zod'), '@/server/supabase/admin': { createSupabaseAdminClient: () => ({ auth: { refreshSession: async () => ({ data: {}, error: new Error('invalid') }) } }) } });
  const denied = await route.POST({ json: async () => ({ refreshToken: 'bad-token' }) });
  assert.equal(denied.status, 401);
  assert.equal((await denied.json()).token, undefined);
  assert.equal((await route.POST({ json: async () => ({}) })).status, 400);
});
test('account summary verifies bearer with getUser and rejects before privileged reads', async () => {
  let received;
  const route = load('src/app/api/account/summary/route.ts', {
    'next/server': response,
    '@/lib/supabase/server': { createClient: async () => ({ auth: { getUser: async (token) => { received = token; return { data: { user: null } }; } } }) },
    '@/server/supabase/admin': { createSupabaseAdminClient: () => { throw new Error('must not query before auth'); } },
    '@/server/auth/app-user': { ensureAppUserForAuthUser: async () => {} },
    '@/lib/seatsio': {},
  });
  const denied = await route.GET({ headers: new Headers({ authorization: 'Bearer invalid-token' }) });
  assert.equal(received, 'invalid-token');
  assert.equal(denied.status, 401);
  assert.equal((await denied.json()).tickets, undefined);
});
test('wallet cache is split, user scoped, readable offline and removed on signout', async () => {
  const store = new Map();
  const wallet = load('mobile/src/storage/nativeWallet.ts', { './secureStorage': {
    secureSet: async (key, value) => { assert.ok(value.length <= 1000); store.set(key, value); },
    secureGet: async (key) => store.get(key) ?? null,
    secureDelete: async (key) => { store.delete(key); },
  } });
  const tickets = Array.from({ length: 15 }, (_, i) => ({ id: String(i), barcode: 'test-barcode', privateMetadata: 'secret', events: { id: 'e', title: 'اختبار'.repeat(30), settings: { secret: 'must-not-cache' } } }));
  await wallet.storeWallet('user-a', tickets);
  assert.equal((await wallet.readWallet('user-a')).length, 15);
  assert.equal(JSON.stringify(await wallet.readWallet('user-a')).includes('secret'), false);
  assert.equal((await wallet.readWallet('user-b')).length, 0);
  await wallet.clearWallet('user-a');
  assert.equal(store.size, 0);
});

test('public mobile signup requires email verification and never uses admin confirmation', async () => {
  let supplied;
  const route = load('src/app/api/mobile/v1/visitor/register/route.ts', {
    'next/server': response, zod: require('zod'), '../../utils': { jsonError: (error, status) => response.NextResponse.json({ error }, { status }) },
    '@supabase/supabase-js': { createClient: (_url, key) => { assert.equal(key, 'public-key'); return { auth: { signUp: async (input) => { supplied = input; return { data: { user: { id: 'pending', email_confirmed_at: null }, session: null }, error: null }; } } }; } },
  }, { process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://auth.example', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'public-key', SUPABASE_SERVICE_ROLE_KEY: 'never-use' } } });
  const result = await route.POST({ json: async () => ({ firstName: 'Demo', email: 'demo@example.com', password: 'test-password' }) });
  assert.equal((await result.json()).requiresEmailVerification, true);
  assert.equal(supplied.email_confirm, undefined);
  assert.equal(supplied.options.data.name, 'Demo');
});

test('conference mobile endpoint only reads the verified event and attendee', async () => {
  let requested;
  const route = load('src/app/api/private-events/mobile/route.ts', {
    'next/server': response, zod: require('zod'),
    '@/server/services/private-event-access': { privateEventAccessCookie: { name: 'private-access' } },
    '@/server/services/verified-private-event-access': { readVerifiedPrivateEventAccess: async (token) => token === 'valid' ? { eventId: 'conference-a', guestId: 'guest-a', username: 'Guest A' } : null },
    '@/server/services/event-app': { getPrivateConferenceMobileData: async (input) => { requested = input; return { attendee: { id: input.guestId } }; }, updatePrivateConferenceAgenda: async () => ({}) },
  });
  const request = (token) => ({ headers: new Headers({ authorization: `Bearer ${token}` }), cookies: { get: () => undefined } });
  assert.equal((await route.GET(request('bad'))).status, 401);
  assert.equal(requested, undefined);
  assert.equal((await route.GET(request('valid'))).status, 200);
  assert.equal(requested.eventId, 'conference-a');
  assert.equal(requested.guestId, 'guest-a');
});

test('speaker question management rejects attendees even with a valid conference token', async () => {
  const route = load('src/app/api/private-events/speaker/route.ts', {
    'next/server': response, zod: require('zod'),
    '@/server/services/private-event-access': { privateEventAccessCookie: { name: 'private-access' } },
    '@/server/services/verified-private-event-access': { readVerifiedPrivateEventAccess: async () => ({ role: 'attendee', eventId: 'conference-a' }) },
    '@/server/services/event-app': { getPrivateConferenceSpeakerData: async () => { throw new Error('must not reach speaker data'); }, updateSpeakerConferenceQuestion: async () => { throw new Error('must not edit'); } },
  });
  const request = { headers: new Headers({ authorization: 'Bearer attendee-token' }), cookies: { get: () => undefined } };
  assert.equal((await route.GET(request)).status, 401);
  assert.equal((await route.PATCH(request)).status, 401);
});
test('native requests send verified bearer and preserve multipart boundary generation', async () => {
  let called;
  const api = load('mobile/src/api/nativeCustomer.ts', { '../config': { getApiBaseUrl: () => 'https://www.iticket.info' } }, { fetch: async (url, init) => { called = { url, init }; return { ok: true, json: async () => ({ ok: true }) }; } });
  await api.nativeRequest('/api/account/summary', 'account-token');
  assert.equal(called.init.headers.Authorization, 'Bearer account-token');
  assert.equal(called.url, 'https://www.iticket.info/api/account/summary');
  const file = new FormData(); file.append('title', 'Slides');
  await api.nativeRequest('/api/private-events/speaker/resources', 'speaker-token', { method: 'POST', body: file });
  assert.equal(called.init.headers['Content-Type'], undefined);
});
test('API errors and transport failure cannot be mistaken for successful responses', async () => {
  const denied = load('mobile/src/api/nativeCustomer.ts', { '../config': { getApiBaseUrl: () => 'https://www.iticket.info' } }, { fetch: async () => ({ ok: false, status: 403, json: async () => ({ error: 'No access' }) }) });
  await assert.rejects(denied.nativeRequest('/private', 'bad'), (error) => error.status === 403 && error.message === 'No access');
  const offline = load('mobile/src/api/nativeCustomer.ts', { '../config': { getApiBaseUrl: () => 'https://www.iticket.info' } }, { fetch: async () => { throw new Error('offline'); } });
  await assert.rejects(offline.nativeRequest('/scan'), /Unable to connect/);
});
test('scanner normalizes JSON QR payloads without trusting client expiry or event', () => {
  const logic = load('mobile/src/features/nativeMarketplace.ts', {});
  assert.equal(logic.normalizeNativeBarcode('{"v":1,"ticket":" TKT-123 ","eventId":"other"}'), 'TKT-123');
  assert.equal(logic.normalizeNativeBarcode(' TKT-OLD '), 'TKT-OLD');
  assert.equal(logic.normalizeNativeBarcode('iticket:guest:g:event:e'), 'iticket:guest:g:event:e');
  assert.equal(logic.checkoutAmounts([]).total, 0);
  assert.equal(logic.checkoutAmounts([{ price: 12500, quantity: 2 }]).subtotal, 25000);
  assert.equal(logic.checkoutAmounts([{ price: 12500, quantity: 2 }]).fee, 2500);
});

test('legacy native API timeout covers reading the response body as well as headers', async () => {
  let abort;
  let cleared = false;
  const api = load('mobile/src/api/mobileClient.ts', { '../config': { getApiBaseUrl: () => 'https://www.iticket.info' } }, {
    setTimeout: (callback) => { abort = callback; return 1; },
    clearTimeout: () => { cleared = true; },
    fetch: async () => ({ ok: true, json: async () => { abort(); throw new Error('body interrupted'); } }),
  });
  await assert.rejects(api.fetchDiscoverEvents(), /Request timed out/);
  assert.equal(cleared, true);
});
