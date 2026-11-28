// تنبيهات التطبيق وهو مفتوح: صوت قصير + إشعار نظام (لو المستخدم سمح) + رقم على أيقونة التطبيق/عنوان الصفحة.
// مفيش سيرفر ولا خطة مدفوعة: بتشتغل طول ما التطبيق مفتوح (حتى في الخلفية).
let ctx = null;
export const beep = () => {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = ctx || new AC();
    if (ctx.state === 'suspended') ctx.resume();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = 880; g.gain.value = 0.08;
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.frequency.setValueAtTime(1175, ctx.currentTime + 0.12); o.stop(ctx.currentTime + 0.28);
  } catch (e) { /* مفيش صوت */ }
};

const BASE_TITLE = typeof document !== 'undefined' ? document.title : '';
export const setUnreadBadge = (n) => {
  try { document.title = n > 0 ? `(${n}) ${BASE_TITLE}` : BASE_TITLE; } catch (e) { /* ignore */ }
  try { if (n > 0 && navigator.setAppBadge) navigator.setAppBadge(n); else if (navigator.clearAppBadge) navigator.clearAppBadge(); } catch (e) { /* ignore */ }
};

export const canNotify = () => typeof Notification !== 'undefined';
export const askNotifyPermissionOnce = () => {
  try {
    if (!canNotify() || Notification.permission !== 'default') return;
    if (localStorage.getItem('tareqna_notif_asked') === '1') return;
    localStorage.setItem('tareqna_notif_asked', '1');
    Notification.requestPermission();
  } catch (e) { /* ignore */ }
};

export const alertUser = (title, body) => {
  beep();
  try {
    if (canNotify() && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
      if (navigator.serviceWorker && navigator.serviceWorker.ready) {
        navigator.serviceWorker.ready.then(r => r.showNotification(title, { body, icon: '/icon-192.png', badge: '/icon-192.png', dir: 'rtl', lang: 'ar' })).catch(() => { new Notification(title, { body, icon: '/icon-192.png' }); });
      } else { new Notification(title, { body, icon: '/icon-192.png' }); }
    }
  } catch (e) { /* ignore */ }
};
