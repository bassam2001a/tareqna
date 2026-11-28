import { useEffect, useMemo, useState, useCallback } from 'react';
import { doc, getDoc, onSnapshot, setDoc, writeBatch, deleteDoc } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { db, auth } from '../firebase';
import { buildNetwork } from './tfc';
import { packNetwork, unpackNetwork, supportsPack } from './tfcPack';

// مصادر الداتا:
//  1) ملف الشبكة المدمج public/tfc.json + قاموس الأسماء العربي public/names-ar.json (بيتحمّلوا مرة وبيتكاشوا).
//  2) نسخة منشورة من لوحة الأدمن (لو فيه): متخزنة مضغوطة في وثائق tareqna_config/net_<version>_<i>، والمؤشر عليها في tareqna_config/tfc.
//  3) تعديلاتك (أجور/أوقات/خطوط جديدة/أسماء/إخفاء) في نفس وثيقة tareqna_config/tfc وبتتطبق فوق أي نسخة.
// قراءات Firestore لكل جلسة: وثيقة التعديلات + (لو فيه نسخة منشورة) وثائق الشبكة بتاعتها (٢-٣ وثائق غالباً، وبتتكاشى).
export const TFC_DOC = ['tareqna_config', 'tfc'];
export const HISTORY_KEEP = 6;
const jsonOnce = (url, key) => { const c = (jsonOnce.c = jsonOnce.c || {}); return c[key] || (c[key] = fetch(url).then(r => { if (!r.ok) throw new Error(url); return r.json(); }).catch(e => { delete c[key]; throw e; })); };
const pubCache = new Map();
const chunkId = (v, i) => `net_${v}_${i}`;
const loadPublished = async (version, n) => {
  if (pubCache.has(version)) return pubCache.get(version);
  const docs = await Promise.all(Array.from({ length: n }, (_, i) => getDoc(doc(db, TFC_DOC[0], chunkId(version, i)))));
  if (docs.some(d => !d.exists())) throw new Error('missing chunk');
  const raw = await unpackNetwork(docs.map(d => d.data().data));
  pubCache.set(version, raw);
  return raw;
};
const clean = (o) => JSON.parse(JSON.stringify(o));

export const useTfc = () => {
  const [builtin, setBuiltin] = useState(null);
  const [namesAr, setNamesAr] = useState({});
  const [ov, setOv] = useState({});
  const [ovReady, setOvReady] = useState(false);
  const [published, setPublished] = useState(null);
  const [pubError, setPubError] = useState(false);
  const [error, setError] = useState('');

  // الاشتراك بيستنى تسجيل الدخول (ضيف أو مستخدم) عشان القواعد بتطلب signedIn؛ ولو ما حصلش في ٥ ثواني بنكمّل بالنسخة المدمجة.
  const [uid, setUid] = useState(auth.currentUser ? auth.currentUser.uid : null);
  useEffect(() => onAuthStateChanged(auth, u => setUid(u ? u.uid : null)), []);
  useEffect(() => {
    if (!uid) { const t = setTimeout(() => setOvReady(true), 5000); return () => clearTimeout(t); }
    return onSnapshot(doc(db, ...TFC_DOC), s => { setOv(s.exists() ? s.data() : {}); setOvReady(true); }, () => setOvReady(true));
  }, [uid]);
  useEffect(() => { let a = true; jsonOnce('/names-ar.json', 'names').then(d => a && setNamesAr(d)).catch(() => {}); return () => { a = false; }; }, []);

  const pv = ov.network && ov.network.version ? ov.network.version : null;
  const pn = ov.network && ov.network.chunks ? ov.network.chunks : 0;
  useEffect(() => {
    if (!ovReady) return undefined;
    if (!pv) { setPublished(null); setPubError(false); return undefined; }
    let a = true;
    loadPublished(pv, pn).then(raw => { if (a) { setPublished({ version: pv, raw }); setPubError(false); } })
      .catch(() => { if (a) { setPublished(null); setPubError(true); } });
    return () => { a = false; };
  }, [ovReady, pv, pn]);

  const needBuiltin = ovReady && (!pv || pubError);
  useEffect(() => {
    if (!needBuiltin || builtin) return undefined;
    let a = true;
    jsonOnce('/tfc.json', 'net').then(d => a && setBuiltin(d)).catch(() => a && setError('تعذر تحميل ملف الشبكة (tfc.json)'));
    return () => { a = false; };
  }, [needBuiltin, builtin]);

  const raw = !ovReady ? null : (pv ? (published && published.version === pv ? published.raw : (pubError ? builtin : null)) : builtin);
  const net = useMemo(() => (raw ? buildNetwork(raw, ov, namesAr) : null), [raw, ov, namesAr]);
  const save = useCallback((next) => setDoc(doc(db, ...TFC_DOC), { ...clean(next), updatedAt: Date.now() }), []);
  return { net, raw, ov, namesAr, error, usingFallback: !!pv && pubError, ovReady, save };
};

// نشر ملف شبكة جديد (بعد التحقق منه): بيتخزن مضغوط ويبقى هو الشغال، والقديمة بتفضل في السجل للاسترداد.
export const publishNetwork = async (rawNet, ov, note = '') => {
  if (!supportsPack()) throw new Error('المتصفح مش بيدعم الضغط (جرّب Chrome أو Safari حديث)');
  const version = Date.now();
  const { chunks, bytes } = await packNetwork(rawNet);
  const batch = writeBatch(db);
  chunks.forEach((c, i) => batch.set(doc(db, TFC_DOC[0], chunkId(version, i)), { version, i, data: c }));
  await batch.commit();
  const entry = { version, chunks: chunks.length, bytes, stations: rawNet.stations.length, routes: new Set(rawNet.routes.map(r => r.r)).size, at: Date.now(), note: String(note || '').slice(0, 120) };
  const all = [entry, ...(ov.history || [])];
  const keep = all.slice(0, HISTORY_KEEP), drop = all.slice(HISTORY_KEEP);
  await setDoc(doc(db, ...TFC_DOC), { ...clean(ov), network: { version, chunks: chunks.length }, history: keep, updatedAt: Date.now() });
  drop.forEach(h => { for (let i = 0; i < h.chunks; i++) deleteDoc(doc(db, TFC_DOC[0], chunkId(h.version, i))).catch(() => {}); });
  return entry;
};
export const activateVersion = (ov, entry) => setDoc(doc(db, ...TFC_DOC), { ...clean(ov), network: { version: entry.version, chunks: entry.chunks }, updatedAt: Date.now() });
export const resetToBuiltin = (ov) => { const { network, ...rest } = ov; return setDoc(doc(db, ...TFC_DOC), { ...clean(rest), updatedAt: Date.now() }); };
