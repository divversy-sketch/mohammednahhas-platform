// تذكرة الإجابات اللي مرة واحدة: من غير أي import، علشان main.jsx يشيلها من الرابط قبل أي حاجة تانية.
const STORE = 'nahhas-ans-ticket';

/** «/ans/xyz» → «xyz» (or null). */
export function bookAnswerIdFromPath(pathname = '') {
  const m = /^\/ans\/([A-Za-z0-9_-]{1,60})\/?$/.exec(String(pathname || ''));
  return m ? m[1] : null;
}

/**
 * Runs once when the page loads: takes the one-time ticket out of the address (#t=…) so that
 * refresh, back, or a shared link never carry it, and keeps it in this tab only until it is used.
 */
export function captureAnswerTicket() {
  if (typeof window === 'undefined') return;
  const m = /[#&]t=([A-Za-z0-9_-]{16,40})/.exec(window.location.hash || '');
  if (!m) return;
  try { sessionStorage.setItem(STORE, JSON.stringify({ id: bookAnswerIdFromPath(window.location.pathname), t: m[1] })); } catch { /* private mode */ }
  window.history.replaceState(window.history.state, '', window.location.pathname);
}

/** The ticket for this page (and forget it, so it is used only once). */
export function takeAnswerTicket(id) {
  try {
    const raw = sessionStorage.getItem(STORE);
    sessionStorage.removeItem(STORE);
    const x = raw ? JSON.parse(raw) : null;
    return x && x.id === id ? x.t : '';
  } catch { return ''; }
}

