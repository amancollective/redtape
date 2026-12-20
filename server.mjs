// Runs Redtape.
//   /app/                 the app: board, jobs, the week, cities, report and settings
//   /calendar/<link>.ics  the inspection calendar feed (read-only, for phones)
// Settings:
//   PORT, HOST             where to listen (default 127.0.0.1:8080; set HOST=0.0.0.0 on a server)
//   REDTAPE_PASSWORD       the team's password (needed when not on your own computer)
//   REDTAPE_PUBLIC_URL     the address people use to open Redtape, for the calendar link
//                          (default: the address in the browser)
//   REDTAPE_DATA_DIR       where everything is kept (default ./data)
//   REDTAPE_TRUST_PROXY    set to 1 behind a proxy such as Render's
//   REDTAPE_SECRET         signs sign-in cookies (made and kept in the data folder if not set)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Store, InputError, jobsCsv, MAX_FILE } from './src/store.js';
import { nextStep, agenda, report, dailyText } from './src/rules.js';
import { inspectionsIcs } from './src/calendar.js';
import { sendList, NotifyError } from './src/notify.js';
import { validZone, todayIn, partsIn } from './src/time.js';
import { sameText, loadSecret, sessions, readCookie, sessionCookie, limiter, COOKIE } from './src/auth.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.join(here, 'site');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json; charset=utf-8' };
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const LOOPBACK = (ip) => ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
const ID = '([a-f0-9]{12})';

export function staticFile(urlPath) {
  let rel;
  try { rel = decodeURIComponent(urlPath); } catch { return null; }
  if (rel.endsWith('/')) rel += 'index.html';
  const parts = rel.split('/').filter(Boolean);
  if (!parts.length || !['app', 'shared', 'fonts', 'logo.svg', 'logo-on-dark.svg', 'favicon.svg', 'index.html', 'docs.css', 'example.png'].includes(parts[0])) return null;
  if (parts.some((p) => p === '..' || p.startsWith('.'))) return null;
  const file = path.join(SITE, ...parts);
  return file.startsWith(SITE + path.sep) ? file : null;
}

export function createServer({ env = process.env, dataDir, log = console.log, now = () => Date.now(), fetch: doFetch = fetch, clock = true } = {}) {
  const dir = dataDir ?? env.REDTAPE_DATA_DIR ?? path.join(here, 'data');
  const store = new Store(dir, { now });
  const password = env.REDTAPE_PASSWORD || '';
  const trustProxy = env.REDTAPE_TRUST_PROXY === '1';
  const auth = sessions(loadSecret(env, dir), { now });
  const version = crypto.createHash('sha256').update(password).digest('hex').slice(0, 12);
  const loginLimit = limiter({ max: 10, windowMs: 15 * 60e3, now });
  const calLimit = limiter({ max: 120, windowMs: 60 * 60e3, now });

  const send = (res, status, data, extra = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
    res.end(JSON.stringify(data));
  };
  const redirect = (res, to) => { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); res.end(); };
  const remoteOf = (req) => (trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress : req.socket.remoteAddress);
  const signedIn = (req) => {
    const s = auth.read(readCookie(req.headers.cookie, COOKIE));
    if (s?.who === 'team' && password && s.version === version) return true;
    return !password && LOOPBACK(remoteOf(req)) && !(req.headers['x-forwarded-for'] && !trustProxy);
  };
  const publicUrl = (req) => {
    if (env.REDTAPE_PUBLIC_URL) return env.REDTAPE_PUBLIC_URL.replace(/\/+$/, '');
    const proto = trustProxy && req.headers['x-forwarded-proto'] ? String(req.headers['x-forwarded-proto']).split(',')[0].trim() : req.socket.encrypted ? 'https' : 'http';
    return `${proto}://${req.headers.host}`;
  };
  async function readBody(req, max = 500000) {
    const chunks = [];
    let total = 0;
    for await (const c of req) { total += c.length; if (total > max) throw new InputError(max > 1e6 ? 'Files can be up to 20 MB.' : 'That\'s too big.'); chunks.push(c); }
    return Buffer.concat(chunks);
  }
  async function readJson(req) {
    const b = await readBody(req);
    try { return JSON.parse(b.toString('utf8') || '{}'); } catch { throw new InputError("The request isn't valid JSON."); }
  }

  const today = () => todayIn(now(), store.config.timeZone);
  const state = (req) => {
    const c = store.config;
    const t = today();
    const steps = Object.fromEntries(store.jobs.map((j) => [j.id, nextStep(j, t, c.warn)]));
    return {
      today: t,
      jobs: store.jobs,
      cities: store.cities,
      steps,
      agenda: agenda(store.jobs, t, c.warn, 14),
      report: report(store.jobs, t, c.warn),
      settings: {
        company: c.company, timeZone: c.timeZone, warn: c.warn, digestTime: c.digestTime, digestDays: c.digestDays,
        webhook: c.webhookUrl ? new URL(c.webhookUrl).hostname : '', lastDigest: c.lastDigest, lastDigestError: c.lastDigestError || '',
        calendarUrl: `${publicUrl(req)}/calendar/${c.calendarToken}.ics`,
      },
      setup: { passwordSet: Boolean(password), maxFile: MAX_FILE },
    };
  };

  // ----- the daily list -----
  let sending = false;
  async function sendDaily(force = false) {
    const c = store.config;
    if (!c.webhookUrl) throw new InputError('Add a Slack, Teams or Discord webhook in Settings first.');
    const t = today();
    await sendList(c.webhookUrl, dailyText(store.jobs, t, c.warn, c.company), { fetch: doFetch });
    if (!force) { c.lastDigest = t; c.lastDigestError = ''; store.saveConfig(); }
  }
  async function tick() {
    const c = store.config;
    if (sending || !c.webhookUrl) return;
    const p = partsIn(now(), c.timeZone);
    const t = today();
    const hhmm = `${String(p.h).padStart(2, '0')}:${String(p.min).padStart(2, '0')}`;
    if (c.lastDigest === t || !c.digestDays.includes(p.wd) || hhmm < c.digestTime) return;
    sending = true;
    try {
      await sendDaily();
    } catch (e) {
      // Tried once today: don't keep trying every minute. Settings shows what went wrong.
      c.lastDigest = t;
      c.lastDigestError = e instanceof NotifyError ? e.message : 'Something went wrong sending the daily list.';
      store.saveConfig();
      if (!(e instanceof NotifyError)) log(e);
    } finally { sending = false; }
  }

  async function routes(req, res, url) {
    const method = req.method;
    const route = url.pathname.replace(/\/+$/, '');
    let m;

    // The calendar feed: no sign-in, but only with the secret link.
    if ((m = route.match(/^\/calendar\/([A-Za-z0-9_-]{20,64})\.ics$/)) && method === 'GET') {
      if (!calLimit.take(remoteOf(req))) { res.writeHead(429); return res.end(); }
      if (!sameText(m[1], store.config.calendarToken)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found.'); }
      res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return res.end(inspectionsIcs(store.jobs, { tz: store.config.timeZone, company: store.config.company, now: now() }));
    }
    if (!route.startsWith('/api/')) return false;

    if (route === '/api/login' && method === 'POST') {
      if (req.headers['x-redtape'] !== '1') return send(res, 403, { error: 'Sign in from the app.' });
      if (!loginLimit.take(remoteOf(req))) return send(res, 429, { error: 'Too many tries. Wait 15 minutes and try again.' });
      const b = await readJson(req);
      if (!password || !sameText(String(b.password ?? ''), password)) return send(res, 401, { error: password ? 'That password isn\'t right.' : 'Set REDTAPE_PASSWORD to sign in from another computer.' });
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(auth.make('team', version), { secure: trustProxy || req.socket.encrypted }) });
    }
    if (route === '/api/logout' && method === 'POST') return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', {}) });
    if (!signedIn(req)) return send(res, 401, { error: 'Please sign in.', passwordSet: Boolean(password) });
    if (method !== 'GET' && req.headers['x-redtape'] !== '1') return send(res, 403, { error: 'Changes must come from the app.' });

    const ok = (status = 200, extra = {}) => send(res, status, { ...state(req), ...extra });

    if (route === '/api/state' && method === 'GET') return ok();
    if (route === '/api/settings' && method === 'PUT') { store.setSettings(await readJson(req), validZone); return ok(); }
    if (route === '/api/settings/test-list' && method === 'POST') {
      try { await sendDaily(true); } catch (e) { if (e instanceof NotifyError) throw new InputError(e.message); throw e; }
      return ok(200, { sent: true });
    }
    if (route === '/api/settings/calendar-link' && method === 'POST') { store.newCalendarToken(); return ok(); }
    if (route === '/api/export.csv' && method === 'GET') {
      const t = today();
      const steps = new Map(store.jobs.map((j) => [j.id, nextStep(j, t, store.config.warn)]));
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="redtape-jobs-${t}.csv"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return res.end('\ufeff' + jobsCsv(store.jobs, steps));
    }

    // jobs
    if (route === '/api/jobs' && method === 'POST') { const j = store.addJob(await readJson(req)); return ok(201, { id: j.id }); }
    if ((m = route.match(new RegExp(`^/api/jobs/${ID}$`)))) {
      if (method === 'PUT') { store.updateJob(m[1], await readJson(req)); return ok(); }
      if (method === 'DELETE') { store.deleteJob(m[1]); return ok(); }
    }
    for (const [kind, add, update, del] of [['permits', 'addPermit', 'updatePermit', 'deletePermit'], ['inspections', 'addInspection', 'updateInspection', 'deleteInspection']]) {
      if ((m = route.match(new RegExp(`^/api/jobs/${ID}/${kind}$`))) && method === 'POST') { const x = store[add](m[1], await readJson(req)); return ok(201, { id: x.id }); }
      if ((m = route.match(new RegExp(`^/api/jobs/${ID}/${kind}/${ID}$`)))) {
        if (method === 'PUT') { store[update](m[1], m[2], await readJson(req)); return ok(); }
        if (method === 'DELETE') { store[del](m[1], m[2]); return ok(); }
      }
    }

    // files
    if ((m = route.match(new RegExp(`^/api/jobs/${ID}/files$`))) && method === 'POST') {
      store.job(m[1]);
      let name;
      try { name = decodeURIComponent(String(req.headers['x-filename'] ?? '')); } catch { throw new InputError('That file name can\'t be read.'); }
      const f = store.addFile(m[1], { name, data: await readBody(req, MAX_FILE) });
      return ok(201, { id: f.id });
    }
    if ((m = route.match(/^\/api\/files\/([a-f0-9]{24})$/))) {
      if (method === 'GET') {
        const { file, path: p } = store.file(m[1]);
        res.writeHead(200, {
          'Content-Type': file.type, 'Content-Length': file.size,
          'Content-Disposition': `attachment; filename="${file.name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
          'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'",
        });
        return fs.createReadStream(p).pipe(res);
      }
      if (method === 'DELETE') { store.deleteFile(m[1]); return ok(); }
    }

    // cities
    if (route === '/api/cities' && method === 'POST') { const c = store.addCity(await readJson(req)); return ok(201, { id: c.id }); }
    if ((m = route.match(new RegExp(`^/api/cities/${ID}$`)))) {
      if (method === 'PUT') { store.updateCity(m[1], await readJson(req)); return ok(); }
      if (method === 'DELETE') { store.deleteCity(m[1]); return ok(); }
    }
    return send(res, 404, { error: 'Not found.' });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname === '/health') return send(res, 200, { ok: true });
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/calendar/')) { if ((await routes(req, res, url)) !== false) return; }
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
      if (url.pathname === '/' || url.pathname === '/app') return redirect(res, '/app/');
      const file = staticFile(url.pathname);
      if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found.'); }
      const headers = { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
      if (file.endsWith('.html')) headers['Content-Security-Policy'] = CSP;
      res.writeHead(200, headers);
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      const status = e instanceof InputError ? 400 : 500;
      if (status === 500) log(e);
      if (res.headersSent) return res.end();
      send(res, status, { error: status === 500 ? 'Something went wrong.' : e.message });
    }
  });
  if (clock) {
    const timer = setInterval(() => tick().catch(log), 60e3);
    timer.unref();
    server.on('close', () => clearInterval(timer));
  }
  Object.assign(server, { store, password, tick });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8080;
  let server;
  try { server = createServer(); } catch (e) { console.error(e.message); process.exit(1); }
  server.listen(port, process.env.HOST || '127.0.0.1', () => {
    console.log(`Redtape is running at http://localhost:${port}/app/`);
    if (!server.password) console.log('  No REDTAPE_PASSWORD set, so it only works from this computer.');
  });
  process.on('SIGTERM', () => process.exit(0));
  process.on('SIGINT', () => process.exit(0));
}
