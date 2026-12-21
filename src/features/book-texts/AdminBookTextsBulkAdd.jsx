// «ضيف نصوص كتاب جديد» دفعة واحدة: تختار الصف، تلصق النصوص (أو ترفع ملفها)، تسحب ملفات الصوت،
// وزرار واحد يعمل كل النصوص بروابط سرية جديدة ويرفع الصوت ويطلّعلك كل الـQR في ملف واحد.
import { useMemo, useState } from 'react';
import { BookOpen, Download, FileText, Loader2, PlusCircle, UploadCloud, X } from '../../shared/icons/lucide-shim.jsx';
import { platformNotify } from '../../shared/core/platformShared.jsx';
import { uploadToCloudinary } from '../../services/cloudinaryUpload.js';
import { BULK_TEMPLATE, parseBulkTexts } from './bookTexts.bulk.js';
import { BOOK_GRADES, bookGradeLabel, bookTextLink, newBookTextId, saveBookText, toArabicDigits as AN } from './bookTexts.service.js';
import { downloadQrZip } from './bookTexts.qr.js';

const FOLDER = 'nahhas-platform/book-texts';
const AUDIO_EXT = /\.(mp3|m4a|wav|ogg|aac|opus|webm|mp4)$/i;
const EN = (s) => String(s || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const notify = (m, t = 'info') => platformNotify(m, t);

function saveFile(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** The file's number (01, 02 …) = the text's place in the pasted list. */
function guessIndex(name, texts) {
  const num = (/(\d{1,3})/.exec(EN(name)) || [])[1];
  if (num && texts[Number(num) - 1]) return Number(num) - 1;
  const i = texts.findIndex((t) => t.title.split(/[:\s–-]+/).filter((w) => w.length > 3).some((w) => name.includes(w)));
  return i;
}

export default function BulkAddTexts({ defaultGrade = '1sec', nextOrder = 10, onDone }) {
  const [open, setOpen] = useState(false);
  const [grade, setGrade] = useState(defaultGrade === 'all' ? '1sec' : defaultGrade);
  const [book, setBook] = useState('');
  const [raw, setRaw] = useState('');
  const [audio, setAudio] = useState([]); // [{ key, file, idx }]
  const [running, setRunning] = useState('');
  const [made, setMade] = useState([]);
  const [drag, setDrag] = useState(false);
  const { texts, problems } = useMemo(() => parseBulkTexts(raw), [raw]);

  const readFile = async (f) => {
    if (!f) return;
    if (/\.docx?$/i.test(f.name)) { notify('افتح ملف الوورد، انسخ كل اللي فيه (Ctrl+A ثم Ctrl+C) والصقه في المربع.', 'warning'); return; }
    setRaw(await f.text());
  };
  const addAudio = (files) => {
    const list = [...files].filter((f) => AUDIO_EXT.test(f.name) || String(f.type).startsWith('audio/'));
    if (!list.length) { notify('اختار ملفات صوت (mp3 أو m4a أو wav).', 'warning'); return; }
    list.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    setAudio((r) => [...r, ...list.map((f) => ({ key: `${f.name}-${f.size}-${Math.random()}`, file: f, idx: guessIndex(f.name, texts) }))]);
  };
  const audioFor = (i) => audio.find((a) => a.idx === i);

  const run = async () => {
    if (!texts.length) { notify('الصق النصوص الأول.', 'warning'); return; }
    if (problems.length) { notify('صلّح الملاحظات اللي تحت الأول.', 'warning'); return; }
    const out = [];
    try {
      for (let i = 0; i < texts.length; i += 1) {
        const t = texts[i];
        const id = t.id || newBookTextId(grade);
        setRunning(`بيضيف ${AN(i + 1)} من ${AN(texts.length)}: ${t.title}`);
        const doc = {
          ...t, grade, bookTitle: book.trim(), order: nextOrder + i * 10,
          published: true, audioUrl: '', audioPublicId: '', driveUrl: '', createdAt: new Date(),
        };
        const a = audioFor(i);
        if (a) {
          setRunning(`بيرفع صوت ${AN(i + 1)} من ${AN(texts.length)}: ${t.title}`);
          try {
            const up = await uploadToCloudinary(a.file, { kind: 'video', folder: FOLDER, onProgress: (p) => setRunning(`بيرفع صوت «${t.title}» ${AN(p || 0)}٪`) });
            Object.assign(doc, { audioUrl: up.url, audioPublicId: up.publicId || '', audioBytes: up.bytes || 0, audioType: up.resourceType || 'video' });
          } catch (e) { notify(`صوت «${t.title}» ما اترفعش (${e.message || ''}). النص اتضاف وتقدر ترفع صوته بعدين.`, 'warning'); }
        }
        await saveBookText(id, doc);
        out.push({ id, ...doc });
      }
      setMade(out);
      setRaw(''); setAudio([]);
      notify(`اتضاف ${AN(out.length)} نص لـ ${bookGradeLabel(grade)}.`, 'success');
      onDone?.();
    } catch (e) {
      console.error(e);
      setMade(out);
      notify(`وقف بعد ${AN(out.length)} نص: ${e.message || 'حصلت مشكلة'}`, 'error');
      onDone?.();
    } finally { setRunning(''); }
  };

  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="bg-emerald-600 text-white px-5 py-3 rounded-2xl font-black flex items-center gap-2"><PlusCircle size={18} /> ضيف نصوص كتاب جديد</button>;
  }
  return (
    <div className="w-full bg-white border-2 border-emerald-200 rounded-3xl p-4 md:p-5 space-y-4" dir="rtl">
      <div className="flex items-center justify-between">
        <h3 className="font-black text-xl flex items-center gap-2"><BookOpen className="text-emerald-600" /> ضيف نصوص كتاب جديد مرة واحدة</h3>
        <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق" className="p-2 rounded-xl hover:bg-slate-100"><X /></button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="text-xs font-black text-slate-500">١. الصف اللي النصوص دي ليه
          <select className="border p-3 rounded-xl w-full bg-white text-base text-slate-900" value={grade} onChange={(e) => setGrade(e.target.value)}>
            {BOOK_GRADES.map((g) => <option key={g} value={g}>{bookGradeLabel(g)}</option>)}
          </select>
        </label>
        <label className="text-xs font-black text-slate-500">اسم الكتاب (بيظهر تحت في صفحة الطالب)
          <input className="border p-3 rounded-xl w-full text-base text-slate-900" placeholder="مثلًا: أركان – الترم الأول" value={book} onChange={(e) => setBook(e.target.value)} />
        </label>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <b className="text-sm">٢. الصق النصوص هنا (أو ارفع ملفها)</b>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setRaw(BULK_TEMPLATE)} className="bg-slate-100 px-3 py-2 rounded-xl text-xs font-black">وريني مثال</button>
            <button type="button" onClick={() => saveFile('نموذج-نصوص.txt', BULK_TEMPLATE)} className="bg-slate-100 px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1"><Download size={14} /> حمّل النموذج</button>
            <label className="bg-slate-100 px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1 cursor-pointer"><FileText size={14} /> ارفع ملف (txt أو json)
              <input type="file" accept=".txt,.json,.md,text/plain,application/json" className="sr-only" onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          </div>
        </div>
        <textarea dir="rtl" className="border p-3 rounded-2xl w-full h-56 text-sm leading-7 font-mono" aria-label="النصوص" placeholder={'النص: عنوان النص\nالوحدة: …\nالبيت: الشطر الأول *** الشطر الثاني\nالشرح: …'} value={raw} onChange={(e) => setRaw(e.target.value)} />
        <p className="text-xs text-slate-500">كل نص يبدأ بسطر «النص:». بعده «الوحدة:» و«المقدمة:» و«البيت:» (الشطرين بينهم ***) و«الشرح:» تحت كل بيت و«الخلاصة:». للنثر اكتب «السطر:» بدل «البيت:».</p>
        {problems.length > 0 && <ul className="bg-amber-50 text-amber-800 rounded-2xl p-3 text-sm font-bold list-disc pr-6">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      </div>

      {texts.length > 0 && (
        <div className="space-y-2">
          <b className="text-sm">٣. اسحب ملفات الصوت (اختياري): الملف اللي اسمه فيه 01 يروح للنص الأول وهكذا</b>
          <label
            className={`block border-2 border-dashed rounded-2xl p-4 text-center cursor-pointer ${drag ? 'border-emerald-500 bg-emerald-50' : 'border-slate-300'}`}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); addAudio(e.dataTransfer.files); }}
          >
            <UploadCloud className="mx-auto text-emerald-600" />
            <span className="text-sm font-bold">اسحب الصوتيات هنا أو اضغط واختارهم كلهم</span>
            <input type="file" multiple accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac" className="sr-only" onChange={(e) => { addAudio(e.target.files); e.target.value = ''; }} />
          </label>
          <div className="border rounded-2xl divide-y">
            {texts.map((t, i) => {
              const a = audioFor(i);
              return (
                <div key={i} className="p-3 grid grid-cols-1 md:grid-cols-[1fr_1fr] gap-2 items-center">
                  <div><b className="text-sm">{AN(i + 1)}. {t.title}</b><span className="text-xs text-slate-500 block">{t.unit || 'من غير وحدة'} · {AN(t.items.length)} {t.items[0]?.v.includes('✽') ? 'بيت' : 'سطر'}</span></div>
                  <select className="border p-2 rounded-xl bg-white text-xs" aria-label={`صوت ${t.title}`} value={a?.key || ''}
                    onChange={(e) => setAudio((r) => r.map((x) => (x.key === e.target.value ? { ...x, idx: i } : x.idx === i ? { ...x, idx: -1 } : x)))}>
                    <option value="">— من غير صوت دلوقتي —</option>
                    {audio.map((x) => <option key={x.key} value={x.key}>{x.file.name}</option>)}
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 items-center">
        <button type="button" disabled={Boolean(running) || !texts.length} onClick={run} className="bg-emerald-600 text-white px-6 py-3 rounded-2xl font-black flex items-center gap-2 disabled:opacity-50">
          {running ? <Loader2 size={18} className="animate-spin" /> : <PlusCircle size={18} />} ضيف {AN(texts.length)} نص لـ {bookGradeLabel(grade)}
        </button>
        {running && <span className="text-sm font-bold text-emerald-700" role="status">{running}</span>}
      </div>

      {made.length > 0 && (
        <div className="bg-emerald-50 rounded-2xl p-4 space-y-2">
          <b>اتضاف {AN(made.length)} نص. كل نص له QR جديد سري، حطهم في الكتاب:</b>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => downloadQrZip(made, `QR-${book.trim() || bookGradeLabel(grade)}`)} className="bg-emerald-700 text-white px-4 py-2 rounded-xl text-sm font-black flex items-center gap-2"><Download size={16} /> حمّل كل الـQR (ملف ZIP)</button>
          </div>
          <ul className="text-xs space-y-1">{made.map((t) => <li key={t.id}><b>{t.title}</b> <code dir="ltr" className="select-all">{bookTextLink(t.id)}</code></li>)}</ul>
        </div>
      )}
    </div>
  );
}
