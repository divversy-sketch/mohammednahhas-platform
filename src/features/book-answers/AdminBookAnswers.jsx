// قسم «إجابات الكتاب QR» في صفحة الأدمن: ترفع ملف الإجابات (JSON)، وكل صفحة ليها كود QR خاص.
// الطالب بيشوف الإجابات مرة واحدة بس بعد مسح الكود (التفاصيل في api/book-answers.js).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ClipboardList, Download, Eye, Loader2, QrCode, RefreshCw, Trash2, Upload } from '../../shared/icons/lucide-shim.jsx';
import { platformConfirm, platformNotify } from '../../shared/core/platformShared.jsx';
import { qrUrl } from '../book-texts/bookTexts.qr.js';
import { toArabicDigits as AN } from '../book-texts/bookTexts.service.js';
import { bookAnswerScanLink, deleteBookAnswers, listBookAnswers, parseAnswersJson, publishBookAnswers, saveBookAnswers } from './bookAnswers.service.js';

const notify = (m, t = 'info') => platformNotify(m, t);

async function downloadZip(list) {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const rows = [['الترتيب', 'الجزء', 'الوحدة', 'الصفحة', 'العنوان', 'الرابط']];
  await Promise.all(list.map(async (p, i) => {
    const link = bookAnswerScanLink(p.id);
    const n = String(i + 1).padStart(3, '0');
    rows.push([n, p.part, p.unit, p.page, p.title, link]);
    zip.file(`${n} - صفحة ${p.page || ''} - ${p.id}.png`, await (await fetch(qrUrl(link, 600))).blob());
  }));
  rows.sort((a, b) => (a[0] === 'الترتيب' ? -1 : b[0] === 'الترتيب' ? 1 : a[0].localeCompare(b[0])));
  zip.file('روابط-الإجابات.csv', `\ufeff${rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')}`);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await zip.generateAsync({ type: 'blob' }));
  a.download = 'QR-الإجابات.zip';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export default function AdminBookAnswers() {
  const [list, setList] = useState(null);
  const [raw, setRaw] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const { pages, problems } = useMemo(() => (raw.trim() ? parseAnswersJson(raw) : { pages: [], problems: [] }), [raw]);

  const load = useCallback(() => {
    setError('');
    listBookAnswers().then(setList).catch((e) => { setList([]); setError(e.message); });
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!pages.length || problems.length) return;
    setBusy('بيحفظ الإجابات…');
    try {
      await saveBookAnswers(pages, (d, t) => setBusy(`بيحفظ الإجابات… ${AN(d)} من ${AN(t)} صفحة`));
      notify(`اتحفظت إجابات ${AN(pages.length)} صفحة.`, 'success');
      setRaw('');
      load();
    } catch (e) { notify(e.message, 'error'); } finally { setBusy(''); }
  };
  const remove = async (p) => {
    if (!(await platformConfirm(`تمسح إجابات «${p.title}»؟ الكود المطبوع هيبطّل يفتح حاجة.`))) return;
    await deleteBookAnswers([p.id]).then(load).catch((e) => notify(e.message, 'error'));
  };
  const toggle = (p) => publishBookAnswers([p.id], !p.published).then(load).catch((e) => notify(e.message, 'error'));
  const zip = async () => {
    setBusy('بيجهّز صور الـQR…');
    try { await downloadZip(list || []); } catch (e) { notify(e.message, 'error'); } finally { setBusy(''); }
  };

  const groups = useMemo(() => {
    const m = new Map();
    (list || []).forEach((p) => { const k = [p.part, p.unit].filter(Boolean).join(' – ') || 'بدون وحدة'; if (!m.has(k)) m.set(k, []); m.get(k).push(p); });
    return [...m.entries()];
  }, [list]);

  return (
    <section className="glass-panel p-4 md:p-6 rounded-3xl space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-black text-xl flex items-center gap-2"><ClipboardList className="text-teal-700" /> إجابات الكتاب QR <span className="text-xs bg-teal-50 text-teal-700 px-2 py-1 rounded-full">{AN((list || []).length)} صفحة</span></h3>
        <div className="flex gap-2 flex-wrap">
          <button type="button" className="px-4 py-2 rounded-xl border font-bold flex items-center gap-2" onClick={load}><RefreshCw size={16} /> تحديث</button>
          {list?.length > 0 && <button type="button" className="px-4 py-2 rounded-xl bg-teal-700 text-white font-bold flex items-center gap-2" onClick={zip} disabled={Boolean(busy)}><Download size={16} /> كل الأكواد ZIP</button>}
        </div>
      </div>
      <p className="text-sm text-slate-600">كل صفحة من الكتاب ليها كود. الطالب لما يمسحه بيشوف الإجابات مرة واحدة بس، ولو خرج من الصفحة أو عمل ريفريش لازم يمسح الكود تاني. الإجابات مش بتتقري من Firestore خالص غير من السيرفر.</p>
      {error && <p className="bg-red-50 text-red-700 rounded-2xl p-3 font-bold" role="alert">{error}</p>}

      <details className="bg-white rounded-2xl p-4 border">
        <summary className="font-bold cursor-pointer flex items-center gap-2"><Upload size={16} /> ضيف أو حدّث إجابات (ملف JSON)</summary>
        <div className="space-y-3 mt-3">
          <input type="file" multiple accept=".json,application/json" aria-label="ملفات الإجابات (ممكن تختار أكتر من ملف)" onChange={async (e) => {
            const files = [...(e.target.files || [])];
            if (!files.length) return;
            const all = [];
            for (const f of files) {
              try { const j = JSON.parse(await f.text()); all.push(...(Array.isArray(j) ? j : (j.answers || j.pages || []))); }
              catch { setError(`الملف «${f.name}» فيه غلطة.`); return; }
            }
            setRaw(JSON.stringify(all));
          }} />
          <p className="text-xs text-slate-500">تقدر تختار ملفات كل الأبواب مرة واحدة. الصفحة اللي ليها نفس الكود بتتحدّث، والكود المطبوع في الكتاب مش بيتغيّر.</p>
          <textarea className="border rounded-xl w-full p-3 font-mono text-xs" rows={6} dir="ltr" placeholder='[{"id":"ans-p1-…","title":"…","part":"الجزء الأول","unit":"النحو","page":"50","items":[{"n":1,"q":"…","a":"…","why":"…","not":"…"}]}]' value={raw} onChange={(e) => setRaw(e.target.value)} aria-label="الصق ملف الإجابات" />
          {pages.length > 0 && <p className="font-bold text-teal-700">{AN(pages.length)} صفحة · {AN(pages.reduce((s, p) => s + p.items.length, 0))} سؤال</p>}
          {problems.map((p) => <p key={p} className="text-amber-700 text-sm">{p}</p>)}
          <button type="button" className="px-5 py-2 rounded-xl bg-teal-700 text-white font-bold disabled:opacity-50" disabled={!pages.length || problems.length > 0 || Boolean(busy)} onClick={save}>احفظ الإجابات</button>
        </div>
      </details>

      {busy && <p className="font-bold text-amber-700 flex items-center gap-2" role="status"><Loader2 size={16} className="animate-spin" /> {busy}</p>}
      {list === null && <p className="text-slate-500 flex items-center gap-2"><Loader2 className="animate-spin" /> بيحمّل…</p>}

      {groups.map(([g, items]) => (
        <div key={g} className="space-y-2">
          <h4 className="font-black">{g} <span className="text-xs text-slate-500">({AN(items.length)})</span></h4>
          <div className="grid gap-2 md:grid-cols-2">
            {items.map((p) => (
              <div key={p.id} className="bg-white border rounded-2xl p-3 flex gap-3 items-center">
                <img src={qrUrl(bookAnswerScanLink(p.id), 120)} alt={`كود إجابات ${p.title}`} width={64} height={64} className="rounded-lg flex-none" loading="lazy" />
                <div className="flex-1 min-w-0">
                  <p className="font-bold truncate">{p.page ? `ص ${AN(p.page)} · ` : ''}{p.title}</p>
                  <p className="text-xs text-slate-500">{AN(p.count)} سؤال · {p.published ? 'شغّالة' : 'متخبية'}</p>
                </div>
                <button type="button" title="انسخ الرابط" aria-label="انسخ الرابط" className="p-2 rounded-lg border" onClick={() => navigator.clipboard?.writeText(bookAnswerScanLink(p.id)).then(() => notify('اتنسخ الرابط.', 'success'))}><QrCode size={16} /></button>
                <button type="button" title={p.published ? 'خبّيها' : 'اظهرها'} aria-label={p.published ? 'خبّيها' : 'اظهرها'} className="p-2 rounded-lg border" onClick={() => toggle(p)}><Eye size={16} /></button>
                <button type="button" title="امسح" aria-label="امسح" className="p-2 rounded-lg border text-red-600" onClick={() => remove(p)}><Trash2 size={16} /></button>
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
