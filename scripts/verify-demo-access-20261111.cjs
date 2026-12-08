// Runs only against the synthetic fixtures created with explicit user approval.
// Credentials and returned bearer tokens are never written to test output.
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const qa = JSON.parse(fs.readFileSync('outputs/private-demo-access-2026-11-11.json', 'utf8'));
const base = 'https://www.iticket.info';
async function request(path, token, body) {
  const result = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-iticket-native': '1', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25000) });
  const data = await result.json();
  return { status: result.status, data };
}
async function login(user, role) {
  const result = await request('/api/private-events/access', null, { username: user.username, eventCode: user.code, eventId: qa.eventId, role });
  assert.equal(result.status, 200, `Demo ${role} login failed (${result.status})`);
  assert.equal(result.data.eventId, qa.eventId);
  assert.ok(role === 'attendee' ? ['attendee', 'guest'].includes(result.data.role) : result.data.role === role, 'Unexpected demo role');
  return result.data.accessToken;
}
(async () => {
  const checks = [];
  const guestToken = await login(qa.guest, 'attendee'); checks.push('guest login');
  const speakerToken = await login(qa.speaker, 'speaker'); checks.push('speaker login');
  const guest = await request('/api/private-events/mobile', guestToken);
  assert.equal(guest.status, 200, 'Guest portal failed');
  assert.equal(guest.data.conference.id, qa.eventId);
  assert.equal(guest.data.attendee.id, qa.guest.id);
  assert.ok(guest.data.attendee.ticketBarcode, 'Issued demo QR missing');
  checks.push('event-scoped guest portal and issued QR');
  const speaker = await request('/api/private-events/speaker', speakerToken);
  assert.equal(speaker.status, 200, 'Speaker portal failed');
  assert.ok(speaker.data.sessions.some((session) => session.id === qa.sessionId));
  checks.push('assigned QA speaker session');
  assert.equal((await request('/api/private-events/speaker', guestToken)).status, 401);
  assert.equal((await request('/api/private-events/access', null, { username: qa.guest.username, eventCode: qa.guest.code, eventId: qa.eventId, role: 'speaker' })).status, 401);
  checks.push('guest cannot become a speaker');
  const pair = await request('/api/mobile/v1/pair/code-pin', null, { accessCode: qa.scanner.code, pin: qa.scanner.pin, device: { name: 'DEMO QA API verification (not phone)', installationId: `native-demo-qa-${qa.sessionId}`, platform: 'test' } });
  assert.equal(pair.status, 200, `Pairing failed (${pair.status})`);
  assert.equal(pair.data.device.eventId, qa.eventId);
  checks.push('event-scoped scanner pairing');
  const scan = (action, eventId = qa.eventId) => request(`/api/mobile/v1/events/${eventId}/scan`, pair.data.token, { barcode: guest.data.attendee.ticketBarcode, action, method: 'scan', clientMutationId: crypto.randomUUID() });
  assert.equal((await scan('check_in', 'e7000000-0000-4000-8000-000000000001')).status, 403);
  checks.push('scanner denied another event');
  const entered = await scan('check_in');
  assert.equal(entered.status, 200, 'Demo check-in transport failed');
  assert.equal(entered.data.status, 'success', `Demo check-in not approved: ${entered.data.result}`);
  checks.push('demo ticket check-in');
  try {
    const duplicate = await scan('check_in');
    assert.equal(duplicate.status, 200);
    assert.equal(duplicate.data.status, 'revalidated');
    checks.push('duplicate ticket rejected');
  } finally {
    const exited = await scan('checkout');
    assert.equal(exited.status, 200);
    assert.equal(exited.data.result, 'checked_out');
  }
  checks.push('demo check-out; ticket reset to not checked in');
  console.log(JSON.stringify({ ok: true, checks }, null, 2));
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
