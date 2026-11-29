import React, { useState, useEffect, useRef } from 'react';
import { MapPin, Loader2, X, BusFront, ChevronDown } from 'lucide-react';
import { useTfc } from '../utils/tfcStore';
import { distM, stationLabel } from '../utils/tfc';
import { loadLeaflet } from './TripRouteMap';

// محطات قريبة من موقعك من شبكة TfC: قائمة + خريطة، وبالضغط على المحطة تظهر خطوطها
const TfcNearby = ({ triggerToast }) => {
  const { net } = useTfc();
  const [pos, setPos] = useState(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);
  const [list, setList] = useState([]);
  const mapEl = useRef(null);
  const mapObj = useRef(null);

  const locate = () => {
    if (!navigator.geolocation) return triggerToast && triggerToast('الموقع مش مدعوم في المتصفح');
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setPos({ lat: p.coords.latitude, lng: p.coords.longitude }); setBusy(false); },
      () => { triggerToast && triggerToast('تعذر تحديد موقعك'); setBusy(false); },
      { enableHighAccuracy: true, timeout: 10000 });
  };

  useEffect(() => {
    if (!net || !pos) return;
    const arr = [];
    for (const id of net.routesAt.keys()) {
      const s = net.stations.get(id), d = distM(pos, s);
      if (d <= 1500) arr.push({ s, d: Math.round(d) });
    }
    arr.sort((a, b) => a.d - b.d);
    // نشيل التكرار (نفس الاسم على بعد أقل من 60 م)
    const out = [];
    arr.forEach(x => { if (!out.some(o => stationLabel(o.s) === stationLabel(x.s) && Math.abs(o.d - x.d) < 60)) out.push(x); });
    setList(out.slice(0, 12));
  }, [net, pos]);

  useEffect(() => {
    if (!pos || !list.length || !mapEl.current) return undefined;
    let dead = false;
    loadLeaflet().then(L => {
      if (dead || !mapEl.current) return;
      if (mapObj.current) { mapObj.current.remove(); mapObj.current = null; }
      const m = L.map(mapEl.current, { zoomControl: false, attributionControl: true }).setView([pos.lat, pos.lng], 15);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
      L.circleMarker([pos.lat, pos.lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#2563eb', fillOpacity: 1 }).addTo(m).bindTooltip('موقعك');
      list.forEach(x => L.circleMarker([x.s.lat, x.s.lng], { radius: 6, color: '#fff', weight: 2, fillColor: '#0b6b52', fillOpacity: 1 }).addTo(m).bindTooltip(stationLabel(x.s)).on('click', () => setOpen(x.s.id)));
      mapObj.current = m;
    }).catch(() => {});
    return () => { dead = true; if (mapObj.current) { mapObj.current.remove(); mapObj.current = null; } };
  }, [pos, list]);

  const routesOf = (id) => {
    const seen = new Map();
    net.patterns.forEach(p => {
      const i = p.stops.indexOf(id);
      if (i < 0 || i === p.stops.length - 1 || seen.has(p.id)) return;
      seen.set(p.id, { name: p.name, fare: p.fare, to: stationLabel(net.stations.get(p.stops[p.stops.length - 1])) });
    });
    return [...seen.values()].slice(0, 12);
  };

  return (
    <div dir="rtl" className="col-span-1 md:col-span-2 lg:col-span-3 rounded-2xl border shadow-sm p-3 space-y-2 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100">
      <div className="flex items-center gap-2 text-sm font-black"><MapPin size={16} className="text-emerald-700" /> محطات قريبة منك
        <button type="button" onClick={locate} disabled={!net || busy} className="ms-auto px-3 min-h-9 rounded-xl bg-[#0b6b52] text-white text-xs font-black disabled:opacity-50">
          {busy ? <Loader2 size={14} className="animate-spin" /> : pos ? 'تحديث' : 'حدد موقعي'}
        </button>
      </div>
      {!pos && <p className="text-xs font-bold opacity-70">اضغط "حدد موقعي" عشان تشوف أقرب محطات وخطوطها على الخريطة.</p>}
      {pos && <div ref={mapEl} className="h-52 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700" />}
      {pos && net && list.length === 0 && <p className="text-xs font-bold text-amber-600">مفيش محطات في الداتا حوالين موقعك (لحد 1.5 كم).</p>}
      {list.map(({ s, d }) => (
        <div key={s.id} className="rounded-xl border border-slate-200 dark:border-slate-700">
          <button type="button" onClick={() => setOpen(open === s.id ? null : s.id)} className="w-full flex items-center gap-2 p-2.5 text-start">
            <BusFront size={15} className="text-emerald-700 shrink-0" />
            <span className="flex-1 text-xs font-black truncate">{stationLabel(s)}</span>
            <span className="text-[11px] font-bold opacity-60 shrink-0">{d < 1000 ? `${d} م` : `${(d / 1000).toFixed(1)} كم`}</span>
            <ChevronDown size={14} className={`transition-transform ${open === s.id ? 'rotate-180' : ''}`} />
          </button>
          {open === s.id && (
            <div className="px-3 pb-3 pt-1 space-y-1.5 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center"><span className="text-[11px] font-black opacity-60">الخطوط اللي بتعدي هنا</span><button type="button" aria-label="إغلاق" onClick={() => setOpen(null)} className="ms-auto"><X size={13} /></button></div>
              {routesOf(s.id).map((r, i) => (
                <div key={i} className="text-xs font-bold leading-6">{r.name} <span className="opacity-60 font-medium">← {r.to}{r.fare !== null ? ` • ${r.fare} ج` : ''}</span></div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
export default TfcNearby;
