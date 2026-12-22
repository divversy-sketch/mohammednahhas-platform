// صفحة الأدمن «نصوص الكتاب QR»: كل نص له رابط وQR خاص بيه على المنصة (/nus/<id>).
// من هنا: استيراد نصوص الكتاب، رفع الصوت على Cloudinary (أو نقله من درايف بضغطة)، نسخ الرابط، تحميل QR، إخفاء وتعديل.
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, ClipboardList, Download, Edit, Eye, ExternalLink, GraduationCap, Loader2, PlusCircle, QrCode, RefreshCw, Save, Sparkles, Trash2, Upload, UploadCloud, X } from '../../shared/icons/lucide-shim.jsx';
import { platformConfirm, platformNotify } from '../../shared/core/platformShared.jsx';
import { uploadRemoteUrlToCloudinary, uploadToCloudinary } from '../../services/cloudinaryUpload.js';
import {
  BOOK_GRADES, bookAudioUsage, bookGradeLabel, bookTextLink, cleanupBookAudio, countBookTextViews, deleteBookText, deleteBookTexts, destroyBookAudio,
  driveDownloadUrl, driveIdFrom, formatBytes, importBookTexts, legacyTexts, listBookTexts, newBookTextId, saveBookText, toArabicDigits as AN,
} from './bookTexts.service.js';
import { downloadQr, downloadQrZip, qrUrl } from './bookTexts.qr.js';
import BulkAddTexts from './AdminBookTextsBulkAdd.jsx';
import AdminBookAnswers from '../book-answers/AdminBookAnswers.jsx';

const FOLDER = 'nahhas-platform/book-texts';
const notify = (m, t = 'info') => platformNotify(m, t);
const GradeSelect = ({ value, onChange, className = '', label = 'الصف' }) => (
  <select aria-label={label} className={`border rounded-xl bg-white text-slate-900 ${className}`} value={value || 'all'} onChange={(e) => onChange(e.target.value)}>
    {BOOK_GRADES.map((g) => <option key={g} value={g}>{bookGradeLabel(g)}</option>)}
  </select>
);

/** Deletes the files from Cloudinary; if the server can't, says so and returns false (the caller still goes on). */
async function destroyFiles(list) {
  if (!list.some((t) => t.audioPublicId)) return true;
  try { await destroyBookAudio(list); return true; }
  catch (e) { notify(`الملف اتشال من المنصة بس لسه على Cloudinary: ${e.message}`, 'warning'); return false; }
}

function Badge({ ok, yes, no }) {
  return <span className={`text-xs px-2 py-1 rounded-full font-bold ${ok ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{ok ? yes : no}</span>;
}

function Editor({ text, onClose, onSaved }) {
  const [d, setD] = useState(() => ({
    title: text.title || '', unit: text.unit || '', no: text.no || 1, order: text.order ?? 99, intro: text.intro || '', sum: text.sum || '', grade: text.grade || 'all', bookTitle: text.bookTitle || '', kind: text.kind || 'poem',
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
          <label className="md:col-span-2 text-xs font-black text-slate-500">الوحدة<input className="border p-3 rounded-xl w-full text-base text-slate-900" value={d.unit} onChange={(e) => setD({ ...d, unit: e.target.value })} /></label>
          <label className="text-xs font-black text-slate-500">الصف<GradeSelect className="p-3 w-full text-base" value={d.grade} onChange={(grade) => setD({ ...d, grade })} /></label>
          <label className="text-xs font-black text-slate-500">اسم الكتاب<input className="border p-3 rounded-xl w-full text-base text-slate-900" value={d.bookTitle} onChange={(e) => setD({ ...d, bookTitle: e.target.value })} /></label>
          <label className="md:col-span-4 flex items-center gap-2 text-sm font-bold text-slate-700"><input type="checkbox" checked={d.kind === 'prose'} onChange={(e) => setD({ ...d, kind: e.target.checked ? 'prose' : 'poem' })} /> قطعة نثرية: الطالب يشوف شرح القطعة وتلخيصها بس، من غير صوت</label>
          <label className="md:col-span-4 text-xs font-black text-slate-500">المقدمة «قبل ما نبدأ»<textarea className="border p-3 rounded-xl w-full h-20 text-base text-slate-900" value={d.intro} onChange={(e) => setD({ ...d, intro: e.target.value })} /></label>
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

const AUDIO_EXT = /\.(mp3|m4a|wav|ogg|aac|opus|webm|mp4)$/i;
const EN = (s) => String(s || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

/** Which text a file belongs to: «nus5-1» in its name, else its number (01…16) = the text's place in the list. */
function guessText(name, texts) {
  const n = EN(name).toLowerCase();
  const byId = texts.find((t) => n.includes(String(t.id).toLowerCase()));
  if (byId) return byId.id;
  const num = (/(\d{1,3})/.exec(n) || [])[1];
  if (num) { const t = texts[Number(num) - 1]; if (t) return t.id; }
  const byTitle = texts.find((t) => String(t.title || '').split(/[:\s–-]+/).filter((w) => w.length > 3).some((w) => name.includes(w)));
  return byTitle ? byTitle.id : '';
}

/** Several audio files at once: drop them, check who goes where, upload all. */
function BulkUpload({ texts, onUploaded }) {
  const [rows, setRows] = useState([]);
  const [running, setRunning] = useState(false);
  const [drag, setDrag] = useState(false);
  const add = (files) => {
    const list = [...files].filter((f) => AUDIO_EXT.test(f.name) || String(f.type).startsWith('audio/'));
    if (!list.length) { notify('اختار ملفات صوت (mp3 أو m4a أو wav).', 'warning'); return; }
    list.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    setRows((r) => [...r, ...list.map((f) => ({ key: `${f.name}-${f.size}-${Math.random()}`, file: f, textId: guessText(f.name, texts), status: 'wait', pct: 0 }))]);
  };
  const set = (key, patch) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const run = async () => {
    const todo = rows.filter((r) => r.textId && r.status !== 'done');
    if (!todo.length) { notify('حدد كل ملف رايح لأنهي نص.', 'warning'); return; }
    setRunning(true);
    let ok = 0;
    for (const r of todo) {
      set(r.key, { status: 'up', pct: 0 });
      try {
        const up = await uploadToCloudinary(r.file, { kind: 'video', folder: FOLDER, onProgress: (pct) => set(r.key, { pct }) });
        await onUploaded(r.textId, up);
        set(r.key, { status: 'done', pct: 100 });
        ok += 1;
      } catch (e) { set(r.key, { status: 'err', err: e.message || 'ما اترفعش' }); }
    }
    setRunning(false);
    notify(`اترفع ${AN(ok)} من ${AN(todo.length)} ملف.`, ok === todo.length ? 'success' : 'warning');
  };
  return (
    <div className="glass-panel p-4 md:p-6 rounded-3xl space-y-3">
      <h3 className="font-black text-xl flex items-center gap-2"><UploadCloud className="text-teal-600" /> رفع كل الصوتيات مرة واحدة</h3>
      <label
        className={`block border-2 border-dashed rounded-3xl p-6 text-center cursor-pointer transition ${drag ? 'border-teal-500 bg-teal-50' : 'border-slate-300 bg-white'}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
      >
        <UploadCloud className="mx-auto text-teal-600" size={36} />
        <b className="block mt-2">اسحب ملفات الصوت هنا، أو اضغط واختارهم كلهم مرة واحدة</b>
        <span className="text-xs text-slate-500">لو اسم الملف فيه رقم النص (01، 02 … 16) هيتحط في مكانه لوحده، وتقدر تغيّره قبل الرفع.</span>
        <input type="file" multiple accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac" className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      </label>
      {rows.length > 0 && (
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.key} className="bg-white border rounded-2xl p-3 grid grid-cols-1 md:grid-cols-[1fr_1.2fr_auto] gap-2 items-center">
              <span className="text-sm font-bold break-all" dir="ltr">{r.file.name}</span>
              <select className="border p-2 rounded-xl bg-white text-sm" aria-label={`النص بتاع ${r.file.name}`} value={r.textId} disabled={running || r.status === 'done'} onChange={(e) => set(r.key, { textId: e.target.value })}>
                <option value="">— اختار النص —</option>
                {texts.map((t) => <option key={t.id} value={t.id}>{`نص ${AN(t.no)}: ${t.title}${t.audioUrl ? ' (له صوت)' : ''}`}</option>)}
              </select>
              <span className="text-xs font-black min-w-[110px] text-center">
                {r.status === 'wait' && <button type="button" disabled={running} className="text-red-600" onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))}>شيله</button>}
                {r.status === 'up' && <span className="text-teal-700">بيترفع {AN(r.pct || 0)}٪</span>}
                {r.status === 'done' && <span className="text-emerald-700">اترفع ✓</span>}
                {r.status === 'err' && <span className="text-red-600" title={r.err}>ما اترفعش ✗</span>}
              </span>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={running} onClick={run} className="bg-teal-700 text-white px-6 py-3 rounded-2xl font-black flex items-center gap-2 disabled:opacity-60">{running ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />} ارفع الكل ({AN(rows.filter((r) => r.textId && r.status !== 'done').length)})</button>
            <button type="button" disabled={running} onClick={() => setRows([])} className="bg-slate-100 px-4 py-3 rounded-2xl font-black text-sm">فضّي القائمة</button>
          </div>
        </div>
      )}
    </div>
  );
}

function NewText({ texts, grade, onCreated }) {
  const [open, setOpen] = useState(false);
  const blank = () => ({ title: '', unit: '', no: 1, grade: grade && grade !== 'all' ? grade : '1sec' });
  const [d, setD] = useState(blank);
  const create = async () => {
    if (!d.title.trim()) { notify('اكتب عنوان النص.', 'warning'); return; }
    const id = newBookTextId(d.grade);
    await saveBookText(id, { title: d.title.trim(), unit: d.unit.trim(), no: Number(d.no) || 1, grade: d.grade, order: (texts.length + 1) * 10, items: [], intro: '', sum: '', audioUrl: '', driveUrl: '', published: true });
    notify('اتضاف النص بـQR جديد. كمّل الأبيات والشرح من «تعديل الشرح».', 'success');
    setD(blank()); setOpen(false); onCreated();
  };
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="bg-slate-900 text-white px-4 py-3 rounded-2xl font-black flex items-center gap-2"><PlusCircle size={18} /> نص واحد</button>;
  return (
    <div className="w-full bg-white border rounded-2xl p-3 grid grid-cols-1 md:grid-cols-5 gap-2 items-end">
      <label className="text-xs font-black text-slate-500">الصف<GradeSelect className="p-2 w-full text-sm" value={d.grade} onChange={(g) => setD({ ...d, grade: g })} /></label>
      <label className="md:col-span-2 text-xs font-black text-slate-500">العنوان<input className="border p-2 rounded-xl w-full text-sm text-slate-900" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} /></label>
      <label className="text-xs font-black text-slate-500">الوحدة<input className="border p-2 rounded-xl w-full text-sm text-slate-900" value={d.unit} onChange={(e) => setD({ ...d, unit: e.target.value })} /></label>
      <div className="flex gap-2"><button type="button" onClick={create} className="bg-blue-700 text-white px-4 py-2 rounded-xl font-black text-sm">إضافة</button><button type="button" onClick={() => setOpen(false)} className="bg-slate-100 px-3 py-2 rounded-xl font-black text-sm">إلغاء</button></div>
    </div>
  );
}

function TextCard({ t, views, busy, progress, onUpload, onDrive, onDriveUrl, onToggle, onEdit, onRemoveAudio, onDelete, onGrade }) {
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
          <span className="text-xs bg-violet-50 text-violet-700 px-2 py-1 rounded-full font-bold flex items-center gap-1"><GraduationCap size={14} />
            <GradeSelect className="border-0 bg-transparent text-violet-700 font-bold text-xs p-0" label={`صف ${t.title}`} value={t.grade} onChange={onGrade} />
          </span>
          {t.audioBytes > 0 && <span className="text-xs bg-slate-50 text-slate-500 px-2 py-1 rounded-full font-bold" dir="ltr">{formatBytes(t.audioBytes)}</span>}
          {t.kind === 'prose' ? <Badge ok yes="قطعة نثرية: شرح وتلخيص بس" /> : <Badge ok={Boolean(t.audioUrl)} yes="الصوت على المنصة ✓" no="لسه من غير صوت" />}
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
          {t.audioUrl && <button type="button" onClick={onRemoveAudio} className="bg-red-50 text-red-600 px-4 py-2 rounded-xl text-sm font-black">احذف الصوت</button>}
          <button type="button" onClick={onDelete} className="bg-red-50 text-red-600 px-4 py-2 rounded-xl text-sm font-black flex items-center gap-2"><Trash2 size={16} /> احذف النص</button>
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
  const [grade, setGrade] = useState('');
  const [loadError, setLoadError] = useState(false);
  const [usage, setUsage] = useState(null); // { files, bytes, orphans, orphanBytes } | { error }
  const [cleaning, setCleaning] = useState(false);
  const refreshUsage = useCallback(() => { bookAudioUsage().then(setUsage).catch((e) => setUsage({ error: e.message })); }, []);

  const load = useCallback(async () => {
    try {
      let list = await listBookTexts();
      // the QR links now carry a secret code: move texts saved under the old ids (audio included)
      const { BOOK_TEXTS_SEED } = await import('./bookTexts.seed.js');
      const old = legacyTexts(BOOK_TEXTS_SEED, list);
      if (old.length) {
        await importBookTexts(old, { existing: list });
        notify(`اتنقل ${AN(old.length)} نص لروابط QR الجديدة (بالصوت بتاعه).`, 'success');
        list = await listBookTexts();
      }
      setTexts(list);
      setLoadError(false);
      countBookTextViews(list.map((t) => t.id)).then(setViews).catch(() => {});
    } catch (e) { console.error(e); setTexts([]); setLoadError(true); }
  }, []);
  useEffect(() => { load(); refreshUsage(); }, [load, refreshUsage]);

  const patchLocal = (id, patch) => setTexts((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  const runImport = async (overwrite) => {
    if (overwrite && !platformConfirm('هيرجّع النص والشرح زي ما في الكتاب (الصوت والإخفاء مش هيتغيروا). أكمّل؟')) return;
    const { BOOK_TEXTS_SEED } = await import('./bookTexts.seed.js');
    const n = await importBookTexts(BOOK_TEXTS_SEED, { overwrite, existing: texts || [] });
    notify(n ? `اتضاف/اتحدّث ${AN(n)} نص.` : 'كل النصوص موجودة بالفعل.', 'success');
    load();
  };

  // نصوص «أركان ٢٠٢٧» لتالتة ثانوي: الـ ids مطبوعة في QR الكتاب
  const [missing3, setMissing3] = useState(0);
  const [audio3, setAudio3] = useState([]);
  useEffect(() => {
    if (!texts) return;
    import('./bookTexts.seed3sec.js').then(({ BOOK_TEXTS_SEED_3SEC }) => {
      const byId = new Map(texts.map((t) => [t.id, t]));
      setMissing3(BOOK_TEXTS_SEED_3SEC.filter((t) => !byId.has(t.id)).length);
      // قصائد أركان ٢٠٢٧ اللي صوتها على درايف ولسه ما اتنقلش للمنصة
      setAudio3(BOOK_TEXTS_SEED_3SEC.filter((s) => {
        const t = byId.get(s.id);
        return t && s.driveUrl && !t.audioUrl;
      }).map((s) => ({ ...byId.get(s.id), driveUrl: s.driveUrl })));
    }).catch(() => {});
  }, [texts]);
  const runImport3 = async () => {
    const { BOOK_TEXTS_SEED_3SEC } = await import('./bookTexts.seed3sec.js');
    const n = await importBookTexts(BOOK_TEXTS_SEED_3SEC, { existing: texts || [] });
    if (n) setGrade('3sec');
    notify(n ? `اتضاف/اتحدّث ${AN(n)} نص.` : 'كل النصوص موجودة بالفعل.', 'success');
    load();
  };

  const withBusy = async (id, fn) => {
    setBusy((b) => ({ ...b, [id]: true }));
    setProgress((p) => ({ ...p, [id]: 0 }));
    try { return await fn((pct) => setProgress((p) => ({ ...p, [id]: pct }))); } finally { setBusy((b) => ({ ...b, [id]: false })); }
  };

  const saveAudio = async (t, up) => {
    const patch = { audioUrl: up.url, audioPublicId: up.publicId || '', audioBytes: up.bytes || 0, audioType: up.resourceType || 'video' };
    await saveBookText(t.id, patch);
    patchLocal(t.id, patch);
    // the old recording is replaced: delete its file so it doesn't keep taking space
    if (t.audioPublicId && t.audioPublicId !== patch.audioPublicId) destroyBookAudio([t]).catch(() => {});
    refreshUsage();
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
      notify(`«${t.title}»: ما قدرتش أنقله من درايف. اتأكد أن الملف متشارك «أي حد معاه اللينك»، أو نزّله وارفعه بزرار «ارفع ملف صوت». (${e.message || ''})`, 'error');
      return false;
    }
  });

  // يربط صوت كل قصيدة من فولدر درايف بتاعها وينقله للمنصة
  const linkAudio3 = async () => {
    let ok = 0;
    for (let i = 0; i < audio3.length; i += 1) {
      setBulk(`بينقل ${AN(i + 1)} من ${AN(audio3.length)}: ${audio3[i].title}`);
      if (await fromDrive({ ...audio3[i], driveUrl: '' }, audio3[i].driveUrl)) ok += 1;
    }
    setBulk('');
    notify(`اتنقل صوت ${AN(ok)} من ${AN(audio3.length)} قصيدة.`, ok === audio3.length ? 'success' : 'warning');
    load();
  };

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

  const scopeName = grade ? `نصوص ${bookGradeLabel(grade)}` : 'كل النصوص';
  const removeText = async (t) => {
    if (!platformConfirm(`تحذف «${t.title}» وملف الصوت بتاعه نهائي؟ الـQR بتاعه مش هيفتح حاجة تاني.`)) return;
    const ok = await destroyFiles([t]);
    await deleteBookText(t.id); setTexts((l) => l.filter((x) => x.id !== t.id));
    if (ok) notify('اتحذف النص وملف الصوت.', 'success');
    refreshUsage();
  };
  const removeAll = async () => {
    const list = shown;
    if (!list.length) return;
    if (!platformConfirm(`تحذف ${scopeName} (${AN(list.length)} نص) وكل الصوتيات بتاعتها من Cloudinary؟`)) return;
    if (!platformConfirm('متأكد؟ الحذف ده مالوش رجوع، والـQR بتاعتهم مش هتفتح تاني.')) return;
    const ok = await destroyFiles(list);
    const ids = new Set(list.map((t) => t.id));
    await deleteBookTexts([...ids]); setTexts((l) => l.filter((t) => !ids.has(t.id)));
    if (ok) notify(`اتحذف ${AN(ids.size)} نص وصوتياتهم.`, 'success');
    refreshUsage();
  };
  const removeAllAudio = async () => {
    const list = shown.filter((t) => t.audioUrl);
    if (!list.length || !platformConfirm(`تمسح صوت ${AN(list.length)} نص من Cloudinary نهائي؟ (النصوص نفسها هتفضل)`)) return;
    const ok = await destroyFiles(list);
    const clear = { audioUrl: '', audioPublicId: '', audioBytes: 0 };
    await Promise.all(list.map((t) => saveBookText(t.id, clear)));
    const ids = new Set(list.map((t) => t.id));
    setTexts((l) => l.map((t) => (ids.has(t.id) ? { ...t, ...clear } : t)));
    if (ok) notify(`اتمسح صوت ${AN(list.length)} نص من Cloudinary.`, 'success');
    refreshUsage();
  };
  const cleanup = async () => {
    if (!usage?.orphans || !platformConfirm(`تمسح ${AN(usage.orphans)} ملف صوت مش مربوطين بأي نص (${formatBytes(usage.orphanBytes)})؟`)) return;
    setCleaning(true);
    try { const r = await cleanupBookAudio(); notify(`اتمسح ${AN(r.deleted?.length || 0)} ملف ووفّرت ${formatBytes(r.freedBytes)}.`, 'success'); }
    catch (e) { notify(e.message, 'error'); } finally { setCleaning(false); refreshUsage(); }
  };
  const onBulkUploaded = async (id, up) => { const t = (texts || []).find((x) => x.id === id); if (t) await saveAudio(t, up); };

  const toggle = async (t) => { const published = t.published === false; await saveBookText(t.id, { published }); patchLocal(t.id, { published }); };
  const removeAudio = async (t) => {
    if (!platformConfirm(`تمسح صوت «${t.title}» من Cloudinary نهائي؟`)) return;
    const ok = await destroyFiles([t]);
    const clear = { audioUrl: '', audioPublicId: '', audioBytes: 0 };
    await saveBookText(t.id, clear); patchLocal(t.id, clear);
    if (ok) notify('اتمسح الصوت.', 'success');
    refreshUsage();
  };
  const changeGrade = async (t, g) => { await saveBookText(t.id, { grade: g }); patchLocal(t.id, { grade: g }); notify(`«${t.title}» بقى لـ ${bookGradeLabel(g)}.`, 'success'); };

  // (plain values: cheap, and the delete handlers above read «shown» when clicked)
  const gradeCounts = {};
  (texts || []).forEach((t) => { const g = t.grade || 'all'; gradeCounts[g] = (gradeCounts[g] || 0) + 1; });
  const shown = (texts || []).filter((t) => !grade || (t.grade || 'all') === grade);
  const unitMap = new Map();
  shown.filter((t) => !q || `${t.title} ${t.unit}`.includes(q.trim())).forEach((t) => {
    const k = `${grade ? '' : `${bookGradeLabel(t.grade)} · `}${t.unit || 'نصوص'}`;
    if (!unitMap.has(k)) unitMap.set(k, []);
    unitMap.get(k).push(t);
  });
  const units = [...unitMap.entries()];

  const total = texts?.length || 0;
  const withAudio = shown.filter((t) => t.audioUrl).length;
  const opened = shown.reduce((s, t) => s + (views[t.id] || 0), 0);
  const nextOrder = ((texts || []).reduce((m, t) => Math.max(m, Number(t.order) || 0), 0) || 0) + 10;

  return (
    <div className="space-y-6" dir="rtl">
      <div className="glass-panel p-4 md:p-6 rounded-3xl space-y-4">
        <div className="flex flex-col md:flex-row justify-between md:items-center gap-3">
          <div>
            <h2 className="text-2xl font-black text-blue-800 flex items-center gap-2"><QrCode /> نصوص الكتاب QR</h2>
            <p className="text-sm text-slate-500 mt-1">كل نص له رابط وQR لوحده فيه رمز سري. الطالب يمسح الكود، يدخل بحسابه، يلاقي النص ده بس: الصوت جوه المنصة، والنص، والشرح بيت بيت. ومفيش أي مكان في حسابه يفتح منه النصوص غير الكود.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {total === 0
              ? <button type="button" onClick={() => runImport(false)} className="bg-blue-700 text-white px-5 py-3 rounded-2xl font-black flex items-center gap-2"><BookOpen size={18} /> استورد نصوص «أركان» (١٦ نص)</button>
              : <>
                  <button type="button" disabled={Boolean(bulk)} onClick={moveAllFromDrive} className="bg-amber-500 text-white px-4 py-3 rounded-2xl font-black flex items-center gap-2 disabled:opacity-60"><RefreshCw size={18} /> انقل كل الصوتيات من درايف</button>
                  <button type="button" onClick={() => runImport(false)} className="bg-slate-100 px-4 py-3 rounded-2xl font-black text-sm">ضيف النصوص الناقصة</button>
                  <button type="button" onClick={() => runImport(true)} className="bg-slate-100 px-4 py-3 rounded-2xl font-black text-sm">رجّع الشرح زي الكتاب</button>
                </>}
            {missing3 > 0 && <button type="button" onClick={runImport3} className="bg-violet-700 text-white px-4 py-3 rounded-2xl font-black flex items-center gap-2"><GraduationCap size={18} /> استورد نصوص «أركان ٢٠٢٧» لتالتة ثانوي ({AN(missing3)} نص)</button>}
            {audio3.length > 0 && <button type="button" disabled={Boolean(bulk)} onClick={linkAudio3} className="bg-emerald-600 text-white px-4 py-3 rounded-2xl font-black flex items-center gap-2 disabled:opacity-60"><RefreshCw size={18} /> حط صوت قصائد «أركان ٢٠٢٧» ({AN(audio3.length)} قصيدة)</button>}
            <NewText texts={texts || []} grade={grade} onCreated={load} />
          </div>
        </div>
        <BulkAddTexts key={grade || 'x'} defaultGrade={grade || '1sec'} nextOrder={nextOrder} onDone={() => { load(); refreshUsage(); }} />
        {total > 0 && (
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="الصف">
            <button type="button" role="tab" aria-selected={!grade} onClick={() => setGrade('')} className={`px-4 py-2 rounded-full text-sm font-black ${!grade ? 'bg-violet-700 text-white' : 'bg-white border'}`}>كل الصفوف ({AN(total)})</button>
            {BOOK_GRADES.filter((g) => gradeCounts[g]).map((g) => (
              <button key={g} type="button" role="tab" aria-selected={grade === g} onClick={() => setGrade(g)} className={`px-4 py-2 rounded-full text-sm font-black flex items-center gap-1 ${grade === g ? 'bg-violet-700 text-white' : 'bg-white border'}`}><GraduationCap size={14} /> {bookGradeLabel(g)} ({AN(gradeCounts[g])})</button>
            ))}
          </div>
        )}
        {total > 0 && (
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="bg-white rounded-2xl border p-3"><b className="text-2xl block">{AN(shown.length)}</b><span className="text-xs text-slate-500">نص</span></div>
            <div className="bg-white rounded-2xl border p-3"><b className="text-2xl block">{AN(withAudio)}</b><span className="text-xs text-slate-500">صوته على المنصة</span></div>
            <div className="bg-white rounded-2xl border p-3"><b className="text-2xl block">{AN(opened)}</b><span className="text-xs text-slate-500">مرة فتح طلاب</span></div>
          </div>
        )}
        <div className="bg-white rounded-2xl border p-3 flex flex-col md:flex-row md:items-center gap-3 justify-between">
          <div className="text-sm">
            <b className="flex items-center gap-2"><UploadCloud size={16} className="text-teal-600" /> مساحة صوتيات النصوص على Cloudinary</b>
            {!usage && <span className="text-slate-500">بيحسب…</span>}
            {usage?.error && <span className="text-red-600 block">{usage.error}</span>}
            {usage && !usage.error && <span className="text-slate-600 block">{AN(usage.files)} ملف · {formatBytes(usage.bytes)}{usage.orphans ? ` · منهم ${AN(usage.orphans)} ملف مش مربوط بأي نص (${formatBytes(usage.orphanBytes)})` : ' · مفيش ملفات زيادة'}</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            {usage?.orphans > 0 && <button type="button" disabled={cleaning} onClick={cleanup} className="bg-teal-700 text-white px-4 py-2 rounded-xl text-sm font-black flex items-center gap-2 disabled:opacity-60">{cleaning ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />} نضّف الملفات الزيادة</button>}
            {shown.length > 0 && <>
              <button type="button" onClick={() => downloadQrZip(shown, `QR-${scopeName}`)} className="bg-blue-100 text-blue-700 px-4 py-2 rounded-xl text-sm font-black flex items-center gap-2"><Download size={16} /> كل الـQR (ZIP)</button>
              <button type="button" onClick={removeAllAudio} className="bg-red-50 text-red-600 px-4 py-2 rounded-xl text-sm font-black">امسح صوتيات {scopeName}</button>
              <button type="button" onClick={removeAll} className="bg-red-600 text-white px-4 py-2 rounded-xl text-sm font-black flex items-center gap-2"><Trash2 size={16} /> احذف {scopeName}</button>
            </>}
          </div>
        </div>
        {loadError && (
          <div className="bg-red-50 text-red-700 rounded-2xl p-4 font-bold flex gap-2" role="alert"><AlertTriangle className="flex-none" />
            <span>ما قدرتش أقرا النصوص من Firestore. غالبًا قواعد Firestore الجديدة لسه ما اتنشرتش: افتح Firebase Console ← Firestore Database ← Rules، وضيف قواعد «book_texts» واضغط Publish، وبعدين اعمل تحديث للصفحة.</span>
          </div>
        )}
        {bulk && <p className="font-bold text-amber-700 flex items-center gap-2" role="status"><Loader2 size={16} className="animate-spin" /> {bulk}</p>}
        {total > 0 && <input type="search" className="border p-3 rounded-xl w-full" placeholder="دوّر على نص" aria-label="دوّر على نص" value={q} onChange={(e) => setQ(e.target.value)} />}
      </div>

      {texts === null && <p className="text-center text-slate-500 py-8 flex items-center justify-center gap-2"><Loader2 className="animate-spin" /> بيحمّل…</p>}
      {texts && total === 0 && <p className="text-center text-slate-500 bg-white rounded-2xl p-6">لسه مفيش نصوص. اضغط «استورد نصوص أركان» فوق.</p>}

      {shown.length > 0 && <BulkUpload key={grade || 'all'} texts={shown} onUploaded={onBulkUploaded} />}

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
              onDelete={() => removeText(t)}
              onGrade={(g) => changeGrade(t, g)}
            />
          ))}
        </section>
      ))}

      <AdminBookAnswers />

      {editing && <Editor text={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}
