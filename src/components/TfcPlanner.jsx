import React, { useState, useMemo } from 'react';
import { Route, ArrowLeftRight, Search, X, Loader2, BusFront, MapPin, ChevronDown } from 'lucide-react';
import { useTfc } from '../utils/tfcStore';
import { planTrips, searchStations, nearestStation, stationLabel } from '../utils/tfc';

const inputCls = 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white';

const Picker = ({ net, placeholder, value, onChange, onGps }) => {
  const [q, setQ] = useState('');
  const res = useMemo(() => (q.trim().length >= 2 ? searchStations(net, q, 10) : []), [net, q]);
  const st = value ? net.stations.get(value) : null;
  if (st) return (
    <div className={`flex items-center gap-1.5 min-h-11 px-3 rounded-xl border text-xs font-black ${inputCls}`}>
      <MapPin size={14} className="text-indigo-600 shrink-0" />
      <span className="flex-1 truncate">{stationLabel(st)}</span>
      <button type="button" aria-label="مسح" onClick={() => { onChange(''); setQ(''); }}><X size={14} className="text-slate-400" /></button>
    </div>
  );
  return (
    <div className="relative">
      <div className={`flex items-center gap-1.5 min-h-11 px-3 rounded-xl border ${inputCls}`}>
        <Search size={14} className="text-slate-400 shrink-0" />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} className="flex-1 bg-transparent outline-none text-xs font-bold" />
        {onGps && <button type="button" onClick={onGps} className="text-[11px] font-black text-indigo-600 shrink-0">أقرب محطة ليا</button>}
      </div>
      {res.length > 0 && (
        <div className="absolute z-30 inset-x-0 mt-1 rounded-xl border shadow-lg max-h-64 overflow-y-auto bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700">
          {res.map(s => (
            <button key={s.id} type="button" onClick={() => { onChange(s.id); setQ(''); }}
              className="w-full text-start px-3 py-2 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 border-b last:border-0 border-slate-100 dark:border-slate-800">
              {stationLabel(s)} <span className="opacity-50 font-medium">• {s.lat.toFixed(3)}, {s.lng.toFixed(3)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const fareText = (o) => (o.unknownFareLegs === 0 ? `${o.totalFare} ج`
  : o.totalFare > 0 ? `${o.totalFare}+ ج (${o.unknownFareLegs} ركوبة سعرها غير معروف)` : 'السعر غير معروف');

const TfcPlanner = ({ triggerToast }) => {
  const { net, error } = useTfc();
  const [open, setOpen] = useState(true);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [openIdx, setOpenIdx] = useState(0);
  const [locating, setLocating] = useState(false);

  const options = useMemo(() => (net && from && to ? planTrips(net, from, to) : null), [net, from, to]);
  const name = (id) => stationLabel(net.stations.get(id));

  const gps = () => {
    if (!navigator.geolocation) return triggerToast && triggerToast('الموقع مش مدعوم في المتصفح');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { const n = nearestStation(net, p.coords.latitude, p.coords.longitude); if (n) { setFrom(n.station.id); triggerToast && triggerToast(`أقرب محطة: ${stationLabel(n.station)} (${n.meters} م)`); } setLocating(false); },
      () => { triggerToast && triggerToast('تعذر تحديد موقعك'); setLocating(false); },
      { enableHighAccuracy: true, timeout: 10000 });
  };

  return (
    <div dir="rtl" className="col-span-1 md:col-span-2 lg:col-span-3 rounded-2xl border shadow-sm p-3 space-y-2 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100">
      <button type="button" onClick={() => setOpen(v => !v)} className="w-full flex items-center gap-2 text-sm font-black">
        <Route size={16} className="text-indigo-600" /> خطط رحلتك بخطوط المواصلات
        <ChevronDown size={16} className={`ms-auto transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-2">
          {error && <div className="text-xs font-bold text-rose-600">{error}</div>}
          {!net && !error && <div className="flex items-center gap-2 text-xs font-bold opacity-70"><Loader2 size={14} className="animate-spin" /> جاري تحميل الشبكة...</div>}
          {net && (
            <>
              <Picker net={net} placeholder="من (اكتب اسم المحطة)" value={from} onChange={setFrom} onGps={locating ? null : gps} />
              <div className="flex justify-center">
                <button type="button" aria-label="عكس" onClick={() => { setFrom(to); setTo(from); }} className="min-h-11 min-w-11 grid place-items-center rounded-xl border border-slate-200 dark:border-slate-700"><ArrowLeftRight size={15} className="rotate-90" /></button>
              </div>
              <Picker net={net} placeholder="إلى (اكتب اسم المحطة)" value={to} onChange={setTo} />
              {options && !options.length && (
                <div className="text-xs font-bold text-amber-600 leading-6">مفيش مسار بين المحطتين بالخطوط الحالية (لحد {net.settings.maxRides} ركوبات). جرّب محطة قريبة أو اطلب من الأدمن يضيف خط.</div>
              )}
              {options && options.map((o, i) => (
                <div key={i} className="rounded-xl border border-slate-200 dark:border-slate-700">
                  <button type="button" onClick={() => setOpenIdx(openIdx === i ? -1 : i)} className="w-full text-start p-2.5 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap text-xs font-black">
                      <span>⏱ {o.estimated ? '~' : ''}{o.totalMinutes} د</span><span>•</span>
                      <span className="text-emerald-600">💰 {fareText(o)}</span><span>•</span>
                      <span>{o.transfers === 0 ? 'من غير تحويل' : `${o.transfers} تحويل`}</span>
                      {o.fastest && <span className="px-1.5 py-0.5 rounded-full bg-indigo-600/10 text-indigo-600">أسرع</span>}
                      {o.fewest && <span className="px-1.5 py-0.5 rounded-full bg-sky-600/10 text-sky-600">أقل تحويلات</span>}
                      {o.cheapest && <span className="px-1.5 py-0.5 rounded-full bg-emerald-600/10 text-emerald-600">أرخص</span>}
                    </div>
                  </button>
                  {openIdx === i && (
                    <div className="px-2.5 pb-2.5 space-y-2 border-t border-slate-100 dark:border-slate-800 pt-2">
                      {o.legs.map((l, j) => l.type === 'walk' ? (
                        <div key={j} className="text-xs font-bold">🚶 امشي ~{l.meters} م ({l.minutes} د) من {name(l.fromId)} إلى {name(l.toId)}</div>
                      ) : (
                        <div key={j} className="text-xs font-bold leading-6">
                          <div><BusFront size={13} className="inline text-indigo-600" /> {l.name}{l.custom ? ' ✨' : ''}: من {name(l.boardId)} إلى {name(l.alightId)}</div>
                          <div className="opacity-70 font-medium">{l.hops} محطة • {l.minutesEstimated ? '~' : ''}{Math.round(l.minutes)} د{l.minutesEstimated ? ' (تقديري)' : ''} • {l.fare === null ? 'سعر غير معروف' : `${l.fare} ج`}</div>
                        </div>
                      ))}
                      <div className="text-[11px] opacity-60">الزمن شامل انتظار تقريبي {net.settings.waitMin} د لكل ركوبة. الأوقات من جدول TfC النموذجي إلا لو الأدمن ظبطها.</div>
                    </div>
                  )}
                </div>
              ))}
              <div className="text-[10px] opacity-50">بيانات المحطات والخطوط: Transport for Cairo (TfC) GTFS 2025، CC BY 4.0</div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
export default TfcPlanner;
