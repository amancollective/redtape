import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { start, fakeWebhook } from './helpers.js';
import { staticFile } from '../server.mjs';

const SLACK = 'https://hooks.slack.com/services/T000/B000/xyz';

test('without a password, only this computer can use it; with one, you sign in', async () => {
  const local = await start();
  assert.equal((await local.api('GET', '/api/state')).status, 200);
  assert.equal((await local.api('GET', '/api/state', undefined, { 'X-Forwarded-For': '203.0.113.9' })).status, 401, 'a proxy in front without trust is treated as remote');
  await local.close();

  const s = await start({ env: { REDTAPE_PASSWORD: 'right horse battery' } });
  assert.equal((await s.api('GET', '/api/state')).status, 401);
  assert.equal((await s.api('POST', '/api/login', { password: 'wrong' })).status, 401);
  assert.equal((await s.api('POST', '/api/login', { password: 'right horse battery' }, { 'X-Redtape': '0' })).status, 403);
  assert.equal((await s.api('POST', '/api/login', { password: 'right horse battery' })).status, 200);
  assert.equal((await s.api('GET', '/api/state')).status, 200);
  assert.equal((await s.api('POST', '/api/jobs', { name: 'x' }, { 'X-Redtape': '' })).status, 403, 'changes need the app\'s header');
  await s.close();
});

test('jobs, permits and inspections, with the next step worked out', async () => {
  const s = await start();
  let r = await s.api('POST', '/api/jobs', { name: 'Garcia furnace swap', city: 'Riverside', tech: 'Luis' });
  assert.equal(r.status, 201);
  const id = r.data.id;
  assert.equal(r.data.jobs[0].number, '1001', 'numbers start at 1001');
  assert.equal(r.data.steps[id].label, 'Apply for the permit');
  r = await s.api('POST', '/api/jobs', { number: '#1001', name: 'Dup' });
  assert.match(r.data.error, /already a job #1001/);
  r = await s.api('POST', `/api/jobs/${id}/permits`, { number: 'B-22-0913', appliedOn: '2027-03-01' });
  const pid = r.data.id;
  assert.equal(r.data.steps[id].tone, 'blocked');
  r = await s.api('PUT', `/api/jobs/${id}/permits/${pid}`, { issuedOn: '2027-02-01' });
  assert.match(r.data.error, /can't be issued before/);
  assert.equal((await s.api('GET', '/api/state')).data.jobs[0].permits[0].issuedOn, null, 'a refused change leaves the permit as it was');
  r = await s.api('PUT', `/api/jobs/${id}/permits/${pid}`, { issuedOn: '2027-03-08', expiresOn: '2027-09-08' });
  assert.equal(r.data.steps[id].label, 'Book the rough-in');
  r = await s.api('POST', `/api/jobs/${id}/inspections`, { kind: 'Rough-in', date: '2027-03-11', time: '10:30' });
  const iid = r.data.id;
  assert.equal(r.data.steps[id].label, 'Rough-in tomorrow 10:30');
  assert.match((await s.api('PUT', `/api/jobs/${id}/inspections/${iid}`, { time: '25:00' })).data.error, /time like 09:30/);
  assert.match((await s.api('POST', `/api/jobs/${id}/inspections`, { kind: 'Final', result: 'passed' })).data.error, /date before its result/);
  r = await s.api('PUT', `/api/jobs/${id}/inspections/${iid}`, { result: 'passed' });
  assert.equal(r.data.steps[id].label, 'Book the final');
  r = await s.api('PUT', `/api/jobs/${id}`, { status: 'closed' });
  assert.equal(r.data.jobs[0].closedOn, '2027-03-10');
  assert.equal(r.data.steps[id].label, 'Closed');
  assert.equal((await s.api('DELETE', `/api/jobs/${id}/inspections/${iid}`)).data.jobs[0].inspections.length, 0);
  assert.equal((await s.api('DELETE', `/api/jobs/${id}`)).data.jobs.length, 0);
  assert.equal((await s.api('PUT', '/api/jobs/aaaaaaaaaaaa', { name: 'x' })).status, 400);
  await s.close();
});

test('today is the company\'s own today', async () => {
  const s = await start({ now: Date.parse('2027-03-10T03:00:00Z') });
  assert.equal((await s.api('GET', '/api/state')).data.today, '2027-03-10');
  const r = await s.api('PUT', '/api/settings', { timeZone: 'America/Los_Angeles' });
  assert.equal(r.data.today, '2027-03-09');
  assert.match((await s.api('PUT', '/api/settings', { timeZone: 'Mars/Base' })).data.error, /time zone/);
  assert.match((await s.api('PUT', '/api/settings', { warn: { expiryDays: 0 } })).data.error, /Expiry warning/);
  await s.close();
});

test('files: attach, download safely, and delete', async () => {
  const s = await start();
  const id = (await s.api('POST', '/api/jobs', { name: 'Job' })).data.id;
  const pdf = Buffer.from('%PDF-1.4 pretend permit');
  let r = await s.api('POST', `/api/jobs/${id}/files`, pdf, { 'X-Filename': encodeURIComponent('Permit B-22 "final".pdf'), 'Content-Type': 'application/octet-stream' });
  assert.equal(r.status, 201);
  const fid = r.data.id;
  const f = r.data.jobs[0].files[0];
  assert.equal(f.name, 'Permit B-22 _final_.pdf');
  assert.equal(f.size, pdf.length);
  r = await s.api('GET', `/api/files/${fid}`);
  assert.deepEqual(r.data, pdf);
  assert.match(r.headers.get('content-disposition'), /^attachment;/);
  assert.match(r.headers.get('content-security-policy'), /sandbox/);
  assert.match((await s.api('POST', `/api/jobs/${id}/files`, Buffer.from('<script>'), { 'X-Filename': 'page.html' })).data.error, /Attach a PDF/);
  assert.match((await s.api('POST', `/api/jobs/${id}/files`, Buffer.alloc(0), { 'X-Filename': 'a.pdf' })).data.error, /empty/);
  const file = path.join(s.dataDir, 'files', fid);
  assert.ok(fs.existsSync(file));
  r = await s.api('DELETE', `/api/jobs/${id}`);
  assert.ok(!fs.existsSync(file), 'deleting a job deletes its files');
  assert.equal((await s.api('GET', `/api/files/${fid}`)).status, 400);
  await s.close();
});

test('cities keep portal links but never logins', async () => {
  const s = await start();
  let r = await s.api('POST', '/api/cities', { name: 'Oak Park', portalUrl: 'https://permits.oak-park.example/portal', phone: '555-0100' });
  assert.equal(r.status, 201);
  assert.match((await s.api('POST', '/api/cities', { name: 'oak park' })).data.error, /already in your cities/);
  assert.match((await s.api('PUT', `/api/cities/${r.data.id}`, { portalUrl: 'javascript:alert(1)' })).data.error, /starting with https/);
  assert.match((await s.api('PUT', `/api/cities/${r.data.id}`, { portalUrl: 'https://me:secret@portal.example' })).data.error, /starting with https/);
  r = await s.api('DELETE', `/api/cities/${r.data.id}`);
  assert.equal(r.data.cities.length, 0);
  await s.close();
});

test('the calendar feed works only with its secret link, and a new link retires the old one', async () => {
  const s = await start();
  const id = (await s.api('POST', '/api/jobs', { name: 'Hendricks' })).data.id;
  await s.api('POST', `/api/jobs/${id}/inspections`, { kind: 'Final', date: '2027-03-12', time: '09:00' });
  const url = (await s.api('GET', '/api/state')).data.settings.calendarUrl;
  const feedPath = new URL(url).pathname;
  let res = await fetch(s.base + feedPath);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/calendar/);
  assert.match(await res.text(), /SUMMARY:Final: #1001 Hendricks/);
  assert.equal((await fetch(s.base + '/calendar/' + 'x'.repeat(24) + '.ics')).status, 404);
  const fresh = (await s.api('POST', '/api/settings/calendar-link')).data.settings.calendarUrl;
  assert.notEqual(fresh, url);
  assert.equal((await fetch(s.base + feedPath)).status, 404);
  await s.close();
});

test('the daily list goes to the webhook once a day, at the set time', async () => {
  const hook = fakeWebhook();
  const s = await start({ fetch: hook.fetch, now: Date.parse('2027-03-10T12:00:00Z') }); // a Wednesday
  assert.match((await s.api('PUT', '/api/settings', { webhookUrl: 'https://evil.example/hook' })).data.error, /Slack, Microsoft Teams or Discord/);
  assert.match((await s.api('PUT', '/api/settings', { webhookUrl: 'http://hooks.slack.com/services/x' })).data.error, /https webhook/);
  let r = await s.api('PUT', '/api/settings', { webhookUrl: SLACK, timeZone: 'America/New_York', digestTime: '07:00', company: 'Cool Air' });
  assert.equal(r.data.settings.webhook, 'hooks.slack.com', 'only the host goes back to the browser');
  assert.ok(!JSON.stringify(r.data).includes('xyz'));
  await s.api('POST', '/api/jobs', { name: 'Garcia furnace swap', permits: [{ applyBy: '2027-03-09' }] });
  await s.server.tick();
  assert.equal(hook.calls.length, 1, '7:00 in New York has passed (12:00 UTC is 7:00 EST)');
  assert.equal(hook.calls[0].url, SLACK);
  assert.match(hook.calls[0].body.text, /^\*Cool Air: Redtape for Wed 10 Mar\*\n1 job needs attention:/);
  await s.server.tick();
  assert.equal(hook.calls.length, 1, 'once a day');
  s.clock.t = Date.parse('2027-03-13T12:00:00Z'); // Saturday
  await s.server.tick();
  assert.equal(hook.calls.length, 1, 'not on days that are switched off');
  s.clock.t = Date.parse('2027-03-15T10:30:00Z'); // Monday 6:30 in New York
  await s.server.tick();
  assert.equal(hook.calls.length, 1, 'not before the set time');
  fakeWebhook.fail = true;
  s.clock.t = Date.parse('2027-03-15T11:05:00Z');
  await s.server.tick();
  fakeWebhook.fail = false;
  r = await s.api('GET', '/api/state');
  assert.match(r.data.settings.lastDigestError, /status 404/);
  await s.server.tick();
  assert.equal(hook.calls.length, 2, 'a failed send isn\'t retried every minute');
  r = await s.api('POST', '/api/settings/test-list');
  assert.equal(r.data.sent, true);
  assert.equal(hook.calls.length, 3);
  await s.close();
});

test('Discord and Teams get the list in their own shape', async () => {
  const hook = fakeWebhook();
  const s = await start({ fetch: hook.fetch });
  await s.api('PUT', '/api/settings', { webhookUrl: 'https://discord.com/api/webhooks/1/abc' });
  await s.api('POST', '/api/settings/test-list');
  assert.ok(hook.calls[0].body.content.startsWith('**Redtape for'));
  await s.api('PUT', '/api/settings', { webhookUrl: 'https://prod-01.westus.logic.azure.com/workflows/abc/triggers/manual/paths/invoke?sig=1' });
  await s.api('POST', '/api/settings/test-list');
  assert.equal(hook.calls[1].body.attachments[0].content.type, 'AdaptiveCard');
  await s.close();
});

test('the CSV export is safe to open in a spreadsheet', async () => {
  const s = await start();
  await s.api('POST', '/api/jobs', { name: '=HYPERLINK("http://x")', customer: 'Lee, "Sam"' });
  const r = await s.api('GET', '/api/export.csv');
  const csv = r.data.toString('utf8');
  assert.match(r.headers.get('content-disposition'), /redtape-jobs-2027-03-10\.csv/);
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /"Lee, ""Sam"""/);
  await s.close();
});

test('only the app\'s own files are served', () => {
  assert.ok(staticFile('/app/'));
  assert.equal(staticFile('/../server.mjs'), null);
  assert.equal(staticFile('/app/%2e%2e/%2e%2e/package.json'), null);
  assert.equal(staticFile('/.git/config'), null);
});
