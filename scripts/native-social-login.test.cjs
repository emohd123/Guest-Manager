const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

async function signIn({ provider = 'google', callbackUrl, config = { url: 'https://zworeyksseoicmpthycv.supabase.co', publishableKey: 'sb_publishable_test' }, resultType = 'success', platform = 'ios', google = {} } = {}) {
  const calls = { oauth: [], exchange: [], deleted: [], stored: [], idTokens: [], googleConfig: [] };
  const output = {};
  const client = { auth: {
    signInWithOAuth: async options => { calls.oauth.push(options); return { data: { url: 'https://auth.example/authorize' }, error: null }; },
    signInWithIdToken: async options => { calls.idTokens.push(options); return google.idTokenError ? { data: {}, error: { message: google.idTokenError } } : { data: { session: { access_token: 'native-access', refresh_token: 'native-refresh', expires_at: 456 }, user: { id: 'u2', email: 'g@example.com', user_metadata: { name: 'Google User' } } }, error: null }; },
    exchangeCodeForSession: async code => { calls.exchange.push(code); return { data: { session: { access_token: 'access', refresh_token: 'refresh', expires_at: 123 }, user: { id: 'u1', email: 'user@example.com', user_metadata: { full_name: 'Test User' } } }, error: null }; },
  } };
  const modules = {
    'fast-text-encoding': {},
    'expo-crypto': { getRandomValues: array => array.fill(1), digest: async () => new Uint8Array([1, 2, 3]).buffer, CryptoDigestAlgorithm: { SHA256: 'SHA-256' } },
    '@supabase/supabase-js': { createClient: (...args) => { calls.clientArgs = args; return client; } },
    'expo-constants': { __esModule: true, default: { expoConfig: { extra: { appVariant: 'nativeTest', supabaseUrl: config.url, supabasePublishableKey: config.publishableKey } } } },
    'expo-web-browser': { maybeCompleteAuthSession() {}, openAuthSessionAsync: async (_url, redirect) => ({ type: resultType, url: callbackUrl || `${redirect}?code=auth-code` }) },
    'react-native': { Platform: { OS: platform } },
    '@react-native-google-signin/google-signin': {
      statusCodes: { SIGN_IN_CANCELLED: '12501', IN_PROGRESS: 'ASYNC_OP_IN_PROGRESS', PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE' },
      isErrorWithCode: error => Boolean(error && typeof error.code === 'string'),
      isSuccessResponse: response => response.type === 'success',
      GoogleSignin: {
        configure: options => calls.googleConfig.push(options),
        hasPlayServices: async () => { if (google.noPlayServices) throw Object.assign(new Error('no play'), { code: 'PLAY_SERVICES_NOT_AVAILABLE' }); return true; },
        signIn: async () => { if (google.errorCode) throw Object.assign(new Error('google'), { code: google.errorCode }); return google.cancelled ? { type: 'cancelled', data: null } : { type: 'success', data: { idToken: 'google-id-token' } }; },
        signOut: async () => {},
      },
    },
    '../storage/secureStorage': { secureGet: async () => null, secureSet: async (key, value) => calls.stored.push([key, value]), secureDelete: async key => calls.deleted.push(key) },
  };
  const source = fs.readFileSync('mobile/src/features/socialLogin.ts', 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  vm.runInNewContext(js, { exports: output, require: name => modules[name], globalThis, URL, TextEncoder, Error, Object });
  return { result: await output.socialLogin(provider), calls };
}

test('Google OAuth uses the native-test PKCE redirect and persists only the app session', async () => {
  const { result, calls } = await signIn({ provider: 'google' });
  assert.deepEqual(calls.clientArgs.slice(0, 2), ['https://zworeyksseoicmpthycv.supabase.co', 'sb_publishable_test']);
  assert.equal(calls.oauth[0].provider, 'google');
  assert.equal(calls.oauth[0].options.redirectTo, 'iticket-test://auth');
  assert.equal(calls.oauth[0].options.skipBrowserRedirect, true);
  assert.deepEqual(calls.exchange, ['auth-code']);
  assert.deepEqual(calls.deleted, ['iticket-oauth']);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { token: 'access', refreshToken: 'refresh', expiresAt: 123, userId: 'u1', email: 'user@example.com', name: 'Test User' });
});

test('Facebook OAuth uses the same secure flow', async () => {
  const { calls } = await signIn({ provider: 'facebook' });
  assert.equal(calls.oauth[0].provider, 'facebook');
  assert.equal(calls.oauth[0].options.redirectTo, 'iticket-test://auth');
  assert.deepEqual(calls.deleted, ['iticket-oauth']);
});

test('social sign-in accepts the new iTicket Supabase project', async () => {
  const { calls } = await signIn({ config: { url: 'https://qrjnbfvmjryzwlujiekt.supabase.co', publishableKey: 'sb_publishable_test' } });
  assert.equal(calls.clientArgs[0], 'https://qrjnbfvmjryzwlujiekt.supabase.co');
});

test('social sign-in rejects unsafe or missing bundled Supabase configuration', async () => {
  await assert.rejects(() => signIn({ config: { url: 'http://attacker.example', publishableKey: 'sb_publishable_x' } }), /Invalid sign-in configuration/);
  await assert.rejects(() => signIn({ config: { url: 'https://zworeyksseoicmpthycv.supabase.co.attacker.example', publishableKey: 'sb_publishable_x' } }), /Invalid sign-in configuration/);
  await assert.rejects(() => signIn({ config: { url: 'https://qrjnbfvmjryzwlujiekt.supabase.co.attacker.example', publishableKey: 'sb_publishable_x' } }), /Invalid sign-in configuration/);
  await assert.rejects(() => signIn({ config: { url: 'https://qrjnbfvmjryzwlujiekt.supabase.co:8443', publishableKey: 'sb_publishable_x' } }), /Invalid sign-in configuration/);
  await assert.rejects(() => signIn({ config: { url: 'https://zworeyksseoicmpthycv.supabase.co', publishableKey: 'not-public' } }), /Invalid sign-in configuration/);
  await assert.rejects(() => signIn({ config: { url: '', publishableKey: '' } }), /not configured/);
});

test('social sign-in rejects unexpected callback origins and cancellation', async () => {
  await assert.rejects(() => signIn({ callbackUrl: 'https://attacker.example/?code=steal' }), /Invalid sign-in response/);
  await assert.rejects(() => signIn({ resultType: 'cancel' }), /cancelled/);
});

test('social sign-in rejects callbacks without an authorization code', async () => {
  await assert.rejects(() => signIn({ callbackUrl: 'iticket-test://auth?error=access_denied' }), /not completed/);
});

test('Android Google sign-in uses the native Google sheet and Supabase ID-token sign-in', async () => {
  const { result, calls } = await signIn({ provider: 'google', platform: 'android' });
  assert.equal(calls.googleConfig[0].webClientId, '117605366538-p70j6d82lauual41q6fj23g3u0vt76d5.apps.googleusercontent.com');
  assert.equal(JSON.stringify(calls.idTokens), JSON.stringify([{ provider: 'google', token: 'google-id-token' }]));
  assert.equal(calls.oauth.length, 0);
  assert.equal(result.token, 'native-access'); assert.equal(result.email, 'g@example.com'); assert.equal(result.name, 'Google User');
});
test('cancelling the native Google sheet does not open the browser', async () => {
  await assert.rejects(signIn({ provider: 'google', platform: 'android', google: { cancelled: true } }), /cancelled/);
  await assert.rejects(signIn({ provider: 'google', platform: 'android', google: { errorCode: '12501' } }), /cancelled/);
});
test('unregistered app key (DEVELOPER_ERROR) or missing Play services falls back to the browser flow', async () => {
  for (const google of [{ errorCode: 'DEVELOPER_ERROR' }, { noPlayServices: true }]) {
    const { result, calls } = await signIn({ provider: 'google', platform: 'android', google });
    assert.equal(calls.oauth.length, 1); assert.equal(calls.idTokens.length, 0); assert.equal(result.token, 'access');
  }
});
test('a token Supabase rejects is reported, not silently retried in the browser', async () => {
  await assert.rejects(signIn({ provider: 'google', platform: 'android', google: { idTokenError: 'Unacceptable audience' } }), /Unacceptable audience/);
});
test('Facebook keeps the browser flow on Android', async () => {
  const { calls } = await signIn({ provider: 'facebook', platform: 'android' });
  assert.equal(calls.oauth.length, 1); assert.equal(calls.googleConfig.length, 0);
});

