import React, { useState, useEffect, useRef } from 'react';
import { sendPush } from '../utils/push';
import { collection, onSnapshot, addDoc, doc, setDoc, serverTimestamp, getDoc, updateDoc, arrayUnion } from 'firebase/firestore';
import { ChevronLeft, Users, User, Loader2, Send, ShieldAlert, CheckCircle2, MessageCircle, Ban, Star, Phone, ShieldCheck, Check, X, Clock, Handshake } from 'lucide-react';

import { db, USERS_COLLECTION, APP_COLLECTION_NAME } from '../firebase';
import { safeMillis } from '../utils/helpers';
import TrackingView from './TrackingView';
import RatingScreen from './RatingScreen';

const ChatModal = ({ baseChatData, user, userData, isDarkMode, onClose, triggerToast, handleTripAction, onOpenPublicProfile }) => {
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [isChatLoading, setIsChatLoading] = useState(true);
  const [showPassengerConfirm, setShowPassengerConfirm] = useState(false);
  
  const [selectedStars, setSelectedStars] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [hasRatedCurrentTrip, setHasRatedCurrentTrip] = useState(false);

  const [otherUserPhone, setOtherUserPhone] = useState('');
  const [otherStats, setOtherStats] = useState(null);
  const [showTrack, setShowTrack] = useState(false);
  const [showRate, setShowRate] = useState(false);
  const [showBlockConfirm, setShowBlockConfirm] = useState(false);

  // حالات التفاوض السريع على السعر والمقاعد (تفتح تلقائياً إذا ضغط على زر تفاوض من الكارت)
  const [showNegotiationBox, setShowNegotiationBox] = useState(Boolean(baseChatData?.openNegotiation));
  const [negotiatedSeats, setNegotiatedSeats] = useState(1);
  const [negotiatedPrice, setNegotiatedPrice] = useState('');
  const [showCounter, setShowCounter] = useState(false);
  const [counterPrice, setCounterPrice] = useState('');
  const [liveTripData, setLiveTripData] = useState(null);

  const [liveChatInfo, setLiveChatInfo] = useState(baseChatData); 
  const messagesEndRef = useRef(null);
  
  const bgInput = isDarkMode ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-400 focus:border-emerald-500' : 'bg-white border-slate-200 text-slate-900 focus:border-emerald-500';

  const quickReplies = [
    "أنا في الطريق ",
    "وصلت المكان ",
    "قدامي 5 دقايق ⏱️",
    "ممكن تبعت اللوكيشن؟ ",
    "تمام، في انتظارك "
  ];

  // فتح صندوق التفاوض تلقائياً عند الضغط على زر (تفاوض) من كارت الرحلة
  useEffect(() => {
    if (baseChatData?.openNegotiation) {
      setShowNegotiationBox(true);
    }
  }, [baseChatData?.openNegotiation]);

  const getCurrentTripRatingKey = (chatObj) => {
    const tId = chatObj?.tripId || 'general';
    const compCycle = chatObj?.completedCycleId || '';
    return `${tId}_${compCycle}`;
  };

  const formatDetailedRequestTime = (ts) => {
    const ms = safeMillis(ts);
    if (!ms) return '';
    try {
      const d = new Date(ms);
      if (isNaN(d.getTime())) return '';
      const timeStr = d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
      const diffMins = Math.floor((Date.now() - ms) / 60000);
      if (diffMins < 1) return `الآن (${timeStr})`;
      if (diffMins < 60) return `الساعة ${timeStr} (منذ ${diffMins} د)`;
      const diffHours = Math.floor(diffMins / 60);
      return `الساعة ${timeStr} (منذ ${diffHours} س)`;
    } catch (e) {
      return '';
    }
  };

  useEffect(() => {
    if(!user || !baseChatData?.chatId) return;
    
    setLiveChatInfo(prev => ({ ...prev, ...baseChatData }));

    const unsub = onSnapshot(doc(db, `inbox_${user.uid}`, baseChatData.chatId), (docSnap) => {
      if(docSnap.exists()) {
        const data = docSnap.data();
        const mergedData = { ...data };

        // إذا فتح المحادثة من رحلة جديدة مختلفة عن الرحلة السابقة المسجلة في نفس الشات
        if (baseChatData.tripId && baseChatData.tripId !== 'system' && baseChatData.tripId !== data.tripId) {
            mergedData.tripId = baseChatData.tripId;
            mergedData.tripOwnerId = baseChatData.tripOwnerId;
            mergedData.tripInfo = baseChatData.tripInfo;
            mergedData.tripOriginalPrice = baseChatData.tripOriginalPrice;
            mergedData.tripAvailableSeats = baseChatData.tripAvailableSeats;
            mergedData.requestStatus = 'none';
            mergedData.requestSenderName = null;
            mergedData.requestSentAt = null;
            mergedData.proposedPrice = null;
            mergedData.requestedSeats = 1;
            mergedData.agreedPrice = null;
        }

        setLiveChatInfo(prev => ({...prev, ...mergedData}));
        
        const currentKey = getCurrentTripRatingKey(mergedData);
        const ratedKeys = Array.isArray(mergedData.ratedTripKeys) ? mergedData.ratedTripKeys : [];
        if (ratedKeys.includes(currentKey)) {
          setHasRatedCurrentTrip(true);
        } else {
          setHasRatedCurrentTrip(false);
        }

        if (mergedData.requestStatus === 'arrived' && mergedData.requestSenderId === user.uid) {
          setShowPassengerConfirm(true);
        } else {
          setShowPassengerConfirm(false);
        }
      }
    });
    return () => unsub();
  }, [user, baseChatData?.chatId, baseChatData?.tripId]);

  // متابعة بيانات الرحلة الحية لمعرفة السعر الأصلي والمقاعد المتاحة حالياً للتفاوض
  useEffect(() => {
    if (!liveChatInfo?.tripId || liveChatInfo.tripId === 'system') return;
    const unsubTrip = onSnapshot(doc(db, APP_COLLECTION_NAME, liveChatInfo.tripId), (snap) => {
      if (snap.exists()) {
        const tData = snap.data();
        setLiveTripData(tData);
        const origPrice = Number(tData.cost || tData.price || 0);
        if (origPrice && !negotiatedPrice) {
          setNegotiatedPrice(String(origPrice));
        }
      }
    });
    return () => unsubTrip();
  }, [liveChatInfo?.tripId]);

  useEffect(() => {
    const fetchOtherPhone = async () => {
      if (!liveChatInfo?.otherPersonId || liveChatInfo.otherPersonId === 'system' || liveChatInfo?.isSupportChat || liveChatInfo?.isGroup) return;
      try {
        const userDoc = await getDoc(doc(db, USERS_COLLECTION, liveChatInfo.otherPersonId));
        if (userDoc.exists()) {
          const ud = userDoc.data();
          setOtherStats({ rating: Number(ud.ratingsCount) > 0 ? Number(ud.rating) : null, verified: !!ud.isVerified });
          if (ud.phone) setOtherUserPhone(ud.phone);
        }
      } catch (e) {
        console.error("Error fetching phone:", e);
      }
    };
    fetchOtherPhone();
  }, [liveChatInfo?.otherPersonId, liveChatInfo?.isGroup, liveChatInfo?.isSupportChat]);

  useEffect(() => {
    if (!user || !baseChatData?.chatId) return;
    setIsChatLoading(true);
    const unsub = onSnapshot(collection(db, `chats_${baseChatData.chatId}`), (snapshot) => {
      const msgsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      msgsData.sort((a, b) => { try { return safeMillis(a.createdAt) - safeMillis(b.createdAt); } catch(e) { return 0; } });
      setMessages(msgsData);
      setIsChatLoading(false);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    });
    return () => unsub();
  }, [user, baseChatData?.chatId]);

  const submitRatingAndReview = async (e) => {
    if (e) e.preventDefault();
    if (!liveChatInfo?.otherPersonId || liveChatInfo.otherPersonId === 'system' || hasRatedCurrentTrip || isSubmittingReview) return;
    
    setIsSubmittingReview(true);
    try {
      const userRef = doc(db, USERS_COLLECTION, liveChatInfo.otherPersonId);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const data = snap.data();
        const currentRating = Number(data.rating) || 0;
        const ratingsCount = Number(data.ratingsCount) || 0;
        const newCount = ratingsCount + 1;
        const newRating = ((currentRating * ratingsCount) + selectedStars) / newCount;
        
        const newReviewObj = {
          id: `${user.uid}_${Date.now()}`,
          reviewerId: user.uid,
          reviewerName: userData?.name || 'مستخدم طريقنا',
          reviewerPhoto: userData?.photoURL || null,
          stars: selectedStars,
          comment: reviewComment.trim(),
          tripId: liveChatInfo.tripId || '',
          tripRoute: liveChatInfo.tripInfo || '',
          createdAt: Date.now()
        };

        await updateDoc(userRef, { 
          rating: newRating, 
          ratingsCount: newCount,
          reviews: arrayUnion(newReviewObj)
        });
      }

      const currentKey = getCurrentTripRatingKey(liveChatInfo);
      await setDoc(doc(db, `inbox_${user.uid}`, baseChatData.chatId), { 
        ratedTripKeys: arrayUnion(currentKey)
      }, { merge: true });

      setHasRatedCurrentTrip(true);
      setReviewComment('');
      triggerToast('تم نشر تقييمك ورأيك في بروفايل العميل بنجاح! ');
    } catch (e) {
      triggerToast('حدث خطأ أثناء إرسال التقييم');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const sendTextMessage = async (textToSend) => {
    if (!textToSend?.trim() || !baseChatData?.chatId) return;
    if (userData && (userData.isBanned || (userData.fullBanUntil && Number(userData.fullBanUntil) > Date.now()) || (userData.chatBanUntil && Number(userData.chatBanUntil) > Date.now()))) {
      triggerToast(' حسابك مقيد حالياً من إرسال الرسائل بقرار من الإدارة');
      return;
    }
    const chatId = baseChatData.chatId;
    const isSupport = Boolean(liveChatInfo?.isSupportChat || liveChatInfo?.tripId === 'system' || String(chatId).startsWith('support_'));
    const isAdminSender = Boolean(isSupport && liveChatInfo?.actingAsAdmin);

    const senderDisplayName = isAdminSender ? 'الإدارة (الدعم الفني)' : (userData?.name || 'مستخدم');
    const senderDisplayPhoto = isAdminSender ? null : (userData?.photoURL || null);

    try {
      await addDoc(collection(db, `chats_${chatId}`), { 
        text: textToSend.trim(), 
        senderId: isAdminSender ? 'admin_support' : user.uid, 
        senderName: senderDisplayName, 
        senderPhoto: senderDisplayPhoto, 
        createdAt: serverTimestamp() 
      });

      const inboxUpdateMe = { lastMessage: textToSend.trim(), lastSenderId: user.uid, lastMessageTime: Date.now() };
      await setDoc(doc(db, `inbox_${user.uid}`, chatId), inboxUpdateMe, { merge: true });

      if (liveChatInfo.otherPersonId && !liveChatInfo.isGroup && liveChatInfo.otherPersonId !== 'system') { 
        const inboxUpdateOther = { 
          ...inboxUpdateMe, 
          otherPersonId: isAdminSender ? 'system' : user.uid, 
          otherPersonName: senderDisplayName, 
          otherPersonPhoto: senderDisplayPhoto, 
          otherPersonVerified: isAdminSender ? true : (userData?.isVerified || false),
          isSupportChat: isSupport
        };
        await setDoc(doc(db, `inbox_${liveChatInfo.otherPersonId}`, chatId), inboxUpdateOther, { merge: true }); 
        if (!isAdminSender) sendPush({ kind: 'chat', to: liveChatInfo.otherPersonId, chatId });
      }
    } catch(e) { 
      triggerToast('تعذر إرسال الرسالة'); 
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim()) return;
    const msg = newMessage;
    setNewMessage('');
    await sendTextMessage(msg);
  };

  const onActionClick = (actionType, payload = null) => {
    if(handleTripAction) handleTripAction(liveChatInfo, actionType, payload);
    if(actionType === 'request') setShowNegotiationBox(false);
    if(actionType === 'start_trip') setShowPassengerConfirm(false);
    if(actionType === 'block') setShowBlockConfirm(false);
  };
  
  const reqStatus = liveChatInfo?.requestStatus || 'none';
  const isTripOwner = liveChatInfo?.tripOwnerId === user?.uid;
  const isActualDriver = (liveChatInfo?.tripType === 'offer' || liveChatInfo?.tripType === 'delivery') ? isTripOwner : !isTripOwner;
  const isRequestSender = liveChatInfo?.requestSenderId === user?.uid;
  const isApprovedState = ['accepted', 'moving', 'arrived', 'in_progress_trip'].includes(reqStatus);
  const isSupportChat = Boolean(liveChatInfo?.isSupportChat || liveChatInfo?.tripId === 'system' || String(baseChatData?.chatId).startsWith('support_'));

  const originalTripPrice = Number(liveTripData?.cost || liveTripData?.price || liveChatInfo?.tripOriginalPrice || 0);
  const maxAvailableSeats = Math.max(1, Number(liveTripData?.seats ?? liveChatInfo?.tripAvailableSeats ?? 4));
  const senderFullName = liveChatInfo?.requestSenderName || (isRequestSender ? userData?.name : liveChatInfo?.otherPersonName) || 'مستخدم';
  const sentTimeFormatted = formatDetailedRequestTime(liveChatInfo?.requestSentAt);

  const hasCustomPriceProposal = Boolean(
    liveChatInfo?.proposedPrice && 
    originalTripPrice > 0 && 
    Number(liveChatInfo.proposedPrice) !== originalTripPrice
  );

  const quickPriceSuggestions = originalTripPrice > 10 
    ? [Math.max(5, originalTripPrice - 10), Math.max(5, originalTripPrice - 5), originalTripPrice].filter((v, i, a) => a.indexOf(v) === i)
    : [];

  return (
    <div className="fixed inset-0 bg-slate-900/95 backdrop-blur-md z-[400] flex justify-center items-end sm:items-center p-0 sm:p-4 pointer-events-auto">
      <div className={`bg-white dark:bg-slate-900 w-full h-[100dvh] sm:h-[680px] sm:max-w-md md:max-w-2xl rounded-none sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-fade-in-up relative border dark:border-slate-700`}>
        
        {/* الهيدر */}
        <div className={`p-4 flex items-center justify-between border-b z-20 ${isSupportChat ? 'bg-slate-800 text-white border-slate-700' : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white border-slate-200 dark:border-slate-800'}`}>
          <div className="flex items-center gap-3 overflow-hidden">
            <button onClick={onClose} aria-label="رجوع" className="w-10 h-10 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0"><ChevronLeft size={20} className="rotate-180" /></button>
            <div
              onClick={() => !isSupportChat && liveChatInfo?.otherPersonId && onOpenPublicProfile && onOpenPublicProfile(liveChatInfo.otherPersonId)}
              className={`flex items-center gap-3 overflow-hidden ${!isSupportChat ? 'cursor-pointer' : ''}`}
            >
              <div className="w-11 h-11 bg-[#dcebe5] text-[#0b4f3c] rounded-2xl flex items-center justify-center shrink-0 font-black overflow-hidden">
                {liveChatInfo?.isGroup ? <Users size={20}/> : liveChatInfo?.otherPersonPhoto ? <img src={liveChatInfo.otherPersonPhoto} alt="U" className="w-full h-full object-cover"/> : (liveChatInfo?.otherPersonName || 'م').split(' ').slice(0, 2).map(w => w.charAt(0)).join(' ')}
              </div>
              <div className="flex flex-col overflow-hidden">
                <div className="flex items-center gap-1.5">
                  <h3 className="font-black text-sm truncate">{liveChatInfo?.otherPersonName || 'مستخدم'}</h3>
                  {(otherStats?.verified || liveChatInfo?.otherPersonVerified) && <ShieldCheck size={14} className="text-emerald-600 shrink-0" title="موثق"/>}
                  {otherStats?.rating != null && <span className="text-[11px] font-black text-amber-600 shrink-0">★ {otherStats.rating.toFixed(1)}</span>}
                </div>
                <span className="text-[11px] text-slate-500 font-bold truncate">
                  {isSupportChat ? 'محادثة رسمية مع إدارة التطبيق ' : (liveChatInfo?.tripInfo || 'محادثة')}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {reqStatus !== 'blocked' && !isSupportChat && (
              showBlockConfirm ? (
                <div className="flex items-center gap-1 bg-black/30 p-1 rounded-full animate-fade-in-up">
                  <button onClick={() => onActionClick('block')} className="p-1.5 bg-rose-500 text-white rounded-full hover:bg-rose-600" title="تأكيد الحظر"><Check size={14}/></button>
                  <button aria-label="إغلاق" onClick={() => setShowBlockConfirm(false)} className="p-2.5 bg-white/20 text-white rounded-full hover:bg-white/30" title="تراجع"><X size={14}/></button>
                </div>
              ) : (
                <button onClick={() => setShowBlockConfirm(true)} className="p-2 bg-slate-100 hover:bg-rose-600 hover:text-white rounded-full text-slate-500 transition-colors text-xs" title="حظر المستخدم">
                  <Ban size={16}/>
                </button>
              )
            )}
          </div>
        </div>

        {/* نافذة تأكيد وصول الكابتن للراكب */}
        {showPassengerConfirm && !isActualDriver && !isSupportChat && (
          <div className="absolute top-20 left-4 right-4 bg-emerald-50 dark:bg-slate-800 border-2 border-emerald-500 dark:border-emerald-600 rounded-2xl p-4 shadow-xl z-50 animate-fade-in-up">
            <div className="flex items-start gap-3">
              <CheckCircle2 size={24} className="text-emerald-500 shrink-0 mt-1"/>
              <div>
                <h4 className="font-black text-sm text-slate-900 dark:text-white">الكابتن أبلغ بوصوله!</h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">هل تقابلت معه وبدأتم الرحلة بسلام؟</p>
                <div className="flex gap-2 mt-3">
                  <button onClick={() => onActionClick('start_trip')} className="flex-1 bg-emerald-500 text-white py-2 rounded-xl text-xs font-bold hover:bg-emerald-600">نعم، بدأنا </button>
                  <button onClick={() => setShowPassengerConfirm(false)} className="flex-1 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 py-2 rounded-xl text-xs font-bold">ليس بعد</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {reqStatus === 'blocked' ? (
          <div className="p-4 bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 text-center font-bold text-xs border-b border-rose-200 dark:border-rose-800">
            تم حظر التعامل في هذا الشات 
          </div>
        ) : (
          !liveChatInfo?.isGroup && !isSupportChat && (
            <div className={`p-3 border-b text-center shadow-sm z-10 space-y-2.5 ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
              
              {/* شريط عرض اسم المرسل ووقت إرسال الطلب وتفاصيل المقاعد/السعر */}
              {['pending', 'rejected', 'cancelled'].includes(reqStatus) && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs font-bold">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-emerald-600 dark:text-emerald-300">
                       المرسل: <strong className="font-black">{senderFullName}</strong>
                    </span>
                    {liveChatInfo?.requestedSeats > 1 && (
                      <span className="bg-emerald-600 text-white text-xs font-black px-2 py-0.5 rounded-full">
                        {liveChatInfo.requestedSeats} مقاعد
                      </span>
                    )}
                    {liveChatInfo?.agreedPrice ? (
                      <span className="bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 text-xs font-black px-2 py-0.5 rounded-full">
                        السعر المتفق عليه: {liveChatInfo.agreedPrice} ج
                      </span>
                    ) : hasCustomPriceProposal ? (
                      <span className="bg-amber-500/20 text-amber-600 dark:text-amber-300 text-xs font-black px-2 py-0.5 rounded-full">
                        عرض مقترح: {liveChatInfo.proposedPrice} ج (بدلاً من {originalTripPrice} ج)
                      </span>
                    ) : null}
                  </div>
                  {sentTimeFormatted && (
                    <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1 shrink-0 text-xs">
                      <Clock size={11} className="text-emerald-500" /> {sentTimeFormatted}
                    </span>
                  )}
                </div>
              )}

              {/* إرسال طلب الانضمام + خيار التفاوض على السعر وعدد المقاعد */}
              {reqStatus === 'none' && !isTripOwner && (
                <div className="space-y-2">
                  {!showNegotiationBox ? (
                    <div className="flex gap-2">
                      <button 
                        onClick={() => onActionClick('request', { requestedSeats: 1, proposedPrice: originalTripPrice || null })} 
                        className="flex-1 bg-emerald-600 text-white font-black py-2.5 px-3 rounded-xl text-xs sm:text-sm shadow-md hover:bg-emerald-700 active:scale-95 transition-transform"
                      >
                        {liveChatInfo?.tripType === 'request' ? 'اعرض توصيلة' : 'طلب انضمام'} {originalTripPrice ? `(${originalTripPrice} ج)` : ''} 
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNegotiatedPrice(originalTripPrice ? String(originalTripPrice) : '');
                          setNegotiatedSeats(1);
                          setShowNegotiationBox(true);
                        }}
                        className={`px-3 py-2.5 rounded-xl text-xs font-black border flex items-center gap-1.5 transition-all active:scale-95 shrink-0 ${
                          isDarkMode ? 'bg-slate-900 border-amber-500/40 text-amber-400 hover:bg-amber-500/10' : 'bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100'
                        }`}
                      >
                        <Handshake size={15} />
                        <span>{liveChatInfo?.tripType === 'request' ? 'اقترح سعر' : 'تفاوض / مقاعد'}</span>
                      </button>
                    </div>
                  ) : (
                    <div className={`p-3 rounded-2xl border text-right space-y-2.5 animate-fade-in-up ${isDarkMode ? 'bg-slate-900 border-emerald-500/40' : 'bg-white border-emerald-200'}`}>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-emerald-500 flex items-center gap-1">
                          <Handshake size={14} /> تخصيص الطلب أو اقتراح سعر:
                        </span>
                        <button type="button" onClick={() => setShowNegotiationBox(false)} className="text-slate-400 hover:text-rose-500">
                          <X size={15} />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-xs font-bold text-slate-400 block">عدد المقاعد المطلوبة (المتاح: {maxAvailableSeats})</label>
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4].filter(n => n <= maxAvailableSeats).map(num => (
                              <button
                                key={num}
                                type="button"
                                onClick={() => setNegotiatedSeats(num)}
                                className={`flex-1 py-1.5 rounded-lg text-xs font-black border transition-all ${
                                  negotiatedSeats === num
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : `${bgInput}`
                                }`}
                              >
                                {num}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-xs font-bold text-slate-400 block">السعر المقترح للمقعد (ج)</label>
                          <input
                            type="number"
                            min="1"
                            value={negotiatedPrice}
                            onChange={(e) => setNegotiatedPrice(e.target.value)}
                            placeholder={originalTripPrice ? `${originalTripPrice}` : 'السعر'}
                            className={`w-full py-1.5 px-2.5 rounded-lg border text-xs font-black outline-none ${bgInput}`}
                          />
                        </div>
                      </div>

                      {quickPriceSuggestions.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-slate-400">اقتراح سريع:</span>
                          {quickPriceSuggestions.map(p => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setNegotiatedPrice(String(p))}
                              className={`px-2 py-0.5 rounded-md text-xs font-black border ${
                                Number(negotiatedPrice) === p
                                  ? 'bg-amber-500 text-slate-950 border-amber-500'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {p} ج {p === originalTripPrice ? '(الأصلي)' : ''}
                            </button>
                          ))}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => onActionClick('request', {
                          requestedSeats: negotiatedSeats,
                          proposedPrice: negotiatedPrice ? Number(negotiatedPrice) : (originalTripPrice || null)
                        })}
                        className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-md active:scale-95 transition-transform"
                      >
                        إرسال العرض وطلب الانضمام ({negotiatedSeats} مقعد • {negotiatedPrice || originalTripPrice} ج) 
                      </button>
                    </div>
                  )}
                </div>
              )}

              {reqStatus === 'none' && isTripOwner && ( 
                <div className="w-full bg-slate-100 dark:bg-slate-900/50 text-slate-500 font-bold py-2.5 rounded-xl text-xs text-center border border-slate-200 dark:border-slate-700">في انتظار إرسال الطرف الآخر لطلب الانضمام... ⏳</div> 
              )}
              
              {reqStatus === 'pending' && isRequestSender && ( 
                <div className="flex items-center justify-between gap-2 bg-amber-50 dark:bg-amber-900/20 p-2.5 rounded-xl border border-amber-200 dark:border-amber-800/50">
                  <p className="text-xs font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5"><Loader2 size={14} className="animate-spin"/> بانتظار موافقة ({liveChatInfo?.otherPersonName?.split(' ')[0]})</p>
                  <button onClick={() => onActionClick('cancel_request')} className="px-3 py-1.5 bg-rose-100 text-rose-600 hover:bg-rose-200 dark:bg-rose-900/50 rounded-lg text-xs font-bold active:scale-95 transition-transform">إلغاء الطلب </button>
                </div> 
              )}
              
              {reqStatus === 'pending' && !isRequestSender && ( 
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => onActionClick('accept')} className="flex-1 bg-emerald-500 text-white font-black py-2.5 px-2 rounded-xl text-xs active:scale-95 transition-transform hover:bg-emerald-600 shadow-sm">
                      {hasCustomPriceProposal ? `قبول بسعر (${liveChatInfo.proposedPrice} ج) ` : `قبول طلب (${senderFullName.split(' ')[0]}) `}
                    </button>
                    {hasCustomPriceProposal && originalTripPrice > 0 && (
                      <button onClick={() => onActionClick('accept_original_price')} className="flex-1 bg-emerald-600 text-white font-black py-2.5 px-2 rounded-xl text-xs active:scale-95 transition-transform hover:bg-emerald-700 shadow-sm">
                        قبول بالسعر الأصلي ({originalTripPrice} ج) 
                      </button>
                    )}
                    <button onClick={() => onActionClick('reject')} className="px-4 bg-rose-500 text-white font-black py-2.5 rounded-xl text-xs active:scale-95 transition-transform hover:bg-rose-600 shadow-sm">
                      رفض 
                    </button>
                  </div>
                  {liveChatInfo?.tripType === 'request' && isTripOwner && (
                    showCounter ? (
                      <div className="flex items-center gap-2" data-testid="counter-box">
                        <input type="number" inputMode="numeric" value={counterPrice} onChange={e => setCounterPrice(e.target.value)} placeholder="سعرك ج.م" className={`flex-1 h-10 px-3 rounded-xl border text-sm font-black ${isDarkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300'}`} />
                        <button disabled={!(Number(counterPrice) > 0)} onClick={() => { onActionClick('request', { counter: true, requestedSeats: 1, proposedPrice: Number(counterPrice) }); setShowCounter(false); setCounterPrice(''); }} className="px-4 h-10 rounded-xl bg-amber-500 text-white font-black text-xs disabled:opacity-40">إرسال الرد</button>
                      </div>
                    ) : (
                      <button onClick={() => { setCounterPrice(liveChatInfo?.proposedPrice ? String(liveChatInfo.proposedPrice) : ''); setShowCounter(true); }} className="w-full py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-700 font-black text-xs flex items-center justify-center gap-1.5"><Handshake size={14} /> رد بسعر تاني</button>
                    )
                  )}
                </div>
              )}
              
              {isApprovedState && (
                <div className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-white border border-emerald-200 text-right">
                  <span className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0"><ShieldAlert size={18}/></span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-black text-slate-900 truncate">{({ accepted: 'تم القبول، الرحلة مؤكدة', moving: isActualDriver ? 'إنت في الطريق للراكب' : 'السواق في الطريق إليك', arrived: isActualDriver ? 'إنت وصلت نقطة الالتقاء' : 'السواق وصل نقطة الالتقاء', in_progress_trip: 'الرحلة جارية' })[reqStatus]}</p>
                    <p className="text-[11px] font-bold text-slate-500 truncate">{liveChatInfo?.agreedPrice ? `${liveChatInfo.agreedPrice} ج للمقعد` : ''}{liveChatInfo?.requestedSeats > 1 ? ` · ${liveChatInfo.requestedSeats} مقاعد` : ''}</p>
                  </div>
                  <button onClick={() => setShowTrack(true)} className="h-10 px-3.5 rounded-xl bg-[#0b4f3c] text-white text-xs font-black shrink-0">التتبع والتحكم</button>
                </div>
              )}

              {reqStatus === 'completed' && (
                <div className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-white border border-emerald-200 text-right">
                  <span className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0"><CheckCircle2 size={18}/></span>
                  <p className="flex-1 text-sm font-black text-slate-900">الرحلة اكتملت</p>
                  {!hasRatedCurrentTrip && liveChatInfo?.otherPersonId && liveChatInfo.otherPersonId !== 'system' && !liveChatInfo?.isGroup
                    ? <button onClick={() => setShowRate(true)} className="h-10 px-3.5 rounded-xl bg-[#0b4f3c] text-white text-xs font-black flex items-center gap-1.5"><Star size={14}/> قيّم الرحلة</button>
                    : <span className="text-[11px] font-black text-emerald-700">تم التقييم</span>}
                </div>
              )}

              {reqStatus === 'cancelled' && <div className="text-rose-500 font-bold text-xs p-3 bg-rose-50 dark:bg-rose-900/20 rounded-xl border border-rose-200 dark:border-rose-800">تم إلغاء الطلب </div>}
              {reqStatus === 'rejected' && (
                <div className="flex items-center gap-2">
                  <div className="flex-1 text-rose-500 font-bold text-xs p-3 bg-rose-50 dark:bg-rose-900/20 rounded-xl border border-rose-200 dark:border-rose-800">عذراً، تم رفض الطلب </div>
                  <button onClick={() => setShowNegotiationBox(true)} className="px-4 py-3 bg-emerald-600 text-white font-bold text-xs rounded-xl shadow-md hover:bg-emerald-700">تقديم عرض جديد </button>
                </div>
              )}
            </div>
          )
        )}

        {/* الرسائل */}
        <div className={`flex-1 overflow-y-auto p-4 space-y-4 ${isDarkMode ? 'bg-slate-900/80' : 'bg-slate-100/50'}`}>
          {isChatLoading ? ( 
            <div className="flex justify-center items-center h-full"><Loader2 className="animate-spin text-emerald-500" size={30}/></div> 
          ) : messages.length === 0 ? ( 
            <div className="flex flex-col items-center justify-center h-full text-slate-400"><MessageCircle size={40} className="mb-3 opacity-50"/><p className="text-sm font-bold">ابدأ المحادثة لتنسيق تفاصيل المشوار!</p></div> 
          ) : (<>
            {!isSupportChat && <div className="flex justify-center"><span className="text-[11px] font-bold px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700">الشات داخل التطبيق · الأرقام مخفية للطرفين</span></div>}
            {messages.map(msg => {
            const isMe = user && (msg.senderId === user.uid || (liveChatInfo?.actingAsAdmin && msg.senderId === 'admin_support'));
            if (msg.isSystem) return (<div key={msg.id} className="flex justify-center my-1.5"><span className="text-[11px] font-bold px-3.5 py-1.5 bg-slate-100 text-slate-500 rounded-full text-center max-w-[88%] leading-relaxed">{msg.text || ''}</span></div>);
            return (
              <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                {!isMe && liveChatInfo?.isGroup && ( <div className="w-6 h-6 rounded-full bg-slate-300 ml-2 overflow-hidden shrink-0 mt-auto">{msg.senderPhoto ? <img src={msg.senderPhoto} alt="u"/> : <User size={12} className="m-auto mt-1 text-slate-500"/>}</div> )}
                <div className="flex flex-col max-w-[80%]">
                  {!isMe && (liveChatInfo?.isGroup || isSupportChat) && <span className="text-xs font-bold text-emerald-500 mr-2 mb-0.5">{msg.senderName || 'مستخدم'}</span>}
                  <div className={`p-3.5 rounded-3xl text-[15px] font-bold shadow-sm leading-relaxed ${isMe ? 'bg-[#0b6b52] text-white rounded-bl-md' : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-white rounded-br-md border dark:border-slate-700'}`}>
                    {msg.text || ''}
                    <div className={`text-xs mt-1.5 text-left w-full font-medium ${isMe ? 'text-emerald-200' : 'text-slate-400'}`}>
                      {msg.createdAt ? (() => { try { const d = new Date(safeMillis(msg.createdAt)); return isNaN(d.getTime()) ? 'الآن' : d.toLocaleTimeString('ar-EG', {hour:'2-digit', minute:'2-digit'}); } catch(e) { return 'الآن'; } })() : ''}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}</>)}
          <div ref={messagesEndRef} />
        </div>
        
        {/* شريط الردود السريعة ومربع الكتابة */}
        {reqStatus !== 'blocked' && (
          <div className={`border-t ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200'}`}>
            {!isSupportChat && (
              <div className="flex gap-2 overflow-x-auto px-3 pt-2.5 pb-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                {quickReplies.map((reply, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => sendTextMessage(reply)}
                    className={`shrink-0 text-xs font-bold px-3 py-1.5 rounded-full border transition-all active:scale-95 ${isDarkMode ? 'bg-slate-700/60 border-slate-600 text-slate-200 hover:bg-emerald-600 hover:text-white hover:border-emerald-500' : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-emerald-50 hover:text-emerald-600 hover:border-emerald-200'}`}
                  >
                    {reply}
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleSendMessage} className="p-3 flex gap-2 items-center">
              <input type="text" value={newMessage} onChange={(e) => setNewMessage(e.target.value)} placeholder="اكتب رسالتك..." className={`flex-1 rounded-2xl px-4 py-3.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500 ${bgInput}`} />
              <button type="submit" disabled={!newMessage.trim()} className="bg-[#0b6b52] text-white w-12 h-12 flex items-center justify-center rounded-2xl shadow-md transition-transform active:scale-95 disabled:opacity-50 shrink-0">
                <Send size={18} className="rtl:rotate-180" />
              </button>
            </form>
          </div>
        )}
      </div>
      {showTrack && <TrackingView data={liveChatInfo} isActualDriver={isActualDriver} onClose={() => setShowTrack(false)} onAction={(t) => handleTripAction && handleTripAction(liveChatInfo, t)} onShare={() => { const t = `أنا في رحلة عبر طريقنا.\nالمسار: ${liveChatInfo?.tripInfo || ''}\nللاطمئنان عليّ يرجى المتابعة.`; navigator.share ? navigator.share({ title: 'مشاركة الرحلة', text: t }).catch(() => {}) : window.open(`https://wa.me/?text=${encodeURIComponent(t)}`); }} onChat={() => setShowTrack(false)} canCancel={!isActualDriver && reqStatus === 'accepted'} onCancel={() => { setShowTrack(false); onActionClick('cancel_request'); }} />}
      {showRate && <RatingScreen chat={liveChatInfo} user={user} userData={userData} isDriver={isActualDriver} triggerToast={triggerToast} onDone={(ok) => { setShowRate(false); if (ok) setHasRatedCurrentTrip(true); }} />}
    </div>
  );
};

export default ChatModal;