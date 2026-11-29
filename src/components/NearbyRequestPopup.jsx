import React, { useEffect, useMemo, useState } from 'react';
import { MapPin, X, Clock, Car } from 'lucide-react';
import { ALL_PLACES_COORDS } from '../utils/helpers';
import { normalizeArabic } from '../App';
import TripRouteMap from './TripRouteMap';
import MultiRequestsList from './MultiRequestsList';

const RADIUS_KM = 5;
const WINDOW_MS = 5 * 60000; // مرحلة الكارت المنبثق
const REPEAT_MS = 60000; // يتكرر كل دقيقة لحد ما السواق يرفض مرتين
const KEY = 'tq_req_rej';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
const km = (a, b) => {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};
const ms = (t) => (t?.createdAt?.toMillis ? t.createdAt.toMillis() : Number(t?.createdAt) || 0);
const startOf = (t) => {
  if (Number.isFinite(t?.fromLat) && Number.isFinite(t?.fromLng)) return { lat: t.fromLat, lng: t.fromLng };
  const c = ALL_PLACES_COORDS && ALL_PLACES_COORDS[t?.from];
  return c ? { lat: Number(c.lat ?? c[0]), lng: Number(c.lng ?? c[1]) } : null;
};

// كارت منبثق للسواق (زي أوبر): بيظهر لو فيه طلب راكب جديد في حدود 5 كم من موقعه الحالي. التجاهل بيخلي الطلب كارت عادي في "ركاب محتاجين رحلة".
const am = (a, b) => { if (!a || !b) return false; const x = normalizeArabic(a), y = normalizeArabic(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };
const NearbyRequestPopup = ({ user, realTrips = [], onOffer, userAreas = [] }) => {
  const [pos, setPos] = useState(null);
  const [rej, setRej] = useState(load);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  useEffect(() => {
    if (!navigator.geolocation) return undefined;
    const id = navigator.geolocation.watchPosition(p => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }), () => {}, { enableHighAccuracy: false, maximumAge: 60000, timeout: 20000 });
    return () => navigator.geolocation.clearWatch(id);
  }, []);
  const list = useMemo(() => {
    // الأساس: المسافة (5 كم) لو الموقع متاح. من غير إذن موقع أو لو بدايه الطلب مالهاش إحداثيات: المنطقة المفضلة للسواق.
    return (realTrips || []).filter(t => t && t.type === 'request' && t.category === 'travel' && t.userId !== user?.uid && t.status === 'open' && ms(t) > 0 && now - ms(t) <= WINDOW_MS && !((rej[t.id]?.n || 0) >= 2) && now - (rej[t.id]?.at || 0) >= REPEAT_MS)
      .map(t => {
        const s = startOf(t);
        if (pos && s) { const d = km(pos, s); if (d <= RADIUS_KM) return { t, d }; }
        if (Array.isArray(userAreas) && userAreas.length && userAreas.some(a => am(t.from, a))) return { t, d: null };
        return null;
      })
      .filter(Boolean).sort((a, b) => {
        const da = a.d == null ? Infinity : a.d, db = b.d == null ? Infinity : b.d;
        if (da !== db) return da - db;
        return ms(b.t) - ms(a.t);
      });
  }, [pos, realTrips, rej, user, now, userAreas]);
  const doneFor = (tr, final) => {
    try { setTimeout(() => window.dispatchEvent(new Event('tq-rej')), 0); } catch (e) { /* ignore */ } const n = { ...rej, [tr.id]: { n: final ? 2 : (rej[tr.id]?.n || 0) + 1, at: Date.now() } }; setRej(n); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch (e) { /* ignore */ } };
  // أكتر من طلب: الافتراضي نمط إن درايف (قايمة كروت تحت الخريطة). نمط أوبر (شاشة كاملة واحد واحد) متاح بعلم tq_multi_v = 'uber'.
  if (list.length > 1) {
    let mv = 'indrive';
    try { mv = localStorage.getItem('tq_multi_v') || 'indrive'; } catch (e) { /* ignore */ }
    if (mv !== 'uber') return <MultiRequestsList list={list} pos={pos} onOffer={(tr, neg) => { doneFor(tr, true); onOffer(tr, neg); }} onDismiss={(tr) => doneFor(tr)} />;
  }
  if (list.length === 0) return null;
  const hit = list[0];
  const queue = list.length - 1; // الطلبات المنتظرة بعد الأقرب (نمط أوبر)
  const { t, d } = hit;
  const done = (final) => doneFor(t, final);
  let variant = '';
  try { variant = localStorage.getItem('tq_popup_v') || '1'; } catch (e) { /* ignore */ }
  const left = Math.max(0, WINDOW_MS - (now - ms(t)));
  const mm = Math.floor(left / 60000), ss = String(Math.floor((left % 60000) / 1000)).padStart(2, '0');
  const where = d == null ? 'في منطقتك' : d < 1 ? `${Math.round(d * 1000)} م منك` : `${d.toFixed(1)} كم منك`;
  const price = t.cost ? `${t.cost} ج.م` : 'السعر مفتوح';
  if (variant === '1') return (
    <div dir="rtl" className="fixed inset-0 z-[300] bg-slate-50 flex flex-col">
      <div className="relative">
        <TripRouteMap trip={t} heightClass="h-[46vh]" />
        <button aria-label="تجاهل" onClick={() => done()} className="absolute top-4 left-4 z-[500] w-10 h-10 rounded-full bg-white shadow-lg flex items-center justify-center"><X size={18} /></button>
        <div className="absolute top-4 right-4 z-[500] bg-white shadow-lg rounded-full px-3 h-10 flex items-center gap-2 text-sm font-black text-emerald-700"><Clock size={15} />{mm}:{ss}</div>
        {queue > 0 && <div className="absolute top-16 left-1/2 -translate-x-1/2 z-[500] bg-slate-900/90 text-white shadow-lg rounded-full px-4 h-9 flex items-center gap-1.5 text-xs font-black whitespace-nowrap">+{queue} {queue === 1 ? 'طلب' : 'طلبات'} في الانتظار</div>}
      </div>
      <div className="flex-1 -mt-5 relative z-[600] rounded-t-3xl bg-white shadow-2xl px-5 pt-5 pb-6 flex flex-col">
        <div className="flex items-center justify-between mb-3">
          <span className="text-3xl font-black text-emerald-600">{price}</span>
          <span className="text-xs font-black bg-emerald-50 text-emerald-700 rounded-full px-3 py-1.5 flex items-center gap-1"><MapPin size={13} />{where}</span>
        </div>
        <div className="space-y-2 text-right border-r-4 border-emerald-500 pr-3">
          <p className="font-black text-base text-slate-900 truncate"><span className="text-[11px] font-bold text-emerald-600 ml-2">من</span>{t.from}</p>
          <p className="font-black text-base text-slate-900 truncate"><span className="text-[11px] font-bold text-orange-500 ml-2">إلى</span>{t.to}</p>
        </div>
        <p className="text-xs font-bold text-slate-500 text-right mt-2 flex items-center gap-3"><span className="flex items-center gap-1"><Clock size={12} />{t.time}</span><span>{t.userName}</span></p>
        <div className="mt-auto space-y-2">
          <button onClick={() => { done(true); onOffer(t); }} className="w-full h-14 rounded-2xl bg-emerald-500 text-white font-black text-lg flex items-center justify-center gap-2"><Car size={20} /> اعرض توصيلة</button>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => { done(true); onOffer(t, true); }} className="h-11 rounded-xl border border-amber-400 text-amber-600 font-black text-sm">اقترح سعر تاني</button>
            <button onClick={() => done()} className="h-11 rounded-xl bg-slate-100 text-slate-600 font-black text-sm">تجاهل</button>
          </div>
        </div>
      </div>
    </div>
  );
  if (variant === '2') return (
    <div dir="rtl" className="fixed inset-x-0 top-3 z-[300] px-3 flex justify-center pointer-events-none">
      <div className="pointer-events-auto w-full max-w-md rounded-2xl bg-white shadow-2xl border border-emerald-100 overflow-hidden">
        <div className="h-1 bg-emerald-100"><div className="h-full bg-emerald-500" style={{ width: `${(left / WINDOW_MS) * 100}%` }} /></div>
        <div className="p-3 flex gap-3">
          <div className="w-28 shrink-0 rounded-xl overflow-hidden"><TripRouteMap trip={t} heightClass="h-28" /></div>
          <div className="flex-1 min-w-0 text-right">
            <div className="flex items-center justify-between">
              <button aria-label="تجاهل" onClick={() => done()} className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center"><X size={12} /></button>
              <span className="text-lg font-black text-emerald-600">{price}</span>
            </div>
            <p className="font-black text-sm text-slate-900 truncate mt-1"><span className="text-[10px] font-bold text-emerald-600 ml-1">من</span>{t.from}</p>
            <p className="font-black text-sm text-slate-900 truncate"><span className="text-[10px] font-bold text-orange-500 ml-1">إلى</span>{t.to}</p>
            <p className="text-[11px] font-bold text-slate-500 mt-1 flex items-center gap-2"><span className="flex items-center gap-1"><Clock size={11} />{t.time}</span><span>{where}</span></p>
          </div>
        </div>
        <div className="px-3 pb-3 flex gap-2">
          <button onClick={() => { done(true); onOffer(t); }} className="flex-1 h-10 rounded-xl bg-emerald-500 text-white font-black text-sm flex items-center justify-center gap-1"><Car size={14} /> اعرض توصيلة</button>
          <button onClick={() => { done(true); onOffer(t, true); }} className="h-10 px-3 rounded-xl border border-amber-400 text-amber-600 font-black text-xs">اقترح سعر</button>
          <button onClick={() => done()} className="h-10 px-3 rounded-xl bg-slate-100 text-slate-600 font-black text-xs">تجاهل</button>
        </div>
      </div>
    </div>
  );
  return (
    <div dir="rtl" className="fixed inset-x-0 bottom-24 z-[300] px-4 flex justify-center pointer-events-none">
      <div className="pointer-events-auto w-full max-w-md rounded-3xl bg-[#0b2a22] text-white p-4 shadow-2xl">
        <div className="flex items-center justify-between mb-2">
          <button aria-label="تجاهل" onClick={() => done()} className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"><X size={15} /></button>
          <span className="text-xs font-black text-emerald-300 flex items-center gap-1"><MapPin size={13} /> راكب قريب منك · {d == null ? 'في منطقتك' : d < 1 ? `${Math.round(d * 1000)} م` : `${d.toFixed(1)} كم`}</span>
        </div>
        <div className="mb-2"><TripRouteMap trip={t} isDarkMode heightClass="h-28" /></div>
        <div className="space-y-1 text-right">
          <p className="font-black text-sm truncate"><span className="text-[10px] font-bold text-emerald-300 ml-1">من</span>{t.from}</p>
          <p className="font-black text-sm truncate"><span className="text-[10px] font-bold text-orange-300 ml-1">إلى</span>{t.to}</p>
        </div>
        <p className="text-xs font-bold text-slate-300 text-right mt-0.5 flex items-center justify-end gap-2"><span>{t.cost ? `${t.cost} ج.م` : 'السعر مفتوح'}</span><span className="flex items-center gap-1"><Clock size={12} />{t.time}</span><span>{t.userName}</span></p>
        <div className="grid grid-cols-2 gap-2 mt-3">
          <button onClick={() => done()} className="h-11 rounded-xl bg-white/10 font-black text-sm">تجاهل</button>
          <button onClick={() => { done(true); onOffer(t); }} className="h-11 rounded-xl bg-emerald-500 font-black text-sm flex items-center justify-center gap-1.5"><Car size={15} /> اعرض توصيلة</button>
        </div>
        <button onClick={() => { done(true); onOffer(t, true); }} className="w-full mt-2 h-10 rounded-xl border border-amber-400/50 text-amber-300 font-black text-xs">اقترح سعر تاني</button>
      </div>
    </div>
  );
};
export default NearbyRequestPopup;
