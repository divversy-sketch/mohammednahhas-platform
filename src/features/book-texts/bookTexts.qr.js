// صور QR لنصوص الكتاب: واحدة واحدة، أو كلهم في ملف ZIP واحد (مع ملف بالروابط).
import { bookTextLink } from './bookTexts.service.js';

export const qrUrl = (link, size = 180) => `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=8&data=${encodeURIComponent(link)}`;

const safe = (s) => String(s || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export async function downloadQr(link, name) {
  try {
    saveBlob(await (await fetch(qrUrl(link, 600))).blob(), `${name}-qr.png`);
  } catch {
    window.open(qrUrl(link, 600), '_blank', 'noopener');
  }
}

/** All the texts' QR images + «الروابط.csv» in one ZIP. */
export async function downloadQrZip(texts, name = 'QR') {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const rows = [['رقم', 'العنوان', 'الوحدة', 'الرابط']];
  await Promise.all(texts.map(async (t, i) => {
    const link = bookTextLink(t.id);
    const n = String(i + 1).padStart(2, '0');
    rows.push([n, t.title || '', t.unit || '', link]);
    const blob = await (await fetch(qrUrl(link, 600))).blob();
    zip.file(`${n} - ${safe(t.title) || t.id}.png`, blob);
  }));
  rows.sort((a, b) => (a[0] === 'رقم' ? -1 : b[0] === 'رقم' ? 1 : a[0].localeCompare(b[0])));
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  zip.file('الروابط.csv', `\ufeff${csv}`);
  saveBlob(await zip.generateAsync({ type: 'blob' }), `${safe(name) || 'QR'}.zip`);
}
