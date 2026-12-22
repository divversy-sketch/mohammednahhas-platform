// إجابات الكتاب (QR): كل صفحة ليها كود في الكتاب على /a/<id>، والإجابات بتفتح مرة واحدة بعد المسح.
import { auth } from '../../services/firebase';
import { apiUrl } from '../../services/callFunction.js';

export const ANSWER_SCAN_PATH = '/a/';

export { bookAnswerIdFromPath, captureAnswerTicket, takeAnswerTicket } from './bookAnswers.ticket.js';

/** The link printed in the book's QR. */
export const bookAnswerScanLink = (id, origin = (typeof window !== 'undefined' ? window.location.origin : '')) => `${origin}${ANSWER_SCAN_PATH}${id}`;

/** New secret id: «ans-<part>-k3x9…». */
export function newBookAnswerId(part = 'p') {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const r = new Uint8Array(10);
  (globalThis.crypto || window.crypto).getRandomValues(r);
  return `ans-${String(part || 'p').replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'p'}-${[...r].map((x) => abc[x % abc.length]).join('')}`;
}

async function call(body) {
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error('لازم تسجّل دخول الأول.'), { status: 401 });
  const res = await fetch(apiUrl('/api/book-answers'), {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) throw Object.assign(new Error(data?.message || 'السيرفر ما ردّش.'), { status: res.status });
  return data;
}

export const openBookAnswer = (token) => call({ action: 'open', token }).then((d) => d.answer);
export const listBookAnswers = () => call({ action: 'list' }).then((d) => d.list || []);
/** Saves in chunks of ~40 pages so one request never gets near the server's body-size limit. */
export async function saveBookAnswers(answers, onProgress) {
  const CHUNK = 40;
  for (let i = 0; i < answers.length; i += CHUNK) {
    await call({ action: 'save', answers: answers.slice(i, i + CHUNK) });
    onProgress?.(Math.min(i + CHUNK, answers.length), answers.length);
  }
  return { ok: true, saved: answers.length };
}
export const deleteBookAnswers = (ids) => call({ action: 'delete', ids });
export const publishBookAnswers = (ids, published) => call({ action: 'publish', ids, published });

/** Admin JSON → clean list (+ problems). Each page: { id?, title, part, unit, page, order, grade, items: [{ n, q, a, why, not }] }. */
export function parseAnswersJson(raw) {
  let list;
  try {
    const j = JSON.parse(String(raw || '').trim() || '[]');
    list = Array.isArray(j) ? j : (j.answers || j.pages || []);
  } catch { return { pages: [], problems: ['ملف JSON فيه غلطة.'] }; }
  const problems = [];
  const pages = list.map((p, i) => {
    const items = (Array.isArray(p.items) ? p.items : []).map((it) => ({ n: it.n ?? '', q: it.q ?? '', a: it.a ?? '', why: it.why ?? '', not: it.not ?? '' }));
    if (!items.length) problems.push(`الصفحة رقم ${i + 1} («${p.title || ''}») مافيهاش إجابات.`);
    return { ...p, id: /^[A-Za-z0-9_-]{4,60}$/.test(String(p.id || '')) ? p.id : newBookAnswerId(p.partKey || 'p'), order: p.order ?? i, items };
  });
  return { pages, problems };
}
