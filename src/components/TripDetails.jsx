import { useState } from 'react';
import TripRouteMap, { fmtDuration } from './TripRouteMap';
import { ChevronRight, ShieldCheck, Star, Car, Lock, MessageCircle, MapPin, Share2, Package } from 'lucide-react';
import { formatTripDateTime, getSeatsText } from '../utils/helpers';
import { fairSeatPrice, judgePrice } from '../utils/fairPrice';

const fmtT = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); if (Number.isNaN(h)) return hhmm; return `${h % 12 === 0 ? 12 : h % 12}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`; };
const TripDetails = ({ trip, isDarkMode, isOwner, liveRating, liveVerified, liveCarModel, liveCarColor, onClose, onRequest, onOpenProfile, onShare }) => {
  const [info, setInfo] = useState(null);
  if (!trip) return null;
  const price = trip.cost || trip.price || trip.fare || null;
  const isParcel = trip.category === 'parcel';
  const fair = (!isParcel && info) ? fairSeatPrice(info.distanceKm, trip.seats) : null;
  const verdict = fair ? judgePrice(price, fair) : null;
  const closed = trip.status === 'completed' || trip.status === 'full';
  const card = isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';
  const sub = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const initials = (trip.userName || 'م').split(' ').slice(0, 2).map(w => w.charAt(0)).join(' ');
  const routeAreas = Array.isArray(trip.routeAreas) ? trip.routeAreas : [];
  return (
    <div dir="rtl" className={`fixed inset-0 z-[300] flex flex-col ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'}`} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        <button type="button" onClick={onClose} aria-label="رجوع" className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${card}`}><ChevronRight size={20} /></button>
        <div className="min-w-0 flex-1 text-right">
          <h2 className="text-2xl font-black">تفاصيل الرحلة</h2>
          <p className={`text-xs font-bold truncate ${sub}`}>{trip.userName?.split(' ').slice(0, 2).join(' ')} · {formatTripDateTime(trip.date, trip.time)}</p>
        </div>
        <button type="button" onClick={onShare} aria-label="مشاركة" className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${card}`}><Share2 size={17} /></button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-3 [&::-webkit-scrollbar]:hidden">
        <TripRouteMap trip={trip} isDarkMode={isDarkMode} onInfo={setInfo} />
        <div className={`rounded-3xl border p-4 ${card}`}>
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0"><MapPin size={17} /></span>
            <div className="flex-1 min-w-0"><p className={`text-[11px] font-bold ${sub}`}>الانطلاق</p><p className="text-lg font-black truncate">{trip.from}{trip.time ? ` · ${fmtT(trip.time)}` : ''}</p>{trip.fromDetails && <p className={`text-xs ${sub}`}>{trip.fromDetails}</p>}</div>
          </div>
          <div className={`border-t my-3 mr-[52px] ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`} />
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0"><MapPin size={17} /></span>
            <div className="flex-1 min-w-0"><p className={`text-[11px] font-bold ${sub}`}>الوصول</p><p className="text-lg font-black truncate">{trip.to}{info?.eta ? ` · ${info.eta}` : ''}</p>{trip.toDetails && <p className={`text-xs ${sub}`}>{trip.toDetails}</p>}</div>
            {info && <span className={`text-xs font-black shrink-0 ${sub}`}>{fmtDuration(info.durationMin)} · {Math.round(info.distanceKm)} كم</span>}
          </div>
          {routeAreas.length > 0 && <p className={`text-xs font-bold mt-3 pt-3 border-t border-dashed ${isDarkMode ? 'border-slate-700' : 'border-slate-200'} ${sub}`}>يمر بـ: {routeAreas.join(' • ')}</p>}
        </div>

        <div className={`w-full rounded-3xl border p-4 flex items-center gap-3 text-right ${card}`}><button type="button" onClick={onOpenProfile} className="flex items-center gap-3 flex-1 min-w-0 text-right">
          {trip.userPhoto ? <img src={trip.userPhoto} alt="" className="w-14 h-14 rounded-2xl object-cover" /> : <span className="w-[60px] h-[60px] rounded-2xl bg-[#dcebe5] text-[#0b4f3c] flex items-center justify-center font-black text-xl">{initials}</span>}
          <span className="flex-1 min-w-0">
            <span className="flex items-center gap-2 flex-wrap">
              <span className="text-lg font-black">{trip.userName?.split(' ').slice(0, 2).join(' ')}</span>
              {liveVerified ? <span className="inline-flex items-center gap-0.5 text-[11px] font-black px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700"><ShieldCheck size={11} /> موثّق</span> : <span className="inline-flex items-center gap-0.5 text-[11px] font-black px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500">غير موثق</span>}
            </span>
            <span className={`flex items-center gap-1 text-xs font-bold mt-1 ${sub}`}><Star size={12} className="fill-amber-400 text-amber-400" />{liveRating > 0 ? liveRating.toFixed(1) : 'جديد'}</span>
          </span>
        </button>{!isOwner && !closed && <button type="button" onClick={onRequest} aria-label="محادثة" className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${isDarkMode ? 'border-slate-700' : 'border-slate-200 bg-white'}`}><MessageCircle size={18} /></button>}</div>

        <div className={`rounded-2xl border p-4 flex items-center justify-between ${card}`}>
          <span className="flex items-center gap-3 min-w-0">
            <span className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">{isParcel ? <Package size={20} /> : <Car size={20} />}</span>
            <span className="min-w-0">
              <span className="block font-black truncate">{liveCarModel ? `${liveCarModel}${liveCarColor ? ` · ${liveCarColor}` : ''}` : 'بيانات السيارة لم تضف بعد'}</span>
            </span>
          </span>
          <span className="text-xs font-black px-3 py-1.5 rounded-full bg-[#dcebe5] text-[#0b4f3c] flex items-center gap-1">{(!isParcel && Number(trip.seats) > 0) ? `${trip.seats} ${Number(trip.seats) === 1 ? 'كرسي' : 'كراسي'}` : getSeatsText(trip.seats, trip.category)}</span>
        </div>

        {price && !isParcel && (
          <div className={`rounded-2xl border p-4 ${card}`}>
            <p className={`text-[11px] font-bold ${sub} mb-2`}>تقسيمة الرحلة</p>
            <div className="flex items-center justify-between gap-2 text-sm font-black flex-wrap">
              <span>الكرسي: {price} ج</span>
              {Number(trip.seats) > 1 && <span>الكراسي الفاضية: {trip.seats}</span>}
              {Number(trip.seats) > 1 && <span className="text-emerald-700 dark:text-emerald-400">لو اكتملت: {Number(price) * Number(trip.seats)} ج</span>}
            </div>
            <p className={`text-[11px] font-bold mt-2 ${sub}`}>السواق بيحدد سعر الكرسي، والتطبيق بيحسب نصيب كل راكب على عدد كراسيه.</p>
          </div>
        )}

        {fair && (
          <div className={`rounded-2xl border p-4 ${card}`}>
            <p className={`text-[11px] font-bold ${sub} mb-2`}>تقسيم تكلفة المشوار</p>
            <div className="flex items-center justify-between gap-2">
              <span className="text-lg font-black">{fair.fair} ج للكرسي</span>
              {verdict && <span className={`text-xs font-black px-3 py-1.5 rounded-full ${verdict.tone === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{verdict.text}</span>}
            </div>
            <p className={`text-[11px] font-bold mt-2 leading-relaxed ${sub}`}>المشوار حوالي {fair.km} كم، تكلفته التقريبية {fair.total} ج (بنزين واستهلاك) على {fair.people} أفراد بالسواق. المعقول من {fair.low} لـ {fair.high} ج. ده تقدير للمساعدة، والاتفاق النهائي بينك وبين السواق.</p>
          </div>
        )}

        {trip.recurring && (
          <div className="rounded-2xl px-3.5 py-3 bg-indigo-50/70 text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300 text-xs font-bold flex items-center justify-between gap-2">
            <span>رحلة ثابتة بتتكرر أسبوعيًا في نفس الموعد.</span>
          </div>
        )}

        <div className="rounded-2xl px-3.5 py-3 bg-emerald-50/60 text-emerald-800 text-xs font-bold flex items-center justify-between gap-2">
          <span>الرقم والاسم الكامل يظهروا بعد قبول الطلب. الدفع كاش للسواق.</span>
          <Lock size={15} className="shrink-0" />
        </div>

        {trip.notes && (
          <div className={`rounded-2xl border p-4 ${card}`}>
            <p className={`text-[11px] font-bold ${sub}`}>ملاحظة {isParcel ? 'المسافر' : 'السواق'}</p>
            <p className="font-bold mt-1 leading-relaxed">{trip.notes}</p>
          </div>
        )}
      </div>

      <div className={`absolute bottom-0 inset-x-0 p-4 flex items-center gap-4 ${isDarkMode ? 'bg-slate-950' : 'bg-slate-50'}`}>
        <div className="text-center shrink-0">
          <div className="leading-none"><span className="text-3xl font-black">{price || '-'}</span>{price && <span className="text-xs font-bold text-slate-500"> ج.م</span>}</div>
          <div className={`text-[11px] font-bold mt-1 ${sub}`}>{isParcel ? 'للطرد' : 'للراكب'}</div>
        </div>
        {isOwner ? (
          <div className="flex-1 h-12 rounded-2xl bg-slate-100 text-slate-500 font-black flex items-center justify-center">ده إعلانك</div>
        ) : closed ? (
          <div className="flex-1 h-12 rounded-2xl bg-slate-100 text-slate-500 font-black flex items-center justify-center">{trip.status === 'full' ? 'اكتمل العدد' : 'رحلة مكتملة'}</div>
        ) : (
          <button type="button" onClick={onRequest} className="flex-1 h-12 rounded-2xl bg-[#0b6b52] text-white font-black text-lg shadow-md active:scale-[0.98] transition-transform">{isParcel ? 'اطلب توصيل' : 'اطلب مقعد'}</button>
        )}
      </div>
    </div>
  );
};

export default TripDetails;
