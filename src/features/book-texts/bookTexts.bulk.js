// قراءة نصوص كتير مرة واحدة: من ملف نصي بسيط (أو لصق من Word) أو من ملف JSON.
//
// الشكل البسيط: كل نص يبدأ بسطر «النص:»، وبعده أي سطور من دول بالترتيب اللي تحبه:
//   النص: ابن الرومي: حب الوطن
//   الوحدة: الأدب في العصر العباسي
//   المقدمة: كلام قبل ما نبدأ
//   البيت: الشطر الأول *** الشطر الثاني      (أو «السطر:» للنثر)
//   الشرح: شرح البيت اللي فوقه
//   الخلاصة: من الآخر
// السطر اللي من غير علامة بيتكمّل على اللي قبله.

const KEYS = [
  [/^(?:النص|العنوان|عنوان النص)$/, 'title'],
  [/^(?:الوحدة|الباب|الفصل)$/, 'unit'],
  [/^(?:الرقم|رقم النص)$/, 'no'],
  [/^(?:المقدمة|المقدمه|قبل ما نبدأ|التمهيد)$/, 'intro'],
  [/^(?:البيت|بيت|السطر|سطر|الفقرة|فقرة)$/, 'v'],
  [/^(?:الشرح|شرح|شرحه)$/, 'e'],
  [/^(?:الخلاصة|الخلاصه|من الآخر)$/, 'sum'],
];
const EN = (s) => String(s || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
/** «شطر *** شطر» / «شطر ** شطر» / «شطر ✽ شطر» → «شطر ✽ شطر» (the student page shows two hemistichs). */
export const normVerse = (v) => String(v || '').replace(/\s*(?:\*{2,}|✽|⁂)\s*/g, ' ✽ ').replace(/\s+/g, ' ').trim();

function keyOf(label) {
  const l = label.replace(/[ـ\s]+/g, ' ').trim();
  const hit = KEYS.find(([re]) => re.test(l));
  return hit ? hit[1] : null;
}

function clean(t, i) {
  const items = (Array.isArray(t.items) ? t.items : [])
    .map((it) => ({ v: normVerse(it.v ?? it.verse ?? it.line ?? ''), e: String(it.e ?? it.explain ?? it.sharh ?? '').trim() }))
    .filter((it) => it.v);
  // ملف جاهز فيه id ثابت (علشان الـQR يتطبع في الكتاب قبل الاستيراد): نحافظ عليه.
  const id = /^[a-z0-9]+-[a-z2-9]{10}$/.test(String(t.id || '')) ? String(t.id) : '';
  return {
    ...(id ? { id } : {}),
    title: String(t.title || '').trim(),
    unit: String(t.unit || '').trim(),
    no: Number(EN(t.no)) || i + 1,
    intro: String(t.intro || '').trim(),
    items,
    sum: String(t.sum || '').trim(),
  };
}

function parseSimple(raw) {
  const out = [];
  let cur = null;
  let last = null;
  const lines = String(raw || '').replace(/\r/g, '').split('\n');
  for (const line0 of lines) {
    const line = line0.trim();
    if (!line) continue;
    const m = /^([^:：]{1,14})[:：]\s*(.*)$/.exec(line);
    const key = m ? keyOf(m[1]) : null;
    const val = key ? m[2].trim() : line;
    if (key === 'title') {
      cur = { title: val, unit: out.length ? out[out.length - 1].unit : '', intro: '', items: [], sum: '' };
      out.push(cur);
      last = 'title';
      continue;
    }
    if (!cur) { cur = { title: '', unit: '', intro: '', items: [], sum: '' }; out.push(cur); }
    if (key === 'v') { cur.items.push({ v: val, e: '' }); last = 'v'; continue; }
    if (key === 'e') {
      if (!cur.items.length) cur.items.push({ v: '', e: '' });
      const it = cur.items[cur.items.length - 1];
      it.e = it.e ? `${it.e} ${val}` : val;
      last = 'e';
      continue;
    }
    if (key) { cur[key] = val; last = key; continue; }
    // a line without a label continues the previous one
    if (last === 'v') { const it = cur.items[cur.items.length - 1]; it.v = `${it.v} / ${val}`; } else if (last === 'e') { const it = cur.items[cur.items.length - 1]; it.e = `${it.e} ${val}`; } else if (last && last !== 'no') cur[last] = cur[last] ? `${cur[last]} ${val}` : val;
  }
  return out;
}

/** Text or JSON → [{ title, unit, no, intro, items: [{ v, e }], sum }] (+ problems to show the admin). */
export function parseBulkTexts(raw) {
  const s = String(raw || '').trim();
  if (!s) return { texts: [], problems: [] };
  let list;
  if (/^[[{]/.test(s)) {
    try {
      const j = JSON.parse(s);
      list = Array.isArray(j) ? j : (j.texts || j.items || []);
    } catch { return { texts: [], problems: ['ملف JSON فيه غلطة، اتأكد منه أو استخدم الشكل البسيط.'] }; }
  } else list = parseSimple(s);
  const texts = list.map(clean).filter((t) => t.title || t.items.length);
  const problems = [];
  texts.forEach((t, i) => {
    if (!t.title) problems.push(`النص رقم ${i + 1} من غير عنوان (سطر «النص:»).`);
    if (!t.items.length) problems.push(`«${t.title || i + 1}» مافيهوش ولا بيت (سطر «البيت:»).`);
  });
  return { texts, problems };
}

export const BULK_TEMPLATE = `النص: ابن الرومي: حب الوطن
الوحدة: الأدب في العصر العباسي
المقدمة: النهارده مع ابن الرومي، شاعر عباسي من بغداد…
البيت: ولي وطنٌ آليتُ ألّا أبيعَه *** وألّا أرى غيري له الدهرَ مالكا
الشرح: أنا ليّا وطن وحلفت أني عمري ما هبيعه. «آليت» يعني حلفت.
البيت: عهدتُ به شرخَ الشبابِ ونعمةً *** كنعمةِ قومٍ أصبحوا في ظلالِكا
الشرح: في البيت ده عشت أحلى أيام شبابي.
الخلاصة: حب الوطن جاي من الذكريات اللي عشناها فيه.

النص: عنوان النص التاني
البيت: …
الشرح: …
`;
