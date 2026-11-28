import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Search, X, Plus, Trash2, Check, Loader2 } from 'lucide-react';
import { useTfc, publishNetwork, activateVersion, resetToBuiltin } from '../utils/tfcStore';
import { stationLabel, searchStations, norm, exportNetwork, validateNetwork, findOrphans, orphanCount } from '../utils/tfc';

// تاب الأدمن لشبكة TfC: خريطة + تعديل أجرة/وقت أي خط + خطوط جديدة بتتربط بأي عدد من الخطوط + أسماء عربي.
// كل التعديلات في وثيقة واحدة tareqna_config/tfc (الداتا الأصلية public/tfc.json ما بتتغيرش).
const useLeaflet = () => {
  const [ready, setReady] = useState(typeof window !== 'undefined' && Boolean(window.L));
  useEffect(() => {
    if (window.L) { setReady(true); return undefined; }
    if (!document.getElementById('leaflet-css-cdn')) {
      const link = document.createElement('link');
      link.id = 'leaflet-css-cdn'; link.rel = 'stylesheet'; link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }
    let script = document.getElementById('leaflet-js-cdn');
    if (!script) {
      script = document.createElement('script');
      script.id = 'leaflet-js-cdn'; script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; script.async = true;
      document.body.appendChild(script);
    }
    const onLoad = () => setReady(true);
    script.addEventListener('load', onLoad);
    const poll = setInterval(() => { if (window.L) { setReady(true); clearInterval(poll); } }, 300);
    return () => { script.removeEventListener('load', onLoad); clearInterval(poll); };
  }, []);
  return ready;
};

const TYPES = ['Microbus', 'Minibus', 'Bus', 'Metro', 'Tram', 'Tomnaya', 'أخرى'];
const emptyDraft = { id: null, name: '', type: 'Microbus', fare: '', totalMinutes: '', twoWay: true, stops: [] };
const inp = 'w-full min-h-11 px-3 rounded-xl border text-xs font-bold outline-none bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white';
const btn = 'min-h-11 px-3 rounded-xl text-xs font-black border border-slate-200 dark:border-slate-700 disabled:opacity-40';
const card = 'rounded-2xl border p-3 space-y-2 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100';
const download = (name, obj, text) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text || JSON.stringify(obj, null, 1)], { type: 'application/json' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

// ملف الشبكة: محطة في سطر وخط في سطر (سهل التعديل في VS Code أو Excel)
const networkText = (n) => `{"version":1,"source":${JSON.stringify(n.source || '')},"note":${JSON.stringify(n.note || '')},\n"stations":[\n${n.stations.map(x => JSON.stringify(x)).join(',\n')}\n],\n"routes":[\n${n.routes.map(x => JSON.stringify(x)).join(',\n')}\n]}`;
const fmtDate = (v) => new Date(v).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });

const TfcAdmin = ({ triggerToast }) => {
  const { net, raw, ov, namesAr, error, usingFallback, save } = useTfc();
  const [pending, setPending] = useState(null);
  const [note, setNote] = useState('');
  const ready = useLeaflet();
  const [q, setQ] = useState('');
  const [onlyNoFare, setOnlyNoFare] = useState(false);
  const [shown, setShown] = useState(30);
  const [selRoute, setSelRoute] = useState('');
  const [selStation, setSelStation] = useState('');
  const [draft, setDraft] = useState(null);
  const [newPoint, setNewPoint] = useState(false);
  const [addQ, setAddQ] = useState('');
  const [fareIn, setFareIn] = useState('');
  const [minIn, setMinIn] = useState('');
  const [arIn, setArIn] = useState('');
  const [waitIn, setWaitIn] = useState('');
  const [busy, setBusy] = useState(false);

  const mapEl = useRef(null), mapRef = useRef(null), stLayer = useRef(null), rtLayer = useRef(null), dfLayer = useRef(null);
  const stClick = useRef(null), mapClick = useRef(null), fitted = useRef('');

  const label = (id) => (net && net.stations.get(id) ? stationLabel(net.stations.get(id)) : '؟');
  const commit = async (patch, okMsg) => {
    setBusy(true);
    try { await save({ ...ov, ...patch }); if (okMsg) triggerToast(okMsg); return true; }
    catch (e) { console.error(e); triggerToast('تعذر الحفظ — راجع قواعد Firestore لـ tareqna_config'); return false; }
    finally { setBusy(false); }
  };

  const routeList = useMemo(() => {
    if (!raw || !net) return [];
    const map = new Map();
    raw.routes.forEach(r => { const e = map.get(r.r) || map.set(r.r, { routeId: r.r, name: r.n, custom: false, dirs: [] }).get(r.r); e.dirs.push(r); });
    const dis = new Set(ov.disabled || []);
    const list = [...map.values()].map(e => {
      const f = e.dirs[0];
      return { routeId: e.routeId, name: e.name, custom: false, from: f.s[0], to: f.s[f.s.length - 1], stopsCount: f.s.length,
        tmpl: Math.round(f.m.reduce((a, b) => a + b, 0)), fare: ov.fares?.[e.routeId], minutes: ov.minutes?.[e.routeId], disabled: dis.has(e.routeId) };
    });
    (ov.customRoutes || []).forEach(c => list.push({ routeId: c.id, name: c.name, custom: true, c, from: c.stops[0], to: c.stops[c.stops.length - 1],
      stopsCount: c.stops.length, tmpl: null, fare: c.fare, minutes: c.totalMinutes, disabled: dis.has(c.id) }));
    list.forEach(x => { x.key = norm(`${x.name} ${x.routeId} ${label(x.from)} ${label(x.to)}`); });
    return list.sort((a, b) => (b.custom - a.custom) || String(a.name).localeCompare(String(b.name)) || a.key.localeCompare(b.key));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw, net, ov]);

  const filtered = useMemo(() => {
    const k = norm(q);
    return routeList.filter(x => (!k || x.key.includes(k)) && (!onlyNoFare || x.fare === undefined || x.fare === null));
  }, [routeList, q, onlyNoFare]);
  const withFare = routeList.filter(x => x.fare !== undefined && x.fare !== null && x.fare !== '').length;
  const sel = routeList.find(x => x.routeId === selRoute);

  useEffect(() => { setFareIn(sel && sel.fare != null ? String(sel.fare) : ''); setMinIn(sel && sel.minutes != null ? String(sel.minutes) : ''); }, [selRoute, ov]); // eslint-disable-line
  useEffect(() => { setArIn(selStation && net?.stations.get(selStation)?.ar || ''); }, [selStation, ov]); // eslint-disable-line
  useEffect(() => { setWaitIn(ov.waitMin != null ? String(ov.waitMin) : ''); }, [ov]);

  const routeStops = (id) => {
    const c = (ov.customRoutes || []).find(x => x.id === id);
    return c ? [c.stops] : (raw?.routes || []).filter(r => r.r === id).map(r => r.s);
  };

  // ───── الخريطة ─────
  useEffect(() => {
    if (!ready || !mapEl.current || mapRef.current) return undefined;
    const L = window.L;
    const map = L.map(mapEl.current, { preferCanvas: true, zoomControl: true }).setView([30.05, 31.25], 11);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap' }).addTo(map);
    stLayer.current = L.layerGroup().addTo(map); rtLayer.current = L.layerGroup().addTo(map); dfLayer.current = L.layerGroup().addTo(map);
    map.on('click', (e) => mapClick.current && mapClick.current(e.latlng));
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, [ready]);

  useEffect(() => {
    if (!mapRef.current || !net) return;
    const L = window.L; stLayer.current.clearLayers();
    const ids = new Set([...net.routesAt.keys()]); net.stations.forEach(s => { if (s.custom) ids.add(s.id); });
    ids.forEach(id => {
      const s = net.stations.get(id);
      L.circleMarker([s.lat, s.lng], { radius: s.custom ? 6 : 3.5, weight: 1, color: s.custom ? '#d97706' : '#4f46e5', fillOpacity: 0.55 })
        .on('click', (e) => { L.DomEvent.stopPropagation(e); stClick.current(id); }).addTo(stLayer.current);
    });
  }, [net, ready]);

  useEffect(() => {
    if (!mapRef.current || !net) return;
    const L = window.L; rtLayer.current.clearLayers();
    if (!selRoute) return;
    const groups = routeStops(selRoute); const all = [];
    groups.forEach((ids, i) => {
      const pts = ids.map(id => net.stations.get(id)).filter(Boolean).map(s => [s.lat, s.lng]);
      if (pts.length < 2) return; all.push(...pts);
      L.polyline(pts, { color: i ? '#e11d48' : '#059669', weight: 4, opacity: 0.85 }).addTo(rtLayer.current);
      L.circleMarker(pts[0], { radius: 7, color: '#fff', weight: 2, fillColor: '#059669', fillOpacity: 1 }).addTo(rtLayer.current);
      L.circleMarker(pts[pts.length - 1], { radius: 7, color: '#fff', weight: 2, fillColor: '#e11d48', fillOpacity: 1 }).addTo(rtLayer.current);
    });
    if (all.length && fitted.current !== selRoute) { mapRef.current.fitBounds(all, { padding: [30, 30] }); fitted.current = selRoute; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selRoute, net, ov, ready]);

  useEffect(() => {
    if (!mapRef.current || !net) return;
    const L = window.L; dfLayer.current.clearLayers();
    if (!draft) return;
    const pts = draft.stops.map(id => net.stations.get(id)).filter(Boolean);
    if (pts.length > 1) L.polyline(pts.map(s => [s.lat, s.lng]), { color: '#f59e0b', weight: 4, dashArray: '8 6' }).addTo(dfLayer.current);
    pts.forEach((s, i) => L.marker([s.lat, s.lng], { icon: L.divIcon({ className: '', html: `<div style="background:#f59e0b;color:#fff;border-radius:999px;width:20px;height:20px;display:grid;place-items:center;font:700 11px sans-serif">${i + 1}</div>`, iconSize: [20, 20] }) }).addTo(dfLayer.current));
  }, [draft, net, ready]);

  // ───── أفعال ─────
  const addStop = (id) => setDraft(d => (d && d.stops[d.stops.length - 1] !== id ? { ...d, stops: [...d.stops, id] } : d));
  stClick.current = (id) => { if (draft) addStop(id); else { setSelStation(id); } };
  mapClick.current = async (ll) => {
    if (!newPoint) return;
    const name = window.prompt('اسم النقطة الجديدة');
    if (!name || !name.trim()) return;
    const id = `c_s_${Date.now().toString(36)}`;
    if (await commit({ customStations: [...(ov.customStations || []), { id, name: name.trim(), lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6) }] }, 'اتضافت النقطة ✅')) {
      setNewPoint(false); addStop(id);
    }
  };

  const saveRouteEdit = async () => {
    if (!sel) return;
    const fare = fareIn === '' ? null : Number(fareIn), mins = minIn === '' ? null : Number(minIn);
    if (fare !== null && !(fare >= 0 && fare <= 1000)) return triggerToast('الأجرة لازم رقم من 0 لـ 1000');
    if (mins !== null && !(mins > 0 && mins <= 600)) return triggerToast('الوقت لازم رقم بالدقايق (أكبر من صفر)');
    if (sel.custom) {
      const list = (ov.customRoutes || []).map(c => (c.id === sel.routeId ? { ...c, fare, totalMinutes: mins } : c));
      return commit({ customRoutes: list }, 'اتحفظ ✅');
    }
    const fares = { ...(ov.fares || {}) }, minutes = { ...(ov.minutes || {}) };
    if (fare === null) delete fares[sel.routeId]; else fares[sel.routeId] = fare;
    if (mins === null) delete minutes[sel.routeId]; else minutes[sel.routeId] = mins;
    return commit({ fares, minutes }, 'اتحفظ ✅');
  };
  const toggleDisabled = () => {
    const dis = new Set(ov.disabled || []); dis.has(sel.routeId) ? dis.delete(sel.routeId) : dis.add(sel.routeId);
    return commit({ disabled: [...dis] }, dis.has(sel.routeId) ? 'الخط اتخفى من التخطيط' : 'الخط رجع ✅');
  };
  const deleteCustom = async () => {
    if (!sel?.custom || !window.confirm(`حذف الخط (${sel.name}) نهائياً؟`)) return;
    if (await commit({ customRoutes: (ov.customRoutes || []).filter(c => c.id !== sel.routeId) }, 'اتحذف ✅')) setSelRoute('');
  };
  const saveDraft = async () => {
    const stops = draft.stops.filter(id => net.stations.has(id));
    const fare = draft.fare === '' ? null : Number(draft.fare), mins = draft.totalMinutes === '' ? null : Number(draft.totalMinutes);
    if (!draft.name.trim()) return triggerToast('اكتب اسم الخط');
    if (stops.length < 2) return triggerToast('الخط محتاج نقطتين على الأقل');
    if (fare !== null && !(fare >= 0 && fare <= 1000)) return triggerToast('الأجرة غير صالحة');
    if (mins !== null && !(mins > 0 && mins <= 600)) return triggerToast('الوقت غير صالح');
    const entry = { id: draft.id || `c_r_${Date.now().toString(36)}`, name: draft.name.trim(), type: draft.type, fare, totalMinutes: mins, twoWay: !!draft.twoWay, stops };
    const old = ov.customRoutes || [];
    const list = old.some(c => c.id === entry.id) ? old.map(c => (c.id === entry.id ? entry : c)) : [...old, entry];
    if (await commit({ customRoutes: list }, 'اتحفظ الخط ✅')) { setDraft(null); setNewPoint(false); setSelRoute(entry.id); }
  };
  const saveName = async () => {
    const names = { ...(ov.names || {}) }; if (arIn.trim()) names[selStation] = arIn.trim(); else delete names[selStation];
    return commit({ names }, 'اتحفظ الاسم ✅');
  };
  const saveWait = () => {
    const w = waitIn === '' ? null : Number(waitIn);
    if (w !== null && !(w >= 0 && w <= 60)) return triggerToast('الانتظار من 0 لـ 60 دقيقة');
    const next = { ...ov }; if (w === null) delete next.waitMin; else next.waitMin = w;
    return commit(next, 'اتحفظ ✅');
  };
  const importEdits = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const o = JSON.parse(await f.text()); const keep = {};
      ['fares', 'minutes', 'names'].forEach(k => { if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) keep[k] = o[k]; });
      ['disabled', 'customStations', 'customRoutes'].forEach(k => { if (Array.isArray(o[k])) keep[k] = o[k]; });
      if (Number.isFinite(Number(o.waitMin))) keep.waitMin = Number(o.waitMin);
      if (!Object.keys(keep).length) throw new Error('empty');
      if (!window.confirm('استبدال كل التعديلات الحالية بالتعديلات اللي في الملف؟')) return;
      await save(keep); triggerToast('اتستورد ✅');
    } catch (err) { triggerToast('الملف مش نسخة تعديلات صالحة'); }
  };

  const orphans = useMemo(() => (raw ? findOrphans(raw, ov) : null), [raw, ov]);
  const exportCurrent = () => download(`tfc-network-${new Date().toISOString().slice(0, 10)}.json`, null, networkText(exportNetwork(raw, ov, namesAr)));
  const onUpload = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    let parsed;
    try { parsed = JSON.parse(await f.text()); } catch { return setPending({ name: f.name, errors: ['الملف مش JSON صالح'], count: 1 }); }
    const v = validateNetwork(parsed);
    if (!v.ok) return setPending({ name: f.name, errors: v.errors, count: v.count });
    const cur = new Set(raw.routes.map(r => r.r)), nxt = new Set(parsed.routes.map(r => r.r));
    setPending({ name: f.name, raw: parsed, stats: v.stats, added: [...nxt].filter(x => !cur.has(x)).length, removed: [...cur].filter(x => !nxt.has(x)).length });
  };
  const doPublish = async () => {
    setBusy(true);
    try { await publishNetwork(pending.raw, ov, note || pending.name); triggerToast('اتنشرت النسخة الجديدة ✅'); setPending(null); setNote(''); }
    catch (e) { console.error(e); triggerToast(e.message && e.message.includes('الضغط') ? e.message : 'تعذر النشر — راجع قواعد Firestore (tareqna_config)'); }
    finally { setBusy(false); }
  };
  const activate = async (h) => { setBusy(true); try { await activateVersion(ov, h); triggerToast('اتفعّلت النسخة ✅'); } catch { triggerToast('تعذر التفعيل'); } finally { setBusy(false); } };
  const backToBuiltin = async () => {
    if (!window.confirm('الرجوع للنسخة المدمجة مع التطبيق (tfc.json)؟ النسخ المنشورة هتفضل في السجل.')) return;
    setBusy(true); try { await resetToBuiltin(ov); triggerToast('رجعنا للنسخة المدمجة ✅'); } catch { triggerToast('تعذر الرجوع'); } finally { setBusy(false); }
  };
  const cleanOrphans = () => {
    const o = orphans, drop = (m, ks) => { const c = { ...(m || {}) }; ks.forEach(k => delete c[k]); return c; };
    const sids = new Set(raw.stations.map(x => x[0])); (ov.customStations || []).forEach(c => sids.add(c.id));
    const customRoutes = (ov.customRoutes || []).map(c => ({ ...c, stops: c.stops.filter(id => sids.has(id)) })).filter(c => c.stops.length >= 2);
    return commit({ fares: drop(ov.fares, o.fares), minutes: drop(ov.minutes, o.minutes), names: drop(ov.names, o.names), disabled: (ov.disabled || []).filter(k => !o.disabled.includes(k)), customRoutes }, 'اتنضفت التعديلات اليتيمة ✅');
  };
  const foldEdits = async () => {
    if (!window.confirm('تصفير الأجور والأوقات والأسماء وخطوطك الجديدة من التعديلات؟ اعمله بس بعد ما تنشر ملف اتصدّر بعد تعديلاتك (هتنزل لك نسخة احتياطية الأول).')) return;
    download(`tfc-edits-backup-${Date.now()}.json`, ov);
    await commit({ fares: {}, minutes: {}, names: {}, customStations: [], customRoutes: [] }, 'اتصفّرت التعديلات المدموجة ✅');
  };

  const dRoutesCount = useMemo(() => {
    if (!draft || !net) return 0;
    const s = new Set(); draft.stops.forEach(id => (net.routesAt.get(id) || []).forEach(r => s.add(r))); return s.size;
  }, [draft, net]);
  const addRes = useMemo(() => (net && addQ.trim().length >= 2 ? searchStations(net, addQ, 8) : []), [net, addQ]);
  const selSt = selStation && net ? net.stations.get(selStation) : null;
  const stRoutes = useMemo(() => (selSt && net ? [...(net.routesAt.get(selSt.id) || [])].map(id => routeList.find(r => r.routeId === id)).filter(Boolean) : []), [selSt, net, routeList]); // eslint-disable-line

  return (
    <div dir="rtl" className="space-y-3">
      {error && <div className="text-xs font-bold text-rose-600">{error}</div>}
      {!net && !error && <div className="flex items-center gap-2 text-xs font-bold opacity-70"><Loader2 size={14} className="animate-spin" /> جاري تحميل الشبكة...</div>}
      {net && (
        <>
          <div className="text-xs font-bold opacity-80 leading-6">
            {net.stations.size} محطة • {routeList.length} خط ({net.patterns.length} اتجاه) • أجرة معرّفة لـ {withFare} خط
            {newPoint && <span className="text-amber-600"> • اضغط على الخريطة لتحديد مكان النقطة الجديدة</span>}
            {draft && <span className="text-amber-600"> • اضغط على نقاط الخريطة بالترتيب لإضافتها للخط</span>}
          </div>
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
            {ready ? <div ref={mapEl} style={{ height: 340 }} /> : <div className="h-40 grid place-items-center text-xs font-bold opacity-60">جاري تحميل الخريطة...</div>}
          </div>

          {selSt && !draft && (
            <div className={card}>
              <div className="flex items-center gap-2"><div className="text-sm font-black flex-1">{stationLabel(selSt)}</div><button type="button" aria-label="إغلاق" onClick={() => setSelStation('')}><X size={15} /></button></div>
              <div className="text-[11px] opacity-60">{selSt.name !== stationLabel(selSt) ? `${selSt.name} • ` : ''}{selSt.lat.toFixed(5)}, {selSt.lng.toFixed(5)}</div>
              <div className="flex gap-1.5"><input className={inp} placeholder="الاسم بالعربي" value={arIn} onChange={e => setArIn(e.target.value)} /><button type="button" className={btn} disabled={busy} onClick={saveName}>حفظ</button></div>
              <div className="text-xs font-bold">الخطوط اللي بتعدّي هنا ({stRoutes.length}):</div>
              <div className="flex flex-wrap gap-1.5">{stRoutes.slice(0, 20).map(r => <button key={r.routeId} type="button" onClick={() => setSelRoute(r.routeId)} className="px-2 py-1 rounded-lg text-[11px] font-black bg-indigo-600/10 text-indigo-600">{r.name}</button>)}{stRoutes.length > 20 && <span className="text-[11px] opacity-60">+{stRoutes.length - 20}</span>}</div>
            </div>
          )}

          {draft ? (
            <div className={card}>
              <div className="text-sm font-black">{draft.id ? 'تعديل خط' : 'خط جديد'}</div>
              <input className={inp} placeholder="اسم الخط (مثال: ميكروباص رمسيس - العاشر)" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
              <div className="grid grid-cols-3 gap-1.5">
                <select className={inp} value={draft.type} onChange={e => setDraft({ ...draft, type: e.target.value })}>{TYPES.map(t => <option key={t}>{t}</option>)}</select>
                <input className={inp} type="number" inputMode="decimal" placeholder="الأجرة (ج)" value={draft.fare} onChange={e => setDraft({ ...draft, fare: e.target.value })} />
                <input className={inp} type="number" inputMode="decimal" placeholder="المدة (د)" value={draft.totalMinutes} onChange={e => setDraft({ ...draft, totalMinutes: e.target.value })} />
              </div>
              <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={draft.twoWay} onChange={e => setDraft({ ...draft, twoWay: e.target.checked })} /> ذهاب وعودة (نفس المحطات بالعكس)</label>
              <div className="relative">
                <div className={`flex items-center gap-1.5 min-h-11 px-3 rounded-xl border bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700`}>
                  <Search size={14} className="text-slate-400" /><input value={addQ} onChange={e => setAddQ(e.target.value)} placeholder="ضيف محطة بالاسم (أو اضغط عليها في الخريطة)" className="flex-1 bg-transparent outline-none text-xs font-bold" />
                </div>
                {addRes.length > 0 && <div className="absolute z-30 inset-x-0 mt-1 rounded-xl border shadow-lg max-h-56 overflow-y-auto bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700">
                  {addRes.map(s => <button key={s.id} type="button" onClick={() => { addStop(s.id); setAddQ(''); }} className="w-full text-start px-3 py-2 text-xs font-bold border-b last:border-0 border-slate-100 dark:border-slate-800">{stationLabel(s)} <span className="opacity-50 font-medium">• {s.lat.toFixed(3)}, {s.lng.toFixed(3)}</span></button>)}
                </div>}
              </div>
              <button type="button" className={`${btn} ${newPoint ? 'bg-amber-500/10 text-amber-600' : ''}`} onClick={() => setNewPoint(v => !v)}><Plus size={13} className="inline" /> نقطة جديدة على الخريطة</button>
              <div className="space-y-1">
                {draft.stops.map((id, i) => (
                  <div key={`${id}-${i}`} className="flex items-center gap-1.5 text-xs font-bold">
                    <span className="w-5 h-5 grid place-items-center rounded-full bg-amber-500 text-white text-[10px] shrink-0">{i + 1}</span>
                    <span className="flex-1 truncate">{label(id)}</span>
                    <button type="button" aria-label="لفوق" disabled={i === 0} onClick={() => setDraft(d => { const s = [...d.stops]; [s[i - 1], s[i]] = [s[i], s[i - 1]]; return { ...d, stops: s }; })} className="px-1.5 disabled:opacity-30">▲</button>
                    <button type="button" aria-label="لتحت" disabled={i === draft.stops.length - 1} onClick={() => setDraft(d => { const s = [...d.stops]; [s[i + 1], s[i]] = [s[i], s[i + 1]]; return { ...d, stops: s }; })} className="px-1.5 disabled:opacity-30">▼</button>
                    <button type="button" aria-label="حذف" onClick={() => setDraft(d => ({ ...d, stops: d.stops.filter((_, j) => j !== i) }))}><X size={14} className="text-rose-500" /></button>
                  </div>
                ))}
              </div>
              <div className="text-[11px] opacity-70 leading-5">الخط بيتربط تلقائياً بكل خط بيعدّي على أي محطة فيه ({dRoutesCount} خط حالياً) وبالمشي لأي محطة قريبة (لحد {net.settings.walkMaxM} م). المدة فاضية = تقدير من المسافة.</div>
              <div className="flex gap-1.5"><button type="button" className={`${btn} bg-indigo-600 text-white border-indigo-600 flex-1`} disabled={busy} onClick={saveDraft}><Check size={13} className="inline" /> حفظ الخط</button><button type="button" className={btn} onClick={() => { setDraft(null); setNewPoint(false); }}>إلغاء</button></div>
            </div>
          ) : (
            <button type="button" className={`${btn} w-full bg-indigo-600 text-white border-indigo-600`} onClick={() => { setDraft({ ...emptyDraft }); setSelStation(''); }}><Plus size={14} className="inline" /> إضافة خط جديد</button>
          )}

          <div className={card}>
            <div className="flex gap-1.5">
              <div className="flex-1 flex items-center gap-1.5 min-h-11 px-3 rounded-xl border bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700">
                <Search size={14} className="text-slate-400" /><input value={q} onChange={e => { setQ(e.target.value); setShown(30); }} placeholder="دوّر على خط (اسم أو محطة بداية/نهاية)" className="flex-1 bg-transparent outline-none text-xs font-bold" />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={onlyNoFare} onChange={e => { setOnlyNoFare(e.target.checked); setShown(30); }} /> الخطوط اللي من غير أجرة بس ({routeList.length - withFare})</label>
            <div className="space-y-1.5">
              {filtered.slice(0, shown).map(r => (
                <div key={r.routeId} className={`rounded-xl border ${selRoute === r.routeId ? 'border-indigo-600' : 'border-slate-200 dark:border-slate-700'} ${r.disabled ? 'opacity-50' : ''}`}>
                  <button type="button" onClick={() => setSelRoute(selRoute === r.routeId ? '' : r.routeId)} className="w-full text-start p-2 space-y-0.5">
                    <div className="text-xs font-black">{r.custom ? '✨ ' : ''}{r.name} {r.disabled ? '(مخفي)' : ''}</div>
                    <div className="text-[11px] opacity-70 font-medium">{label(r.from)} ← {label(r.to)} • {r.stopsCount} محطة</div>
                    <div className="text-[11px] font-bold">{r.fare != null && r.fare !== '' ? `💰 ${r.fare} ج` : '💰 بدون أجرة'} • ⏱ {r.minutes ? `${r.minutes} د` : r.tmpl ? `~${r.tmpl} د (تقديري)` : 'تقدير من المسافة'}</div>
                  </button>
                  {selRoute === r.routeId && (
                    <div className="p-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                      <div className="grid grid-cols-2 gap-1.5">
                        <input className={inp} type="number" inputMode="decimal" placeholder="الأجرة (ج)" value={fareIn} onChange={e => setFareIn(e.target.value)} />
                        <input className={inp} type="number" inputMode="decimal" placeholder="مدة الرحلة كلها (د)" value={minIn} onChange={e => setMinIn(e.target.value)} />
                      </div>
                      <div className="flex gap-1.5 flex-wrap">
                        <button type="button" className={`${btn} bg-indigo-600 text-white border-indigo-600`} disabled={busy} onClick={saveRouteEdit}>حفظ</button>
                        <button type="button" className={btn} disabled={busy} onClick={toggleDisabled}>{r.disabled ? 'إرجاع الخط' : 'إخفاء من التخطيط'}</button>
                        {r.custom && <button type="button" className={btn} onClick={() => { const c = r.c; setDraft({ id: c.id, name: c.name, type: c.type || 'Microbus', fare: c.fare ?? '', totalMinutes: c.totalMinutes ?? '', twoWay: c.twoWay !== false, stops: [...c.stops] }); }}>تعديل المحطات</button>}
                        {r.custom && <button type="button" className={`${btn} text-rose-600`} disabled={busy} onClick={deleteCustom}><Trash2 size={13} className="inline" /> حذف</button>}
                      </div>
                      <div className="text-[11px] opacity-60">الأجرة والمدة بتتطبق على الاتجاهين. المدة فاضية = وقت جدول TfC النموذجي (تقديري).</div>
                    </div>
                  )}
                </div>
              ))}
              {filtered.length > shown && <button type="button" className={`${btn} w-full`} onClick={() => setShown(s => s + 40)}>عرض المزيد ({filtered.length - shown})</button>}
              {!filtered.length && <div className="text-xs font-bold opacity-60">مفيش نتايج</div>}
            </div>
          </div>

          <div className={card}>
            <div className="text-sm font-black">نسخ الشبكة (تحديث واسترداد)</div>
            <div className="text-xs font-bold leading-6">
              الشغالة دلوقتي: {ov.network ? `نسخة منشورة (${fmtDate(ov.network.version)})` : 'النسخة المدمجة مع التطبيق (tfc.json)'} • {net.stations.size} محطة • {routeList.length} خط
              {usingFallback && <div className="text-rose-600">تعذر تحميل النسخة المنشورة فبنستخدم المدمجة مؤقتاً.</div>}
            </div>
            <div className="flex gap-1.5 flex-wrap">
              <button type="button" className={btn} onClick={exportCurrent}>تنزيل الشبكة الحالية (للتعديل)</button>
              <label className={`${btn} inline-flex items-center cursor-pointer`}>رفع شبكة معدلة<input type="file" accept="application/json,.json" className="hidden" onChange={onUpload} /></label>
            </div>
            {pending && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-2 space-y-1.5">
                <div className="text-xs font-black">{pending.name}</div>
                {pending.errors ? (
                  <>
                    <div className="text-xs font-bold text-rose-600">الملف فيه {pending.count} مشكلة (مش هيتنشر):</div>
                    {pending.errors.map((m, i) => <div key={i} className="text-[11px] text-rose-600">• {m}</div>)}
                    <button type="button" className={btn} onClick={() => setPending(null)}>إغلاق</button>
                  </>
                ) : (
                  <>
                    <div className="text-xs font-bold leading-6">{pending.stats.stations} محطة ({pending.stats.withAr} باسم عربي) • {pending.stats.routes} خط • خطوط جديدة {pending.added} • خطوط اتشالت {pending.removed}</div>
                    <input className={inp} placeholder="ملاحظة للنسخة (اختياري)" value={note} onChange={e => setNote(e.target.value)} />
                    <div className="flex gap-1.5"><button type="button" className={`${btn} bg-indigo-600 text-white border-indigo-600 flex-1`} disabled={busy} onClick={doPublish}>{busy ? 'جاري النشر...' : 'نشر النسخة'}</button><button type="button" className={btn} onClick={() => setPending(null)}>إلغاء</button></div>
                    <div className="text-[11px] opacity-60 leading-5">النسخة الحالية بتفضل في السجل وتقدر ترجع لها بضغطة.</div>
                  </>
                )}
              </div>
            )}
            {(ov.history || []).length > 0 && (
              <div className="space-y-1">
                <div className="text-xs font-black">السجل (آخر {(ov.history || []).length} نسخ)</div>
                {(ov.history || []).map(h => (
                  <div key={h.version} className="flex items-center gap-1.5 text-[11px] font-bold">
                    <span className="flex-1">{fmtDate(h.version)} • {h.stations} محطة • {h.routes} خط{h.note ? ` • ${h.note}` : ''}</span>
                    {ov.network && ov.network.version === h.version ? <span className="text-emerald-600">شغالة</span> : <button type="button" className={btn} disabled={busy} onClick={() => activate(h)}>تفعيل</button>}
                  </div>
                ))}
              </div>
            )}
            {ov.network && <button type="button" className={btn} disabled={busy} onClick={backToBuiltin}>الرجوع للنسخة المدمجة</button>}
            {orphans && orphanCount(orphans) > 0 && (
              <div className="rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-400 p-2 space-y-1.5 text-[11px] font-bold leading-5">
                فيه {orphanCount(orphans)} تعديل بيشاور على خطوط أو محطات مبقتش موجودة في الشبكة دي
                ({orphans.fares.length + orphans.minutes.length} أجرة/وقت، {orphans.names.length} اسم، {orphans.disabled.length} إخفاء، {orphans.routes.length} خط مخصص ناقص محطات).
                <div><button type="button" className={btn} disabled={busy} onClick={cleanOrphans}>تنظيف</button></div>
              </div>
            )}
            <details>
              <summary className="text-[11px] font-bold opacity-70 cursor-pointer">بعد ما تنشر ملف اتصدّر بعد تعديلاتك</summary>
              <div className="pt-1.5 space-y-1.5"><div className="text-[11px] opacity-70 leading-5">التصدير بيدمج الأجور والأوقات والأسماء العربي وخطوطك الجديدة جوه الملف. بعد نشره تقدر تصفّر التعديلات المدموجة (الإخفاء والانتظار بيفضلوا).</div><button type="button" className={btn} disabled={busy} onClick={foldEdits}>تصفير التعديلات المدموجة</button></div>
            </details>
          </div>

          <details className={card}>
            <summary className="text-sm font-black cursor-pointer">إعدادات ونسخة التعديلات</summary>
            <div className="space-y-2 pt-2">
              <div className="flex gap-1.5 items-center"><span className="text-xs font-bold shrink-0">الانتظار لكل ركوبة (د):</span><input className={inp} type="number" inputMode="decimal" placeholder={String(net.settings.waitMin)} value={waitIn} onChange={e => setWaitIn(e.target.value)} /><button type="button" className={btn} disabled={busy} onClick={saveWait}>حفظ</button></div>
              <div className="flex gap-1.5 flex-wrap">
                <button type="button" className={btn} onClick={() => download(`tfc-edits-${Date.now()}.json`, ov)}>تنزيل نسخة من تعديلاتي</button>
                <label className={`${btn} inline-flex items-center cursor-pointer`}>استرداد تعديلات من ملف<input type="file" accept="application/json,.json" className="hidden" onChange={importEdits} /></label>
              </div>
              <div className="text-[11px] opacity-60 leading-5">الداتا الأصلية في public/tfc.json. تعديلاتك (أجور وأوقات وخطوط جديدة وأسماء عربي) متخزنة لوحدها في وثيقة واحدة فمفيش قراءات كتير.</div>
            </div>
          </details>
        </>
      )}
    </div>
  );
};
export default TfcAdmin;
