import { doc, setDoc } from 'firebase/firestore';
import { db, auth, APP_COLLECTION_NAME, USERS_COLLECTION } from '../firebase';
import { getDoc } from 'firebase/firestore';
import { resolvePlace } from '../components/TripRouteMap';

// بينشئ لينك تتبع عام للرحلة (من غير تسجيل). الرابط بيحتوي توكن عشوائي طويل، ومدته 8 ساعات.
export const createShareLink = async (data) => {
  const uid = auth.currentUser && auth.currentUser.uid;
  if (!uid || !data || !data.tripId || data.tripId === 'system') return null;
  const snap = await getDoc(doc(db, APP_COLLECTION_NAME, data.tripId));
  const tr = snap.exists() ? snap.data() : null;
  if (!tr) return null;
  const [a, b] = await Promise.all([resolvePlace(tr.from, tr.fromDetails), resolvePlace(tr.to, tr.toDetails)]).catch(() => [null, null]);
  let firstName = '';
  try { const us = await getDoc(doc(db, USERS_COLLECTION, uid)); const u = us.exists() ? us.data() : {}; firstName = String(u.name || u.displayName || u.fullName || '').split(' ')[0]; } catch (e) { /* ignore */ }
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const token = Array.from(bytes).map(x => x.toString(36).padStart(2, '0')).join('').slice(0, 28);
  const payload = { ownerUid: uid, tripId: data.tripId, from: tr.from || '', to: tr.to || '', name: firstName || '', createdAt: Date.now(), expiresAt: Date.now() + 8 * 3600e3 };
  if (a && b) Object.assign(payload, { fromLat: a[0], fromLng: a[1], toLat: b[0], toLng: b[1] });
  await setDoc(doc(db, 'tareqna_share', token), payload);
  return `${window.location.origin}/?t=${token}`;
};
