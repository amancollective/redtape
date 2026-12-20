// The inspection calendar: an iCalendar feed that Google Calendar, Apple Calendar or Outlook
// can subscribe to, so every tech sees booked inspections on their phone.
import { zonedTime } from './time.js';

const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Lines longer than 75 bytes are folded, as the format asks. */
function fold(lineText) {
  const out = [];
  let cur = '';
  for (const ch of lineText) {
    if (Buffer.byteLength(cur + ch) > (out.length ? 74 : 75)) { out.push(cur); cur = ch; } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function inspectionsIcs(jobs, { tz, company = '', now = Date.now(), minutes = 60 } = {}) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Redtape//Inspections//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(company ? `${company} inspections` : 'Inspections')}`, 'X-PUBLISHED-TTL:PT1H'];
  for (const j of jobs) {
    if (j.status === 'closed') continue;
    for (const i of j.inspections ?? []) {
      if (!i.date || i.result === 'cancelled') continue;
      const [y, m, d] = i.date.split('-').map(Number);
      lines.push('BEGIN:VEVENT', `UID:${i.id}@redtape`, `DTSTAMP:${stamp(now)}`);
      if (i.time) {
        const [h, min] = i.time.split(':').map(Number);
        const start = zonedTime(y, m, d, h, min, tz);
        lines.push(`DTSTART:${stamp(start)}`, `DTEND:${stamp(start + minutes * 60e3)}`);
      } else {
        const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10).replace(/-/g, '');
        lines.push(`DTSTART;VALUE=DATE:${i.date.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${next}`);
      }
      const result = i.result ? ` (${i.result})` : '';
      lines.push(fold(`SUMMARY:${esc(`${i.kind}${result}: #${j.number} ${j.name}`)}`));
      if (j.address || j.city) lines.push(fold(`LOCATION:${esc([j.address, j.city].filter(Boolean).join(', '))}`));
      const desc = [i.tech || j.tech ? `Tech: ${i.tech || j.tech}` : '', i.inspector ? `Inspector: ${i.inspector}` : '', i.notes].filter(Boolean).join('\n');
      if (desc) lines.push(fold(`DESCRIPTION:${esc(desc)}`));
      lines.push('END:VEVENT');
    }
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
