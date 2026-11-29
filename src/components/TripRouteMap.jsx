import React, { useEffect, useRef, useState } from 'react';
import { ALL_PLACES_COORDS } from '../utils/helpers';

export const loadLeaflet = () => new Promise((resolve, reject) => {
  if (window.L) return resolve(window.L);
  if (!document.getElementById('leaflet-css-cdn')) {
    const link = document.createElement('link');
    link.id = 'leaflet-css-cdn'; link.rel = 'stylesheet'; link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(link);
  }
  let s = document.getElementById('leaflet-js-cdn');
  if (!s) { s = document.createElement('script'); s.id = 'leaflet-js-cdn'; s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.async = true; document.body.appendChild(s); }
  const t = setInterval(() => { if (window.L) { clearInterval(t); resolve(window.L); } }, 200);
  setTimeout(() => { clearInterval(t); if (!window.L) reject(new Error('leaflet')); }, 15000);
});

export const cacheGet = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
export const cacheSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };

// إحداثيات حقيقية للمكان: لو الاسم معروف في جدول المناطق بالظبط، وإلا بحث Photon (OSM). مفيش تخمين.
export const resolvePlace = async (name, details) => {
  const n = String(name || '').trim();
  if (!n) return null;
  if (!details && ALL_PLACES_COORDS[n]) return ALL_PLACES_COORDS[n];
  const q = [details, n].filter(Boolean).join(' ') + ' مصر';
  const key = 'geo:' + q;
  const hit = cacheGet(key);
  if (hit) return hit;
  if (!details && ALL_PLACES_COORDS[n]) return ALL_PLACES_COORDS[n];
  try {
    const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=1&bbox=24.5,21.5,37,32.2`);
    const j = await r.json();
    const c = j?.features?.[0]?.geometry?.coordinates;
    if (c) { const v = [c[1], c[0]]; cacheSet(key, v); return v; }
  } catch { /* ignore */ }
  return ALL_PLACES_COORDS[n] || null;
};

const addMinutes = (timeStr, mins) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(timeStr || '');
  if (!m) return null;
  const total = (Number(m[1]) * 60 + Number(m[2]) + Math.round(mins)) % 1440;
  const h = Math.floor(total / 60), mm = total % 60;
  const ap = h >= 12 ? 'م' : 'ص';
  return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${ap}`;
};

export const ensureSoftTiles = () => {
  if (typeof document === 'undefined' || document.getElementById('tq-soft-tiles-css')) return;
  const st = document.createElement('style'); st.id = 'tq-soft-tiles-css';
  st.textContent = '.tq-soft-tiles{filter:grayscale(1) contrast(.62) brightness(1.22) saturate(0)!important}.leaflet-container{background:#e9eeeb!important}';
  document.head.appendChild(st);
};
export const fmtDuration = (mins) => {
  const m = Math.round(mins);
  if (m < 60) return `${m} د`;
  return `${Math.floor(m / 60)} س${m % 60 ? ` ${m % 60} د` : ''}`;
};

export default function TripRouteMap({ trip, onInfo, isDarkMode, heightClass = 'h-44' }) {
  const el = useRef(null);
  const [state, setState] = useState('loading'); // loading | ok | none
  const mapRef = useRef(null);

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const [a, b] = await Promise.all([resolvePlace(trip.from, trip.fromDetails), resolvePlace(trip.to, trip.toDetails)]);
        if (dead) return; if (!a || !b) return setState('none');
        const key = `route:${a.join(',')}:${b.join(',')}`;
        let route = cacheGet(key);
        if (!route) {
          const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson`);
          const j = await r.json();
          const rt = j?.routes?.[0];
          if (!rt) return setState('none');
          route = { coords: rt.geometry.coordinates, dur: rt.duration, dist: rt.distance };
          cacheSet(key, route);
        }
        if (dead) return;
        const L = await loadLeaflet();
        if (dead || !el.current) return;
        setState('ok');
        await new Promise(r => setTimeout(r, 50));
        if (mapRef.current) mapRef.current.remove();
        const map = L.map(el.current, { zoomControl: false, attributionControl: true, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false });
        mapRef.current = map;
        ensureSoftTiles(); L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'tq-soft-tiles', attribution: '&copy; OpenStreetMap' }).addTo(map);
        const pts = route.coords.map(([lng, lat]) => [lat, lng]);
        const line = L.polyline(pts, { color: '#0b6b52', weight: 6 }).addTo(map);
        L.circleMarker(a, { radius: 7, color: '#059669', fillColor: '#fff', fillOpacity: 1, weight: 4 }).addTo(map);
        L.circleMarker(b, { radius: 7, color: '#fff', fillColor: '#f97316', fillOpacity: 1, weight: 3 }).addTo(map);
        map.fitBounds(line.getBounds(), { padding: [20, 20] });
        const mins = route.dur / 60;
        onInfo && onInfo({ durationMin: mins, distanceKm: route.dist / 1000, eta: addMinutes(trip.time, mins) });
      } catch (e) { if (!dead) setState('none'); }
    })();
    return () => { dead = true; if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; } };
  }, [trip.from, trip.to, trip.fromDetails, trip.toDetails, trip.time]);

  if (state === 'none') return null;
  return (
    <div className={`relative rounded-2xl overflow-hidden border ${heightClass} ${isDarkMode ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-100'}`}>
      <div ref={el} className="absolute inset-0" />
      {state === 'loading' && <div className="absolute inset-0 flex items-center justify-center text-xs font-bold text-slate-400">جاري تحميل الخريطة...</div>}
    </div>
  );
}
