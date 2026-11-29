import React, { useEffect, useRef, useState } from 'react';
import { MapPin, X, Clock, Car } from 'lucide-react';
import { loadLeaflet, ensureSoftTiles } from './TripRouteMap';

// نمط إن درايف للطلبات المتعددة: خريطة فوق فيها دبابيس كل الطلبات، وتحتها قايمة كروت (الأقرب فوق).
// كل كارت: السعر والمسافة ومن/إلى وزراير قبول / سعر تاني / تجاهل.
const MultiRequestsList = ({ list = [], pos = null, onOffer, onDismiss }) => {
  const mapRef = useRef(null);
  const mapObj = useRef(null);
  const markersRef = useRef([]);
  const cardRefs = useRef([]);

  // الخريطة + الدبابيس
  useEffect(() => {
    let dead = false;
    (async () => {
      const L = await loadLeaflet().catch(() => null);
      if (!L || dead || !mapRef.current) return;
      ensureSoftTiles();
      if (!mapObj.current) {
        mapObj.current = L.map(mapRef.current, { zoomControl: false, attributionControl: false });
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'tq-soft-tiles' }).addTo(mapObj.current);
      }
      const map = mapObj.current;
      markersRef.current.forEach((m) => { try { map.removeLayer(m); } catch (e) { /* ignore */ } });
      markersRef.current = [];
      const pts = [];
      list.forEach(({ t }, idx) => {
        const lat = Number(t.fromLat), lng = Number(t.fromLng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:32px;height:32px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${idx === 0 ? '#059669' : '#0f172a'};border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center"><span style="transform:rotate(45deg);color:#fff;font-weight:900;font-size:12px">${idx + 1}</span></div>`,
          iconSize: [32, 32], iconAnchor: [16, 30],
        });
        const m = L.marker([lat, lng], { icon }).addTo(map);
        m.on('click', () => {
          const el = cardRefs.current[idx];
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        markersRef.current.push(m);
        pts.push([lat, lng]);
      });
      if (pos) {
        const me = L.circleMarker([pos.lat, pos.lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#2563eb', fillOpacity: 1 });
        markersRef.current.push(me.addTo(map));
        pts.push([pos.lat, pos.lng]);
      }
      if (pts.length === 1) map.setView(pts[0], 14);
      else if (pts.length > 1) map.fitBounds(L.latLngBounds(pts).pad(0.25));
      setTimeout(() => { try { map.invalidateSize(); } catch (e) { /* ignore */ } }, 300);
    })();
    return () => { dead = true; };
  }, [list, pos]);

  useEffect(() => () => { try { mapObj.current && mapObj.current.remove(); } catch (e) { /* ignore */ } mapObj.current = null; }, []);

  return (
    <div dir="rtl" className="fixed inset-0 z-[300] bg-slate-50 flex flex-col">
      <div className="relative h-[38vh] shrink-0">
        <div ref={mapRef} className="absolute inset-0" />
        <div className="absolute top-4 right-4 z-[500] bg-white shadow-lg rounded-full px-3 h-10 flex items-center gap-2 text-sm font-black text-emerald-700">
          <MapPin size={15} /> {list.length} طلبات قريبة منك
        </div>
      </div>
      <div className="flex-1 min-h-0 -mt-4 relative z-[600] rounded-t-3xl bg-slate-50 shadow-2xl pt-3 flex flex-col">
        <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-2" />
        <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-2.5">
          {list.map(({ t, d }, idx) => {
            const where = d == null ? 'في منطقتك' : d < 1 ? `${Math.round(d * 1000)} م منك` : `${d.toFixed(1)} كم منك`;
            const price = t.cost ? `${t.cost} ج.م` : 'السعر مفتوح';
            return (
              <div key={t.id} ref={(el) => { cardRefs.current[idx] = el; }} className={`rounded-2xl bg-white shadow p-3.5 border ${idx === 0 ? 'border-emerald-500' : 'border-slate-100'}`}>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <span className={`w-6 h-6 rounded-full ${idx === 0 ? 'bg-emerald-600' : 'bg-slate-900'} text-white font-black text-xs flex items-center justify-center`}>{idx + 1}</span>
                    {idx === 0 && <span className="text-[10px] font-black text-emerald-600 bg-emerald-50 rounded-full px-2 py-0.5">الأقرب</span>}
                  </div>
                  <span className="text-xl font-black text-emerald-600">{price}</span>
                  <button aria-label="تجاهل" onClick={() => onDismiss(t)} className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center"><X size={13} /></button>
                </div>
                <div className="space-y-1 text-right border-r-4 border-emerald-500 pr-3">
                  <p className="font-black text-sm text-slate-900 truncate"><span className="text-[10px] font-bold text-emerald-600 ml-1">من</span>{t.from}</p>
                  <p className="font-black text-sm text-slate-900 truncate"><span className="text-[10px] font-bold text-orange-500 ml-1">إلى</span>{t.to}</p>
                </div>
                <p className="text-[11px] font-bold text-slate-500 text-right mt-1 flex items-center gap-2">
                  <span className="flex items-center gap-1"><MapPin size={11} />{where}</span>
                  <span className="flex items-center gap-1"><Clock size={11} />{t.time}</span>
                  <span>{t.userName}</span>
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <button onClick={() => onOffer(t)} className="h-10 rounded-xl bg-emerald-500 text-white font-black text-sm flex items-center justify-center gap-1.5"><Car size={14} /> قبول</button>
                  <button onClick={() => onOffer(t, true)} className="h-10 rounded-xl border border-amber-400 text-amber-600 font-black text-sm">سعر تاني</button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default MultiRequestsList;
