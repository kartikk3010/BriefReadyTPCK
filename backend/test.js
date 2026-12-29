// Runs the real server against a fake Gemini, so no API key or internet is needed: npm test
import http from 'node:http';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

let mode = 'ok';
const calls = [];
const answer = {
  items: [
    { category: 'Features', label: 'Customer contact', status: 'Confirmed', sourceQuote: 'contact me', reason: '' },
    { category: 'Dates', label: 'Deadline is vague', status: 'Unclear', sourceQuote: 'Quickly', reason: 'No date.' },
    { category: 'Features', label: 'Invented payment', status: 'Confirmed', sourceQuote: 'online payments', reason: '' },
    { category: 'Constraints', label: 'Budget not specified', status: 'Missing', sourceQuote: '', reason: '' },
  ],
  questions: [{ priority: 'Blocker', question: 'What is your budget?' }],
};
const fake = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    calls.push({ url: req.url, body: JSON.parse(body) });
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (mode === 'badkey') return send(400, { error: { code: 400, message: 'API key not valid.' } });
    if (mode === 'quota') return send(429, { error: { code: 429, message: 'Quota exceeded' } });
    if (mode === 'firstDown' && JSON.parse(body).model === 'gemini-3.8-flash') return send(404, { error: { message: 'model not found' } });
    send(200, { id: 'x', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(answer) }] }] });
  });
}).listen(4999);

async function server(port, key, extra = {}) {
  const child = spawn('node', ['server.js'], { env: { ...process.env, PORT: port, GEMINI_API_KEY: key, GEMINI_BASE_URL: 'http://localhost:4999', FRONTEND_ORIGIN: 'http://localhost:5173/', RATE_LIMIT_PER_MIN: '100', ...extra } });
  await new Promise((r) => child.stdout.once('data', r));
  return child;
}
const post = async (port, body) => {
  const r = await fetch(`http://localhost:${port}/api/analyze`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  return { status: r.status, data: await r.json() };
};
const json = JSON.stringify({ text: 'Build a website quickly and let customers contact me.' });
const a = await server('4101', 'test-secret');
const b = await server('4102', '');
const c = await server('4103', 'test-secret', { RATE_LIMIT_PER_MIN: '2' });
try {
  let r = await post(4101, json);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.items.map((i) => i.status), ['Confirmed', 'Unclear', 'Missing']);
  assert.equal(r.data.items[1].sourceQuote, 'quickly');
  console.log('PASS success, invented quote removed');
  for (const [body, status, code] of [['{"text":"  "}', 400, 'EMPTY_INPUT'], ['{}', 400, 'INVALID_INPUT'], ['{bad', 400, 'INVALID_JSON'], [JSON.stringify({ text: 'a'.repeat(5001) }), 413, 'INPUT_TOO_LONG']]) {
    r = await post(4101, body);
    assert.deepEqual([r.status, r.data.error.code], [status, code]);
    console.log('PASS', code);
  }
  assert.equal((await post(4102, json)).data.error.code, 'MISSING_API_KEY');
  console.log('PASS MISSING_API_KEY');
  for (const [m, code] of [['badkey', 'INVALID_API_KEY'], ['quota', 'RATE_LIMITED']]) {
    mode = m;
    r = await post(4101, json);
    assert.equal(r.data.error.code, code);
    assert.ok(!JSON.stringify(r.data).includes('test-secret'));
    console.log('PASS', code);
  }
  mode = 'firstDown';
  assert.equal((await post(4101, json)).status, 200);
  console.log('PASS fallback model');
  mode = 'ok';
  const from = (origin) => fetch('http://localhost:4101/api/health', { headers: { origin } });
  const good = await from('http://localhost:5173');
  assert.equal(good.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  assert.equal(good.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(good.headers.get('x-powered-by'), null);
  assert.equal((await from('https://evil.example')).status, 403);
  console.log('PASS CORS and security headers');
  assert.deepEqual([(await post(4103, json)).status, (await post(4103, json)).status, (await post(4103, json)).status], [200, 200, 429]);
  console.log('PASS per-IP rate limit');
  console.log('Request sent to Gemini:', calls[0].url, Object.keys(calls[0].body).join(','));
} finally {
  a.kill(); b.kill(); c.kill(); fake.close();
}
