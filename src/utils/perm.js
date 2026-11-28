// الموقع: بيتفعل أول مرة مع الإشعارات، ويتقفل من الإعدادات بس. الـ shim بيمنع أي استخدام للموقع لو المستخدم قافله.
const KEY_OFF = 'tareqna_loc_off';
export const locationEnabled = () => { try { return localStorage.getItem(KEY_OFF) !== '1'; } catch { return true; } };
export const setLocationEnabled = (on) => { try { on ? localStorage.removeItem(KEY_OFF) : localStorage.setItem(KEY_OFF, '1'); } catch { /* ignore */ } };
export const installLocationShim = () => {
  try {
    const g = navigator.geolocation; if (!g || g.__tq) return;
    const gc = g.getCurrentPosition.bind(g), wp = g.watchPosition.bind(g);
    const deny = (err) => { if (err) setTimeout(() => err({ code: 1, message: 'location disabled in app settings', PERMISSION_DENIED: 1 }), 0); };
    Object.defineProperty(g, 'getCurrentPosition', { value: (ok, err, o) => (locationEnabled() ? gc(ok, err, o) : deny(err)), configurable: true });
    Object.defineProperty(g, 'watchPosition', { value: (ok, err, o) => (locationEnabled() ? wp(ok, err, o) : (deny(err), 0)), configurable: true });
    Object.defineProperty(g, '__tq', { value: true });
  } catch (e) { /* ignore */ }
};
export const askLocation = () => new Promise((res) => {
  if (!navigator.geolocation) return res(false);
  navigator.geolocation.getCurrentPosition(() => res(true), () => res(false), { timeout: 12000 });
});
const doneKey = (uid) => 'tareqna_perm_done_' + uid;
export const permAsked = (uid) => { try { return localStorage.getItem(doneKey(uid)) === '1'; } catch { return true; } };
export const markPermAsked = (uid) => { try { localStorage.setItem(doneKey(uid), '1'); } catch { /* ignore */ } };
