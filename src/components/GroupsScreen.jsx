import React, { useEffect, useState } from 'react';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, arrayUnion, arrayRemove } from 'firebase/firestore';
import { ChevronRight, Plus, Users, Briefcase, GraduationCap, Building2, Loader2, LogOut, Trash2, Car } from 'lucide-react';
import { db } from '../firebase';

export const GROUPS_COLLECTION = 'tareqna_groups';
const KINDS = [
  { id: 'work', label: 'شغل', icon: Briefcase, tint: 'bg-emerald-50 text-emerald-700' },
  { id: 'university', label: 'جامعة', icon: GraduationCap, tint: 'bg-amber-50 text-amber-700' },
  { id: 'compound', label: 'كومباوند', icon: Building2, tint: 'bg-sky-50 text-sky-700' },
];
const kindOf = (id) => KINDS.find(k => k.id === id) || KINDS[0];

export default function GroupsScreen({ user, userData, isDarkMode, realTrips = [], onClose, triggerToast, onPostInGroup, onOpenTrip }) {
  const [groups, setGroups] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: '', kind: 'work' });
  const [busy, setBusy] = useState(false);

  useEffect(() => onSnapshot(collection(db, GROUPS_COLLECTION), (snap) => setGroups(snap.docs.map(d => ({ id: d.id, ...d.data() }))), () => setGroups([])), []);

  const card = isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';
  const sub = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const mine = (groups || []).filter(g => (g.memberIds || []).includes(user.uid));
  const others = (groups || []).filter(g => !(g.memberIds || []).includes(user.uid));
  const open = (groups || []).find(g => g.id === openId);

  const create = async (e) => {
    e.preventDefault();
    const name = form.name.trim();
    if (name.length < 2) return triggerToast('اكتب اسم المجموعة');
    setBusy(true);
    try {
      await addDoc(collection(db, GROUPS_COLLECTION), { name, kind: form.kind, ownerId: user.uid, ownerName: userData?.name || '', memberIds: [user.uid], createdAt: serverTimestamp() });
      setCreating(false); setForm({ name: '', kind: 'work' }); triggerToast('تم إنشاء المجموعة');
    } catch (err) { triggerToast('تعذر إنشاء المجموعة'); }
    setBusy(false);
  };
  const join = async (g) => { try { await updateDoc(doc(db, GROUPS_COLLECTION, g.id), { memberIds: arrayUnion(user.uid) }); } catch { triggerToast('تعذر الانضمام'); } };
  const leave = async (g) => { try { await updateDoc(doc(db, GROUPS_COLLECTION, g.id), { memberIds: arrayRemove(user.uid) }); setOpenId(null); } catch { triggerToast('تعذر الخروج'); } };
  const remove = async (g) => { if (!window.confirm('تحذف المجموعة؟')) return; try { await deleteDoc(doc(db, GROUPS_COLLECTION, g.id)); setOpenId(null); } catch { triggerToast('تعذر الحذف'); } };

  const GroupRow = ({ g, action }) => {
    const K = kindOf(g.kind).icon;
    const tripsCount = realTrips.filter(t => t.groupId === g.id && t.status !== 'completed' && t.status !== 'cancelled').length;
    return (
      <div className={`rounded-3xl border p-3.5 flex items-center gap-3 ${card}`}>
        <button type="button" onClick={() => setOpenId(g.id)} className="flex items-center gap-3 flex-1 min-w-0 text-right">
          <span className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${kindOf(g.kind).tint}`}><K size={22} /></span>
          <span className="min-w-0">
            <span className="block font-black truncate">{g.name}</span>
            <span className={`block text-xs font-bold ${sub}`}>{(g.memberIds || []).length} عضو · {kindOf(g.kind).label}</span>
          </span>
        </button>
        {action || <span className="text-left shrink-0"><span className="block text-xs font-black text-emerald-800">{tripsCount} رحلات</span><span className={`block text-[11px] font-bold ${sub}`}>متاحة</span></span>}
      </div>
    );
  };

  return (
    <div dir="rtl" className={`fixed inset-0 z-[420] overflow-y-auto ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'}`}>
      <div className="max-w-md mx-auto px-4 pt-5 pb-24">
        <div className="flex items-center gap-3 mb-4">
          <button onClick={open ? () => setOpenId(null) : onClose} aria-label="رجوع" className={`w-11 h-11 rounded-2xl border flex items-center justify-center ${card}`}><ChevronRight size={20} /></button>
          <div className="flex-1">
            <h2 className="text-2xl font-black">{open ? open.name : 'المجموعات'}</h2>
            <p className={`text-xs font-bold ${sub}`}>{open ? `${kindOf(open.kind).label} · ${(open.memberIds || []).length} عضو` : 'رحلات الشغل والجامعة والكمبوند'}</p>
          </div>
          {!open && <button aria-label="مجموعة جديدة" onClick={() => setCreating(true)} className={`w-11 h-11 rounded-2xl border flex items-center justify-center ${card}`}><Plus size={18} /></button>}
        </div>

        {!open && <div className={`rounded-xl px-3 py-2 mb-4 text-xs font-bold flex items-center gap-2 ${isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'}`}>الرحلات جوه المجموعة بتظهر للأعضاء بس.</div>}

        {groups === null && <div className="py-16 flex justify-center"><Loader2 className="animate-spin text-emerald-600" /></div>}

        {groups !== null && !open && (
          <>
            <p className="text-sm font-black mb-2 px-1">مجموعاتي</p>
            <div className="space-y-2.5 mb-6">
              {mine.length === 0 && <div className={`rounded-2xl border p-8 text-center ${card}`}><Users className="mx-auto mb-2 text-slate-300" size={36} /><p className="font-black text-sm">لسه مش في أي مجموعة</p><p className={`text-xs font-bold mt-1 ${sub}`}>اعمل مجموعة جديد أو انضم لواحد.</p></div>}
              {mine.map(g => <GroupRow key={g.id} g={g} />)}
            </div>
            {others.length > 0 && (<><p className="text-sm font-black mb-2 px-1">مجموعات ممكن تنضم لها</p>
              <div className="space-y-2.5">{others.map(g => <GroupRow key={g.id} g={g} action={<button onClick={() => join(g)} className="px-4 h-10 rounded-xl bg-emerald-600 text-white text-sm font-black shrink-0">انضم</button>} />)}</div></>)}
          </>
        )}

        {open && (() => {
          const isMember = (open.memberIds || []).includes(user.uid);
          const trips = realTrips.filter(t => t.groupId === open.id && t.status !== 'completed' && t.status !== 'cancelled')
            .sort((a, b) => String((a.date || '') + (a.time || '')).localeCompare(String((b.date || '') + (b.time || ''))));
          return (
            <>
              {isMember ? (
                <button onClick={() => onPostInGroup(open.id)} className="w-full h-12 rounded-2xl bg-emerald-600 text-white font-black flex items-center justify-center gap-2 mb-4"><Plus size={18} /> انشر رحلة في المجموعة</button>
              ) : (
                <button onClick={() => join(open)} className="w-full h-12 rounded-2xl bg-emerald-600 text-white font-black mb-4">انضم للمجموعة</button>
              )}
              <p className="text-sm font-black mb-2 px-1">رحلات المجموعة ({trips.length})</p>
              <div className="space-y-2.5">
                {trips.length === 0 && <div className={`rounded-2xl border p-8 text-center ${card}`}><Car className="mx-auto mb-2 text-slate-300" size={34} /><p className="font-black text-sm">مفيش رحلات في المجموعة لسه</p></div>}
                {trips.map(t => (
                  <button key={t.id} type="button" onClick={() => isMember && onOpenTrip && onOpenTrip(t)} className={`w-full text-right rounded-2xl border p-3.5 ${card}`}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-black truncate">{t.from} ← {t.to}</span>
                      <span className="text-xs font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full shrink-0">{t.type === 'offer' ? 'سواق' : 'راكب'}</span>
                    </span>
                    <span className={`block text-xs font-bold mt-1 ${sub}`}>{t.userName} · {t.date} · {t.time}{t.cost ? ` · ${t.cost} ج.م` : ''}</span>
                  </button>
                ))}
              </div>
              <div className="flex gap-2 mt-6">
                {isMember && <button onClick={() => leave(open)} className={`flex-1 h-11 rounded-xl border font-black text-sm flex items-center justify-center gap-1.5 ${card}`}><LogOut size={15} /> خروج من المجموعة</button>}
                {open.ownerId === user.uid && <button onClick={() => remove(open)} className="h-11 px-4 rounded-xl border border-rose-300 text-rose-600 font-black text-sm flex items-center gap-1.5"><Trash2 size={15} /> حذف</button>}
              </div>
            </>
          );
        })()}
      </div>

      {!open && <div className="fixed bottom-6 inset-x-4 max-w-md mx-auto z-[425]"><button onClick={() => setCreating(true)} className={`w-full h-14 rounded-2xl border font-black flex items-center justify-center gap-2 shadow-sm ${card}`}><Plus size={17} /> اعمل مجموعة جديدة</button></div>}

      {creating && (
        <div className="fixed inset-0 z-[430] bg-slate-950/70 flex items-end justify-center" onClick={() => setCreating(false)}>
          <form onSubmit={create} onClick={e => e.stopPropagation()} className={`w-full max-w-md rounded-t-3xl p-5 space-y-4 ${isDarkMode ? 'bg-slate-900' : 'bg-white'}`}>
            <h3 className="font-black text-lg">مجموعة جديدة</h3>
            <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} maxLength={40} placeholder="اسم المجموعة (مثال: شركتنا - الشيخ زايد)" className={`w-full p-3.5 rounded-xl border font-bold outline-none ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`} />
            <div className="grid grid-cols-3 gap-2">
              {KINDS.map(k => (
                <button type="button" key={k.id} onClick={() => setForm({ ...form, kind: k.id })} className={`h-12 rounded-xl text-sm font-black border flex items-center justify-center gap-1.5 ${form.kind === k.id ? 'bg-emerald-600 text-white border-emerald-600' : card}`}><k.icon size={15} />{k.label}</button>
              ))}
            </div>
            <button disabled={busy} className="w-full h-12 rounded-2xl bg-emerald-600 text-white font-black disabled:opacity-50">{busy ? '...' : 'إنشاء'}</button>
          </form>
        </div>
      )}
    </div>
  );
}
