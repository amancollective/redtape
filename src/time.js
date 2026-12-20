// Dates and times in the company's own time zone.

export function validZone(tz) {
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return Boolean(tz); } catch { return false; }
}

/** The year, month, day, hour and minute that a moment shows in a time zone, and the weekday (0 is Sunday). */
export function partsIn(ms, tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23', weekday: 'short' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour), min: Number(p.minute), wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
}

/** Today's date, 'YYYY-MM-DD', in a time zone. */
export function todayIn(ms, tz) {
  const p = partsIn(ms, tz);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/** The moment when a wall-clock time happens in a time zone (the earlier one if the clocks go back). */
export function zonedTime(y, m, d, h, min, tz) {
  let guess = Date.UTC(y, m - 1, d, h, min);
  for (let i = 0; i < 3; i++) {
    const p = partsIn(guess, tz);
    guess += Date.UTC(y, m - 1, d, h, min) - Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
  }
  return guess;
}
