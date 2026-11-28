// منطق شبكة TfC (نقي: من غير Firebase ولا React عشان يتختبر في node).
// الداتا: public/tfc.json  { stations: [[id,name,lat,lng,ar?]], routes: [{r,d,n,s:[stopIds],m:[دقائق كل قفزة]}] }
// التعديلات اليدوية (أجرة/وقت/خطوط جديدة/أسماء عربي) = وثيقة واحدة tareqna_config/tfc وبتتطبق هنا فوق الداتا الثابتة.
export const DEFAULTS = { waitMin: 8, walkMaxM: 200, walkMPerMin: 80, maxRides: 4, customKmh: 25 };

export const distM = (a, b) => {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
};
export const norm = (s) => String(s || '').toLowerCase()
  .replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim();

const num = (v) => (v === undefined || v === null || v === '' ? null : (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null));

const mkPattern = (p, stations, kmh) => {
  let hops = p.hopMin
    ? p.hopMin.map(m => Math.max(1, Number(m) || 1))
    : p.stops.slice(1).map((s, i) => Math.max(1, Math.round(distM(stations.get(p.stops[i]), stations.get(s)) / (kmh * 1000 / 60))));
  const sum = hops.reduce((a, b) => a + b, 0) || 1;
  const total = num(p.total);
  const overridden = total !== null && total > 0;
  if (overridden) hops = hops.map(h => (h * total) / sum);
  const cum = [0]; hops.forEach(h => cum.push(cum[cum.length - 1] + h));
  return { id: p.id, routeId: p.routeId, name: p.custom ? p.name : routeNameAr(p.name), type: p.type || '', stops: p.stops, cum, fare: num(p.fare), minutesEstimated: !overridden, custom: !!p.custom };
};

// أسماء أنواع الخطوط بالعربي للعرض فقط (الملف الأصلي والتصدير بيفضلوا بالإنجليزي زي المصدر)
const ROUTE_WORDS = [[/\bMicrobus\b/g, 'ميكروباص'], [/\bMinibus\b/g, 'ميني باص'], [/\bCTA\b/g, 'أتوبيس النقل العام'], [/\bTomnaya\b/g, 'تمناية'], [/\bBox\b/g, 'بوكس'], [/\bMM\b/g, 'مواصلات مصر']];
export const routeNameAr = (n) => ROUTE_WORDS.reduce((acc, [re, ar]) => acc.replace(re, ar), String(n || ''));

export const buildNetwork = (raw, ov = {}, namesAr = {}) => {
  const o = { fares: {}, minutes: {}, disabled: [], names: {}, customStations: [], customRoutes: [], ...ov };
  const settings = { ...DEFAULTS, waitMin: num(o.waitMin) ?? DEFAULTS.waitMin };
  const stations = new Map();
  (raw.stations || []).forEach(([id, name, lat, lng, ar]) => stations.set(id, { id, name, ar: o.names[id] || ar || namesAr[name] || '', lat, lng, custom: false }));
  (o.customStations || []).forEach(c => stations.set(c.id, { id: c.id, name: c.name, ar: o.names[c.id] || '', lat: c.lat, lng: c.lng, custom: true }));
  const disabled = new Set(o.disabled || []);
  const patterns = [];
  (raw.routes || []).forEach(r => {
    if (disabled.has(r.r) || !r.s.every(id => stations.has(id))) return;
    patterns.push(mkPattern({ id: `${r.r}|${r.d}`, routeId: r.r, name: r.n, type: r.n, stops: r.s, hopMin: r.m, fare: o.fares[r.r] ?? r.f, total: o.minutes[r.r] ?? r.t }, stations, settings.customKmh));
  });
  const rawRouteIds = new Set((raw.routes || []).map(r => r.r));
  (o.customRoutes || []).forEach(c => {
    if (disabled.has(c.id) || rawRouteIds.has(c.id)) return; // لو اتدمج في ملف الشبكة ما يتكررش
    const stops = (c.stops || []).filter(id => stations.has(id));
    if (stops.length < 2) return;
    const dirs = c.twoWay === false ? [stops] : [stops, [...stops].reverse()];
    dirs.forEach((st, i) => patterns.push(mkPattern({ id: `${c.id}|${i}`, routeId: c.id, name: c.name, type: c.type, stops: st, hopMin: null, fare: c.fare, total: c.totalMinutes, custom: true }, stations, settings.customKmh)));
  });

  // الخطوط اللي بتعدّي على كل محطة (التبديل = أي محطة مشتركة، فخط جديد بيتربط بكل الخطوط اللي على محطاته)
  const routesAt = new Map();
  patterns.forEach(p => p.stops.forEach(s => { if (!routesAt.has(s)) routesAt.set(s, new Set()); routesAt.get(s).add(p.routeId); }));

  // مشي بين محطات قريبة (نفس المكان بـ stop_id مختلف)
  const cell = (lat, lng) => [Math.floor(lat / 0.0025), Math.floor(lng / 0.0025)];
  const grid = new Map();
  [...routesAt.keys()].forEach(id => { const s = stations.get(id); const [a, b] = cell(s.lat, s.lng); const k = `${a}|${b}`; (grid.get(k) || grid.set(k, []).get(k)).push(id); });
  const walk = new Map();
  [...routesAt.keys()].forEach(id => {
    const s = stations.get(id), [a, b] = cell(s.lat, s.lng), list = [];
    for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) (grid.get(`${a + da}|${b + db}`) || []).forEach(n => {
      if (n === id) return;
      const m = distM(s, stations.get(n));
      if (m <= settings.walkMaxM) list.push({ to: n, m: Math.round(m), min: Math.max(1, Math.ceil(m / DEFAULTS.walkMPerMin)) });
    });
    if (list.length) walk.set(id, list);
  });

  const search = [...routesAt.keys()].map(id => { const s = stations.get(id); return { id, key: norm(`${s.name} ${s.ar}`) }; });
  return { stations, patterns, routesAt, walk, settings, search };
};

export const stationLabel = (s) => (s ? (s.ar || s.name) : '');

export const searchStations = (net, q, limit = 12) => {
  const k = norm(q); if (!k) return [];
  const out = [];
  for (const x of net.search) { const i = x.key.indexOf(k); if (i >= 0) out.push({ id: x.id, rank: i === 0 ? 0 : x.key.includes(` ${k}`) ? 0.5 : 1 }); }
  out.sort((a, b) => a.rank - b.rank);
  return out.slice(0, limit).map(x => net.stations.get(x.id));
};

export const nearestStation = (net, lat, lng) => {
  let best = null, bd = Infinity;
  for (const id of net.routesAt.keys()) { const s = net.stations.get(id); const d = distM({ lat, lng }, s); if (d < bd) { bd = d; best = s; } }
  return best ? { station: best, meters: Math.round(bd) } : null;
};

// RAPTOR مبسّط: أفضل زمن بعد k ركوبات. الزمن = وقت الركوب + انتظار (waitMin) لكل ركوبة + مشي.
// الأجرة = مجموع أجور الركوبات المعروفة فقط، والناقص بيتعدّ في unknownFareLegs.
export const planTrips = (net, from, to, opts = {}) => {
  const { waitMin, maxRides } = { ...net.settings, ...opts };
  if (!net.stations.has(from) || !net.stations.has(to) || from === to) return [];
  const best = [new Map([[from, 0]])], par = [new Map()];
  const relaxWalk = (k, seeds) => {
    for (const s of seeds) for (const w of net.walk.get(s) || []) {
      const nt = best[k].get(s) + w.min;
      if (nt < (best[k].get(w.to) ?? Infinity)) { best[k].set(w.to, nt); par[k].set(w.to, { type: 'walk', from: s, min: w.min, m: w.m }); }
    }
  };
  relaxWalk(0, [from]);

  const build = (k) => {
    const legs = []; let kk = k, s = to;
    for (;;) {
      while (kk > 0 && !par[kk].has(s)) kk--;
      const pr = par[kk].get(s);
      if (!pr) break;
      if (pr.type === 'walk') { legs.push({ type: 'walk', fromId: pr.from, toId: s, minutes: pr.min, meters: pr.m }); s = pr.from; continue; }
      const p = pr.p;
      legs.push({ type: 'ride', patternId: p.id, routeId: p.routeId, name: p.name, custom: p.custom, boardId: p.stops[pr.from], alightId: s,
        hops: pr.to - pr.from, minutes: p.cum[pr.to] - p.cum[pr.from], minutesEstimated: p.minutesEstimated, fare: p.fare, stopIds: p.stops.slice(pr.from, pr.to + 1) });
      s = p.stops[pr.from]; kk--;
    }
    legs.reverse();
    const rides = legs.filter(l => l.type === 'ride');
    return {
      legs, rides: rides.length, transfers: Math.max(0, rides.length - 1),
      totalMinutes: Math.round(best[k].get(to)),
      rideMinutes: Math.round(rides.reduce((a, l) => a + l.minutes, 0)),
      totalFare: rides.reduce((a, l) => a + (l.fare ?? 0), 0),
      unknownFareLegs: rides.filter(l => l.fare === null).length,
      estimated: rides.some(l => l.minutesEstimated),
      walkMeters: legs.filter(l => l.type === 'walk').reduce((a, l) => a + l.meters, 0)
    };
  };

  const options = []; let last = best[0].get(to) ?? Infinity;
  if (last < Infinity) options.push(build(0));
  for (let k = 1; k <= maxRides; k++) {
    const prev = best[k - 1], cur = new Map(prev); best[k] = cur; par[k] = new Map();
    const improved = new Set();
    for (const p of net.patterns) {
      let bt = Infinity, bi = -1;
      for (let i = 0; i < p.stops.length; i++) {
        const s = p.stops[i];
        const stay = bi >= 0 ? bt + p.cum[i] - p.cum[bi] : Infinity;
        if (bi >= 0 && stay < (cur.get(s) ?? Infinity)) { cur.set(s, stay); par[k].set(s, { type: 'ride', p, from: bi, to: i }); improved.add(s); }
        const pt = prev.get(s);
        if (pt !== undefined && pt + waitMin < stay) { bt = pt + waitMin; bi = i; }
      }
    }
    if (!improved.size) break;
    relaxWalk(k, improved);
    const t = cur.get(to) ?? Infinity;
    if (t < last - 0.01) { options.push(build(k)); last = t; }
  }
  const minT = Math.min(...options.map(o => o.totalMinutes));
  const minTr = Math.min(...options.map(o => o.transfers));
  const full = options.filter(o => o.unknownFareLegs === 0);
  const minF = full.length ? Math.min(...full.map(o => o.totalFare)) : null;
  options.forEach(o => { o.fastest = o.totalMinutes === minT; o.fewest = o.transfers === minTr; o.cheapest = minF !== null && o.unknownFareLegs === 0 && o.totalFare === minF; });
  return options.sort((a, b) => a.totalMinutes - b.totalMinutes);
};

// ───── صيغة الملف + التحقق + التصدير (للتحديث والاسترداد) ─────
// stations: [[id, name, lat, lng, ar?]]   routes: [{ r: routeId, d: اتجاه, n: اسم, s: [stationIds], m?: [دقائق كل قفزة] | null, f?: أجرة, t?: مدة الرحلة كلها (د) }]
const idOk = (v) => typeof v === 'string' && /^[\w\-.:]{1,100}$/.test(v) && !/^__.*__$/.test(v);

export const validateNetwork = (raw) => {
  const errors = []; let count = 0;
  const err = (m) => { count++; if (errors.length < 12) errors.push(m); };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, errors: ['الملف لازم يكون كائن JSON فيه stations و routes'], count: 1, stats: null };
  const S = raw.stations, R = raw.routes;
  if (!Array.isArray(S) || !S.length) err('stations لازم تكون قايمة مش فاضية');
  if (!Array.isArray(R) || !R.length) err('routes لازم تكون قايمة مش فاضية');
  if (count) return { ok: false, errors, count, stats: null };
  if (S.length > 20000 || R.length > 10000) err('الحجم أكبر من المسموح (20000 محطة / 10000 اتجاه)');
  const ids = new Set(); let withAr = 0;
  S.forEach((x, i) => {
    if (!Array.isArray(x) || !idOk(x[0]) || typeof x[1] !== 'string' || !x[1].trim()) return err(`محطة رقم ${i + 1}: لازم [id, name, lat, lng] وid بحروف إنجليزي/أرقام/_-.:`);
    if (ids.has(x[0])) err(`id محطة مكرر: ${x[0]}`);
    ids.add(x[0]);
    if (!(Number.isFinite(x[2]) && Number.isFinite(x[3]) && x[2] >= 22 && x[2] <= 32 && x[3] >= 24 && x[3] <= 37)) err(`إحداثيات برة مصر أو مش رقم: ${x[0]}`);
    if (x[4] !== undefined && x[4] !== null && typeof x[4] !== 'string') err(`الاسم العربي لازم نص: ${x[0]}`);
    if (x[4]) withAr++;
  });
  const seen = new Set(); const routeIds = new Set();
  R.forEach((r, i) => {
    if (!r || !idOk(r.r) || typeof r.n !== 'string' || !r.n.trim() || !Array.isArray(r.s) || r.s.length < 2) return err(`خط رقم ${i + 1}: لازم r (id) و n (اسم) و s (محطتين على الأقل)`);
    const key = `${r.r}|${r.d}`; if (seen.has(key)) err(`اتجاه مكرر: ${key}`); seen.add(key); routeIds.add(r.r);
    r.s.forEach(id => { if (!ids.has(id)) err(`الخط ${r.r}: محطة مش موجودة في stations (${id})`); });
    if (r.m !== undefined && r.m !== null && (!Array.isArray(r.m) || r.m.length !== r.s.length - 1 || r.m.some(v => !(Number.isFinite(v) && v >= 0)))) err(`الخط ${r.r}: m لازم ${r.s.length - 1} رقم (دقايق كل قفزة)`);
    ['f', 't'].forEach(k => { if (r[k] !== undefined && r[k] !== null && !(Number.isFinite(Number(r[k])) && Number(r[k]) >= 0)) err(`الخط ${r.r}: ${k} لازم رقم`); });
  });
  return { ok: count === 0, errors, count, stats: { stations: S.length, routes: routeIds.size, patterns: R.length, withAr } };
};

// الشبكة الحالية بعد دمج تعديلاتك (أجور/أوقات/أسماء عربي/خطوطك الجديدة) في ملف واحد جاهز للتعديل والرفع.
// الخطوط المخفية (disabled) والانتظار بيفضلوا في التعديلات مش في الملف.
export const exportNetwork = (raw, ov = {}, namesAr = {}) => {
  const o = { fares: {}, minutes: {}, names: {}, customStations: [], customRoutes: [], ...ov };
  const have = new Set(raw.stations.map(x => x[0]));
  const row = (id, name, lat, lng, ar) => (ar ? [id, name, lat, lng, ar] : [id, name, lat, lng]);
  const stations = raw.stations.map(([id, name, lat, lng, ar]) => row(id, name, lat, lng, o.names[id] || ar || namesAr[name] || ''));
  (o.customStations || []).forEach(c => { if (!have.has(c.id)) { stations.push(row(c.id, c.name, c.lat, c.lng, o.names[c.id] || '')); have.add(c.id); } });
  const routes = raw.routes.map(r => {
    const x = { ...r };
    if (o.fares[r.r] !== undefined) x.f = o.fares[r.r];
    if (o.minutes[r.r] !== undefined) x.t = o.minutes[r.r];
    return x;
  });
  const rids = new Set(raw.routes.map(r => r.r));
  (o.customRoutes || []).forEach(c => {
    if (rids.has(c.id)) return;
    const stops = (c.stops || []).filter(id => have.has(id)); if (stops.length < 2) return;
    (c.twoWay === false ? [stops] : [stops, [...stops].reverse()]).forEach((st, i) => {
      const x = { r: c.id, d: String(i), n: c.name, s: st, m: null };
      if (c.fare !== null && c.fare !== undefined && c.fare !== '') x.f = Number(c.fare);
      if (c.totalMinutes) x.t = Number(c.totalMinutes);
      routes.push(x);
    });
  });
  return { version: 1, source: raw.source || '', note: raw.note || '', exportedAt: new Date().toISOString(), stations, routes };
};

// تعديلات بتشاور على خطوط/محطات مبقتش موجودة (بعد تحديث الشبكة).
export const findOrphans = (raw, ov = {}) => {
  const sids = new Set(raw.stations.map(x => x[0])); (ov.customStations || []).forEach(c => sids.add(c.id));
  const rids = new Set(raw.routes.map(r => r.r)); (ov.customRoutes || []).forEach(c => rids.add(c.id));
  const bad = (m) => Object.keys(m || {}).filter(k => !rids.has(k));
  return {
    fares: bad(ov.fares), minutes: bad(ov.minutes),
    disabled: (ov.disabled || []).filter(k => !rids.has(k)),
    names: Object.keys(ov.names || {}).filter(k => !sids.has(k)),
    routes: (ov.customRoutes || []).filter(c => (c.stops || []).some(id => !sids.has(id))).map(c => c.id)
  };
};
export const orphanCount = (o) => o.fares.length + o.minutes.length + o.disabled.length + o.names.length + o.routes.length;
