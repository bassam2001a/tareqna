// إشعارات والتطبيق مقفول (Web Push). الاشتراك بيتحفظ على مستند المستخدم، والإرسال عن طريق /api/push.
import { doc, updateDoc, deleteField } from 'firebase/firestore';
import { auth, db } from '../firebase';

const VAPID_PUBLIC = 'BMW4cfA6SKx4L7hP85V_mSbJMjKpK2yDU14iR1batxyCKdgXv1Dy4fUYODV1Efgswh9yFeiesSw4MehX9GeLzz4';
const USERS = 'khodni_maak_users';

const toU8 = (b64) => { const p = '='.repeat((4 - (b64.length % 4)) % 4); const s = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const isIosNotInstalled = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !(window.navigator.standalone || window.matchMedia('(display-mode: standalone)').matches);

export const enablePush = async (uid) => {
  if (!pushSupported()) throw new Error('unsupported');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('denied');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toU8(VAPID_PUBLIC) });
  await updateDoc(doc(db, USERS, uid), { pushSub: JSON.stringify(sub.toJSON()) });
  return true;
};

export const disablePush = async (uid) => {
  try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch (e) { /* ignore */ }
  await updateDoc(doc(db, USERS, uid), { pushSub: deleteField(), pushAreas: [] });
};

export const setAreaAlerts = async (uid, areas) => { await updateDoc(doc(db, USERS, uid), { pushAreas: areas || [] }); };

// kind: join | status | chat  (to + chatId)  أو  area (area + tripId). أي فشل بيتتجاهل: الإشعار إضافي مش أساسي.
export const sendPush = async (payload) => {
  try {
    const u = auth.currentUser; if (!u) return;
    const token = await u.getIdToken();
    await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(payload) });
  } catch (e) { /* ignore */ }
};
