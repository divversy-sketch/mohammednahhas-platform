// صفحة الأدمن «نصوص الكتاب QR»: كل نص له رابط وQR خاص بيه على المنصة (/nus/<id>).
// من هنا: استيراد نصوص الكتاب، رفع الصوت على Cloudinary (أو نقله من درايف بضغطة)، نسخ الرابط، تحميل QR، إخفاء وتعديل.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, ClipboardList, Download, Edit, Eye, ExternalLink, Loader2, PlusCircle, QrCode, RefreshCw, Save, Upload, X } from '../../shared/icons/lucide-shim.jsx';
import { platformConfirm, platformNotify } from '../../shared/core/platformShared.jsx';
import { uploadRemoteUrlToCloudinary, uploadToCloudinary } from '../../services/cloudinaryUpload.js';
import {
  bookTextLink, countBookTextViews, driveDownloadUrl, driveIdFrom, importBookTexts, listBookTexts, saveBookText, toArabicDigits as AN,
} from './bookTexts.service.js';

const FOLDER = 'nahhas-platform/book-texts';
const qrUrl = (link, size = 180) => `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=8&data=${encodeURIComponent(link)}`;
const notify = (m, t = 'info') => platformNotify(m, t);

async function downloadQr(link, name) {
  try {
    const res = await fetch(qrUrl(link, 600));
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name}-qr.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch {
    window.open(qrUrl(link, 600), '_blank', 'noopener');
  }
}

function Badge({ ok, yes, no }) {
  return <span className={`text-xs px-2 py-1 rounded-full font-bold ${ok ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{ok ? yes : no}</span>;
}

function Editor({ text, onClose, onSaved }) {
  const [d, setD] = useState(() => ({
    title: text.title || '', unit: text.unit || '', no: text.no || 1, order: text.order ?? 99, intro: text.intro || '', sum: text.sum || '',
    items: (text.items || []).map((it) => ({ v: it.v || '', e: it.e || '' })),
  }));
  const [saving, setSaving] = useState(false);
  const setItem = (i, k, v) => setD((x) => ({ ...x, items: x.items.map((it, j) => (j === i ? { ...it, [k]: v } : it)) }));
  const save = async () => {
    setSaving(true);
    try {
      await saveBookText(text.id, { ...d, no: Number(d.no) || 1, order: Number(d.order) || 0, items: d.items.filter((it) => it.v.trim()) });
      notify('اتحفظ النص.', 'success');
      onSaved();
    } catch (e) { console.error(e); notify('الحفظ ما نجحش.', 'error'); } finally { setSaving(false); }
  };
  return (
    <div className="fixed inset-0 z-[80] bg-black/40 flex items-start justify-center overflow-y-auto p-3" role="dialog" aria-modal="true" aria-label={`تعديل ${text.title}`}>
      <div className="bg-white rounded-3xl w-full max-w-3xl p-4 md:p-6 my-6 space-y-3" dir="rtl">
        <div className="flex items-center justify-between"><h3 className="font-black text-xl">تعديل: {text.title}</h3><button type="button" onClick={onClose} aria-label="إغلاق" className="p-2 rounded-xl hover:bg-slate-100"><X /></button></div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label className="md:col-span-2 text-xs font-black text-slate-500">العنوان<input className="border p-3 rounded-xl w-full text-base text-slate-900" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} /></label>
          <label className="text-xs font-black text-slate-500">رقم النص<input type="number" min="1" className="border p-3 rounded-xl w-full text-base text-slate-900" value={d.no} onChange={(e) => setD({ ...d, no: e.target.value })} /></label>
          <label className="text-xs font-black text-slate-500">الترتيب<input type="number" className="border p-3 rounded-xl w-full text-base text-slate-900" value={d.order} onChange={(e) => setD({ ...d, order: e.target.value })} /></label>
          <label className="md:col-span-4 text-xs font-black text-slate-500">الوحدة<input className="border p-3 rounded-xl w-full text-base text-slate-900" value={d.unit} onChange={(e) => setD({ ...d, unit: e.target.value })} /></label>
          <label className="md:col-span-4 text-xs font-black text-slate-500">المقدمة «بالبلدي كده»<textarea className="border p-3 rounded-xl w-full h-20 text-base text-slate-900" value={d.intro} onChange={(e) => setD({ ...d, intro: e.target.value })} /></label>
        </div>
        <p className="text-xs text-slate-500">البيت: اكتب الشطرين وبينهم ✽ . الكلمة اللي بين «» بتظهر ملوّنة للطالب.</p>
        {d.items.map((it, i) => (
          <div key={i} className="border rounded-2xl p-3 space-y-2 bg-slate-50">
            <div className="flex items-center justify-between"><b className="text-sm">بيت {AN(i + 1)}</b><button type="button" className="text-xs text-red-600 font-bold" onClick={() => setD((x) => ({ ...x, items: x.items.filter((_, j) => j !== i) }))}>حذف</button></div>
            <input className="border p-2 rounded-xl w-full" aria-label={`البيت ${i + 1}`} value={it.v} onChange={(e) => setItem(i, 'v', e.target.value)} />
            <textarea className="border p-2 rounded-xl w-full h-20" aria-label={`شرح البيت ${i + 1}`} value={it.e} onChange={(e) => setItem(i, 'e', e.target.value)} />
          </div>
        ))}
        <button type="button" className="bg-slate-100 px-4 py-2 rounded-xl text-sm font-black flex items-center gap-2" onClick={() => setD((x) => ({ ...x, items: [...x.items, { v: '', e: '' }] }))}><PlusCircle size={16} /> إضافة بيت</button>
        <label className="block text-xs font-black text-slate-500">الخلاصة<textarea className="border p-3 rounded-xl w-full h-20 text-base text-slate-900" value={d.sum} onChange={(e) => setD({ ...d, sum: e.target.value })} /></label>
        <div className="flex gap-2 justify-end">
          <button type="button" onClick={onClose} className="px-4 py-3 rounded-2xl font-black bg-slate-100">إلغاء</button>
          <button type="button" disabled={saving} onClick={save} className="px-6 py-3 rounded-2xl font-black bg-blue-700 text-white flex items-center gap-2">{saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} حفظ</button>
        </div>
      </div>
    </div>
  );
}

function TextCard({ t, views, busy, progress, onUpload, onDrive, onDriveUrl, onToggle, onEdit, onRemoveAudio }) {
  const link = bookTextLink(t.id);
  const [drive, setDrive] = useState(t.driveUrl || '');
  useEffect(() => setDrive(t.driveUrl || ''), [t.driveUrl]);
  return (
    <div className={`bg-white rounded-3xl border p-4 shadow-sm grid grid-cols-1 lg:grid-cols-[1fr_170px] gap-4 ${t.published === false ? 'opacity-70' : ''}`}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs bg-slate-900 text-white px-2 py-1 rounded-full font-bold">نص {AN(t.no)}</span>
          <h4 className="font-black text-lg text-slate-900">{t.title}</h4>
          <span className="text-xs bg-slate-100 px-2 py-1 rounded-full font-bold">{t.unit}</span>
          <Badge ok={Boolean(t.audioUrl)} yes="الصوت على المنصة ✓" no="لسه من غير صوت" />
          <Badge ok={t.published !== false} yes="ظاهر للطلاب" no="مخفي" />
          <span className="text-xs bg-blue-50 text-blue-700 px-2 py-1 rounded-full font-bold">فتحه {views == null ? '…' : AN(views)} طالب</span>
        </div>
        <code className="block bg-slate-50 border rounded-xl p-2 text-xs break-all select-all" dir="ltr">{link}</code>
        {t.audioUrl
          ? <audio src={t.audioUrl} controls preload="none" className="w-full" />
          : <p className="text-xs text-slate-500">ارفع ملف الصوت، أو حط رابط درايف واضغط «انقله من درايف».</p>}
        <div className="flex flex-col md:flex-row gap-2">
          <input dir="ltr" className="border p-2 rounded-xl flex-1 text-xs" placeholder="رابط ملف الصوت على Google Drive" aria-label="رابط درايف" value={drive} onChange={(e) => setDrive(e.target.value)} onBlur={() => drive !== (t.driveUrl || '') && onDriveUrl(drive)} />
          <button type="button" disabled={busy || !driveIdFrom(drive)} onClick={() => onDrive(drive)} className="bg-amber-100 text-amber-800 px-3 py-2 rounded-xl text-sm font-black flex items-center gap-2 justify-center disabled:opacity-50"><RefreshCw size={16} /> انقله من درايف</button>
          <label className={`bg-teal-50 text-teal-800 px-3 py-2 rounded-xl text-sm font-black flex items-center gap-2 justify-center cursor-pointer ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
            <Upload size={16} /> ارفع ملف صوت
            <input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onUpload(f); }} />
          </label>
        </div>
        {busy && <p className="text-sm font-bold text-teal-700 flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> بيترفع… {progress ? `${AN(progress)}٪` : ''}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { navigator.clipboard?.writeText(link); notify('اتنسخ الرابط.', 'success'); }} className="bg-slate-900 text-white px-4 py-2 rounded-xl text-sm font-black flex items-center gap-2"><ClipboardList size={16} /> نسخ الرابط</button>
          <button type="button" onClick={() => downloadQr(link, t.id)} className="bg-blue-100 text-blue-700 px-4 py-2 rounded-xl text-sm font-black flex items-center gap-2"><Download size={16} /> تحميل QR</button>
          <a href={link} target="_blank" rel="noopener noreferrer" className="bg-slate-100 px-4 py-2 rounded-xl text-sm font-black flex items-center gap-2"><ExternalLink size={16} /> افتح صفحة الطالب</a>
          <button type="button" onClick={onEdit} className="bg-slate-100 px-4 py-2 rounded-xl text-sm font-black flex items-center gap-2"><Edit size={16} /> تعديل الشرح</button>
          <button type="button" onClick={onToggle} className="bg-slate-100 px-4 py-2 rounded-xl text-sm font-black flex items-center gap-2"><Eye size={16} /> {t.published === false ? 'أظهره للطلاب' : 'اخفيه'}</button>
          {t.audioUrl && <button type="button" onClick={onRemoveAudio} className="bg-red-50 text-red-600 px-4 py-2 rounded-xl text-sm font-black">شيل الصوت</button>}
        </div>
      </div>
      <div className="flex flex-col items-center justify-center bg-slate-50 rounded-2xl border p-3">
        <img alt={`QR ${t.title}`} src={qrUrl(link)} className="w-36 h-36" loading="lazy" />
        <p className="text-xs font-bold text-slate-500 mt-2">QR النص ده بس</p>
      </div>
    </div>
  );
}

export default function AdminBookTextsManager() {
  const [texts, setTexts] = useState(null);
  const [views, setViews] = useState({});
  const [busy, setBusy] = useState({});
  const [progress, setProgress] = useState({});
  const [editing, setEditing] = useState(null);
  const [bulk, setBulk] = useState('');
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    try {
      const list = await listBookTexts();
      setTexts(list);
      countBookTextViews(list.map((t) => t.id)).then(setViews).catch(() => {});
    } catch (e) { console.error(e); setTexts([]); notify('ما قدرتش أحمّل النصوص. اتأكد إن قواعد Firestore الجديدة اتنشرت.', 'error'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const patchLocal = (id, patch) => setTexts((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  const runImport = async (overwrite) => {
    if (overwrite && !platformConfirm('هيرجّع النص والشرح زي ما في الكتاب (الصوت والإخفاء مش هيتغيروا). أكمّل؟')) return;
    const { BOOK_TEXTS_SEED } = await import('./bookTexts.seed.js');
    const n = await importBookTexts(BOOK_TEXTS_SEED, { overwrite, existing: texts || [] });
    notify(n ? `اتضاف/اتحدّث ${AN(n)} نص.` : 'كل النصوص موجودة بالفعل.', 'success');
    load();
  };

  const withBusy = async (id, fn) => {
    setBusy((b) => ({ ...b, [id]: true }));
    setProgress((p) => ({ ...p, [id]: 0 }));
    try { return await fn((pct) => setProgress((p) => ({ ...p, [id]: pct }))); } finally { setBusy((b) => ({ ...b, [id]: false })); }
  };

  const saveAudio = async (t, up) => {
    const patch = { audioUrl: up.url, audioPublicId: up.publicId || '', audioBytes: up.bytes || 0 };
    await saveBookText(t.id, patch);
    patchLocal(t.id, patch);
  };

  const uploadFile = (t, file) => withBusy(t.id, async (onProgress) => {
    try {
      const up = await uploadToCloudinary(file, { kind: 'video', folder: FOLDER, onProgress });
      await saveAudio(t, up);
      notify(`اترفع صوت «${t.title}».`, 'success');
    } catch (e) { notify(e.message || 'الرفع ما نجحش.', 'error'); }
  });

  const fromDrive = (t, url) => withBusy(t.id, async (onProgress) => {
    try {
      if (url !== t.driveUrl) { await saveBookText(t.id, { driveUrl: url }); patchLocal(t.id, { driveUrl: url }); }
      const up = await uploadRemoteUrlToCloudinary(driveDownloadUrl(url), { folder: FOLDER, onProgress });
      await saveAudio(t, up);
      return true;
    } catch (e) {
      notify(`«${t.title}»: ما قدرتش أنقله من درايف. اتأكد إن الملف متشارك «أي حد معاه اللينك»، أو نزّله وارفعه بزرار «ارفع ملف صوت». (${e.message || ''})`, 'error');
      return false;
    }
  });

  const moveAllFromDrive = async () => {
    const todo = (texts || []).filter((t) => !t.audioUrl && driveIdFrom(t.driveUrl));
    if (!todo.length) { notify('مفيش نصوص محتاجة نقل من درايف.', 'info'); return; }
    let ok = 0;
    for (let i = 0; i < todo.length; i += 1) {
      setBulk(`بينقل ${AN(i + 1)} من ${AN(todo.length)}: ${todo[i].title}`);
      if (await fromDrive(todo[i], todo[i].driveUrl)) ok += 1;
    }
    setBulk('');
    notify(`اتنقل ${AN(ok)} من ${AN(todo.length)} ملف صوت من درايف للمنصة.`, ok === todo.length ? 'success' : 'warning');
  };

  const toggle = async (t) => { const published = t.published === false; await saveBookText(t.id, { published }); patchLocal(t.id, { published }); };
  const removeAudio = async (t) => {
    if (!platformConfirm(`تشيل الصوت من «${t.title}»؟ (الملف نفسه هيفضل على Cloudinary)`)) return;
    await saveBookText(t.id, { audioUrl: '', audioPublicId: '' }); patchLocal(t.id, { audioUrl: '', audioPublicId: '' });
  };

  const units = useMemo(() => {
    const list = (texts || []).filter((t) => !q || `${t.title} ${t.unit}`.includes(q.trim()));
    const map = new Map();
    list.forEach((t) => { const k = t.unit || 'نصوص'; if (!map.has(k)) map.set(k, []); map.get(k).push(t); });
    return [...map.entries()];
  }, [texts, q]);

  const total = texts?.length || 0;
  const withAudio = (texts || []).filter((t) => t.audioUrl).length;
  const opened = Object.values(views).reduce((s, n) => s + (n || 0), 0);

  return (
    <div className="space-y-6" dir="rtl">
      <div className="glass-panel p-4 md:p-6 rounded-3xl space-y-4">
        <div className="flex flex-col md:flex-row justify-between md:items-center gap-3">
          <div>
            <h2 className="text-2xl font-black text-blue-800 flex items-center gap-2"><QrCode /> نصوص الكتاب QR</h2>
            <p className="text-sm text-slate-500 mt-1">كل نص له رابط وQR لوحده. الطالب يمسح الكود، يدخل بحسابه، يلاقي النص ده بس: الصوت جوه المنصة، والنص، والشرح بيت بيت. وبيتسجّل عنده في «نصوصي».</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {total === 0
              ? <button type="button" onClick={() => runImport(false)} className="bg-blue-700 text-white px-5 py-3 rounded-2xl font-black flex items-center gap-2"><BookOpen size={18} /> استورد نصوص «أركان» (١٦ نص)</button>
              : <>
                  <button type="button" disabled={Boolean(bulk)} onClick={moveAllFromDrive} className="bg-amber-500 text-white px-4 py-3 rounded-2xl font-black flex items-center gap-2 disabled:opacity-60"><RefreshCw size={18} /> انقل كل الصوتيات من درايف</button>
                  <button type="button" onClick={() => runImport(false)} className="bg-slate-100 px-4 py-3 rounded-2xl font-black text-sm">ضيف النصوص الناقصة</button>
                  <button type="button" onClick={() => runImport(true)} className="bg-slate-100 px-4 py-3 rounded-2xl font-black text-sm">رجّع الشرح زي الكتاب</button>
                </>}
          </div>
        </div>
        {total > 0 && (
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="bg-white rounded-2xl border p-3"><b className="text-2xl block">{AN(total)}</b><span className="text-xs text-slate-500">نص</span></div>
            <div className="bg-white rounded-2xl border p-3"><b className="text-2xl block">{AN(withAudio)}</b><span className="text-xs text-slate-500">صوته على المنصة</span></div>
            <div className="bg-white rounded-2xl border p-3"><b className="text-2xl block">{AN(opened)}</b><span className="text-xs text-slate-500">مرة فتح طلاب</span></div>
          </div>
        )}
        {bulk && <p className="font-bold text-amber-700 flex items-center gap-2" role="status"><Loader2 size={16} className="animate-spin" /> {bulk}</p>}
        {total > 0 && <input type="search" className="border p-3 rounded-xl w-full" placeholder="دوّر على نص" aria-label="دوّر على نص" value={q} onChange={(e) => setQ(e.target.value)} />}
      </div>

      {texts === null && <p className="text-center text-slate-500 py-8 flex items-center justify-center gap-2"><Loader2 className="animate-spin" /> بيحمّل…</p>}
      {texts && total === 0 && <p className="text-center text-slate-500 bg-white rounded-2xl p-6">لسه مفيش نصوص. اضغط «استورد نصوص أركان» فوق.</p>}

      {units.map(([unit, list]) => (
        <section key={unit} className="glass-panel p-4 md:p-6 rounded-3xl space-y-4">
          <h3 className="font-black text-xl flex items-center gap-2"><BookOpen className="text-amber-600" /> {unit} <span className="text-xs bg-amber-50 text-amber-700 px-2 py-1 rounded-full">{AN(list.length)} نصوص</span></h3>
          {list.map((t) => (
            <TextCard
              key={t.id}
              t={t}
              views={views[t.id]}
              busy={Boolean(busy[t.id])}
              progress={progress[t.id]}
              onUpload={(f) => uploadFile(t, f)}
              onDrive={(url) => fromDrive(t, url).then((ok) => ok && notify(`اتنقل صوت «${t.title}» للمنصة.`, 'success'))}
              onDriveUrl={(url) => saveBookText(t.id, { driveUrl: url }).then(() => patchLocal(t.id, { driveUrl: url }))}
              onToggle={() => toggle(t)}
              onEdit={() => setEditing(t)}
              onRemoveAudio={() => removeAudio(t)}
            />
          ))}
        </section>
      ))}

      {editing && <Editor text={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}
