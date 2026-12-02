import { useEffect, useRef, useState } from 'react';

// صفحة تتبع الرحلة العامة: بتفتح لأي حد من اللينك من غير تسجيل. قراءة بس، وبتجيب مستند المشاركة + موقع الرحلة الحي.
const KEY = 'AIzaSyArZiWOQOEfAuKFLGuNZqU3FmuX_snZ0Fc';
const DB = 'https://firestore.googleapis.com/v1/projects/tareqna-dev/databases/(default)/documents';
const val = (f) => (f ? (f.stringValue ?? f.doubleValue ?? (f.integerValue !== undefined ? Number(f.integerValue) : undefined) ?? (f.timestampValue ? Date.parse(f.timestampValue) : undefined)) : undefined);
const get = async (path) => { const r = await fetch(`${DB}/${path}?key=${KEY}`); if (!r.ok) return null; const j = await r.json(); const o = {}; Object.entries(j.fields || {}).forEach(([k, v]) => { o[k] = val(v); }); return o; };

export default function SharePage({ token }) {
  const [share, setShare] = useState(undefined);
  const [live, setLive] = useState(null);
  const [route, setRoute] = useState(null);
  const [, tick] = useState(0);
  const el = useRef(null); const map = useRef(null); const mk = useRef(null); const rl = useRef(null);
  const [ready, setReady] = useState(Boolean(window.L));
  useEffect(() => {
    if (window.L) return undefined;
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.id = 'leaflet-css-cdn'; l.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(l);
    const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.onload = () => setReady(true); document.body.appendChild(s);
    return undefined;
  }, []);
  useEffect(() => {
    let dead = false;
    const run = async () => {
      const sh = await get(`tareqna_share/${token}`).catch(() => null);
      if (dead) return;
      // الوصول انتهى (وقت / إلغاء / الرحلة خلصت): السيرفر بيرفض القراءة، فنمسح كل حاجة من الشاشة
      if (!sh || (sh.expiresAt && Date.now() > sh.expiresAt)) { setShare(prev => (prev ? 'ended' : null)); setLive(null); setRoute(null); tick(n => n + 1); return; }
      setShare(sh);
      const lv = await get(`tareqna_share_live/${token}`).catch(() => null); if (!dead) setLive(lv);
      tick(n => n + 1);
    };
    run(); const i = setInterval(run, 10000);
    return () => { dead = true; clearInterval(i); };
  }, [token]);
  useEffect(() => {
    if (!share || share === 'ended' || !Number.isFinite(share.fromLat) || route) return;
    fetch(`https://router.project-osrm.org/route/v1/driving/${share.fromLng},${share.fromLat};${share.toLng},${share.toLat}?overview=full&geometries=geojson`).then(r => r.json()).then(j => { const c = j?.routes?.[0]?.geometry?.coordinates; setRoute(c ? c.map(([x, y]) => [y, x]) : []); }).catch(() => setRoute([]));
  }, [share]);
  useEffect(() => {
    if (!ready || !el.current || !share || share === 'ended') return;
    const L = window.L;
    if (!map.current) {
      setTimeout(() => { map.current && map.current.invalidateSize(); }, 800); setTimeout(() => { map.current && map.current.invalidateSize(); }, 3000);
      map.current = L.map(el.current, { zoomControl: false }).setView([share.fromLat || 30.04, share.fromLng || 31.23], 13);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map.current);
    }
    if (route && !rl.current) {
      const g = L.layerGroup().addTo(map.current); rl.current = g;
      let bb = null;
      if (route.length) { const line = L.polyline(route, { color: '#0b6b52', weight: 6 }).addTo(g); bb = line.getBounds(); }
      L.circleMarker([share.fromLat, share.fromLng], { radius: 8, color: '#059669', fillColor: '#fff', fillOpacity: 1, weight: 4 }).addTo(g);
      L.circleMarker([share.toLat, share.toLng], { radius: 8, color: '#fff', fillColor: '#f97316', fillOpacity: 1, weight: 3 }).addTo(g);
      if (bb) map.current.fitBounds(bb, { padding: [50, 50] });
    }
    if (live && Number.isFinite(live.lat)) {
      const icon = L.divIcon({ className: '', html: '<div style="width:34px;height:34px;border-radius:50%;background:#0b4f3c;border:4px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4)"></div>', iconSize: [34, 34], iconAnchor: [17, 17] });
      if (!mk.current) { mk.current = L.marker([live.lat, live.lng], { icon }).addTo(map.current); map.current.setView([live.lat, live.lng], 15); } else mk.current.setLatLng([live.lat, live.lng]);
    }
  }, [ready, share, route, live]);
  const ended = share && share.expiresAt && Date.now() > share.expiresAt;
  const age = live && live.ts ? Math.max(0, Math.round((Date.now() - live.ts) / 1000)) : null;
  const status = !share ? '' : ended ? 'المشاركة انتهت' : age === null ? 'لسه مفيش موقع مباشر' : age < 120 ? 'موقع مباشر الآن' : `آخر موقع من ${Math.round(age / 60)} دقيقة`;
  if (share === 'ended') return <div dir="rtl" className="p-8 text-center"><p className="font-black text-lg">المشاركة انتهت</p><p className="text-sm text-slate-500 mt-1">الرحلة خلصت أو صاحبها وقف المشاركة.</p></div>;
  if (share === undefined) return <div dir="rtl" className="p-8 text-center font-bold text-slate-500">جاري التحميل...</div>;
  if (share === null) return <div dir="rtl" className="p-8 text-center"><p className="font-black text-lg">اللينك ده مش شغال</p><p className="text-sm text-slate-500 mt-1">يمكن اتمسح أو غلط.</p></div>;
  return (
    <div dir="rtl" className="fixed inset-0 flex flex-col bg-slate-100">
      <div className="relative flex-1"><div ref={el} style={{ position: "absolute", inset: 0 }} /></div>
      <div className="bg-white rounded-t-3xl -mt-5 relative z-[500] px-5 pt-4 pb-6 shadow-2xl">
        <div className="flex items-center justify-between mb-2"><span className="font-black text-emerald-700">طريقنا · تتبع الرحلة</span><span className={`text-xs font-black px-3 py-1 rounded-full ${age !== null && age < 120 && !ended ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{status}</span></div>
        <p className="text-sm font-bold text-slate-600 mb-2">{share.name || 'مستخدم'} في رحلة عبر طريقنا، وبيشارك مسار الرحلة للاطمئنان عليه.</p>
        <div className="space-y-1 border-r-4 border-emerald-500 pr-3 text-right">
          <p className="font-black text-sm"><span className="text-[11px] font-bold text-emerald-600 ml-2">من</span>{share.from}</p>
          <p className="font-black text-sm"><span className="text-[11px] font-bold text-orange-500 ml-2">إلى</span>{share.to}</p>
        </div>
      </div>
    </div>
  );
}
