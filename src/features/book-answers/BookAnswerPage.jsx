// صفحة إجابات صفحة من الكتاب. بتفتح مرة واحدة بس بعد مسح الكود:
// لو الطالب قفلها، أو راح لتطبيق تاني، أو عمل ريفريش، أو رجع لها من السجل، الإجابات بتختفي ولازم يمسح الكود تاني.
import { useEffect, useRef, useState } from 'react';
import { goPath, toArabicDigits as AN } from '../book-texts/bookTexts.service.js';
import { openBookAnswer, takeAnswerTicket } from './bookAnswers.service.js';
import '../book-texts/book-texts.css';
import './book-answers.css';

function Shell({ children, userData }) {
  return (
    <div className="bt ba" dir="rtl" onCopy={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()}>
      <div className="bt-top"><div className="bt-wrap">
        <button type="button" onClick={() => goPath('/')}>→ ارجع للمنصة</button>
        {userData?.name && <span className="bt-who">{userData.name.split(' ')[0]}</span>}
        <span className="bt-logo">أركان</span>
      </div></div>
      {children}
    </div>
  );
}

function Locked({ userData, title = 'امسح الكود تاني', text }) {
  return (
    <Shell userData={userData}><main className="bt-wrap"><div className="bt-msg">
      <div className="ba-lock" aria-hidden="true">🔒</div>
      <h1>{title}</h1>
      <p>{text || 'الإجابات بتفتح مرة واحدة بس، أول ما تمسح الكود اللي في صفحة الكتاب. لو قفلت الصفحة أو خرجت منها لازم تمسح الكود من جديد.'}</p>
      <button type="button" className="bt-btn" onClick={() => goPath('/')}>ارجع للمنصة</button>
    </div></main></Shell>
  );
}

export default function BookAnswerPage({ answerId, userData }) {
  const [state, setState] = useState({ status: 'loading', answer: null, message: '' });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = takeAnswerTicket(answerId);
    if (!token) { setState({ status: 'locked', answer: null, message: '' }); return; }
    openBookAnswer(token)
      .then((answer) => { setState({ status: 'ok', answer, message: '' }); document.title = `إجابات ${answer.title || ''} – أركان`; })
      .catch((e) => setState({ status: e.status === 403 || e.status === 404 ? 'error' : 'locked', answer: null, message: e.message }));
  }, [answerId]);

  // أول ما الطالب يخرج من الصفحة، الإجابات تتمسح من الذاكرة.
  useEffect(() => {
    const wipe = () => setState((s) => (s.status === 'ok' ? { status: 'locked', answer: null, message: 'خرجت من صفحة الإجابات، فاتقفلت. امسح الكود اللي في الكتاب تاني علشان تفتحها.' } : s));
    const onVis = () => { if (document.visibilityState === 'hidden') wipe(); };
    const onShow = (e) => { if (e.persisted) wipe(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', wipe);
    window.addEventListener('pageshow', onShow);
    window.addEventListener('popstate', wipe);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', wipe);
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('popstate', wipe);
    };
  }, []);

  if (state.status === 'loading') {
    return <Shell userData={userData}><main className="bt-wrap" aria-busy="true"><div className="bt-skel" style={{ width: '40%', marginTop: 30 }} /><div className="bt-skel" style={{ height: 120 }} /><div className="bt-skel" style={{ height: 220 }} /></main></Shell>;
  }
  if (state.status === 'locked') return <Locked userData={userData} text={state.message} />;
  if (state.status === 'error') return <Locked userData={userData} title="الإجابات مش متاحة" text={state.message} />;

  const a = state.answer;
  const items = a.items || [];
  return (
    <Shell userData={userData}>
      <main className="bt-wrap">
        <div className="bt-ph">
          <span className="bt-pill">{[a.part, a.unit, a.page && `صفحة ${AN(a.page)}`].filter(Boolean).join(' · ')}</span>
          <h1>{a.title || 'إجابات الصفحة'}</h1>
        </div>
        <div className="ba-warn" role="note">الإجابات دي بتفتح مرة واحدة. أول ما تخرج من الصفحة أو تقفلها هتتقفل، ولازم تمسح الكود تاني. حل الأول لوحدك، وبعدين راجع.</div>
        {a.note && <div className="bt-say">{a.note}</div>}
        <div className="bt-cards">
          {items.map((it, k) => (
            <div key={k} className="bt-vc ba-q">
              <span className="k">{AN(it.n || k + 1)}</span>
              <div className="t">{it.q}</div>
              <div className="ba-body">
                {it.a && <p className="ba-a"><b>الإجابة:</b> {it.a}</p>}
                {it.why && <p className="ba-why"><b>ليه كده؟</b> {it.why}</p>}
                {it.not && <p className="ba-not"><b>وليه مش الباقي؟</b> {it.not}</p>}
              </div>
            </div>
          ))}
        </div>
      </main>
      <footer className="bt-foot">{a.bookTitle || 'أركان'} · الإجابات بتفتح بمسح الكود اللي في الكتاب بس</footer>
    </Shell>
  );
}
