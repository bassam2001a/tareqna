import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, Search, Loader2, Crosshair, Check } from 'lucide-react';
import { loadLeaflet } from './TripRouteMap';
import { locState, watchLocState, askLocation, LOC_HELP } from '../utils/perm';

const BBOX = 'bbox=24.5,21.5,37,32.2';
const labelOf = (p) => [p.name, p.street, p.district || p.locality, p.city, p.state].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).slice(0, 3).join('، ');

// اختيار نقطة بالبحث أو بالضغط على الخريطة أو بسحب الدبوس. بيانات حقيقية من OSM/Photon.
export default function MapPicker({ title, initial, onConfirm, onClose }) {
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState(null); // {lat,lng,label,city,state}
  const [naming, setNaming] = useState(false);

  const nameIt = async (lat, lng) => {
    setNaming(true);
    setPin({ lat, lng, label: '', city: '', state: '' });
    try {
      const r = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=default`);
      const j = await r.json();
      const p = j?.features?.[0]?.properties || {};
      setPin({ lat, lng, label: labelOf(p), city: p.city || p.county || '', district: p.district || p.locality || '', street: p.street || (p.type === 'street' ? p.name : '') || '', state: p.state || '' });
    } catch { /* ignore */ }
    setNaming(false);
  };

  const place = (L, lat, lng, fly) => {
    if (!markerRef.current) {
      markerRef.current = L.marker([lat, lng], { draggable: true }).addTo(mapRef.current);
      markerRef.current.on('dragend', () => { const c = markerRef.current.getLatLng(); nameIt(c.lat, c.lng); });
    } else markerRef.current.setLatLng([lat, lng]);
    if (fly) mapRef.current.setView([lat, lng], Math.max(mapRef.current.getZoom(), 15));
    nameIt(lat, lng);
  };

  useEffect(() => {
    let dead = false;
    loadLeaflet().then((L) => {
      if (dead || !mapEl.current) return;
      const start = initial || [30.0444, 31.2357];
      const m = L.map(mapEl.current, { zoomControl: false }).setView(start, initial ? 15 : 11);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(m);
      mapRef.current = m;
      m.on('click', (e) => place(L, e.latlng.lat, e.latlng.lng, false));
      if (initial) place(L, initial[0], initial[1], false);
      setTimeout(() => m.invalidateSize(), 200);
    }).catch(() => {});
    return () => { dead = true; if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; markerRef.current = null; } };
    // eslint-disable-next-line
  }, []);

  const search = async (e) => {
    e && e.preventDefault();
    if (!q.trim()) return;
    setBusy(true);
    try {
      const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q + ' مصر')}&limit=6&${BBOX}`);
      const j = await r.json();
      setResults((j.features || []).map((f) => ({ lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], label: labelOf(f.properties), city: f.properties.city || f.properties.county || '', district: f.properties.district || f.properties.locality || '', street: f.properties.street || (f.properties.type === 'street' ? f.properties.name : '') || '', state: f.properties.state || '' })));
    } catch { setResults([]); }
    setBusy(false);
  };

  const pick = (r) => {
    setResults([]);
    if (window.L && mapRef.current) { place(window.L, r.lat, r.lng, true); setPin({ ...r }); setNaming(false); }
  };

  const [locSt, setLocSt] = React.useState('granted');
  React.useEffect(() => { let off = () => {}; locState().then(setLocSt); off = watchLocState(setLocSt); return off; }, []);
  const enableLoc = async () => { const r = await askLocation(); setLocSt(r.state); if (r.ok && window.L && mapRef.current) place(window.L, r.coords.latitude, r.coords.longitude, true); };
  const myLoc = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((p) => { if (window.L && mapRef.current) place(window.L, p.coords.latitude, p.coords.longitude, true); }, () => {}, { enableHighAccuracy: true, timeout: 10000 });
  };

  const locBanner = locSt !== 'granted' && locSt !== 'unsupported' ? (
    <div className="mx-4 mt-3 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-right z-10">
      <p className="text-xs font-black text-amber-900">{locSt === 'denied' ? LOC_HELP : 'فعّل الموقع عشان نحدد مكانك على الخريطة بسهولة.'}</p>
      {locSt === 'prompt' && <button onClick={enableLoc} className="mt-2 px-4 h-9 rounded-xl bg-[#0b6b52] text-white text-xs font-black">فعّل الموقع</button>}
    </div>
  ) : null;
  return (
    <div dir="rtl" className="fixed inset-0 z-[400] bg-[#f6f8f7] flex flex-col">
      <div className="px-4 pt-4 pb-3 flex items-center gap-3 bg-white border-b border-slate-200 z-10">
        <button aria-label="رجوع" onClick={onClose} className="w-11 h-11 rounded-2xl bg-white border border-slate-200 flex items-center justify-center shrink-0"><ChevronRight size={20} /></button>
        <h2 className="text-lg font-black text-slate-900">{title}</h2>
      </div>
      {locBanner}
      <div className="relative flex-1">
        <div ref={mapEl} className="absolute inset-0" />
        <form onSubmit={search} className="absolute top-3 right-3 left-3 z-[500]">
          <div className="bg-white rounded-2xl shadow-lg border border-slate-200 flex items-center gap-2 px-3 h-12">
            <Search size={16} className="text-slate-400 shrink-0" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن مكان أو عنوان" className="flex-1 bg-transparent outline-none text-sm font-bold text-slate-900" />
            {busy ? <Loader2 size={16} className="animate-spin text-emerald-600" /> : <button type="submit" className="text-xs font-black text-emerald-700">بحث</button>}
          </div>
          {results.length > 0 && (
            <div className="mt-2 bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
              {results.map((r, i) => (
                <button type="button" key={i} onClick={() => pick(r)} className="w-full text-right px-4 py-3 text-sm font-bold text-slate-800 border-b border-slate-100 last:border-0">{r.label || 'مكان بدون اسم'}</button>
              ))}
            </div>
          )}
        </form>
        <button type="button" aria-label="موقعي" onClick={myLoc} className="absolute bottom-4 left-3 z-[500] w-12 h-12 rounded-2xl bg-white shadow-lg border border-slate-200 flex items-center justify-center text-emerald-700"><Crosshair size={20} /></button>
      </div>
      <div className="bg-white border-t border-slate-200 p-4 space-y-3">
        <p className="text-sm font-bold text-slate-600 min-h-[20px]">{!pin ? 'اضغط على الخريطة أو ابحث لتحديد النقطة، وتقدر تسحب الدبوس.' : naming ? 'بحدد اسم المكان...' : (pin.label || 'نقطة على الخريطة')}</p>
        <button type="button" disabled={!pin || naming} onClick={() => onConfirm(pin)} className="w-full h-14 rounded-2xl bg-[#0b6b52] text-white font-black text-base flex items-center justify-center gap-2 disabled:opacity-40"><Check size={18} /> تأكيد المكان</button>
      </div>
    </div>
  );
}
