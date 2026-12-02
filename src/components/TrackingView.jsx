import { useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot, setDoc, getDoc } from 'firebase/firestore';
import { ChevronRight, Share2, Car, Loader2, MapPinOff, Clock, Siren, ShieldCheck, Phone, MessageCircle, BadgeCheck } from 'lucide-react';
import { db, auth, APP_COLLECTION_NAME, USERS_COLLECTION, LIVE_COLLECTION } from '../firebase';
import { createShareLink, revokeAllShares, activeShareTokens } from '../utils/shareLink';
import { locState, LOC_HELP } from '../utils/perm';
import { ensureSoftTiles, resolvePlace } from './TripRouteMap';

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
      // مستند منفصل (مش مستند الرحلة) عشان التحديث ما يتبعتش لكل المستخدمين الأونلاين ويستهلك قراءات
      if (!auth.currentUser) return;
      setDoc(doc(db, LIVE_COLLECTION, tripId), {
        userId: auth.currentUser.uid, lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy || 0), ts: now,
      }).catch(() => {});
    }, () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled, tripId]);
};

// موقع المستخدم نفسه (الراكب بيتابع): watchPosition حقيقي يطلب إذن المتصفح، وبيتجدد لما التطبيق يرجع للواجهة
export const useMyLocation = (enabled) => {
  const [me, setMe] = useState(null);
  const [state, setState] = useState('prompt');
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible') setNonce(n => n + 1); };
    document.addEventListener('visibilitychange', on); window.addEventListener('focus', on);
    return () => { document.removeEventListener('visibilitychange', on); window.removeEventListener('focus', on); };
  }, []);
  useEffect(() => {
    if (!enabled || !navigator.geolocation) { if (!navigator.geolocation) setState('unsupported'); return undefined; }
    let dead = false;
    locState().then(s => { if (!dead) setState(s); });
    const id = navigator.geolocation.watchPosition(
      (pos) => { if (dead) return; setState('granted'); setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy, t: Date.now() }); },
      (err) => { if (dead) return; if (err && err.code === 1) setState('denied'); },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 }
    );
    return () => { dead = true; navigator.geolocation.clearWatch(id); };
  }, [enabled, nonce]);
  return { me, state, retry: () => setNonce(n => n + 1) };
};

const driverLabel = { accepted: 'تم القبول، بانتظار التحرك', moving: 'السواق في الطريق إليك', arrived: 'السواق وصل نقطة الالتقاء', in_progress_trip: 'الرحلة جارية' };
const selfLabel = { accepted: 'توجه لنقطة الراكب', moving: 'توجه لنقطة الراكب', arrived: 'وصلت نقطة الراكب، ابدأ الرحلة بعد ما يركب', in_progress_trip: 'توجه لوجهة الرحلة' };
const primaryFor = (isDriver, st) => {
  if (isDriver) return ({ accepted: ['start_moving', 'أنا في الطريق للراكب'], moving: ['arrive', 'وصلت نقطة الالتقاء'], arrived: ['start_trip', 'بدأت الرحلة'], in_progress_trip: ['complete', 'إنهاء الرحلة'] })[st] || null;
  return st === 'arrived' ? ['start_trip', 'تمام، بدأنا الرحلة'] : null;
};
const fmtClock = (ms) => new Date(ms).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });

export default function TrackingView({ data, isActualDriver, onClose, onShare, onCancel, canCancel, onAction, onChat }) {
  const ready = useLeaflet();
  const mapEl = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const routeLayer = useRef(null);
  const fitted = useRef(false);
  const [locDb, setLoc] = useState(null);
  const [trip, setTrip] = useState(null);
  const [other, setOther] = useState(null);
  const [eta, setEta] = useState(null);
  const [, tick] = useState(0);
  const [sos, setSos] = useState(false);
  const [busy, setBusy] = useState(false);
  const ecs = (() => { try { return JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith('tareqna_ec_')) || 'x') || '[]'); } catch { return []; } })();
  const st = data?.requestStatus;
  const { me, state: meState, retry: meRetry } = useMyLocation(true);
  const loc = useMemo(() => locDb || (isActualDriver && me ? { lat: me.lat, lng: me.lng, ts: me.t } : null), [locDb, me, isActualDriver]);
  const meMarker = useRef(null);

  useEffect(() => {
    if (!data?.tripId || data.tripId === 'system') return undefined;
    let live = null; let tr = null;
    const upd = () => setLoc(live || (tr && tr.liveLoc) || null);
    const u1 = onSnapshot(doc(db, APP_COLLECTION_NAME, data.tripId), (snap) => { tr = snap.exists() ? snap.data() : null; setTrip(tr); upd(); }, () => {});
    const u2 = onSnapshot(doc(db, LIVE_COLLECTION, data.tripId), (snap) => { live = snap.exists() ? snap.data() : null; upd(); }, () => {});
    return () => { u1(); u2(); };
  }, [data?.tripId]);

  useEffect(() => {
    if (!data?.otherPersonId || data.otherPersonId === 'system') return;
    getDoc(doc(db, USERS_COLLECTION, data.otherPersonId)).then(s => s.exists() && setOther(s.data())).catch(() => {});
  }, [data?.otherPersonId]);

  useEffect(() => { const i = setInterval(() => tick(n => n + 1), 15000); return () => clearInterval(i); }, []);
  useEffect(() => { setBusy(false); if (st === 'completed' || st === 'cancelled') onClose && onClose(); }, [st]);

  useEffect(() => {
    if (!ready || !mapEl.current || map.current) return undefined;
    const L = window.L;
    map.current = L.map(mapEl.current, { zoomControl: false, attributionControl: true }).setView([30.0444, 31.2357], 12);
    ensureSoftTiles(); L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'tq-soft-tiles', attribution: '&copy; OpenStreetMap' }).addTo(map.current);
    return () => { map.current && map.current.remove(); map.current = null; marker.current = null; routeLayer.current = null; };
  }, [ready]);

  // المسار حسب المرحلة: لحد ما الراكب يركب = من موقع السواق لنقطة الراكب. بعد ما يركب = من موقع السواق لوجهة الرحلة.
  const pts = useRef({ a: null, b: null });
  const phase = st === 'in_progress_trip' ? 'dest' : 'pickup';
  const lastRoute = useRef({ at: 0, lat: 0, lng: 0, phase: '' });
  useEffect(() => {
    if (!ready || !map.current || !trip) return undefined;
    const lr = lastRoute.current;
    const moved = loc ? Math.hypot((loc.lat - lr.lat) * 111000, (loc.lng - lr.lng) * 96000) : 0;
    if (lr.phase === phase && routeLayer.current && (Date.now() - lr.at < 30000 || moved < 250)) return undefined;
    let dead = false;
    (async () => {
      try {
        const [a, b] = await Promise.all([resolvePlace(trip.from, trip.fromDetails), resolvePlace(trip.to, trip.toDetails)]);
        if (dead || !a || !b || !map.current) return;
        pts.current = { a, b };
        const target = phase === 'dest' ? b : a;
        const origin = loc ? [loc.lat, loc.lng] : (phase === 'dest' ? a : null);
        let coords = null;
        if (origin) {
          const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${origin[1]},${origin[0]};${target[1]},${target[0]}?overview=full&geometries=geojson`);
          const rt = (await r.json())?.routes?.[0];
          if (rt) coords = rt.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
        }
        if (dead || !map.current) return;
        const L = window.L;
        if (routeLayer.current) { routeLayer.current.remove(); routeLayer.current = null; }
        const g = L.layerGroup().addTo(map.current);
        let bb = L.latLngBounds([target]);
        if (coords) { const line = L.polyline(coords, { color: '#0b6b52', weight: 6 }).addTo(g); bb = line.getBounds(); }
        if (phase === 'pickup') {
          L.circleMarker(a, { radius: 9, color: '#059669', fillColor: '#fff', fillOpacity: 1, weight: 5 }).bindTooltip('نقطة الراكب', { permanent: true, direction: 'top' }).addTo(g);
        } else {
          L.circleMarker(b, { radius: 9, color: '#fff', fillColor: '#f97316', fillOpacity: 1, weight: 4 }).bindTooltip('وجهة الرحلة', { permanent: true, direction: 'top' }).addTo(g);
        }
        routeLayer.current = g;
        lastRoute.current = { at: Date.now(), lat: loc ? loc.lat : 0, lng: loc ? loc.lng : 0, phase };
        if (loc) bb.extend([loc.lat, loc.lng]);
        if (!fitted.current || lr.phase !== phase) { map.current.fitBounds(bb, { padding: [90, 70] }); fitted.current = true; }
      } catch { /* بدون خط لو المصدر مش متاح */ }
    })();
    return () => { dead = true; };
  }, [ready, trip && trip.from, trip && trip.to, phase, loc && Math.round(loc.lat * 400), loc && Math.round(loc.lng * 400)]);

  useEffect(() => {
    if (!ready || !map.current || !loc) return;
    const L = window.L;
    const pos = [loc.lat, loc.lng];
    const icon = L.divIcon({ className: '', html: '<div style="width:34px;height:34px;border-radius:50%;background:#0b4f3c;border:4px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center"><div style="width:10px;height:10px;border-radius:50%;background:#fff"></div></div>', iconSize: [34, 34], iconAnchor: [17, 17] });
    const first = !marker.current;
    if (first) marker.current = L.marker(pos, { icon }).addTo(map.current); else marker.current.setLatLng(pos);
    if (first && routeLayer.current) { const bb = L.latLngBounds([pos]); routeLayer.current.eachLayer(l => { if (l.getBounds) bb.extend(l.getBounds()); else if (l.getLatLng) bb.extend(l.getLatLng()); }); map.current.fitBounds(bb, { padding: [70, 70] }); fitted.current = true; }
    else if (!fitted.current) map.current.setView(pos, Math.max(map.current.getZoom(), 15));
    else if (!map.current.getBounds().pad(-0.1).contains(pos)) map.current.panTo(pos);
  }, [ready, loc]);

  useEffect(() => {
    if (!ready || !map.current || !me || isActualDriver) return;
    const L = window.L;
    const icon = L.divIcon({ className: '', html: '<div style="width:20px;height:20px;border-radius:50%;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,.2),0 2px 6px rgba(0,0,0,.35)"></div>', iconSize: [20, 20], iconAnchor: [10, 10] });
    if (!meMarker.current) { meMarker.current = L.marker([me.lat, me.lng], { icon, zIndexOffset: 500 }).addTo(map.current); if (!loc) map.current.setView([me.lat, me.lng], 15); }
    else meMarker.current.setLatLng([me.lat, me.lng]);
  }, [ready, me]);
  useEffect(() => () => { meMarker.current = null; }, [ready]);

  // وقت الوصول الحقيقي من موقع السواق للنقطة الجاية (مسار OSRM). لو مفيش موقع مفيش رقم.
  const lastEta = useRef(0);
  useEffect(() => {
    const { a, b } = pts.current;
    if (!loc || !a || !b || (Date.now() - lastEta.current < 40000)) return;
    const target = st === 'in_progress_trip' ? b : a;
    lastEta.current = Date.now();
    fetch(`https://router.project-osrm.org/route/v1/driving/${loc.lng},${loc.lat};${target[1]},${target[0]}?overview=false`)
      .then(r => r.json()).then(j => { const d = j?.routes?.[0]?.duration; if (d) setEta({ min: Math.max(1, Math.round(d / 60)), at: Date.now() + d * 1000, to: st === 'in_progress_trip' ? 'dest' : 'pickup' }); }).catch(() => {});
  }, [loc, st, routeLayer.current]);

  const ageSec = loc?.ts ? Math.max(0, Math.round((Date.now() - loc.ts) / 1000)) : null;
  const fresh = ageSec !== null && ageSec < 120;
  const ageText = ageSec === null ? '' : ageSec < 60 ? 'من لحظات' : `من ${Math.round(ageSec / 60)} دقيقة`;
  const firstName = (data?.otherPersonName || 'الكابتن').split(' ')[0];
  const primary = primaryFor(isActualDriver, st);
  const [sharing, setSharing] = useState(() => activeShareTokens().length > 0);
  const stopShare = async () => { await revokeAllShares(); setSharing(false); };
  const share = async () => {
    let link = null;
    try { link = await createShareLink(data); } catch (e) { link = null; }
    if (link) setSharing(true);
    const text = `أنا الآن في رحلة عبر (طريقنا).\nمسار الرحلة: ${trip ? `${trip.from} ← ${trip.to}` : (data?.tripInfo || '')}\nللاطمئنان عليّ، تابع رحلتي لحظة بلحظة${link ? ':\n' + link : '، يرجى المتابعة.'}`;
    if (navigator.share) navigator.share(link ? { title: 'مشاركة الرحلة للأمان', text, url: link } : { title: 'مشاركة الرحلة للأمان', text }).catch(() => {});
    else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`);
  };
  const run = (t) => { if (busy || !onAction) return; setBusy(true); onAction(t); setTimeout(() => setBusy(false), 4000); };
  const car = other && (other.carModel || other.carColor) ? [other.carModel, other.carColor].filter(Boolean).join(' · ') : '';
  const stats = [
    other && Number(other.ratingsCount) > 0 ? `★ ${Number(other.rating).toFixed(1)}` : null,
    other && Number(other.completedTripsCount) > 0 ? `${other.completedTripsCount} رحلة` : null,
    car || null,
  ].filter(Boolean).join(' · ');

  return (
    <div dir="rtl" className="fixed inset-0 z-[450] bg-slate-100 flex flex-col">
      <div className="relative flex-1">
        <div ref={mapEl} className="absolute inset-0" />
        {!ready && <div className="absolute inset-0 flex items-center justify-center bg-slate-100"><Loader2 className="animate-spin text-emerald-600" /></div>}
        {!isActualDriver && (
          <button onClick={() => { if (me && map.current) map.current.setView([me.lat, me.lng], Math.max(map.current.getZoom(), 15)); else meRetry(); }} aria-label="موقعي" className="absolute bottom-6 left-4 z-[500] h-11 px-4 rounded-2xl bg-white shadow-lg text-xs font-black text-blue-700 flex items-center gap-2"><span className="w-3 h-3 rounded-full bg-blue-600" /> موقعي</button>
        )}
        {!isActualDriver && (meState === 'denied' || meState === 'unsupported') && (
          <div className="absolute top-[150px] inset-x-4 z-[500] rounded-2xl bg-amber-50 border border-amber-200 p-3 text-right"><p className="text-xs font-black text-amber-900">{LOC_HELP}</p></div>
        )}
        <button onClick={onClose} aria-label="رجوع" className="absolute top-4 right-4 z-[500] w-11 h-11 rounded-2xl bg-white shadow-lg flex items-center justify-center"><ChevronRight size={20} /></button>
        {eta && <span className="absolute top-4 left-4 z-[500] h-11 px-4 rounded-2xl bg-[#0b4f3c] text-white font-black text-sm shadow-lg flex items-center gap-2"><Clock size={15} /> وصول {fmtClock(eta.at)}</span>}
        <div className="absolute top-[68px] inset-x-4 z-[500] rounded-2xl bg-white shadow-lg p-3 flex items-center gap-3">
          <span className="flex-1 min-w-0 text-right">
            <span className="block font-black truncate">{(isActualDriver ? selfLabel : driverLabel)[st] || 'جاري التتبع'}</span>
            <span className="block text-xs font-bold text-slate-500 truncate">{trip ? (phase === 'dest' ? `الوجهة: ${trip.to}` : `${isActualDriver ? 'نقطة الراكب' : 'نقطة الالتقاء'}: ${trip.from}`) : (data?.tripInfo || '')}</span>
          </span>
          {eta ? <span className="w-14 h-12 rounded-xl bg-emerald-50 text-emerald-800 flex flex-col items-center justify-center leading-none shrink-0"><b className="text-lg font-black">{eta.min}</b><span className="text-[10px] font-black mt-0.5">د</span></span>
            : <span className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0"><Car size={19} /></span>}
        </div>
        {!loc && ready && (
          <div className="absolute inset-x-6 top-1/3 z-[500] bg-white rounded-2xl p-5 shadow-xl text-center">
            <MapPinOff className="mx-auto text-slate-400 mb-2" />
            <p className="font-black text-sm">{isActualDriver ? 'بنستنى إشارة الموقع من جهازك...' : 'لسه موقع السواق مبعتش'}</p>
            <p className="text-xs font-bold text-slate-500 mt-1">{isActualDriver ? 'افتح التطبيق وفعّل الموقع، وسيبه مفتوح أثناء الرحلة.' : 'بيظهر أول ما السواق يبدأ الحركة والتطبيق مفتوح عنده.'}</p>
          </div>
        )}
      </div>
      <div className="bg-white rounded-t-3xl -mt-5 relative z-[500] px-4 pt-2 pb-5 shadow-[0_-8px_30px_rgba(0,0,0,.12)]">
        <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-3" />
        <div className="flex items-center gap-3">
          <span className="w-14 h-14 rounded-2xl bg-[#dcebe5] text-[#0b4f3c] flex items-center justify-center font-black overflow-hidden shrink-0">
            {data?.otherPersonPhoto ? <img src={data.otherPersonPhoto} alt="" className="w-full h-full object-cover" /> : (data?.otherPersonName || 'م').split(' ').slice(0, 2).map(w => w.charAt(0)).join(' ')}
          </span>
          <div className="flex-1 min-w-0">
            <p className="font-black truncate flex items-center gap-1.5">{isActualDriver ? `الراكب: ${firstName}` : `${data?.otherPersonName || 'السواق'}`}{other?.isVerified && <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 flex items-center gap-1"><BadgeCheck size={11} /> موثق</span>}</p>
            <p className="text-xs font-bold text-slate-500 truncate">{stats || data?.tripInfo}</p>
          </div>
          {onChat && <button onClick={onChat} aria-label="الشات" className="w-11 h-11 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0"><MessageCircle size={18} /></button>}
        </div>
        {loc && <p className={`text-[11px] font-black mt-2 ${fresh ? 'text-emerald-700' : 'text-amber-700'}`}>{fresh ? 'موقع مباشر' : 'آخر موقع'} {ageText}</p>}
        <div className="grid grid-cols-2 gap-2 mt-3">
          <button onClick={share} className="h-12 rounded-xl border border-slate-200 text-slate-800 font-black text-sm flex items-center justify-center gap-2"><Share2 size={16} /> شارك الرحلة</button>
          {sharing && <button onClick={stopShare} className="col-span-2 h-11 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-black text-sm">إيقاف مشاركة الرحلة</button>}
          <button onClick={() => setSos(true)} className="h-12 rounded-xl border border-rose-200 bg-rose-50 text-rose-600 font-black text-sm flex items-center justify-center gap-2"><Siren size={16} /> طوارئ</button>
        </div>
        {primary && <button disabled={busy} onClick={() => run(primary[0])} className="w-full h-13 py-3.5 mt-3 rounded-2xl bg-[#0b4f3c] text-white font-black text-base disabled:opacity-60">{busy ? 'ثانية...' : primary[1]}</button>}
        {!primary && !isActualDriver && st && <p className="mt-3 text-center text-xs font-bold text-slate-500">{st === 'in_progress_trip' ? 'السواق هو اللي بينهي الرحلة، وبعدها هتقيّمه.' : 'هنبلغك أول ما السواق يتحرك.'}</p>}
        {canCancel && <button onClick={onCancel} className="w-full mt-2 text-center text-xs font-black text-slate-500 py-2">إلغاء الرحلة</button>}
        {sos && (
          <div className="fixed inset-0 z-[700] bg-slate-950/60 flex items-end" onClick={() => setSos(false)}>
            <div onClick={e => e.stopPropagation()} className="bg-white w-full rounded-t-3xl p-5 space-y-3">
              <h3 className="font-black text-lg">طوارئ</h3>
              <a href="tel:122" className="h-12 rounded-xl bg-rose-600 text-white font-black flex items-center justify-center gap-2"><Phone size={16} /> اتصل بالنجدة 122</a>
              <button onClick={() => { setSos(false); share(); }} className="w-full h-12 rounded-xl bg-emerald-600 text-white font-black flex items-center justify-center gap-2"><ShieldCheck size={16} /> ابعت تفاصيل الرحلة لشخص بتثق فيه{ecs.length ? ` (${ecs[0].name})` : ''}</button>
              <button onClick={() => setSos(false)} className="w-full h-11 rounded-xl bg-slate-100 font-black text-slate-700">إغلاق</button>
            </div>
          </div>
        )}
        <p className="text-[11px] font-bold text-slate-400 text-center mt-2">الموقع بيتشارك أثناء الرحلة بس · الأرقام مخفية للطرفين</p>
      </div>
    </div>
  );
}
