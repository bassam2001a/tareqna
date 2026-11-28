import React, { useState } from 'react';
import TripRouteMap, { fmtDuration } from './TripRouteMap';
import { X, ShieldCheck, Star, Car, Users, Lock, MapPin, Clock, Share2, Package } from 'lucide-react';
import { formatTripDateTime, getSeatsText } from '../utils/helpers';

const TripDetails = ({ trip, isDarkMode, isOwner, liveRating, liveVerified, liveCarModel, liveCarColor, onClose, onRequest, onOpenProfile, onShare }) => {
  const [info, setInfo] = useState(null);
  if (!trip) return null;
  const price = trip.cost || trip.price || trip.fare || null;
  const isParcel = trip.category === 'parcel';
  const closed = trip.status === 'completed' || trip.status === 'full';
  const card = isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';
  const sub = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const initials = (trip.userName || 'م').split(' ').slice(0, 2).map(w => w.charAt(0)).join(' ');
  const routeAreas = Array.isArray(trip.routeAreas) ? trip.routeAreas : [];
  return (
    <div dir="rtl" className={`fixed inset-0 z-[300] flex flex-col ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'}`} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between px-4 pt-4 pb-3">
        <div className="min-w-0">
          <h2 className="text-xl font-black">تفاصيل الرحلة</h2>
          <p className={`text-xs font-bold truncate ${sub}`}>{trip.userName?.split(' ').slice(0, 2).join(' ')} · {formatTripDateTime(trip.date, trip.time)}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onShare} aria-label="مشاركة" className={`w-10 h-10 rounded-xl border flex items-center justify-center ${card}`}><Share2 size={17} /></button>
          <button type="button" onClick={onClose} aria-label="رجوع" className={`w-10 h-10 rounded-xl border flex items-center justify-center ${card}`}><X size={18} /></button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-32 space-y-3 [&::-webkit-scrollbar]:hidden">
        <TripRouteMap trip={trip} isDarkMode={isDarkMode} onInfo={setInfo} />
        <div className={`rounded-2xl border p-4 ${card}`}>
          <div className="flex gap-3">
            <div className="flex flex-col items-center pt-1">
              <span className="w-3.5 h-3.5 rounded-full border-[3px] border-emerald-600" />
              <span className="flex-1 w-0.5 bg-emerald-200 my-1 min-h-[34px]" />
              <span className="w-3.5 h-3.5 rounded-full bg-orange-500" />
            </div>
            <div className="flex-1 min-w-0 space-y-4">
              <div>
                <p className={`text-[11px] font-bold ${sub}`}>الانطلاق</p>
                <p className="text-lg font-black truncate">{trip.from}{trip.time ? ` · ${trip.time}` : ''}</p>
                {trip.fromDetails && <p className={`text-xs ${sub}`}>{trip.fromDetails}</p>}
              </div>
              <div>
                <p className={`text-[11px] font-bold ${sub}`}>الوصول</p>
                <p className="text-lg font-black truncate">{trip.to}</p>
                {trip.toDetails && <p className={`text-xs ${sub}`}>{trip.toDetails}</p>}
              </div>
            </div>
          </div>
          {info && (
            <div className={`mt-3 pt-3 border-t flex items-center justify-between text-sm font-black ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>
              <span>المدة المتوقعة: {fmtDuration(info.durationMin)} · {Math.round(info.distanceKm)} كم</span>
              {info.eta && <span className="text-emerald-700">وصول تقريبي {info.eta}</span>}
            </div>
          )}
          {routeAreas.length > 0 && <p className={`text-xs font-bold mt-3 pt-3 border-t border-dashed ${isDarkMode ? 'border-slate-700' : 'border-slate-200'} ${sub}`}>يمر بـ: {routeAreas.join(' • ')}</p>}
        </div>

        <button type="button" onClick={onOpenProfile} className={`w-full rounded-2xl border p-4 flex items-center gap-3 text-right ${card}`}>
          {trip.userPhoto ? <img src={trip.userPhoto} alt="" className="w-14 h-14 rounded-2xl object-cover" /> : <span className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-black text-lg">{initials}</span>}
          <span className="flex-1 min-w-0">
            <span className="flex items-center gap-2 flex-wrap">
              <span className="text-lg font-black">{trip.userName?.split(' ').slice(0, 2).join(' ')}</span>
              {liveVerified && <span className="inline-flex items-center gap-0.5 text-[11px] font-black px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700"><ShieldCheck size={11} /> موثّق</span>}
            </span>
            <span className={`flex items-center gap-1 text-xs font-bold mt-1 ${sub}`}><Star size={12} className="fill-amber-400 text-amber-400" />{liveRating > 0 ? liveRating.toFixed(1) : 'جديد'}</span>
          </span>
        </button>

        <div className={`rounded-2xl border p-4 flex items-center justify-between ${card}`}>
          <span className="flex items-center gap-3 min-w-0">
            <span className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">{isParcel ? <Package size={20} /> : <Car size={20} />}</span>
            <span className="min-w-0">
              <span className="block font-black truncate">{liveCarModel ? `${liveCarModel}${liveCarColor ? ` · ${liveCarColor}` : ''}` : 'بيانات السيارة لم تضف بعد'}</span>
            </span>
          </span>
          <span className="text-xs font-black px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 flex items-center gap-1"><Users size={13} />{getSeatsText(trip.seats, trip.category)}</span>
        </div>

        <div className="rounded-2xl p-3.5 bg-emerald-50 text-emerald-800 text-xs font-bold flex items-start gap-2">
          <Lock size={15} className="shrink-0 mt-0.5" />
          <span>الشات داخل التطبيق فقط. الرقم والاسم الكامل مش بيظهروا لحد.</span>
        </div>

        {trip.notes && (
          <div className={`rounded-2xl border p-4 ${card}`}>
            <p className={`text-[11px] font-bold ${sub}`}>ملاحظة {isParcel ? 'المسافر' : 'السواق'}</p>
            <p className="font-bold mt-1 leading-relaxed">{trip.notes}</p>
          </div>
        )}
      </div>

      <div className={`absolute bottom-0 inset-x-0 p-4 border-t flex items-center gap-4 ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
        <div className="text-center shrink-0">
          <div className="leading-none"><span className="text-3xl font-black">{price || '-'}</span>{price && <span className="text-xs font-bold text-slate-500"> ج.م</span>}</div>
          <div className={`text-[11px] font-bold mt-1 ${sub}`}>{isParcel ? 'للطرد' : 'للراكب'}</div>
        </div>
        {isOwner ? (
          <div className="flex-1 h-12 rounded-2xl bg-slate-100 text-slate-500 font-black flex items-center justify-center">ده إعلانك</div>
        ) : closed ? (
          <div className="flex-1 h-12 rounded-2xl bg-slate-100 text-slate-500 font-black flex items-center justify-center">{trip.status === 'full' ? 'اكتمل العدد' : 'رحلة مكتملة'}</div>
        ) : (
          <button type="button" onClick={onRequest} className="flex-1 h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-base active:scale-[0.98] transition-transform">{isParcel ? 'اطلب توصيل' : 'اطلب مقعد'}</button>
        )}
      </div>
    </div>
  );
};

export default TripDetails;
