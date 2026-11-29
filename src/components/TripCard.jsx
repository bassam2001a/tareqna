import React, { useState, useEffect, memo } from 'react';
import { createPortal } from 'react-dom';
import { doc, deleteDoc, getDoc } from 'firebase/firestore';
import {
  Trash2, Share2, ShieldCheck, Star, Clock, Car, Package, CheckCircle2,
  Phone, MessageCircle, Route, Handshake, Users, Flame, Lock, ArrowLeft,
  Check, Loader2
} from 'lucide-react';
import { db, APP_COLLECTION_NAME, USERS_COLLECTION } from '../firebase';
import TripDetails from './TripDetails';
import { formatTripDateTime, getSeatsText } from '../utils/helpers';

// كاش بسيط لبيانات الكباتن: لو 20 رحلة لنفس الكابتن بنقرأ بياناته مرة واحدة بدل 20 مرة
const USER_CACHE_TTL = 2 * 60 * 1000;
const userCache = new Map();
const fetchUserData = (uid) => {
  const hit = userCache.get(uid);
  if (hit && Date.now() - hit.at < USER_CACHE_TTL) return hit.promise;
  const promise = getDoc(doc(db, USERS_COLLECTION, uid))
    .then((snap) => (snap.exists() ? snap.data() : null))
    .catch(() => { userCache.delete(uid); return null; });
  userCache.set(uid, { promise, at: Date.now() });
  return promise;
};

const PREFERENCE_LABELS = {
  ac: 'تكييف ',
  noSmoking: 'منع التدخين',
  luggage: 'شنط',
  families: 'عائلات'
};

const TripCard = ({ showRoute = true,
  trip, user, isAdmin, isDarkMode, openChatFromTrip, triggerToast,
  matchBadge, onOpenPublicProfile, compact = false,
  counterOffer = null, counterBusy = false, onAcceptCounter = null, onOpenCounterChat = null,
  onAcceptRequest = null, acceptBusy = false
}) => {
  const isOwner = user?.uid === trip?.userId;
  const isCompleted = trip?.status === 'completed';
  const isFull = trip?.status === 'full';
  const isFemalesOnly = Boolean(trip?.preferences?.femalesOnly);
  const isRequest = trip?.type === 'request';
  const joinedMembers = Array.isArray(trip?.joinedMembers) ? trip.joinedMembers : [];

  const [showDetails, setShowDetails] = useState(false);
  const [contactPhone, setContactPhone] = useState(trip?.userPhone || '');
  const [liveVerified, setLiveVerified] = useState(Boolean(trip?.verified));
  const [liveBadge, setLiveBadge] = useState(trip?.userBadge || null);
  const [liveRating, setLiveRating] = useState(Number(trip?.rating || 0));
  const [liveReviewsCount, setLiveReviewsCount] = useState(0);
  const [liveCarModel, setLiveCarModel] = useState(trip?.carModel || '');
  const [liveCarColor, setLiveCarColor] = useState(trip?.carColor || '');

  useEffect(() => {
    setLiveVerified(Boolean(trip?.verified));
    setLiveBadge(trip?.userBadge || null);
  }, [trip?.verified, trip?.userBadge]);

  useEffect(() => {
    if (!trip?.userId) return undefined;
    let isMounted = true;
    fetchUserData(trip.userId).then((uData) => {
      if (!isMounted || !uData) return;
      if (!trip?.userPhone && trip?.allowPhoneContact !== false && uData?.phone) {
        setContactPhone(uData.phone);
      }
      if (typeof uData?.isVerified === 'boolean') setLiveVerified(uData.isVerified);
      if (uData?.customBadge !== undefined) setLiveBadge(uData.customBadge);
      if (uData?.rating !== undefined) setLiveRating(Number(uData.rating));
      if (Array.isArray(uData?.reviews)) setLiveReviewsCount(uData.reviews.length);
      else if (uData?.ratingsCount) setLiveReviewsCount(Number(uData.ratingsCount));
      if (!trip?.carModel && uData?.carModel) {
        setLiveCarModel(uData.carModel);
        setLiveCarColor(uData.carColor || '');
      }
    });
    return () => { isMounted = false; };
  }, [trip?.userPhone, trip?.userId, trip?.allowPhoneContact, trip?.carModel]);

  if (!trip) return null;

  const contactMethod = trip?.contactMethod || (trip?.allowPhoneContact === false ? 'chat' : 'both');
  const hasValidPhone = Boolean(contactPhone && String(contactPhone).trim());
  const canCall = false && hasValidPhone && (contactMethod === 'both' || contactMethod === 'phone');
  const canWhatsapp = false && hasValidPhone && (contactMethod === 'both' || contactMethod === 'whatsapp');

  const getWhatsAppUrl = (rawPhone) => {
    const clean = String(rawPhone).replace(/\D/g, '');
    const intlPhone = clean.startsWith('20') ? clean : clean.startsWith('0') ? `2${clean}` : `20${clean}`;
    const msg = `مرحباً ${trip?.userName?.split(' ')[0] || 'كابتن'}، تواصلت معك عبر تطبيق (طريقنا) بخصوص رحلة: ${trip?.from}  ${trip?.to}`;
    return `https://wa.me/${intlPhone}?text=${encodeURIComponent(msg)}`;
  };

  const getRemainingTimeBadge = () => {
    if (!trip?.date || !trip?.time || isCompleted) return null;
    try {
      const tripTime = new Date(`${trip.date}T${trip.time}`).getTime();
      const diffHours = (tripTime - Date.now()) / (1000 * 3600);
      if (diffHours > 0 && diffHours < 1) return { text: `خلال ${Math.max(5, Math.round(diffHours * 60))} د`, urgent: true };
      if (diffHours >= 1 && diffHours <= 6) return { text: `باقي ${Math.round(diffHours)} س`, urgent: false };
      return null;
    } catch (e) {
      return null;
    }
  };
  const countdown = getRemainingTimeBadge();

  const price = trip.cost || trip.price || trip.fare || null;

  const handleDelete = async (e) => {
    e.stopPropagation();
    if (typeof window !== 'undefined' && !window.confirm('متأكد إنك عايز تحذف الإعلان ده؟')) return;
    try {
      await deleteDoc(doc(db, APP_COLLECTION_NAME, trip.id));
      triggerToast('تم الحذف بنجاح');
    } catch (err) {
      triggerToast('حدث خطأ أثناء الحذف');
    }
  };

  const handleShare = (e) => {
    e.stopPropagation();
    const routeStr = Array.isArray(trip?.routeAreas) && trip.routeAreas.length > 0 ? `\n يمر بـ: ${trip.routeAreas.join(' - ')}` : '';
    const carStr = liveCarModel ? `\n السيارة: ${liveCarModel} ${liveCarColor ? `(${liveCarColor})` : ''}` : '';
    const text = ` رحلة على تطبيق (طريقنا)${isFemalesOnly ? ' (بنات فقط )' : ''}\n من: ${trip.from}\n إلى: ${trip.to}${routeStr}${carStr}\n⏰ الموعد: ${formatTripDateTime(trip.date, trip.time)}\n التكلفة: ${price ? price + ' ج' : 'غير محدد'}`;
    if (navigator.share) {
      navigator.share({ title: 'طريقنا', text }).catch(() => {});
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`);
    }
  };

  const activePreferences = trip.preferences
    ? Object.keys(trip.preferences).filter((k) => trip.preferences[k] && k !== 'femalesOnly' && PREFERENCE_LABELS[k])
    : [];
  const routeAreas = Array.isArray(trip?.routeAreas) ? trip.routeAreas : [];

  const accentText = isFemalesOnly ? 'text-pink-500' : 'text-emerald-500';
  const accentSolid = isFemalesOnly ? 'bg-pink-600 hover:bg-pink-700' : 'bg-emerald-600 hover:bg-emerald-700';
  const stripe = (isCompleted || isFull)
    ? 'border-r-slate-300 dark:border-r-slate-700'
    : isFemalesOnly ? 'border-r-pink-500' : 'border-r-emerald-500';

  const surface = isDarkMode
    ? (isFemalesOnly ? 'bg-pink-950/20 border-slate-800' : 'bg-slate-900 border-slate-800')
    : (isFemalesOnly ? 'bg-pink-50/50 border-slate-200' : 'bg-white border-slate-200');
  const textPrimary = isDarkMode ? 'text-white' : 'text-slate-900';
  const textSecondary = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const chip = isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-700';
  const iconBtn = isDarkMode
    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
    : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200';

  const canOpen = !isOwner && !isCompleted && !isFull;
  const openChat = () => setShowDetails(true);

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={openChat}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openChat(); } }}
      className={`relative flex flex-col p-3.5 gap-2.5 rounded-3xl border ${surface} shadow-sm transition-shadow hover:shadow-md cursor-pointer ${(isCompleted || isFull) ? 'opacity-70' : ''}`}
    >
      <header className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); if (onOpenPublicProfile && trip?.userId) onOpenPublicProfile(trip.userId); }}
          aria-label="عرض البروفايل"
          className="flex items-center gap-3 min-w-0 text-right flex-1"
        >
          {trip?.userPhoto ? (
            <img src={trip.userPhoto} alt="" className="w-12 h-12 rounded-2xl object-cover shrink-0" />
          ) : (
            <span className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-base shrink-0 ${isFemalesOnly ? 'bg-pink-100 text-pink-700' : 'bg-emerald-50 text-emerald-700'}`}>
              {(trip?.userName || 'م').split(' ').slice(0, 2).map(w => w.charAt(0)).join(' ')}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 flex-wrap">
              <span className={`text-base font-black truncate max-w-[130px] ${textPrimary}`}>{trip?.userName?.split(' ').slice(0, 2).join(' ') || 'مستخدم'}</span>
              <span className={`inline-flex items-center gap-0.5 text-xs font-black ${textSecondary}`}>
                <Star size={11} className="fill-amber-400 text-amber-400" />
                {liveRating > 0 ? liveRating.toFixed(1) : 'جديد'}
              </span>
              {liveVerified && (
                <span className="inline-flex items-center gap-0.5 text-[11px] font-black px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700"><ShieldCheck size={11} /> موثّق</span>
              )}
              {!liveVerified && (
                <span className="inline-flex items-center gap-0.5 text-[11px] font-black px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500">غير موثق</span>
              )}
              {liveBadge && <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-600">{liveBadge}</span>}
            </span>
            <span className={`block text-xs font-bold truncate mt-0.5 ${textSecondary}`}>
              {liveCarModel ? `${liveCarModel}${liveCarColor ? ` · ${liveCarColor}` : ''}` : `${trip?.from || ''} ← ${trip?.to || ''}`}
            </span>
          </span>
        </button>
        <div className="text-center shrink-0">
          {price ? (
            <>
              <div className="leading-none"><span className="text-2xl font-black text-slate-900 dark:text-white">{price}</span><span className="text-[11px] font-bold text-slate-500 mr-0.5"> ج.م</span></div>
              <div className={`text-[11px] font-bold mt-1 ${textSecondary}`}>{trip?.category === 'parcel' ? 'للطرد' : (isRequest ? 'السعر اللي الراكب عايزه' : 'للفرد')}</div>
            </>
          ) : (
            <span className={`text-xs font-bold ${textSecondary}`}>غير محدد</span>
          )}
        </div>
      </header>

      {showRoute && (
      <div className={`px-3 py-2 rounded-xl flex items-center gap-2 ${isDarkMode ? 'bg-slate-950/60' : 'bg-slate-50'}`}>
        <span className="w-2.5 h-2.5 rounded-full border-2 border-emerald-600 shrink-0" />
        <span className={`text-sm font-black truncate ${textPrimary}`}>{trip?.from || 'غير محدد'}</span>
        <ArrowLeft size={14} className="text-emerald-600 shrink-0" />
        <span className={`text-sm font-black truncate ${textPrimary}`}>{trip?.to || 'غير محدد'}</span>
        <span className="w-2.5 h-2.5 rounded-full bg-orange-500 shrink-0" />
      </div>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        {!canOpen && <span className={`inline-flex items-center gap-1 text-xs font-bold ${textPrimary}`}>
          <Clock size={13} className="text-emerald-600" /> {formatTripDateTime(trip?.date, trip?.time)}
        </span>}
        {!canOpen && !isRequest && <span className={`inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-lg ${isFull ? 'bg-rose-500/15 text-rose-600' : chip}`}>
          {trip?.category === 'parcel' ? <Package size={11} /> : <Users size={11} />}
          {isFull ? 'مكتمل' : getSeatsText(trip?.seats, trip?.category)}
        </span>}
        {trip?.recurring && <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600">متكررة</span>}
        {countdown && <span className={`inline-flex items-center gap-0.5 text-xs font-black px-2 py-0.5 rounded-full ${countdown.urgent ? 'bg-rose-500/15 text-rose-600' : 'bg-amber-500/15 text-amber-700'}`}>{countdown.urgent && <Flame size={11} />} {countdown.text}</span>}
        {isFemalesOnly && <span className="text-xs font-black px-2 py-0.5 rounded-full bg-pink-600 text-white">بنات فقط</span>}
        {matchBadge && <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700">{matchBadge}</span>}
      </div>

      {joinedMembers.length > 0 && (
        <p className="flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 truncate">
          <Users size={12} className="shrink-0" />
          <span>انضم: {joinedMembers.map((m) => `${m.name?.split(' ')[0] || 'راكب'}${m.seats > 1 ? ` (${m.seats})` : ''}${isOwner && m.agreedPrice ? ` • ${m.agreedPrice} ج` : ''}`).join('، ')}</span>
        </p>
      )}

      {trip?.notes && (
        <p className={`text-xs truncate ${textSecondary}`} title={trip.notes}>
          {trip.notes}
        </p>
      )}

      {/* 5) أزرار التواصل المدمجة */}
      <footer className="flex items-center justify-between gap-1.5 pt-1">
        {isOwner ? (
          <div className="flex items-center justify-between w-full">
            <span className={`text-xs font-bold ${textSecondary}`}>
              إعلانك {joinedMembers.length > 0 ? `• ${joinedMembers.length} حجز` : ''}
            </span>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={handleShare} aria-label="مشاركة" className={`w-9 h-9 rounded-xl flex items-center justify-center ${iconBtn}`}>
                <Share2 size={15} />
              </button>
              <button type="button" onClick={handleDelete} aria-label="حذف" className="w-9 h-9 rounded-xl flex items-center justify-center bg-rose-500/10 text-rose-600 hover:bg-rose-500 hover:text-white transition-colors">
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        ) : isCompleted ? (
          <div className="w-full flex items-center justify-center gap-1.5 h-9 rounded-xl text-xs font-black bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 size={14} /> رحلة مكتملة
          </div>
        ) : isFull ? (
          <div className="w-full flex items-center justify-center gap-1.5 h-9 rounded-xl text-xs font-black bg-rose-500/10 text-rose-600 dark:text-rose-400">
            <Lock size={14} /> اكتمل العدد
          </div>
        ) : counterOffer ? (
          <div className="w-full space-y-2">
            <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black bg-amber-500/10 text-amber-700 dark:text-amber-400">
              <Handshake size={14} className="shrink-0" />
              <span className="truncate">{counterOffer.otherPersonName || 'الراكب'} ردّ بسعر {counterOffer.proposedPrice} ج.م</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={counterBusy}
                onClick={(e) => { e.stopPropagation(); onAcceptCounter && onAcceptCounter(counterOffer); }}
                className="flex-1 h-10 rounded-xl text-sm font-black text-white shadow-sm active:scale-[0.98] transition-transform flex items-center justify-center gap-1.5 bg-emerald-600 disabled:opacity-60"
              >
                {counterBusy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                قبول بـ {counterOffer.proposedPrice} ج
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onOpenCounterChat && onOpenCounterChat(counterOffer); }}
                className={`px-4 h-10 rounded-xl text-sm font-black flex items-center justify-center gap-1.5 ${iconBtn}`}
              >
                تفاوض
              </button>
            </div>
          </div>
        ) : isRequest && onAcceptRequest ? (
          <div className="w-full space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={acceptBusy}
                onClick={(e) => { e.stopPropagation(); onAcceptRequest(trip); }}
                className="flex-1 h-10 rounded-xl text-sm font-black text-white shadow-sm active:scale-[0.98] transition-transform flex items-center justify-center gap-1.5 bg-[#0b6b52] disabled:opacity-60"
              >
                {acceptBusy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                قبول بـ {Number(trip?.cost || trip?.price || 0)} ج
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); openChatFromTrip({ ...trip, openNegotiation: true }); }}
                className={`px-4 h-10 rounded-xl text-sm font-black flex items-center justify-center gap-1.5 ${iconBtn}`}
              >
                <Handshake size={15} />
                سعر تاني
              </button>
              {canCall && (
                <a
                  href={`tel:${contactPhone}`}
                  onClick={(e) => e.stopPropagation()}
                  aria-label="اتصال هاتفي"
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconBtn}`}
                >
                  <Phone size={15} />
                </a>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 w-full flex-row-reverse">
            <span className={`inline-flex items-center gap-1 text-xs font-black ${textPrimary}`}><Clock size={13} className="text-slate-400" /> {formatTripDateTime(trip?.date, trip?.time)}</span>
            {!isRequest && <span className={`inline-flex items-center gap-1 text-xs font-bold ${textSecondary}`}><Users size={13} className="text-slate-400" /> {getSeatsText(trip?.seats, trip?.category)}</span>}
            <span className="flex-1" />
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); openChatFromTrip(trip); }}
              className={`px-5 h-10 rounded-xl text-sm font-black text-white shadow-sm active:scale-[0.98] transition-transform flex items-center justify-center gap-1.5 ${isFemalesOnly ? 'bg-pink-600' : 'bg-[#0b6b52]'}`}
            >
              {isRequest ? 'اعرض توصيلة' : 'احجز مقعد'}
            </button>

            {!isRequest && <button
              type="button"
              onClick={(e) => { e.stopPropagation(); openChatFromTrip({ ...trip, openNegotiation: true }); }}
              aria-label="تفاوض على السعر أو المقاعد"
              title="تفاوض"
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconBtn}`}
            >
              <Handshake size={15} />
            </button>}

            {canCall && (
              <a
                href={`tel:${contactPhone}`}
                onClick={(e) => e.stopPropagation()}
                aria-label="اتصال هاتفي"
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconBtn}`}
              >
                <Phone size={15} />
              </a>
            )}

            {canWhatsapp && (
              <a
                href={getWhatsAppUrl(contactPhone)}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                aria-label="واتساب"
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <MessageCircle size={15} />
              </a>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={handleDelete}
                aria-label="حذف أدمن"
                title="حذف (أدمن)"
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-rose-500/10 text-rose-600 hover:bg-rose-600 hover:text-white"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        )}
      </footer>
      {showDetails && createPortal(
        <TripDetails
          trip={trip} isDarkMode={isDarkMode} isOwner={isOwner}
          liveRating={liveRating} liveVerified={liveVerified} liveCarModel={liveCarModel} liveCarColor={liveCarColor}
          onClose={() => setShowDetails(false)}
          onRequest={() => { setShowDetails(false); openChatFromTrip(trip); }}
          onOpenProfile={() => { if (onOpenPublicProfile && trip?.userId) onOpenPublicProfile(trip.userId); }}
          onShare={handleShare}
        />, document.body
      )}
    </article>
  );
};

export default memo(TripCard);
