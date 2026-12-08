const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { z } = require('zod');
async function update(body, token = 'Bearer token') {
  const calls = [];
  const imports = {
    'next/server': { NextResponse: { json: (value, options = {}) => ({ value, status: options.status || 200 }) } }, zod: { z },
    '@/lib/supabase/server': { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'user', email: 'original@example.com' } } }) } }) },
    '@/lib/supabase/shared': { getSupabaseEnv: () => ({ url: 'https://example.invalid', anonKey: 'public' }) },
  };
  const output = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/api/mobile/v1/visitor/profile/route.ts', 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, { exports: output, require: name => imports[name], fetch: async (_url, options) => { calls.push(JSON.parse(options.body)); return { ok: true }; } });
  const response = await output.PATCH({ headers: { get: () => token }, json: async () => body });
  return { response, calls };
}
test('profile save updates only name and mobile', async () => {
  const result = await update({ name: 'Test Name', mobile: '12345678' });
  assert.equal(result.response.status, 200); assert.equal(result.calls.length, 1);
  assert.equal(result.calls[0].data.name, 'Test Name'); assert.equal(result.calls[0].data.mobile, '12345678'); assert.equal(result.calls[0].email, undefined);
});
test('email changes and unauthenticated requests are rejected', async () => {
  const email = await update({ name: 'Test', mobile: '', email: 'new@example.com' }); assert.equal(email.response.status, 400); assert.equal(email.calls.length, 0);
  const missing = await update({ name: 'Test', mobile: '' }, ''); assert.equal(missing.response.status, 401); assert.equal(missing.calls.length, 0);
});
