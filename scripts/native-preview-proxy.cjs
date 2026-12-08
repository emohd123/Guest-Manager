// Read-only local preview proxy. Never forwards credentials or write requests.
// Expo Web's origin differs from production; native mobile fetch is not subject
// to this browser-only CORS restriction. This is not a production API change.
const http = require('node:http');
const allowed = new Set(['/api/mobile/v1/events/discover', '/api/private-events/list']);
http.createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', 'http://localhost:8091');
  response.setHeader('Access-Control-Allow-Headers', 'content-type,x-iticket-native');
  if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return; }
  if (request.method !== 'GET' || !allowed.has(request.url)) { response.writeHead(403); response.end('{"error":"Preview is read-only"}'); return; }
  try {
    const upstream = await fetch(`https://www.iticket.info${request.url}`, { signal: AbortSignal.timeout(15000) });
    response.writeHead(upstream.status, { 'Content-Type': 'application/json' });
    response.end(await upstream.text());
  } catch { response.writeHead(503); response.end('{"error":"Preview upstream unavailable"}'); }
}).listen(8092, '127.0.0.1', () => console.log('Read-only native preview proxy listening on 8092'));
