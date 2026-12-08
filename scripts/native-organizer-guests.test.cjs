const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { z } = require('zod');
const schema = Object.fromEntries(['events', 'guests', 'tickets', 'ticketTypes'].map(name => [name, new Proxy({ table: name }, { get: (target, key) => target[key] || `${name}.${String(key)}` })]));
async function run({ profile = { company_id: 'company', customer_company_id: 'linked', dashboard_access: 'limited' }, event = { id: 'event', status: 'published' }, duplicate = false, body = { eventId: '00000000-0000-4000-8000-000000000001', name: 'Guest', email: 'Guest@example.com', phone: '12345678' }, auth = true } = {}) {
  const writes = []; const conditions = [];
  const tx = {
    execute: async () => {},
    select: () => ({ from: table => ({ where: condition => ({ limit: async () => { conditions.push([table.table, condition]); return table === schema.events ? (event ? [event] : []) : table === schema.tickets ? (duplicate ? [{ id: 'existing' }] : []) : []; } }) }) }),
    insert: table => ({ values: value => { writes.push([table.table, value]); const answer = { returning: async () => [{ id: table.table + '-id' }], then: resolve => resolve() }; return answer; } }),
  };
  const imports = {
    crypto: require('crypto'), 'drizzle-orm': { and: (...args) => args, eq: (a,b) => [a,b], isNull: a => [a,null], sql: (parts,...args) => [parts.join('?'), ...args] },
    'next/server': { NextResponse: { json: (value, options = {}) => ({ value, status: options.status || 200 }) } }, zod: { z },
    '@/lib/supabase/server': { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: auth ? { id: 'user' } : null } }) } }) },
    '@/server/supabase/admin': { createSupabaseAdminClient: () => ({ from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: profile }) }) }) },
    '@/server/db': { getDb: () => ({ transaction: fn => fn(tx) }) }, '@/server/db/schema': schema,
  };
  const out = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/api/mobile/v1/organizer/guests/route.ts','utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, { exports: out, require: name => imports[name], Buffer });
  const response = await out.POST({ headers: { get: () => 'Bearer token' }, json: async () => body });
  return { response, writes, conditions };
}
test('guest issuance rejects unauthenticated, unassigned and invalid requests', async () => {
  for (const [options, status] of [[{ auth: false }, 401], [{ profile: null }, 403], [{ event: null }, 403], [{ body: {} }, 400]]) { const r = await run(options); assert.equal(r.response.status,status); assert.equal(r.writes.length,0); }
});
test('guest issuance checks assigned event, normalizes email and creates linked QR ticket', async () => {
  const r = await run(); assert.equal(r.response.status,201);
  assert.deepEqual(r.writes.map(x => x[0]), ['ticketTypes','guests','tickets']);
  const ticket = r.writes[2][1]; assert.equal(ticket.attendeeEmail,'guest@example.com'); assert.equal(ticket.guestId,'guests-id'); assert.equal(ticket.barcodeType,'qr');
  const scope = JSON.stringify(r.conditions[0][1]); assert.match(scope,/events.companyId/); assert.match(scope,/events.customerCompanyId/);
});
test('duplicate and closed events do not create records', async () => {
  for (const options of [{ duplicate: true }, { event: { id: 'event', status: 'cancelled' } }]) { const r = await run(options); assert.equal(r.response.status,409); assert.equal(r.writes.length,0); }
});
