import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server.mjs';

export async function start({ env = {}, now, fetch } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'redtape-'));
  const clock = { t: now ?? Date.parse('2027-03-10T15:00:00Z') };
  const server = createServer({ env, dataDir, log: () => {}, now: () => clock.t, fetch, clock: false });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  async function api(method, url, body, headers = {}) {
    const raw = Buffer.isBuffer(body);
    const res = await globalThis.fetch(base + url, {
      method,
      headers: { 'X-Redtape': '1', ...(body !== undefined && !raw ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, data, headers: res.headers };
  }
  const close = () => new Promise((r) => { server.close(r); server.closeAllConnections(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  return { server, base, api, clock, dataDir, close, setCookie: (c) => { cookie = c; } };
}

export function fakeWebhook() {
  const calls = [];
  const fetch = async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body) }); return { ok: !fakeWebhook.fail, status: fakeWebhook.fail ? 404 : 200 }; };
  return { fetch, calls };
}
