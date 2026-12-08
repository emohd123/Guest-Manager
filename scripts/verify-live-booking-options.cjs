const assert = require('node:assert/strict');
const base = 'https://www.iticket.info';
async function main() {
  const discover = await fetch(`${base}/api/mobile/v1/events/discover`);
  assert.equal(discover.status, 200);
  const { events } = await discover.json();
  assert.ok(events.length > 0);
  for (const event of events) {
    const response = await fetch(`${base}/api/mobile/v1/events/${event.id}/booking-options`);
    assert.equal(response.status, 200, event.title);
    assert.match(response.headers.get('cache-control'), /no-store/);
    const result = await response.json();
    assert.deepEqual(Object.keys(result).sort(), ['eventId', 'hasReservedSeating']);
    assert.equal(result.eventId, event.id);
    assert.equal(typeof result.hasReservedSeating, 'boolean');
    console.log(`PASS ${event.title}: reserved seating ${result.hasReservedSeating ? 'enabled' : 'hidden'}`);
    const page = await fetch(new URL(event.publicUrl, base));
    assert.equal(page.status, 200, `Public page ${event.title}`);
  }
  for (const [id, status] of [['invalid', 400], ['e1111111-1111-4111-8111-111111111111', 404], ['00000000-0000-4000-8000-000000000000', 404]]) {
    const response = await fetch(`${base}/api/mobile/v1/events/${id}/booking-options`);
    assert.equal(response.status, status);
    assert.deepEqual(Object.keys(await response.json()), ['error']);
    console.log(`PASS ${id}: ${status}`);
  }
  console.log('Read-only live smoke checks passed; no orders, check-ins or payments created.');
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
