// الموقع بيتبع صلاحية الجهاز/المتصفح الحقيقية (مفيش زر منفصل جوه التطبيق).
export const locState = async () => {
  try {
    if (!navigator.geolocation) return 'unsupported';
    if (navigator.permissions && navigator.permissions.query) { const r = await navigator.permissions.query({ name: 'geolocation' }); return r.state; }
  } catch (e) { /* ignore */ }
  return 'prompt';
};
export const watchLocState = (cb) => {
  let res = null;
  try { if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: 'geolocation' }).then(r => { res = r; r.onchange = () => cb(r.state); }); } catch (e) { /* ignore */ }
  return () => { if (res) res.onchange = null; };
};
// بتطلب الإذن وتجيب الموقع فعلًا. بترجع { ok, coords?, state }
export const askLocation = () => new Promise((resolve) => {
  if (!navigator.geolocation) return resolve({ ok: false, state: 'unsupported' });
  navigator.geolocation.getCurrentPosition(
    async (p) => { try { localStorage.setItem('tareqna_last_loc', JSON.stringify({ lat: p.coords.latitude, lng: p.coords.longitude, t: Date.now() })); } catch (e) { /* ignore */ } resolve({ ok: true, coords: p.coords, state: 'granted' }); },
    async (err) => resolve({ ok: false, state: err && err.code === 1 ? 'denied' : await locState(), code: err && err.code }),
    { enableHighAccuracy: false, timeout: 20000, maximumAge: 60000 }
  );
});
export const LOC_HELP = 'الموقع مقفول من إعدادات الجهاز. افتح إعدادات المتصفح (أيقونة القفل جنب العنوان) ← الموقع ← اسمح، وبعدها ارجع للتطبيق. على الآيفون: الإعدادات ← الخصوصية ← خدمات الموقع ← Safari/التطبيق.';
const doneKey = (uid) => 'tareqna_perm_done_' + uid;
export const permAsked = (uid) => { try { return localStorage.getItem(doneKey(uid)) === '1'; } catch { return true; } };
export const markPermAsked = (uid) => { try { localStorage.setItem(doneKey(uid), '1'); } catch { /* ignore */ } };
