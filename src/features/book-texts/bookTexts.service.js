// نصوص الكتاب (QR): كل نص له صفحة لوحده على /nus/<id>، والطالب بيدخلها بحسابه.
import {
  collection, deleteDoc, doc, getCountFromServer, getDoc, getDocs, increment, query, serverTimestamp, setDoc, where, writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../../services/firebase';
import { apiUrl } from '../../services/callFunction.js';
import { GRADE_OPTIONS, getGradeLabel } from '../../shared/constants/grades.jsx';

export const BOOK_TEXTS = 'book_texts';
export const BOOK_TEXT_VIEWS = 'book_text_views';
export const BOOK_TEXT_PATH = '/nus/';

/** «/nus/nus5-1» → «nus5-1» (or null when the page is something else). */
export function bookTextIdFromPath(pathname = '') {
  const m = /^\/nus\/([A-Za-z0-9_-]{1,60})\/?$/.exec(String(pathname || ''));
  return m ? m[1] : null;
}

export const bookTextLink = (id, origin = (typeof window !== 'undefined' ? window.location.origin : '')) => `${origin}${BOOK_TEXT_PATH}${id}`;

/** File id from any Google Drive link (…/file/d/ID/view, open?id=ID, uc?id=ID). */
export function driveIdFrom(url = '') {
  const s = String(url || '');
  return (/\/d\/([A-Za-z0-9_-]{10,})/.exec(s) || /[?&]id=([A-Za-z0-9_-]{10,})/.exec(s) || [])[1] || '';
}
export const driveDownloadUrl = (url) => { const id = driveIdFrom(url); return id ? `https://drive.google.com/uc?export=download&id=${id}` : ''; };

const byOrder = (a, b) => (a.order ?? 99) - (b.order ?? 99) || String(a.id).localeCompare(String(b.id));

/** One text, by its full id (the id includes the secret code printed in the book's QR).
 *  null = no such text; { denied: true } = it exists for another grade or is hidden (the rules refused it). */
export async function getBookText(id) {
  try {
    const snap = await getDoc(doc(db, BOOK_TEXTS, id));
    if (snap.exists()) return { id: snap.id, ...snap.data() };
  } catch (e) {
    if (e?.code === 'permission-denied') return { denied: true };
    console.warn('book text read failed', e);
  }
  return null;
}

/* ───── الصف الدراسي ───── */
export const BOOK_GRADES = [...GRADE_OPTIONS, 'all'];
export const bookGradeLabel = (g) => (!g || g === 'all' ? 'كل الصفوف' : getGradeLabel(g));
/** The text is for this student's grade (or for everyone). */
export const gradeAllows = (text, grade) => !text?.grade || text.grade === 'all' || text.grade === grade;

/** New secret id: «1sec-k3x9…» (lowercase letters + digits, no look-alikes). */
export function newBookTextId(grade = 'all') {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const r = new Uint8Array(10);
  (globalThis.crypto || window.crypto).getRandomValues(r);
  return `${grade || 'all'}-${[...r].map((x) => abc[x % abc.length]).join('')}`;
}

/* ───── Cloudinary (المسح الحقيقي للملفات) ───── */
async function audioApi(body) {
  const user = auth.currentUser;
  if (!user) throw new Error('لازم تكون مسجّل دخول.');
  const res = await fetch(apiUrl('/api/book-texts-cloudinary'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) throw new Error(data?.message || 'السيرفر ما ردّش.');
  return data;
}
/** Deletes the audio files themselves from Cloudinary (frees the space). */
export const destroyBookAudio = (texts) => {
  const files = texts.filter((t) => t?.audioPublicId).map((t) => ({ publicId: t.audioPublicId, type: t.audioType || 'video' }));
  return files.length ? audioApi({ action: 'destroy', files }) : Promise.resolve({ deleted: [] });
};
export const bookAudioUsage = () => audioApi({ action: 'usage' });
export const cleanupBookAudio = () => audioApi({ action: 'cleanup' });
export const formatBytes = (b = 0) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : `${(b / 1024 ** 2).toFixed(1)} MB`);

export const deleteBookText = (id) => deleteDoc(doc(db, BOOK_TEXTS, id));

export async function deleteBookTexts(ids) {
  for (let i = 0; i < ids.length; i += 400) {
    const batch = writeBatch(db);
    ids.slice(i, i + 400).forEach((id) => batch.delete(doc(db, BOOK_TEXTS, id)));
    await batch.commit();
  }
}

export async function listBookTexts() {
  const snap = await getDocs(collection(db, BOOK_TEXTS));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byOrder);
}

/**
 * Admin: imports the book's texts. Existing audio / edits are kept unless overwrite is true.
 * A text saved under its old id (e.g. «nus5-1», before the QR got a secret code) is moved to its new id
 * with its audio, and the old one is deleted, so the old guessable link stops working.
 */
export async function importBookTexts(seed, { overwrite = false, existing = [] } = {}) {
  const have = new Map(existing.map((t) => [t.id, t]));
  const batch = writeBatch(db);
  let added = 0;
  seed.forEach((t) => {
    const legacy = t.baseId && t.baseId !== t.id ? have.get(t.baseId) : null;
    const old = have.get(t.id) || legacy;
    if (old && !legacy && !overwrite) return;
    const keep = old ? {
      audioUrl: old.audioUrl || '', audioPublicId: old.audioPublicId || '', audioBytes: old.audioBytes || 0,
      published: old.published !== false, driveUrl: old.driveUrl || t.driveUrl || '',
    } : { audioUrl: '', audioPublicId: '', published: true };
    const content = legacy && !overwrite
      ? { title: legacy.title || t.title, intro: legacy.intro ?? t.intro, items: legacy.items || t.items, sum: legacy.sum ?? t.sum }
      : {};
    batch.set(doc(db, BOOK_TEXTS, t.id), { ...t, ...content, ...keep, updatedAt: serverTimestamp(), ...(have.get(t.id) ? {} : { createdAt: serverTimestamp() }) }, { merge: true });
    if (legacy) batch.delete(doc(db, BOOK_TEXTS, t.baseId));
    added += 1;
  });
  if (added) await batch.commit();
  return added;
}

/** Texts still saved under an old guessable id. */
export const legacyTexts = (seed, existing) => {
  const ids = new Set(existing.map((t) => t.id));
  return seed.filter((t) => t.baseId && t.baseId !== t.id && ids.has(t.baseId));
};

export const saveBookText = (id, patch) => setDoc(doc(db, BOOK_TEXTS, id), { ...patch, updatedAt: serverTimestamp() }, { merge: true });

/** One doc per student per text: first/last open + how many times. */
export async function logBookTextView(user, userData, text) {
  if (!user?.uid || !text?.id) return;
  const ref = doc(db, BOOK_TEXT_VIEWS, `${text.id}_${user.uid}`);
  const snap = await getDoc(ref).catch(() => null);
  await setDoc(ref, {
    textId: text.id,
    userId: user.uid,
    studentName: userData?.name || '',
    grade: userData?.grade || '',
    title: text.title || '',
    unit: text.unit || '',
    no: text.no || 0,
    order: text.order ?? 99,
    count: increment(1),
    lastOpenedAt: serverTimestamp(),
    ...(snap?.exists() ? {} : { firstOpenedAt: serverTimestamp() }),
  }, { merge: true });
}

export async function markBookTextListened(user, text) {
  if (!user?.uid || !text?.id) return;
  await setDoc(doc(db, BOOK_TEXT_VIEWS, `${text.id}_${user.uid}`), { textId: text.id, userId: user.uid, listened: true, listenedAt: serverTimestamp() }, { merge: true });
}

/** Admin: how many students opened each text. */
export async function countBookTextViews(ids) {
  const out = {};
  await Promise.all(ids.map(async (id) => {
    try { out[id] = (await getCountFromServer(query(collection(db, BOOK_TEXT_VIEWS), where('textId', '==', id)))).data().count; }
    catch { out[id] = null; }
  }));
  return out;
}

/** In-app navigation (same as a link, without reloading the platform). */
export function goPath(path) {
  if (typeof window === 'undefined') return;
  window.history.pushState({}, '', path);
  window.dispatchEvent(new Event('nahhas-route-change'));
  window.scrollTo(0, 0);
}

export const toArabicDigits = (n) => String(n ?? '').replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
