const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
async function request(profile, authenticated = true, bearer = true) {
  const reads = [];
  const admin = { from(table) {
    reads.push(['from', table]);
    return {
      select() { return this; }, eq(key, value) { reads.push([table, key, value]); return this; }, is() { return this; }, order() { return this; },
      async maybeSingle() { return { data: profile, error: null }; },
      async single() { return { data: { name: 'Test organiser' }, error: null }; },
      async limit() { return { data: [{ id: 'event', title: 'Private company event' }], count: 1, error: null }; },
    };
  } };
  const imports = {
    'next/server': { NextResponse: { json: (body, options = {}) => ({ body, status: options.status || 200, headers: options.headers }) } },
    '@/lib/supabase/server': { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: authenticated ? { id: 'verified-user' } : null }, error: null }) } }) },
    '@/server/supabase/admin': { createSupabaseAdminClient: () => admin },
  };
  const output = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/api/mobile/v1/organizer/overview/route.ts', 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, { exports: output, require: name => imports[name] });
  const response = await output.GET({ headers: { get: () => bearer ? 'Bearer demo-token' : null }, nextUrl: { searchParams: new URLSearchParams('companyId=other-tenant') } });
  return { response, reads };
}
test('organiser overview rejects unauthenticated users before privileged reads', async () => {
  for (const args of [[null, false, true], [null, true, false]]) {
    const result = await request(...args); assert.equal(result.response.status, 401); assert.equal(result.reads.length, 0);
  }
});
test('buyers, unassigned staff and administrators cannot use the restricted organiser overview', async () => {
  for (const profile of [null, { company_id: 'company', role: 'staff', dashboard_access: 'limited' }, { company_id: 'company', role: 'owner', dashboard_access: 'full', customer_company_id: 'customer' }]) {
    const result = await request(profile); assert.equal(result.response.status, 403);
    assert.equal(result.reads.some(row => row[0] === 'from' && row[1] === 'events'), false);
  }
});
test('organiser overview scopes events to the verified company and assigned customer', async () => {
  const result = await request({ company_id: 'verified-company', customer_company_id: 'assigned-customer', role: 'staff', dashboard_access: 'limited' });
  assert.equal(result.response.status, 200);
  assert.ok(result.reads.some(row => row[0] === 'events' && row[1] === 'company_id' && row[2] === 'verified-company'));
  assert.ok(result.reads.some(row => row[0] === 'events' && row[1] === 'customer_company_id' && row[2] === 'assigned-customer'));
  assert.equal(result.response.headers['Cache-Control'], 'private, no-store');
});
