// Redtape's data, kept in the data folder:
//   config.json    settings, the webhook and the calendar link (readable by its owner only)
//   redtape.json   jobs with their permits, inspections and file list, and cities
//   files/         the files you attach to jobs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DEFAULT_WARN } from './rules.js';

export class InputError extends Error {}
const newId = () => crypto.randomBytes(6).toString('hex');
const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const text = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);

export function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
const dateOrNull = (v, label) => {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  if (!isDate(String(v))) throw new InputError(`${label} needs a date like 2027-03-14.`);
  return String(v);
};
const timeOrEmpty = (v) => {
  if (v === undefined) return undefined;
  if (v === null || v === '') return '';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v))) throw new InputError('Use a time like 09:30.');
  return String(v);
};

function writeJson(file, data, mode) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}

export const FILE_TYPES = {
  '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic',
  '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.txt': 'text/plain', '.csv': 'text/csv',
};
export const MAX_FILE = 20 * 1048576;
export const RESULTS = ['', 'passed', 'failed', 'cancelled'];
const WEBHOOK_HOSTS = [/^hooks\.slack\.com$/, /^(discord|discordapp)\.com$/, /\.webhook\.office\.com$/, /^outlook\.office\.com$/, /\.logic\.azure\.com$/, /\.api\.powerplatform\.com$/];

export function checkWebhook(url) {
  if (!url) return '';
  let u;
  try { u = new URL(String(url).trim()); } catch { throw new InputError('That webhook address isn\'t a web address.'); }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) throw new InputError('Use the https webhook address that Slack, Teams or Discord gave you.');
  if (!WEBHOOK_HOSTS.some((r) => r.test(u.hostname))) throw new InputError('Redtape sends the daily list to Slack, Microsoft Teams or Discord. Paste the webhook address from one of them.');
  return u.toString();
}

export function checkPortal(url) {
  if (!url) return '';
  let u;
  try { u = new URL(String(url).trim()); } catch { throw new InputError('That portal address isn\'t a web address.'); }
  if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) throw new InputError('Use the portal\'s web address, starting with https://.');
  return u.toString();
}

export const DEFAULTS = { company: '', timeZone: 'UTC', warn: { ...DEFAULT_WARN }, webhookUrl: '', digestTime: '07:00', digestDays: [1, 2, 3, 4, 5], lastDigest: '', calendarToken: '' };

export class Store {
  constructor(dir, { now = () => Date.now() } = {}) {
    this.dir = dir;
    this.now = now;
    this.filesDir = path.join(dir, 'files');
    fs.mkdirSync(this.filesDir, { recursive: true });
    this.configFile = path.join(dir, 'config.json');
    this.dataFile = path.join(dir, 'redtape.json');
    this.config = { ...DEFAULTS, ...readJson(this.configFile, {}) };
    this.config.warn = { ...DEFAULT_WARN, ...this.config.warn };
    if (!this.config.calendarToken) { this.config.calendarToken = crypto.randomBytes(18).toString('base64url'); this.saveConfig(); }
    const d = readJson(this.dataFile, {});
    this.jobs = d.jobs ?? [];
    this.cities = d.cities ?? [];
  }
  iso(t = this.now()) { return new Date(t).toISOString(); }
  saveConfig() { writeJson(this.configFile, this.config, 0o600); }
  save() { writeJson(this.dataFile, { jobs: this.jobs, cities: this.cities }); }

  /* ----- settings ----- */
  setSettings(input = {}, validZone = () => true) {
    const c = this.config;
    if (input.company !== undefined) c.company = line(input.company, 80);
    if (input.timeZone !== undefined) {
      if (!validZone(String(input.timeZone))) throw new InputError('Choose a time zone from the list.');
      c.timeZone = String(input.timeZone);
    }
    if (input.warn !== undefined) {
      const w = { ...c.warn };
      for (const [k, lo, hi, label] of [['applyDays', 0, 60, 'Application warning'], ['expiryDays', 1, 120, 'Expiry warning'], ['waitingDays', 1, 120, 'Waiting warning']]) {
        if (input.warn[k] === undefined) continue;
        const n = Number(input.warn[k]);
        if (!Number.isInteger(n) || n < lo || n > hi) throw new InputError(`${label} needs a whole number of days from ${lo} to ${hi}.`);
        w[k] = n;
      }
      c.warn = w;
    }
    if (input.webhookUrl !== undefined) c.webhookUrl = checkWebhook(input.webhookUrl);
    if (input.digestTime !== undefined) {
      const t = timeOrEmpty(input.digestTime);
      if (!t) throw new InputError('Choose a time for the daily list.');
      c.digestTime = t;
    }
    if (input.digestDays !== undefined) {
      if (!Array.isArray(input.digestDays) || !input.digestDays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) throw new InputError('Choose the days for the daily list.');
      c.digestDays = [...new Set(input.digestDays)].sort();
    }
    this.saveConfig();
  }
  newCalendarToken() { this.config.calendarToken = crypto.randomBytes(18).toString('base64url'); this.saveConfig(); return this.config.calendarToken; }

  /* ----- jobs ----- */
  job(id) {
    const j = this.jobs.find((x) => x.id === id);
    if (!j) throw new InputError('That job isn\'t here any more.');
    return j;
  }
  nextNumber() {
    const nums = this.jobs.map((j) => Number(j.number)).filter((n) => Number.isInteger(n) && n > 0);
    return String(nums.length ? Math.max(...nums) + 1 : 1001);
  }
  applyJob(j, input) {
    if (input.number !== undefined) {
      const n = line(input.number, 20).replace(/^#/, '');
      if (!n) throw new InputError('Give the job a number.');
      if (this.jobs.some((o) => o !== j && o.number.toLowerCase() === n.toLowerCase())) throw new InputError(`There's already a job #${n}.`);
      j.number = n;
    }
    if (input.name !== undefined) { j.name = line(input.name, 120); if (!j.name) throw new InputError('Give the job a name, such as the customer and the work.'); }
    for (const [k, max] of [['customer', 120], ['address', 200], ['city', 60], ['tech', 60]]) if (input[k] !== undefined) j[k] = line(input[k], max);
    if (input.notes !== undefined) j.notes = text(input.notes, 4000);
    if (input.status !== undefined) {
      if (!['open', 'closed'].includes(input.status)) throw new InputError('A job is open or closed.');
      if (input.status !== j.status) j.closedOn = input.status === 'closed' ? (input.closedOn && isDate(input.closedOn) ? input.closedOn : this.iso().slice(0, 10)) : null;
      j.status = input.status;
    }
  }
  addJob(input = {}) {
    if (this.jobs.length >= 10000) throw new InputError('Redtape holds up to 10,000 jobs. Delete some closed ones first.');
    const j = { id: newId(), number: '', name: '', customer: '', address: '', city: '', tech: '', notes: '', status: 'open', closedOn: null, permits: [], inspections: [], files: [], createdAt: this.iso(), updatedAt: this.iso() };
    this.applyJob(j, { ...input, number: input.number || this.nextNumber(), name: input.name ?? '', status: input.status ?? 'open' });
    for (const p of input.permits ?? []) this.addPermit(j, p, false);
    for (const i of input.inspections ?? []) this.addInspection(j, i, false);
    this.jobs.push(j);
    this.save();
    return j;
  }
  updateJob(id, input = {}) {
    const j = this.job(id);
    this.applyJob(j, input);
    j.updatedAt = this.iso();
    this.save();
    return j;
  }
  deleteJob(id) {
    const j = this.job(id);
    for (const f of j.files) fs.rmSync(path.join(this.filesDir, f.id), { force: true });
    this.jobs = this.jobs.filter((x) => x !== j);
    this.save();
  }

  /* ----- permits ----- */
  applyPermit(p, input) {
    if (input.kind !== undefined) p.kind = line(input.kind, 60) || 'Mechanical';
    if (input.number !== undefined) p.number = line(input.number, 60);
    for (const [k, label] of [['applyBy', 'Apply by'], ['appliedOn', 'Applied on'], ['issuedOn', 'Issued on'], ['expiresOn', 'Expires on'], ['closedOn', 'Closed on']]) {
      const v = dateOrNull(input[k], label);
      if (v !== undefined) p[k] = v;
    }
    if (p.issuedOn && p.appliedOn && p.issuedOn < p.appliedOn) throw new InputError('The permit can\'t be issued before it was applied for.');
    if (p.expiresOn && p.issuedOn && p.expiresOn < p.issuedOn) throw new InputError('The permit can\'t expire before it was issued.');
    if (input.notes !== undefined) p.notes = text(input.notes, 2000);
  }
  addPermit(jobOrId, input = {}, save = true) {
    const j = typeof jobOrId === 'string' ? this.job(jobOrId) : jobOrId;
    if (j.permits.length >= 20) throw new InputError('A job can have up to 20 permits.');
    const p = { id: newId(), kind: 'Mechanical', number: '', applyBy: null, appliedOn: null, issuedOn: null, expiresOn: null, closedOn: null, notes: '' };
    this.applyPermit(p, input);
    j.permits.push(p);
    if (save) { j.updatedAt = this.iso(); this.save(); }
    return p;
  }
  updatePermit(jobId, pid, input = {}) {
    const j = this.job(jobId);
    const p = j.permits.find((x) => x.id === pid);
    if (!p) throw new InputError('That permit isn\'t here any more.');
    const before = { ...p };
    try { this.applyPermit(p, input); } catch (e) { Object.assign(p, before); throw e; }
    j.updatedAt = this.iso();
    this.save();
    return p;
  }
  deletePermit(jobId, pid) {
    const j = this.job(jobId);
    j.permits = j.permits.filter((x) => x.id !== pid);
    j.updatedAt = this.iso();
    this.save();
  }

  /* ----- inspections ----- */
  applyInspection(i, input) {
    if (input.kind !== undefined) { i.kind = line(input.kind, 40); if (!i.kind) throw new InputError('Say which inspection it is, such as Rough-in or Final.'); }
    const d = dateOrNull(input.date, 'The inspection');
    if (d !== undefined) i.date = d;
    const t = timeOrEmpty(input.time);
    if (t !== undefined) i.time = t;
    if (input.result !== undefined) {
      if (!RESULTS.includes(input.result)) throw new InputError('The result is passed, failed or cancelled, or blank while it\'s booked.');
      if (input.result && input.result !== 'cancelled' && !i.date) throw new InputError('Add the inspection date before its result.');
      i.result = input.result;
    }
    if (input.tech !== undefined) i.tech = line(input.tech, 60);
    if (input.inspector !== undefined) i.inspector = line(input.inspector, 60);
    if (input.notes !== undefined) i.notes = text(input.notes, 2000);
  }
  addInspection(jobOrId, input = {}, save = true) {
    const j = typeof jobOrId === 'string' ? this.job(jobOrId) : jobOrId;
    if (j.inspections.length >= 40) throw new InputError('A job can have up to 40 inspections.');
    const i = { id: newId(), kind: 'Rough-in', date: null, time: '', result: '', tech: '', inspector: '', notes: '' };
    this.applyInspection(i, { kind: input.kind ?? 'Rough-in', ...input });
    j.inspections.push(i);
    if (save) { j.updatedAt = this.iso(); this.save(); }
    return i;
  }
  updateInspection(jobId, iid, input = {}) {
    const j = this.job(jobId);
    const i = j.inspections.find((x) => x.id === iid);
    if (!i) throw new InputError('That inspection isn\'t here any more.');
    const before = { ...i };
    try { this.applyInspection(i, input); } catch (e) { Object.assign(i, before); throw e; }
    j.updatedAt = this.iso();
    this.save();
    return i;
  }
  deleteInspection(jobId, iid) {
    const j = this.job(jobId);
    j.inspections = j.inspections.filter((x) => x.id !== iid);
    j.updatedAt = this.iso();
    this.save();
  }

  /* ----- files ----- */
  addFile(jobId, { name, data }) {
    const j = this.job(jobId);
    const clean = line(path.basename(String(name ?? '')), 120).replace(/[\\/:*?"<>|]/g, '_') || 'file';
    const ext = path.extname(clean).toLowerCase();
    if (!FILE_TYPES[ext]) throw new InputError('Attach a PDF, photo (JPG, PNG, HEIC or WebP), Word or Excel file, or text.');
    if (!data?.length) throw new InputError('That file is empty.');
    if (data.length > MAX_FILE) throw new InputError('Files can be up to 20 MB.');
    if (j.files.length >= 100) throw new InputError('A job can have up to 100 files.');
    const f = { id: newId() + newId(), name: clean, size: data.length, type: FILE_TYPES[ext], addedAt: this.iso() };
    fs.writeFileSync(path.join(this.filesDir, f.id), data, { mode: 0o600 });
    j.files.push(f);
    j.updatedAt = this.iso();
    this.save();
    return f;
  }
  file(fid) {
    for (const j of this.jobs) {
      const f = j.files.find((x) => x.id === fid);
      if (f) return { job: j, file: f, path: path.join(this.filesDir, f.id) };
    }
    throw new InputError('That file isn\'t here any more.');
  }
  deleteFile(fid) {
    const { job, file, path: p } = this.file(fid);
    fs.rmSync(p, { force: true });
    job.files = job.files.filter((x) => x !== file);
    this.save();
  }

  /* ----- cities ----- */
  applyCity(c, input) {
    if (input.name !== undefined) {
      c.name = line(input.name, 60);
      if (!c.name) throw new InputError('Give the city a name.');
      if (this.cities.some((o) => o !== c && o.name.toLowerCase() === c.name.toLowerCase())) throw new InputError(`${c.name} is already in your cities.`);
    }
    if (input.portalUrl !== undefined) c.portalUrl = checkPortal(input.portalUrl);
    if (input.phone !== undefined) c.phone = line(input.phone, 40);
    if (input.notes !== undefined) c.notes = text(input.notes, 2000);
  }
  addCity(input = {}) {
    if (this.cities.length >= 500) throw new InputError('Redtape holds up to 500 cities.');
    const c = { id: newId(), name: '', portalUrl: '', phone: '', notes: '' };
    this.applyCity(c, { name: input.name ?? '', ...input });
    this.cities.push(c);
    this.save();
    return c;
  }
  updateCity(id, input = {}) {
    const c = this.cities.find((x) => x.id === id);
    if (!c) throw new InputError('That city isn\'t here any more.');
    const before = { ...c };
    try { this.applyCity(c, input); } catch (e) { Object.assign(c, before); throw e; }
    this.save();
    return c;
  }
  deleteCity(id) { this.cities = this.cities.filter((x) => x.id !== id); this.save(); }
}

/** Jobs as a CSV file for a spreadsheet. */
export function jobsCsv(jobs, steps) {
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // so a spreadsheet doesn't run it as a formula
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [['Job', 'Name', 'Customer', 'Address', 'City', 'Tech', 'Status', 'Next step', 'Permit numbers', 'Next inspection']];
  for (const j of jobs) {
    const next = (j.inspections ?? []).filter((i) => !i.result && i.date).sort((a, b) => a.date.localeCompare(b.date))[0];
    rows.push([j.number, j.name, j.customer, j.address, j.city, j.tech, j.status, steps.get(j.id)?.label ?? '', j.permits.map((p) => p.number).filter(Boolean).join('; '), next ? `${next.kind} ${next.date} ${next.time ?? ''}`.trim() : '']);
  }
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
