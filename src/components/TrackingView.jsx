import React, { useEffect, useRef, useState } from 'react';
import { doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { X, ChevronRight, Share2, Car, Loader2, MapPinOff, Clock, Siren, ShieldCheck, Phone } from 'lucide-react';
import { db, APP_COLLECTION_NAME } from '../firebase';
import { ensureSoftTiles } from './TripRouteMap';

const useLeaflet = () => {
  const [ready, setReady] = useState(Boolean(typeof window !== 'undefined' && window.L));
  useEffect(() => {
    if (window.L) { setReady(true); return undefined; }
    if (!document.getElementById('leaflet-css-cdn')) {
      const link = document.createElement('link');
      link.id = 'leaflet-css-cdn'; link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }
    if (!document.getElementById('leaflet-js-cdn')) {
      const s = document.createElement('script');
      s.id = 'leaflet-js-cdn'; s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.async = true;
      document.body.appendChild(s);
    }
    const poll = setInterval(() => { if (window.L) { setReady(true); clearInterval(poll); } }, 300);
    return () => clearInterval(poll);
  }, []);
  return ready;
};

// السواق (صاحب الرحلة) بينشر موقعه على مستند رحلته كل ~20 ثانية، والتطبيق مفتوح وبس أثناء الرحلة النشطة
export const useLivePublisher = (enabled, tripId) => {
  useEffect(() => {
    if (!enabled || !tripId || tripId === 'system' || !navigator.geolocation) return undefined;
    let last = 0;
    const id = navigator.geolocation.watchPosition((pos) => {
      const now = Date.now();
      if (now - last < 20000) return;
      last = now;
      updateDoc(doc(db, APP_COLLECTION_NAME, tripId), {
        liveLoc: { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy || 0), ts: now },
      }).catch(() => {});
    }, () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled, tripId]);
};

const statusLabel = { accepted: 'تم القبول، بانتظار التحرك', moving: 'الكابتن في الطريق', arrived: 'الكابتن وصل', in_progress_trip: 'الرحلة جارية' };

export default function TrackingView({ data, isActualDriver, onClose, onShare, onCancel, canCancel }) {
  const ready = useLeaflet();
  const mapEl = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const [loc, setLoc] = useState(null);
  const [, tick] = useState(0);
  const [sos, setSos] = useState(false);
  const ecs = (() => { try { return JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith('tareqna_ec_')) || 'x') || '[]'); } catch { return []; } })();

  useEffect(() => {
    if (!data?.tripId || data.tripId === 'system') return undefined;
    return onSnapshot(doc(db, APP_COLLECTION_NAME, data.tripId), (snap) => setLoc(snap.exists() ? snap.data().liveLoc || null : null), () => {});
  }, [data?.tripId]);

  useEffect(() => { const i = setInterval(() => tick(n => n + 1), 15000); return () => clearInterval(i); }, []);

  useEffect(() => {
    if (!ready || !mapEl.current || map.current) return undefined;
    const L = window.L;
    map.current = L.map(mapEl.current, { zoomControl: false, attributionControl: true }).setView([30.0444, 31.2357], 12);
    ensureSoftTiles(); L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'tq-soft-tiles', attribution: '&copy; OpenStreetMap' }).addTo(map.current);
    return () => { map.current && map.current.remove(); map.current = null; marker.current = null; };
  }, [ready]);

  useEffect(() => {
    if (!ready || !map.current || !loc) return;
    const L = window.L;
    const pos = [loc.lat, loc.lng];
    const icon = L.divIcon({ className: '', html: '<div style="width:22px;height:22px;border-radius:50%;background:#059669;border:4px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4)"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });
    if (!marker.current) marker.current = L.marker(pos, { icon }).addTo(map.current); else marker.current.setLatLng(pos);
    map.current.setView(pos, Math.max(map.current.getZoom(), 15));
  }, [ready, loc]);

  const ageSec = loc?.ts ? Math.max(0, Math.round((Date.now() - loc.ts) / 1000)) : null;
  const fresh = ageSec !== null && ageSec < 120;
  const ageText = ageSec === null ? '' : ageSec < 60 ? 'من لحظات' : `من ${Math.round(ageSec / 60)} دقيقة`;
  const firstName = (data?.otherPersonName || 'الكابتن').split(' ')[0];

  return (
    <div dir="rtl" className="fixed inset-0 z-[450] bg-slate-100 flex flex-col">
      <div className="relative flex-1">
        <div ref={mapEl} className="absolute inset-0" />
        {!ready && <div className="absolute inset-0 flex items-center justify-center bg-slate-100"><Loader2 className="animate-spin text-emerald-600" /></div>}
        <button onClick={onClose} aria-label="رجوع" className="absolute top-4 right-4 z-[500] w-11 h-11 rounded-2xl bg-white shadow-lg flex items-center justify-center"><ChevronRight size={20} /></button>
        <div className="absolute top-[72px] inset-x-4 z-[500] rounded-2xl bg-white shadow-lg p-3 flex items-center gap-3">
          <span className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0"><Car size={19} /></span>
          <span className="flex-1 min-w-0 text-right">
            <span className="block font-black truncate">{statusLabel[data?.requestStatus] || 'جاري التتبع'}</span>
            <span className="block text-xs font-bold text-slate-500 truncate">{data?.otherPersonName}{data?.tripInfo ? ` · ${data.tripInfo}` : ''}</span>
          </span>
        </div>
        {!loc && ready && (
          <div className="absolute inset-x-6 top-1/3 z-[500] bg-white rounded-2xl p-5 shadow-xl text-center">
            <MapPinOff className="mx-auto text-slate-400 mb-2" />
            <p className="font-black text-sm">{isActualDriver ? 'بنستنى إشارة الموقع من جهازك...' : 'لسه موقع الكابتن مبعتش'}</p>
            <p className="text-xs font-bold text-slate-500 mt-1">{isActualDriver ? 'افتح التطبيق وفعّل الموقع، وسيبه مفتوح أثناء الرحلة.' : 'بيظهر أول ما الكابتن يبدأ الحركة والتطبيق مفتوح عنده.'}</p>
          </div>
        )}
      </div>
      <div className="bg-white rounded-t-3xl -mt-5 relative z-[500] p-4 pb-6 shadow-[0_-8px_30px_rgba(0,0,0,.12)]">
        <div className="flex items-center gap-3">
          <span className="w-14 h-14 rounded-2xl bg-[#dcebe5] text-[#0b4f3c] flex items-center justify-center font-black overflow-hidden shrink-0">
            {data?.otherPersonPhoto ? <img src={data.otherPersonPhoto} alt="" className="w-full h-full object-cover" /> : (data?.otherPersonName || 'م').split(' ').slice(0, 2).map(w => w.charAt(0)).join(' ')}
          </span>
          <div className="flex-1 min-w-0">
            <p className="font-black truncate">{isActualDriver ? `الراكب: ${firstName}` : `الكابتن ${firstName}`}</p>
            <p className="text-xs font-bold text-slate-500 truncate">{data?.tripInfo}</p>
          </div>
          {loc && <span className={`text-xs font-black px-2.5 py-1 rounded-full ${fresh ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{fresh ? 'مباشر' : 'آخر موقع'} {ageText}</span>}
        </div>
        <div className="grid grid-cols-3 gap-2 mt-4">
          <button onClick={onShare} className="h-14 rounded-xl bg-emerald-50 text-emerald-700 font-black text-xs flex flex-col items-center justify-center gap-1"><Share2 size={17} /> شارك الرحلة</button>
          <button onClick={() => setSos(true)} className="h-14 rounded-xl bg-rose-50 text-rose-600 font-black text-xs flex flex-col items-center justify-center gap-1"><Siren size={17} /> طوارئ</button>
          {canCancel
            ? <button onClick={onCancel} className="h-14 rounded-xl bg-slate-100 text-slate-700 font-black text-xs flex flex-col items-center justify-center gap-1"><X size={17} /> إلغاء الرحلة</button>
            : <button onClick={onClose} className="h-14 rounded-xl bg-slate-100 text-slate-700 font-black text-xs flex flex-col items-center justify-center gap-1"><X size={17} /> رجوع</button>}
        </div>
        {sos && (
          <div className="fixed inset-0 z-[700] bg-slate-950/60 flex items-end" onClick={() => setSos(false)}>
            <div onClick={e => e.stopPropagation()} className="bg-white w-full rounded-t-3xl p-5 space-y-3">
              <h3 className="font-black text-lg">طوارئ</h3>
              <a href="tel:122" className="h-12 rounded-xl bg-rose-600 text-white font-black flex items-center justify-center gap-2"><Phone size={16} /> اتصل بالنجدة 122</a>
              <button onClick={() => { setSos(false); onShare && onShare(); }} className="w-full h-12 rounded-xl bg-emerald-600 text-white font-black flex items-center justify-center gap-2"><ShieldCheck size={16} /> ابعت تفاصيل الرحلة لشخص بتثق فيه{ecs.length ? ` (${ecs[0].name})` : ''}</button>
              <button onClick={() => setSos(false)} className="w-full h-11 rounded-xl bg-slate-100 font-black text-slate-700">إغلاق</button>
            </div>
          </div>
        )}
        <p className="text-[11px] font-bold text-slate-400 text-center mt-3">الموقع بيتشارك أثناء الرحلة بس · الأرقام مخفية للطرفين</p>
      </div>
    </div>
  );
}
