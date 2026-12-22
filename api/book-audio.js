// صوت «نصوص الكتاب QR» اللي لسه على درايف: الموقع بيجيبه من درايف ويشغّله بمشغّل المنصة نفسه.
// GET /api/book-audio?id=<درايف id>  — بس الملفات المربوطة بنصوص (bookTexts.driveAudio.js) أو اللي الأدمن حطها في driveUrl.
// بيدعم Range علشان التقديم والتأخير في المشغّل يشتغلوا.
import { Readable } from 'node:stream';
import { ARKAN_DRIVE_AUDIO } from '../src/features/book-texts/bookTexts.driveAudio.js';

const ALLOWED = new Set(Object.values(ARKAN_DRIVE_AUDIO));
const ID_RE = /^[A-Za-z0-9_-]{10,80}$/;

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.status(405).end(); return; }
  const id = String(req.query?.id || '');
  if (!ID_RE.test(id) || !ALLOWED.has(id)) { res.status(404).end(); return; }
  const headers = {};
  if (req.headers.range) headers.Range = req.headers.range;
  let up;
  try {
    up = await fetch(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`, { headers, redirect: 'follow' });
  } catch {
    res.status(502).end(); return;
  }
  const type = up.headers.get('content-type') || '';
  if (!up.ok || type.includes('text/html')) { res.status(502).end(); return; }
  res.status(up.status);
  res.setHeader('Content-Type', type.startsWith('audio/') ? type : 'audio/mpeg');
  for (const h of ['content-length', 'content-range', 'accept-ranges']) {
    const v = up.headers.get(h);
    if (v) res.setHeader(h, v);
  }
  if (!up.headers.get('accept-ranges')) res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
  res.setHeader('Content-Disposition', 'inline');
  if (req.method === 'HEAD' || !up.body) { res.end(); return; }
  Readable.fromWeb(up.body).on('error', () => res.end()).pipe(res);
}
