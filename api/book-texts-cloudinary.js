// ملفات صوت «نصوص الكتاب QR» على Cloudinary: المساحة المستخدمة، حذف ملفات، وتنظيف الملفات اللي مش مربوطة بأي نص.
// محتاج على Vercel: CLOUDINARY_CLOUD_NAME (أو VITE_CLOUDINARY_CLOUD_NAME) + CLOUDINARY_API_KEY + CLOUDINARY_API_SECRET.
import { assertAdminRequest, getFirebaseAdmin, requirePost, sendApiError } from './_firebaseAdmin.js';

const FOLDER = 'nahhas-platform/book-texts';
const TYPES = ['video', 'raw', 'image'];

function creds() {
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME || process.env.VITE_CLOUDINARY_CLOUD_NAME;
  if (!apiKey || !apiSecret || !cloudName) {
    const error = new Error('علشان أقدر أمسح من Cloudinary لازم تضيف CLOUDINARY_API_KEY و CLOUDINARY_API_SECRET و CLOUDINARY_CLOUD_NAME في إعدادات Vercel (Environment Variables) وتعمل Redeploy.');
    error.statusCode = 500;
    throw error;
  }
  return { base: `https://api.cloudinary.com/v1_1/${cloudName}`, auth: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}` };
}

async function cld(c, path, { method = 'GET', params } = {}) {
  const qs = params ? `?${params.toString()}` : '';
  const res = await fetch(`${c.base}${path}${qs}`, { method, headers: { Authorization: c.auth } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(`Cloudinary: ${data?.error?.message || res.status}`);
    error.statusCode = 502;
    throw error;
  }
  return data;
}

/** Every file under the book-texts folder (by public_id prefix and by asset folder, for both folder modes). */
async function listFiles(c) {
  const out = new Map();
  const keep = (r) => { if (r?.public_id) out.set(r.public_id, { publicId: r.public_id, type: r.resource_type || 'video', bytes: r.bytes || 0, url: r.secure_url || '', createdAt: r.created_at || '' }); };
  for (const type of TYPES) {
    let cursor = '';
    for (let page = 0; page < 20; page += 1) {
      const params = new URLSearchParams({ prefix: `${FOLDER}/`, max_results: '500', type: 'upload' });
      if (cursor) params.set('next_cursor', cursor);
      // audio is stored as «video»: an error there (wrong keys…) must reach the admin; the others are optional
      const data = await cld(c, `/resources/${type}/upload`, { params }).catch((e) => { if (type === 'video') throw e; return {}; });
      (data.resources || []).forEach(keep);
      cursor = data.next_cursor || '';
      if (!cursor) break;
    }
  }
  let cursor = '';
  for (let page = 0; page < 20; page += 1) {
    const params = new URLSearchParams({ asset_folder: FOLDER, max_results: '500' });
    if (cursor) params.set('next_cursor', cursor);
    const data = await cld(c, '/resources/by_asset_folder', { params }).catch(() => ({}));
    (data.resources || []).forEach(keep);
    cursor = data.next_cursor || '';
    if (!cursor) break;
  }
  return [...out.values()];
}

async function usedIds() {
  const snap = await getFirebaseAdmin().firestore().collection('book_texts').get();
  const ids = new Set();
  snap.forEach((d) => { const id = d.get('audioPublicId'); if (id) ids.add(String(id)); });
  return ids;
}

async function destroy(c, files) {
  const done = [];
  const byType = new Map();
  files.forEach((f) => { const t = TYPES.includes(f.type) ? f.type : 'video'; if (!byType.has(t)) byType.set(t, []); byType.get(t).push(f.publicId); });
  for (const [type, ids] of byType) {
    for (let i = 0; i < ids.length; i += 100) {
      const params = new URLSearchParams({ invalidate: 'true' });
      ids.slice(i, i + 100).forEach((id) => params.append('public_ids[]', id));
      const data = await cld(c, `/resources/${type}/upload`, { method: 'DELETE', params });
      Object.entries(data.deleted || {}).forEach(([id, s]) => { if (s === 'deleted' || s === 'not_found') done.push(id); });
    }
  }
  return done;
}

export default async function handler(req, res) {
  try {
    requirePost(req);
    await assertAdminRequest(req, 'manage_content');
    const c = creds();
    const action = String(req.body?.action || 'usage');

    if (action === 'destroy') {
      const asked = (Array.isArray(req.body?.files) ? req.body.files : []).slice(0, 500)
        .map((f) => ({ publicId: String(f?.publicId || '').trim(), type: String(f?.type || 'video') }))
        .filter((f) => f.publicId);
      if (!asked.length) return res.status(200).json({ ok: true, deleted: [] });
      // only book-texts files: inside the folder, or the audio of a book text
      const used = await usedIds();
      const allowed = asked.filter((f) => f.publicId.startsWith(`${FOLDER}/`) || used.has(f.publicId));
      const deleted = await destroy(c, allowed);
      return res.status(200).json({ ok: true, deleted, refused: asked.length - allowed.length });
    }

    const [files, used] = await Promise.all([listFiles(c), usedIds()]);
    const orphans = files.filter((f) => !used.has(f.publicId));
    if (action === 'cleanup') {
      const deleted = await destroy(c, orphans);
      return res.status(200).json({ ok: true, deleted, freedBytes: orphans.filter((f) => deleted.includes(f.publicId)).reduce((s, f) => s + f.bytes, 0) });
    }
    return res.status(200).json({
      ok: true,
      files: files.length,
      bytes: files.reduce((s, f) => s + f.bytes, 0),
      orphans: orphans.length,
      orphanBytes: orphans.reduce((s, f) => s + f.bytes, 0),
    });
  } catch (error) {
    return sendApiError(res, error);
  }
}
