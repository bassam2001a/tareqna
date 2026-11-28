import React, { useState, useEffect } from 'react';
import { doc, updateDoc, collection, query, where, getDocs, writeBatch, addDoc, serverTimestamp } from 'firebase/firestore';
import { 
  User, ShieldCheck, Star, Car, Package, Settings, Award, Info, LogOut, 
  Moon, Sun, Camera, CheckCircle2, Clock, Gift, ChevronLeft, Eye, Crown, 
  Bell, Home, Briefcase, Phone, MapPin, Users, X, Check, HeartHandshake, Bot, Lock, MessageSquareQuote 
} from 'lucide-react';
import { db, USERS_COLLECTION, APP_COLLECTION_NAME } from '../firebase';
import { locState, watchLocState, askLocation, LOC_HELP } from '../utils/perm';
import { pushSupported, isIosNotInstalled, enablePush, disablePush, setAreaAlerts } from '../utils/push';
import { resizeAndConvertToBase64 } from '../utils/helpers';
import TripCard from '../components/TripCard';
import { SUPPORTED_AREAS } from '../utils/gisConstants';

const BONUS_MILESTONES = [
  { id: 'كابتن مبادر ', title: 'كابتن مبادر ', target: 3, desc: 'أكمل 3 رحلات ناجحة عبر التطبيق للحصول على شارة المبادرة وزيادة ثقة الأعضاء بك.', color: 'bg-emerald-700' },
  { id: 'كابتن نشيط ', title: 'كابتن نشيط ', target: 10, desc: 'أكمل 10 رحلات لتثبت التزامك ونشاطك المستمر في مجتمع طريقنا.', color: 'bg-emerald-600' },
  { id: 'كابتن خبير ', title: 'كابتن خبير ', target: 25, desc: 'أكمل 25 رحلة لتنضم لنخبة الكباتن والأعضاء الأكثر خبرة وموثوقية.', color: 'bg-emerald-800' },
  { id: 'كابتن ذهبي ', title: 'كابتن ذهبي ', target: 50, desc: 'أكمل 50 رحلة واحصل على الشارة الماسية ومزايا الظهور المميز.', color: 'bg-amber-700' },
  { id: 'سفير طريقنا ', title: 'سفير طريقنا ', target: 100, desc: 'أكمل 100 رحلة لتصبح سفيراً رسمياً لتطبيق طريقنا في محافظتك.', color: 'bg-slate-800' }
];

const ROLE_LABELS = {
  driver: 'كابتن (لديه سيارة)',
  passenger: 'راكب',
  delivery: 'مندوب توصيل'
};

const MenuRow = ({ icon: Icon, tint, title, subtitle, onClick, badge, trailing, danger, divider, checked, isDarkMode }) => {
  const Tag = onClick ? 'button' : 'div';
  const textPrimary = isDarkMode ? 'text-white' : 'text-slate-900';
  const textSecondary = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  return (
    <Tag
      {...(onClick ? { type: 'button', onClick } : {})}
      {...(checked !== undefined ? { role: 'switch', 'aria-checked': checked } : {})}
      className={`w-full min-h-[68px] px-4 py-3 flex items-center gap-3.5 text-right ${onClick ? 'transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50' : ''} ${divider ? 'border-t border-slate-100 dark:border-slate-800' : ''}`}
    >
      <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${tint}`}>
        <Icon size={21} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-2 flex-wrap">
          <span className={`block text-sm font-black ${danger ? 'text-rose-600 dark:text-rose-400' : textPrimary}`}>{title}</span>
          {badge}
        </span>
        {subtitle && <span className={`block text-xs mt-0.5 leading-relaxed ${textSecondary}`}>{subtitle}</span>}
      </span>
      {trailing !== undefined ? trailing : (onClick && !danger ? <ChevronLeft size={18} className="text-slate-400 shrink-0" /> : null)}
    </Tag>
  );
};

const MenuSection = ({ title, children, bgCard, isDarkMode }) => (
  <section>
    {title && <h3 className={`px-1 mb-2 text-xs font-black ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>{title}</h3>}
    <div className={`rounded-2xl border overflow-hidden ${bgCard}`}>{children}</div>
  </section>
);

const ProfileScreen = ({
  user, userData, setUserData, isGuest, isAdmin, isDarkMode,
  toggleTheme, handleLogout, handleEditName, setShowVerifyModal,
  setShowAdminPanel, forceSignUpScreen, realTrips = [], openChatFromTrip, userAreas = [],
  triggerToast, onOpenPublicProfile, onOpenGroups
}) => {
  const [activeModal, setActiveModal] = useState(null); // 'settings' | 'bonus' | 'about' | 'my_trips'
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [claimingBadgeId, setClaimingBadgeId] = useState(null);
  const [ecForm, setEcForm] = useState({ name: '', phone: '' });
  const [placesForm, setPlacesForm] = useState({ home: '', work: '', university: '' });
  useEffect(() => { setPlacesForm({ home: userData?.savedPlaces?.home || '', work: userData?.savedPlaces?.work || '', university: userData?.savedPlaces?.university || '' }); }, [userData?.savedPlaces]);
  const pushOn = !!userData?.pushSub && typeof Notification !== 'undefined' && Notification.permission === 'granted';
  const areaOn = (userData?.pushAreas || []).length > 0;
  const togglePush = async () => {
    try {
      if (!pushSupported()) { triggerToast(isIosNotInstalled() ? 'على الآيفون ثبّت التطبيق على الشاشة الرئيسية الأول' : 'المتصفح ده مش بيدعم الإشعارات'); return; }
      if (isIosNotInstalled()) { triggerToast('على الآيفون ثبّت التطبيق على الشاشة الرئيسية الأول (مشاركة ← إضافة للشاشة الرئيسية)'); return; }
      if (pushOn) { await disablePush(user.uid); setUserData(p => { const n = { ...p, pushAreas: [] }; delete n.pushSub; return n; }); setAlertsOn(false); try { localStorage.setItem('tareqna_alerts_off', '1'); } catch {} triggerToast('اتقفلت الإشعارات'); }
      else { await enablePush(user.uid); setUserData(p => ({ ...p, pushSub: 'on' })); setAlertsOn(true); try { localStorage.removeItem('tareqna_alerts_off'); } catch {} triggerToast('الإشعارات اتفعلت'); }
    } catch (e) { triggerToast(e && e.message === 'denied' ? 'الإذن مرفوض: فعّله من إعدادات المتصفح' : 'تعذر تفعيل الإشعارات'); }
  };
  const toggleAreaAlerts = async () => {
    try {
      if (areaOn) { await setAreaAlerts(user.uid, []); setUserData(p => ({ ...p, pushAreas: [] })); triggerToast('اتقفلت إشعارات المنطقة'); return; }
      if (!userAreas.length) { triggerToast('اختار منطقتك الأول من الرئيسية'); return; }
      if (!pushOn) { await togglePush(); if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return; }
      await setAreaAlerts(user.uid, userAreas); setUserData(p => ({ ...p, pushAreas: userAreas })); triggerToast('هتوصلك إشعارات الرحلات في منطقتك');
    } catch (e) { triggerToast('تعذر الحفظ'); }
  };
  const [locSt, setLocSt] = useState('prompt');
  useEffect(() => { let off = () => {}; locState().then(setLocSt); off = watchLocState(setLocSt); const onVis = () => locState().then(setLocSt); document.addEventListener('visibilitychange', onVis); return () => { off(); document.removeEventListener('visibilitychange', onVis); }; }, []);
  const locOn = locSt === 'granted';
  const toggleLoc = async () => {
    if (locSt === 'prompt') { const r = await askLocation(); setLocSt(r.state); triggerToast(r.ok ? 'الموقع اتفعل' : LOC_HELP); }
    else if (locSt === 'denied') triggerToast(LOC_HELP);
    else if (locSt === 'granted') triggerToast('الموقع شغال. علشان تقفله: إعدادات المتصفح (أيقونة القفل) ← الموقع ← منع.');
    else triggerToast('الجهاز ده مش بيدعم تحديد الموقع');
  };
  const [alertsOn, setAlertsOn] = useState(() => { try { return localStorage.getItem('tareqna_alerts_off') !== '1'; } catch { return true; } });
  const toggleAlerts = () => { const n = !alertsOn; setAlertsOn(n); try { n ? localStorage.removeItem('tareqna_alerts_off') : localStorage.setItem('tareqna_alerts_off', '1'); } catch {} triggerToast(n ? 'الإشعارات شغالة' : 'الإشعارات واقفة على الجهاز ده'); };
  const ecKey = `tareqna_ec_${user?.uid}`;
  const [emergencyContacts, setEmergencyContacts] = useState(() => { try { return JSON.parse(localStorage.getItem(`tareqna_ec_${user?.uid}`) || '[]'); } catch { return []; } });
  const persistEc = (list) => { setEmergencyContacts(list); try { localStorage.setItem(ecKey, JSON.stringify(list)); } catch {} };
  const saveField = async (patch, okMsg) => {
    try { await updateDoc(doc(db, USERS_COLLECTION, user.uid), patch); setUserData && setUserData(p => ({ ...(p || {}), ...patch })); okMsg && triggerToast(okMsg); }
    catch (e) { triggerToast('تعذر الحفظ'); }
  };
  const addEmergency = async () => {
    const phone = ecForm.phone.replace(/\D/g, '');
    if (ecForm.name.trim().length < 2 || phone.length < 10) return triggerToast('اكتب الاسم ورقم صحيح');
    if (emergencyContacts.length >= 3) return triggerToast('أقصى حد 3 جهات اتصال');
    persistEc([...emergencyContacts, { name: ecForm.name.trim(), phone }]); triggerToast('تمت الإضافة');
    setEcForm({ name: '', phone: '' });
  };
  const maskPhone = (p) => String(p).length > 6 ? `${String(p).slice(0, 3)}•••••${String(p).slice(-2)}` : '•••';

  const [settingsForm, setSettingsForm] = useState({
    name: '',
    phone: '',
    gender: 'male',
    accountRole: 'passenger',
    carModel: '',
    carColor: ''
  });

  useEffect(() => {
    if (userData) {
      setSettingsForm({
        name: userData.name || user?.displayName || '',
        phone: userData.phone || '',
        gender: userData.gender || 'male',
        accountRole: userData.accountRole || 'passenger',
        carModel: userData.carModel || '',
        carColor: userData.carColor || ''
      });
    }
  }, [userData, user]);

  const bgCard = isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';
  const textPrimary = isDarkMode ? 'text-white' : 'text-slate-900';
  const textSecondary = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const bgInput = isDarkMode ? 'bg-slate-800 border-slate-700 text-white focus:border-emerald-500' : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-emerald-500';

  if (isGuest || !user) {
    return (
      <div className="flex-1 w-full max-w-2xl mx-auto px-4 py-12 flex flex-col items-center justify-center text-center">
        <div className={`p-8 rounded-3xl border shadow-xl w-full max-w-md ${bgCard}`}>
          <div className="w-16 h-16 rounded-2xl bg-emerald-600/10 text-emerald-500 flex items-center justify-center mx-auto mb-4">
            <Lock size={32} />
          </div>
          <h2 className={`text-xl font-black mb-2 ${textPrimary}`}>أنت تتصفح كزائر</h2>
          <p className={`text-sm font-bold mb-6 leading-relaxed ${textSecondary}`}>
            سجل حسابك الآن مجاناً لتتمكن من نشر رحلات، التواصل مع الكباتن، توثيق حسابك، والحصول على شارات البونص والمكافآت!
          </p>
          <button
            onClick={forceSignUpScreen}
            className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-sm shadow-lg transition-transform active:scale-95"
          >
            تسجيل الدخول / إنشاء حساب 
          </button>
        </div>
      </div>
    );
  }

  const myTrips = (realTrips || []).filter(t => t.userId === user.uid);
  const completedCount = Number(userData?.completedTripsCount || 0);
  const claimedBadges = Array.isArray(userData?.claimedBadges) ? userData.claimedBadges : [];
  const reviewsList = Array.isArray(userData?.reviews) ? userData.reviews : [];

  // حساب المرحلة القادمة في البونص لعرضها بشكل متناسق تحت كارت البروفايل على اللابتوب
  const nextMilestone = BONUS_MILESTONES.find(m => completedCount < m.target) || BONUS_MILESTONES[BONUS_MILESTONES.length - 1];
  const nextProgress = Math.min(100, Math.round((completedCount / nextMilestone.target) * 100));

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingPhoto(true);
    try {
      const base64 = await resizeAndConvertToBase64(file, 400, 400, 0.85);
      await updateDoc(doc(db, USERS_COLLECTION, user.uid), { photoURL: base64 });
      
      const q = query(collection(db, APP_COLLECTION_NAME), where('userId', '==', user.uid));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.forEach(d => batch.update(d.ref, { userPhoto: base64 }));
        await batch.commit();
      }
      triggerToast('تم تحديث صورتك الشخصية بنجاح ');
    } catch (err) {
      triggerToast('تعذر رفع الصورة');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleSaveAccountSettings = async (e) => {
    e.preventDefault();
    if (!settingsForm.name.trim()) return triggerToast('برجاء إدخال الاسم');
    setIsSavingSettings(true);
    try {
      const updates = {
        name: settingsForm.name.trim(),
        phone: settingsForm.phone.trim(),
        gender: settingsForm.gender,
        accountRole: userData?.accountRole || 'passenger',
        carModel: settingsForm.carModel.trim(),
        carColor: settingsForm.carColor.trim()
      };

      await updateDoc(doc(db, USERS_COLLECTION, user.uid), updates);

      const q = query(collection(db, APP_COLLECTION_NAME), where('userId', '==', user.uid));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.forEach(d => batch.update(d.ref, {
          userName: updates.name,
          userPhone: updates.phone,
          userGender: updates.gender,
          userRole: updates.accountRole,
          carModel: updates.carModel || null,
          carColor: updates.carColor || null
        }));
        await batch.commit();
      }

      setUserData(prev => ({ ...prev, ...updates }));
      setActiveModal(null);
      triggerToast('تم حفظ إعدادات الحساب بنجاح ');
    } catch (err) {
      triggerToast('حدث خطأ أثناء حفظ الإعدادات');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleClaimBonusBadge = async (milestone) => {
    if (completedCount < milestone.target) return;
    setClaimingBadgeId(milestone.id);
    try {
      const updatedClaims = [...new Set([...claimedBadges, milestone.id])];
      await updateDoc(doc(db, USERS_COLLECTION, user.uid), {
        claimedBadges: updatedClaims,
        pendingBadgeClaim: milestone.id,
        badgeClaimedAt: Date.now()
      });

      const supportChatId = `support_${user.uid}`;
      const claimMsg = ` طلب مطالبة بونص: أكملت (${completedCount}) رحلة وأطالب بشارة (${milestone.title})!`;
      await addDoc(collection(db, `chats_${supportChatId}`), {
        text: claimMsg,
        senderId: user.uid,
        senderName: userData?.name || 'مستخدم',
        createdAt: serverTimestamp()
      });

      triggerToast(`تم إرسال مطالبتك بشارة (${milestone.title}) للإدارة بنجاح! `);
    } catch (e) {
      triggerToast('حدث خطأ أثناء إرسال المطالبة');
    } finally {
      setClaimingBadgeId(null);
    }
  };

  const hasReadyBonus = BONUS_MILESTONES.some(m => completedCount >= m.target && !claimedBadges.includes(m.id));
  const verifyState = userData?.isVerified ? 'verified' : userData?.verificationStatus === 'pending' ? 'pending' : 'none';

  const hasCar = Boolean((userData?.carModel || '').trim());
  const isDriverMode = userData?.accountRole === 'driver';
  const checklist = [
    { label: 'بيانات العربية', sub: hasCar ? `${userData.carModel}${userData.carColor ? ' · ' + userData.carColor : ''}` : 'ضيف نوع ولون عربيتك', done: hasCar, onClick: hasCar ? undefined : () => setActiveModal('settings') },
    { label: 'توثيق الهوية والرخصة', sub: verifyState === 'verified' ? 'تم التوثيق' : verifyState === 'pending' ? 'قيد المراجعة' : 'ارفع بطاقتك ورخصتك للمراجعة', done: verifyState === 'verified', pending: verifyState === 'pending', onClick: verifyState === 'none' ? () => setShowVerifyModal(true) : undefined },
  ];
  const switchMode = async (mode) => {
    if (mode === 'driver' && !isAdmin && !(hasCar && verifyState === 'verified')) {
      triggerToast(!hasCar ? 'ضيف بيانات عربيتك الأول' : 'لازم التوثيق يتراجع الأول عشان تفتح وضع السواق');
      return;
    }
    if ((mode === 'driver') === isDriverMode) return;
    try {
      await updateDoc(doc(db, USERS_COLLECTION, user.uid), { accountRole: mode });
      setUserData && setUserData(prev => ({ ...(prev || {}), accountRole: mode }));
      triggerToast(mode === 'driver' ? 'وضع السواق شغال' : 'رجعت لوضع الراكب');
    } catch (e) { triggerToast('حصل خطأ، حاول تاني'); }
  };

  return (
    <div className="flex-1 w-full max-w-5xl mx-auto px-3 sm:px-6 py-4 pb-28 animate-fade-in-up">
      
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        
        {/* العمود الأيمن: كارت الهوية + بطاقة تقدم البونص السريعة + لوحة الأدمن (متوازن تماماً على اللابتوب) */}
        <div className="lg:col-span-12"><h1 className={`text-2xl font-black ${textPrimary}`}>حسابي</h1><p className={`text-xs font-bold ${textSecondary}`}>الراكب والسواق في حساب واحد</p></div>
        <div className="lg:col-span-5 space-y-3.5">

          <div className={`p-5 sm:p-6 rounded-3xl border shadow-sm relative overflow-hidden ${bgCard}`}>
            <div className="relative z-10 flex items-center gap-4 text-right">
              <div className="relative shrink-0">
                {userData?.photoURL ? (
                  <img src={userData.photoURL} className="w-[72px] h-[72px] rounded-2xl object-cover" alt="Profile" />
                ) : (
                  <div className="w-[72px] h-[72px] rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-black text-2xl">
                    {(userData?.name || 'م').split(' ').slice(0, 2).map(w => w.charAt(0)).join(' ')}
                  </div>
                )}
                <label aria-label="تغيير الصورة الشخصية" className="absolute -bottom-1.5 -left-1.5 w-8 h-8 flex items-center justify-center bg-white border border-slate-200 text-slate-600 rounded-full cursor-pointer shadow-sm">
                  {isUploadingPhoto ? <Clock size={14} className="animate-spin" /> : <Camera size={14} />}
                  <input type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} disabled={isUploadingPhoto} />
                </label>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h2 className={`text-xl font-black truncate ${textPrimary}`}>{userData?.name || 'مستخدم طريقنا'}</h2>
                  {userData?.isVerified && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-black bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full"><ShieldCheck size={12} /> موثق</span>
                  )}
                </div>
                <p className={`text-xs font-bold mt-1 ${textSecondary}`}>
                  <Star size={11} className="inline fill-amber-400 text-amber-400 -mt-0.5" /> {Number(userData?.rating || 0).toFixed(1)} · {userData?.accountRole === 'driver' ? 'سواق' : 'راكب'}
                </p>
                {userData?.customBadge && <span className="inline-block mt-1 text-[11px] font-black px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700">{userData.customBadge}</span>}
              </div>
            </div>
            <div className="relative z-10 mt-4">
              {/* إحصائيات سريعة */}
              <div className="grid grid-cols-3 gap-2 w-full mt-5 pt-4 border-t dark:border-slate-800">
                <div className="text-center">
                  <span className="font-black text-base text-amber-500 flex items-center justify-center gap-1">
                    <Star size={15} className="fill-amber-400 text-amber-400" />
                    {Number(userData?.rating || 0).toFixed(1)}
                  </span>
                  <span className={`text-xs font-bold block mt-0.5 ${textSecondary}`}>التقييم العام</span>
                </div>
                <div className="text-center border-x dark:border-slate-800">
                  <span className="font-black text-base text-emerald-500 block">{completedCount}</span>
                  <span className={`text-xs font-bold block mt-0.5 ${textSecondary}`}>رحلة مكتملة</span>
                </div>
                <div className="text-center">
                  <span className="font-black text-base text-emerald-500 block">{reviewsList.length}</span>
                  <span className={`text-xs font-bold block mt-0.5 ${textSecondary}`}>آراء العملاء</span>
                </div>
              </div>
            </div>
          </div>

          {isDriverMode && (
          <button type="button" onClick={verifyState === 'none' ? () => setShowVerifyModal(true) : undefined} className={`w-full p-4 rounded-3xl border text-right ${verifyState === 'verified' ? 'bg-emerald-50/70 border-emerald-200' : bgCard}`}>
            <span className="flex items-center justify-between gap-3">
              <span className={`text-xs font-black px-3 py-1 rounded-full ${verifyState === 'verified' ? 'bg-emerald-100 text-emerald-800' : verifyState === 'pending' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>{verifyState === 'verified' ? 'مكتمل' : verifyState === 'pending' ? 'قيد المراجعة' : 'غير مكتمل'}</span>
              <span className={`flex items-center gap-2 font-black ${textPrimary}`}>توثيق الحساب <ShieldCheck size={18} className="text-emerald-600" /></span>
            </span>
            <span className="flex items-center justify-end gap-4 mt-3 text-xs font-black text-emerald-800 flex-wrap">
              {['البطاقة', 'رخصة القيادة'].map(l => <span key={l} className="flex items-center gap-1">{verifyState === 'verified' ? <Check size={13} /> : verifyState === 'pending' ? <Clock size={13} /> : <Lock size={12} className="text-slate-400" />} <span className={verifyState === 'none' ? 'text-slate-500' : ''}>{l}</span></span>)}
            </span>
          </button>
          )}

          {/* switch */}
          <div className={`p-4 rounded-2xl border ${bgCard}`}>
            <div className={`grid grid-cols-2 p-1 rounded-2xl ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}>
              {[{ id: 'passenger', label: 'راكب' }, { id: 'driver', label: 'سواق' }].map(m => (
                <button key={m.id} type="button" onClick={() => switchMode(m.id)}
                  className={`h-11 rounded-xl text-sm font-black transition-all ${(isDriverMode ? 'driver' : 'passenger') === m.id ? 'bg-emerald-600 text-white shadow' : textSecondary}`}>
                  {m.label}
                </button>
              ))}
            </div>
            <p className={`text-xs font-bold mt-2 ${textSecondary}`}>
              {isDriverMode ? 'وضع السواق شغال: تقدر تنشر رحلات وتستقبل طلبات.' : 'حساب واحد للكل. افتح وضع السواق بعد بيانات العربية والتوثيق.'}
            </p>
            {!isDriverMode && (
              <div className="mt-3 space-y-2">
                {checklist.map(c => (
                  <button key={c.label} type="button" onClick={c.onClick} disabled={!c.onClick}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl border text-right ${c.done ? 'border-emerald-200 bg-emerald-50/60' : isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>
                    <span className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${c.done ? 'bg-emerald-600 text-white' : c.pending ? 'bg-amber-500 text-white' : 'bg-slate-200 text-slate-500'}`}>
                      {c.done ? <Check size={14} /> : c.pending ? <Clock size={14} /> : <Lock size={13} />}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className={`block text-sm font-black ${textPrimary}`}>{c.label}</span>
                      <span className={`block text-xs font-bold ${textSecondary}`}>{c.sub}</span>
                    </span>
                    {c.onClick && <ChevronLeft size={16} className="text-slate-400" />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <MenuSection title="" bgCard={bgCard} isDarkMode={isDarkMode}>
            <MenuRow isDarkMode={isDarkMode} icon={Phone} tint="bg-emerald-500/10 text-emerald-500" title="جهات اتصال الطوارئ"
              subtitle={emergencyContacts.length ? emergencyContacts.map(c => `${c.name} ${maskPhone(c.phone)}`).join(' · ') : 'بتستخدم في زر الطوارئ أثناء الرحلة'} onClick={() => setActiveModal('emergency')} />
            <MenuRow divider isDarkMode={isDarkMode} icon={Home} tint="bg-emerald-500/10 text-emerald-500" title="الأماكن المحفوظة"
              subtitle={[placesForm.home && `البيت: ${placesForm.home}`, placesForm.work && `الشغل: ${placesForm.work}`, placesForm.university && `الجامعة: ${placesForm.university}`].filter(Boolean).join(' · ') || 'البيت، الشغل، الجامعة'} onClick={() => setActiveModal('places')} />
            <MenuRow divider isDarkMode={isDarkMode} icon={Bell} tint="bg-emerald-500/10 text-emerald-500" title="الإشعارات" subtitle="طلبات الانضمام والقبول والرسائل، حتى والتطبيق مقفول"
              onClick={togglePush} checked={pushOn}
              trailing={<span aria-hidden="true" className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${pushOn ? 'bg-emerald-600' : 'bg-slate-300'}`}><span className="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all" style={{ right: pushOn ? 22 : 2 }} /></span>} />
            <MenuRow divider isDarkMode={isDarkMode} icon={Bell} tint="bg-emerald-500/10 text-emerald-500" title="رحلات جديدة في منطقتي" subtitle={areaOn ? (userData.pushAreas || []).join('، ') : 'تنبيه لما حد ينشر رحلة في منطقتك'}
              onClick={toggleAreaAlerts} checked={areaOn}
              trailing={<span aria-hidden="true" className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${areaOn ? 'bg-emerald-600' : 'bg-slate-300'}`}><span className="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all" style={{ right: areaOn ? 22 : 2 }} /></span>} />
            <MenuRow divider isDarkMode={isDarkMode} icon={MapPin} tint="bg-emerald-500/10 text-emerald-500" title="الموقع" subtitle={locSt === 'granted' ? 'شغال (من إعدادات الجهاز)' : locSt === 'denied' ? 'مقفول من إعدادات الجهاز. اضغط تعرف تفعله إزاي' : locSt === 'unsupported' ? 'غير مدعوم على الجهاز ده' : 'اضغط للتفعيل'}
              onClick={toggleLoc} checked={locOn}
              trailing={<span aria-hidden="true" className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${locOn ? 'bg-emerald-600' : 'bg-slate-300'}`}><span className="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all" style={{ right: locOn ? 22 : 2 }} /></span>} />
            <MenuRow divider isDarkMode={isDarkMode} icon={Lock} tint="bg-emerald-500/10 text-emerald-500" title="الخصوصية والأمان" subtitle="مين يشوف بياناتك" onClick={() => setActiveModal('privacy')} />
          </MenuSection>

          {/* بطاقة شريط التقدم نحو شارة البونص التالية (تملأ الفراغ على اللابتوب بشكل رائع) */}
          <div 
            onClick={() => setActiveModal('bonus')}
            className={`p-4 rounded-2xl border cursor-pointer hover:border-amber-500/60 transition-all ${bgCard}`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-black flex items-center gap-1.5 text-amber-500">
                <Award size={16} /> الهدف القادم: {nextMilestone.title}
              </span>
              <span className={`text-xs font-black ${textSecondary}`}>
                {completedCount} / {nextMilestone.target} رحلة
              </span>
            </div>
            <div className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
              <div 
                className={`h-full ${nextMilestone.color} transition-all duration-500`} 
                style={{ width: `${nextProgress}%` }}
              />
            </div>
            <p className={`text-xs font-bold mt-2 ${textSecondary}`}>
              {completedCount >= nextMilestone.target 
                ? ' لقد حققت الهدف! اضغط هنا للمطالبة بشارتك من الإدارة' 
                : `أكمل ${nextMilestone.target - completedCount} رحلات إضافية للمطالبة بهذه الشارة!`}
            </p>
          </div>

          {/* زر لوحة تحكم الإدارة الشاملة (يظهر للأدمن دائماً بوضوح) */}
          {isAdmin && (
            <button
              onClick={() => setShowAdminPanel(true)}
              className="w-full p-4 rounded-2xl bg-slate-900 dark:bg-slate-800 text-white font-black text-sm shadow-lg flex items-center justify-between hover:opacity-95 transition-all active:scale-[0.98]"
            >
              <div className="flex items-center gap-2.5">
                <Crown size={20} />
                <span>لوحة تحكم الإدارة الشاملة</span>
              </div>
              <ChevronLeft size={18} />
            </button>
          )}
        </div>

        {/* العمود الأيسر: قائمة مجمّعة في 3 أقسام */}
        <div className="lg:col-span-7 space-y-5">

          <MenuSection title="حسابي" bgCard={bgCard} isDarkMode={isDarkMode}>
            <MenuRow
              isDarkMode={isDarkMode} icon={Settings} tint="bg-emerald-500/10 text-emerald-500"
              title="إعدادات الحساب" subtitle={hasCar ? `الاسم، الهاتف، السيارة: ${userData.carModel}` : 'الاسم، الهاتف، وبيانات عربيتك'}
              onClick={() => setActiveModal('settings')}
            />
            <MenuRow
              divider isDarkMode={isDarkMode} icon={Eye} tint="bg-emerald-500/10 text-emerald-500"
              title="صفحتي العامة" subtitle="شاهد بروفايلك وآراء الأعضاء كما يراها الآخرون"
              onClick={() => onOpenPublicProfile && onOpenPublicProfile(user.uid)}
            />
            <MenuRow
              divider isDarkMode={isDarkMode} icon={ShieldCheck}
              tint={verifyState === 'verified' ? 'bg-emerald-500 text-white' : verifyState === 'pending' ? 'bg-amber-600 text-white' : 'bg-emerald-500/10 text-emerald-500'}
              title={verifyState === 'verified' ? 'حسابك موثق' : verifyState === 'pending' ? 'طلب التوثيق قيد المراجعة' : 'وثّق حسابك'}
              subtitle={verifyState === 'verified' ? 'تظهر علامة الأمان لجميع الأعضاء' : verifyState === 'pending' ? 'تتم مراجعة مستنداتك من قِبل الإدارة' : 'ارفع بطاقتك الشخصية لزيادة الثقة والأمان'}
              onClick={verifyState === 'none' ? () => setShowVerifyModal(true) : undefined}
              trailing={
                verifyState === 'none'
                  ? <span className="px-3.5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-black shrink-0">وثّق الآن</span>
                  : verifyState === 'pending'
                  ? <span className="px-3 py-1.5 rounded-full text-xs font-black bg-amber-500/15 text-amber-700 dark:text-amber-400 shrink-0">قيد المراجعة</span>
                  : <CheckCircle2 size={22} className="text-emerald-500 shrink-0" />
              }
            />
          </MenuSection>

          <MenuSection title="نشاطي" bgCard={bgCard} isDarkMode={isDarkMode}>
            <MenuRow
              isDarkMode={isDarkMode} icon={Car} tint="bg-emerald-500/10 text-emerald-500"
              title={`رحلاتي وإعلاناتي (${myTrips.length})`} subtitle="إدارة ما نشرته من رحلات وأمانات"
              onClick={() => setActiveModal('my_trips')}
            />
            {onOpenGroups && (
              <MenuRow
                divider isDarkMode={isDarkMode} icon={Users} tint="bg-emerald-500/10 text-emerald-500"
                title="المجموعات" subtitle="شغل، جامعة، كومباوند: رحلات مع ناس تعرفهم"
                onClick={onOpenGroups}
              />
            )}
            <MenuRow
              divider isDarkMode={isDarkMode} icon={Award} tint="bg-amber-500/15 text-amber-500"
              title="جوائز وبونص طريقنا" subtitle={`أكملت ${completedCount} رحلة — اطلب شارتك عند إكمال كل مرحلة`}
              onClick={() => setActiveModal('bonus')}
              badge={hasReadyBonus ? <span className="text-xs font-black bg-rose-500 text-white px-2 py-0.5 rounded-full">مكافأة جاهزة</span> : null}
            />
          </MenuSection>

          <MenuSection title="التطبيق" bgCard={bgCard} isDarkMode={isDarkMode}>
            <MenuRow
              isDarkMode={isDarkMode} icon={isDarkMode ? Moon : Sun}
              tint={isDarkMode ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-500'}
              title="المظهر الليلي" subtitle={isDarkMode ? 'مفعّل' : 'غير مفعّل'}
              onClick={toggleTheme} checked={isDarkMode}
              trailing={
                <span aria-hidden="true" className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${isDarkMode ? 'bg-emerald-600' : 'bg-slate-300'}`}>
                  <span className="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all" style={{ right: isDarkMode ? 22 : 2 }} />
                </span>
              }
            />
            <MenuRow
              divider isDarkMode={isDarkMode} icon={Info} tint="bg-emerald-500/10 text-emerald-500"
              title="عن طريقنا" subtitle="الفكرة، الأمان، والمساعد بيسو"
              onClick={() => setActiveModal('about')}
            />
          </MenuSection>

          <div className={`rounded-2xl border overflow-hidden ${isDarkMode ? 'border-rose-900/50 bg-slate-900' : 'border-rose-200/70 bg-white'}`}>
            <MenuRow
              danger isDarkMode={isDarkMode} icon={LogOut} tint="bg-rose-500/10 text-rose-500"
              title="تسجيل الخروج" onClick={handleLogout}
            />
          </div>

        </div>
      </div>

      {/* ================= النوافذ المنبثقة (Modals) ================= */}


      {['emergency', 'places', 'privacy'].includes(activeModal) && (
        <div className="fixed inset-0 bg-slate-950/70 z-[1100] flex justify-center items-end" onClick={() => setActiveModal(null)}>
          <div dir="rtl" onClick={e => e.stopPropagation()} className={`${bgCard} w-full max-w-lg max-h-[85dvh] overflow-y-auto rounded-t-3xl p-5 space-y-4 border`}>
            <div className="flex items-center justify-between">
              <h3 className={`font-black text-lg ${textPrimary}`}>{activeModal === 'emergency' ? 'جهات اتصال الطوارئ' : activeModal === 'places' ? 'الأماكن المحفوظة' : 'الخصوصية والأمان'}</h3>
              <button aria-label="إغلاق" onClick={() => setActiveModal(null)} className="p-2 rounded-full bg-slate-100"><X size={16} /></button>
            </div>
            {activeModal === 'emergency' && (
              <>
                <p className={`text-xs font-bold ${textSecondary}`}>الأرقام دي محفوظة على جهازك بس ومخفية عن الكل، وبتستخدم بس لما تدوس "طوارئ" أثناء رحلة علشان تبعت تفاصيل الرحلة لشخص بتثق فيه.</p>
                {emergencyContacts.map((c, i) => (
                  <div key={i} className={`flex items-center justify-between p-3 rounded-xl border ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>
                    <span className={`font-black text-sm ${textPrimary}`}>{c.name} <span className={`font-bold ${textSecondary}`}>{maskPhone(c.phone)}</span></span>
                    <button onClick={() => persistEc(emergencyContacts.filter((_, j) => j !== i))} className="text-xs font-black text-rose-600">حذف</button>
                  </div>
                ))}
                {emergencyContacts.length < 3 && (
                  <div className="space-y-2">
                    <input value={ecForm.name} onChange={e => setEcForm({ ...ecForm, name: e.target.value })} placeholder="الاسم (مثال: أخويا)" className={`w-full p-3.5 rounded-xl border text-sm font-bold outline-none ${bgInput}`} />
                    <input value={ecForm.phone} inputMode="tel" onChange={e => setEcForm({ ...ecForm, phone: e.target.value })} placeholder="رقم الموبايل" className={`w-full p-3.5 rounded-xl border text-sm font-bold outline-none ${bgInput}`} />
                    <button onClick={addEmergency} className="w-full h-12 rounded-xl bg-emerald-600 text-white font-black">إضافة</button>
                  </div>
                )}
              </>
            )}
            {activeModal === 'places' && (
              <>
                {[['home', 'البيت'], ['work', 'الشغل'], ['university', 'الجامعة']].map(([k, l]) => (
                  <label key={k} className="block">
                    <span className={`text-xs font-black ${textSecondary}`}>{l}</span>
                    <select value={placesForm[k]} onChange={e => setPlacesForm({ ...placesForm, [k]: e.target.value })} className={`w-full mt-1 p-3.5 rounded-xl border text-sm font-bold outline-none ${bgInput}`}>
                      <option value="">غير محدد</option>
                      {SUPPORTED_AREAS.map(a => <option key={a} value={a}>{a}</option>)}
                    </select>
                  </label>
                ))}
                <button onClick={async () => { await saveField({ savedPlaces: placesForm }, 'تم الحفظ'); setActiveModal(null); }} className="w-full h-12 rounded-xl bg-emerald-600 text-white font-black">حفظ</button>
              </>
            )}
            {activeModal === 'privacy' && (
              <ul className={`space-y-3 text-sm font-bold leading-relaxed ${textSecondary}`}>
                <li>رقمك واسمك الكامل مش بيظهروا لأي حد. الشات جوه التطبيق بس.</li>
                <li>موقعك بيتشارك مع الراكب أثناء الرحلة النشطة بس، ولما التطبيق يكون مفتوح.</li>
                <li>رحلات المجموعات بتظهر لأعضاء المجموعة بس في التطبيق.</li>
                <li>مستندات التوثيق بتتراجع من الإدارة ومش بتظهر للركاب.</li>
              </ul>
            )}
          </div>
        </div>
      )}
      {/* 1. نافذة إعدادات الحساب الموحدة */}
      {activeModal === 'settings' && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-[1100] flex justify-center items-end sm:items-center p-0 sm:p-4" onClick={() => setActiveModal(null)}>
          <div onClick={e => e.stopPropagation()} className={`${bgCard} w-full sm:max-w-lg max-h-[88dvh] rounded-t-[2rem] sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden border dark:border-slate-800 animate-fade-in-up`}>
            <div className="p-4 border-b dark:border-slate-800 flex justify-between items-center bg-slate-50 dark:bg-slate-800/60">
              <h3 className={`font-black text-base flex items-center gap-2 ${textPrimary}`}>
                <Settings size={19} className="text-emerald-500" /> إعدادات الحساب والبيانات الشخصية
              </h3>
              <button onClick={() => setActiveModal(null)} aria-label="إغلاق" className="p-2.5.5 rounded-full bg-slate-200 dark:bg-slate-700"><X size={18}/></button>
            </div>

            <form onSubmit={handleSaveAccountSettings} className="flex-1 overflow-y-auto p-5 space-y-4 [&::-webkit-scrollbar]:hidden">
              
              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-400">الاسم الظاهر للمستخدمين:</label>
                <input
                  type="text"
                  required
                  value={settingsForm.name}
                  onChange={e => setSettingsForm({ ...settingsForm, name: e.target.value })}
                  className={`w-full p-3.5 rounded-xl border text-sm font-bold outline-none ${bgInput}`}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-400">رقم الهاتف (للتواصل والواتساب):</label>
                <input
                  type="tel"
                  value={settingsForm.phone}
                  onChange={e => setSettingsForm({ ...settingsForm, phone: e.target.value })}
                  placeholder="010xxxxxxxx"
                  dir="ltr"
                  className={`w-full p-3.5 rounded-xl border text-sm font-bold text-left outline-none ${bgInput}`}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-400">النوع (الجنس):</label>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { id: 'male', label: 'ذكر ' },
                    { id: 'female', label: 'أنثى ' }
                  ].map(g => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setSettingsForm({ ...settingsForm, gender: g.id })}
                      className={`py-3.5 rounded-xl text-sm font-black border transition-all flex items-center justify-center gap-1.5 ${
                        settingsForm.gender === g.id 
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' 
                          : `${bgInput}`
                      }`}
                    >
                      {settingsForm.gender === g.id && <Check size={14} />}
                      <span>{g.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {(
                <div className="p-3.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 space-y-3 animate-fade-in-up">
                  <span className="text-xs font-black text-emerald-500 flex items-center gap-1.5">
                    <Car size={15}/> عربيتي (لازم لتفعيل وضع السواق، وتظهر للركاب في كارت الرحلة):
                  </span>
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      placeholder="نوع وموديل السيارة (مثال: نيسان صني)"
                      value={settingsForm.carModel}
                      onChange={e => setSettingsForm({ ...settingsForm, carModel: e.target.value })}
                      className={`p-3.5 rounded-xl border text-sm font-bold outline-none ${bgInput}`}
                    />
                    <input
                      type="text"
                      placeholder="لون السيارة (مثال: فضي)"
                      value={settingsForm.carColor}
                      onChange={e => setSettingsForm({ ...settingsForm, carColor: e.target.value })}
                      className={`p-3.5 rounded-xl border text-sm font-bold outline-none ${bgInput}`}
                    />
                  </div>
                </div>
              )}

              <div className="pt-2 border-t dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {isDarkMode ? <Moon size={18} className="text-emerald-400" /> : <Sun size={18} className="text-amber-500" />}
                  <span className={`text-xs font-black ${textPrimary}`}>المظهر الليلي (Dark Mode)</span>
                </div>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className={`px-4 py-2 rounded-xl text-xs font-black border transition-all ${
                    isDarkMode ? 'bg-slate-800 border-slate-700 text-emerald-400' : 'bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                >
                  {isDarkMode ? 'مفعّل ' : 'الوضع النهاري '}
                </button>
              </div>

              <button
                type="submit"
                disabled={isSavingSettings}
                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-sm shadow-lg transition-transform active:scale-95"
              >
                {isSavingSettings ? 'جاري الحفظ...' : 'حفظ التعديلات '}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 2. نافذة جوائز وبونص "طريقنا" */}
      {activeModal === 'bonus' && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-[1100] flex justify-center items-end sm:items-center p-0 sm:p-4" onClick={() => setActiveModal(null)}>
          <div onClick={e => e.stopPropagation()} className={`${bgCard} w-full sm:max-w-xl max-h-[88dvh] rounded-t-[2rem] sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden border dark:border-slate-800 animate-fade-in-up`}>
            <div className="p-4 sm:p-5 bg-emerald-600 text-white flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-white/20 rounded-2xl backdrop-blur-sm">
                  <Award size={24} />
                </div>
                <div>
                  <h3 className="font-black text-base sm:text-lg">برنامج البونص وشارات التميز </h3>
                  <p className="text-xs font-bold text-amber-100">
                    رصيدك الحالي: ({completedCount}) رحلة مكتملة • طالب بشارتك فور إكمال الهدف!
                  </p>
                </div>
              </div>
              <button onClick={() => setActiveModal(null)} aria-label="إغلاق" className="p-2.5.5 rounded-full bg-white/20 hover:bg-rose-500"><X size={18}/></button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 [&::-webkit-scrollbar]:hidden">
              {BONUS_MILESTONES.map((m) => {
                const progress = Math.min(100, Math.round((completedCount / m.target) * 100));
                const isUnlocked = completedCount >= m.target;
                const isAlreadyGranted = userData?.customBadge === m.id;
                const isClaimedPending = (claimedBadges.includes(m.id) || userData?.pendingBadgeClaim === m.id) && !isAlreadyGranted;

                return (
                  <div key={m.id} className={`p-4 rounded-2xl border transition-all ${
                    isAlreadyGranted 
                      ? 'border-emerald-500 bg-emerald-500/5' 
                      : isUnlocked 
                      ? 'border-amber-400 bg-amber-500/5 shadow-md' 
                      : (isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200')
                  }`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-xs font-black px-3 py-1 rounded-full ${m.color} text-white shadow-sm`}>
                            {m.title}
                          </span>
                          <span className={`text-xs font-black ${isUnlocked ? 'text-emerald-500' : textSecondary}`}>
                            ({Math.min(completedCount, m.target)} / {m.target} رحلة)
                          </span>
                        </div>
                        <p className={`text-xs font-bold mt-2 leading-relaxed ${textSecondary}`}>
                          {m.desc}
                        </p>
                      </div>

                      <div className="shrink-0">
                        {isAlreadyGranted ? (
                          <span className="px-3 py-2 rounded-xl bg-emerald-500 text-white text-xs font-black flex items-center gap-1 shadow-sm">
                            <CheckCircle2 size={14} /> مفعّلة بحسابك
                          </span>
                        ) : isUnlocked ? (
                          isClaimedPending ? (
                            <span className="px-3 py-2 rounded-xl bg-amber-500/20 text-amber-500 border border-amber-500/40 text-xs font-black flex items-center gap-1">
                              <Clock size={13} /> قيد مراجعة الإدارة ⏳
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={claimingBadgeId === m.id}
                              onClick={() => handleClaimBonusBadge(m)}
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-md flex items-center gap-1.5 active:scale-95 transition-transform"
                            >
                              <Gift size={14} />
                              <span>مطالبة الإدارة </span>
                            </button>
                          )
                        ) : (
                          <span className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold ${isDarkMode ? 'border-slate-700 text-slate-500' : 'border-slate-200 text-slate-400'}`}>
                            متبقي {m.target - completedCount} رحلات
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden mt-3">
                      <div 
                        className={`h-full ${m.color} transition-all duration-500`} 
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 3. نافذة "عن تطبيق طريقنا" */}
      {activeModal === 'about' && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-[1100] flex justify-center items-end sm:items-center p-0 sm:p-4" onClick={() => setActiveModal(null)}>
          <div onClick={e => e.stopPropagation()} className={`${bgCard} w-full sm:max-w-2xl max-h-[88dvh] rounded-t-[2rem] sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden border dark:border-slate-800 animate-fade-in-up`}>
            <div className="p-5 bg-emerald-600 text-white flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-white/20 rounded-2xl backdrop-blur-sm">
                  <Car size={24} />
                </div>
                <div>
                  <h3 className="font-black text-lg">عن تطبيق "طريقنا" 🇪🇬</h3>
                  <p className="text-xs font-bold text-emerald-100">منصتك الذكية لمشاركة المشاوير، توصيل الأمانات، ودليل مواقف مصر</p>
                </div>
              </div>
              <button onClick={() => setActiveModal(null)} aria-label="إغلاق" className="p-2.5.5 rounded-full bg-white/20 hover:bg-rose-500"><X size={18}/></button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-right [&::-webkit-scrollbar]:hidden">
              <div className={`p-4 rounded-2xl border ${isDarkMode ? 'bg-slate-800/60 border-slate-700' : 'bg-emerald-50/60 border-emerald-100'}`}>
                <h4 className="font-black text-sm text-emerald-600 dark:text-emerald-400 mb-1.5 flex items-center gap-1.5">
                  <HeartHandshake size={18}/> ما هي فكرة "طريقنا"؟
                </h4>
                <p className={`text-xs font-bold leading-relaxed ${textPrimary}`}>
                  "طريقنا" هو مجتمع مصري متكامل يربط بين المسافرين وأصحاب السيارات لتقاسم تكلفة الوقود وتخفيف الزحام، إلى جانب توفير وسيلة سريعة وآمنة لإرسال الطرود والأمانات بين المحافظات والمدن مع مسافرين موثوقين في نفس خط سيرك.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className={`p-4 rounded-2xl border ${isDarkMode ? 'bg-slate-800/40 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                  <h5 className="font-black text-xs text-emerald-500 flex items-center gap-1.5 mb-1">
                    <Car size={16}/> 1. مشاركة السفريات والمشاوير
                  </h5>
                  <p className={`text-xs font-bold leading-relaxed ${textSecondary}`}>
                    سواء كنت كابتن لديك مقاعد فارغة في سيارتك أو راكباً تبحث عن توصيلة مريحة ومباشرة من منطقتك، يعرض لك التطبيق أقرب الرحلات المطابقة لمنطقتك وخط سيرك مع إمكانية تخصيص رحلات (بنات فقط ) أو عائلات.
                  </p>
                </div>

                <div className={`p-4 rounded-2xl border ${isDarkMode ? 'bg-slate-800/40 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                  <h5 className="font-black text-xs text-amber-500 flex items-center gap-1.5 mb-1">
                    <Package size={16}/> 2. توصيل الأمانات والطرود
                  </h5>
                  <p className={`text-xs font-bold leading-relaxed ${textSecondary}`}>
                    أرسل أو استلم أي طرد أو أمانة في نفس اليوم بين المدن والمحافظات مع مسافرين أو مناديب توصيل متجهين لنفس وجهتك بتكلفة اقتصادية وسرعة فائقة.
                  </p>
                </div>

                <div className={`p-4 rounded-2xl border ${isDarkMode ? 'bg-slate-800/40 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                  <h5 className="font-black text-xs text-emerald-500 flex items-center gap-1.5 mb-1">
                    <Bot size={16}/> 3. مواقف مصر والمساعد الذكي "بيسو"
                  </h5>
                  <p className={`text-xs font-bold leading-relaxed ${textSecondary}`}>
                    دليل تفاعلي لمواقف الميكروباصات والأتوبيسات في مصر مع تحديث مباشر لحالة الزحام (رايق / زحمة ) والتعريفة، مدعوماً بالمساعد الذكي "بيسو" الذي يقترح عليك أكثر من طريقة مواصلات لأي مكان في مصر.
                  </p>
                </div>

                <div className={`p-4 rounded-2xl border ${isDarkMode ? 'bg-slate-800/40 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                  <h5 className="font-black text-xs text-rose-500 flex items-center gap-1.5 mb-1">
                    <ShieldCheck size={16}/> 4. التوثيق والأمان والتقييمات
                  </h5>
                  <p className={`text-xs font-bold leading-relaxed ${textSecondary}`}>
                    نظام توثيق رسمي بالبطاقة الشخصية ورخصة القيادة، مع شريط تتبع حي للرحلة ومشاركة مسار المشوار مع أهلك للأمان، بالإضافة لصفحة بروفايل عامة تعرض تقييمات وآراء الأعضاء بكل شفافية.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. نافذة رحلاتي وإعلاناتي */}
      {activeModal === 'my_trips' && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-[1100] flex justify-center items-end sm:items-center p-0 sm:p-4" onClick={() => setActiveModal(null)}>
          <div onClick={e => e.stopPropagation()} className={`${bgCard} w-full sm:max-w-2xl max-h-[88dvh] rounded-t-[2rem] sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden border dark:border-slate-800 animate-fade-in-up`}>
            <div className="p-4 border-b dark:border-slate-800 flex justify-between items-center">
              <h3 className={`font-black text-base ${textPrimary}`}>رحلاتي وإعلاناتي المنشورة ({myTrips.length})</h3>
              <button onClick={() => setActiveModal(null)} aria-label="إغلاق" className="p-2.5.5 rounded-full bg-slate-200 dark:bg-slate-700"><X size={18}/></button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3 [&::-webkit-scrollbar]:hidden">
              {myTrips.length === 0 ? (
                <div className="text-center py-12 text-slate-400 font-bold text-sm">لم تقم بنشر أي رحلات حتى الآن</div>
              ) : (
                myTrips.map(t => (
                  <TripCard
                    key={t.id}
                    trip={t}
                    user={user}
                    isAdmin={isAdmin}
                    isDarkMode={isDarkMode}
                    openChatFromTrip={openChatFromTrip}
                    triggerToast={triggerToast}
                    onOpenPublicProfile={onOpenPublicProfile}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default ProfileScreen;