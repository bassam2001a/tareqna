import MapPicker from './MapPicker';
import { useEffect, useMemo, useState } from 'react';
import { ALL_PLACES_COORDS } from '../utils/helpers';
import {
  Bell, MapPin, MapPinned, Search, ArrowUpDown, Home, Briefcase, GraduationCap, Plus, Car, ChevronRight, ChevronLeft,
  SlidersHorizontal, CalendarDays, BusFront, Package, Users, X, Lock, Share2, Repeat,
} from 'lucide-react';
import TripCard from './TripCard';
import BesoAssistantModal from './BesoAssistantModal';
import { collection, addDoc, doc, updateDoc, query, where, onSnapshot } from 'firebase/firestore';
import { db, USERS_COLLECTION } from '../firebase';
import { SUPPORTED_AREAS, normalizeArabic } from '../App';

const toTs = (t) => { try { return new Date(`${t.date}T${t.time || '00:00'}`).getTime(); } catch (e) { return 0; } };
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const areaMatch = (a, b) => {
  if (!b) return true;
  if (!a) return false;
  const x = normalizeArabic(a), y = normalizeArabic(b);
  return x === y || x.includes(y) || y.includes(x);
};
const fmtTime = (hhmm) => {
  if (!hhmm) return '';
  const [h, m] = String(hhmm).split(':').map(Number);
  if (Number.isNaN(h)) return hhmm;
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m || 0)} ${h < 12 ? 'ص' : 'م'}`;
};
const initials = (n) => (n || 'م').split(' ').slice(0, 2).map(w => w.charAt(0)).join(' ');
const DAY_LABELS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
// أقرب تاريخ قادم (من النهاردة) بيوافق واحد من أيام المشوار الثابت
const nextCommuteDate = (days) => {
  const d = new Date();
  for (let i = 0; i < 8; i++) { if ((days || []).includes(d.getDay())) return ymd(d); d.setDate(d.getDate() + 1); }
  return ymd(new Date());
};

const nearestArea = (lat, lng) => {
  let best = null, bd = 25;
  SUPPORTED_AREAS.forEach(a => { const c = ALL_PLACES_COORDS[a]; if (!c) return; const dy = (c[0] - lat) * 111, dx = (c[1] - lng) * 96; const d = Math.sqrt(dx * dx + dy * dy); if (d < bd) { bd = d; best = a; } });
  return best;
};

const AreaPicker = ({ title, value, onPick, onClose, onNoArea }) => {
  const [q, setQ] = useState('');
  const [sugg, setSugg] = useState([]);
  const [mapOn, setMapOn] = useState(false);
  const [locating, setLocating] = useState(false);
  const list = SUPPORTED_AREAS.filter(a => !q || normalizeArabic(a).includes(normalizeArabic(q)));
  const pickLL = async (lat, lng, label, pin) => {
    const a = nearestArea(lat, lng);
    if (a) { onPick(a); return; }
    // أي مكان بره المناطق الجاهزة: بنجيب المنطقة والمحافظة من العنوان تلقائي (خدمة مجانية)
    let name = pin ? (pin.district || pin.city || pin.state) : '';
    if (!name) {
      try {
        const r = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=default`);
        const pr = (await r.json())?.features?.[0]?.properties || {};
        name = pr.district || pr.locality || pr.city || pr.county || pr.state || '';
      } catch { /* ignore */ }
    }
    if (name) onPick(name); else { onNoArea && onNoArea(label); onClose(); }
  };
  useEffect(() => {
    if (q.trim().length < 3) { setSugg([]); return; }
    let dead = false;
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q + ' مصر')}&limit=5&bbox=24.5,21.5,37,32.2`);
        const j = await r.json();
        if (dead) return;
        setSugg((j.features || []).map(f => { const p = f.properties || {}; return { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], label: [p.name, p.street, p.district || p.locality, p.city, p.state].filter(Boolean).filter((x, i, arr) => arr.indexOf(x) === i).slice(0, 3).join('، ') }; }).filter(x => x.label));
      } catch { if (!dead) setSugg([]); }
    }, 450);
    return () => { dead = true; clearTimeout(t); };
  }, [q]);
  const myLoc = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(p => { setLocating(false); pickLL(p.coords.latitude, p.coords.longitude, 'موقعي'); }, () => setLocating(false), { enableHighAccuracy: true, timeout: 10000 });
  };
  return (
    <div className="fixed inset-0 z-[300] bg-slate-950/60 flex items-end" onClick={onClose}>
      <div dir="rtl" onClick={e => e.stopPropagation()} className="bg-white w-full max-h-[80dvh] rounded-t-3xl flex flex-col">
        <div className="p-4 flex items-center justify-between">
          <h3 className="font-black text-lg">{title}</h3>
          <button aria-label="إغلاق" onClick={onClose} className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center"><X size={16} /></button>
        </div>
        <div className="px-4 pb-2"><input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="اكتب منطقة أو عنوان" className="w-full h-12 rounded-2xl bg-slate-50 border border-slate-200 px-4 font-bold outline-none" /></div>
        <div className="px-4 pb-2 flex gap-2">
          <button onClick={() => setMapOn(true)} className="flex-1 h-11 rounded-xl bg-emerald-50 text-emerald-800 font-black text-sm flex items-center justify-center gap-1.5"><MapPinned size={15} /> اختار من الخريطة</button>
          <button onClick={myLoc} disabled={locating} className="flex-1 h-11 rounded-xl bg-slate-100 text-slate-800 font-black text-sm flex items-center justify-center gap-1.5 disabled:opacity-60"><MapPin size={15} /> {locating ? 'بحدد...' : 'موقعي الحالي'}</button>
        </div>
        <div className="overflow-y-auto px-2 pb-6">
          {value && <button onClick={() => onPick('')} className="w-full text-right px-4 py-3 font-bold text-rose-600">مسح الاختيار</button>}
          {list.map(a => (
            <button key={a} onClick={() => onPick(a)} className={`w-full text-right px-4 py-3 font-bold rounded-xl ${a === value ? 'bg-emerald-50 text-emerald-700' : 'text-slate-800'}`}>{a}</button>
          ))}
          {sugg.length > 0 && <p className="px-4 pt-3 pb-1 text-xs font-black text-slate-400">عناوين من الخريطة</p>}
          {sugg.map((x, i) => (
            <button key={i} onClick={() => pickLL(x.lat, x.lng, x.label)} className="w-full text-right px-4 py-3 font-bold rounded-xl text-slate-800 flex items-center gap-2"><MapPin size={14} className="text-emerald-600 shrink-0" /><span className="truncate">{x.label}</span></button>
          ))}
        </div>
      </div>
      {mapOn && <div onClick={e => e.stopPropagation()}><MapPicker title={title} onClose={() => setMapOn(false)} onConfirm={(pin) => { setMapOn(false); pickLL(pin.lat, pin.lng, pin.label, pin); }} /></div>}
    </div>
  );
};

const RiderHome = ({
  user, userData, isGuest, isAdmin, isDarkMode, realTrips = [], stations = [], links = [], transit = null,
  openChatFromTrip, onOpenPublicProfile, triggerToast, setHomeCategory, setViewMode, onPost, onOpenNotifications,
  unread = 0, onOpenProfile, onOpenArea, onOpenGroups, onLogin, userAreas = [], version = '', logo = null,
}) => {
  const [screen, setScreen] = useState('home'); // home | results
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [picker, setPicker] = useState(null); // 'from' | 'to'
  const [timeSel, setTimeSel] = useState('now'); // 'now' | 'HH:MM' | 'date'
  const [pickDate, setPickDate] = useState('');
  const [showDate, setShowDate] = useState(false);
  const [sort, setSort] = useState('near'); // near | cheap
  const [under30, setUnder30] = useState(false);
  const [type, setType] = useState('offer');
  const [filters, setFilters] = useState({ verified: false, females: false, ac: false });
  const [showFilters, setShowFilters] = useState(false);
  const [beso, setBeso] = useState(false);
  const [myAlerts, setMyAlerts] = useState([]);
  const [showCommuteEdit, setShowCommuteEdit] = useState(false);
  const [commuteDraft, setCommuteDraft] = useState(null);
  const [commutePicker, setCommutePicker] = useState(null); // 'from' | 'to' جوه محرر المشوار الثابت

  // طرقك المفضلة: تنبيهات الخطوط المحفوظة (trip_alerts) بتتتابع لحظيًا
  useEffect(() => {
    if (!user || isGuest) { setMyAlerts([]); return undefined; }
    const q = query(collection(db, 'trip_alerts'), where('userId', '==', user.uid), where('active', '==', true));
    return onSnapshot(q, (snap) => setMyAlerts(snap.docs.map(d => ({ id: d.id, ...d.data() }))), () => {});
  }, [user, isGuest]);

  const commute = userData?.commute && userData.commute.from && userData.commute.to ? userData.commute : null;

  const places = userData?.savedPlaces || {};
  const savedList = [
    { k: 'home', label: 'البيت', icon: Home, v: places.home },
    { k: 'work', label: 'الشغل', icon: Briefcase, v: places.work },
    { k: 'university', label: 'الجامعة', icon: GraduationCap, v: places.university },
  ].filter(p => p.v);

  const now = Date.now();
  const upcoming = useMemo(() => (realTrips || []).filter(t => t && t.category === 'travel' && t.status !== 'cancelled' && t.status !== 'completed' && toTs(t) >= now - 30 * 60000), [realTrips, now]);
  const offers = upcoming.filter(t => t.type === 'offer' && Number(t.seats) > 0);

  const route = (list) => list.filter(t => areaMatch(t.from, from) && areaMatch(t.to, to));
  const routed = route(type === 'offer' ? offers : upcoming.filter(t => t.type === 'request'));

  const nextTimes = useMemo(() => {
    const seen = []; routed.slice().sort((a, b) => toTs(a) - toTs(b)).forEach(t => { if (t.time && !seen.includes(t.time)) seen.push(t.time); });
    return seen.slice(0, 2);
  }, [routed]);

  const results = useMemo(() => {
    let r = routed;
    if (timeSel === 'date' && pickDate) r = r.filter(t => t.date === pickDate);
    else if (timeSel !== 'now' && timeSel !== 'date') r = r.filter(t => t.time === timeSel);
    if (under30) r = r.filter(t => Number(t.cost || t.price) > 0 && Number(t.cost || t.price) < 30);
    if (filters.verified) r = r.filter(t => t.verified);
    if (filters.females) r = r.filter(t => t.preferences?.femalesOnly);
    if (filters.ac) r = r.filter(t => t.preferences?.ac);
    return r.slice().sort((a, b) => sort === 'cheap' ? (Number(a.cost || a.price) || 9e9) - (Number(b.cost || b.price) || 9e9) : toTs(a) - toTs(b));
  }, [routed, timeSel, pickDate, under30, filters, sort]);

  const nearby = useMemo(() => {
    let r = offers;
    if (userAreas.length) { const m = r.filter(t => userAreas.some(a => areaMatch(t.from, a) || areaMatch(t.to, a))); if (m.length) r = m; }
    return r.slice().sort((a, b) => toTs(a) - toTs(b)).slice(0, 2);
  }, [offers, userAreas]);

  const myReqs = useMemo(() => upcoming.filter(t => t.type === 'request' && user && t.userId === user.uid).sort((a, b) => toTs(a) - toTs(b)), [upcoming, user]);
  const cancelMyReq = async (t) => { try { await updateDoc(doc(db, 'khodni_maak_trips', t.id), { status: 'cancelled' }); triggerToast('اتلغى الطلب'); } catch (e) { triggerToast('حصل خطأ'); } };
  const today = new Date();
  const dateLine = today.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
  const areaLine = userAreas.length ? userAreas[0] : 'كل المناطق';

  const tapPlace = (v) => { if (!from) setFrom(v); else if (!to && v !== from) setTo(v); else { setFrom(v); setTo(''); } };
  const go = () => { setScreen('results'); };
  const setAlert = async () => {
    if (isGuest || !user) return triggerToast('سجل دخولك الأول علشان التنبيهات تشتغل');
    const f = from || userAreas[0];
    if (!f || !to) return triggerToast('اختار من فين ورايح فين الأول');
    if (myAlerts.some(a => areaMatch(a.from, f) && areaMatch(a.to, to))) return triggerToast('التنبيه متفعل على الخط ده بالفعل');
    try { await addDoc(collection(db, 'trip_alerts'), { userId: user.uid, userName: user.displayName || userData?.name || 'مستخدم', from: f, to, category: 'travel', createdAt: new Date(), active: true }); triggerToast('تمام، هنبلغك أول ما رحلة تظهر على الخط ده'); }
    catch (e) { triggerToast('حصل خطأ أثناء تفعيل التنبيه'); }
  };
  const removeAlert = async (a) => {
    try { await updateDoc(doc(db, 'trip_alerts', a.id), { active: false }); triggerToast('اتوقف التنبيه على الخط ده'); }
    catch (e) { triggerToast('حصل خطأ'); }
  };

  // مشوارك الثابت (شغل/جامعة): بيتحفظ على الحساب وبيعمل تنبيه على الخط تلقائي
  const openCommuteEdit = () => {
    setCommuteDraft(commute ? { label: commute.label || 'الشغل', from: commute.from, to: commute.to, days: [...(commute.days || [])], time: commute.time || '' } : { label: 'الشغل', from: '', to: '', days: [], time: '' });
    setShowCommuteEdit(true);
  };
  const saveCommute = async () => {
    const d = commuteDraft;
    if (!d || !d.from || !d.to) return triggerToast('حدد خط المشوار: من فين لفين');
    if (!d.days.length) return triggerToast('اختار أيام المشوار في الأسبوع');
    if (!d.time) return triggerToast('حدد وقت التحرك');
    try {
      await updateDoc(doc(db, USERS_COLLECTION, user.uid), { commute: { label: d.label, from: d.from, to: d.to, days: d.days, time: d.time } });
      if (!myAlerts.some(a => areaMatch(a.from, d.from) && areaMatch(a.to, d.to))) {
        try { await addDoc(collection(db, 'trip_alerts'), { userId: user.uid, userName: user.displayName || userData?.name || 'مستخدم', from: d.from, to: d.to, category: 'travel', createdAt: new Date(), active: true }); } catch (e) { /* ignore */ }
      }
      setShowCommuteEdit(false);
      triggerToast('اتحفظ مشوارك الثابت، وهنبلغك بأي رحلة على الخط ده');
    } catch (e) { triggerToast('حصل خطأ أثناء الحفظ'); }
  };
  const postCommute = (mode) => {
    if (!commute) return;
    const dt = nextCommuteDate(commute.days);
    if (mode === 'offer') onPost && onPost('offer', commute.from, commute.to, { time: commute.time, date: dt, recurring: true, recurDays: commute.days });
    else onPost && onPost('request', commute.from, commute.to, { time: commute.time, date: dt });
  };
  const swap = () => { setFrom(to); setTo(from); };

  const Header = (
    <div className="flex items-center justify-between mb-3">
      {isGuest
        ? <button onClick={onLogin} className="h-11 px-4 rounded-2xl bg-emerald-700 text-white text-sm font-black">دخول</button>
        : <button aria-label="الإشعارات" onClick={onOpenNotifications} className="relative w-11 h-11 rounded-2xl bg-white border border-slate-200 flex items-center justify-center">
            <Bell size={19} className="text-slate-700" />
            {unread > 0 && <span className="absolute top-2 right-2.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white" />}
          </button>}
      <div className="flex items-center gap-2.5">
        <div className="text-right">
          <h1 className="text-xl font-black text-slate-900 leading-tight">طريقنا</h1>
          <button onClick={onOpenArea} className="text-[11px] font-bold text-slate-500 block">{dateLine} · {areaLine} · <span dir="ltr">{version}</span></button>
        </div>
        {logo ? <img src={logo} alt="" className="w-11 h-11 rounded-2xl object-contain bg-white border border-slate-200" />
          : <span className="w-11 h-11 rounded-2xl bg-[#0b6b52] text-white flex items-center justify-center font-black text-lg shadow-sm">ط</span>}
      </div>
    </div>
  );

  const cardProps = { user, isAdmin, isDarkMode, openChatFromTrip, triggerToast, onOpenPublicProfile };

  if (screen === 'results') {
    const dateText = timeSel === 'date' && pickDate ? new Date(pickDate + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }) : 'كل المواعيد القادمة';
    return (
      <div dir="rtl" className="flex-1 w-full max-w-md mx-auto px-4 pt-4 pb-48 bg-[#f6f8f7] min-h-full">
        <div className="flex items-center justify-between gap-3 mb-4">
          <button aria-label="فلاتر" onClick={() => setShowFilters(s => !s)} className="w-11 h-11 rounded-2xl bg-white border border-slate-200 flex items-center justify-center shrink-0"><SlidersHorizontal size={18} /></button>
          <div className="flex-1 min-w-0 text-right">
            <h2 className="text-2xl font-black text-slate-900">{type === 'offer' ? 'رحلات متاحة' : 'طلبات الركاب'}</h2>
            <p className="text-xs font-bold text-slate-500 truncate">{from || 'أي مكان'} ← {to || 'أي مكان'}</p>
          </div>
          <button aria-label="رجوع" onClick={() => setScreen('home')} className="w-11 h-11 rounded-2xl bg-white border border-slate-200 flex items-center justify-center shrink-0"><ChevronRight size={20} /></button>
        </div>

        {showFilters && (
          <div className="rounded-2xl bg-white border border-slate-200 p-3 mb-3 flex flex-wrap gap-2">
            {[['verified', 'موثقين فقط'], ['females', 'بنات فقط'], ['ac', 'تكييف']].map(([k, l]) => (
              <button key={k} onClick={() => setFilters(f => ({ ...f, [k]: !f[k] }))} className={`px-3.5 h-9 rounded-full text-xs font-black border ${filters[k] ? 'bg-[#0b6b52] text-white border-[#0b6b52]' : 'bg-white text-slate-700 border-slate-200'}`}>{l}</button>
            ))}
            <button onClick={() => setType(t => t === 'offer' ? 'request' : 'offer')} className="px-3.5 h-9 rounded-full text-xs font-black border bg-white text-slate-700 border-slate-200">{type === 'offer' ? 'اعرض طلبات الركاب' : 'اعرض رحلات السواقين'}</button>
          </div>
        )}

        <div className="rounded-2xl bg-[#eef4f1] border border-emerald-900/10 p-3 flex items-center gap-3 mb-3">
          <span className="w-10 h-10 rounded-xl bg-white text-emerald-800 flex items-center justify-center shrink-0"><CalendarDays size={18} /></span>
          <span className="flex-1 min-w-0 text-right">
            <span className="block font-black text-sm truncate">{dateText}</span>
            <span className="block text-[11px] font-bold text-slate-500">{results.length} رحلة متاحة</span>
          </span>
          <button onClick={() => setShowDate(s => !s)} className="text-xs font-black text-emerald-800">تعديل</button>
        </div>
        {showDate && (
          <div className="flex items-center gap-2 mb-3">
            <input type="date" min={ymd(today)} value={pickDate} onChange={e => { setPickDate(e.target.value); setTimeSel(e.target.value ? 'date' : 'now'); }} className="flex-1 h-11 rounded-xl border border-slate-200 bg-white px-3 font-bold" />
            <button onClick={() => { setPickDate(''); setTimeSel('now'); setShowDate(false); }} className="h-11 px-3 rounded-xl bg-white border border-slate-200 text-xs font-black">كل المواعيد</button>
          </div>
        )}

        <div className="flex gap-2 mb-4 overflow-x-auto [&::-webkit-scrollbar]:hidden flex-row-reverse justify-end">
          <button onClick={() => setSort('near')} className={`shrink-0 px-5 h-10 rounded-full text-sm font-black ${sort === 'near' ? 'bg-[#0b6b52] text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>الأقرب</button>
          <button onClick={() => setSort('cheap')} className={`shrink-0 px-5 h-10 rounded-full text-sm font-black ${sort === 'cheap' ? 'bg-[#0b6b52] text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>الأرخص</button>
          <button onClick={() => setUnder30(u => !u)} className={`shrink-0 px-5 h-10 rounded-full text-sm font-black ${under30 ? 'bg-[#0b6b52] text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>أقل من 30 ج.م</button>
        </div>

        <div className="space-y-3">
          {results.map(t => <TripCard key={t.id} trip={t} showRoute={false} {...cardProps} />)}
          {results.length === 0 && (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <Car size={36} className="mx-auto text-slate-300 mb-2" />
              <p className="font-black">مفيش رحلات مطابقة دلوقتي</p>
              <p className="text-xs font-bold text-slate-500 mt-1">جرب تغيّر المكان أو الوقت، أو اسأل بيسو عن خط مواصلات بديل.</p>
              <div className="flex gap-2 justify-center mt-4">
                <button onClick={() => setBeso(true)} className="px-4 h-10 rounded-xl bg-[#0b6b52] text-white text-sm font-black">اسأل بيسو</button>
                <button onClick={setAlert} className="px-4 h-10 rounded-xl bg-white border border-slate-300 text-sm font-black flex items-center gap-1"><Bell size={13} /> بلّغني</button>
                {!isGuest && <button onClick={() => onPost && onPost('request', from, to)} className="px-4 h-10 rounded-xl bg-white border border-slate-300 text-sm font-black">اطلب رحلة</button>}
              </div>
            </div>
          )}
        </div>

        <button onClick={() => setBeso(true)} className="w-full mt-5 rounded-2xl bg-[#eef4f1] border border-emerald-900/10 p-3.5 flex items-center gap-3 text-right">
          <span className="w-10 h-10 rounded-xl bg-white text-emerald-800 flex items-center justify-center shrink-0"><BusFront size={18} /></span>
          <span className="flex-1"><span className="block font-black text-sm">مفيش رحلة في وقتك؟</span><span className="block text-xs font-bold text-slate-500">شوف خطوط المواصلات لنفس المشوار</span></span>
          <ChevronLeft size={16} className="text-slate-400" />
        </button>
        {beso && <BesoAssistantModal stations={stations} links={links} transit={transit} isDarkMode={isDarkMode} onClose={() => setBeso(false)} userAreas={userAreas} user={user} isAdmin={isAdmin} />}
      </div>
    );
  }

  const timeChips = [{ id: 'now', label: 'دلوقتي' }, ...nextTimes.map(t => ({ id: t, label: fmtTime(t) })), { id: 'date', label: 'وقت تاني' }];

  return (
    <div dir="rtl" className="flex-1 w-full max-w-md mx-auto px-4 pt-4 pb-48 bg-[#f6f8f7] min-h-full">
      {Header}
      <h2 className="text-2xl font-black text-slate-900 mb-3">تروح فين النهاردة؟</h2>

      <div className="rounded-3xl bg-white border border-slate-200 p-4 flex items-center gap-3 shadow-sm">
        <button aria-label="اعكس الاتجاه" onClick={swap} className="w-11 h-11 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0"><ArrowUpDown size={17} /></button>
        <div className="flex-1 min-w-0">
          <button onClick={() => setPicker('from')} className="w-full flex items-center gap-3 text-right">
            <span className="flex-1 min-w-0"><span className="block text-[11px] font-bold text-slate-500">من</span><span className={`block font-black text-lg truncate ${from ? 'text-slate-900' : 'text-slate-400'}`}>{from || 'اختار مكانك'}</span></span>
            <span className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0"><MapPin size={17} /></span>
          </button>
          <div className="border-t border-slate-200 my-2.5" />
          <button onClick={() => setPicker('to')} className="w-full flex items-center gap-3 text-right">
            <span className="flex-1 min-w-0"><span className="block text-[11px] font-bold text-slate-500">إلى</span><span className={`block font-black text-lg truncate ${to ? 'text-slate-900' : 'text-slate-400'}`}>{to || 'اختار وجهتك'}</span></span>
            <span className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0"><MapPin size={17} /></span>
          </button>
        </div>
      </div>

      <div className="flex gap-2 mt-3 flex-wrap justify-start">
        {timeChips.map(c => (
          <button key={c.id} onClick={() => { setTimeSel(c.id); if (c.id === 'date') { setScreen('results'); setShowDate(true); } }} className={`px-5 h-11 rounded-full text-sm font-black border ${timeSel === c.id ? 'bg-[#0b6b52] text-white border-[#0b6b52]' : 'bg-white text-slate-800 border-slate-200'}`}>{c.label}</button>
        ))}
      </div>

      <button onClick={go} className="w-full h-14 rounded-2xl bg-[#0b6b52] text-white font-black text-lg mt-3 flex items-center justify-center gap-2 shadow-sm"><Search size={18} /> ابحث عن رحلة</button>

      {from && to && !isGuest && !myAlerts.some(a => areaMatch(a.from, from) && areaMatch(a.to, to)) && (
        <button onClick={setAlert} className="w-full mt-2 h-11 rounded-2xl bg-white border border-slate-200 text-sm font-black flex items-center justify-center gap-2 text-slate-700">
          <Bell size={15} className="text-emerald-700" /> بلّغني بأي رحلة على خط {from} ← {to}
        </button>
      )}

      <div className="flex gap-2 mt-3 flex-wrap">
        <button onClick={() => { setViewMode('list'); setHomeCategory('parcel'); }} className="px-4 h-10 rounded-full bg-white border border-slate-200 text-xs font-black flex items-center gap-1.5"><Package size={13} /> توصيل</button>
        <button onClick={() => { setViewMode('list'); setHomeCategory('stations'); }} className="px-4 h-10 rounded-full bg-white border border-slate-200 text-xs font-black flex items-center gap-1.5"><BusFront size={13} /> مواقف مصر</button>
        <button onClick={() => setViewMode('map')} className="px-4 h-10 rounded-full bg-white border border-slate-200 text-xs font-black flex items-center gap-1.5"><MapPinned size={13} /> الخريطة</button>
        {onOpenGroups && !isGuest && <button onClick={onOpenGroups} className="px-4 h-10 rounded-full bg-white border border-slate-200 text-xs font-black flex items-center gap-1.5"><Users size={13} /> المجموعات</button>}
      </div>

      {!isGuest && (
        <div className="mt-4 rounded-3xl bg-white border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between mb-1.5">
            <button onClick={openCommuteEdit} className="text-xs font-black text-emerald-800">{commute ? 'تعديل' : 'حدده دلوقتي'}</button>
            <h3 className="font-black text-slate-900 flex items-center gap-1.5">مشوارك الثابت <Repeat size={15} className="text-emerald-700" /></h3>
          </div>
          {commute ? (
            <>
              <p className="text-sm font-black text-slate-800 text-right">{commute.from} ← {commute.to}</p>
              <p className="text-xs font-bold text-slate-500 text-right mt-0.5">{commute.label ? `${commute.label} · ` : ''}{[...commute.days].sort((a, b) => a - b).map(d => DAY_LABELS[d]).join('، ')} · {fmtTime(commute.time)}</p>
              <div className="flex gap-2 mt-3">
                <button onClick={() => { setFrom(commute.from); setTo(commute.to); go(); }} className="flex-1 h-10 rounded-xl bg-[#0b6b52] text-white text-sm font-black">دور على رحلة</button>
                <button onClick={() => postCommute('request')} className="flex-1 h-10 rounded-xl bg-white border border-slate-300 text-sm font-black">اطلبه كراكب</button>
                <button onClick={() => postCommute('offer')} className="flex-1 h-10 rounded-xl bg-white border border-emerald-600 text-emerald-800 text-sm font-black">انشره كسواق</button>
              </div>
            </>
          ) : (
            <button onClick={openCommuteEdit} className="w-full text-right">
              <p className="text-xs font-bold text-slate-500 leading-relaxed">مشوار شغلك أو جامعتك بيتكرر كل أسبوع؟ حدده مرة واحدة، وهندورلك عليه ونبلغك بأي رحلة على الخط.</p>
            </button>
          )}
        </div>
      )}

      {!isGuest && myAlerts.length > 0 && (
        <div className="mt-5">
          <h3 className="font-black text-slate-900 mb-2 text-right">طرقك المفضلة</h3>
          <div className="space-y-2">
            {myAlerts.map(a => (
              <div key={a.id} className="rounded-2xl bg-white border border-slate-200 p-3.5 flex items-center gap-3">
                <button onClick={() => removeAlert(a)} className="h-9 px-3 rounded-xl border border-slate-300 text-xs font-black text-rose-600 shrink-0">إيقاف</button>
                <button onClick={() => { setFrom(a.from); setTo(a.to); go(); }} className="flex-1 min-w-0 text-right">
                  <span className="block font-black text-sm truncate">{a.from} ← {a.to}</span>
                  <span className="block text-xs font-bold text-slate-500">هنبلغك بأي رحلة جديدة على الخط ده</span>
                </button>
                <Bell size={15} className="text-emerald-700 shrink-0" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* أماكنك المحفوظة مخفية من الرئيسية بطلب بسام، والبيانات والتعديل لسه من الحساب */}
      {false && !isGuest && (
        <>
          <div className="flex items-center justify-between mt-5 mb-2">
            <button onClick={onOpenProfile} className="text-xs font-black text-emerald-800">تعديل</button>
            <h3 className="font-black text-slate-900">أماكنك المحفوظة</h3>
          </div>
          <div className="flex gap-2 flex-wrap">
            {savedList.length === 0 && <button onClick={onOpenProfile} className="px-4 h-11 rounded-full bg-[#e9f1ee] text-emerald-900 text-sm font-black">ضيف بيتك وشغلك بضغطة واحدة</button>}
            {savedList.map(p => (
              <button key={p.k} onClick={() => tapPlace(p.v)} className="px-4 h-11 rounded-full bg-[#e9f1ee] text-emerald-900 text-sm font-black flex items-center gap-1.5"><p.icon size={14} /> {p.label} · {p.v}</button>
            ))}
          </div>
        </>
      )}

      {myReqs.length > 0 && (
        <div className="mt-5">
          <h3 className="font-black text-slate-900 mb-2 text-right">طلباتك</h3>
          <div className="space-y-2">
            {myReqs.map(t => (
              <div key={t.id} className="rounded-2xl bg-white border border-slate-200 p-3.5 flex items-center gap-3">
                <button onClick={() => cancelMyReq(t)} className="h-9 px-3 rounded-xl border border-slate-300 text-xs font-black text-slate-700 shrink-0">إلغاء</button>
                <span className="flex-1 min-w-0 text-right">
                  <span className="block font-black text-sm truncate">{t.from} ← {t.to}</span>
                  <span className="block text-xs font-bold text-slate-500">{fmtTime(t.time)} · {t.date}</span>
                </span>
                <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 shrink-0">مستني سواق</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between mt-5 mb-2">
        <button onClick={() => { setFrom(''); setTo(''); go(); }} className="text-xs font-black text-emerald-800">كل الرحلات</button>
        <h3 id="rider-nearby" className="font-black text-slate-900">رحلات قريبة منك</h3>
      </div>
      {nearby.length > 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 shadow-sm divide-y divide-slate-100">
          {nearby.map(t => {
            const price = t.cost || t.price;
            return (
              <button key={t.id} onClick={() => { setFrom(t.from); setTo(t.to); go(); }} className="w-full p-3.5 flex items-center gap-3 text-right">
                <span className="w-11 h-11 rounded-xl bg-[#dcebe5] text-[#0b4f3c] font-black flex items-center justify-center shrink-0 text-sm">{initials(t.userName)}</span>
                <span className="flex-1 min-w-0">
                  <span className="block font-black text-slate-900 truncate">{t.from} ← {t.to}</span>
                  <span className="block text-xs font-bold text-slate-500 truncate">{(t.userName || '').split(' ').slice(0, 2).join(' ')} · {fmtTime(t.time)} · {Number(t.seats) === 1 ? 'كرسي واحد' : `${t.seats} كراسي`}</span>
                </span>
                {price ? <span className="font-black text-xl text-slate-900 shrink-0">{price}<span className="text-[11px] font-bold text-slate-500 mr-0.5"> ج.م</span></span> : null}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="rounded-3xl bg-white border border-dashed border-slate-300 p-6 text-center">
          <p className="font-black">مفيش رحلات قريبة دلوقتي</p>
          <button onClick={() => setBeso(true)} className="mt-2 text-sm font-black text-emerald-800">اسأل بيسو عن خط مواصلات</button>
        </div>
      )}


      <button
        onClick={() => {
          const text = 'جرب تطبيق طريقنا: رحلات مشتركة بين ناس موثقين وشات بأرقام مخفية. ' + (typeof window !== 'undefined' ? window.location.origin : '');
          if (navigator.share) navigator.share({ title: 'طريقنا', text }).catch(() => {}); else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`);
        }}
        className="w-full mt-4 rounded-2xl bg-[#0b2a22] text-white p-4 flex items-center gap-3 text-right"
      >
        <span className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center shrink-0"><Share2 size={18} /></span>
        <span className="flex-1"><span className="block font-black">ادعُ أصحابك على واتساب</span><span className="block text-xs text-slate-300 font-bold">كل ما الناس تزيد، الرحلات تكتر</span></span>
      </button>

      {picker && <AreaPicker title={picker === 'from' ? 'من فين؟' : 'رايح فين؟'} value={picker === 'from' ? from : to} onPick={(a) => { picker === 'from' ? setFrom(a) : setTo(a); setPicker(null); }} onNoArea={(l) => triggerToast && triggerToast('مفيش منطقة مدعومة قريبة من ' + (l || 'المكان ده'))} onClose={() => setPicker(null)} />}
      {beso && <BesoAssistantModal stations={stations} links={links} transit={transit} isDarkMode={isDarkMode} onClose={() => setBeso(false)} userAreas={userAreas} user={user} isAdmin={isAdmin} />}

      {showCommuteEdit && commuteDraft && (
        <div className="fixed inset-0 z-[300] bg-slate-950/60 flex items-end" onClick={() => setShowCommuteEdit(false)}>
          <div dir="rtl" onClick={e => e.stopPropagation()} className="bg-white w-full max-h-[85dvh] rounded-t-3xl p-4 overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <button aria-label="إغلاق" onClick={() => setShowCommuteEdit(false)} className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center"><X size={16} /></button>
              <h3 className="font-black text-lg">مشوارك الثابت</h3>
            </div>
            <div className="flex gap-2 mb-3">
              {['الشغل', 'الجامعة', 'مشوار تاني'].map(l => (
                <button key={l} onClick={() => setCommuteDraft(d => ({ ...d, label: l }))} className={`flex-1 h-10 rounded-xl text-xs font-black border ${commuteDraft.label === l ? 'bg-[#0b6b52] text-white border-[#0b6b52]' : 'bg-white text-slate-700 border-slate-200'}`}>{l}</button>
              ))}
            </div>
            <div className="space-y-2 mb-3">
              <button onClick={() => setCommutePicker('from')} className="w-full h-12 rounded-2xl bg-slate-50 border border-slate-200 px-4 flex items-center gap-3 text-right">
                <MapPin size={16} className="text-emerald-700 shrink-0" />
                <span className="flex-1 min-w-0"><span className="block text-[11px] font-bold text-slate-500">من</span><span className={`block font-black text-sm truncate ${commuteDraft.from ? 'text-slate-900' : 'text-slate-400'}`}>{commuteDraft.from || 'اختار مكان التحرك'}</span></span>
              </button>
              <button onClick={() => setCommutePicker('to')} className="w-full h-12 rounded-2xl bg-slate-50 border border-slate-200 px-4 flex items-center gap-3 text-right">
                <MapPin size={16} className="text-orange-500 shrink-0" />
                <span className="flex-1 min-w-0"><span className="block text-[11px] font-bold text-slate-500">إلى</span><span className={`block font-black text-sm truncate ${commuteDraft.to ? 'text-slate-900' : 'text-slate-400'}`}>{commuteDraft.to || 'اختار الوجهة'}</span></span>
              </button>
            </div>
            <p className="text-[11px] font-black text-slate-500 mb-1.5 text-right">أيام المشوار في الأسبوع</p>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {DAY_LABELS.map((l, d) => (
                <button key={d} onClick={() => setCommuteDraft(prev => ({ ...prev, days: prev.days.includes(d) ? prev.days.filter(x => x !== d) : [...prev.days, d] }))} className={`px-3.5 py-2 rounded-full text-xs font-black border ${commuteDraft.days.includes(d) ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 text-slate-500 border-slate-200'}`}>{l}</button>
              ))}
            </div>
            <p className="text-[11px] font-black text-slate-500 mb-1.5 text-right">وقت التحرك</p>
            <input type="time" value={commuteDraft.time} onChange={e => setCommuteDraft(d => ({ ...d, time: e.target.value }))} className="w-full h-12 rounded-2xl bg-slate-50 border border-slate-200 px-4 font-black outline-none mb-4" />
            <button onClick={saveCommute} className="w-full h-12 rounded-2xl bg-[#0b6b52] text-white font-black">احفظ المشوار</button>
            <p className="text-[11px] font-bold text-slate-400 mt-2 text-center">هنفعّل تنبيه تلقائي على الخط ده، تقدر توقفه من طرقك المفضلة.</p>
          </div>
        </div>
      )}
      {commutePicker && <AreaPicker title={commutePicker === 'from' ? 'المشوار من فين؟' : 'المشوار رايح فين؟'} value={commutePicker === 'from' ? commuteDraft.from : commuteDraft.to} onPick={(a) => { setCommuteDraft(d => (commutePicker === 'from' ? { ...d, from: a } : { ...d, to: a })); setCommutePicker(null); }} onNoArea={(l) => triggerToast && triggerToast('مفيش منطقة مدعومة قريبة من ' + (l || 'المكان ده'))} onClose={() => setCommutePicker(null)} />}
    </div>
  );
};

export default RiderHome;
