// إرسال إشعارات Web Push (VAPID) - Cloudflare Pages Function (خطة مجانية).
// المفتاح الخاص VAPID_PRIVATE_JWK بيتخزن كسر (secret) في Cloudflare فقط.
const FB_KEY = 'AIzaSyArZiWOQOEfAuKFLGuNZqU3FmuX_snZ0Fc';
const PROJECT = 'tareqna-dev';
const VAPID_PUBLIC = 'BMW4cfA6SKx4L7hP85V_mSbJMjKpK2yDU14iR1batxyCKdgXv1Dy4fUYODV1Efgswh9yFeiesSw4MehX9GeLzz4';
const DB = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const AREA_MAX = 40;
const NEAR_KM = 15;
const fv2 = (f) => (f ? (f.doubleValue ?? (f.integerValue !== undefined ? Number(f.integerValue) : undefined)) : undefined);
const km = (a, b, c, d) => { const R = 6371, r = Math.PI / 180, dl = (c - a) * r, dn = (d - b) * r; const x = Math.sin(dl / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };

const TEXT = {
  join: (n) => ['طلب جديد', `${n} عايز ينضم لرحلتك`],
  status: (n) => ['تحديث على طلبك', `${n} حدّث حالة طلبك`],
  chat: (n) => ['رسالة جديدة', `رسالة جديدة من ${n}`],
  area: (n, a) => ['رحلة جديدة في منطقتك', `فيه رحلة جديدة في ${a}`],
  areareq: (n, a) => ['راكب محتاج رحلة في منطقتك', `فيه طلب رحلة جديد من ${a}`],
};

// نص الإشعار حسب الإجراء. أي إجراء مش معروف أو ناقص (عملاء قدام) بيرجع للنص العام.
const STATUS_ACTION = {
  accept: (n, p) => ['تم قبول الطلب', `${n} قبل طلبك${p ? ` بسعر ${p} ج` : ''}`],
  accept_original_price: (n, p) => ['تم قبول الطلب', `${n} قبل طلبك${p ? ` بسعر ${p} ج` : ''}`],
  start_moving: (n) => ['في الطريق إليك', `${n} في الطريق`],
  arrive: (n) => ['وصل نقطة الالتقاء', `${n} وصل نقطة الالتقاء`],
  start_trip: (n) => ['بدأت الرحلة', `بدأت الرحلة مع ${n}`],
  complete: (n) => ['الرحلة خلصت', `الرحلة مع ${n} خلصت، قيّم رحلتك`],
  reject: (n) => ['تم رفض الطلب', `${n} رفض الطلب`],
  cancel_request: (n) => ['تم إلغاء الطلب', `${n} ألغى الطلب`],
};
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const enc = new TextEncoder();
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });

const fv = (f) => (f ? (f.stringValue ?? f.booleanValue ?? (f.arrayValue ? (f.arrayValue.values || []).map(fv) : undefined)) : undefined);

async function getDoc(path, token) {
  const r = await fetch(`${DB}/${path}`, { headers: { Authorization: 'Bearer ' + token } });
  if (!r.ok) return null;
  return (await r.json()).fields || {};
}

async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}

async function encryptPayload(sub, text) {
  const uaPub = unb64u(sub.keys.p256dh);
  const auth = unb64u(sub.keys.auth);
  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
  const keyInfo = new Uint8Array([...enc.encode('WebPush: info\0'), ...uaPub, ...asPub]);
  const ikm = await hkdf(auth, shared, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const data = new Uint8Array([...enc.encode(text), 2]);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, data));
  const head = new Uint8Array(21 + asPub.length);
  head.set(salt, 0); new DataView(head.buffer).setUint32(16, 4096); head[20] = asPub.length; head.set(asPub, 21);
  return new Uint8Array([...head, ...ct]);
}

async function vapidAuth(endpoint, env) {
  const jwk = JSON.parse(env.VAPID_PRIVATE_JWK);
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://tareqna-dev.pages.dev' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${VAPID_PUBLIC}`;
}

async function sendOne(subStr, payload, env) {
  let sub; try { sub = JSON.parse(subStr); } catch (e) { return 'bad'; }
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return 'bad';
  if (!/^https:\/\//.test(sub.endpoint)) return 'bad';
  const body = await encryptPayload(sub, JSON.stringify(payload));
  const r = await fetch(sub.endpoint, { method: 'POST', headers: { Authorization: await vapidAuth(sub.endpoint, env), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high' }, body });
  return r.status;
}

// حد بسيط للتكرار (Cache API على نفس السيرفر - best effort)
async function limited(key, seconds) {
  const c = caches.default; const url = 'https://rl.local/' + encodeURIComponent(key);
  if (await c.match(url)) return true;
  await c.put(url, new Response('1', { headers: { 'Cache-Control': 'max-age=' + seconds } }));
  return false;
}

export async function onRequestPost({ request, env }) {
  if (!env.VAPID_PRIVATE_JWK) return json({ error: 'not_configured' }, 503);
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  if (!token) return json({ error: 'auth' }, 401);
  let req; try { req = await request.json(); } catch (e) { return json({ error: 'bad' }, 400); }
  const kind = req.kind;
  if (!TEXT[kind]) return json({ error: 'bad_kind' }, 400);

  const lk = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FB_KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: token }) });
  if (!lk.ok) return json({ error: 'auth' }, 401);
  const me = (await lk.json()).users?.[0]?.localId;
  if (!me) return json({ error: 'auth' }, 401);
  const meDoc = await getDoc(`khodni_maak_users/${me}`, token);
  const myName = String(fv(meDoc?.name) || 'حد').split(' ')[0].slice(0, 20);

  if (kind !== 'area' && kind !== 'areareq') {
    const to = String(req.to || ''); const chatId = String(req.chatId || '');
    if (!to || !chatId || to === me) return json({ error: 'bad' }, 400);
    // لازم يكون فيه محادثة بينك وبين المستلم في صندوقك
    const ib = await getDoc(`inbox_${me}/${encodeURIComponent(chatId)}`, token);
    if (!ib || fv(ib.otherPersonId) !== to) return json({ error: 'no_chat' }, 403);
    const action = kind === 'status' && Object.prototype.hasOwnProperty.call(STATUS_ACTION, req.action) ? String(req.action) : '';
    if (await limited(`${me}:${to}:${kind}:${action}`, kind === 'chat' ? 20 : 5)) return json({ ok: true, skipped: 'rate' });
    const toDoc = await getDoc(`khodni_maak_users/${to}`, token);
    const sub = fv(toDoc?.pushSub);
    if (!sub) return json({ ok: true, skipped: 'no_sub' });
    const [title, bodyText] = (action ? STATUS_ACTION[action] : TEXT[kind])(myName, (action === 'accept' || action === 'accept_original_price') && Number(req.price) > 0 && Number(req.price) < 100000 ? Math.round(Number(req.price)) : 0);
    const st = await sendOne(sub, { title, body: bodyText, tag: kind + ':' + chatId + (action ? ':' + action : ''), kind, chatId }, env);
    return json({ ok: st === 201 || st === 200, status: st });
  }

  // رحلة جديدة في منطقة: المستلمين اللي فعّلوا إشعارات المنطقة (حد أقصى AREA_MAX)
  const area = String(req.area || '').slice(0, 60); const tripId = String(req.tripId || '');
  if (!area || !tripId) return json({ error: 'bad' }, 400);
  const trip = await getDoc(`khodni_maak_trips/${encodeURIComponent(tripId)}`, token);
  if (!trip || fv(trip.userId) !== me || fv(trip.from) !== area) return json({ error: 'bad_trip' }, 403);
  if (await limited(`${kind}:${me}`, 600)) return json({ ok: true, skipped: 'rate' });
  const q = await fetch(`${DB}:runQuery`, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'khodni_maak_users' }], where: { fieldFilter: { field: { fieldPath: 'pushAreas' }, op: 'ARRAY_CONTAINS', value: { stringValue: area } } }, limit: AREA_MAX } }) });
  if (!q.ok) return json({ error: 'query' }, 502);
  let rows = (await q.json()).filter((r) => r.document);
  // سواقين آخر موقع معروف ليهم قريب (<= NEAR_KM) من نقطة الطلب، بيتضافوا حتى لو مش مفعلين المنطقة
  const fLat = Number(fv2(trip.fromLat)); const fLng = Number(fv2(trip.fromLng));
  if (kind === 'areareq' && isFinite(fLat) && isFinite(fLng) && fLat) {
    const q2 = await fetch(`${DB}:runQuery`, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'khodni_maak_users' }], where: { fieldFilter: { field: { fieldPath: 'accountRole' }, op: 'EQUAL', value: { stringValue: 'driver' } } }, limit: 100 } }) });
    if (q2.ok) {
      const have = new Set(rows.map((r) => r.document.name));
      for (const r of (await q2.json())) {
        if (!r.document || have.has(r.document.name) || rows.length >= AREA_MAX) continue;
        const ll = r.document.fields?.lastLoc?.mapValue?.fields; if (!ll) continue;
        const ts = Number(fv2(ll.ts)); if (!ts || Date.now() - ts > 48 * 3600 * 1000) continue;
        if (km(fLat, fLng, Number(fv2(ll.lat)), Number(fv2(ll.lng))) <= NEAR_KM) rows.push(r);
      }
    }
  }
  let sent = 0;
  for (const r of rows) {
    const uid = r.document.name.split('/').pop();
    if (uid === me) continue;
    if (kind === 'areareq' && fv(r.document.fields?.accountRole) !== 'driver') continue;
    const sub = fv(r.document.fields?.pushSub);
    if (!sub) continue;
    if (await limited(`${kind}user:${uid}`, 1800)) continue;
    const [title, bodyText] = TEXT[kind](myName, area);
    const st = await sendOne(sub, { title, body: bodyText, tag: kind + ':' + area, kind: 'area' }, env);
    if (st === 201 || st === 200) sent++;
  }
  return json({ ok: true, sent, candidates: rows.length });
}
