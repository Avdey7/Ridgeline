/* Ridgeline model: a two-process sleep model (Borbely; Daan et al. 1984).
   S = sleep pressure: builds while awake (18.2 h), clears while asleep (4.2 h).
   C = body clock: a 24 h wave plus a 12 h wave that makes the afternoon dip.
   All times are epoch ms. No DOM in here, so it can be tested in Node. */
(function (root) {
  const H = 36e5, MIN = 6e4, TAU_W = 18.2, TAU_S = 4.2;
  /* Debt memory of 7 days: the fitted sleep-history constant in the Unified Model of Performance. */
  const FADE = Math.exp(-1 / 7);
  /* Research starting point for adults 18 to 32: precision-weighted mean of 8.41 (SE 0.18, Kitamura 2016),
     8.9 (SE 0.4, Klerman and Dijk 2008) and 8.16 (SE 0.73, Van Dongen 2003) = 8.48, rounded to 8.5.
     Person-to-person SD 0.70 h comes from Kitamura (0.18 x sqrt 15). */
  const NEED = 8.5, NEED_SD = 0.70;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const clock = t => { const d = new Date(t); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
  const wrap = h => ((h % 24) + 24) % 24;
  const slept = n => Math.max(0, (n.wake - n.bed) / H - (n.lat || 0) / 60);
  const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const addDays = (key, k) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + k, 12).getTime()); };
  const at = (key, hhmm) => { const [y, m, d] = key.split('-').map(Number), [h, i] = hhmm.split(':').map(Number); return new Date(y, m - 1, d, h, i).getTime(); };

  /* Running balance over 14 nights. Old debt fades about 13% a night (7 day memory), the new shortfall is added,
     extra sleep pays it back. A night nobody logged changes nothing. */
  function debt(byDay, need, today, span = 14, start = 0) {
    let b = start, logged = 0; const trail = [];
    for (let k = span - 1; k >= 0; k--) {
      const key = addDays(today, -k), got = byDay[key];
      if (got != null) { b = Math.max(0, b * FADE + need - got); logged++; }
      trail.push({ key, got, debt: b });
    }
    return { hours: b, logged, trail };
  }
  const nextDebt = (now, need, got) => Math.max(0, now * FADE + need - got);

  /* Middle of the usual night as a clock hour; recent nights count more. */
  function midSleep(nights, fallback) {
    let x = 0, y = 0, w = 1;
    for (const n of nights.slice().sort((a, b) => b.wake - a.wake).slice(0, 14)) {
      const a = clock((n.bed + (n.lat || 0) * MIN + n.wake) / 2) / 24 * 2 * Math.PI;
      x += w * Math.cos(a); y += w * Math.sin(a); w *= 0.9;
    }
    const f = fallback / 24 * 2 * Math.PI; x += 2 * Math.cos(f); y += 2 * Math.sin(f);
    return wrap(Math.atan2(y, x) / (2 * Math.PI) * 24);
  }

  const wave = x => 0.6 * Math.cos((x - 14) / 24 * 2 * Math.PI) + 0.4 * Math.cos((x - 6.7) / 12 * 2 * Math.PI);

  /* c: {wake, slept, debt, mid, shift, sleeps:[{from,to}]}  returns [{t, e, asleep}] every 10 min for 24 h */
  function curve(c, hours = 24) {
    const step = 10 / 60, out = [];
    let S = 0.64 * Math.exp(-clamp(c.slept, 0, 12) / TAU_S), inertia = 1;
    const mid = c.mid + (c.shift || 0);
    for (let i = 0; i <= hours / step; i++) {
      const t = c.wake + i * 10 * MIN, asleep = c.sleeps.some(s => t >= s.from && t < s.to);
      const raw = 60 + 27 * wave(clock(t) - mid) - 46 * (S - 0.3) - 24 * inertia - 1.5 * Math.min(c.debt, 14);
      out.push({ t, e: clamp(raw, 3, 99), asleep });
      if (asleep) { S *= Math.exp(-step / TAU_S); inertia = Math.min(0.6, inertia + 0.15); }
      else { S = 1 - (1 - S) * Math.exp(-step / TAU_W); inertia *= Math.exp(-step / 0.7); }
    }
    return out;
  }
  const energyAt = (pts, t) => {
    const f = clamp((t - pts[0].t) / (10 * MIN), 0, pts.length - 1), i = Math.floor(f), j = Math.min(i + 1, pts.length - 1);
    return pts[i].e + (pts[j].e - pts[i].e) * (f - i);
  };

  /* Named stretches of the day, read off the curve. */
  function zones(pts, wake, bed) {
    const day = pts.filter(p => p.t >= wake && p.t <= bed), pick = (a, b, best) => {
      const w = day.filter(p => p.t >= wake + a * H && p.t <= Math.min(wake + b * H, bed - H));
      return w.length ? w.reduce((m, p) => best(p.e, m.e) ? p : m) : null;
    };
    const up = (a, b) => a > b, down = (a, b) => a < b, z = [];
    const p1 = pick(1.5, 7, up), dip = p1 && pick((p1.t - wake) / H + 1, 11, down), p2 = dip && pick((dip.t - wake) / H + 1, 15.5, up);
    const around = (p, tol, ok) => { let a = day.indexOf(p), b = a; while (a > 0 && ok(day[a - 1].e, p.e, tol)) a--; while (b < day.length - 1 && ok(day[b + 1].e, p.e, tol)) b++; return [day[a].t, day[b].t]; };
    const hi = (e, m, k) => e >= m - k, lo = (e, m, k) => e <= m + k;
    if (p1) { const [a, b] = around(p1, 3, hi); z.push({ id: 'groggy', from: wake, to: Math.min(a, wake + 1.5 * H) }, { id: 'peak1', from: a, to: b, at: p1.t }); }
    if (dip && p2 && p2.e - dip.e > 1) {
      const [a, b] = around(dip, 2, lo), [c, d] = around(p2, 2, hi);
      z.push({ id: 'dip', from: a, to: b, at: dip.t }, { id: 'peak2', from: c, to: d, at: p2.t });
    }
    z.push({ id: 'wind', from: bed - H, to: bed });
    return z;
  }

  /* Learn how far this person's clock sits from the textbook one, from their own check-ins. */
  function fitShift(checks, mid) {
    if (checks.length < 8) return 0;
    let best = [Infinity, 0];
    for (let s = -2.5; s <= 2.5; s += 0.25) {
      const m = checks.map(k => energyAt(curve({ wake: k.wake, slept: k.slept, debt: k.debt, mid: k.mid ?? mid, shift: s, sleeps: [] }), k.t));
      const y = checks.map(k => k.v * 20 - 10), mean = a => a.reduce((p, q) => p + q, 0) / a.length, mm = mean(m), my = mean(y);
      const err = mean(m.map((v, i) => ((y[i] - my) - (v - mm)) ** 2)) + 60 * s * s / checks.length * 2;
      if (err < best[0]) best = [err, s];
    }
    return best[1];
  }
  /* Home version of the sleep-extension method: latest run of back-to-back no-alarm nights, first three
     dropped (that is catch-up sleep), the rest averaged and blended with the research figure so that a few
     nights cannot swing it far. The 1 h night-to-night SD is this app's assumption. */
  function needTest(nights) {
    const runs = [];
    for (const n of nights.filter(n => n.natural).sort((a, b) => b.wake - a.wake)) {
      const r = runs[runs.length - 1];
      if (r && dayKey(n.wake) === addDays(dayKey(r[r.length - 1].wake), -1)) r.push(n); else runs.push([n]);
    }
    const run = runs.find(r => r.length >= 7) || runs[0] || [];
    const kept = run.slice(0, Math.max(0, run.length - 3)).map(slept), k = kept.length;
    if (k < 4) return { nights: run.length, ready: false };
    const avg = kept.reduce((a, b) => a + b, 0) / k, p = 1 / NEED_SD ** 2;
    return { nights: run.length, ready: true, avg, need: (NEED * p + avg * k) / (p + k), margin: 1.96 / Math.sqrt(p + k) };
  }
  /* Sleep Regularity Index: chance of being in the same state 24 h apart, scaled so 100 is identical days. */
  function regularity(nights, today) {
    const by = {}; for (const n of nights) by[dayKey(n.wake)] = n;
    let same = 0, all = 0, pairs = 0;
    for (let k = 0; k < 13; k++) {
      const a = by[addDays(today, -k)], b = by[addDays(today, -k - 1)]; if (!a || !b) continue; pairs++;
      const A = at(addDays(dayKey(a.wake), -1), '15:00'), B = at(addDays(dayKey(b.wake), -1), '15:00'), on = (n, t) => t >= n.bed + (n.lat || 0) * MIN && t < n.wake;
      for (let i = 0; i < 288; i++) { all++; if (on(a, A + i * 5 * MIN) === on(b, B + i * 5 * MIN)) same++; }
    }
    return pairs >= 5 ? -100 + 200 * same / all : null;
  }
  /* Turn detected sessions into nights and naps. What the person typed, fixed or deleted always wins, then a band
     or watch, then the phone. Returns only the entries that should change.
     A session is {from, to, awake, stages:[[code, startMinute, minutes]], hr, lo, app}; codes: w awake, l light, d deep, r REM. */
  const MI = /^com\.(xiaomi\.wearable|mi\.health|xiaomi\.hm\.health)$/;
  function sessions(a) {
    const n = Number.isFinite, over = (x, y) => x.from < y.to && x.to > y.from;
    const good = (Array.isArray(a) ? a : []).filter(x => x && n(x.from) && n(x.to) && x.to > x.from && x.to - x.from < 16 * H)
      .sort((x, y) => MI.test(y.app || '') - MI.test(x.app || '') || (y.to - y.from) - (x.to - x.from));
    const kept = []; for (const x of good) if (!kept.some(y => over(x, y))) kept.push({ ...x, awake: clamp(x.awake || 0, 0, x.to - x.from), stages: (x.stages || []).slice(0, 300) });
    kept.sort((x, y) => x.from - y.from);
    /* Getting up for a while splits a night in two. Gaps up to 90 minutes are joined and counted as awake. */
    const out = [];
    for (const x of kept) {
      const p = out[out.length - 1], gap = p ? x.from - p.to : Infinity;
      if (gap <= 90 * MIN && x.to - p.from < 16 * H && (p.app || '') === (x.app || '')) {
        const off = Math.round((x.from - p.from) / MIN), w1 = p.to - p.from, w2 = x.to - x.from;
        if (n(x.hr)) p.hr = n(p.hr) ? (p.hr * w1 + x.hr * w2) / (w1 + w2) : x.hr;
        if (n(x.lo)) p.lo = n(p.lo) ? Math.min(p.lo, x.lo) : x.lo;
        if (p.stages.length || x.stages.length) p.stages = [...p.stages, ['w', Math.round((p.to - p.from) / MIN), Math.round(gap / MIN)], ...x.stages.map(([c, s, l]) => [c, s + off, l])];
        p.awake += gap + x.awake; p.to = x.to;
      } else out.push({ ...x });
    }
    return out;
  }
  function detected(phone, watch, items) {
    const make = (x, src) => ({ bed: x.from, wake: x.to, lat: Math.round(x.awake / MIN), auto: src,
      ...(MI.test(x.app || '') ? { mi: true } : {}), ...(Number.isFinite(x.hr) ? { hr: Math.round(x.hr), lo: Math.round(x.lo ?? x.hr) } : {}), ...(x.stages.length ? { hy: x.stages } : {}) });
    const best = {}, out = {}, w = sessions(watch).map(x => make(x, 'watch')), p = sessions(phone).map(x => make(x, 'phone'));
    for (const x of [...w, ...p]) { const id = 'n-' + dayKey(x.wake), b = best[id]; if (slept(x) >= 3 && (!b || (b.auto === x.auto && slept(x) > slept(b)))) best[id] = x; }
    const sig = v => v && [v.bed, v.wake, v.lat, v.auto, v.hr ?? '', v.lo ?? '', (v.hy || []).length].join();
    for (const id in best) {
      const old = items[id], b = best[id];
      /* A phone guess that was tapped "Looks right" still gives way to the band, which measures more. */
      const open = !old || old.auto || (old.via === 'phone' && b.auto === 'watch');
      if (!open || (old && old.auto === 'watch' && b.auto === 'phone') || sig(old) === sig({ ...b, hr: b.hr ?? old?.hr, lo: b.lo ?? old?.lo })) continue;
      out[id] = { k: 'night', natural: !!old?.natural, ...(Number.isFinite(old?.hr) ? { hr: old.hr, lo: old.lo } : {}), ...b };
    }
    const taken = Object.values({ ...items, ...out }).filter(v => v.k === 'night' || v.k === 'nap').concat(Object.values(best));
    for (const x of w) { const id = 'nap-' + x.bed; if (slept(x) < 3 && slept(x) >= 0.15 && !items[id] && !taken.some(v => v.bed < x.wake && v.wake > x.bed)) out[id] = { k: 'nap', ...x }; }
    return out;
  }
  const median = a => { const s = a.slice().sort((x, y) => x - y), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
  /* Sleeping heart rate against this person's own usual: the median of up to 21 earlier nights, once there are 5.
     "High" means 3 bpm over and outside the normal spread. That line is this app's own choice. */
  function heartOf(night, nights) {
    if (!Number.isFinite(night?.hr)) return null;
    const past = nights.filter(n => n.wake < night.wake && Number.isFinite(n.hr)).sort((a, b) => b.wake - a.wake).slice(0, 21).map(n => n.hr);
    if (past.length < 5) return { hr: night.hr, need: 5 - past.length };
    const usual = Math.round(median(past)), spread = median(past.map(v => Math.abs(v - usual))) * 1.5, diff = night.hr - usual;
    return { hr: night.hr, usual, diff, high: diff >= Math.max(3, spread) };
  }
  const evening = t => { const c = clock(t); return c < 12 ? c + 24 : c; };
  /* One thing to work on, picked from the last 14 nights and scored on the last 7. */
  function focus(nights, by, need, now) {
    const rec = nights.filter(n => now - n.wake < 14 * 24 * H).sort((a, b) => a.wake - b.wake); if (rec.length < 3) return null;
    const avg = rec.reduce((a, n) => a + by[dayKey(n.wake)], 0) / rec.length, usual = median(rec.map(n => evening(n.bed))), off = median(rec.map(n => Math.abs(evening(n.bed) - usual)));
    const kind = avg < need - 0.5 ? 'longer' : off > 0.5 ? 'steady' : 'keep';
    const hit = n => kind === 'steady' ? Math.abs(evening(n.bed) - usual) <= 0.5 : by[dayKey(n.wake)] >= need - 0.5, days = [];
    for (let k = 6; k >= 0; k--) { const key = addDays(dayKey(now), -k), n = rec.find(x => dayKey(x.wake) === key); days.push({ key, hit: n ? hit(n) : null }); }
    return { kind, usual, days, done: days.filter(d => d.hit).length, logged: days.filter(d => d.hit != null).length };
  }
  /* Accept a pasted backup: known kinds, known fields, sane values only. */
  function band(v) {
    const n = Number.isFinite, o = {};
    if (n(v.hr) && v.hr > 25 && v.hr < 220) { o.hr = Math.round(v.hr); o.lo = n(v.lo) ? Math.round(clamp(v.lo, 25, 220)) : o.hr; }
    if (Array.isArray(v.hy)) { const h = v.hy.slice(0, 300).filter(s => Array.isArray(s) && /^[wldr]$/.test(s[0]) && n(s[1]) && n(s[2]) && s[1] >= 0 && s[2] >= 0 && s[1] + s[2] < 1500).map(s => [s[0], s[1], s[2]]); if (h.length) o.hy = h; }
    if (v.mi === true) o.mi = true;
    if (v.auto === 'watch' || v.auto === 'phone') o.auto = v.auto;
    return o;
  }
  /* The last 24 hours of heart rate: newest reading, extremes, and one low-to-high bar per half hour. */
  function dayPulse(points, now) {
    const p = (Array.isArray(points) ? points : []).filter(x => Array.isArray(x) && Number.isFinite(x[0]) && x[1] >= 25 && x[1] <= 240 && x[0] > now - 24 * H && x[0] <= now + 5 * MIN).sort((a, b) => a[0] - b[0]);
    if (!p.length) return null;
    const bars = new Map(), W = 30 * MIN;
    for (const [t, v] of p) { const k = Math.floor(t / W) * W, b = bars.get(k); if (b) { b.lo = Math.min(b.lo, v); b.hi = Math.max(b.hi, v); } else bars.set(k, { t: k, lo: v, hi: v }); }
    const v = p.map(x => x[1]);
    return { t: p[p.length - 1][0], bpm: Math.round(p[p.length - 1][1]), lo: Math.min(...v), hi: Math.max(...v), bars: [...bars.values()] };
  }

  function cleanBackup(raw) {
    const out = {}, n = Number.isFinite, t = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [id, v] of Object.entries(raw)) {
      if (!v || typeof v !== 'object' || !/^(n-\d{4}-\d\d-\d\d|nap-\d+|c-\d+|settings)$/.test(id)) continue;
      if ((v.k === 'night' || v.k === 'nap') && n(v.bed) && n(v.wake) && v.wake > v.bed && v.wake - v.bed < 24 * H) out[id] = { k: v.k, bed: v.bed, wake: v.wake, lat: n(v.lat) ? clamp(v.lat, 0, 240) : 0, natural: v.natural === true, ...band(v) };
      else if (v.k === 'check' && [v.t, v.v, v.wake, v.slept, v.debt, v.mid].every(n)) out[id] = { k: 'check', t: v.t, v: clamp(v.v, 1, 5), wake: v.wake, slept: v.slept, debt: v.debt, mid: v.mid };
      else if (id === 'settings' && n(v.need) && n(v.lat) && t(v.bed) && Array.isArray(v.wakes) && v.wakes.length === 7 && v.wakes.every(t)) {
        const o = out[id] = { k: 'set', need: clamp(v.need, 6.5, 10), lat: clamp(v.lat, 0, 120), bed: v.bed, wakes: v.wakes };
        if (v.src === 'you') o.src = 'you';
        if (Array.isArray(v.work) && [v.onW, v.upW, v.onF, v.upF].every(t)) {
          const work = [0, 1, 2, 3, 4, 5, 6].filter(d => v.work.includes(d));
          Object.assign(o, { work, onW: v.onW, upW: v.upW, onF: v.onF, upF: v.upF, alarm: v.alarm === true, caf: ['none', 'cup', 'strong'].includes(v.caf) ? v.caf : 'cup', ease: v.ease !== false });
          const c = checkup(o); o.phase = c.phase; o.seed = c.seed;
        }
      }
    }
    return out;
  }
  /* Starting check-up. Same measures as the ultra-short Munich ChronoType Questionnaire (Ghotbi et al. 2020),
     asked in this app's own words: when you fall asleep and wake on workdays and on days off.
     clockType = middle of sleep on days off, corrected for catching up. The early/late cut-offs, the starting
     debt and the blend used for the energy curve are this app's own choices. */
  function checkup(a) {
    const h = v => { const [p, q] = v.split(':').map(Number); return p + q / 60; }, len = (x, y) => wrap(h(y) - h(x)), half = (x, y) => wrap(h(x) + len(x, y) / 2);
    const near = v => v > 14 ? v - 24 : v, W = a.work.length, F = 7 - W;
    const sw = W ? len(a.onW, a.upW) : len(a.onF, a.upF), sf = F ? len(a.onF, a.upF) : sw;
    const mw = near(W ? half(a.onW, a.upW) : half(a.onF, a.upF)), mf = F ? near(half(a.onF, a.upF)) : mw;
    const week = (sw * W + sf * F) / 7, clockType = sf > sw ? mf - (sf - week) / 2 : mf;
    return { week, workday: sw, free: sf, clockType, type: clockType < 3 ? 'early' : clockType < 5 ? 'middle' : 'late', shift: mf - mw,
      phase: wrap((mw + clockType) / 2), seed: Math.min(15, Math.max(0, NEED - week) / (1 - FADE)) };
  }
  const api = { sessions, heartOf, dayPulse, focus, median, evening, checkup, detected, cleanBackup, NEED, needTest, regularity, H, MIN, FADE, clamp, clock, wrap, slept, dayKey, addDays, at, debt, nextDebt, midSleep, curve, energyAt, zones, fitShift };
  if (typeof module !== 'undefined') module.exports = api; else root.Sleep = api;
})(typeof self !== 'undefined' ? self : this);
