import React, { useState } from 'react';
import { Car, Lock, Clock, MessageCircle, Check, X, Loader2, Users } from 'lucide-react';

const ACTIVE = ['accepted', 'moving', 'arrived', 'in_progress_trip'];

const Avatar = ({ chat, size = 'w-12 h-12', isSupport }) => (
  chat?.otherPersonPhoto
    ? <img src={chat.otherPersonPhoto} alt="" className={`${size} rounded-2xl object-cover shrink-0`} />
    : <span className={`${size} rounded-2xl flex items-center justify-center font-black shrink-0 ${isSupport ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700'}`}>
        {isSupport ? 'ط' : (chat?.otherPersonName || 'م').split(' ').slice(0, 2).map(w => w.charAt(0)).join(' ')}
      </span>
);

const RequestsScreen = ({ onOpenGroups, trips = [], myInbox, user, isDarkMode, isGuest, handleTripAction, setActiveChat, setPublicProfileUserId, formatShortSentTime, onLogin }) => {
  const [busy, setBusy] = useState('');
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

  const act = async (chat, type) => {
    setBusy(chat.chatId + type);
    try { await handleTripAction(chat, type); } finally { setBusy(''); }
  };

  const Row = ({ chat, badge, badgeCls }) => (
    <button type="button" onClick={() => setActiveChat(chat)} className={`w-full rounded-2xl border p-3.5 flex items-center gap-3 text-right ${card}`}>
      <Avatar chat={chat} isSupport={isSupport(chat)} />
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-2">
          <span className="font-black truncate">{chat.otherPersonName}</span>
          {badge && <span className={`text-[11px] font-black px-2 py-0.5 rounded-full ${badgeCls}`}>{badge}</span>}
        </span>
        {chat.tripInfo && !isSupport(chat) && <span className="block text-xs font-bold text-emerald-700 truncate">{chat.tripInfo}</span>}
        <span className={`block text-xs truncate ${sub}`}>{chat.lastMessage || '...'}</span>
      </span>
      <MessageCircle size={18} className="text-slate-400 shrink-0" />
    </button>
  );

  return (
    <div dir="rtl" className="flex-1 w-full max-w-md mx-auto px-4 pt-5 pb-40">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-2xl font-black">{incoming.length > 0 ? 'طلبات الركاب' : 'رحلاتي'}</h2>
          <p className={`text-xs font-bold ${sub}`}>الطلبات والرحلات والمحادثات</p>
        </div>
        {incoming.length > 0 && <span className="px-3 py-1.5 rounded-full bg-rose-50 text-rose-600 text-sm font-black">{incoming.length} جديد</span>}
      </div>

      {onOpenGroups && (
        <button type="button" onClick={onOpenGroups} className={`w-full rounded-2xl border p-3 mb-4 flex items-center gap-3 text-right ${card}`}>
          <span className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0"><Users size={18} /></span>
          <span className="flex-1"><span className="block font-black text-sm">المجموعات</span><span className={`block text-xs font-bold ${sub}`}>رحلات الشغل والجامعة والكمبوند</span></span>
        </button>
      )}

      {myOpen && (
        <div className="rounded-2xl bg-slate-900 text-white p-4 mb-4">
          <div className="flex items-center justify-between gap-3">
            <span className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0"><Car size={18} /></span>
            <span className="flex-1 min-w-0 text-right">
              <span className="block font-black truncate">{myOpen.from} ← {myOpen.to}</span>
              <span className="block text-xs text-slate-300 font-bold">{myOpen.time} · {myOpen.date}{myOpen.cost ? ` · ${myOpen.cost} ج.م للفرد` : ''}</span>
            </span>
          </div>
          <div className="flex gap-2 mt-3 text-xs font-black flex-wrap">
            <span className="px-3 py-1.5 rounded-full bg-emerald-500 text-white">{joined} مقبولين</span>
            <span className="px-3 py-1.5 rounded-full bg-white/10">{Math.max(0, Number(myOpen.seats) || 0)} كرسي فاضي</span>
          </div>
        </div>
      )}

      {chats.length === 0 && (
        <div className={`rounded-2xl border p-10 text-center ${card}`}>
          <Car size={40} className="mx-auto mb-3 text-slate-300" />
          <p className="font-black">لسه مفيش طلبات أو رحلات</p>
          <p className={`text-xs font-bold mt-1 ${sub}`}>لما حد يطلب رحلتك أو تطلب رحلة هتلاقيها هنا.</p>
        </div>
      )}

      {incoming.length > 0 && (
        <div className="space-y-3 mb-5">
          {incoming.map(chat => (
            <div key={chat.chatId} className={`rounded-2xl border p-3.5 ${card}`}>
              <button type="button" onClick={() => setPublicProfileUserId(chat.otherPersonId)} className="flex items-center gap-3 w-full text-right">
                <Avatar chat={chat} />
                <span className="flex-1 min-w-0">
                  <span className="block font-black text-lg truncate">{chat.requestSenderName || chat.otherPersonName}</span>
                  {chat.tripInfo && <span className="block text-xs font-bold text-emerald-700 truncate">{chat.tripInfo}</span>}
                  <span className={`flex items-center gap-1 text-xs ${sub}`}><Clock size={11} />{formatShortSentTime(chat.requestSentAt)}</span>
                </span>
              </button>
              <p className={`text-sm font-bold mt-2 line-clamp-2 ${sub}`}>{chat.lastMessage}</p>
              <div className="grid grid-cols-2 gap-2 mt-3">
                <button type="button" disabled={!!busy} onClick={() => act(chat, 'reject')} className="h-11 rounded-xl border border-slate-300 font-black flex items-center justify-center gap-1.5 text-slate-700 disabled:opacity-50">
                  {busy === chat.chatId + 'reject' ? <Loader2 size={16} className="animate-spin" /> : <X size={16} />} رفض
                </button>
                <button type="button" disabled={!!busy} onClick={() => act(chat, 'accept')} className="h-11 rounded-xl bg-emerald-600 text-white font-black flex items-center justify-center gap-1.5 disabled:opacity-50">
                  {busy === chat.chatId + 'accept' ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} قبول
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {active.length > 0 && (<><p className="text-sm font-black mb-2 px-1">رحلات جارية ومقبولة</p><div className="space-y-2.5 mb-5">{active.map(c => <Row key={c.chatId} chat={c} badge="مقبول" badgeCls="bg-emerald-50 text-emerald-700" />)}</div></>)}
      {sent.length > 0 && (<><p className="text-sm font-black mb-2 px-1">طلباتي المرسلة</p><div className="space-y-2.5 mb-5">{sent.map(c => <Row key={c.chatId} chat={c} badge="في الانتظار" badgeCls="bg-amber-50 text-amber-700" />)}</div></>)}
      {others.length > 0 && (<><p className="text-sm font-black mb-2 px-1">المحادثات</p><div className="space-y-2.5">{others.map(c => <Row key={c.chatId} chat={c} badge={isSupport(c) ? 'رسمي' : null} badgeCls="bg-emerald-600 text-white" />)}</div></>)}

      <div className="rounded-2xl p-3 bg-slate-100 dark:bg-slate-800 text-xs font-bold flex items-center gap-2 mt-5 text-slate-600 dark:text-slate-300">
        <Lock size={14} className="shrink-0" /> لما تقبل، الشات بيفتح والرقم بيفضل مخفي عن الطرفين.
      </div>
    </div>
  );
};

export default RequestsScreen;
