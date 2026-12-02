import React, { useState, useEffect, useMemo } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signInAnonymously, updateProfile, signOut, GoogleAuthProvider, signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { collection, onSnapshot, doc, getDoc, getDocsFromServer, setDoc, addDoc, updateDoc, serverTimestamp, increment, writeBatch, query, where, getDocs, arrayUnion } from 'firebase/firestore';
import RequestsScreen from './components/RequestsScreen';
import GroupsScreen from './components/GroupsScreen';
import RatingScreen, { ratingKey } from './components/RatingScreen';
import DriverDashboard from './components/DriverDashboard';
import { Loader2, ChevronRight, Car, User, Home, CheckCircle2, Plus, X, Lock, MapPin, Bell, Search, Check, Route, ChevronDown, ChevronUp, Sparkles, LocateFixed } from 'lucide-react';

import { auth, db, APP_COLLECTION_NAME, USERS_COLLECTION, STATIONS_COLLECTION, LINKS_COLLECTION, ADMINS_COLLECTION } from './firebase';
import { safeMillis, useEgyptianLocation, nearestSupportedArea } from './utils/helpers';
import { sendPush, pushSupported, isIosNotInstalled, enablePush } from './utils/push';
import { askLocation, permAsked, markPermAsked, locState } from './utils/perm';
import { alertUser, setUnreadBadge, askNotifyPermissionOnce } from './utils/notify';

import HomeScreen from './screens/HomeScreen';
import RiderHome from './components/RiderHome';
import NearbyRequestPopup from './components/NearbyRequestPopup';
import MapPicker from './components/MapPicker';
import { ALL_PLACES_COORDS } from './utils/helpers';
import ProfileScreen from './screens/ProfileScreen';
import ChatModal from './components/ChatModal';
import { resumeShareRelays } from './utils/shareLink';
import LiveTrackerBar from './components/LiveTrackerBar';
import FairPriceHint from './components/FairPriceHint';
import VerifyModal from './components/VerifyModal'; 
import AdminPanel from './components/AdminPanel';   
import StationModal from './components/StationModal'; 
import PublicProfileModal from './components/PublicProfileModal';
import { useTransitData } from './components/BesoAssistantModal';

import { SUPPORTED_AREAS } from './utils/gisConstants';
export { SUPPORTED_AREAS };

export const NEARBY_AREAS_MAP = {
  'حدائق أكتوبر': ['مدينة 6 أكتوبر', 'حدائق الأهرام', 'الشيخ زايد', 'الهرم', 'فيصل', 'الفيوم'],
  'حدائق الأهرام': ['الهرم', 'فيصل', 'حدائق أكتوبر', 'مدينة 6 أكتوبر', 'الشيخ زايد'],
  'مدينة 6 أكتوبر': ['الشيخ زايد', 'حدائق أكتوبر', 'القرية الذكية', 'حدائق الأهرام', 'الهرم'],
  'الشيخ زايد': ['مدينة 6 أكتوبر', 'القرية الذكية', 'حدائق أكتوبر', 'المهندسين', 'الدقي'],
  'القرية الذكية': ['الشيخ زايد', 'مدينة 6 أكتوبر', 'المهندسين', 'الدقي'],
  'فيصل': ['الهرم', 'حدائق الأهرام', 'الدقي', 'المهندسين', 'وسط البلد'],
  'الهرم': ['فيصل', 'حدائق الأهرام', 'الدقي', 'المهندسين', 'مدينة 6 أكتوبر'],
  'الدقي': ['المهندسين', 'وسط البلد', 'فيصل', 'الهرم', 'الشيخ زايد'],
  'المهندسين': ['الدقي', 'وسط البلد', 'الشيخ زايد', 'القرية الذكية', 'فيصل'],
  'وسط البلد': ['الدقي', 'المهندسين', 'مدينة نصر', 'مصر الجديدة', 'المعادي'],
  'المعادي': ['حلوان', 'وسط البلد', 'القاهرة الجديدة', 'مدينة نصر'],
  'حلوان': ['المعادي', 'وسط البلد', 'القاهرة الجديدة'],
  'مدينة نصر': ['مصر الجديدة', 'القاهرة الجديدة', 'وسط البلد', 'المعادي'],
  'مصر الجديدة': ['مدينة نصر', 'القاهرة الجديدة', 'وسط البلد'],
  'القاهرة الجديدة': ['مدينة نصر', 'مصر الجديدة', 'المعادي', 'العاصمة الإدارية'],
  'الجيزة': ['الدقي', 'الهرم', 'فيصل', 'المهندسين', 'وسط البلد'],
  'أبو رواش': ['الشيخ زايد', 'القرية الذكية', 'المهندسين'],
  'العباسية': ['وسط البلد', 'مدينة نصر', 'مصر الجديدة'],
  'القليوبية': ['وسط البلد', 'العباسية', 'مصر الجديدة'],
  'العاصمة الإدارية': ['القاهرة الجديدة', 'مدينة نصر', 'مصر الجديدة'],
  'الفيوم': ['حدائق أكتوبر', 'مدينة 6 أكتوبر', 'الهرم', 'فيصل'],
  'مدينة السادات': ['شبين الكوم', 'الشيخ زايد', 'مدينة 6 أكتوبر'],
  'شبين الكوم': ['مدينة السادات', 'القاهرة الجديدة', 'وسط البلد']
};

export const normalizeArabic = (str) => {
  if (!str) return '';
  return String(str)
    .trim()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .toLowerCase();
};

export default function App() {
  const [user, setUser] = useState(null);
  const [userData, setUserData] = useState(null);
  const [isGuest, setIsGuest] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  
  const [activeTab, setActiveTab] = useState('home'); 
  const [homeCategory, setHomeCategory] = useState('travel'); 
  const [viewMode, setViewMode] = useState('list'); 
  const [filterType, setFilterType] = useState('offer'); 
  const [isScrolling, setIsScrolling] = useState(false);

  const [publicProfileUserId, setPublicProfileUserId] = useState(null);
  const [showRouteSelector, setShowRouteSelector] = useState(false);
  const [showExtraPrefs, setShowExtraPrefs] = useState(false);

  useEffect(() => {
    let scrollTimer;
    const handleWindowScroll = () => {
      setIsScrolling(true);
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        setIsScrolling(false);
      }, 250);
    };

    window.addEventListener('scroll', handleWindowScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleWindowScroll);
      clearTimeout(scrollTimer);
    };
  }, []);
  
  const getInitialAreas = () => {
    try {
      const savedList = localStorage.getItem('khodnimaak_areas_list');
      if (savedList) {
        const parsed = JSON.parse(savedList);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      const single = localStorage.getItem('khodnimaak_area');
      if (single) return single.split('، ').filter(Boolean);
    } catch (e) {}
    return [];
  };

  const [userAreas, setUserAreas] = useState(getInitialAreas);
  const [tempSelectedAreas, setTempSelectedAreas] = useState(getInitialAreas);
  const [userArea, setUserArea] = useState(() => getInitialAreas().join('، '));
  // وضع تحديد المنطقة: تلقائي من اللوكيشن المفتوح (افتراضي لما مفيش اختيار يدوي محفوظ) أو يدوي
  const [areaAuto, setAreaAuto] = useState(() => { try { const v = localStorage.getItem('khodnimaak_area_auto'); if (v !== null) return v === '1'; return getInitialAreas().length === 0; } catch (e) { return true; } });
  const [autoLocating, setAutoLocating] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [alertMsg, setAlertMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const [filterFrom, setFilterFrom] = useState(() => localStorage.getItem('khodnimaak_area') || '');
  const [filterTo, setFilterTo] = useState('');
  const [showAreaModal, setShowAreaModal] = useState(false);
  const [areaSearchQuery, setAreaSearchQuery] = useState('');
  const [hideAreaModalFuture, setHideAreaModalFuture] = useState(false);

  const [isDarkMode, setIsDarkMode] = useState(() => {
    try { const stored = localStorage.getItem('khodnimaak_theme'); return stored === 'dark'; } catch (e) { return false; }
  });

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  const [realTrips, setRealTrips] = useState([]); 
  const [stations, setStations] = useState([]); 
  const [links, setLinks] = useState([]); 

  // محرك البحث الذكي المشترك (نفس داتا الأدمن بانل حيّة + إرشادات بيسو) — بيتمرر للشاشات
  const transit = useTransitData({ stations, links, isAdmin });

  // كل المناطق = المناطق المدعومة + أي منطقة موجودة في مواقف الأدمن بانل (عشان مفيش موقف يتخفي بسبب اختلاف الاسم)
  const allAreas = useMemo(() => {
    const set = new Set(SUPPORTED_AREAS);
    (stations || []).forEach(s => {
      if (s && s.status !== 'rejected' && typeof s.location === 'string' && s.location.trim()) set.add(s.location.trim());
    });
    return [...set];
  }, [stations]);
  const [myInbox, setMyInbox] = useState([]);
  const [rateSkip, setRateSkip] = useState(() => { try { return JSON.parse(localStorage.getItem('tq_rate_skip') || '[]'); } catch (e) { return []; } });
  const [appSettings, setAppSettings] = useState({ logo: null, banners: [], bannerText: '' });
  
  const [notifications, setNotifications] = useState([]);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);

  const [selectedStation, setSelectedStation] = useState(null);
  const [activeChat, setActiveChat] = useState(null);
  
  const [showAddModal, setShowAddModal] = useState(false);
  const [showGroups, setShowGroups] = useState(false);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [authForm, setAuthForm] = useState({ 
    name: '', identifier: '', password: '', gender: 'male', accountRole: 'passenger' 
  });
  
  const [mapPick, setMapPick] = useState(null);
  const [showRiderSheet, setShowRiderSheet] = useState(false);
  const [newTrip, setNewTrip] = useState({ 
    type: 'offer', category: 'travel', from: '', fromDetails: '', to: '', toDetails: '', 
    routeAreas: [], date: '', time: '', seats: 1, cost: '', notes: '', 
    allowPhoneContact: false, contactMethod: 'chat', recurring: false, recurDays: [], 
    preferences: { ac: false, noSmoking: false, luggage: false, families: false, femalesOnly: false }
  });

  // فتح الشاشة الصح لما المستخدم يدوس على إشعار (طلب انضمام / رسالة / تحديث)
  const pendingPushOpen = React.useRef(null);
  useEffect(() => {
    try { const sp = new URLSearchParams(window.location.search); if (sp.get('n')) { pendingPushOpen.current = { kind: sp.get('n'), chatId: sp.get('c') || '' }; window.history.replaceState({}, '', '/'); } } catch (e) { /* ignore */ }
    const onMsg = (ev) => { if (ev.data && ev.data.type === 'push-open') { pendingPushOpen.current = { kind: ev.data.kind, chatId: ev.data.chatId }; setPushTick(t => t + 1); } };
    if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', onMsg);
    return () => { if (navigator.serviceWorker) navigator.serviceWorker.removeEventListener('message', onMsg); };
  }, []);
  const [pushTick, setPushTick] = useState(0);
  useEffect(() => {
    const p = pendingPushOpen.current; if (!p || !user || isGuest) return;
    if (p.kind === 'join' || p.kind === 'area' || !p.kind) { setActiveChat(null); setActiveTab('home'); pendingPushOpen.current = null; return; }
    const c = myInbox.find(x => x.chatId === p.chatId);
    if (c) { setActiveChat(c); pendingPushOpen.current = null; }
    else if (myInbox.length) { setActiveTab('inbox'); pendingPushOpen.current = null; }
  }, [pushTick, user, isGuest, myInbox]);
  const [showPerm, setShowPerm] = useState(false);
  const [permBusy, setPermBusy] = useState(false);
  const [showDriverGate, setShowDriverGate] = useState(false);
  // آخر موقع معروف للسواق (لو الموقع مسموح): بيتحفظ كل 10 دقايق على الأكتر، وبيستخدمه الإشعار والتطبيق مقفول
  useEffect(() => {
    if (!user || isGuest || userData?.accountRole !== 'driver' || !navigator.geolocation) return;
    let dead = false;
    (async () => {
      try {
        const st = await locState();
        if (st !== 'granted' || dead) return;
        const k = 'tareqna_lastloc_w_' + user.uid;
        if (Date.now() - Number(localStorage.getItem(k) || 0) < 600000) return;
        navigator.geolocation.getCurrentPosition((p) => {
          if (dead) return;
          localStorage.setItem(k, String(Date.now()));
          updateDoc(doc(db, USERS_COLLECTION, user.uid), { lastLoc: { lat: p.coords.latitude, lng: p.coords.longitude, ts: Date.now() } }).catch(() => {});
        }, () => {}, { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
      } catch (e) { /* ignore */ }
    })();
    return () => { dead = true; };
  }, [user, isGuest, userData?.accountRole]);
  useEffect(() => {
    if (!user || isGuest || !userData) return;
    if (permAsked(user.uid)) return;
    const t = setTimeout(() => setShowPerm(true), 1200);
    return () => clearTimeout(t);
  }, [user, isGuest, userData]);
  const runPermFlow = async () => {
    setPermBusy(true);
    // كله جوه لمسة المستخدم: الأول طلب إذن الإشعارات الحقيقي، وبعده مباشرة طلب الموقع الحقيقي (navigator.geolocation)
    let r = { ok: false };
    try {
      if (pushSupported() && !isIosNotInstalled() && typeof Notification !== 'undefined' && Notification.permission === 'default') { await Notification.requestPermission(); }
    } catch (e) { /* ignore */ }
    const locP = askLocation();
    try { if (pushSupported() && !isIosNotInstalled() && Notification.permission === 'granted') { await enablePush(user.uid); setUserData(p => ({ ...p, pushSub: 'on' })); } } catch (e) { /* ignore */ }
    try { r = await locP; } catch (e) { /* ignore */ }
    markPermAsked(user.uid); setPermBusy(false); setShowPerm(false);
    triggerToast(r.ok ? 'تم تحديد موقعك' : 'الموقع مش متاح، تقدر تفعله من إعدادات الجهاز');
  };
  const skipPerm = () => { markPermAsked(user.uid); setShowPerm(false); };
  const driverReady = !!(userData?.carModel && (userData?.isVerified)) || isAdmin;
  const triggerToast = (msg) => { setToastMsg(msg); setTimeout(() => setToastMsg(''), 3500); };

  const getRemainingBanText = (timestamp) => {
    if (!timestamp || Number(timestamp) <= Date.now()) return null;
    const diffHours = Math.ceil((Number(timestamp) - Date.now()) / (1000 * 3600));
    if (diffHours > 80000) return 'بشكل دائم';
    if (diffHours >= 24) return `لمدة ${Math.ceil(diffHours / 24)} يوم`;
    return `لمدة ${diffHours} ساعة`;
  };

  const checkUserRestriction = (actionType = 'any') => {
    if (!userData || isAdmin) return false;
    const now = Date.now();

    if (userData.isBanned || (userData.fullBanUntil && Number(userData.fullBanUntil) > now)) {
      const rem = getRemainingBanText(userData.fullBanUntil) || 'من قِبل الإدارة';
      triggerToast(` حسابك موقوف حالياً عن اتخاذ أي إجراء (${rem})`);
      return true;
    }

    if (actionType === 'trip' && userData.tripBanUntil && Number(userData.tripBanUntil) > now) {
      const rem = getRemainingBanText(userData.tripBanUntil);
      triggerToast(` تم تقييد حسابك من نشر رحلات جديدة (${rem})`);
      return true;
    }

    if (actionType === 'chat' && userData.chatBanUntil && Number(userData.chatBanUntil) > now) {
      const rem = getRemainingBanText(userData.chatBanUntil);
      triggerToast(` تم تقييد حسابك من التواصل مع العملاء (${rem})`);
      return true;
    }

    return false;
  };

  const { getMyCity, isLocating, locationError } = useEgyptianLocation();

  // تطبيق المناطق المكتشفة تلقائيًا على كل الفلاتر والتخزين المحلي (نفس تأثير التأكيد اليدوي)
  const applyDetectedAreas = (areas) => {
    const clean = (areas || []).filter(Boolean);
    setUserAreas(clean); setTempSelectedAreas(clean); setUserArea(clean.join('، '));
    setFilterFrom(clean.length === 1 ? clean[0] : '');
    try { localStorage.setItem('khodnimaak_areas_list', JSON.stringify(clean)); localStorage.setItem('khodnimaak_area', clean.join('، ')); } catch (e) { /* ignore */ }
    if (user && !isGuest) { try { updateDoc(doc(db, USERS_COLLECTION, user.uid), { preferredArea: clean.join('، '), preferredAreas: clean }); } catch (e) { /* ignore */ } }
  };

  // تحديد المنطقة تلقائيًا من موقع الجهاز: أقرب منطقة مدعومة للإحداثيات (بدون شبكة)
  const detectAreaAuto = (silent = false) => new Promise((resolve) => {
    if (!navigator.geolocation) { if (!silent) triggerToast('متصفحك لا يدعم تحديد الموقع'); return resolve(false); }
    if (!silent) setAutoLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setAutoLocating(false);
        try { localStorage.setItem('tareqna_last_loc', JSON.stringify({ lat: p.coords.latitude, lng: p.coords.longitude, t: Date.now() })); } catch (e) { /* ignore */ }
        const city = nearestSupportedArea(p.coords.latitude, p.coords.longitude);
        if (!city) { if (!silent) triggerToast('لم نتمكن من مطابقة منطقتك'); return resolve(false); }
        applyDetectedAreas([city]);
        setAreaAuto(true);
        try { localStorage.setItem('khodnimaak_area_auto', '1'); } catch (e) { /* ignore */ }
        if (!silent) triggerToast(`منطقتك اتحددت تلقائيًا من موقعك: ${city} `);
        resolve(true);
      },
      () => { setAutoLocating(false); if (!silent) triggerToast('الموقع مش متاح، فعّله من إعدادات الجهاز أو اختار يدويًا'); resolve(false); },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 }
    );
  });

  // في الوضع التلقائي: اعرض آخر موقع متخزن فورًا، وبعدها حدّث من الجهاز لو الإذن مسموح (بدون سؤال جديد)
  useEffect(() => {
    if (!areaAuto) return undefined;
    try {
      const cached = JSON.parse(localStorage.getItem('tareqna_last_loc') || 'null');
      if (cached && Date.now() - cached.t < 30 * 60000) {
        const city = nearestSupportedArea(cached.lat, cached.lng);
        if (city && getInitialAreas().length === 0) { setUserAreas([city]); setUserArea(city); }
      }
    } catch (e) { /* ignore */ }
    let alive = true;
    locState().then(st => { if (alive && st === 'granted') detectAreaAuto(true); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let unsubUserDoc = null;
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      try {
        if (unsubUserDoc) { unsubUserDoc(); unsubUserDoc = null; }
        if (currentUser) {
          setUser(currentUser);
          if (!currentUser.isAnonymous) setTimeout(() => { try { resumeShareRelays(); } catch (e) { /* ignore */ } }, 1500);
          if (currentUser.isAnonymous) { 
            setIsGuest(true); 
            setUserData(null); 
            setIsAdmin(false); 
            setLoading(false);
          } else {
            setIsGuest(false);
            setIsAdmin(false);
            getDoc(doc(db, ADMINS_COLLECTION, currentUser.uid)).then(s => setIsAdmin(s.exists())).catch(() => setIsAdmin(false));
            setLoading(false);

            const userRef = doc(db, USERS_COLLECTION, currentUser.uid);
            unsubUserDoc = onSnapshot(userRef, async (snap) => {
              if (snap.exists()) {
                const data = snap.data();
                setUserData(data);
                const hasSavedAreas = (Array.isArray(data?.preferredAreas) && data.preferredAreas.length > 0) || getInitialAreas().length > 0;
                if (localStorage.getItem('khodnimaak_hide_area_modal') !== 'true' && !hasSavedAreas) {
                  setShowAreaModal(true);
                }
                if (Array.isArray(data.preferredAreas) && data.preferredAreas.length > 0 && localStorage.getItem('khodnimaak_areas_list') === null) {
                  setUserAreas(data.preferredAreas);
                  setTempSelectedAreas(data.preferredAreas);
                  setUserArea(data.preferredAreas.join('، '));
                }
              } else {
                const initialData = { 
                  name: currentUser.displayName || 'مستخدم', 
                  photoURL: null, 
                  isVerified: false, 
                  verificationStatus: 'none', 
                  completedTripsCount: 0, 
                  phone: (currentUser.email || '').endsWith('@khodnimaak.com') ? currentUser.email.split('@')[0] : '', 
                  gender: 'male',
                  accountRole: 'passenger',
                  reviews: [],
                  createdAt: Date.now() 
                };
                try { await setDoc(userRef, initialData, { merge: true }); } catch (e) {}
                if (localStorage.getItem('khodnimaak_hide_area_modal') !== 'true' && getInitialAreas().length === 0) {
                  setShowAreaModal(true);
                }
              }
            }, () => setLoading(false));
          }
        } else {
          setUser(null); setUserData(null); setIsGuest(false); setIsAdmin(false);
          setMyInbox([]); setActiveChat(null); setRealTrips([]); setNotifications([]);
          setLoading(false);
        }
      } catch (e) { setLoading(false); }
    });
    return () => {
      unsubscribe();
      if (unsubUserDoc) unsubUserDoc();
    };
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'system', 'settings'), (docSnap) => {
      if(docSnap.exists()) { setAppSettings(docSnap.data()); }
    });
    return () => unsub();
  }, []);

  // السماع للرحلات: المفتوحة/الممتلئة + رحلاتي أنا (بما فيها المنتهية) بدل كل الرحلات القديمة. الأدمن بيسمع الكل.
  useEffect(() => {
    if (!user) return;
    const norm = (doc) => {
      const data = doc.data();
      let cat = data?.category || 'travel';
      if (cat === 'daily') cat = 'travel';
      if (data?.type === 'delivery') cat = 'parcel';
      return { id: doc.id, ...data, category: cat };
    };
    const push = (list) => {
      list.sort((a, b) => { try { return safeMillis(b.createdAt) - safeMillis(a.createdAt); } catch(e) { return 0; } });
      setRealTrips(list);
    };
    if (isAdmin) {
      const u = onSnapshot(collection(db, APP_COLLECTION_NAME), (snapshot) => push(snapshot.docs.map(norm)));
      return () => u();
    }
    let live = []; let mine = [];
    const merge = () => { const m = new Map(); live.forEach(t => m.set(t.id, t)); mine.forEach(t => m.set(t.id, t)); push([...m.values()]); };
    // أول ظهور سريع: نعرض لقطة الكاش فوراً، وفي نفس الوقت بنجيب نسخة السيرفر بنفس الاستعلام (قراءة واحدة سريعة) عشان نشيل أي طلب قديم اتقفل/اتلغى خلال ~ثانية. بعد أول رد من السيرفر، لقطات الكاش المتأخرة بتتتجاهل. لو مفيش نت: الكاش بيفضل ظاهر (صح).
    const q1 = query(collection(db, APP_COLLECTION_NAME), where('status', 'in', ['open', 'full']));
    let serverSeen = false;
    const u1 = onSnapshot(q1, (snapshot) => {
      if (snapshot.metadata.fromCache && serverSeen) return;
      if (!snapshot.metadata.fromCache) serverSeen = true;
      live = snapshot.docs.map(norm); merge();
    }, () => {});
    getDocsFromServer(q1).then((snap) => { serverSeen = true; live = snap.docs.map(norm); merge(); }).catch(() => {});
    const u2 = onSnapshot(query(collection(db, APP_COLLECTION_NAME), where('userId', '==', user.uid)), (snapshot) => { mine = snapshot.docs.map(norm); merge(); }, () => {});
    return () => { u1(); u2(); };
  }, [user, isAdmin]);

  useEffect(() => {
    if (!user) return;
    const unsubscribe = onSnapshot(collection(db, STATIONS_COLLECTION), (snapshot) => {
      const stationsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setStations(stationsData);
      setSelectedStation(prev => (prev ? (stationsData.find(s => s.id === prev.id) || prev) : prev));
    });
    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!user) { setLinks([]); return undefined; }
    const unsubscribe = onSnapshot(
      collection(db, LINKS_COLLECTION),
      (snapshot) => setLinks(snapshot.docs.map(d => ({ id: d.id, ...d.data() }))),
      () => setLinks([])
    );
    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!user || isGuest) return;
    let inboxReady = false; const startedAt = Date.now() - 2000;
    const unsubscribe = onSnapshot(collection(db, `inbox_${user.uid}`), (snapshot) => {
      const inboxData = snapshot.docs.map(doc => { const data = doc.data(); return { id: doc.id, chatId: data?.chatId || doc.id, ...data }; });
      inboxData.sort((a, b) => { try { return safeMillis(b.lastMessageTime || b.createdAt) - safeMillis(a.lastMessageTime || a.createdAt); } catch(e) { return 0; } });
      setMyInbox(inboxData);
      // تنبيه برسالة/طلب رحلة جديد (مش في أول تحميل)
      if (inboxReady) {
        snapshot.docChanges().forEach(ch => {
          if (ch.type === 'removed') return;
          const d = ch.doc.data();
          if (!d || d.lastSenderId === user.uid || !d.lastMessage) return;
          if (safeMillis(d.lastMessageTime) < startedAt) return;
          const isReq = d.requestStatus === 'pending';
          alertUser(isReq ? 'طلب رحلة جديد' : 'رسالة جديدة', String(d.lastMessage).slice(0, 120));
        });
      }
      inboxReady = true;
    });
    return () => unsubscribe();
  }, [user, isGuest]);

  useEffect(() => {
    if (!user || isGuest) return;
    let notifReady = false;
    const q = query(collection(db, 'notifications'), where('userId', '==', user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const notifs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      notifs.sort((a, b) => safeMillis(b.createdAt) - safeMillis(a.createdAt));
      setNotifications(notifs);
      if (notifReady) {
        snapshot.docChanges().forEach(ch => { if (ch.type === 'added' && !ch.doc.data().read && localStorage.getItem('tareqna_alerts_off') !== '1') alertUser(ch.doc.data().title || 'إشعار جديد', ch.doc.data().body || ''); });
      }
      notifReady = true;
    });
    return () => unsubscribe();
  }, [user, isGuest]);

  useEffect(() => { setUnreadBadge(notifications.filter(n => !n.read).length); }, [notifications]);
  useEffect(() => {
    if (!user || isGuest) return undefined;
    const ask = () => { askNotifyPermissionOnce(); window.removeEventListener('click', ask); };
    window.addEventListener('click', ask);
    return () => window.removeEventListener('click', ask);
  }, [user, isGuest]);

  const openAreaModalWithSync = () => {
    setTempSelectedAreas(userAreas);
    setShowAreaModal(true);
  };

  const toggleTempArea = (area) => {
    setTempSelectedAreas(prev => 
      prev.includes(area) ? prev.filter(a => a !== area) : [...prev, area]
    );
  };

  const handleConfirmAreas = async () => {
    const cleanAreas = tempSelectedAreas.filter(Boolean);
    const joinedAreas = cleanAreas.join('، ');
    setUserAreas(cleanAreas);
    setUserArea(joinedAreas);
    setFilterFrom(cleanAreas.length === 1 ? cleanAreas[0] : '');
    
    localStorage.setItem('khodnimaak_areas_list', JSON.stringify(cleanAreas));
    localStorage.setItem('khodnimaak_area', joinedAreas);
    
    if (hideAreaModalFuture) {
      localStorage.setItem('khodnimaak_hide_area_modal', 'true');
    }

    // التأكيد من المودال = اختيار يدوي، وبنوقف الوضع التلقائي
    setAreaAuto(false);
    try { localStorage.setItem('khodnimaak_area_auto', '0'); } catch (e) { /* ignore */ }
    setShowAreaModal(false);
    triggerToast(cleanAreas.length > 0 ? `تم تحديد منطقتك: ${joinedAreas} ` : 'تم عرض جميع المناطق ');
    if (user && !isGuest) {
      try { 
        await updateDoc(doc(db, USERS_COLLECTION, user.uid), { 
          preferredArea: joinedAreas,
          preferredAreas: cleanAreas
        }); 
      } catch(e){}
    }
  };

  const filteredAreas = allAreas.filter(area => {
    if (!areaSearchQuery.trim()) return true;
    return normalizeArabic(area).includes(normalizeArabic(areaSearchQuery));
  }).sort((a, b) => {
    const q = normalizeArabic(areaSearchQuery);
    if (!q) {
      const aSelected = tempSelectedAreas.includes(a);
      const bSelected = tempSelectedAreas.includes(b);
      if (aSelected && !bSelected) return -1;
      if (!aSelected && bSelected) return 1;
      return 0;
    }
    const normA = normalizeArabic(a);
    const normB = normalizeArabic(b);

    if (normA === q && normB !== q) return -1;
    if (normB === q && normA !== q) return 1;

    const aStarts = normA.startsWith(q);
    const bStarts = normB.startsWith(q);
    if (aStarts && !bStarts) return -1;
    if (!aStarts && bStarts) return 1;

    return normA.indexOf(q) - normB.indexOf(q);
  });

  // رقم الموبايل: أرقام عربي → إنجليزي، نشيل المسافات والشرطات، و+20 تبقى 0
  const normalizeIdentifier = (v) => {
    if (v.includes('@')) return v.toLowerCase();
    let t = v.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    if (!/^[\d+\s-]+$/.test(t)) return t;
    t = t.replace(/[\s-]/g, '');
    if (t.startsWith('+20')) t = '0' + t.slice(3);
    else if (t.startsWith('0020')) t = '0' + t.slice(4);
    else if (/^20\d{10}$/.test(t)) t = '0' + t.slice(2);
    return t;
  };

  const handleGoogleLogin = async () => {
    setAuthLoading(true); setAlertMsg('');
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try { await signInWithPopup(auth, provider); }
    catch (error) {
      if (error && (error.code === 'auth/popup-blocked' || error.code === 'auth/operation-not-supported-in-this-environment')) { try { await signInWithRedirect(auth, provider); return; } catch (e2) { /* below */ } }
      if (!error || (error.code !== 'auth/popup-closed-by-user' && error.code !== 'auth/cancelled-popup-request')) setAlertMsg('تعذر الدخول بجوجل. جرب تاني أو استخدم الموبايل/الإيميل.');
    } finally { setAuthLoading(false); }
  };

  const handleAuth = async (e) => {
    e.preventDefault(); setAuthLoading(true); setAlertMsg('');
    let identifier = authForm.identifier?.trim() || ''; 
    identifier = normalizeIdentifier(identifier);

    let emailForFirebase = identifier.includes('@') ? identifier : `${identifier}@khodnimaak.com`;
    try {
      if (isLoginMode) { await signInWithEmailAndPassword(auth, emailForFirebase, authForm.password); } 
      else {
        if (!authForm.name || !identifier) { setAlertMsg("برجاء إدخال البيانات"); setAuthLoading(false); return; }
        const userCred = await createUserWithEmailAndPassword(auth, emailForFirebase, authForm.password);
        await updateProfile(userCred.user, { displayName: authForm.name });
        await setDoc(doc(db, USERS_COLLECTION, userCred.user.uid), { 
          phone: identifier.includes('@') ? '' : identifier, 
          name: authForm.name, 
          email: emailForFirebase, 
          gender: authForm.gender || 'male',
          accountRole: authForm.accountRole || 'passenger',
          reviews: [],
          isVerified: false, 
          verificationStatus: 'none', 
          completedTripsCount: 0, 
          createdAt: Date.now() 
        });
      }
    } catch (error) { setAlertMsg('تأكد من صحة البيانات أو الباسورد.'); } finally { setAuthLoading(false); }
  };

  const forceSignUpScreen = async () => { try { await signOut(auth); setIsLoginMode(false); setAuthForm({ name: '', identifier: '', password: '', gender: 'male', accountRole: 'passenger' }); setActiveTab('home'); } catch(e){} };
  const forceLoginScreen = async () => { try { await signOut(auth); setIsLoginMode(true); setActiveTab('home'); } catch(e){} };
  const handleGuestLogin = async () => { setAuthLoading(true); try { await signInAnonymously(auth); } catch (error) {} finally { setAuthLoading(false); } };
  const toggleTheme = () => { const newTheme = !isDarkMode; setIsDarkMode(newTheme); localStorage.setItem('khodnimaak_theme', newTheme ? 'dark' : 'light'); };
  const handleLogout = async () => { try { await signOut(auth); setUserData(null); setMyInbox([]); setActiveChat(null); setActiveTab('home'); setNotifications([]); } catch(e) {} };

  const handleEditName = async () => {
    const newName = prompt('أدخل الاسم الجديد:', userData?.name || '');
    if (!newName || !newName.trim()) return;
    
    try {
      await updateDoc(doc(db, USERS_COLLECTION, user.uid), { name: newName.trim() });
      await updateProfile(auth.currentUser, { displayName: newName.trim() });
      
      const tripsQuery = query(collection(db, APP_COLLECTION_NAME), where('userId', '==', user.uid));
      const querySnapshot = await getDocs(tripsQuery);
      
      const batch = writeBatch(db);
      querySnapshot.forEach((tripDoc) => {
        batch.update(tripDoc.ref, { userName: newName.trim() });
      });
      await batch.commit(); 

      setUserData(prev => ({ ...prev, name: newName.trim() }));
      triggerToast('تم تحديث الاسم في حسابك بنجاح');
    } catch (e) { 
      triggerToast('تعذر تحديث الاسم'); 
    }
  };

  const handleAddTrip = async (e) => {
    e.preventDefault();
    if (!user || isGuest) return forceSignUpScreen();
    if (checkUserRestriction('trip')) return;
    if (!newTrip.from || !newTrip.to) return triggerToast('برجاء تحديد مكان التحرك والوصول');
    setIsSubmitting(true);
    try {
      const typeToSave = newTrip.category === 'parcel' ? 'delivery' : newTrip.type;
      const allowContact = false;
      const tripData = {
        ...newTrip, 
        allowPhoneContact: allowContact,
        type: typeToSave, 
        userId: user.uid, 
        userName: userData?.name || 'مستخدم', 
        userPhoto: userData?.photoURL || null, 
        userPhone: userData?.phone || '', 
        userRole: userData?.accountRole || 'passenger',
        userGender: userData?.gender || 'male',
        carModel: userData?.carModel || null,
        carColor: userData?.carColor || null,
        verified: userData?.isVerified || false, 
        userBadge: userData?.customBadge || null,
        rating: userData?.rating || 0, 
        status: 'open', 
        createdAt: serverTimestamp(), 
        joinedMembers: [],
        price: newTrip.cost 
      };
      
      const baseDates = [newTrip.date];
      if (newTrip.recurring && newTrip.type === 'offer' && newTrip.recurDays.length && newTrip.date) {
        const start = new Date(newTrip.date + 'T12:00:00');
        for (let i = 1; i < 14; i++) {
          const d = new Date(start); d.setDate(start.getDate() + i);
          if (newTrip.recurDays.includes(d.getDay())) {
            baseDates.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`);
          }
        }
      }
      let docRef = null;
      for (const dt of baseDates) {
        const r = await addDoc(collection(db, APP_COLLECTION_NAME), { ...tripData, date: dt, recurring: !!newTrip.recurring, ...(newTrip.type === 'offer' && newTrip.autoAccept ? { autoAccept: true } : {}) });
        if (!docRef) docRef = r;
      }

      try {
        const alertsQuery = query(
          collection(db, 'trip_alerts'),
          where('from', '==', newTrip.from),
          where('to', '==', newTrip.to),
          where('active', '==', true)
        );
        if ((newTrip.type === 'offer' || newTrip.type === 'request') && !newTrip.groupId) sendPush({ kind: newTrip.type === 'request' ? 'areareq' : 'area', area: newTrip.from, tripId: docRef.id });
        const alertsSnap = await getDocs(alertsQuery);
        
        if (!alertsSnap.empty) {
           const batch = writeBatch(db);
           alertsSnap.forEach(alertDoc => {
              const alertData = alertDoc.data();
              if (alertData.userId !== user.uid) { 
                 const notifRef = doc(collection(db, 'notifications'));
                 batch.set(notifRef, {
                    userId: alertData.userId,
                    title: 'رحلة جديدة متاحة! ',
                    body: `تم إضافة رحلة من ${newTrip.from} إلى ${newTrip.to} تناسب بحثك.`,
                    tripId: docRef.id,
                    read: false,
                    createdAt: serverTimestamp()
                 });
              }
           });
           await batch.commit();
        }
      } catch (err) {
        console.error("خطأ أثناء إرسال التنبيهات:", err);
      }

      setShowAddModal(false); 
      setShowRouteSelector(false);
      setShowExtraPrefs(false);
      triggerToast('تم النشر بنجاح!');
      setActiveTab('home'); setHomeCategory(newTrip.category);
      setNewTrip({ 
        type: 'offer', category: 'travel', from: '', fromDetails: '', to: '', toDetails: '', 
        routeAreas: [], date: '', time: '', seats: 1, cost: '', notes: '', 
        allowPhoneContact: false, contactMethod: 'chat', recurring: false, recurDays: [], 
        preferences: { ac: false, noSmoking: false, luggage: false, families: false, femalesOnly: false } 
      });
    } catch (error) { triggerToast('حدث خطأ.'); } finally { setIsSubmitting(false); }
  };

  const openChatFromTrip = async (trip) => {
    if (!trip || typeof trip !== 'object' || !trip.userId || !trip.id) {
      triggerToast('عذراً، بيانات هذه الرحلة غير مكتملة أو بها خلل.');
      return; 
    }
    
    if (isGuest || !user) { forceSignUpScreen(); return; }
    if (checkUserRestriction('chat')) return;
    if (user.uid === trip.userId) { triggerToast('هذه رحلتك الخاصة!'); return; }
    
    try {
      const user1 = user.uid < trip.userId ? user.uid : trip.userId;
      const user2 = user.uid < trip.userId ? trip.userId : user.uid;
      const chatId = `${user1}_${user2}`;
      
      const safeFrom = trip.from ? String(trip.from) : 'مكان غير محدد';
      const safeTo = trip.to ? String(trip.to) : 'مكان غير محدد';
      const tripRouteName = `${safeFrom} ${safeTo}`;
      
      const safeTripType = trip.type ? String(trip.type) : 'offer';
      const safeUserName = trip.userName ? String(trip.userName) : 'مستخدم';
      const safeMyName = userData?.name ? String(userData.name) : 'مستخدم';
      const safeUserPhoto = trip.userPhoto || null;
      const safeMyPhoto = userData?.photoURL || null;
      const safeUserVerified = Boolean(trip.verified);
      const safeMyVerified = Boolean(userData?.isVerified);
      const originalTripPrice = Number(trip.cost || trip.price || 0);
      const availableTripSeats = Number(trip.seats || 1);

      const chatRefMe = doc(db, `inbox_${user.uid}`, chatId);
      const chatSnapMe = await getDoc(chatRefMe);

      let existingStatus = 'none';
      let existingSenderId = null;
      let existingSenderName = null;
      let existingSentAt = null;
      let existingProposedPrice = null;
      let existingRequestedSeats = 1;
      let existingAgreedPrice = null;

      if (chatSnapMe.exists()) {
        const existingData = chatSnapMe.data();
        if (existingData.tripId === trip.id) {
          existingStatus = existingData.requestStatus || 'none';
          existingSenderId = existingData.requestSenderId || null;
          existingSenderName = existingData.requestSenderName || null;
          existingSentAt = existingData.requestSentAt || null;
          existingProposedPrice = existingData.proposedPrice || null;
          existingRequestedSeats = existingData.requestedSeats || 1;
          existingAgreedPrice = existingData.agreedPrice || null;
        }
      }

      const chatDataMe = { 
        chatId: chatId, tripId: trip.id, tripType: safeTripType, tripOwnerId: trip.userId, 
        otherPersonId: trip.userId, otherPersonName: safeUserName, otherPersonPhoto: safeUserPhoto, 
        otherPersonVerified: safeUserVerified, tripInfo: tripRouteName,
        tripOriginalPrice: originalTripPrice, tripAvailableSeats: availableTripSeats,
        requestStatus: existingStatus, requestSenderId: existingSenderId,
        requestSenderName: existingSenderName, requestSentAt: existingSentAt,
        proposedPrice: existingProposedPrice, requestedSeats: existingRequestedSeats, agreedPrice: existingAgreedPrice,
        openNegotiation: Boolean(trip.openNegotiation),
        isSupportChat: false, actingAsAdmin: false
      };
      
      const chatDataOther = { 
        chatId: chatId, tripId: trip.id, tripType: safeTripType, tripOwnerId: trip.userId, 
        otherPersonId: user.uid, otherPersonName: safeMyName, otherPersonPhoto: safeMyPhoto, 
        otherPersonVerified: safeMyVerified, tripInfo: tripRouteName,
        tripOriginalPrice: originalTripPrice, tripAvailableSeats: availableTripSeats,
        requestStatus: existingStatus, requestSenderId: existingSenderId,
        requestSenderName: existingSenderName, requestSentAt: existingSentAt,
        proposedPrice: existingProposedPrice, requestedSeats: existingRequestedSeats, agreedPrice: existingAgreedPrice,
        isSupportChat: false, actingAsAdmin: false
      };

      setActiveChat(chatDataMe); 

      const { openNegotiation, ...cleanChatDataMe } = chatDataMe;
      await setDoc(chatRefMe, { ...cleanChatDataMe, lastMessageTime: Date.now() }, { merge: true });
      await setDoc(doc(db, `inbox_${trip.userId}`, chatId), { ...chatDataOther }, { merge: true });
      sendPush({ kind: 'join', to: trip.userId, chatId });
    } catch (err) {
      triggerToast('حدث خطأ في النظام أثناء محاولة فتح الشات.');
      setActiveChat(null); 
    }
  };

  // قبول مباشر من كارت الطلب الخارجي: ينشئ الشات (لو مش موجود) ويقبل بسعر الطلب المعروض فوراً من غير ما السواق يدخل الشات
  const acceptRequestFromCard = async (trip) => {
    if (!trip || typeof trip !== 'object' || !trip.userId || !trip.id) { triggerToast('عذراً، بيانات هذه الرحلة غير مكتملة أو بها خلل.'); return; }
    if (isGuest || !user) { forceSignUpScreen(); return; }
    if (checkUserRestriction('chat')) return;
    if (user.uid === trip.userId) { triggerToast('هذه رحلتك الخاصة!'); return; }
    try {
      const user1 = user.uid < trip.userId ? user.uid : trip.userId;
      const user2 = user.uid < trip.userId ? trip.userId : user.uid;
      const chatId = `${user1}_${user2}`;
      const safeFrom = trip.from ? String(trip.from) : 'مكان غير محدد';
      const safeTo = trip.to ? String(trip.to) : 'مكان غير محدد';
      const tripRouteName = `${safeFrom} ${safeTo}`;
      const safeTripType = trip.type ? String(trip.type) : 'offer';
      const safeUserName = trip.userName ? String(trip.userName) : 'مستخدم';
      const originalTripPrice = Number(trip.cost || trip.price || 0);

      const chatRefMe = doc(db, `inbox_${user.uid}`, chatId);
      const chatSnapMe = await getDoc(chatRefMe);
      if (chatSnapMe.exists()) {
        const ex = chatSnapMe.data();
        if (ex.tripId === trip.id && ['accepted', 'moving', 'arrived', 'in_progress_trip'].includes(ex.requestStatus)) { triggerToast('الطلب ده اتقبل قبل كده'); return; }
      }

      const base = {
        chatId, tripId: trip.id, tripType: safeTripType, tripOwnerId: trip.userId,
        tripInfo: tripRouteName, tripOriginalPrice: originalTripPrice, tripAvailableSeats: Number(trip.seats || 1),
        requestStatus: 'none', requestSenderId: null, requestSenderName: null, requestSentAt: null,
        proposedPrice: null, requestedSeats: 1, agreedPrice: null,
        isSupportChat: false, actingAsAdmin: false,
      };
      const chatDataMe = { ...base, otherPersonId: trip.userId, otherPersonName: safeUserName, otherPersonPhoto: trip.userPhoto || null, otherPersonVerified: Boolean(trip.verified), lastMessageTime: Date.now() };
      const safeMyName = userData?.name ? String(userData.name) : 'مستخدم';
      const chatDataOther = { ...base, otherPersonId: user.uid, otherPersonName: safeMyName, otherPersonPhoto: userData?.photoURL || null, otherPersonVerified: Boolean(userData?.isVerified) };
      await setDoc(chatRefMe, chatDataMe, { merge: true });
      await setDoc(doc(db, `inbox_${trip.userId}`, chatId), chatDataOther, { merge: true });
      await handleTripAction(chatDataMe, 'accept');
      triggerToast(`تم قبول طلب ${safeUserName} بسعر ${originalTripPrice} ج`);
    } catch (err) {
      triggerToast('حدث خطأ في النظام أثناء قبول الطلب.');
    }
  };

  const openAdminChat = async (targetUser) => {
    if (!user || isGuest || !targetUser?.id) return;
    try {
      const supportChatId = `support_${targetUser.id}`;

      const chatDataAdmin = { 
        chatId: supportChatId, 
        tripId: 'system', 
        tripType: 'support', 
        tripOwnerId: 'system', 
        isSupportChat: true,
        actingAsAdmin: true,
        otherPersonId: targetUser.id, 
        otherPersonName: `${targetUser.name || 'مستخدم'} (دعم فني)`, 
        otherPersonPhoto: targetUser.photoURL || null, 
        otherPersonVerified: targetUser.isVerified || false, 
        tripInfo: 'محادثة الإدارة الرسمية ', 
        requestStatus: 'none' 
      };

      const chatDataTargetUser = { 
        chatId: supportChatId, 
        tripId: 'system', 
        tripType: 'support', 
        tripOwnerId: 'system', 
        isSupportChat: true,
        actingAsAdmin: false,
        otherPersonId: 'system', 
        otherPersonName: 'الإدارة (الدعم الفني)', 
        otherPersonPhoto: appSettings?.logo || null, 
        otherPersonVerified: true, 
        tripInfo: 'الدعم الفني / الإدارة ', 
        requestStatus: 'none' 
      };

      setActiveChat(chatDataAdmin); 

      await setDoc(doc(db, `inbox_${user.uid}`, supportChatId), { ...chatDataAdmin, lastMessageTime: Date.now() }, { merge: true });
      await setDoc(doc(db, `inbox_${targetUser.id}`, supportChatId), { ...chatDataTargetUser }, { merge: true });
      
      setShowAdminPanel(false);
    } catch (err) {
      triggerToast('حدث خطأ في فتح شات الإدارة.');
    }
  };

  const handleTripAction = async (chatInfo, actionType, actionPayload = null) => {
    if (!chatInfo || typeof chatInfo !== 'object' || !chatInfo.chatId || !user) return;
    if (checkUserRestriction('chat') && chatInfo.tripId !== 'system') return;
    try {
      const chatId = chatInfo.chatId;
      const nowMillis = Date.now();
      const formattedTime = new Date(nowMillis).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
      let newStatus = ''; 
      let systemText = '';

      const myFullName = userData?.name || 'مستخدم';
      const myName = myFullName.split(' ')[0] || 'مستخدم';
      const otherName = chatInfo.otherPersonName?.split(' ')[0] || 'مستخدم';
      const ownerName = chatInfo.tripOwnerId === user.uid ? myName : otherName;
      const requesterName = chatInfo.requestSenderName || (chatInfo.requestSenderId === user.uid ? myFullName : chatInfo.otherPersonName) || 'مستخدم';

      const requestedSeatsCount = Number(actionPayload?.requestedSeats || chatInfo.requestedSeats || 1);
      const proposedPriceVal = actionPayload?.proposedPrice !== undefined ? Number(actionPayload.proposedPrice) : (chatInfo.proposedPrice ? Number(chatInfo.proposedPrice) : null);
      const originalPriceVal = Number(chatInfo.tripOriginalPrice || 0);

      if (actionType === 'request') {
        const myPendingRequests = (myInbox || []).filter(
          c => c.requestStatus === 'pending' && c.requestSenderId === user.uid && c.chatId !== chatId
        );
        if (!actionPayload?.counter && myPendingRequests.length >= 3) {
          triggerToast(' لديك 3 طلبات انضمام معلقة بالفعل! انتظر الرد أو ألغِ أحدها أولاً.');
          return;
        }
      }

      if ((actionType === 'request' || actionType === 'accept' || actionType === 'accept_original_price') && chatInfo.tripId && chatInfo.tripId !== 'system') {
        const tripRef = doc(db, APP_COLLECTION_NAME, chatInfo.tripId);
        const tripSnap = await getDoc(tripRef);
        if (tripSnap.exists()) {
          const tData = tripSnap.data();
          const currentSeats = Number(tData.seats) || 0;
          if (tData.status === 'full' || currentSeats <= 0) {
            triggerToast(' عذراً، اكتمل عدد المقاعد المتاحة في هذه الرحلة!');
            return;
          }
          if (currentSeats < requestedSeatsCount) {
            triggerToast(` عذراً، المتبقي في هذه الرحلة (${currentSeats}) مقعد فقط!`);
            return;
          }
        }
      }

      if (actionType === 'request') { 
        newStatus = 'pending'; 
        const counterOnly = !!actionPayload?.counter;
        const seatsLabel = requestedSeatsCount > 1 ? `(${requestedSeatsCount} مقاعد)` : '(مقعد واحد)';
        const priceOfferLabel = (proposedPriceVal && proposedPriceVal !== originalPriceVal) 
          ? ` بسعر مقترح (${proposedPriceVal} ج للمقعد بدلاً من ${originalPriceVal} ج) ` 
          : (originalPriceVal ? ` بالسعر المعروض (${originalPriceVal} ج)` : '');

        if (counterOnly) { systemText = ` ${myFullName} رد بسعر ${proposedPriceVal} ج للتوصيلة • الساعة ${formattedTime}`; } else systemText = chatInfo.tripType === 'request' ? ` ${myFullName} عرض عليك توصيلة لطلبك (${chatInfo.tripInfo}) • الساعة ${formattedTime}` : ` طلب انضمام من (${myFullName}) لرحلة (${chatInfo.tripInfo}) الخاصة بـ ${ownerName} • المطلوب: ${seatsLabel}${priceOfferLabel} • الساعة ${formattedTime}`; 
      } 
      else if (actionType === 'cancel_request') { 
        newStatus = 'none'; 
        systemText = ` قام (${myFullName}) بإلغاء الطلب • الساعة ${formattedTime}`; 
        
        if (chatInfo.requestStatus === 'accepted' && chatInfo.tripId && chatInfo.tripId !== 'system') {
          try {
            const tripRef = doc(db, APP_COLLECTION_NAME, chatInfo.tripId);
            const tripSnap = await getDoc(tripRef);
            if (tripSnap.exists()) {
              const tData = tripSnap.data();
              const currentSeats = Number(tData.seats) || 0;
              const seatsToRestore = Number(chatInfo.requestedSeats || 1);
              const updatedMembers = (tData.joinedMembers || []).filter(m => m.uid !== chatInfo.requestSenderId);
              await updateDoc(tripRef, { 
                seats: currentSeats + seatsToRestore, 
                status: 'open',
                joinedMembers: updatedMembers
              });
            }
          } catch (err) {}
        }
      } 
      else if (actionType === 'accept' || actionType === 'accept_original_price') { 
        newStatus = 'accepted'; 
        const finalPrice = actionType === 'accept_original_price' 
          ? originalPriceVal 
          : (proposedPriceVal || originalPriceVal);

        const priceAgreementText = finalPrice 
          ? ` (السعر المتفق عليه: ${finalPrice} ج للمقعد${requestedSeatsCount > 1 ? ` × ${requestedSeatsCount} مقاعد` : ''})` 
          : '';

        systemText = ` وافق (${myFullName}) على طلب (${requesterName})${priceAgreementText}! • الساعة ${formattedTime} `; 
        
        if (chatInfo.tripId && chatInfo.tripId !== 'system') {
          try {
            const tripRef = doc(db, APP_COLLECTION_NAME, chatInfo.tripId);
            const tripSnap = await getDoc(tripRef);
            if (tripSnap.exists()) {
              const tData = tripSnap.data();
              const currentSeats = Number(tData.seats) || 0;
              if (currentSeats >= requestedSeatsCount) {
                const newSeats = currentSeats - requestedSeatsCount;
                const memberObj = {
                  uid: chatInfo.requestSenderId || chatInfo.otherPersonId,
                  name: requesterName,
                  seats: requestedSeatsCount,
                  agreedPrice: finalPrice || null,
                  acceptedAt: nowMillis
                };
                const tripUpdate = { 
                  seats: newSeats,
                  joinedMembers: arrayUnion(memberObj)
                };
                if (newSeats === 0) tripUpdate.status = 'full';
                await updateDoc(tripRef, tripUpdate);
              }
            }
          } catch (err) {}
        }
      } 
      else if (actionType === 'reject') { 
        newStatus = 'rejected'; 
        systemText = ` اعتذر (${myFullName}) عن قبول الطلب • الساعة ${formattedTime}`; 
      } 
      else if (actionType === 'block') { 
        newStatus = 'blocked'; 
        systemText = 'تم حظر التعامل في هذا الشات '; 
      }
      else if (actionType === 'start_moving') { 
        newStatus = 'moving'; 
        systemText = ` تنبيه من (${myFullName}): الكابتن في الطريق • الساعة ${formattedTime}`; 
      } 
      else if (actionType === 'arrive') { 
        newStatus = 'arrived'; 
        systemText = ` تنبيه من (${myFullName}): الكابتن وصل نقطة الالتقاء • الساعة ${formattedTime}`; 
      } 
      else if (actionType === 'start_trip') { 
        newStatus = 'in_progress_trip'; 
        systemText = ` بدأت الرحلة مع (${myFullName}) • الساعة ${formattedTime}.. نتمنى لكم طريقاً آمناً`; 
      } 
      else if (actionType === 'complete') {
        newStatus = 'completed'; 
        systemText = ` تم إنهاء الرحلة بنجاح • الساعة ${formattedTime}`;
        if (chatInfo.tripId && chatInfo.tripId !== 'system') { 
           try { 
             await updateDoc(doc(db, APP_COLLECTION_NAME, chatInfo.tripId), { status: 'completed' }); 
           } catch(err) {} 
        }
      }

      const updateDataMe = { requestStatus: newStatus, lastMessage: systemText, lastSenderId: user.uid, lastMessageTime: nowMillis };
      const updateDataOther = { ...updateDataMe };

      if (actionType === 'request') { 
         updateDataMe.requestSenderId = user.uid; 
         updateDataMe.requestSenderName = myFullName;
         updateDataMe.requestSentAt = nowMillis;
         updateDataMe.requestedSeats = requestedSeatsCount;
         updateDataMe.proposedPrice = proposedPriceVal || null;
         updateDataMe.agreedPrice = null;

         updateDataOther.requestSenderId = user.uid; 
         updateDataOther.requestSenderName = myFullName;
         updateDataOther.requestSentAt = nowMillis;
         updateDataOther.requestedSeats = requestedSeatsCount;
         updateDataOther.proposedPrice = proposedPriceVal || null;
         updateDataOther.agreedPrice = null;
      }
      if (actionType === 'cancel_request') { 
        updateDataMe.requestSenderId = null; 
        updateDataMe.requestSenderName = null;
        updateDataMe.requestSentAt = null;
        updateDataMe.proposedPrice = null;
        updateDataMe.agreedPrice = null;

        updateDataOther.requestSenderId = null; 
        updateDataOther.requestSenderName = null;
        updateDataOther.requestSentAt = null;
        updateDataOther.proposedPrice = null;
        updateDataOther.agreedPrice = null;
      }
      if (actionType === 'accept' || actionType === 'accept_original_price') { 
        const finalAgreed = actionType === 'accept_original_price' ? originalPriceVal : (proposedPriceVal || originalPriceVal);
        updateDataMe.tripStartTime = serverTimestamp(); 
        updateDataMe.agreedPrice = finalAgreed || null;

        updateDataOther.tripStartTime = serverTimestamp(); 
        updateDataOther.agreedPrice = finalAgreed || null;
      }
      
      if (actionType === 'complete') {
        const cycleId = nowMillis;
        updateDataMe.completedCycleId = cycleId;
        updateDataOther.completedCycleId = cycleId;
      }
      
      await setDoc(doc(db, `inbox_${user.uid}`, chatId), updateDataMe, { merge: true });
      if (chatInfo.otherPersonId && !chatInfo.isGroup && chatInfo.otherPersonId !== 'system') { 
        await setDoc(doc(db, `inbox_${chatInfo.otherPersonId}`, chatId), updateDataOther, { merge: true }); 
        sendPush({ kind: actionType === 'request' ? 'join' : 'status', ...(actionType === 'request' ? {} : { action: actionType }), ...((actionType === 'accept' || actionType === 'accept_original_price') ? { price: actionType === 'accept_original_price' ? originalPriceVal : (proposedPriceVal || originalPriceVal) } : {}), to: chatInfo.otherPersonId, chatId });
      }
      if (actionType === 'complete' && chatInfo.tripId && chatInfo.tripId !== 'system' && !chatInfo.isGroup && chatInfo.otherPersonId && chatInfo.otherPersonId !== 'system') {
        // سجل إنجاز + زيادة عدّاد السواق (+1) في batch واحد ذري. القواعد بتقبل الزيادة بس مع سجل جديد للدورة دي، فمفيش عدّ مرتين.
        try {
          const cid = `${chatInfo.tripId}_${chatInfo.otherPersonId}`;
          const wb = writeBatch(db);
          wb.set(doc(db, 'tareqna_completions', cid), { driverId: user.uid, riderId: chatInfo.otherPersonId, chatId, tripId: chatInfo.tripId, cycle: nowMillis, at: serverTimestamp() });
          wb.update(doc(db, USERS_COLLECTION, user.uid), { completedTripsCount: increment(1), lastCompletionId: cid });
          try { await wb.commit(); }
          catch (e1) {
            // إعادة محاولة مرة واحدة (آمنة: لو الأولى اتسجلت فعلاً، القواعد هترفض التكرار)
            await new Promise(r => setTimeout(r, 2500));
            const wb2 = writeBatch(db);
            wb2.set(doc(db, 'tareqna_completions', cid), { driverId: user.uid, riderId: chatInfo.otherPersonId, chatId, tripId: chatInfo.tripId, cycle: nowMillis, at: serverTimestamp() });
            wb2.update(doc(db, USERS_COLLECTION, user.uid), { completedTripsCount: increment(1), lastCompletionId: cid });
            try { await wb2.commit(); }
            catch (e2) {
              let counted = false;
              try { counted = (await getDoc(doc(db, 'tareqna_completions', cid))).exists(); } catch (e3) {}
              if (!counted) { console.error('completion counter failed', e2); triggerToast('الرحلة خلصت لكن تعذّر تسجيلها في عدّاد رحلاتك. هنحاول تاني لاحقاً.'); }
            }
          }
        } catch (e) { console.error('completion counter error', e); }
      }
      await addDoc(collection(db, `chats_${chatId}`), { text: systemText, senderId: 'system', isSystem: true, createdAt: serverTimestamp() });
      
      triggerToast('تم تحديث الحالة.');
    } catch (error) { 
      triggerToast('حدث خطأ أثناء التحديث.'); 
    }
  };

  const getActiveTrackersList = () => {
    if (!user || isGuest) return [];
    let list = [];
    const activeNormals = (myInbox || [])
      .filter(c => ['pending', 'accepted', 'moving', 'arrived', 'in_progress_trip'].includes(c?.requestStatus) && !c?.isGroup)
      .sort((a, b) => (b.requestSentAt || b.lastMessageTime || 0) - (a.requestSentAt || a.lastMessageTime || 0));
    activeNormals.forEach(item => list.push({ type: 'normal', data: item }));
    return list;
  };
  const activeTrackers = getActiveTrackersList();

  // v0.25: السواق اللي عنده رحلة شغالة (اتقبلت / في الطريق / بدأت) ميظهرلهوش كارت العروض المنبثق
  const driverBusyTrip = !!user && !isGuest && (myInbox || []).some(c => c && !c.isGroup && ['accepted', 'moving', 'arrived', 'in_progress_trip'].includes(c?.requestStatus));

  const formatShortSentTime = (ts) => {
    if (!ts) return '';
    try {
      const d = new Date(safeMillis(ts));
      if (isNaN(d.getTime())) return '';
      return d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  };

  const bgMain = isDarkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-800';
  const bgCard = isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';
  const bgInput = isDarkMode ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-400 focus:border-emerald-500' : 'bg-white border-slate-200 text-slate-900 focus:border-emerald-500';
  const textPrimary = isDarkMode ? 'text-white' : 'text-slate-900';
  const textSecondary = isDarkMode ? 'text-slate-400' : 'text-slate-500';

  // القبول التلقائي: لو السواق فعّله على رحلته، التطبيق بيقبل الطلب أول ما يوصل (والتطبيق مفتوح عند السواق)
  const autoAcceptedRef = React.useRef(new Set());
  useEffect(() => {
    if (!user || !Array.isArray(myInbox)) return;
    myInbox.forEach(chat => {
      if (!chat || chat.requestStatus !== 'pending' || !chat.requestSenderId || chat.requestSenderId === user.uid) return;
      if (!chat.tripId || chat.tripId === 'system' || autoAcceptedRef.current.has(chat.chatId)) return;
      const trip = (realTrips || []).find(t => t.id === chat.tripId);
      if (!trip || trip.userId !== user.uid || !trip.autoAccept || !(Number(trip.seats) > 0)) return;
      autoAcceptedRef.current.add(chat.chatId);
      handleTripAction(chat, 'accept');
    });
  });

  const selectedPrefsCount = Object.keys(newTrip.preferences || {}).filter(k => newTrip.preferences[k]).length + (newTrip.notes?.trim() ? 1 : 0);

  if (loading) return <div className="h-screen w-full flex items-center justify-center bg-slate-950"><Loader2 className="animate-spin text-emerald-500" size={40}/></div>;

  const showTracker = !isGuest && activeTrackers.length > 0 && (!activeChat || activeChat.chatId !== (activeTrackers[0]?.type === 'normal' ? activeTrackers[0].data.chatId : activeTrackers[0]?.data.id));
  const riderHomeActive = activeTab === 'home' && homeCategory === 'travel' && viewMode === 'list' && !(userData?.accountRole === 'driver' && !isGuest);
  return (
    <div dir="rtl" style={{ fontFamily: "'Tajawal', system-ui, -apple-system, 'Segoe UI', sans-serif" }} className={`app-root min-h-screen flex flex-col relative transition-colors duration-300 ${bgMain} overflow-x-hidden pb-0`}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800;900&display=swap');
        .app-root :focus-visible { outline: 2px solid #6366f1; outline-offset: 2px; }
        @media (prefers-reduced-motion: reduce) { .app-root * { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; } }
      `}</style>
      {toastMsg && ( <div className="fixed top-24 left-1/2 transform -translate-x-1/2 z-[999] bg-slate-900 text-white px-6 py-3 rounded-full shadow-2xl flex items-center gap-3 border border-slate-700"><CheckCircle2 size={18} className="text-emerald-400" /><p className="text-sm font-bold whitespace-nowrap">{toastMsg}</p></div> )}

      {publicProfileUserId && (
        <PublicProfileModal
          targetUserId={publicProfileUserId}
          isDarkMode={isDarkMode}
          onClose={() => setPublicProfileUserId(null)}
          realTrips={realTrips}
          openChatFromTrip={openChatFromTrip}
        />
      )}

      {showAreaModal && (
        <div className="fixed inset-0 bg-slate-900/95 backdrop-blur-md z-[9999] flex justify-center items-center p-4 pointer-events-auto">
          <div className={`${bgCard} w-full max-w-md rounded-3xl p-6 shadow-2xl flex flex-col border animate-fade-in-up dark:border-slate-700`}>
            
            <div className="flex justify-between items-center mb-3">
              <h2 className={`text-xl font-black text-emerald-600 dark:text-emerald-400 flex items-center gap-2`}>
                <MapPin size={24} /> حدد منطقتك الحالية
              </h2>
              <button aria-label="إغلاق" onClick={() => setShowAreaModal(false)} className="p-2.5 bg-slate-100 dark:bg-slate-800 rounded-full hover:bg-rose-100 hover:text-rose-500 transition-colors"><X size={18}/></button>
            </div>
            
            <p className={`${textSecondary} text-xs font-bold mb-3 leading-relaxed`}>
              يمكنك اختيار <span className="text-emerald-500 font-black">منطقة واحدة أو أكثر</span> لعرض الرحلات المتاحة والمارة بها، ثم اضغط تأكيد:
            </p>

            <button
              type="button"
              onClick={async () => { const ok = await detectAreaAuto(false); if (ok) setShowAreaModal(false); }}
              disabled={autoLocating}
              className="w-full mb-3 h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-60"
            >
              {autoLocating ? <Loader2 size={16} className="animate-spin" /> : <LocateFixed size={16} />}
              {autoLocating ? 'بنحدد مكانك...' : 'حدد منطقتي تلقائيًا من موقعي'}
            </button>
            <p className={`${textSecondary} text-[11px] font-bold mb-2 text-center`}>أو اختار يدويًا:</p>
            
            <div className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border mb-3 ${bgInput}`}>
               <Search size={18} className="text-slate-400 shrink-0" />
               <input 
                 type="text" 
                 placeholder="ابحث عن منطقتك..." 
                 value={areaSearchQuery}
                 onChange={(e) => setAreaSearchQuery(e.target.value)}
                 className="w-full bg-transparent outline-none text-sm font-bold"
               />
               {areaSearchQuery && (
                 <button type="button" onClick={() => setAreaSearchQuery('')} className="text-slate-400 hover:text-rose-500">
                   <X size={16}/>
                 </button>
               )}
            </div>

            {tempSelectedAreas.length > 0 && (
              <div className="flex items-center justify-between px-2 mb-2">
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  تم تحديد ({tempSelectedAreas.length}): {tempSelectedAreas.slice(0, 2).join('، ')}{tempSelectedAreas.length > 2 ? '...' : ''}
                </span>
                <button 
                  type="button" 
                  onClick={() => setTempSelectedAreas([])} 
                  className="text-xs font-bold text-rose-500 hover:underline"
                >
                  إلغاء التحديد
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 max-h-[36vh] overflow-y-auto p-1 [&::-webkit-scrollbar]:hidden">
              {filteredAreas.length > 0 ? filteredAreas.map(area => {
                const isSelected = tempSelectedAreas.includes(area);
                return (
                  <button
                    key={area}
                    type="button"
                    onClick={() => toggleTempArea(area)}
                    className={`p-3 rounded-xl text-xs font-black border transition-all flex items-center justify-center gap-1.5 active:scale-95 ${
                      isSelected 
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' 
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50 hover:border-emerald-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-emerald-900/50'
                    }`}
                  >
                    {isSelected && <Check size={14} className="shrink-0" />}
                    <span className="truncate">{area}</span>
                  </button>
                );
              }) : (
                <div className="col-span-2 text-center py-4 text-slate-500 text-xs font-bold">عذراً، هذه المنطقة غير مدعومة حالياً.</div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-700 space-y-3">
               <button 
                 type="button"
                 onClick={handleConfirmAreas}
                 className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-3.5 rounded-xl font-black text-sm shadow-lg active:scale-95 transition-all flex items-center justify-center gap-2"
               >
                 <CheckCircle2 size={18}/>
                 <span>{tempSelectedAreas.length > 0 ? `تأكيد الاختيار (${tempSelectedAreas.length})` : 'عرض جميع المناطق '}</span>
               </button>

               <div className="flex items-center justify-center gap-2">
                 <input 
                   type="checkbox" 
                   id="hideModal" 
                   checked={hideAreaModalFuture} 
                   onChange={(e) => setHideAreaModalFuture(e.target.checked)}
                   className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                 />
                 <label htmlFor="hideModal" className={`text-xs font-bold cursor-pointer ${textSecondary}`}>لا تظهر هذه الرسالة مرة أخرى عند فتح التطبيق</label>
               </div>
            </div>
          </div>
        </div>
      )}

      <header className={`${(riderHomeActive || activeTab === 'inbox' || activeTab === 'profile') ? 'hidden ' : ''}sticky top-0 z-40 border-b ${isDarkMode ? 'bg-slate-950/90 border-slate-800/80' : 'bg-white/90 border-slate-200/70'} backdrop-blur-xl pointer-events-auto`}>
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center gap-2 sm:gap-3 w-full">

          <button
            type="button"
            aria-label="الصفحة الرئيسية"
            onClick={() => { setActiveTab('home'); setViewMode('list'); }}
            className="flex items-center gap-2 shrink-0"
          >
            {appSettings?.logo ? (
              <img src={appSettings.logo} className="w-10 h-10 object-contain rounded-xl bg-white p-0.5 border border-slate-200/60 dark:border-slate-800 shrink-0" alt="" />
            ) : (
              <span className="bg-emerald-600 text-white w-10 h-10 rounded-xl flex items-center justify-center shadow-sm shrink-0">
                <Car size={20} />
              </span>
            )}
            <span className="hidden sm:inline font-black text-lg text-emerald-600 dark:text-emerald-400 tracking-tight">طريقنا</span>
            <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300" dir="ltr" title={`النسخة ${__APP_VERSION__} · ${__APP_BUILD__}`}>{__APP_VERSION__}</span>
          </button>

          <button
            type="button"
            onClick={openAreaModalWithSync}
            aria-label="تعديل منطقتك الحالية"
            className={`flex-1 min-w-0 h-11 px-3 rounded-xl border flex items-center gap-2 text-right transition-colors active:scale-[0.99] ${
              isDarkMode
                ? 'bg-slate-900 border-slate-800 hover:border-emerald-500/60'
                : 'bg-slate-50 border-slate-200 hover:border-emerald-300'
            }`}
          >
            <MapPin size={17} className="text-emerald-500 shrink-0" />
            <span className="flex-1 min-w-0 leading-tight">
              <span className={`flex items-center gap-1 text-xs font-medium ${textSecondary}`}>{areaAuto && <LocateFixed size={11} className="text-emerald-500" />}{areaAuto ? 'منطقتك تلقائيًا من موقعك' : 'منطقتك'}</span>
              <span className={`block text-sm font-black truncate ${textPrimary}`}>
                {userAreas.length > 0 ? userAreas.join('، ') : 'جميع المناطق'}
              </span>
            </span>
          </button>

          {!isGuest && (
            <button
              type="button"
              aria-label="الإشعارات"
              onClick={() => setShowNotificationsModal(true)}
              className={`relative w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                isDarkMode
                  ? 'bg-slate-900 border-slate-800 hover:bg-slate-800 text-slate-300'
                  : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-600'
              }`}
            >
              <Bell size={20} />
              {(() => {
                const unreadCount = notifications.filter(n => !n.read).length;
                return unreadCount > 0 ? (
                  <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-rose-500 text-white text-xs font-black flex items-center justify-center ring-2 ring-white dark:ring-slate-950">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                ) : null;
              })()}
            </button>
          )}

          {isGuest ? (
            <button
              type="button"
              onClick={forceLoginScreen}
              className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black shrink-0 active:scale-95 transition-transform"
            >
              دخول
            </button>
          ) : (
            <button type="button" aria-label="حسابي" onClick={() => setActiveTab('profile')} className="shrink-0">
              {userData?.photoURL ? (
                <img src={userData.photoURL} className="w-11 h-11 rounded-full object-cover border-2 border-emerald-500/30" alt="" />
              ) : (
                <span className={`w-11 h-11 rounded-full flex items-center justify-center border ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
                  <User size={20} className={textSecondary} />
                </span>
              )}
            </button>
          )}

        </div>
      </header>

      {showNotificationsModal && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-[999] flex justify-center items-start p-4 pointer-events-auto" onClick={() => setShowNotificationsModal(false)}>
          <div className={`${bgCard} w-full max-w-md mt-20 rounded-3xl shadow-2xl flex flex-col max-h-[60vh] border dark:border-slate-700 animate-fade-in-up`} onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b flex justify-between items-center bg-slate-50 dark:bg-slate-800 dark:border-slate-700 shrink-0 rounded-t-[2rem]">
              <h2 className="text-lg font-black flex items-center gap-2"><Bell className="text-emerald-500"/> التنبيهات الذكية</h2>
              <button aria-label="إغلاق" onClick={() => setShowNotificationsModal(false)} className="p-2.5 bg-slate-200 dark:bg-slate-700 rounded-full hover:bg-rose-100 hover:text-rose-500 transition-colors"><X size={20}/></button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
              {notifications.length === 0 ? (
                <div className="text-center py-10 text-slate-500">
                   <Bell size={40} className="mx-auto mb-3 opacity-30"/>
                   <p className="font-bold">لا توجد إشعارات جديدة</p>
                   <p className="text-xs mt-2 opacity-70">فعل التنبيهات من البحث وهيوصلك إشعار هنا</p>
                </div>
              ) : (
                notifications.map(notif => (
                  <div key={notif.id} onClick={async () => {
                     if (!notif.read) {
                       try { await updateDoc(doc(db, 'notifications', notif.id), {read: true}); } catch(e){}
                     }
                     setShowNotificationsModal(false);
                     setActiveTab('home');
                  }} className={`p-4 rounded-xl mb-3 cursor-pointer border transition-colors ${!notif.read ? 'bg-emerald-50/50 border-emerald-200 dark:bg-emerald-900/20 dark:border-emerald-800' : 'bg-slate-50 border-slate-200 dark:bg-slate-800 dark:border-slate-700'}`}>
                    <div className="flex items-start gap-3">
                       <div className={`p-2 rounded-full shrink-0 ${!notif.read ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-800 dark:text-emerald-300' : 'bg-slate-200 text-slate-500 dark:bg-slate-700'}`}>
                          <Car size={18}/>
                       </div>
                       <div>
                          <h4 className={`font-bold text-sm ${!notif.read ? 'text-emerald-700 dark:text-emerald-400' : textPrimary}`}>{notif.title}</h4>
                          <p className={`text-xs mt-1 ${textSecondary} leading-relaxed`}>{notif.body}</p>
                       </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {userData && (userData.isBanned || (userData.fullBanUntil && userData.fullBanUntil > Date.now()) || (userData.tripBanUntil && userData.tripBanUntil > Date.now()) || (userData.chatBanUntil && userData.chatBanUntil > Date.now())) && (
        <div className="bg-rose-600 text-white px-4 py-2 text-center text-xs font-black flex items-center justify-center gap-2 shadow-md z-30">
          <Lock size={14} className="shrink-0"/>
          <span>
            {userData.isBanned || (userData.fullBanUntil && userData.fullBanUntil > Date.now())
              ? `حسابك موقوف حالياً عن اتخاذ الإجراءات (${getRemainingBanText(userData.fullBanUntil) || 'تواصل مع الإدارة'})`
              : (userData.tripBanUntil && userData.tripBanUntil > Date.now())
                ? `حسابك مقيد مؤقتاً من نشر الرحلات (${getRemainingBanText(userData.tripBanUntil)})`
                : `حسابك مقيد مؤقتاً من المحادثات (${getRemainingBanText(userData.chatBanUntil)})`}
          </span>
        </div>
      )}

      {activeTab === 'home' && !isGuest && (
        <div className={`fixed bottom-[88px] inset-x-0 z-50 flex flex-col items-center gap-2 px-4 pointer-events-none transition-all duration-300 ${isScrolling ? 'translate-y-28 opacity-0' : 'translate-y-0 opacity-100'}`}>
        {showTracker && <LiveTrackerBar activeTrackers={activeTrackers} isDarkMode={isDarkMode} user={user} setActiveChat={setActiveChat} setActiveTab={setActiveTab} setViewMode={setViewMode} onHome handleTripAction={(chatInfo, actionType, payload) => handleTripAction(chatInfo, actionType, payload)}/>}
          <button
            onClick={() => {
              if (riderHomeActive) { setShowRiderSheet(true); return; }
              if (checkUserRestriction('trip')) return;
              if (!driverReady && !sessionStorage.getItem('tq_unv')) { setShowDriverGate(true); return; }
              setNewTrip(n => ({ ...n, type: 'offer', category: 'travel' }));
              setShowAddModal(true);
            }}
            aria-label={riderHomeActive ? 'دوّر على كرسي فاضي' : 'انشر رحلتك في نص دقيقة'}
            className="pointer-events-auto w-full max-w-md rounded-3xl bg-[#0b2a22] text-white p-3.5 flex items-center gap-3 shadow-2xl shadow-slate-900/30 active:scale-[0.98] transition-transform"
          >
            <span className="px-5 h-11 rounded-xl bg-white text-slate-900 font-black text-sm shrink-0 flex items-center">{riderHomeActive ? 'دوّر' : 'انشر'}</span>
            <span className="flex-1 text-right"><span className="block font-black">{riderHomeActive ? 'دوّر على كرسي فاضي' : 'عندك كراسي فاضية؟'}</span><span className="block text-xs text-slate-300 font-bold">{riderHomeActive ? 'شوف الرحلات المتاحة دلوقتي' : 'انشر رحلتك في نص دقيقة'}</span></span>
            <span className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center shrink-0">{riderHomeActive ? <Search size={19} /> : <Car size={19} />}</span>
          </button>
        </div>
      )}

      {showPerm && !isGuest && user && (
        <div className="fixed inset-0 z-[210] flex items-end justify-center bg-slate-900/60" dir="rtl">
          <div className="w-full max-w-md bg-white rounded-t-3xl p-6 pb-8 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center"><Bell size={24} /></div>
            <h3 className="font-black text-xl text-slate-900">فعّل الإشعارات والموقع</h3>
            <p className="text-sm font-bold text-slate-500 leading-relaxed">عشان توصلك طلبات الانضمام والرسائل حتى والتطبيق مقفول، وعشان نظبطلك الرحلات القريبة منك. تقدر تقفلهم في أي وقت من حسابي.</p>
            <button onClick={runPermFlow} disabled={permBusy} className="w-full h-14 rounded-2xl bg-[#0b6b52] text-white font-black text-lg flex items-center justify-center gap-2">{permBusy ? <Loader2 className="animate-spin" size={20} /> : 'تفعيل'}</button>
            <button onClick={skipPerm} disabled={permBusy} className="w-full text-sm font-black text-slate-400 py-1">مش دلوقتي</button>
          </div>
        </div>
      )}

      {showDriverGate && (
        <div className="fixed inset-0 z-[210] flex items-end justify-center bg-slate-900/60" onClick={() => setShowDriverGate(false)} dir="rtl">
          <div className="w-full max-w-md bg-white rounded-t-3xl p-6 pb-8 space-y-4" onClick={e => e.stopPropagation()}>
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center"><Car size={24} /></div>
            <h3 className="font-black text-xl text-slate-900">تقدر تنشر دلوقتي، بس وثّق حسابك</h3>
            <p className="text-sm font-bold text-slate-500 leading-relaxed">السواق غير الموثق بيوصله طلبات أقل، لأن الركاب بيفضلوا الموثقين. التوثيق بياخد دقايق (بطاقة ورخصة){userData?.verificationStatus === 'pending' ? '، وطلبك قيد المراجعة دلوقتي' : ''}، وبياخد مراجعة من الإدارة.</p>
            <button onClick={() => { setShowDriverGate(false); setActiveTab('profile'); }} className="w-full h-14 rounded-2xl bg-[#0b6b52] text-white font-black text-lg">وثّق حسابي</button>
            <button onClick={() => { try { sessionStorage.setItem('tq_unv', '1'); } catch (e) { /* ignore */ } setShowDriverGate(false); setNewTrip(n => ({ ...n, type: 'offer', category: 'travel' })); setShowAddModal(true); }} className="w-full text-sm font-black text-slate-500 py-1">كمّل النشر من غير توثيق</button>
          </div>
        </div>
      )}

      {showRiderSheet && riderHomeActive && (
        <div className="fixed inset-0 z-[200] flex items-end justify-center bg-slate-900/50" onClick={() => setShowRiderSheet(false)}>
          <div className="w-full max-w-md bg-white rounded-t-3xl p-5 pb-8 space-y-3" dir="rtl" onClick={e => e.stopPropagation()}>
            <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-1" />
            <h3 className="font-black text-lg text-slate-900 text-right">عايز تعمل إيه؟</h3>
            <button onClick={() => { setShowRiderSheet(false); setTimeout(() => { const el = document.getElementById('rider-nearby'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 50); }} className="w-full rounded-2xl border border-slate-200 p-4 flex items-center gap-3 text-right active:scale-[0.98]">
              <span className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0"><Search size={20} /></span>
              <span className="flex-1"><span className="block font-black text-slate-900">دوّر على رحلة</span><span className="block text-xs font-bold text-slate-500">شوف الرحلات المتاحة دلوقتي</span></span>
            </button>
            <button onClick={() => { setShowRiderSheet(false); if (checkUserRestriction('trip')) return; const d = new Date(Date.now() + 30 * 60000); const pad = n => String(n).padStart(2, '0'); setNewTrip(n => ({ ...n, category: 'travel', type: 'request', date: n.date || `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: n.time || `${pad(d.getHours())}:${pad(d.getMinutes())}` })); setShowAddModal(true); }} className="w-full rounded-2xl bg-[#0b2a22] text-white p-4 flex items-center gap-3 text-right active:scale-[0.98]">
              <span className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center shrink-0"><MapPin size={20} /></span>
              <span className="flex-1"><span className="block font-black">اطلب رحلة</span><span className="block text-xs font-bold text-slate-300">قول رايح فين والسواقين يوصلولك</span></span>
            </button>
          </div>
        </div>
      )}

      {showGroups && !isGuest && user && (
        <GroupsScreen user={user} userData={userData} isDarkMode={isDarkMode} realTrips={realTrips} triggerToast={triggerToast}
          onClose={() => setShowGroups(false)}
          onPostInGroup={(gid) => { setNewTrip(n => ({ ...n, groupId: gid })); setShowAddModal(true); }} />
      )}

      {mapPick && (
        <MapPicker title={mapPick === 'from' ? 'حدد نقطة الانطلاق' : 'حدد نقطة الوصول'}
          onClose={() => setMapPick(null)}
          onConfirm={(pin) => {
            const hay = `${pin.city} ${pin.district || ''} ${pin.state} ${pin.label}`;
            let area = allAreas.find(a => a && hay.includes(a));
            if (!area) {
              let best = null, bd = 10;
              allAreas.forEach(a => { const c = ALL_PLACES_COORDS[a]; if (!c) return; const dy = (c[0] - pin.lat) * 111, dx = (c[1] - pin.lng) * 96; const d = Math.sqrt(dx * dx + dy * dy); if (d < bd) { bd = d; best = a; } });
              area = best;
            }
            // مكان بره المناطق الجاهزة: بنسجل المنطقة والمحافظة اللي اتجابوا من العنوان
            if (!area) area = (pin.city || pin.district || pin.state || '').replace(/^محافظة /, '');
            const geo = mapPick === 'from' ? { fromLat: pin.lat, fromLng: pin.lng, fromGov: (pin.state || '').replace(/^محافظة /, '') } : { toLat: pin.lat, toLng: pin.lng, toGov: (pin.state || '').replace(/^محافظة /, '') };
            setNewTrip(n => mapPick === 'from'
              ? ({ ...n, ...geo, from: area || n.from, fromDetails: pin.street || '' })
              : ({ ...n, ...geo, to: area || n.to, toDetails: pin.street || '' }));
            setMapPick(null);
          }} />
      )}

      {showAddModal && !isGuest && (
        <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-sm z-[200] flex justify-center items-end sm:items-center p-0 sm:p-4 pointer-events-auto">
          <div className={`${isDarkMode ? bgCard : 'bg-[#f6f8f7]'} w-full h-[100dvh] sm:h-auto sm:max-w-md sm:max-h-[90vh] rounded-none sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-fade-in-up border dark:border-slate-700`}>
            <div className="px-4 pt-4 pb-3 flex items-center gap-3 shrink-0">
              <button aria-label="إغلاق" onClick={() => setShowAddModal(false)} className="w-11 h-11 rounded-2xl bg-white border border-slate-200 flex items-center justify-center shrink-0"><ChevronRight size={20}/></button>
              <div className="text-right"><h2 className="text-2xl font-black text-slate-900">{newTrip.type === 'request' ? 'طلب رحلة' : 'رحلة جديدة'}</h2><p className="text-xs font-bold text-slate-500">{newTrip.type === 'request' ? 'اكتب مشوارك وسواقين الخط هيشوفوه' : 'السواق · انشر في نص دقيقة'}</p></div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
              <div className="grid grid-cols-2 gap-2">
                <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                  <button type="button" onClick={() => setNewTrip({...newTrip, category: 'travel'})} className={`flex-1 py-2 rounded-lg text-xs font-black transition-all ${newTrip.category === 'travel' ? 'bg-white text-emerald-600 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500'}`}> سفر</button>
                  <button type="button" onClick={() => setNewTrip({...newTrip, category: 'parcel'})} className={`flex-1 py-2 rounded-lg text-xs font-black transition-all ${newTrip.category === 'parcel' ? 'bg-white text-emerald-600 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500'}`}> أمانات</button>
                </div>

                <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                  <button type="button" onClick={() => setNewTrip({...newTrip, type: 'offer'})} className={`flex-1 py-2 rounded-lg text-xs font-black transition-all ${newTrip.type === 'offer' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-500'}`}>
                    {newTrip.category === 'parcel' ? 'مسافر ناقل' : 'سائق'}
                  </button>
                  <button type="button" onClick={() => setNewTrip({...newTrip, type: 'request'})} className={`flex-1 py-2 rounded-lg text-xs font-black transition-all ${newTrip.type === 'request' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-500'}`}>
                    {newTrip.category === 'parcel' ? 'مرسل طرد' : 'راكب'}
                  </button>
                </div>
              </div>

              {newTrip.type === 'offer' && newTrip.category === 'travel' && (
                <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl">
                  <button type="button" onClick={() => setNewTrip({ ...newTrip, recurring: false })} className={`flex-1 py-2.5 rounded-xl text-sm font-black transition-all ${!newTrip.recurring ? 'bg-white text-emerald-700 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500'}`}>رحلة واحدة</button>
                  <button type="button" onClick={() => setNewTrip({ ...newTrip, recurring: true })} className={`flex-1 py-2.5 rounded-xl text-sm font-black transition-all ${newTrip.recurring ? 'bg-white text-emerald-700 shadow-sm dark:bg-slate-700 dark:text-white' : 'text-slate-500'}`}>رحلات متكررة</button>
                </div>
              )}

              <form id="addTripForm" onSubmit={handleAddTrip} className="space-y-3 [&_select]:!rounded-2xl [&_select]:!bg-white [&_select]:!font-black [&_input:not([type=checkbox])]:!rounded-2xl [&_input:not([type=checkbox])]:!bg-white [&_textarea]:!rounded-2xl [&_textarea]:!bg-white">
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center px-1">
                    <label className="text-xs font-black text-slate-500"> نقطة الانطلاق</label>
                    <button type="button" onClick={() => setMapPick('from')} className="text-xs font-black text-emerald-700 flex items-center gap-1 bg-emerald-50 px-2.5 py-1 rounded-lg"><MapPin size={11}/> اختار من الخريطة</button>
                    <button type="button" onClick={() => getMyCity((locationData) => setNewTrip({...newTrip, from: locationData.city, fromDetails: locationData.details}))} disabled={isLocating} className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 hover:underline bg-emerald-50 dark:bg-emerald-900/30 px-2 py-0.5 rounded-lg">
                      {isLocating ? <Loader2 size={11} className="animate-spin"/> : <MapPin size={11}/>} تحديد تلقائي
                    </button>
                  </div>
                  {locationError && <p className="text-xs text-rose-500 px-1">{locationError}</p>}
                  
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select required value={newTrip.from} onChange={e => setNewTrip({...newTrip, from: e.target.value})} className={`w-full p-3 rounded-xl border font-bold text-xs outline-none ${bgInput}`}>
                      <option value="" disabled>المنطقة / المحافظة *</option>
                      {newTrip.from && !allAreas.includes(newTrip.from) && <option value={newTrip.from}>{newTrip.fromGov && newTrip.fromGov !== newTrip.from ? `${newTrip.fromGov} · ${newTrip.from}` : newTrip.from}</option>}
                      {allAreas.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <input type="text" placeholder="تفصيل التحرك (اختياري: أمام مول العرب)" value={newTrip.fromDetails} onChange={e => setNewTrip({...newTrip, fromDetails: e.target.value})} className={`w-full p-3 rounded-xl border font-medium text-xs outline-none ${bgInput}`}/>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between items-center px-1">
                    <label className="text-xs font-black text-slate-500"> نقطة الوصول</label>
                    <button type="button" onClick={() => setMapPick('to')} className="text-xs font-black text-emerald-700 flex items-center gap-1 bg-emerald-50 px-2.5 py-1 rounded-lg"><MapPin size={11}/> اختار من الخريطة</button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select required value={newTrip.to} onChange={e => setNewTrip({...newTrip, to: e.target.value})} className={`w-full p-3 rounded-xl border font-bold text-xs outline-none ${bgInput}`}>
                      <option value="" disabled>الوجهة / المحافظة *</option>
                      {newTrip.to && !allAreas.includes(newTrip.to) && <option value={newTrip.to}>{newTrip.toGov && newTrip.toGov !== newTrip.to ? `${newTrip.toGov} · ${newTrip.to}` : newTrip.to}</option>}
                      {allAreas.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <input type="text" placeholder="تفصيل الوصول (اختياري)" value={newTrip.toDetails} onChange={e => setNewTrip({...newTrip, toDetails: e.target.value})} className={`w-full p-3 rounded-xl border font-medium text-xs outline-none ${bgInput}`}/>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowRouteSelector(!showRouteSelector)}
                    className={`w-full p-2.5 flex items-center justify-between text-xs font-black transition-colors ${
                      isDarkMode ? 'bg-slate-800/70 text-emerald-400 hover:bg-slate-800' : 'bg-emerald-50/60 text-emerald-700 hover:bg-emerald-50'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Route size={14} />
                      <span>خط السير: المناطق التي ستمر عليها (اختياري)</span>
                      {newTrip.routeAreas?.length > 0 && (
                        <span className="bg-emerald-600 text-white text-xs px-2 py-0.5 rounded-full">
                          {newTrip.routeAreas.length} منطقة
                        </span>
                      )}
                    </span>
                    {showRouteSelector ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>

                  {showRouteSelector && (
                    <div className="p-2.5 bg-slate-50/70 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-700 space-y-2 animate-fade-in-up">
                      {newTrip.routeAreas?.length > 0 && (
                        <div className="flex justify-end">
                          <button type="button" onClick={() => setNewTrip(prev => ({ ...prev, routeAreas: [] }))} className="text-xs font-bold text-rose-500 hover:underline">
                            مسح الكل
                          </button>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto [&::-webkit-scrollbar]:hidden">
                        {allAreas.filter(a => a !== newTrip.from && a !== newTrip.to).map(area => {
                          const isSelected = (newTrip.routeAreas || []).includes(area);
                          return (
                            <button
                              key={area}
                              type="button"
                              onClick={() => {
                                setNewTrip(prev => {
                                  const current = prev.routeAreas || [];
                                  return {
                                    ...prev,
                                    routeAreas: current.includes(area) ? current.filter(item => item !== area) : [...current, area]
                                  };
                                });
                              }}
                              className={`px-2.5 py-1.5 text-xs font-bold rounded-lg border transition-all flex items-center gap-1 ${
                                isSelected 
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' 
                                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                              }`}
                            >
                              {isSelected && <Check size={11} />}
                              <span>{area}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-500 px-1">تاريخ الرحلة *</label>
                    <input type="date" required value={newTrip.date} onChange={e => setNewTrip({...newTrip, date: e.target.value})} className={`w-full p-2.5 rounded-xl border font-bold text-xs outline-none ${bgInput}`}/>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-500 px-1">وقت التحرك *</label>
                    <input type="time" required value={newTrip.time} onChange={e => setNewTrip({...newTrip, time: e.target.value})} className={`w-full p-2.5 rounded-xl border font-bold text-xs outline-none ${bgInput}`}/>
                  </div>
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 bg-white dark:bg-slate-900">
                    <label className="text-[11px] font-bold text-slate-500">{newTrip.category === 'parcel' ? 'عدد الطرود' : 'كراسي فاضية'}</label>
                    <div className="flex items-center justify-between mt-1.5 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                      <button type="button" aria-label="زيادة" onClick={() => setNewTrip({...newTrip, seats: Math.min(8, Number(newTrip.seats || 1) + 1)})} className="w-11 h-10 text-lg font-black text-emerald-700">+</button>
                      <span className="text-xl font-black">{newTrip.seats || 1}</span>
                      <button type="button" aria-label="نقص" onClick={() => setNewTrip({...newTrip, seats: Math.max(1, Number(newTrip.seats || 1) - 1)})} className="w-11 h-10 text-lg font-black text-slate-500">-</button>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 bg-white dark:bg-slate-900">
                    <label className="text-[11px] font-bold text-slate-500">{newTrip.category === 'parcel' ? 'التكلفة للطرد' : 'السعر للفرد'}</label>
                    <div className="flex items-baseline gap-1 mt-1.5 h-10">
                      <input type="number" inputMode="numeric" required placeholder="0" value={newTrip.cost} onChange={e => setNewTrip({...newTrip, cost: e.target.value})} className="w-full bg-transparent text-2xl font-black outline-none" />
                      <span className="text-xs font-bold text-slate-500 shrink-0">ج.م</span>
                    </div>
                  </div>
                </div>

                <FairPriceHint trip={newTrip} onUse={(c) => setNewTrip({ ...newTrip, cost: String(c) })} />

                {newTrip.category === 'travel' && Number(newTrip.cost) > 0 && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3 text-xs font-bold text-slate-600 dark:text-slate-300 text-right">
                    {newTrip.type === 'offer'
                      ? <>تقسيمة الرحلة: الكرسي بـ <span className="text-emerald-700 dark:text-emerald-400 font-black">{newTrip.cost} ج</span>{Number(newTrip.seats) > 1 ? <> · لو الـ {newTrip.seats} كراسي اتملوا هتقبض <span className="text-emerald-700 dark:text-emerald-400 font-black">{Number(newTrip.cost) * Number(newTrip.seats)} ج</span></> : null}</>
                      : <>هتدفع <span className="text-emerald-700 dark:text-emerald-400 font-black">{Number(newTrip.cost) * Number(newTrip.seats || 1)} ج</span> إجمالي {Number(newTrip.seats) > 1 ? `(${newTrip.seats} كراسي × ${newTrip.cost} ج)` : 'للكرسي'} كاش للسواق</>}
                  </div>
                )}

                                <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-900/20 dark:border-emerald-800 p-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                   التواصل داخل التطبيق فقط، ولا يظهر رقم هاتفك لأي حد.
                </div>
                {newTrip.type === 'offer' && newTrip.category === 'travel' && (
                  <div className="space-y-2 pt-1">

                    {newTrip.recurring && (
                      <div className="flex flex-wrap gap-1.5">
                        {[['الأحد',0],['الاثنين',1],['الثلاثاء',2],['الأربعاء',3],['الخميس',4],['الجمعة',5],['السبت',6]].map(([l,d]) => (
                          <button key={d} type="button" onClick={() => setNewTrip({ ...newTrip, recurDays: newTrip.recurDays.includes(d) ? newTrip.recurDays.filter(x => x !== d) : [...newTrip.recurDays, d] })} className={`px-3.5 py-2 rounded-full text-xs font-black border ${newTrip.recurDays.includes(d) ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'}`}>{l}</button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {newTrip.type === 'offer' && userData?.carModel && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 flex items-center gap-3">
                    <span className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0"><Car size={20} /></span>
                    <span className="flex-1 min-w-0"><span className="block font-black text-sm truncate">{userData.carModel}{userData.carColor ? ` · ${userData.carColor}` : ''}</span><span className="block text-xs font-bold text-slate-500">عربيتك من الحساب</span></span>
                  </div>
                )}

                {newTrip.type === 'offer' && newTrip.category === 'travel' && (
                  <button type="button" role="switch" aria-checked={!!newTrip.autoAccept} onClick={() => setNewTrip({ ...newTrip, autoAccept: !newTrip.autoAccept })} className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 flex items-center gap-3 text-right">
                    <span className="flex-1"><span className="block font-black text-sm">اقبل الطلبات تلقائي</span><span className="block text-xs font-bold text-slate-500">أي راكب يطلب مقعد بيتقبل لوحده (والتطبيق مفتوح عندك)</span></span>
                    <span className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${newTrip.autoAccept ? 'bg-emerald-600' : 'bg-slate-300'}`}><span className="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all" style={{ right: newTrip.autoAccept ? 22 : 2 }} /></span>
                  </button>
                )}

                <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowExtraPrefs(!showExtraPrefs)}
                    className={`w-full p-2.5 flex items-center justify-between text-xs font-black transition-colors ${
                      isDarkMode ? 'bg-slate-800/70 text-slate-200 hover:bg-slate-800' : 'bg-slate-100/80 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Sparkles size={14} className="text-amber-500" />
                      <span>تفضيلات الرحلة وملاحظات إضافية (بنات فقط / تكييف)</span>
                      {selectedPrefsCount > 0 && (
                        <span className="bg-amber-500 text-slate-950 text-xs px-2 py-0.5 rounded-full">
                          {selectedPrefsCount} مفعل
                        </span>
                      )}
                    </span>
                    {showExtraPrefs ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>

                  {showExtraPrefs && (
                    <div className="p-3 bg-slate-50/70 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-700 space-y-3 animate-fade-in-up">
                      <div 
                        onClick={() => setNewTrip({...newTrip, preferences: {...newTrip.preferences, femalesOnly: !newTrip.preferences.femalesOnly}})}
                        className={`p-3 rounded-xl border-2 cursor-pointer transition-all flex items-center justify-between ${
                          newTrip.preferences.femalesOnly 
                            ? 'bg-pink-50 border-pink-400 text-pink-800 dark:bg-pink-950/40 dark:border-pink-700 dark:text-pink-200 shadow-sm' 
                            : 'bg-white border-slate-200 dark:bg-slate-800 dark:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-lg"></span>
                          <div>
                            <h4 className="text-xs font-black">رحلة سيدات (بنات فقط) </h4>
                            <p className="text-xs opacity-80 font-bold">يظهر الكارت باللون الوردي ومكتوب عليه "بنات فقط"</p>
                          </div>
                        </div>
                        <div className={`w-5 h-5 rounded-md flex items-center justify-center border ${newTrip.preferences.femalesOnly ? 'bg-pink-500 border-pink-500 text-white' : 'border-slate-300 dark:border-slate-600'}`}>
                          {newTrip.preferences.femalesOnly && <Check size={13} />}
                        </div>
                      </div>

                      <div className="flex gap-1.5 flex-wrap">
                        {Object.keys(newTrip.preferences).filter(k => k !== 'femalesOnly').map(key => {
                          const labels = { ac: 'تكييف ', noSmoking: 'ممنوع التدخين ', luggage: 'شنط سفر ', families: 'عائلات ' };
                          return (
                            <label key={key} className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border cursor-pointer text-xs font-bold transition-colors ${newTrip.preferences[key] ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'}`}>
                              <input type="checkbox" className="hidden" checked={newTrip.preferences[key]} onChange={(e) => setNewTrip({...newTrip, preferences: {...newTrip.preferences, [key]: e.target.checked}})} />
                              {labels[key]}
                            </label>
                          );
                        })}
                      </div>

                      <textarea rows="2" placeholder="ملاحظات إضافية عن الرحلة أو حجم الشنط..." value={newTrip.notes} onChange={e => setNewTrip({...newTrip, notes: e.target.value})} className={`w-full p-3 rounded-xl border font-bold text-xs outline-none resize-none ${bgInput}`}></textarea>
                    </div>
                  )}
                </div>

              </form>
            </div>
            <div className="p-3.5 border-t bg-slate-50 dark:bg-slate-800 dark:border-slate-700 shrink-0">
               <button type="submit" form="addTripForm" disabled={isSubmitting} className="w-full bg-[#0b6b52] text-white h-14 rounded-2xl font-black text-lg shadow-lg active:scale-95 flex justify-center items-center gap-2">
                 {isSubmitting ? <Loader2 className="animate-spin" size={20}/> : <>{newTrip.type === 'request' ? 'ابعت الطلب' : 'انشر الرحلة'} <Plus size={18}/></>}
               </button>
            </div>
          </div>
        </div>
      )}

      {!isGuest && user && userData?.accountRole === 'driver' && !activeChat && !driverBusyTrip && <NearbyRequestPopup user={user} realTrips={realTrips} userAreas={userAreas} onOffer={(tr, neg) => (neg ? openChatFromTrip({ ...tr, openNegotiation: true }) : acceptRequestFromCard(tr))} />}

      {activeTab === 'home' && !isGuest && userData?.accountRole === 'driver' && homeCategory === 'travel' && (
        <DriverDashboard user={user} userData={userData} isDarkMode={isDarkMode} realTrips={realTrips} myInbox={myInbox} isAdmin={isAdmin}
          handleTripAction={handleTripAction} openChatFromTrip={openChatFromTrip} triggerToast={triggerToast} onOpenPublicProfile={(uid) => setPublicProfileUserId(uid)}
          onPost={() => { if (checkUserRestriction('trip')) return; setNewTrip(n => ({ ...n, type: 'offer', category: 'travel' })); setShowAddModal(true); }}
          onSwitchToRider={async () => { try { await updateDoc(doc(db, USERS_COLLECTION, user.uid), { accountRole: 'passenger' }); setUserData(p => ({ ...(p || {}), accountRole: 'passenger' })); triggerToast('رجعت لوضع الراكب'); } catch (e) { triggerToast('حصل خطأ'); } }}
          onOpenRequests={() => setActiveTab('inbox')} onOpenChat={(c) => setActiveChat(c)} userAreas={userAreas} onAcceptRequest={acceptRequestFromCard} />
      )}

      {riderHomeActive && (
        <RiderHome user={user} userData={userData} isGuest={isGuest} isAdmin={isAdmin} isDarkMode={isDarkMode} realTrips={realTrips.filter(t => !t.groupId)}
          stations={stations} links={links} transit={transit} openChatFromTrip={openChatFromTrip} onOpenPublicProfile={(uid) => setPublicProfileUserId(uid)}
          triggerToast={triggerToast} setHomeCategory={setHomeCategory} setViewMode={setViewMode}
          onPost={(type, f, t, extra) => { setNewTrip(n => ({ ...n, category: 'travel', type: type || n.type, from: f || n.from, to: t || n.to, ...(extra || {}) })); setShowAddModal(true); }}
          onOpenNotifications={() => setShowNotificationsModal(true)} unread={notifications.filter(n => !n.read).length}
          onOpenProfile={() => setActiveTab('profile')} onOpenArea={openAreaModalWithSync} onOpenGroups={() => setShowGroups(true)} onLogin={forceLoginScreen}
          userAreas={userAreas} version={String(__APP_VERSION__)} logo={appSettings?.logo || null} />
      )}
      {activeTab === 'home' && !riderHomeActive && !(userData?.accountRole === 'driver' && homeCategory === 'travel' && !isGuest) && (
        <HomeScreen 
          user={user} isAdmin={isAdmin} isDarkMode={isDarkMode} realTrips={realTrips.filter(t => !t.groupId)} onOpenGroups={() => setShowGroups(true)} stations={stations} links={links} transit={transit} areas={allAreas} isGuest={isGuest}
          homeCategory={homeCategory} setHomeCategory={setHomeCategory} viewMode={viewMode} setViewMode={setViewMode} filterType={filterType} setFilterType={setFilterType}
          filterFrom={filterFrom} setFilterFrom={setFilterFrom} filterTo={filterTo} setFilterTo={setFilterTo} openChatFromTrip={openChatFromTrip}
          setSelectedStation={setSelectedStation} triggerToast={triggerToast} appSettings={appSettings} 
          userArea={userArea} userAreas={userAreas} onOpenAreaModal={openAreaModalWithSync}
          onOpenPublicProfile={(uid) => setPublicProfileUserId(uid)}
        />
      )}

      {selectedStation && (
        <StationModal station={selectedStation} stations={stations} links={links} transit={transit} user={user} isAdmin={isAdmin} isGuest={isGuest} isDarkMode={isDarkMode} onClose={() => setSelectedStation(null)} triggerToast={triggerToast}/>
      )}

      {activeTab === 'profile' && (
        <ProfileScreen onOpenGroups={() => setShowGroups(true)} 
          user={user} 
          userData={userData} 
          setUserData={setUserData} 
          isGuest={isGuest} 
          isAdmin={isAdmin} 
          isDarkMode={isDarkMode} 
          toggleTheme={toggleTheme} 
          handleLogout={handleLogout} 
          handleEditName={handleEditName} 
          setShowVerifyModal={setShowVerifyModal} 
          setShowAdminPanel={setShowAdminPanel} 
          forceSignUpScreen={forceSignUpScreen}
          realTrips={realTrips}
          openChatFromTrip={openChatFromTrip}
          triggerToast={triggerToast}
          onOpenPublicProfile={(uid) => setPublicProfileUserId(uid)} userAreas={userAreas}
        />
      )}

      {activeChat && !isGuest && ( 
        <ChatModal 
          baseChatData={activeChat} 
          user={user} 
          userData={userData} 
          isDarkMode={isDarkMode} 
          onClose={() => setActiveChat(null)} 
          triggerToast={triggerToast} 
          handleTripAction={handleTripAction}
          onOpenPublicProfile={(uid) => setPublicProfileUserId(uid)}
        /> 
      )}
      
      {showVerifyModal && ( <VerifyModal user={user} isDarkMode={isDarkMode} onClose={() => setShowVerifyModal(false)} triggerToast={triggerToast} setUserData={setUserData} /> )}
      {showAdminPanel && isAdmin && ( 
        <AdminPanel 
          isDarkMode={isDarkMode} 
          onClose={() => setShowAdminPanel(false)} 
          triggerToast={triggerToast} 
          appSettings={appSettings} 
          user={user} 
          openAdminChat={openAdminChat}
          realTrips={realTrips}
          onOpenPublicProfile={(uid) => setPublicProfileUserId(uid)}
        /> 
      )}

      {activeTab === 'inbox' && (
        <RequestsScreen onBack={() => setActiveTab('home')} onOpenGroups={() => setShowGroups(true)} trips={realTrips} myInbox={myInbox} user={user} isDarkMode={isDarkMode} isGuest={isGuest} handleTripAction={handleTripAction} setActiveChat={setActiveChat} setPublicProfileUserId={setPublicProfileUserId} formatShortSentTime={formatShortSentTime} onLogin={forceSignUpScreen} />
      )}

        {(() => {
          if (!user || isGuest) return null;
          const c = (myInbox || []).find(x => x && x.requestStatus === 'completed' && !x.isGroup && x.otherPersonId && x.otherPersonId !== 'system'
            && (Date.now() - Number(x.completedCycleId || 0)) < 3 * 86400000
            && !(Array.isArray(x.ratedTripKeys) && x.ratedTripKeys.includes(ratingKey(x))) && !rateSkip.includes(ratingKey(x)));
          if (!c) return null;
          const isDrv = (c.tripType === 'offer' || c.tripType === 'delivery') ? c.tripOwnerId === user.uid : c.tripOwnerId !== user.uid;
          return <RatingScreen chat={c} user={user} userData={userData} isDriver={isDrv} triggerToast={triggerToast}
            onDone={(ok) => { if (!ok) { const k = [...rateSkip, ratingKey(c)]; setRateSkip(k); try { localStorage.setItem('tq_rate_skip', JSON.stringify(k)); } catch (e) {} } }} />;
        })()}
      {!isGuest && activeTrackers.length > 0 && (!activeChat || activeChat.chatId !== (activeTrackers[0]?.type === 'normal' ? activeTrackers[0].data.chatId : activeTrackers[0]?.data.id)) && activeTab !== 'home' && (
        <LiveTrackerBar activeTrackers={activeTrackers} isDarkMode={isDarkMode} user={user} setActiveChat={setActiveChat} setActiveTab={setActiveTab} setViewMode={setViewMode} handleTripAction={(chatInfo, actionType, payload) => handleTripAction(chatInfo, actionType, payload)}/>
      )}

      <nav className={`fixed bottom-0 w-full z-[100] border-t ${isDarkMode ? 'bg-slate-950/95 border-slate-800' : 'bg-white/95 border-slate-100'} backdrop-blur-lg pointer-events-auto transition-all duration-300 ${
        isScrolling ? 'translate-y-full opacity-0 pointer-events-none' : 'translate-y-0 opacity-100'
      }`}>
        <div className="flex justify-around items-center h-[70px] w-full max-w-md md:max-w-3xl mx-auto px-2 pb-2">
          <button onClick={() => { setActiveTab('home'); setHomeCategory('travel'); setViewMode('list'); }} className={`flex flex-col items-center justify-center gap-1 w-20 relative transition-colors ${activeTab === 'home' && homeCategory !== 'stations' ? 'text-emerald-600 dark:text-emerald-400' : textSecondary}`}><Home size={22} /><span className="text-xs font-bold">الرئيسية</span></button>
          <button onClick={() => { setActiveTab('home'); setHomeCategory('stations'); setViewMode('list'); }} className={`flex flex-col items-center justify-center gap-1 w-20 relative transition-colors ${activeTab === 'home' && homeCategory === 'stations' ? 'text-emerald-600 dark:text-emerald-400' : textSecondary}`}><Route size={22} /><span className="text-xs font-bold">الخطوط</span></button>
          <button onClick={() => setActiveTab('inbox')} className={`flex flex-col items-center justify-center gap-1 w-20 relative transition-colors ${activeTab === 'inbox' ? 'text-emerald-600 dark:text-emerald-400' : textSecondary}`}>
            <div className="relative"><Car size={22} />{(myInbox || []).length > 0 && !isGuest && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-rose-500 rounded-full border-2 border-white dark:border-slate-900"></span>}</div><span className="text-xs font-bold">رحلاتي</span>
          </button>
          <button onClick={() => { setActiveTab('profile'); }} className={`flex flex-col items-center justify-center gap-1 w-20 relative transition-colors ${activeTab === 'profile' ? 'text-emerald-600 dark:text-emerald-400' : textSecondary}`}><User size={22} /><span className="text-xs font-bold">حسابي</span></button>
        </div>
      </nav>

      {!user && (
        <div dir="rtl" className={`fixed inset-0 flex items-center justify-center p-4 z-[1000] overflow-y-auto ${bgMain}`}>
          <div className={`${bgCard} p-6 sm:p-8 rounded-3xl shadow-xl max-w-sm w-full border relative my-auto`}>
            <button aria-label="إغلاق"
              type="button"
              onClick={handleGuestLogin}
              className="absolute top-4 left-4 p-2.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-emerald-500 transition-colors"
              title="تصفح كزائر"
            >
              <X size={18} />
            </button>

            <div className="mb-6 text-center">
              <div className="bg-emerald-600 text-white w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-3 transform -rotate-3 shadow-lg"><Car size={28} /></div>
              <h1 className="text-2xl font-black mb-1 text-emerald-600 dark:text-emerald-400">طريقنا</h1>
              <span className="inline-block text-[10px] font-black text-slate-400 mb-1" dir="ltr">{__APP_VERSION__} · {__APP_BUILD__}</span>
              <p className={`${textSecondary} text-xs font-bold mt-1`}>{isLoginMode ? 'سجل دخولك للمتابعة' : 'انضم إلينا الآن وحدد هويتك'}</p>
            </div>
            {alertMsg && <div className="mb-4 bg-rose-100 text-rose-600 p-3 rounded-xl text-xs font-bold text-center border border-rose-200">{alertMsg}</div>}
            <form onSubmit={handleAuth} className="space-y-3.5">
              {!isLoginMode && (
                <>
                  <input type="text" required placeholder="الاسم بالكامل" value={authForm.name} onChange={e => setAuthForm({...authForm, name: e.target.value})} className={`w-full border rounded-xl py-3 px-4 outline-none font-bold text-sm ${bgInput}`} />
                  
                  <div className="space-y-1">
                    <label className="text-xs font-black text-slate-400 px-1">النوع:</label>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { id: 'male', label: 'ذكر ' },
                        { id: 'female', label: 'أنثى ' }
                      ].map(g => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setAuthForm({ ...authForm, gender: g.id })}
                          className={`py-2.5 rounded-xl text-xs font-black border transition-all ${
                            authForm.gender === g.id 
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm' 
                              : `${bgInput}`
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                  </div>

                </>
              )}
              <input type="text" required placeholder="رقم الموبايل أو الإيميل" value={authForm.identifier || ''} onChange={e => setAuthForm({...authForm, identifier: e.target.value})} className={`w-full border rounded-xl py-3 px-4 outline-none font-bold text-sm text-left ${bgInput}`} dir="ltr" />
              <input type="password" required placeholder="كلمة المرور" value={authForm.password} onChange={e => setAuthForm({...authForm, password: e.target.value})} className={`w-full border rounded-xl py-3 px-4 outline-none font-bold text-sm text-left ${bgInput}`} dir="ltr" />
              <button type="submit" disabled={authLoading} className="w-full bg-emerald-600 text-white py-3.5 rounded-xl font-black text-sm hover:bg-emerald-700 active:scale-95 flex justify-center mt-2 shadow-md">{authLoading ? <Loader2 className="animate-spin m-auto"/> : (isLoginMode ? 'تسجيل الدخول' : 'إنشاء الحساب والبدء')}</button>
            </form>
            <button type="button" onClick={handleGoogleLogin} disabled={authLoading} className={`w-full mt-3 py-3 rounded-xl text-sm font-black border flex items-center justify-center gap-2 transition-all active:scale-95 ${isDarkMode ? 'border-slate-700 text-slate-100 hover:bg-slate-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50 bg-white'}`}><span className="font-black text-base" style={{color:'#4285F4'}}>G</span> المتابعة بحساب جوجل</button>
            <div className="mt-5 text-center space-y-3">
              <button onClick={() => setIsLoginMode(!isLoginMode)} className="font-bold text-xs text-emerald-600 hover:underline">{isLoginMode ? 'ليس لديك حساب؟ أنشئ حساباً جديداً' : 'لديك حساب بالفعل؟ سجل دخولك'}</button>
              <div className={`flex items-center justify-center gap-2 text-xs ${textSecondary}`}><div className="h-px w-8 bg-slate-200 dark:bg-slate-700"></div> أو <div className="h-px w-8 bg-slate-200 dark:bg-slate-700"></div></div>
              <button onClick={handleGuestLogin} className={`w-full py-2.5 rounded-xl text-xs font-bold border transition-all ${isDarkMode ? 'border-slate-700 text-slate-300 hover:bg-slate-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>تصفح التطبيق كزائر </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
