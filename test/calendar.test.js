import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectionsIcs } from '../src/calendar.js';
import { todayIn, zonedTime } from '../src/time.js';

const jobs = [
  { id: 'a', number: '2141', name: 'Hendricks residence, upstairs', address: '12 Elm Rd', city: 'Riverside', tech: 'Luis', status: 'open', inspections: [
    { id: 'i1', kind: 'Final', date: '2027-03-15', time: '09:30', result: '', tech: 'Ana', inspector: 'J. Park', notes: 'Gate code; ask office' },
    { id: 'i2', kind: 'Rough-in', date: '2027-03-01', time: '', result: 'passed' },
    { id: 'i3', kind: 'Rough-in', date: '2027-03-02', time: '', result: 'cancelled' },
    { id: 'i4', kind: 'Final', date: null, time: '', result: '' },
  ] },
  { id: 'b', number: '9', name: 'Closed job', status: 'closed', inspections: [{ id: 'i5', kind: 'Final', date: '2027-03-20', time: '10:00', result: '' }] },
];

test('the calendar has booked and done inspections of open jobs, in the right time', () => {
  const ics = inspectionsIcs(jobs, { tz: 'America/New_York', company: 'Cool Air', now: Date.parse('2027-03-10T12:00:00Z') });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2, 'cancelled, unbooked and closed-job inspections are left out');
  // 9:30 in New York on 15 March 2027 is after the clocks change (UTC-4).
  assert.match(ics, /DTSTART:20270315T133000Z\r\nDTEND:20270315T143000Z/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270301\r\nDTEND;VALUE=DATE:20270302/);
  assert.match(ics, /SUMMARY:Final: #2141 Hendricks residence\\, upstairs/);
  assert.match(ics, /SUMMARY:Rough-in \(passed\): #2141/);
  assert.match(ics, /LOCATION:12 Elm Rd\\, Riverside/);
  assert.match(ics, /DESCRIPTION:Tech: Ana\\nInspector: J. Park\\nGate code\\; ask office/);
  assert.match(ics, /X-WR-CALNAME:Cool Air inspections/);
  for (const l of ics.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, `line too long: ${l}`);
});

test('long text is folded, not cut', () => {
  const long = [{ id: 'x', number: '1', name: 'A'.repeat(200), status: 'open', inspections: [{ id: 'y', kind: 'Final', date: '2027-01-05', time: '', result: '' }] }];
  const ics = inspectionsIcs(long, { tz: 'UTC' });
  const unfolded = ics.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('A'.repeat(200)));
});

test('time zone helpers', () => {
  assert.equal(todayIn(Date.parse('2027-03-10T03:00:00Z'), 'America/Los_Angeles'), '2027-03-09');
  assert.equal(new Date(zonedTime(2027, 11, 7, 1, 30, 'America/New_York')).toISOString(), '2027-11-07T05:30:00.000Z');
});
