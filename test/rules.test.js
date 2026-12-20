import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextStep, agenda, report, dailyText, daysBetween, addDays, when, permitStatus } from '../src/rules.js';

const T = '2027-03-10'; // a Wednesday
const job = (over = {}) => ({ id: 'j1', number: '2147', name: 'Maple St rooftop unit', city: 'Oak Park', tech: 'Luis', status: 'open', permits: [], inspections: [], ...over });
const permit = (over = {}) => ({ id: 'p', kind: 'Mechanical', number: 'M-1', applyBy: null, appliedOn: null, issuedOn: null, expiresOn: null, closedOn: null, ...over });
const insp = (over = {}) => ({ id: 'i' + Math.random(), kind: 'Rough-in', date: null, time: '', result: '', ...over });
const step = (j) => nextStep(j, T);

test('date helpers', () => {
  assert.equal(daysBetween('2027-03-10', '2027-03-14'), 4);
  assert.equal(addDays('2027-02-27', 3), '2027-03-02');
  assert.equal(when('2027-03-11', '09:00', T), 'tomorrow 09:00');
  assert.equal(when('2027-03-14', '', T), 'Sun 14 Mar');
  assert.equal(permitStatus(permit({ issuedOn: '2027-01-01', expiresOn: '2027-03-09' }), T), 'expired');
});

test('a new job starts with applying for the permit', () => {
  assert.deepEqual([step(job()).label, step(job()).tone], ['Apply for the permit', 'due']);
  const s = step(job({ permits: [permit({ applyBy: '2027-03-20' })] }));
  assert.equal(s.label, 'Apply for the permit by Sat 20 Mar');
  assert.equal(s.tone, 'ok', 'not due yet');
  assert.equal(step(job({ permits: [permit({ applyBy: '2027-03-12' })] })).tone, 'due');
  assert.equal(step(job({ permits: [permit({ applyBy: '2027-03-08' })] })).tone, 'late');
});

test('an applied permit is waiting on the city, and flagged after a while', () => {
  const s = step(job({ permits: [permit({ appliedOn: '2027-03-05' })] }));
  assert.equal(s.label, 'Waiting on Oak Park for the permit (5 days)');
  assert.equal(s.tone, 'blocked');
  assert.equal(s.long, false);
  assert.equal(step(job({ permits: [permit({ appliedOn: '2027-02-20' })] })).long, true);
});

test('with the permit issued, the inspections come next', () => {
  const issued = permit({ appliedOn: '2027-02-01', issuedOn: '2027-02-10', expiresOn: '2027-12-31' });
  assert.equal(step(job({ permits: [issued] })).label, 'Book the rough-in');
  assert.equal(step(job({ permits: [issued], inspections: [insp()] })).label, 'Book the rough-in');
  const booked = step(job({ permits: [issued], inspections: [insp({ date: '2027-03-11', time: '09:00' })] }));
  assert.deepEqual([booked.label, booked.tone], ['Rough-in tomorrow 09:00', 'due']);
  assert.equal(step(job({ permits: [issued], inspections: [insp({ date: '2027-03-18' })] })).tone, 'ok');
  assert.equal(step(job({ permits: [issued], inspections: [insp({ date: '2027-03-08' })] })).label, 'Log the rough-in result (Mon 8 Mar)');
  assert.equal(step(job({ permits: [issued], inspections: [insp({ date: '2027-03-01', result: 'passed' })] })).label, 'Book the final');
  const done = step(job({ permits: [issued], inspections: [insp({ date: '2027-03-01', result: 'passed' }), insp({ kind: 'Final', date: '2027-03-09', result: 'passed' })] }));
  assert.deepEqual([done.label, done.tone], ['Final passed: ready to close and invoice', 'done']);
});

test('a failed inspection stays the next step until it is rebooked', () => {
  const issued = permit({ appliedOn: '2027-02-01', issuedOn: '2027-02-10', expiresOn: '2027-12-31' });
  const failed = insp({ date: '2027-03-05', result: 'failed' });
  assert.deepEqual([step(job({ permits: [issued], inspections: [failed] })).label, step(job({ permits: [issued], inspections: [failed] })).tone], ['Rough-in failed: fix it and rebook', 'late']);
  assert.equal(step(job({ permits: [issued], inspections: [failed, insp({ date: '2027-03-15' })] })).label, 'Rough-in Mon 15 Mar');
});

test('expiring and expired permits come before the inspections', () => {
  const soon = permit({ appliedOn: '2027-01-01', issuedOn: '2027-01-10', expiresOn: '2027-03-22' });
  const s = step(job({ permits: [soon], inspections: [insp({ date: '2027-03-18' })] }));
  assert.equal(s.label, 'Renew the permit: expires in 12 days');
  const gone = permit({ number: 'M-9', appliedOn: '2027-01-01', issuedOn: '2027-01-10', expiresOn: '2027-03-01' });
  assert.deepEqual([step(job({ permits: [gone] })).label, step(job({ permits: [gone] })).tone], ['Permit M-9 expired Mon 1 Mar: renew it', 'late']);
  // Once the final has passed, an expiring permit no longer matters.
  const passed = insp({ kind: 'Final', date: '2027-03-09', result: 'passed' });
  assert.equal(step(job({ permits: [soon], inspections: [passed] })).kind, 'ready');
  assert.equal(step(job({ status: 'closed', permits: [gone] })).label, 'Closed');
});

const JOBS = [
  job({ id: 'a', number: '2141', name: 'Hendricks residence', permits: [permit({ appliedOn: '2027-02-01', issuedOn: '2027-02-02', expiresOn: '2027-12-01' })], inspections: [insp({ kind: 'Rough-in', date: '2027-03-03', result: 'passed' }), insp({ kind: 'Final', date: '2027-03-11', time: '09:00', tech: 'Ana' })] }),
  job({ id: 'b', number: '2147', permits: [permit({ appliedOn: '2027-02-20' })] }),
  job({ id: 'c', number: '2152', name: 'Dental office retrofit', city: 'Lakeview', permits: [permit({ applyBy: '2027-03-12' })] }),
  job({ id: 'd', number: '2160', name: 'School gym ductwork', city: 'Westfield', permits: [permit({ number: 'W-7', appliedOn: '2026-10-01', issuedOn: '2026-10-05', expiresOn: '2027-03-22' })], inspections: [insp({ date: '2027-03-08', result: 'failed' })] }),
  job({ id: 'e', number: '2100', name: 'Old job', status: 'closed', closedOn: '2027-03-06' }),
];

test('the agenda lists what is dated soon, late things first', () => {
  const a = agenda(JOBS, T);
  assert.deepEqual(a.map((x) => [x.number, x.type]), [['2160', 'failed'], ['2147', 'waiting'], ['2141', 'inspection'], ['2152', 'apply'], ['2160', 'expiry']]);
  assert.equal(a[2].tech, 'Ana');
});

test('the Monday report counts what is blocked, late and done', () => {
  const r = report(JOBS, T);
  assert.equal(r.open, 4);
  assert.deepEqual(r.blocked.map((x) => x.number), ['2147']);
  assert.deepEqual(r.late.map((x) => x.number), ['2160']);
  assert.deepEqual(r.passedLastWeek.map((x) => x.number), ['2141']);
  assert.deepEqual(r.failedLastWeek.map((x) => x.number), ['2160']);
  assert.equal(r.closedLastWeek, 1);
  assert.equal(r.inspectionsThisWeek.length, 1);
});

test('the daily list reads like a message from the office', () => {
  const t = dailyText(JOBS, T, undefined, 'Cool Air Co');
  assert.equal(t.split('\n')[0], '*Cool Air Co: Redtape for Wed 10 Mar*');
  assert.match(t, /1 job needs attention:\n• #2160 School gym ductwork: Rough-in failed: fix it and rebook/);
  assert.match(t, /• tomorrow 09:00: #2141 Hendricks residence, final inspection \(Ana\)/);
  assert.match(t, /Waiting on the city a long time:\n• #2147 Maple St rooftop unit \(Oak Park\): with the city for 18 days/);
  assert.equal(dailyText([], T), '*Redtape for Wed 10 Mar*\nNothing due today or tomorrow, and nothing late.');
});
