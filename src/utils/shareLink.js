import { doc, setDoc, getDoc, deleteDoc, onSnapshot, updateDoc } from 'firebase/firestore';
import { db, auth, APP_COLLECTION_NAME, USERS_COLLECTION, LIVE_COLLECTION } from '../firebase';
import { resolvePlace } from '../components/TripRouteMap';

const TTL = 8 * 3600e3;
const LS = 'tareqna_share_relays';
const relays = {}; // token -> stop()
const readLs = () => { try { return JSON.parse(localStorage.getItem(LS) || '[]'); } catch (e) { return []; } };
const writeLs = (a) => { try { localStorage.setItem(LS, JSON.stringify(a.slice(-10))); } catch (e) { /* ignore */ } };
const dropLs = (token) => writeLs(readLs().filter(x => x.token !== token));

// بيوقف الترحيل ويمسح موقع الرابط (الصلاحية بتنتهي من السيرفر برضه: وقت / إلغاء المالك / انتهاء الرحلة)
const endRelay = async (token, revoke) => {
  if (relays[token]) { relays[token](); delete relays[token]; }
  dropLs(token);
  if (revoke) await updateDoc(doc(db, 'tareqna_share', token), { revoked: true }).catch(() => {});
  await deleteDoc(doc(db, 'tareqna_share_live', token)).catch(() => {});
};

// المالك يلغي المشاركة بنفسه
export const revokeShare = (token) => endRelay(token, true);
export const activeShareTokens = () => readLs().map(x => x.token);
export const revokeAllShares = async () => { await Promise.all(readLs().map(x => endRelay(x.token, true))); };

// بينقل موقع الرحلة من مستند الأعضاء فقط (tareqna_live) لمستند خاص برابط المشاركة، طول ما الرابط شغال
const startRelay = ({ token, tripId, chatId, ownerUid, expiresAt }) => {
  if (relays[token]) return;
  let last = 0; let dead = false; const unsubs = [];
  const stop = () => { dead = true; unsubs.forEach(u => { try { u(); } catch (e) { /* ignore */ } }); clearTimeout(timer); };
  const finish = (revoke) => { if (dead) return; endRelay(token, revoke); };
  const timer = setTimeout(() => finish(false), Math.max(1000, expiresAt - Date.now()));
  relays[token] = stop;
  unsubs.push(onSnapshot(doc(db, LIVE_COLLECTION, tripId), (snap) => {
    if (dead || !snap.exists()) return;
    const d = snap.data(); const now = Date.now();
    if (!Number.isFinite(d.lat) || now - last < 15000) return; last = now;
    setDoc(doc(db, 'tareqna_share_live', token), { lat: d.lat, lng: d.lng, acc: d.acc || 0, ts: d.ts || now }).catch(() => {});
  }, () => {}));
  // انتهاء الرحلة أو إلغاؤها: نلغي الرابط
  unsubs.push(onSnapshot(doc(db, 'inbox_' + ownerUid, chatId), (snap) => {
    const st = snap.exists() ? snap.data().requestStatus : '';
    if (!['accepted', 'moving', 'arrived', 'in_progress_trip'].includes(st)) finish(true);
  }, () => {}));
  unsubs.push(onSnapshot(doc(db, 'tareqna_share', token), (snap) => {
    if (!snap.exists() || snap.data().revoked) finish(false);
  }, () => {}));
};

// يكمل الترحيل بعد إعادة فتح التطبيق (للروابط اللي لسه سارية)
export const resumeShareRelays = () => {
  const uid = auth.currentUser && auth.currentUser.uid; if (!uid) return;
  readLs().forEach(x => { if (x.ownerUid !== uid || x.expiresAt <= Date.now()) { dropLs(x.token); return; } startRelay(x); });
};

// بينشئ لينك تتبع عام للرحلة (من غير تسجيل). التوكن عشوائي طويل، والصلاحية 8 ساعات كحد أقصى وتنتهي بانتهاء الرحلة.
export const createShareLink = async (data) => {
  const uid = auth.currentUser && auth.currentUser.uid;
  if (!uid || !data || !data.tripId || data.tripId === 'system' || !data.chatId) return null;
  const snap = await getDoc(doc(db, APP_COLLECTION_NAME, data.tripId));
  const tr = snap.exists() ? snap.data() : null;
  if (!tr) return null;
  const [a, b] = await Promise.all([resolvePlace(tr.from, tr.fromDetails), resolvePlace(tr.to, tr.toDetails)]).catch(() => [null, null]);
  let firstName = '';
  try { const us = await getDoc(doc(db, USERS_COLLECTION, uid)); const u = us.exists() ? us.data() : {}; firstName = String(u.name || u.displayName || u.fullName || '').split(' ')[0]; } catch (e) { /* ignore */ }
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const token = Array.from(bytes).map(x => x.toString(36).padStart(2, '0')).join('').slice(0, 28);
  const now = Date.now();
  const payload = { ownerUid: uid, tripId: data.tripId, chatId: data.chatId, from: tr.from || '', to: tr.to || '', name: firstName || '', createdAt: now, expiresAt: now + TTL, revoked: false };
  if (a && b) Object.assign(payload, { fromLat: a[0], fromLng: a[1], toLat: b[0], toLng: b[1] });
  await setDoc(doc(db, 'tareqna_share', token), payload);
  const rec = { token, tripId: data.tripId, chatId: data.chatId, ownerUid: uid, expiresAt: payload.expiresAt };
  writeLs([...readLs(), rec]); startRelay(rec);
  return `${window.location.origin}/?t=${token}`;
};
