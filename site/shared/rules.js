// Made from src/rules.js by scripts/build-rules.mjs. Don't edit this copy; run "npm run build".
(function () {
'use strict';
// Works out where each job stands: its next step, what needs attention, the week ahead
// and the Monday report. Dates are 'YYYY-MM-DD' strings in the company's own time zone.

const DEFAULT_WARN = { applyDays: 3, expiryDays: 21, waitingDays: 10 };

const DAY = 86400e3;
const toDay = (s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
/** Whole days from a to b (b later is positive). */
const daysBetween = (a, b) => Math.round((toDay(b) - toDay(a)) / DAY);
const addDays = (s, n) => new Date(toDay(s) + n * DAY).toISOString().slice(0, 10);
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Thu 14 Mar". */
const dayLabel = (date) => `${WEEKDAYS[new Date(toDay(date)).getUTCDay()]} ${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;

/** "Thu 14 Mar" or "today" / "tomorrow", with the time if there is one. */
function when(date, time, today) {
  const d = daysBetween(today, date);
  const day = d === 0 ? 'today' : d === 1 ? 'tomorrow' : d === -1 ? 'yesterday' : dayLabel(date);
  return time ? `${day} ${time}` : day;
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function permitStatus(p, today) {
  if (p.closedOn) return 'closed';
  if (p.issuedOn) return p.expiresOn && p.expiresOn < today ? 'expired' : 'issued';
  if (p.appliedOn) return 'applied';
  return 'to apply';
}

function inspectionStatus(i, today) {
  if (['passed', 'failed', 'cancelled'].includes(i.result)) return i.result;
  if (!i.date) return 'to book';
  return i.date < today ? 'result due' : 'booked';
}

const isFinal = (i) => /final/i.test(i.kind);

/**
 * The one thing to do next on a job, and how urgent it is.
 * tone: 'late' (past a date or failed), 'blocked' (waiting on the city), 'due' (needs doing soon),
 * 'ok' (booked and on track), 'done' (ready to close or closed).
 */
function nextStep(job, today, warn = DEFAULT_WARN) {
  if (job.status === 'closed') return { label: 'Closed', tone: 'done', kind: 'closed' };
  const permits = (job.permits ?? []).filter((p) => !p.closedOn);
  const insp = (job.inspections ?? []).filter((i) => i.result !== 'cancelled');

  const expired = permits.find((p) => permitStatus(p, today) === 'expired');
  if (expired) return { label: `Permit ${expired.number || ''} expired ${when(expired.expiresOn, '', today)}: renew it`.replace('  ', ' '), tone: 'late', kind: 'expired', date: expired.expiresOn };

  // A failed inspection counts until a newer one of the same kind is booked or passed.
  const failed = insp.filter((i) => i.result === 'failed').find((f) => !insp.some((o) => o !== f && o.kind.toLowerCase() === f.kind.toLowerCase() && o.result !== 'failed' && (o.date ?? '9999') >= (f.date ?? '')));
  if (failed) return { label: `${failed.kind} failed: fix it and rebook`, tone: 'late', kind: 'failed', date: failed.date };

  const resultDue = insp.find((i) => inspectionStatus(i, today) === 'result due');
  if (resultDue) return { label: `Log the ${resultDue.kind.toLowerCase()} result (${when(resultDue.date, '', today)})`, tone: 'late', kind: 'result', date: resultDue.date };

  if (!permits.length && !(job.permits ?? []).length) return { label: 'Apply for the permit', tone: 'due', kind: 'apply' };
  const toApply = permits.filter((p) => permitStatus(p, today) === 'to apply').sort((a, b) => (a.applyBy ?? '9999').localeCompare(b.applyBy ?? '9999'))[0];
  if (toApply) {
    if (toApply.applyBy && toApply.applyBy < today) return { label: `Apply for the permit: was due ${when(toApply.applyBy, '', today)}`, tone: 'late', kind: 'apply', date: toApply.applyBy };
    if (toApply.applyBy) {
      const d = daysBetween(today, toApply.applyBy);
      return { label: d === 0 ? 'Apply for the permit today' : `Apply for the permit by ${when(toApply.applyBy, '', today)}`, tone: d <= warn.applyDays ? 'due' : 'ok', kind: 'apply', date: toApply.applyBy };
    }
    return { label: 'Apply for the permit', tone: 'due', kind: 'apply' };
  }
  const waiting = permits.filter((p) => permitStatus(p, today) === 'applied').sort((a, b) => a.appliedOn.localeCompare(b.appliedOn))[0];
  if (waiting) {
    const d = daysBetween(waiting.appliedOn, today);
    return { label: `Waiting on ${job.city || 'the city'} for the permit (${plural(d, 'day')})`, tone: 'blocked', kind: 'waiting', days: d, long: d >= warn.waitingDays };
  }
  const expiring = permits.filter((p) => p.expiresOn && permitStatus(p, today) === 'issued' && daysBetween(today, p.expiresOn) <= warn.expiryDays).sort((a, b) => a.expiresOn.localeCompare(b.expiresOn))[0];
  const finalPassed = insp.some((i) => isFinal(i) && i.result === 'passed');
  if (expiring && !finalPassed) {
    const d = daysBetween(today, expiring.expiresOn);
    return { label: d === 0 ? 'Permit expires today: renew it' : `Renew the permit: expires in ${plural(d, 'day')}`, tone: 'due', kind: 'expiring', date: expiring.expiresOn };
  }
  const booked = insp.filter((i) => inspectionStatus(i, today) === 'booked').sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))[0];
  if (booked) return { label: `${booked.kind} ${when(booked.date, booked.time, today)}`, tone: daysBetween(today, booked.date) <= 1 ? 'due' : 'ok', kind: 'booked', date: booked.date };
  const toBook = insp.find((i) => inspectionStatus(i, today) === 'to book');
  if (toBook) return { label: `Book the ${toBook.kind.toLowerCase()}`, tone: 'due', kind: 'book' };
  if (finalPassed) return { label: 'Final passed: ready to close and invoice', tone: 'done', kind: 'ready' };
  if (insp.some((i) => i.result === 'passed')) return { label: 'Book the final', tone: 'due', kind: 'book' };
  return { label: 'Book the rough-in', tone: 'due', kind: 'book' };
}

const needsAttention = (step) => step.tone === 'late' || (step.tone === 'blocked' && step.long);

/** Everything dated in the next `days` days (and anything overdue), for the week view and the daily list. */
function agenda(jobs, today, warn = DEFAULT_WARN, days = 7) {
  const end = addDays(today, days - 1);
  const items = [];
  for (const job of jobs.filter((j) => j.status !== 'closed')) {
    const ref = { jobId: job.id, number: job.number, name: job.name, city: job.city, tech: job.tech };
    const step = nextStep(job, today, warn);
    if (step.kind === 'failed') items.push({ ...ref, type: 'failed', date: step.date, text: step.label, late: true });
    for (const i of job.inspections ?? []) {
      const st = inspectionStatus(i, today);
      if (st === 'booked' && i.date <= end) items.push({ ...ref, type: 'inspection', date: i.date, time: i.time || '', text: `${i.kind} inspection`, tech: i.tech || job.tech });
      if (st === 'result due') items.push({ ...ref, type: 'result', date: i.date, text: `Log the ${i.kind.toLowerCase()} result`, late: true });
    }
    for (const p of job.permits ?? []) {
      const st = permitStatus(p, today);
      if (st === 'to apply' && p.applyBy && p.applyBy <= addDays(today, Math.max(days - 1, warn.applyDays))) items.push({ ...ref, type: 'apply', date: p.applyBy, text: 'Permit application due', late: p.applyBy < today });
      if (st === 'issued' && p.expiresOn && daysBetween(today, p.expiresOn) <= warn.expiryDays) items.push({ ...ref, type: 'expiry', date: p.expiresOn, text: `Permit ${p.number || ''} expires`.replace('  ', ' ') });
      if (st === 'expired') items.push({ ...ref, type: 'expiry', date: p.expiresOn, text: `Permit ${p.number || ''} expired`.replace('  ', ' '), late: true });
      if (st === 'applied' && daysBetween(p.appliedOn, today) >= warn.waitingDays) items.push({ ...ref, type: 'waiting', date: p.appliedOn, text: `With the city for ${plural(daysBetween(p.appliedOn, today), 'day')}` });
    }
  }
  const order = (x) => (x.late ? '0' : '1') + x.date + (x.time || '');
  return items.sort((a, b) => order(a).localeCompare(order(b)));
}

/** The Monday report: what's blocked, due and done. */
function report(jobs, today, warn = DEFAULT_WARN) {
  const open = jobs.filter((j) => j.status !== 'closed');
  const steps = open.map((j) => ({ job: j, step: nextStep(j, today, warn) }));
  const weekAgo = addDays(today, -7);
  const recent = (kind) => jobs.flatMap((j) => (j.inspections ?? []).filter((i) => i.result === kind && i.date && i.date >= weekAgo && i.date <= today).map((i) => ({ jobId: j.id, number: j.number, name: j.name, kind: i.kind, date: i.date })));
  const week = agenda(jobs, today, warn, 7);
  return {
    today,
    open: open.length,
    blocked: steps.filter((s) => s.step.tone === 'blocked').map((s) => ({ jobId: s.job.id, number: s.job.number, name: s.job.name, city: s.job.city, label: s.step.label, days: s.step.days })),
    late: steps.filter((s) => s.step.tone === 'late').map((s) => ({ jobId: s.job.id, number: s.job.number, name: s.job.name, label: s.step.label })),
    ready: steps.filter((s) => s.step.kind === 'ready').map((s) => ({ jobId: s.job.id, number: s.job.number, name: s.job.name })),
    inspectionsThisWeek: week.filter((x) => x.type === 'inspection'),
    dueThisWeek: week.filter((x) => x.type !== 'inspection' && x.type !== 'waiting'),
    passedLastWeek: recent('passed'),
    failedLastWeek: recent('failed'),
    closedLastWeek: jobs.filter((j) => j.status === 'closed' && j.closedOn && j.closedOn >= weekAgo).length,
  };
}

/** The daily list as plain text, for Slack, Teams or Discord. */
function dailyText(jobs, today, warn = DEFAULT_WARN, company = '') {
  const items = agenda(jobs, today, warn, 2);
  const steps = jobs.filter((j) => j.status !== 'closed').map((j) => ({ j, s: nextStep(j, today, warn) }));
  const late = steps.filter((x) => x.s.tone === 'late');
  const lines = [`*${company ? company + ': ' : ''}Redtape for ${dayLabel(today)}*`];
  if (!late.length && !items.length) return `${lines[0]}\nNothing due today or tomorrow, and nothing late.`;
  if (late.length) {
    lines.push(`${plural(late.length, 'job needs', 'jobs need')} attention:`);
    for (const { j, s } of late.slice(0, 15)) lines.push(`• #${j.number} ${j.name}: ${s.label}`);
  }
  const soon = items.filter((x) => !x.late && x.type !== 'waiting');
  if (soon.length) {
    lines.push('Today and tomorrow:');
    for (const x of soon.slice(0, 20)) lines.push(`• ${when(x.date, x.time, today)}: #${x.number} ${x.name}, ${x.text.charAt(0).toLowerCase() + x.text.slice(1)}${x.tech && x.type === 'inspection' ? ` (${x.tech})` : ''}`);
  }
  const waits = items.filter((x) => x.type === 'waiting');
  if (waits.length) {
    lines.push('Waiting on the city a long time:');
    for (const x of waits.slice(0, 10)) lines.push(`• #${x.number} ${x.name} (${x.city || 'city'}): ${x.text.charAt(0).toLowerCase() + x.text.slice(1)}`);
  }
  return lines.join('\n');
}

window.RedtapeRules = { DEFAULT_WARN, daysBetween, addDays, dayLabel, when, permitStatus, inspectionStatus, nextStep, needsAttention, agenda, report, dailyText };
})();
