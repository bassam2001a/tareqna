import React, { useEffect, useMemo, useState } from 'react';
import { MapPin, X, Clock, Car } from 'lucide-react';
import { ALL_PLACES_COORDS } from '../utils/helpers';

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
const NearbyRequestPopup = ({ user, realTrips = [], onOffer }) => {
  const [pos, setPos] = useState(null);
  const [rej, setRej] = useState(load);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(i); }, []);
  useEffect(() => {
    if (!navigator.geolocation) return undefined;
    const id = navigator.geolocation.watchPosition(p => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }), () => {}, { enableHighAccuracy: false, maximumAge: 60000, timeout: 20000 });
    return () => navigator.geolocation.clearWatch(id);
  }, []);
  const hit = useMemo(() => {
    if (!pos) return null;
    const list = (realTrips || []).filter(t => t && t.type === 'request' && t.category === 'travel' && t.userId !== user?.uid && t.status === 'open' && ms(t) > 0 && now - ms(t) <= WINDOW_MS && !((rej[t.id]?.n || 0) >= 2) && now - (rej[t.id]?.at || 0) >= REPEAT_MS)
      .map(t => { const s = startOf(t); return s ? { t, d: km(pos, s) } : null; })
      .filter(x => x && x.d <= RADIUS_KM).sort((a, b) => ms(b.t) - ms(a.t));
    return list[0] || null;
  }, [pos, realTrips, rej, user, now]);
  if (!hit) return null;
  const { t, d } = hit;
  const done = (final) => { const n = { ...rej, [t.id]: { n: final ? 2 : (rej[t.id]?.n || 0) + 1, at: Date.now() } }; setRej(n); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch (e) { /* ignore */ } };
  return (
    <div dir="rtl" className="fixed inset-x-0 bottom-24 z-[300] px-4 flex justify-center pointer-events-none">
      <div className="pointer-events-auto w-full max-w-md rounded-3xl bg-[#0b2a22] text-white p-4 shadow-2xl">
        <div className="flex items-center justify-between mb-2">
          <button aria-label="تجاهل" onClick={() => done()} className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"><X size={15} /></button>
          <span className="text-xs font-black text-emerald-300 flex items-center gap-1"><MapPin size={13} /> راكب قريب منك · {d < 1 ? `${Math.round(d * 1000)} م` : `${d.toFixed(1)} كم`}</span>
        </div>
        <p className="font-black text-lg text-right truncate">{t.from} ← {t.to}</p>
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
