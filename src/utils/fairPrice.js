import { resolvePlace } from '../components/TripRouteMap';

// تقدير تكلفة الكيلو (بنزين + استهلاك) بالجنيه. رقم تقديري واحد معدّل من هنا لو سعر البنزين اتغير.
export const COST_PER_KM = 2.2;
const MIN_FARE = 10;
const round5 = (n) => Math.max(MIN_FARE, Math.round(n / 5) * 5);

// السعر العادل للكرسي: تكلفة الرحلة كلها متقسمة على كل اللي في العربية (الركاب + السواق)
export const fairSeatPrice = (distanceKm, freeSeats) => {
  const d = Number(distanceKm); if (!Number.isFinite(d) || d <= 0) return null;
  const people = Math.max(1, Number(freeSeats) || 1) + 1;
  const total = d * COST_PER_KM;
  const fair = round5(total / people);
  return { fair, low: round5(fair * 0.85 - 2.4), high: round5(fair * 1.15 + 2.4), total: Math.round(total), people, km: Math.round(d) };
};

// حكم على سعر السواق مقارنة بالسعر العادل
export const judgePrice = (price, f) => {
  const p = Number(price); if (!f || !(p > 0)) return null;
  if (p < f.low) return { tone: 'low', text: `أقل من المتوقع بحوالي ${f.fair - p} ج` };
  if (p > f.high) return { tone: 'high', text: `أعلى من المتوقع بحوالي ${p - f.fair} ج` };
  return { tone: 'ok', text: 'سعر عادل' };
};

const cache = {};
// مسافة الطريق بالكيلومتر بين مكانين (OSRM، وتقدير مباشر لو فشل)
export const roadKm = async (from, fromDetails, to, toDetails) => {
  const k = [from, fromDetails, to, toDetails].join('|'); if (cache[k]) return cache[k];
  const [a, b] = await Promise.all([resolvePlace(from, fromDetails), resolvePlace(to, toDetails)]);
  if (!a || !b) return null;
  let km = null;
  try {
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=false`);
    const j = await r.json(); const d = j?.routes?.[0]?.distance; if (d) km = d / 1000;
  } catch (e) { /* fallback below */ }
  if (km == null) {
    const R = 6371, rad = (x) => x * Math.PI / 180;
    const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
    km = 1.3 * 2 * R * Math.asin(Math.sqrt(h));
  }
  cache[k] = km; return km;
};
