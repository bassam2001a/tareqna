import React, { useState, useEffect } from 'react';
import { Car, Plus, MapPin, Users, ArrowLeftRight, Radio, Loader2, Check, X } from 'lucide-react';
import TripCard from './TripCard';
import TrackingView from './TrackingView';
import { normalizeArabic } from '../App';

const ACTIVE = ['accepted', 'moving', 'arrived', 'in_progress_trip'];
const NEXT = {
  accepted: { type: 'start_moving', label: 'أنا في الطريق للراكب' },
  moving: { type: 'arrive', label: 'وصلت لنقطة الالتقاء' },
  arrived: { type: 'start_trip', label: 'ابدأ الرحلة' },
  in_progress_trip: { type: 'complete', label: 'إنهاء الرحلة' },
};
const STATUS = { accepted: 'تم القبول', moving: 'في الطريق للراكب', arrived: 'وصلت', in_progress_trip: 'الرحلة جارية' };

export default function DriverDashboard({ user, userData, isDarkMode, realTrips = [], myInbox = [], isAdmin, handleTripAction, openChatFromTrip, triggerToast, onOpenPublicProfile, onPost, onSwitchToRider, onOpenRequests, userAreas = [], onOpenChat, onAcceptRequest }) {
  const [busy, setBusy] = useState('');
  const [track, setTrack] = useState(null);
  // تحديث كل 15 ثانية + لما السواق يرفض كارت منبثق، عشان الطلب يتحول لكارت عادي بعد 5 دقايق أو رفضتين
  const [, setTick] = useState(0);
  useEffect(() => { const i = setInterval(() => setTick(n => n + 1), 15000); const f = () => setTick(n => n + 1); window.addEventListener('tq-rej', f); return () => { clearInterval(i); window.removeEventListener('tq-rej', f); }; }, []);
  const rejMap = (() => { try { return JSON.parse(localStorage.getItem('tq_req_rej') || '{}'); } catch (e) { return {}; } })();
  const card = isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';
  const sub = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const myRides = realTrips.filter(t => t.userId === user.uid && t.type === 'offer' && t.status !== 'completed' && t.status !== 'cancelled')
    .sort((a, b) => String((a.date || '') + (a.time || '')).localeCompare(String((b.date || '') + (b.time || ''))));
  const incoming = myInbox.filter(c => c.requestStatus === 'pending' && c.requestSenderId && c.requestSenderId !== user.uid && c.tripOwnerId === user.uid);
  const active = myInbox.filter(c => ACTIVE.includes(c.requestStatus) && c.tripOwnerId === user.uid && (c.tripType === 'offer' || c.tripType === 'delivery'));
  const tsOf = (t) => { try { return new Date(`${t.date}T${t.time || '00:00'}`).getTime(); } catch (e) { return 0; } };
  const am = (a, b) => { if (!a || !b) return false; const x = normalizeArabic(a), y = normalizeArabic(b); return x === y || x.includes(y) || y.includes(x); };
  const paxReqAll = realTrips.filter(t => t && t.type === 'request' && t.category === 'travel' && t.userId !== user.uid && t.status !== 'cancelled' && t.status !== 'completed' && tsOf(t) >= Date.now() - 30 * 60000 && !(t.createdAt && Date.now() - (t.createdAt.toMillis ? t.createdAt.toMillis() : Number(t.createdAt) || 0) < 5 * 60000 && !((rejMap[t.id]?.n || 0) >= 2)));
  const paxReqNear = userAreas.length ? paxReqAll.filter(t => userAreas.some(a => am(t.from, a) || am(t.to, a))) : paxReqAll;
  const paxReq = paxReqNear.slice().sort((a, b) => tsOf(a) - tsOf(b));
  const seatsTaken = myRides.reduce((n, t) => n + (Array.isArray(t.joinedMembers) ? t.joinedMembers.reduce((x, m) => x + (Number(m.seats) || 1), 0) : 0), 0);
  const first = (userData?.name || 'كابتن').split(' ')[0];

  const act = async (chat, type) => { setBusy(chat.chatId); try { await handleTripAction(chat, type); } finally { setBusy(''); } };
  const actReq = async (t) => { setBusy('req_' + t.id); try { await onAcceptRequest(t); } finally { setBusy(''); } };

  return (
    <div dir="rtl" className="flex-1 w-full max-w-md mx-auto px-4 pt-4 pb-40">
      {track && <TrackingView data={myInbox.find(c => c.chatId === track.chatId) || track} isActualDriver onClose={() => setTrack(null)} onAction={(t) => handleTripAction(myInbox.find(c => c.chatId === track.chatId) || track, t)} onChat={() => { const c = myInbox.find(x => x.chatId === track.chatId) || track; setTrack(null); onOpenChat && onOpenChat(c); }}
        onShare={() => { const t = `رحلتي: ${track.tripInfo || ''}`; navigator.share ? navigator.share({ text: t }).catch(() => {}) : triggerToast('المشاركة مش متاحة على المتصفح ده'); }} canCancel={false} />}

      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-2xl font-black">أهلاً يا كابتن {first}</h2>
          <p className={`text-xs font-bold ${sub}`}>وضع السواق شغال</p>
        </div>
        <button onClick={onSwitchToRider} className={`h-10 px-3 rounded-xl border text-xs font-black flex items-center gap-1.5 ${card}`}><ArrowLeftRight size={14} /> وضع الراكب</button>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4">
        {[{ n: myRides.length, l: 'رحلات منشورة' }, { n: incoming.length, l: 'طلبات جديدة', hot: incoming.length > 0 }, { n: seatsTaken, l: 'كراسي محجوزة' }].map(s => (
          <div key={s.l} className={`rounded-2xl border p-3 text-center ${card}`}>
            <div className={`text-2xl font-black ${s.hot ? 'text-rose-600' : 'text-emerald-700'}`}>{s.n}</div>
            <div className={`text-[11px] font-bold ${sub}`}>{s.l}</div>
          </div>
        ))}
      </div>



      {active.map(c => {
        const next = NEXT[c.requestStatus];
        return (
          <div key={c.chatId} className="rounded-2xl bg-slate-900 text-white p-4 mb-4">
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center"><Car size={18} /></span>
              <span className="flex-1 min-w-0">
                <span className="block font-black truncate">{c.otherPersonName}</span>
                <span className="block text-xs text-slate-300 font-bold truncate">{c.tripInfo}</span>
              </span>
              <span className="text-xs font-black px-2.5 py-1 rounded-full bg-emerald-500">{STATUS[c.requestStatus]}</span>
            </div>
            {['moving', 'arrived', 'in_progress_trip'].includes(c.requestStatus) && (
              <p className="text-xs font-bold text-emerald-300 mt-3 flex items-center gap-1.5"><Radio size={13} className="animate-pulse" /> موقعك بيتشارك مع الراكب لحد ما الرحلة تخلص (والتطبيق مفتوح)</p>
            )}
            <div className="grid grid-cols-3 gap-2 mt-3">
              <button disabled={busy === c.chatId} onClick={() => act(c, next.type)} className="col-span-2 h-11 rounded-xl bg-emerald-500 font-black text-sm flex items-center justify-center gap-1.5 disabled:opacity-50">{busy === c.chatId ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}{next.label}</button>
              <button onClick={() => setTrack(c)} className="h-11 rounded-xl bg-white/10 font-black text-sm flex items-center justify-center gap-1"><MapPin size={14} /> الخريطة</button>
            </div>
            <button onClick={() => onOpenChat(c)} className="w-full mt-2 h-10 rounded-xl bg-white/10 text-xs font-black">محادثة الراكب</button>
          </div>
        );
      })}

      {incoming.length > 0 && (
        <div className={`rounded-2xl border p-4 mb-4 ${card}`}>
          <div className="flex items-center justify-between mb-3">
            <span className="font-black">طلبات الركاب ({incoming.length})</span>
            <button onClick={onOpenRequests} className="text-xs font-black text-emerald-700">عرض الكل</button>
          </div>
          {incoming.slice(0, 2).map(c => (
            <div key={c.chatId} className="flex items-center gap-2 py-2 border-t first:border-t-0 border-slate-100">
              <span className="flex-1 min-w-0"><span className="block font-black text-sm truncate">{c.requestSenderName || c.otherPersonName}</span><span className={`block text-xs truncate ${sub}`}>{c.tripInfo}</span></span>
              <button disabled={busy === c.chatId} onClick={() => act(c, 'reject')} className="w-10 h-10 rounded-xl border border-slate-300 flex items-center justify-center"><X size={16} /></button>
              <button disabled={busy === c.chatId} onClick={() => act(c, 'accept')} className="h-10 px-4 rounded-xl bg-emerald-600 text-white font-black text-sm">قبول</button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between mb-2 px-1">
        <p className="text-sm font-black">ركاب محتاجين رحلة ({paxReq.length})</p>
        <span className={`text-[11px] font-bold ${sub}`}>{userAreas.length ? userAreas.slice(0, 2).join('، ') : 'كل المناطق'}</span>
      </div>
      {paxReq.length === 0 ? (
        <div className={`rounded-2xl border p-5 text-center mb-5 ${card}`}><p className="font-black text-sm">مفيش طلبات ركاب في منطقتك دلوقتي</p><p className={`text-xs font-bold mt-1 ${sub}`}>أول ما راكب يطلب رحلة هتظهرله هنا.</p></div>
      ) : (
        <div className="space-y-3 mb-5">
          {paxReq.slice(0, 6).map(t => {
            // لو فيه شات مفتوح على الطلب والراكب ردّ بسعر، نعرض السعر الجديد وزرار قبول على الكارت نفسه
            const counter = myInbox.find(c => c.tripId === t.id && c.requestStatus === 'pending' && Number(c.proposedPrice) > 0 && c.requestSenderId && c.requestSenderId !== user.uid);
            return (
              <TripCard
                key={t.id} trip={t} user={user} isAdmin={isAdmin} isDarkMode={isDarkMode}
                openChatFromTrip={openChatFromTrip} triggerToast={triggerToast} onOpenPublicProfile={onOpenPublicProfile}
                counterOffer={counter} counterBusy={busy === counter?.chatId}
                onAcceptCounter={counter ? (c) => act(c, 'accept') : null}
                onOpenCounterChat={counter ? () => openChatFromTrip(t) : null}
                onAcceptRequest={!counter && onAcceptRequest ? () => actReq(t) : null} acceptBusy={busy === 'req_' + t.id}
              />
            );
          })}
        </div>
      )}

      <p className="text-sm font-black mb-2 px-1">رحلاتي المنشورة ({myRides.length})</p>
      {myRides.length === 0 ? (
        <div className={`rounded-2xl border p-8 text-center ${card}`}><Users className="mx-auto mb-2 text-slate-300" size={34} /><p className="font-black text-sm">لسه ما نشرتش رحلات</p><p className={`text-xs font-bold mt-1 ${sub}`}>انشر أول رحلة والركاب هيبعتولك طلبات.</p></div>
      ) : (
        <div className="space-y-3">
          {myRides.map(t => <TripCard key={t.id} trip={t} user={user} isAdmin={isAdmin} isDarkMode={isDarkMode} openChatFromTrip={openChatFromTrip} triggerToast={triggerToast} onOpenPublicProfile={onOpenPublicProfile} />)}
        </div>
      )}
    </div>
  );
}
