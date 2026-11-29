import React, { useState, useEffect } from 'react';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db, USERS_COLLECTION, APP_COLLECTION_NAME } from '../firebase';
import { Car, Lock, Clock, MessageCircle, Check, X, Loader2, Users, ChevronRight, ShieldCheck } from 'lucide-react';
import { formatTripDateTime } from '../utils/helpers';

// يعرض موعد الطلب بتنسيق عربي حتى لو التاريخ متخزن كامل (ISO) في حقل date
const ageOf = (t) => Date.now() - (t?.createdAt?.toMillis ? t.createdAt.toMillis() : Number(t?.createdAt) || 0);
// مرحلة انتشار الطلب (نفس جدول الكارت المنبثق عند السواق)
const stageLabel = (t) => {
  const age = ageOf(t);
  if (age <= 60000) return 'بينتشر على السواقين في نطاق 1 كم منك';
  if (age <= 120000) return 'بيتوسع دلوقتي لنطاق 3 كم';
  if (age <= 180000) return 'بيتوسع دلوقتي لنطاق 5 كم';
  if (age <= 300000) return 'بيتعرض على كل سواقين المنطقة';
  return 'ظاهر ككارت لسواقين منطقتك';
};

const fmtReqDate = (t) => {
  if (t?.date && String(t.date).includes('T')) {
    const d = new Date(t.date);
    if (!isNaN(d.getTime())) return d.toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }
  const s = formatTripDateTime(t?.date, t?.time);
  return s === 'موعد غير محدد' && t?.time ? `${t.date || ''} ${t.time}`.trim() : s;
};

const ACTIVE = ['accepted', 'moving', 'arrived', 'in_progress_trip'];

const Avatar = ({ chat, size = 'w-12 h-12', isSupport }) => (
  chat?.otherPersonPhoto
    ? <img src={chat.otherPersonPhoto} alt="" className={`${size} rounded-2xl object-cover shrink-0`} />
    : <span className={`${size} rounded-2xl text-lg flex items-center justify-center font-black shrink-0 ${isSupport ? 'bg-emerald-600 text-white' : 'bg-[#dcebe5] text-[#0b4f3c]'}`}>
        {isSupport ? 'ط' : (chat?.otherPersonName || 'م').split(' ').slice(0, 2).map(w => w.charAt(0)).join(' ')}
      </span>
);

const RequestsScreen = ({ onBack, onOpenGroups, trips = [], myInbox, user, isDarkMode, isGuest, handleTripAction, setActiveChat, setPublicProfileUserId, formatShortSentTime, onLogin }) => {
  const [busy, setBusy] = useState('');
  const [ratings, setRatings] = useState({});
  const [names, setNames] = useState({});
  const pendingIds = (myInbox || []).filter(c => c.requestStatus === 'pending' && c.otherPersonId).map(c => c.otherPersonId).join(',');
  useEffect(() => {
    pendingIds.split(',').filter(Boolean).forEach(uid => {
      if (ratings[uid] !== undefined) return;
      getDoc(doc(db, USERS_COLLECTION, uid)).then(s => setRatings(p => ({ ...p, [uid]: s.exists() ? { r: Number(s.data().rating || 0), v: !!s.data().isVerified } : { r: 0, v: false } }))).catch(() => {});
    });
  }, [pendingIds]);
  // لو الاسم المتخزن في الشات ناقص أو حرف واحد (بيانات قديمة)، نجيب الاسم الصح من ملف المستخدم
  const missingNameIds = (myInbox || []).filter(c => c.otherPersonId && (!c.otherPersonName || String(c.otherPersonName).trim().length < 2)).map(c => c.otherPersonId).join(',');
  useEffect(() => {
    missingNameIds.split(',').filter(Boolean).forEach(uid => {
      if (names[uid] !== undefined) return;
      getDoc(doc(db, USERS_COLLECTION, uid)).then(s => setNames(p => ({ ...p, [uid]: s.exists() ? String(s.data().name || s.data().displayName || '') : '' }))).catch(() => {});
    });
  }, [missingNameIds]);
  const card = isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';
  const sub = isDarkMode ? 'text-slate-400' : 'text-slate-500';

  if (isGuest) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-24 px-6 text-center">
        <Lock size={44} className="text-slate-300 mb-4" />
        <p className="font-black mb-4">سجّل دخولك علشان تشوف رحلاتك وطلباتك</p>
        <button onClick={onLogin} className="bg-emerald-600 text-white font-black px-6 py-3 rounded-2xl">تسجيل الدخول</button>
      </div>
    );
  }

  const chats = myInbox || [];
  const isSupport = (c) => Boolean(c.isSupportChat || String(c.chatId).startsWith('support_'));
  const incoming = chats.filter(c => c.requestStatus === 'pending' && c.requestSenderId && c.requestSenderId !== user.uid);
  const sent = chats.filter(c => c.requestStatus === 'pending' && c.requestSenderId === user.uid);
  const active = chats.filter(c => ACTIVE.includes(c.requestStatus));
  const others = chats.filter(c => !incoming.includes(c) && !sent.includes(c) && !active.includes(c));

  const myOpen = (trips || []).filter(t => t && t.userId === user.uid && t.type === 'offer' && t.status !== 'completed' && t.status !== 'cancelled')
    .sort((a, b) => String(a.date + a.time).localeCompare(String(b.date + b.time)))[0];
  const joined = myOpen && Array.isArray(myOpen.joinedMembers) ? myOpen.joinedMembers.reduce((n, m) => n + (Number(m.seats) || 1), 0) : 0;

  const myReqs = (trips || []).filter(t => t && t.userId === user.uid && t.type === 'request' && t.status !== 'cancelled' && t.status !== 'completed')
    .sort((a, b) => String(a.date + a.time).localeCompare(String(b.date + b.time)));
  const cancelReq = async (t) => { setBusy('c' + t.id); try { await updateDoc(doc(db, APP_COLLECTION_NAME, t.id), { status: 'cancelled' }); } catch (e) { /* ignore */ } finally { setBusy(''); } };
  const act = async (chat, type) => {
    setBusy(chat.chatId + type);
    try { await handleTripAction(chat, type); } finally { setBusy(''); }
  };

  const Row = ({ chat, badge, badgeCls }) => (
    <button type="button" onClick={() => setActiveChat(chat)} className={`w-full rounded-2xl border p-3.5 flex items-center gap-3 text-right ${card}`}>
      <Avatar chat={chat} isSupport={isSupport(chat)} />
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-2">
          <span className="font-black truncate">{names[chat.otherPersonId] || chat.otherPersonName}</span>
          {badge && <span className={`text-[11px] font-black px-2 py-0.5 rounded-full ${badgeCls}`}>{badge}</span>}
        </span>
        {chat.tripInfo && !isSupport(chat) && <span className="block text-xs font-bold text-emerald-700 truncate">{chat.tripInfo}</span>}
        <span className={`block text-xs truncate ${sub}`}>{chat.lastMessage || '...'}</span>
      </span>
      <MessageCircle size={18} className="text-slate-400 shrink-0" />
    </button>
  );

  return (
    <div dir="rtl" className="flex-1 w-full max-w-md mx-auto px-4 pt-5 pb-48">
      <div className="flex items-center justify-between gap-3 mb-4">
        {onBack && <button type="button" aria-label="رجوع" onClick={onBack} className="w-11 h-11 rounded-2xl bg-white border border-slate-200 flex items-center justify-center shrink-0"><ChevronRight size={20} /></button>}
        <div className="flex-1 min-w-0 text-right">
          <h2 className="text-2xl font-black text-slate-900">{incoming.length > 0 ? 'طلبات الركاب' : 'رحلاتي'}</h2>
          <p className={`text-xs font-bold truncate ${sub}`}>{myOpen ? `رحلتك ${myOpen.time} · ${myOpen.from} ← ${myOpen.to}` : 'الطلبات والرحلات والمحادثات'}</p>
        </div>
        {incoming.length > 0 && <span className="px-3 py-1.5 rounded-full bg-rose-50 text-rose-600 text-sm font-black shrink-0">{incoming.length} جديدة</span>}
      </div>

      {onOpenGroups && (
        <button type="button" onClick={onOpenGroups} className={`w-full rounded-2xl border p-3 mb-4 flex items-center gap-3 text-right ${card}`}>
          <span className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0"><Users size={18} /></span>
          <span className="flex-1"><span className="block font-black text-sm">المجموعات</span><span className={`block text-xs font-bold ${sub}`}>رحلات الشغل والجامعة والكمبوند</span></span>
        </button>
      )}

      {myOpen && (
        <div className="rounded-3xl bg-[#0b2a22] text-white p-4 mb-4">
          <div className="flex items-center justify-between gap-3">
            <span className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0"><Car size={18} /></span>
            <span className="flex-1 min-w-0 text-right">
              <span className="block font-black truncate">{myOpen.from} ← {myOpen.to}</span>
              <span className="block text-xs text-slate-300 font-bold">{myOpen.time} · {Math.max(0, Number(myOpen.seats) || 0)} كراسي فاضية{myOpen.cost ? ` · ${myOpen.cost} ج.م للفرد` : ''}</span>
            </span>
          </div>
          <div className="flex gap-2 mt-3 text-xs font-black flex-wrap">
            <span className="px-3 py-1.5 rounded-full bg-white text-slate-900">{joined} مقبولين</span>
            <span className="px-3 py-1.5 rounded-full bg-white/10">{Math.max(0, Number(myOpen.seats) || 0)} كرسي فاضي</span>
          </div>
        </div>
      )}

      {myReqs.length > 0 && (
        <div className="mb-5">
          <p className="text-sm font-black mb-2 px-1">طلبات الرحلات اللي نشرتها ({myReqs.length})</p>
          <div className="space-y-2.5">
            {myReqs.map(t => {
              const offers = chats.filter(c => c.tripId === t.id && !isSupport(c) && !c.isGroup && c.requestStatus === 'pending');
              const driverOffers = offers.filter(c => c.requestSenderId && c.requestSenderId !== user.uid);
              return (
              <div key={t.id} className={`rounded-2xl border p-3.5 ${card}`}>
                <div className="flex items-center gap-3">
                  <span className="w-11 h-11 rounded-2xl bg-[#dcebe5] text-[#0b4f3c] flex items-center justify-center shrink-0"><Car size={18} /></span>
                  <span className="flex-1 min-w-0 text-right">
                    <span className="block font-black truncate">{t.from} ← {t.to}</span>
                    <span className={`block text-xs font-bold ${sub}`}>{fmtReqDate(t)}{t.cost ? ` · ${t.cost} ج.م` : ''}</span>
                    <span className={`block text-[11px] font-bold mt-0.5 ${sub}`}>{stageLabel(t)}{driverOffers.length > 0 ? ` · وصلك ${driverOffers.length} ${driverOffers.length === 1 ? 'عرض' : 'عروض'}` : ''}</span>
                  </span>
                  <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 shrink-0">مستني سواق</span>
                </div>
                {offers.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {offers.map(c => (
                      <div key={c.chatId} className={`rounded-xl border p-2.5 flex items-center gap-2 ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>
                        <span className="flex-1 min-w-0 text-right">
                          <span className="block text-xs font-black truncate">{names[c.otherPersonId] || c.otherPersonName || 'سواق'}</span>
                          {c.requestSenderId === user.uid
                            ? <span className={`block text-[11px] font-bold ${sub}`}>رديت بـ {c.proposedPrice} ج — مستني ردّه</span>
                            : <span className="block text-[11px] font-bold text-emerald-700">عرض عليك بـ {c.proposedPrice || t.cost} ج</span>}
                        </span>
                        {c.requestSenderId !== user.uid && (
                          <>
                            <button type="button" disabled={busy === c.chatId + 'accept'} onClick={() => act(c, 'accept')} className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-[11px] font-black disabled:opacity-50 flex items-center gap-1">{busy === c.chatId + 'accept' ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}قبول</button>
                            <button type="button" onClick={() => setActiveChat(c)} className={`h-8 px-3 rounded-lg text-[11px] font-black border ${isDarkMode ? 'border-slate-600 text-slate-200' : 'border-slate-300 text-slate-700'}`}>تفاوض</button>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <button type="button" disabled={busy === 'c' + t.id} onClick={() => cancelReq(t)} className="w-full mt-3 h-10 rounded-xl border border-slate-300 text-xs font-black text-slate-700 disabled:opacity-50">إلغاء الطلب</button>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {chats.length === 0 && myReqs.length === 0 && (
        <div className={`rounded-2xl border p-10 text-center ${card}`}>
          <Car size={40} className="mx-auto mb-3 text-slate-300" />
          <p className="font-black">لسه مفيش طلبات أو رحلات</p>
          <p className={`text-xs font-bold mt-1 ${sub}`}>لما حد يطلب رحلتك أو تطلب رحلة هتلاقيها هنا.</p>
        </div>
      )}

      {incoming.length > 0 && (
        <div className="space-y-3 mb-5">
          {incoming.map(chat => (
            <div key={chat.chatId} className={`rounded-3xl border p-4 shadow-sm ${card}`}>
              <button type="button" onClick={() => setPublicProfileUserId(chat.otherPersonId)} className="flex items-start gap-3 w-full text-right">
                <Avatar chat={chat} size="w-14 h-14" />
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-2 flex-wrap">
                    <span className="font-black text-lg truncate">{chat.requestSenderName || chat.otherPersonName}</span>
                    {(ratings[chat.otherPersonId]?.r >= 0 && ratings[chat.otherPersonId]) ? <span className="text-xs font-black text-amber-600">★ {ratings[chat.otherPersonId].r.toFixed(1)}</span> : null}
                    {(ratings[chat.otherPersonId]?.v ?? chat.otherPersonVerified) && <span className="inline-flex items-center gap-1 text-[11px] font-black bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full"><ShieldCheck size={11} /> موثق</span>}
                  </span>
                  <span className={`block text-sm font-bold mt-0.5 line-clamp-2 ${sub}`}>{chat.lastMessage}</span>
                  <span className={`flex items-center gap-1 text-[11px] mt-1 ${sub}`}><Clock size={11} />{formatShortSentTime(chat.requestSentAt)}</span>
                </span>
              </button>
              <div className="grid grid-cols-2 gap-3 mt-3">
                <button type="button" disabled={!!busy} onClick={() => act(chat, 'reject')} className="h-12 rounded-2xl bg-white border border-slate-300 font-black flex items-center justify-center gap-1.5 text-slate-900 disabled:opacity-50">
                  {busy === chat.chatId + 'reject' ? <Loader2 size={16} className="animate-spin" /> : null} رفض
                </button>
                <button type="button" disabled={!!busy} onClick={() => act(chat, 'accept')} className="h-12 rounded-2xl bg-[#0b6b52] text-white font-black flex items-center justify-center gap-1.5 disabled:opacity-50">
                  {busy === chat.chatId + 'accept' ? <Loader2 size={16} className="animate-spin" /> : null} قبول
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {active.length > 0 && (<><p className="text-sm font-black mb-2 px-1">رحلات جارية ومقبولة</p><div className="space-y-2.5 mb-5">{active.map(c => <Row key={c.chatId} chat={c} badge="مقبول" badgeCls="bg-emerald-50 text-emerald-700" />)}</div></>)}
      {sent.length > 0 && (<><p className="text-sm font-black mb-2 px-1">طلباتي المرسلة</p><div className="space-y-2.5 mb-5">{sent.map(c => <Row key={c.chatId} chat={c} badge="في الانتظار" badgeCls="bg-amber-50 text-amber-700" />)}</div></>)}
      {others.length > 0 && (<><p className="text-sm font-black mb-2 px-1">المحادثات</p><div className="space-y-2.5">{others.map(c => <Row key={c.chatId} chat={c} badge={isSupport(c) ? 'رسمي' : null} badgeCls="bg-emerald-600 text-white" />)}</div></>)}

      <div className="fixed bottom-24 inset-x-4 max-w-md mx-auto rounded-2xl px-4 py-3 bg-slate-100 text-xs font-bold flex items-center justify-between gap-2 text-slate-600">
        <span>لما تقبل، الشات بيفتح والرقم بيفضل مخفي عن الطرفين.</span><Lock size={14} className="shrink-0" />
      </div>
    </div>
  );
};

export default RequestsScreen;
