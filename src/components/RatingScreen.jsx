import React, { useState } from 'react';
import { doc, getDoc, updateDoc, setDoc, arrayUnion } from 'firebase/firestore';
import { Star, Loader2, CheckCircle2, X } from 'lucide-react';
import { db, USERS_COLLECTION } from '../firebase';

export const ratingKey = (c) => `${c?.tripId || 'general'}_${c?.completedCycleId || ''}`;
const LABELS = ['', 'سيئة', 'مش كويسة', 'عادية', 'كويسة', 'ممتازة'];
const TAGS_DRIVER = ['ملتزم بالمواعيد', 'سواقة آمنة', 'العربية نضيفة', 'محترم'];
const TAGS_RIDER = ['ملتزم بالمواعيد', 'محترم', 'سهل التعامل'];

// شاشة تقييم بعد نهاية الرحلة: تقييم حقيقي بيتسجل على بروفايل الطرف التاني (نفس منطق الشات القديم)
export default function RatingScreen({ chat, user, userData, isDriver, onDone, triggerToast }) {
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState([]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const name = (chat?.otherPersonName || '').split(' ')[0] || (isDriver ? 'الراكب' : 'السواق');
  const tagList = isDriver ? TAGS_RIDER : TAGS_DRIVER;

  const submit = async () => {
    if (!stars || busy || !chat?.otherPersonId || chat.otherPersonId === 'system') return;
    setBusy(true);
    try {
      const userRef = doc(db, USERS_COLLECTION, chat.otherPersonId);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const d = snap.data();
        const cnt = Number(d.ratingsCount) || 0;
        const rating = ((Number(d.rating) || 0) * cnt + stars) / (cnt + 1);
        const text = [tags.join('، '), comment.trim()].filter(Boolean).join(' · ');
        await updateDoc(userRef, {
          rating, ratingsCount: cnt + 1,
          reviews: arrayUnion({ id: `${user.uid}_${Date.now()}`, reviewerId: user.uid, reviewerName: userData?.name || 'مستخدم طريقنا', reviewerPhoto: userData?.photoURL || null, stars, comment: text, tripId: chat.tripId || '', tripRoute: chat.tripInfo || '', createdAt: Date.now() }),
        });
      }
      await setDoc(doc(db, `inbox_${user.uid}`, chat.chatId), { ratedTripKeys: arrayUnion(ratingKey(chat)) }, { merge: true });
      setSent(true);
      setTimeout(() => onDone && onDone(true), 1400);
    } catch (e) { triggerToast && triggerToast('حصل خطأ أثناء إرسال التقييم'); setBusy(false); }
  };

  return (
    <div dir="rtl" className="fixed inset-0 z-[600] bg-[#f6f8f7] flex flex-col">
      <div className="flex items-center justify-between px-4 pt-5">
        <button onClick={() => onDone && onDone(false)} aria-label="إغلاق" className="w-11 h-11 rounded-2xl bg-white border border-slate-200 flex items-center justify-center"><X size={18} /></button>
        <span className="text-xs font-black text-slate-500">الرحلة خلصت</span>
        <span className="w-11" />
      </div>
      <div className="flex-1 overflow-y-auto px-5 pt-6 pb-6 max-w-md w-full mx-auto">
        {sent ? (
          <div className="h-full flex flex-col items-center justify-center text-center">
            <CheckCircle2 size={56} className="text-emerald-600 mb-3" />
            <h2 className="text-2xl font-black text-slate-900">شكراً على تقييمك</h2>
            <p className="text-sm font-bold text-slate-500 mt-1">اتسجل على بروفايل {name}.</p>
          </div>
        ) : (<>
          <div className="text-center">
            <span className="w-20 h-20 rounded-3xl bg-[#dcebe5] text-[#0b4f3c] inline-flex items-center justify-center text-2xl font-black overflow-hidden">
              {chat?.otherPersonPhoto ? <img src={chat.otherPersonPhoto} alt="" className="w-full h-full object-cover" /> : (chat?.otherPersonName || 'م').split(' ').slice(0, 2).map(w => w.charAt(0)).join(' ')}
            </span>
            <h2 className="text-2xl font-black text-slate-900 mt-4">الحمد لله على السلامة</h2>
            <p className="text-sm font-bold text-slate-500 mt-1">قيّم رحلتك مع {name}</p>
            {chat?.tripInfo && <p className="text-xs font-bold text-slate-400 mt-1 truncate">{chat.tripInfo}</p>}
          </div>
          <div className="flex justify-center gap-2 mt-6" dir="ltr">
            {[1, 2, 3, 4, 5].map(n => (
              <button key={n} aria-label={`${n} نجوم`} onClick={() => setStars(n)} className="p-1 active:scale-90 transition-transform">
                <Star size={40} className={n <= stars ? 'text-amber-400 fill-amber-400' : 'text-slate-300'} />
              </button>
            ))}
          </div>
          <p className="text-center text-sm font-black text-slate-700 mt-2 h-5">{LABELS[stars]}</p>
          <div className="flex flex-wrap justify-center gap-2 mt-5">
            {tagList.map(t => (
              <button key={t} onClick={() => setTags(p => p.includes(t) ? p.filter(x => x !== t) : [...p, t])} className={`px-3.5 h-10 rounded-full text-xs font-black border ${tags.includes(t) ? 'bg-[#0b4f3c] text-white border-[#0b4f3c]' : 'bg-white text-slate-700 border-slate-200'}`}>{t}</button>
            ))}
          </div>
          <textarea value={comment} onChange={e => setComment(e.target.value)} rows={3} placeholder="اكتب رأيك (اختياري)" className="w-full mt-5 p-4 rounded-2xl bg-white border border-slate-200 text-sm font-bold outline-none focus:border-emerald-600 resize-none" />
        </>)}
      </div>
      {!sent && (
        <div className="px-5 pb-6 max-w-md w-full mx-auto">
          <button disabled={!stars || busy} onClick={submit} className="w-full h-14 rounded-2xl bg-[#0b4f3c] text-white font-black text-base disabled:opacity-40 flex items-center justify-center gap-2">{busy ? <Loader2 size={18} className="animate-spin" /> : 'ابعت التقييم'}</button>
          <button onClick={() => onDone && onDone(false)} className="w-full mt-2 text-center text-xs font-black text-slate-500 py-2">مش دلوقتي</button>
        </div>
      )}
    </div>
  );
}
