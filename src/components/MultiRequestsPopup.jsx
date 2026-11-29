import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, X, Clock, Car } from 'lucide-react';
import { loadLeaflet, ensureSoftTiles } from './TripRouteMap';

// شاشة الطلبات المتعددة: خريطة فيها دبابيس لكل الطلبات + كروت قابلة للتمرير أفقيا (سويب) بعداد، مرتبة الأقرب أولا.
const MultiRequestsPopup = ({ list = [], pos = null, onOffer, onDismiss }) => {
  const mapRef = useRef(null);
  const mapObj = useRef(null);
  const markersRef = useRef([]);
  const scrollRef = useRef(null);
  const cardRefs = useRef([]);
  const [active, setActive] = useState(0);

  const items = useMemo(() => list.map(({ t, d }, i) => ({ t, d, i })), [list]);

  // الكارت الظاهر حاليا (عداد "1 من N")
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return undefined;
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          const idx = Number(en.target.getAttribute('data-idx') || 0);
          setActive(idx);
        }
      });
    }, { root, threshold: 0.6 });
    cardRefs.current.forEach((el) => { if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, [items.length]);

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
      items.forEach(({ t }, idx) => {
        const lat = Number(t.fromLat), lng = Number(t.fromLng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:34px;height:34px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${idx === active ? '#059669' : '#0f172a'};border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center"><span style="transform:rotate(45deg);color:#fff;font-weight:900;font-size:13px">${idx + 1}</span></div>`,
          iconSize: [34, 34], iconAnchor: [17, 32],
        });
        const m = L.marker([lat, lng], { icon }).addTo(map);
        m.on('click', () => {
          const el = cardRefs.current[idx];
          if (el) el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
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
    })();
    return () => { dead = true; };
  }, [items, active, pos]);

  useEffect(() => () => { try { mapObj.current && mapObj.current.remove(); } catch (e) { /* ignore */ } mapObj.current = null; }, []);

  return (
    <div dir="rtl" className="fixed inset-0 z-[300] bg-slate-50 flex flex-col">
      <div className="relative flex-1">
        <div ref={mapRef} className="absolute inset-0" />
        <div className="absolute top-4 right-4 z-[500] bg-white shadow-lg rounded-full px-3 h-10 flex items-center gap-2 text-sm font-black text-emerald-700">
          <MapPin size={15} /> {items.length} طلبات قريبة منك
        </div>
      </div>
      <div className="relative z-[600] -mt-5 rounded-t-3xl bg-white shadow-2xl pt-3 pb-5">
        <div className="flex items-center justify-between px-5 mb-2">
          <span className="text-xs font-black text-slate-500">اسحب يمين وشمال عشان تشوف باقي الطلبات</span>
          <span className="text-sm font-black text-emerald-700 bg-emerald-50 rounded-full px-3 py-1">{active + 1} من {items.length}</span>
        </div>
        <div ref={scrollRef} className="flex gap-3 overflow-x-auto snap-x snap-mandatory px-5 pb-1" style={{ scrollbarWidth: 'none' }}>
          {items.map(({ t, d }, idx) => {
            const where = d == null ? 'في منطقتك' : d < 1 ? `${Math.round(d * 1000)} م منك` : `${d.toFixed(1)} كم منك`;
            const price = t.cost ? `${t.cost} ج.م` : 'السعر مفتوح';
            return (
              <div key={t.id} data-idx={idx} ref={(el) => { cardRefs.current[idx] = el; }} className={`snap-center shrink-0 w-[86%] max-w-sm rounded-2xl border-2 ${idx === active ? 'border-emerald-500' : 'border-slate-100'} bg-white shadow p-4`}>
                <div className="flex items-center justify-between mb-2">
                  <span className="w-7 h-7 rounded-full bg-slate-900 text-white font-black text-sm flex items-center justify-center">{idx + 1}</span>
                  <span className="text-2xl font-black text-emerald-600">{price}</span>
                  <button aria-label="تجاهل" onClick={() => onDismiss(t)} className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center"><X size={13} /></button>
                </div>
                <div className="space-y-1.5 text-right border-r-4 border-emerald-500 pr-3">
                  <p className="font-black text-sm text-slate-900 truncate"><span className="text-[10px] font-bold text-emerald-600 ml-1">من</span>{t.from}</p>
                  <p className="font-black text-sm text-slate-900 truncate"><span className="text-[10px] font-bold text-orange-500 ml-1">إلى</span>{t.to}</p>
                </div>
                <p className="text-[11px] font-bold text-slate-500 text-right mt-1.5 flex items-center gap-2">
                  <span className="flex items-center gap-1"><Clock size={11} />{t.time}</span>
                  <span className="flex items-center gap-1"><MapPin size={11} />{where}</span>
                  <span>{t.userName}</span>
                </p>
                <div className="mt-3 space-y-2">
                  <button onClick={() => onOffer(t)} className="w-full h-11 rounded-xl bg-emerald-500 text-white font-black text-sm flex items-center justify-center gap-1.5"><Car size={15} /> اعرض توصيلة</button>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => onOffer(t, true)} className="h-9 rounded-lg border border-amber-400 text-amber-600 font-black text-xs">اقترح سعر تاني</button>
                    <button onClick={() => onDismiss(t)} className="h-9 rounded-lg bg-slate-100 text-slate-600 font-black text-xs">تجاهل</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-center gap-1.5 mt-2">
          {items.map(({ t }, idx) => (
            <span key={t.id} className={`h-1.5 rounded-full transition-all ${idx === active ? 'w-5 bg-emerald-500' : 'w-1.5 bg-slate-300'}`} />
          ))}
        </div>
      </div>
    </div>
  );
};

export default MultiRequestsPopup;
