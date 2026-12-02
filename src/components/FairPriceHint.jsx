import { useEffect, useState } from 'react';
import { roadKm, fairSeatPrice, judgePrice } from '../utils/fairPrice';

// في فورم إضافة الرحلة: تقسيم التكلفة المقترح للكرسي حسب المسافة وعدد الكراسي
export default function FairPriceHint({ trip, onUse }) {
  const [km, setKm] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!trip.from || !trip.to || trip.category !== 'travel') { setKm(null); return undefined; }
    let dead = false; setBusy(true);
    const t = setTimeout(() => { roadKm(trip.from, trip.fromDetails, trip.to, trip.toDetails).then(v => { if (!dead) { setKm(v); setBusy(false); } }).catch(() => { if (!dead) setBusy(false); }); }, 500);
    return () => { dead = true; clearTimeout(t); };
  }, [trip.from, trip.fromDetails, trip.to, trip.toDetails, trip.category]);
  if (trip.category !== 'travel' || !trip.from || !trip.to) return null;
  const f = km ? fairSeatPrice(km, trip.seats) : null;
  if (!f) return busy ? <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-xs font-bold text-slate-500 text-right">بنحسب تقسيم تكلفة المشوار...</div> : null;
  const j = judgePrice(trip.cost, f);
  const tone = j ? (j.tone === 'ok' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400') : '';
  return (
    <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-900/20 p-3 text-right">
      <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">تقسيم التكلفة المقترح للكرسي</p>
      <div className="flex items-center justify-between gap-2 mt-1">
        <span className="text-2xl font-black text-emerald-800 dark:text-emerald-200">{f.fair} <span className="text-xs font-bold">ج</span></span>
        {Number(trip.cost) !== f.fair && <button type="button" onClick={() => onUse(f.fair)} className="h-9 px-4 rounded-xl bg-emerald-600 text-white text-xs font-black">استخدمه</button>}
      </div>
      <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">المشوار حوالي {f.km} كم، تكلفته التقريبية {f.total} ج (بنزين واستهلاك)، متقسمة على {f.people} أفراد بالسواق. المعقول من {f.low} لـ {f.high} ج.</p>
      {j && <p className={`text-xs font-black mt-1 ${tone}`}>سعرك الحالي: {j.text}</p>}
    </div>
  );
}
