// Credentials arrive via stdin and are never written to disk or printed.
const readline = require('node:readline');
const fs = require('node:fs');
const crypto = require('node:crypto');
if (process.stdin.isTTY) process.stdin.setRawMode(true);
const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.once('line', async line => {
  rl.close();
  process.stdin.pause();
  try {
    const config = JSON.parse(line);
    const base = new URL(config.url);
    if (base.hostname !== 'zworeyksseoicmpthycv.supabase.co' || base.protocol !== 'https:') throw Error('Unexpected storage project');
    const headers = { apikey: config.key, Authorization: `Bearer ${config.key}` };
    const request = async (route, options = {}) => {
      const response = await fetch(`${base.origin}/storage/v1/${route}`, { ...options, headers: { ...headers, ...options.headers } });
      const result = await response.json();
      if (!response.ok) throw Error(`Storage ${response.status}: ${JSON.stringify(result)}`);
      return result;
    };
    if (config.action === 'inspect') {
      const buckets = await request('bucket');
      console.log(JSON.stringify(buckets.map(b => ({ id: b.id, public: b.public, file_size_limit: b.file_size_limit, allowed_mime_types: b.allowed_mime_types }))));
      return;
    }
    if (config.action !== 'upload') throw Error('Unexpected action');
    const data = fs.readFileSync(config.file);
    const digest = crypto.createHash('sha256').update(data).digest('hex');
    if (digest !== config.sha256.toLowerCase()) throw Error('APK hash mismatch');
    const bucket = 'iticket-test-downloads';
    const buckets = await request('bucket');
    const existing = buckets.find(b => b.id === bucket);
    if (existing?.public) throw Error('Download bucket must be private');
    if (!existing) await request('bucket', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: bucket, name: bucket, public: false, file_size_limit: 52428800, allowed_mime_types: ['application/vnd.android.package-archive'] }) });
    const object = `0.3.7/${crypto.randomUUID()}/iTicket-Test-0.3.7.apk`;
    await request(`object/${bucket}/${object}`, { method: 'POST', headers: { 'content-type': 'application/vnd.android.package-archive', 'x-upsert': 'false', 'cache-control': '3600' }, body: data });
    const signed = await request(`object/sign/${bucket}/${object}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expiresIn: 86400 }) });
    const signedPath = signed.signedURL || signed.signedUrl;
    if (!signedPath) throw Error('No signed link returned');
    const url = new URL(`${base.origin}/storage/v1${signedPath}`);
    url.searchParams.set('download', 'iTicket-Test-0.3.7.apk');
    const response = await fetch(url, { headers: { Range: 'bytes=0-3' } });
    const prefix = Buffer.from(await response.arrayBuffer());
    if (!response.ok || prefix[0] !== 0x50 || prefix[1] !== 0x4b) throw Error('Download verification failed');
    console.log(JSON.stringify({ url: url.href, expiresIn: 86400, bytes: data.length, sha256: digest, verifiedStatus: response.status, object, bucket }));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
});
console.log('Ready for storage request on stdin.');
