/* Redtape's app: the board, one job, the week, the report, cities and settings.
   On GitHub Pages (or with #demo) it runs a demo with made-up jobs and nothing is sent anywhere. */
(function () {
  'use strict';
  var R = window.RedtapeRules;
  var DEMO = location.hostname.endsWith('github.io') || location.protocol === 'file:' || location.hash.indexOf('demo') >= 0;
  var S = null; // the latest state from the server
  var view = 'board';
  var filter = 'open';
  var openJob = null;
  var $ = function (id) { return document.getElementById(id); };
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else if (k === 'checked' || k === 'selected' || k === 'disabled') n[k] = Boolean(v);
      else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }

  function toast(text) {
    var t = $('toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.hidden = true; }, 3200);
  }

  /* ------------------------------------------------------------------ api */
  function api(method, path, body, raw) {
    if (DEMO) return demo(method, path, body, raw);
    var headers = { 'X-Redtape': '1' };
    if (body !== undefined && !raw) headers['Content-Type'] = 'application/json';
    if (raw) headers['X-Filename'] = encodeURIComponent(raw);
    return fetch('../api/' + path, { method: method, headers: headers, body: body === undefined ? undefined : raw ? body : JSON.stringify(body), credentials: 'same-origin' })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (res.status === 401 && path !== 'login') { showLogin(data.passwordSet); throw new Error('Please sign in.'); }
          if (!res.ok) throw new Error(data.error || 'Something went wrong.');
          if (data.jobs) { S = data; render(); }
          return data;
        });
      });
  }

  /* ------------------------------------------------------------ the demo */
  var D = null;
  function demoToday() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function demoSeed() {
    var t = demoToday();
    var a = function (n) { return R.addDays(t, n); };
    var n = 0;
    var id = function () { n++; return ('00000000000' + n.toString(16)).slice(-12); };
    var permit = function (o) { return Object.assign({ id: id(), kind: 'Mechanical', number: '', applyBy: null, appliedOn: null, issuedOn: null, expiresOn: null, closedOn: null, notes: '' }, o); };
    var insp = function (o) { return Object.assign({ id: id(), kind: 'Rough-in', date: null, time: '', result: '', tech: '', inspector: '', notes: '' }, o); };
    var job = function (o) { return Object.assign({ id: id(), customer: '', address: '', notes: '', status: 'open', closedOn: null, permits: [], inspections: [], files: [], createdAt: '', updatedAt: '' }, o); };
    D = {
      settings: { company: 'Northside Heating & Air', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', warn: Object.assign({}, R.DEFAULT_WARN), digestTime: '07:00', digestDays: [1, 2, 3, 4, 5], webhook: 'hooks.slack.com', lastDigest: t, lastDigestError: '', calendarUrl: 'https://redtape.example.com/calendar/demo-link-not-real.ics' },
      cities: [
        { id: id(), name: 'Riverside', portalUrl: 'https://example.com/riverside-permits', phone: '555-0141', notes: 'Mechanical permits usually take about a week.' },
        { id: id(), name: 'Oak Park', portalUrl: 'https://example.com/oak-park-permits', phone: '555-0177', notes: 'Rooftop units need a structural letter with the application.' },
        { id: id(), name: 'Lakeview', portalUrl: '', phone: '555-0102', notes: 'Applications by email only.' }
      ],
      jobs: [
        job({ number: '2141', name: 'Hendricks residence', customer: 'Dana Hendricks', address: '12 Elm Rd', city: 'Riverside', tech: 'Luis', permits: [permit({ number: 'B-22-0913', appliedOn: a(-30), issuedOn: a(-24), expiresOn: a(150) })], inspections: [insp({ date: a(-12), time: '09:00', result: 'passed' }), insp({ kind: 'Final', date: a(-1), time: '10:30', result: 'passed' })], files: [{ id: 'demo00000001demo00000001', name: 'Permit B-22-0913.pdf', size: 184320, type: 'application/pdf', addedAt: '' }] }),
        job({ number: '2147', name: 'Maple St rooftop unit', customer: 'Maple St Dental', address: '400 Maple St', city: 'Oak Park', tech: 'Ana', permits: [permit({ number: 'OP-5521', appliedOn: a(-13) })] }),
        job({ number: '2152', name: 'Dental office retrofit', customer: 'Smile Studio', address: '9 Lake Dr', city: 'Lakeview', tech: 'Luis', permits: [permit({ applyBy: a(2) })] }),
        job({ number: '2158', name: 'Garcia furnace swap', customer: 'Ruth Garcia', address: '77 Birch Ln', city: 'Riverside', tech: 'Luis', permits: [permit({ number: 'B-22-1002', appliedOn: a(-10), issuedOn: a(-6), expiresOn: a(170) })], inspections: [insp({ kind: 'Final', date: a(1), time: '09:00', tech: 'Luis' })] }),
        job({ number: '2160', name: 'School gym ductwork', customer: 'Westfield School District', address: '1 School Rd', city: 'Westfield', tech: 'Ana', permits: [permit({ number: 'W-7781', appliedOn: a(-170), issuedOn: a(-165), expiresOn: a(12) })], inspections: [insp({ date: a(-20), result: 'passed' })] }),
        job({ number: '2163', name: 'Lee heat pump', customer: 'Sam Lee', address: '18 Fairview Ct', city: 'Fairview', tech: 'Marco', permits: [permit({ number: 'F-310', appliedOn: a(-8), issuedOn: a(-3), expiresOn: a(177) })], inspections: [insp({ date: a(4), time: '13:00', tech: 'Marco' })] }),
        job({ number: '2165', name: 'Oakwood duplex mini-splits', customer: 'Oakwood Rentals', address: '5 Oak Ave', city: 'Riverside', tech: 'Marco', permits: [permit({ number: 'B-22-1050', appliedOn: a(-9), issuedOn: a(-7), expiresOn: a(173) })], inspections: [insp({ date: a(-2), time: '11:00', result: 'failed', notes: 'Line set not supported every 6 ft.' })] }),
        job({ number: '2130', name: 'Pine Ct boiler', customer: 'J. Pine', city: 'Lakeview', tech: 'Ana', status: 'closed', closedOn: a(-4) })
      ]
    };
  }
  function demoState() {
    var t = demoToday();
    var steps = {};
    D.jobs.forEach(function (j) { steps[j.id] = R.nextStep(j, t, D.settings.warn); });
    return JSON.parse(JSON.stringify({ today: t, jobs: D.jobs, cities: D.cities, steps: steps, agenda: R.agenda(D.jobs, t, D.settings.warn, 14), report: R.report(D.jobs, t, D.settings.warn), settings: D.settings, setup: { passwordSet: true, maxFile: 20971520 } }));
  }
  function demo(method, path, body, raw) {
    return new Promise(function (resolve, reject) {
      setTimeout(function () {
        try {
          if (!D) demoSeed();
          var out = demoRoute(method, path, body || {}, raw);
          S = demoState();
          render();
          resolve(Object.assign(S, out || {}));
        } catch (e) { reject(e); }
      }, 120);
    });
  }
  var DATE = /^\d{4}-\d{2}-\d{2}$/;
  function demoRoute(method, path, b, raw) {
    var m;
    var job = function (id) { var j = D.jobs.find(function (x) { return x.id === id; }); if (!j) throw new Error('That job isn\'t here any more.'); return j; };
    var newId = function () { return Math.random().toString(16).slice(2, 14).padEnd(12, '0'); };
    var dates = function (o, keys) { keys.forEach(function (k) { if (o[k] !== undefined && o[k] !== null && o[k] !== '' && !DATE.test(o[k])) throw new Error('Use a date like 2027-03-14.'); if (o[k] === '') o[k] = null; }); return o; };
    if (path === 'state') return null;
    if (path === 'settings' && method === 'PUT') { if (b.warn) b.warn = Object.assign({}, D.settings.warn, b.warn); if (b.webhookUrl !== undefined) { D.settings.webhook = b.webhookUrl ? new URL(b.webhookUrl).hostname : ''; delete b.webhookUrl; } Object.assign(D.settings, b); return null; }
    if (path === 'settings/test-list') { if (!D.settings.webhook) throw new Error('Add a Slack, Teams or Discord webhook in Settings first.'); return { sent: true, demoText: R.dailyText(D.jobs, demoToday(), D.settings.warn, D.settings.company) }; }
    if (path === 'settings/calendar-link') { D.settings.calendarUrl = 'https://redtape.example.com/calendar/demo-' + newId() + '.ics'; return null; }
    if (path === 'jobs' && method === 'POST') {
      if (!String(b.name || '').trim()) throw new Error('Give the job a name, such as the customer and the work.');
      var nums = D.jobs.map(function (j) { return Number(j.number); }).filter(function (x) { return x > 0; });
      var j = Object.assign({ id: newId(), number: String(Math.max.apply(null, nums.concat([1000])) + 1), customer: '', address: '', city: '', tech: '', notes: '', status: 'open', closedOn: null, permits: [], inspections: [], files: [] }, b);
      D.jobs.push(j);
      return { id: j.id };
    }
    if ((m = path.match(/^jobs\/(\w+)$/))) {
      if (method === 'DELETE') { D.jobs = D.jobs.filter(function (x) { return x.id !== m[1]; }); return null; }
      var jj = job(m[1]);
      if (b.status && b.status !== jj.status) jj.closedOn = b.status === 'closed' ? demoToday() : null;
      Object.assign(jj, b);
      return null;
    }
    if ((m = path.match(/^jobs\/(\w+)\/(permits|inspections)(?:\/(\w+))?$/))) {
      var J = job(m[1]);
      var list = J[m[2]];
      if (m[2] === 'inspections' && b.result && b.result !== 'cancelled' && !(b.date || (m[3] && (list.find(function (x) { return x.id === m[3]; }) || {}).date))) throw new Error('Add the inspection date before its result.');
      dates(b, ['applyBy', 'appliedOn', 'issuedOn', 'expiresOn', 'closedOn', 'date']);
      if (method === 'POST') {
        var item = m[2] === 'permits' ? Object.assign({ id: newId(), kind: 'Mechanical', number: '', applyBy: null, appliedOn: null, issuedOn: null, expiresOn: null, closedOn: null, notes: '' }, b) : Object.assign({ id: newId(), kind: 'Rough-in', date: null, time: '', result: '', tech: '', inspector: '', notes: '' }, b);
        list.push(item);
        return { id: item.id };
      }
      if (method === 'PUT') { Object.assign(list.find(function (x) { return x.id === m[3]; }), b); return null; }
      if (method === 'DELETE') { J[m[2]] = list.filter(function (x) { return x.id !== m[3]; }); return null; }
    }
    if ((m = path.match(/^jobs\/(\w+)\/files$/))) {
      if (!/\.(pdf|jpe?g|png|webp|heic|docx?|xlsx?|txt|csv)$/i.test(raw)) throw new Error('Attach a PDF, photo (JPG, PNG, HEIC or WebP), Word or Excel file, or text.');
      job(m[1]).files.push({ id: newId() + newId(), name: raw, size: body.size || 0, type: '', addedAt: '' });
      return null;
    }
    if ((m = path.match(/^files\/(\w+)$/)) && method === 'DELETE') { D.jobs.forEach(function (j) { j.files = j.files.filter(function (f) { return f.id !== m[1]; }); }); return null; }
    if (path === 'cities' && method === 'POST') {
      if (D.cities.some(function (c) { return c.name.toLowerCase() === String(b.name).toLowerCase(); })) throw new Error(b.name + ' is already in your cities.');
      D.cities.push(Object.assign({ id: newId() }, b)); return null;
    }
    if ((m = path.match(/^cities\/(\w+)$/))) {
      if (method === 'DELETE') { D.cities = D.cities.filter(function (c) { return c.id !== m[1]; }); return null; }
      Object.assign(D.cities.find(function (c) { return c.id === m[1]; }), b); return null;
    }
    throw new Error('That isn\'t part of the demo.');
  }

  /* -------------------------------------------------------------- shell */
  function showLogin() {
    $('shell').hidden = true;
    $('login').hidden = false;
    $('login-password').focus();
  }
  $('login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    $('login-error').textContent = '';
    api('POST', 'login', { password: $('login-password').value }).then(function () { $('login-password').value = ''; return start(); }).catch(function (err) { $('login-error').textContent = err.message; });
  });

  function setView(v) {
    view = ['board', 'week', 'report', 'cities', 'settings'].indexOf(v) >= 0 ? v : 'board';
    document.querySelectorAll('.view').forEach(function (s) { s.hidden = s.id !== 'view-' + view; });
    document.querySelectorAll('.tabs a').forEach(function (a) { if (a.dataset.view === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    render();
  }
  window.addEventListener('hashchange', function () { setView(location.hash.slice(1).split('?')[0]); });

  function render() {
    if (!S) return;
    $('today-line').textContent = 'Today is ' + R.dayLabel(S.today) + (S.settings.company ? ' · ' + S.settings.company : '');
    if (view === 'board') renderBoard();
    if (view === 'week') renderWeek();
    if (view === 'report') renderReport();
    if (view === 'cities') renderCities();
    if (view === 'settings') renderSettings();
    if (openJob && $('job').open) renderJob();
  }

  /* -------------------------------------------------------------- board */
  var inWeek = function (step) { return step.date && R.daysBetween(S.today, step.date) <= 7 && ['due', 'ok', 'late'].indexOf(step.tone) >= 0 && step.kind !== 'ready'; };
  var FILTERS = {
    attention: function (j, s) { return j.status !== 'closed' && R.needsAttention(s); },
    waiting: function (j, s) { return j.status !== 'closed' && s.tone === 'blocked'; },
    week: function (j, s) { return j.status !== 'closed' && inWeek(s); },
    ready: function (j, s) { return j.status !== 'closed' && s.kind === 'ready'; },
    open: function (j) { return j.status !== 'closed'; },
    closed: function (j) { return j.status === 'closed'; }
  };
  var TITLES = { attention: 'Jobs that need attention', waiting: 'Waiting on the city', week: 'Due in the next 7 days', ready: 'Ready to close and invoice', open: 'Open jobs', closed: 'Closed jobs' };
  var RANK = { late: 0, blocked: 1, due: 2, ok: 3, done: 4 };

  function permitSummary(j) {
    var ps = j.permits.filter(function (p) { return !p.closedOn; });
    if (!ps.length) return j.permits.length ? 'Closed' : 'None yet';
    return ps.map(function (p) {
      var st = R.permitStatus(p, S.today);
      var word = { 'to apply': 'To apply', applied: 'Applied', issued: 'Issued', expired: 'Expired' }[st];
      return word + (p.number ? ' · ' + p.number : '');
    }).join(', ');
  }
  function inspSummary(j) {
    var list = j.inspections.filter(function (i) { return i.result !== 'cancelled'; });
    if (!list.length) return 'None yet';
    return list.map(function (i) {
      var st = R.inspectionStatus(i, S.today);
      return i.kind + ' · ' + (st === 'booked' ? R.when(i.date, i.time, S.today) : st);
    }).join(', ');
  }

  function renderBoard() {
    var q = $('search').value.trim().toLowerCase();
    var counts = {};
    Object.keys(FILTERS).forEach(function (f) { counts[f] = S.jobs.filter(function (j) { return FILTERS[f](j, S.steps[j.id]); }).length; });
    Object.keys(counts).forEach(function (f) { $('n-' + f).textContent = counts[f]; });
    document.querySelectorAll('.chip').forEach(function (c) { c.setAttribute('aria-pressed', String(c.dataset.filter === filter)); });
    $('board-title').textContent = TITLES[filter];
    var jobs = S.jobs.filter(function (j) { return FILTERS[filter](j, S.steps[j.id]); }).filter(function (j) {
      return !q || [j.number, j.name, j.customer, j.city, j.tech, j.address].join(' ').toLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) {
      var sa = S.steps[a.id], sb = S.steps[b.id];
      return (RANK[sa.tone] - RANK[sb.tone]) || String(sa.date || '9999').localeCompare(String(sb.date || '9999')) || b.number.localeCompare(a.number, undefined, { numeric: true });
    });
    $('rows').replaceChildren.apply($('rows'), jobs.map(function (j) {
      var s = S.steps[j.id];
      var link = el('a', { href: '#board', text: j.name, onclick: function (e) { e.preventDefault(); showJob(j.id); } });
      var tr = el('tr', { onclick: function (e) { if (e.target.tagName !== 'A') showJob(j.id); } }, [
        el('td', { class: 'jobcell' }, [el('span', { class: 'num', text: '#' + j.number }), link, j.customer || j.tech ? el('div', { class: 'sub', text: [j.customer, j.tech ? 'Tech: ' + j.tech : ''].filter(Boolean).join(' · ') }) : null]),
        el('td', { class: 'citycell', text: j.city || '-' }),
        el('td', { class: 'sub', text: permitSummary(j) }),
        el('td', { class: 'sub', text: inspSummary(j) }),
        el('td', {}, [el('span', { class: 'pill tone-' + s.tone, text: s.label })])
      ]);
      return tr;
    }));
    var empty = $('board-empty');
    empty.hidden = jobs.length > 0;
    $('rows').parentElement.hidden = jobs.length === 0;
    empty.textContent = q ? 'No jobs match that search.' : !S.jobs.length ? 'No jobs yet. Choose New job to add your first one.' : filter === 'attention' ? 'Nothing needs attention. Nice.' : 'No jobs here.';
  }
  document.querySelectorAll('.chip').forEach(function (c) { c.addEventListener('click', function () { filter = c.dataset.filter; renderBoard(); }); });
  $('search').addEventListener('input', renderBoard);

  /* --------------------------------------------------------------- week */
  function jobLink(item) { return el('button', { type: 'button', class: 'linkish', text: '#' + item.number + ' ' + item.name, onclick: function () { showJob(item.jobId); } }); }
  function renderWeek() {
    var items = S.agenda;
    var box = $('week-list');
    box.replaceChildren();
    if (!items.length) { box.appendChild(el('p', { class: 'empty', text: 'Nothing dated in the next two weeks, and nothing late.' })); return; }
    var late = items.filter(function (x) { return x.late; });
    var groups = [];
    if (late.length) groups.push({ title: 'Late', late: true, items: late });
    var byDay = {};
    items.filter(function (x) { return !x.late; }).forEach(function (x) {
      var key = x.type === 'waiting' ? 'waiting' : x.date < S.today ? S.today : x.date;
      (byDay[key] = byDay[key] || []).push(x);
    });
    Object.keys(byDay).filter(function (k) { return k !== 'waiting'; }).sort().forEach(function (k) { groups.push({ title: R.when(k, '', S.today).replace(/^\w/, function (c) { return c.toUpperCase(); }) + (R.daysBetween(S.today, k) <= 1 ? ' · ' + R.dayLabel(k) : ''), items: byDay[k] }); });
    if (byDay.waiting) groups.push({ title: 'Waiting on the city', items: byDay.waiting });
    groups.forEach(function (g) {
      box.appendChild(el('h2', { class: 'day' + (g.late ? ' late' : ''), text: g.title }));
      box.appendChild(el('ul', { class: 'items' }, g.items.map(function (x) {
        return el('li', {}, [
          el('span', { class: 'time', text: x.type === 'inspection' ? (x.time || 'any time') : g.late ? R.dayLabel(x.date) : '' }),
          el('span', {}, [jobLink(x), el('div', { class: 'sub', text: x.text + (x.city ? ' · ' + x.city : '') + (x.tech && x.type === 'inspection' ? ' · ' + x.tech : '') })]),
          el('span', { class: 'pill tone-' + (x.late ? 'late' : x.type === 'waiting' ? 'blocked' : x.type === 'inspection' ? 'ok' : 'due'), text: { inspection: 'Inspection', apply: 'Apply', expiry: 'Permit', result: 'Result', waiting: 'City', failed: 'Failed' }[x.type] })
        ]);
      })));
    });
  }

  /* ------------------------------------------------------------- report */
  function renderReport() {
    var r = S.report;
    var stat = function (n, label, cls) { return el('div', { class: 'stat ' + (cls || '') }, [el('b', { text: String(n) }), label]); };
    var list = function (title, items, line, none) {
      return el('div', { class: 'card' }, [el('h2', { text: title }), items.length ? el('ul', {}, items.map(function (x) { return el('li', {}, [el('button', { type: 'button', class: 'linkish', text: '#' + x.number + ' ' + x.name, onclick: function () { showJob(x.jobId); } }), line(x) ? ': ' + line(x) : '']); })) : el('p', { class: 'hint', text: none })]);
    };
    $('report-body').replaceChildren(el('div', { class: 'report' }, [
      el('p', { class: 'hint', text: (S.settings.company ? S.settings.company + ' · ' : '') + 'Week of ' + R.dayLabel(r.today) }),
      el('div', { class: 'stats' }, [
        stat(r.open, 'open jobs'), stat(r.late.length, 'need attention', 'late'), stat(r.blocked.length, 'waiting on the city', 'blocked'),
        stat(r.inspectionsThisWeek.length, 'inspections in the next 7 days'), stat(r.passedLastWeek.length, 'passed in the last 7 days', 'done'), stat(r.closedLastWeek, 'closed in the last 7 days', 'done')
      ]),
      list('Needs attention', r.late, function (x) { return x.label; }, 'Nothing is late.'),
      list('Waiting on the city', r.blocked, function (x) { return (x.city || 'City') + ', ' + x.days + (x.days === 1 ? ' day' : ' days'); }, 'Nothing is waiting on a city.'),
      list('Inspections in the next 7 days', r.inspectionsThisWeek, function (x) { return x.text.replace(' inspection', '') + ', ' + R.when(x.date, x.time, r.today) + (x.tech ? ', ' + x.tech : ''); }, 'No inspections booked.'),
      list('Due in the next 7 days', r.dueThisWeek, function (x) { return x.text + ', ' + R.when(x.date, '', r.today); }, 'Nothing else is due.'),
      list('Failed in the last 7 days', r.failedLastWeek, function (x) { return x.kind + ', ' + R.when(x.date, '', r.today); }, 'No failed inspections.'),
      list('Ready to close and invoice', r.ready, function () { return ''; }, 'None right now.')
    ]));
  }
  $('print').addEventListener('click', function () { window.print(); });

  /* ------------------------------------------------------------- cities */
  var editingCity = null;
  function renderCities() {
    var used = {};
    S.jobs.forEach(function (j) { if (j.city && j.status !== 'closed') used[j.city.toLowerCase()] = (used[j.city.toLowerCase()] || 0) + 1; });
    $('city-list').replaceChildren.apply($('city-list'), S.cities.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (c) {
      var n = used[c.name.toLowerCase()] || 0;
      return el('li', {}, [
        el('b', { text: c.name }),
        el('div', { class: 'actions' }, [
          el('button', { type: 'button', class: 'btn small', text: 'Edit', onclick: function () { editCity(c); } }),
          el('button', { type: 'button', class: 'btn small danger', text: 'Remove', 'aria-label': 'Remove ' + c.name, onclick: function () { if (confirm('Remove ' + c.name + ' from your cities? Jobs keep their city.')) api('DELETE', 'cities/' + c.id).catch(function (e) { toast(e.message); }); } })
        ]),
        el('div', { class: 'sub' }, [n + (n === 1 ? ' open job' : ' open jobs'), c.phone ? ' · ' + c.phone : '', c.portalUrl ? ' · ' : '', c.portalUrl ? el('a', { href: c.portalUrl, target: '_blank', rel: 'noopener noreferrer', text: 'Permit portal' }) : '']),
        c.notes ? el('div', { class: 'sub', text: c.notes }) : null
      ]);
    }));
  }
  function editCity(c) {
    editingCity = c;
    $('city-name').value = c ? c.name : '';
    $('city-portal').value = c ? c.portalUrl : '';
    $('city-phone').value = c ? c.phone : '';
    $('city-notes').value = c ? c.notes : '';
    $('city-save').textContent = c ? 'Save ' + c.name : 'Add city';
    $('city-cancel').hidden = !c;
    $('city-error').textContent = '';
    if (c) $('city-name').focus();
  }
  $('city-cancel').addEventListener('click', function () { editCity(null); });
  $('city-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { name: $('city-name').value, portalUrl: $('city-portal').value, phone: $('city-phone').value, notes: $('city-notes').value };
    api(editingCity ? 'PUT' : 'POST', editingCity ? 'cities/' + editingCity.id : 'cities', body).then(function () { editCity(null); }).catch(function (err) { $('city-error').textContent = err.message; });
  });

  /* ----------------------------------------------------------- settings */
  var zonesFilled = false;
  function renderSettings() {
    var s = S.settings;
    if (!zonesFilled) {
      var zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
      if (zones.indexOf(s.timeZone) < 0) zones.unshift(s.timeZone);
      if (zones.indexOf('UTC') < 0) zones.unshift('UTC');
      $('s-tz').replaceChildren.apply($('s-tz'), zones.map(function (z) { return el('option', { value: z, text: z.replace(/_/g, ' ') }); }));
      $('s-days').replaceChildren.apply($('s-days'), [1, 2, 3, 4, 5, 6, 0].map(function (d) { return el('label', {}, [el('input', { type: 'checkbox', value: String(d), name: 'day' }), DAYS[d]]); }));
      zonesFilled = true;
    }
    if (document.activeElement && $('settings-form').contains(document.activeElement)) return;
    $('s-company').value = s.company;
    $('s-tz').value = s.timeZone;
    $('s-apply').value = s.warn.applyDays;
    $('s-expiry').value = s.warn.expiryDays;
    $('s-waiting').value = s.warn.waitingDays;
    $('s-time').value = s.digestTime;
    document.querySelectorAll('#s-days input').forEach(function (i) { i.checked = s.digestDays.indexOf(Number(i.value)) >= 0; });
    $('s-webhook').value = '';
    $('s-webhook-state').textContent = s.webhook ? 'Sending to ' + s.webhook + '. Paste a new address to change it, or clear it below.' : 'Not set up yet.';
    if (s.webhook && !$('s-clear')) $('s-webhook-state').appendChild(el('button', { type: 'button', class: 'btn small', id: 's-clear', text: 'Stop sending', onclick: function () { saveSettings({ webhookUrl: '' }, 'The daily list is off.'); } }));
    if (s.lastDigestError) $('settings-msg').textContent = 'Last daily list: ' + s.lastDigestError;
    $('cal-url').value = s.calendarUrl;
  }
  function saveSettings(body, done) {
    $('settings-msg').textContent = '';
    return api('PUT', 'settings', body).then(function () { $('settings-msg').textContent = done || 'Saved.'; }).catch(function (e) { $('settings-msg').textContent = e.message; });
  }
  $('settings-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = {
      company: $('s-company').value, timeZone: $('s-tz').value, digestTime: $('s-time').value,
      warn: { applyDays: Number($('s-apply').value), expiryDays: Number($('s-expiry').value), waitingDays: Number($('s-waiting').value) },
      digestDays: Array.prototype.filter.call(document.querySelectorAll('#s-days input'), function (i) { return i.checked; }).map(function (i) { return Number(i.value); })
    };
    if ($('s-webhook').value.trim()) body.webhookUrl = $('s-webhook').value.trim();
    document.activeElement.blur();
    saveSettings(body);
  });
  $('test-list').addEventListener('click', function () {
    $('settings-msg').textContent = 'Sending...';
    api('POST', 'settings/test-list').then(function (r) { $('settings-msg').textContent = DEMO ? 'In the demo, nothing is sent. The list would read:\n\n' + r.demoText : 'Sent. Check the channel.'; }).catch(function (e) { $('settings-msg').textContent = e.message; });
  });
  $('cal-copy').addEventListener('click', function () {
    var done = function () { toast('Calendar link copied.'); };
    if (navigator.clipboard) navigator.clipboard.writeText($('cal-url').value).then(done, function () { $('cal-url').select(); });
    else { $('cal-url').select(); }
  });
  $('cal-new').addEventListener('click', function () {
    if (confirm('Make a new calendar link? Anyone using the old link will need the new one.')) api('POST', 'settings/calendar-link').then(function () { toast('New calendar link made.'); }).catch(function (e) { toast(e.message); });
  });
  $('sign-out').addEventListener('click', function () { if (DEMO) return toast('There is nothing to sign out of in the demo.'); api('POST', 'logout').then(function () { location.reload(); }); });
  $('export').addEventListener('click', function (e) { if (DEMO) { e.preventDefault(); toast('In the demo there is no file to download.'); } });

  /* ---------------------------------------------------------------- job */
  function showJob(id) {
    openJob = id;
    if (!$('job').open) $('job').showModal();
    renderJob(true);
  }
  $('new-job').addEventListener('click', function () { openJob = null; if (!$('job').open) $('job').showModal(); renderJob(true); });
  $('job').addEventListener('close', function () { openJob = null; });

  function field(label, input, cls) { return el('label', { class: cls }, [label, input]); }
  function dateInput(v, label) { return el('input', { type: 'date', value: v || '', 'aria-label': label }); }

  function renderJob(fresh) {
    var j = openJob ? S.jobs.find(function (x) { return x.id === openJob; }) : null;
    if (openJob && !j) { $('job').close(); return; }
    $('job-title').textContent = j ? '#' + j.number + ' ' + j.name : 'New job';
    $('job-more').hidden = !j;
    var step = j ? S.steps[j.id] : null;
    $('job-next').replaceChildren(step ? el('span', {}, ['Next step: ', el('span', { class: 'pill tone-' + step.tone, text: step.label })]) : el('span', { class: 'hint', text: 'Add the job, then its permits and inspections.' }));
    $('city-names').replaceChildren.apply($('city-names'), S.cities.map(function (c) { return el('option', { value: c.name }); }));
    var techs = {};
    S.jobs.forEach(function (x) { if (x.tech) techs[x.tech] = true; });
    $('tech-names').replaceChildren.apply($('tech-names'), Object.keys(techs).map(function (t) { return el('option', { value: t }); }));
    if (fresh) {
      $('j-number').value = j ? j.number : '';
      $('j-number').placeholder = j ? '' : 'Next number';
      $('j-name').value = j ? j.name : '';
      $('j-customer').value = j ? j.customer : '';
      $('j-address').value = j ? j.address : '';
      $('j-city').value = j ? j.city : '';
      $('j-tech').value = j ? j.tech : '';
      $('j-notes').value = j ? j.notes : '';
      $('job-error').textContent = '';
      $('file-error').textContent = '';
      $('j-save').textContent = j ? 'Save job' : 'Add job';
      if (!j) setTimeout(function () { $('j-name').focus(); }, 0);
    }
    var city = j && S.cities.find(function (c) { return c.name.toLowerCase() === String(j.city).toLowerCase(); });
    $('j-portal').replaceChildren(city && city.portalUrl ? el('a', { href: city.portalUrl, target: '_blank', rel: 'noopener noreferrer', text: city.name + ' permit portal' }) : city && city.phone ? document.createTextNode(city.name + ': ' + city.phone) : document.createTextNode(''));
    if (!j) return;
    $('close-job').textContent = j.status === 'closed' ? 'Reopen the job' : 'Close the job';
    $('permits').replaceChildren.apply($('permits'), j.permits.length ? j.permits.map(function (p) { return permitPart(j, p); }) : [el('p', { class: 'hint', text: 'No permits yet.' })]);
    $('inspections').replaceChildren.apply($('inspections'), j.inspections.length ? j.inspections.slice().sort(function (a, b) { return String(a.date || '9999').localeCompare(String(b.date || '9999')); }).map(function (i) { return inspPart(j, i); }) : [el('p', { class: 'hint', text: 'No inspections yet.' })]);
    $('files').replaceChildren.apply($('files'), j.files.map(function (f) {
      return el('li', {}, [
        DEMO ? el('span', { text: f.name }) : el('a', { href: '../api/files/' + f.id, text: f.name }),
        el('span', { class: 'size', text: Math.max(1, Math.round(f.size / 1024)) + ' KB' }),
        el('button', { type: 'button', class: 'btn small danger', text: 'Delete', 'aria-label': 'Delete ' + f.name, onclick: function () { if (confirm('Delete ' + f.name + '?')) api('DELETE', 'files/' + f.id).catch(function (e) { $('file-error').textContent = e.message; }); } })
      ]);
    }));
  }

  function permitPart(j, p) {
    var st = R.permitStatus(p, S.today);
    var kind = el('input', { type: 'text', value: p.kind, maxlength: '60', 'aria-label': 'Permit type' });
    var number = el('input', { type: 'text', value: p.number, maxlength: '60', placeholder: 'From the city', 'aria-label': 'Permit number' });
    var applyBy = dateInput(p.applyBy, 'Apply by'), appliedOn = dateInput(p.appliedOn, 'Applied on'), issuedOn = dateInput(p.issuedOn, 'Issued on'), expiresOn = dateInput(p.expiresOn, 'Expires on');
    var notes = el('input', { type: 'text', value: p.notes, maxlength: '2000', 'aria-label': 'Permit notes' });
    var err = el('span', { class: 'error', role: 'alert' });
    var save = function (extra) {
      err.textContent = '';
      return api('PUT', 'jobs/' + j.id + '/permits/' + p.id, Object.assign({ kind: kind.value, number: number.value, applyBy: applyBy.value, appliedOn: appliedOn.value, issuedOn: issuedOn.value, expiresOn: expiresOn.value, notes: notes.value }, extra || {})).then(function () { toast('Permit saved.'); }).catch(function (e) { err.textContent = e.message; });
    };
    var today = function (input, key) { return el('button', { type: 'button', class: 'btn small', text: 'Today', 'aria-label': key + ' today', onclick: function () { input.value = S.today; save(); } }); };
    return el('div', { class: 'part' }, [
      el('div', { class: 'head' }, [el('b', { text: (p.kind || 'Permit') + (p.number ? ' · ' + p.number : '') }), el('span', { class: 'pill tone-' + ({ 'to apply': 'due', applied: 'blocked', issued: 'ok', expired: 'late', closed: 'done' }[st]), text: { 'to apply': 'To apply', applied: 'Waiting on the city', issued: 'Issued', expired: 'Expired', closed: 'Closed' }[st] })]),
      field('Type', kind), field('Permit number', number),
      field('Apply by', applyBy), el('label', {}, ['Applied on', appliedOn, !p.appliedOn ? today(appliedOn, 'Applied') : null]),
      el('label', {}, ['Issued on', issuedOn, p.appliedOn && !p.issuedOn ? today(issuedOn, 'Issued') : null]), field('Expires on', expiresOn),
      field('Notes', notes, 'wide'),
      el('div', { class: 'acts' }, [
        el('button', { type: 'button', class: 'btn small primary', text: 'Save permit', onclick: function () { save(); } }),
        el('button', { type: 'button', class: 'btn small', text: p.closedOn ? 'Reopen permit' : 'Close permit', onclick: function () { save({ closedOn: p.closedOn ? '' : S.today }); } }),
        el('button', { type: 'button', class: 'btn small danger', text: 'Delete', onclick: function () { if (confirm('Delete this permit?')) api('DELETE', 'jobs/' + j.id + '/permits/' + p.id).catch(function (e) { err.textContent = e.message; }); } }),
        err
      ])
    ]);
  }

  function inspPart(j, i) {
    var st = R.inspectionStatus(i, S.today);
    var kind = el('input', { type: 'text', value: i.kind, maxlength: '40', list: 'insp-kinds', 'aria-label': 'Inspection' });
    var date = dateInput(i.date, 'Inspection date');
    var time = el('input', { type: 'time', value: i.time || '', 'aria-label': 'Inspection time' });
    var tech = el('input', { type: 'text', value: i.tech || '', maxlength: '60', list: 'tech-names', 'aria-label': 'Tech on site' });
    var inspector = el('input', { type: 'text', value: i.inspector || '', maxlength: '60', 'aria-label': 'Inspector' });
    var notes = el('input', { type: 'text', value: i.notes || '', maxlength: '2000', 'aria-label': 'Inspection notes' });
    var err = el('span', { class: 'error', role: 'alert' });
    var save = function (extra, msg) {
      err.textContent = '';
      return api('PUT', 'jobs/' + j.id + '/inspections/' + i.id, Object.assign({ kind: kind.value, date: date.value, time: time.value, tech: tech.value, inspector: inspector.value, notes: notes.value }, extra || {})).then(function () { toast(msg || 'Inspection saved.'); }).catch(function (e) { err.textContent = e.message; });
    };
    var label = { passed: 'Passed', failed: 'Failed', cancelled: 'Cancelled', 'to book': 'To book', booked: 'Booked', 'result due': 'Result due' }[st];
    var tone = { passed: 'done', failed: 'late', cancelled: 'ok', 'to book': 'due', booked: 'ok', 'result due': 'late' }[st];
    var acts = [el('button', { type: 'button', class: 'btn small primary', text: 'Save inspection', onclick: function () { save(); } })];
    if (!i.result) {
      acts.push(el('button', { type: 'button', class: 'btn small', text: 'Passed', onclick: function () { save({ result: 'passed' }, 'Marked as passed.'); } }));
      acts.push(el('button', { type: 'button', class: 'btn small', text: 'Failed', onclick: function () { save({ result: 'failed' }, 'Marked as failed.'); } }));
      acts.push(el('button', { type: 'button', class: 'btn small', text: 'Cancelled', onclick: function () { save({ result: 'cancelled' }, 'Marked as cancelled.'); } }));
    } else {
      acts.push(el('button', { type: 'button', class: 'btn small', text: 'Clear the result', onclick: function () { save({ result: '' }); } }));
    }
    if (i.result === 'failed') acts.push(el('button', { type: 'button', class: 'btn small', text: 'Book a re-inspection', onclick: function () { api('POST', 'jobs/' + j.id + '/inspections', { kind: i.kind }).then(function () { toast('Add the date for the re-inspection.'); }).catch(function (e) { err.textContent = e.message; }); } }));
    acts.push(el('button', { type: 'button', class: 'btn small danger', text: 'Delete', onclick: function () { if (confirm('Delete this inspection?')) api('DELETE', 'jobs/' + j.id + '/inspections/' + i.id).catch(function (e) { err.textContent = e.message; }); } }));
    acts.push(err);
    return el('div', { class: 'part' }, [
      el('div', { class: 'head' }, [el('b', { text: i.kind + (i.date ? ' · ' + R.when(i.date, i.time, S.today) : '') }), el('span', { class: 'pill tone-' + tone, text: label })]),
      field('Inspection', kind), field('Date', date), field('Time', time), field('Tech on site', tech),
      field('Inspector', inspector), field('Notes', notes, 'wide'),
      el('div', { class: 'acts' }, acts)
    ]);
  }

  $('job-form').addEventListener('submit', function (e) {
    e.preventDefault();
    $('job-error').textContent = '';
    var body = { name: $('j-name').value, customer: $('j-customer').value, address: $('j-address').value, city: $('j-city').value, tech: $('j-tech').value, notes: $('j-notes').value };
    if ($('j-number').value.trim()) body.number = $('j-number').value.trim();
    var creating = !openJob;
    api(creating ? 'POST' : 'PUT', creating ? 'jobs' : 'jobs/' + openJob, body).then(function (r) {
      if (creating) { openJob = r.id; renderJob(true); toast('Job added. Now add its permit.'); } else toast('Job saved.');
    }).catch(function (err) { $('job-error').textContent = err.message; });
  });
  $('add-permit').addEventListener('click', function () { api('POST', 'jobs/' + openJob + '/permits', {}).catch(function (e) { toast(e.message); }); });
  $('add-inspection').addEventListener('click', function () {
    var j = S.jobs.find(function (x) { return x.id === openJob; });
    var hasRough = j.inspections.some(function (i) { return /rough/i.test(i.kind) && i.result === 'passed'; });
    api('POST', 'jobs/' + openJob + '/inspections', { kind: hasRough ? 'Final' : 'Rough-in' }).catch(function (e) { toast(e.message); });
  });
  $('close-job').addEventListener('click', function () {
    var j = S.jobs.find(function (x) { return x.id === openJob; });
    api('PUT', 'jobs/' + j.id, { status: j.status === 'closed' ? 'open' : 'closed' }).then(function () { toast(j.status === 'closed' ? 'Job reopened.' : 'Job closed.'); }).catch(function (e) { toast(e.message); });
  });
  $('delete-job').addEventListener('click', function () {
    var j = S.jobs.find(function (x) { return x.id === openJob; });
    if (!confirm('Delete job #' + j.number + ' with its permits, inspections and files? This can\'t be undone.')) return;
    api('DELETE', 'jobs/' + j.id).then(function () { $('job').close(); toast('Job deleted.'); }).catch(function (e) { toast(e.message); });
  });
  $('file-input').addEventListener('change', function () {
    var files = Array.prototype.slice.call($('file-input').files);
    var max = (S.setup && S.setup.maxFile) || 20971520;
    $('file-error').textContent = '';
    files.reduce(function (p, f) {
      return p.then(function () {
        if (f.size > max) throw new Error(f.name + ' is over 20 MB.');
        return api('POST', 'jobs/' + openJob + '/files', f, f.name);
      });
    }, Promise.resolve()).then(function () { if (files.length) toast(files.length === 1 ? 'File attached.' : files.length + ' files attached.'); }).catch(function (e) { $('file-error').textContent = e.message; }).then(function () { $('file-input').value = ''; });
  });

  /* -------------------------------------------------------------- start */
  function start() {
    return api('GET', 'state').then(function () {
      $('login').hidden = true;
      $('shell').hidden = false;
      setView(location.hash.slice(1).split('?')[0] || 'board');
    });
  }
  if (DEMO) { $('demo-bar').hidden = false; }
  start().catch(function () { /* the sign-in screen is showing */ });
})();
