// Read-only check of a published copy of the website. Usage: node scripts/check-website.mjs <address>
const site = process.argv[2]?.replace(/\/+$/, "");
if (!site?.startsWith("https://")) {
  console.error("Give the https address to check.");
  process.exit(1);
}

const checks = [
  { path: "/", status: 200, ok: (body) => body.includes("iTicket") },
  { path: "/account/login", status: 200, ok: (body) => body.includes("iTicket") },
  // Reads the database.
  { path: "/api/events/discover", status: 200, ok: (body) => Array.isArray(JSON.parse(body).events) },
  { path: "/api/payments/benefit/status", status: 200, ok: (body) => JSON.parse(body).enabled === true },
  // 401 means the direct database setting is there; without it the answer is 400.
  { path: "/api/mobile/v1/device/commands/poll", status: 401, ok: () => true },
];

async function run({ path, status, ok }) {
  let problem = "";
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(`${site}${path}?check=${Date.now()}`, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
      const body = await response.text();
      if (response.status === status && ok(body)) return true;
      problem = `answered ${response.status}`;
    } catch (error) {
      problem = error instanceof Error ? error.message : "no answer";
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  console.error(`FAIL ${path}: ${problem}`);
  return false;
}

const results = await Promise.all(checks.map(run));
console.log(`${results.filter(Boolean).length} of ${checks.length} checks passed on ${site}`);
process.exit(results.every(Boolean) ? 0 : 1);
