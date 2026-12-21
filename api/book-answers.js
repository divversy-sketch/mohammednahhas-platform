// إجابات الكتاب بكود QR: الإجابات بتفتح مرة واحدة بس، مباشرة بعد مسح الكود.
//
// الكود المطبوع في الكتاب = /a/<id>  (vercel.json بيحوّله لـ GET /api/book-answers?go=<id>).
//  1) GET ?go=<id>: بيعمل «تذكرة» جديدة صالحة ١٥ دقيقة ولمرة واحدة، ويحوّل الطالب لـ /ans/<id>#t=<تذكرة>.
//  2) الصفحة بتشيل التذكرة من الرابط فورًا، وبعد تسجيل الدخول تبعتها هنا: POST { action: 'open', token }.
//     السيرفر بيعلّم التذكرة إنها اتستخدمت ويرجّع الإجابات. ريفريش أو رجوع أو لينك متبعت = مفيش تذكرة = مفيش إجابات.
//  الإجابات نفسها في book_answers، والطالب ما يقدرش يقراها من Firestore (الـ Admin SDK بس).
//  الأدمن: POST { action: 'list' | 'save' | 'delete' }.
import { assertAdminRequest, assertAuthenticatedRequest, getFirebaseAdmin, sendApiError } from './_firebaseAdmin.js';
import { randomBytes } from 'node:crypto';

const ANSWERS = 'book_answers';
const TOKENS = 'book_answer_tokens';
const VIEWS = 'book_answer_views';
const TOKEN_MINUTES = 15;
const ID_RE = /^[A-Za-z0-9_-]{4,60}$/;

const db = () => getFirebaseAdmin().firestore();
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch { return {}; }
}

async function go(req, res) {
  const id = String(req.query?.go || '');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (!ID_RE.test(id)) return res.redirect(302, '/ans/missing');
  const snap = await db().collection(ANSWERS).doc(id).get();
  if (!snap.exists || snap.get('published') === false) return res.redirect(302, `/ans/${id}`);
  const token = randomBytes(18).toString('base64url');
  const now = Date.now();
  await db().collection(TOKENS).doc(token).set({
    answerId: id, used: false, createdAt: new Date(now), expiresAt: new Date(now + TOKEN_MINUTES * 60 * 1000),
    ua: String(req.headers['user-agent'] || '').slice(0, 200),
  });
  return res.redirect(302, `/ans/${id}#t=${token}`);
}

async function open(req, res, data) {
  const who = await assertAuthenticatedRequest(req);
  const token = String(data.token || '');
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(token)) throw fail('امسح الكود اللي في الكتاب تاني.', 410);
  const ref = db().collection(TOKENS).doc(token);
  const answerId = await db().runTransaction(async (tx) => {
    const t = await tx.get(ref);
    if (!t.exists) throw fail('امسح الكود اللي في الكتاب تاني.', 410);
    const d = t.data();
    if (d.used) throw fail('الكود ده اتفتح قبل كده. امسح الكود اللي في الكتاب تاني علشان تشوف الإجابات.', 410);
    if (d.expiresAt?.toDate?.() < new Date()) throw fail('وقت الكود خلص. امسحه تاني من الكتاب.', 410);
    tx.update(ref, { used: true, usedAt: new Date(), usedBy: who.uid });
    return d.answerId;
  });
  const snap = await db().collection(ANSWERS).doc(answerId).get();
  if (!snap.exists || (snap.get('published') === false && who.role !== 'admin')) throw fail('الإجابات دي لسه مش متاحة.', 404);
  const a = snap.data();
  const grade = who.user?.grade;
  if (who.role !== 'admin' && a.grade && a.grade !== 'all' && grade && a.grade !== grade) throw fail('الإجابات دي لصف تاني غير صفك.', 403);
  const FieldValue = getFirebaseAdmin().firestore.FieldValue;
  await db().collection(VIEWS).doc(`${answerId}_${who.uid}`).set({
    answerId, userId: who.uid, studentName: who.user?.name || '', grade: grade || '', title: a.title || '',
    count: FieldValue.increment(1), lastOpenedAt: new Date(),
  }, { merge: true }).catch(() => {});
  return res.status(200).json({
    ok: true,
    answer: { id: answerId, title: a.title || '', part: a.part || '', unit: a.unit || '', page: a.page || '', bookTitle: a.bookTitle || '', note: a.note || '', items: Array.isArray(a.items) ? a.items : [] },
  });
}

const cleanItem = (it) => ({
  n: String(it?.n ?? '').slice(0, 20),
  q: String(it?.q ?? '').slice(0, 4000),
  a: String(it?.a ?? '').slice(0, 2000),
  why: String(it?.why ?? '').slice(0, 4000),
  not: String(it?.not ?? '').slice(0, 4000),
});

async function admin(req, res, data) {
  await assertAdminRequest(req, 'manage_content');
  const col = db().collection(ANSWERS);
  if (data.action === 'list') {
    const snap = await col.get();
    const list = snap.docs.map((d) => {
      const x = d.data();
      return { id: d.id, title: x.title || '', part: x.part || '', unit: x.unit || '', page: x.page || '', order: x.order ?? 999, grade: x.grade || 'all', published: x.published !== false, count: Array.isArray(x.items) ? x.items.length : 0 };
    }).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    return res.status(200).json({ ok: true, list });
  }
  if (data.action === 'save') {
    const list = Array.isArray(data.answers) ? data.answers : [];
    if (!list.length || list.length > 1000) throw fail('ابعت من ١ لـ ١٠٠٠ صفحة إجابات.');
    for (let i = 0; i < list.length; i += 400) {
      const batch = db().batch();
      list.slice(i, i + 400).forEach((p, k) => {
        const id = String(p.id || '');
        if (!ID_RE.test(id)) throw fail(`رقم الصفحة ${i + k + 1} مالوش id صالح.`);
        batch.set(col.doc(id), {
          title: String(p.title || '').slice(0, 200), part: String(p.part || '').slice(0, 100), unit: String(p.unit || '').slice(0, 200),
          page: String(p.page ?? '').slice(0, 20), order: Number(p.order) || i + k, grade: String(p.grade || 'all'), bookTitle: String(p.bookTitle || '').slice(0, 200),
          note: String(p.note || '').slice(0, 2000), published: p.published !== false,
          items: (Array.isArray(p.items) ? p.items : []).slice(0, 300).map(cleanItem), updatedAt: new Date(),
        }, { merge: true });
      });
      await batch.commit();
    }
    return res.status(200).json({ ok: true, saved: list.length });
  }
  if (data.action === 'delete') {
    const ids = (Array.isArray(data.ids) ? data.ids : []).filter((x) => ID_RE.test(String(x)));
    const batch = db().batch();
    ids.slice(0, 450).forEach((id) => batch.delete(col.doc(id)));
    await batch.commit();
    return res.status(200).json({ ok: true, deleted: ids.length });
  }
  if (data.action === 'publish') {
    const ids = (Array.isArray(data.ids) ? data.ids : []).filter((x) => ID_RE.test(String(x)));
    const batch = db().batch();
    ids.slice(0, 450).forEach((id) => batch.set(col.doc(id), { published: data.published !== false, updatedAt: new Date() }, { merge: true }));
    await batch.commit();
    return res.status(200).json({ ok: true });
  }
  throw fail('طلب مش معروف.');
}

export default async function handler(req, res) {
  try {
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (req.method === 'GET' && req.query?.go !== undefined) return await go(req, res);
    if (req.method !== 'POST') throw fail('Method not allowed', 405);
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    const data = body(req);
    if (data.action === 'open') return await open(req, res, data);
    return await admin(req, res, data);
  } catch (error) {
    if (req.method === 'GET') return res.redirect(302, '/ans/missing');
    return sendApiError(res, error);
  }
}
