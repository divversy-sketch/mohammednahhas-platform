// صفحة نص واحد من الكتاب: الطالب بيوصلها من كود QR (/nus/<id>) وبيدخل بحسابه.
// بيلاقي النص ده بس: الصوت جوه الصفحة (من غير درايف)، والنص كامل، والشرح بيت بيت، والخلاصة.
import { useEffect, useRef, useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../../services/firebase';
import { AccountStatusScreen } from '@v2/student/AccountStatusScreen.jsx';
import { bookGradeLabel, driveIdFrom, getBookText, goPath, gradeAllows, logBookTextView, markBookTextListened, toArabicDigits as AN } from './bookTexts.service.js';
import { ARKAN_DRIVE_AUDIO } from './bookTexts.driveAudio.js';
import './book-texts.css';

const FONTS_ID = 'bt-fonts';
function useBookFonts() {
  useEffect(() => {
    if (document.getElementById(FONTS_ID)) return;
    const link = document.createElement('link');
    link.id = FONTS_ID;
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Baloo+Bhaijaan+2:wght@400;600;700&family=Lalezar&display=swap';
    document.head.appendChild(link);
  }, []);
}

/** «كلمة» inside the explanation is shown highlighted, like the book. */
function Marked({ text = '' }) {
  const parts = String(text).split(/«([^»]{1,40})»/g);
  return parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : <span key={i}>{p}</span>));
}

function Verse({ v, full }) {
  if (v.includes('✽')) {
    const [a, b] = v.split('✽').map((x) => x.trim());
    return full
      ? <div className="bt-vv"><span className="a">{a}</span><span className="s">✽</span><span className="b">{b}</span></div>
      : <>{a}<span className="s">✽</span>{b}</>;
  }
  const lines = v.split(' / ');
  return full
    ? lines.map((l, i) => <div key={i} className="bt-ln">{l}</div>)
    : lines.map((l, i) => <span key={i}>{i > 0 && <br />}{l}</span>);
}

const PLAY = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>;
const SPEEDS = [0.75, 1, 1.25, 1.5];

function AudioBox({ text, user }) {
  const ref = useRef(null);
  const [speed, setSpeed] = useState(1);
  const marked = useRef(false);
  const [driveFailed, setDriveFailed] = useState(false);
  useEffect(() => { if (ref.current) ref.current.playbackRate = speed; }, [speed]);
  // لو الصوت لسه ما اتنقلش للمنصة، بيشتغل من درايف مباشرة
  const driveId = !text.audioUrl ? (driveIdFrom(text.driveUrl) || ARKAN_DRIVE_AUDIO[text.id] || '') : '';
  const src = text.audioUrl || (driveId ? `https://drive.google.com/uc?export=download&id=${driveId}` : '');
  if (driveId && driveFailed) {
    return (
      <div className="bt-audio">
        <div className="bt-audio__head"><span className="bt-audio__ic">{PLAY}</span>
          <div><b>اسمع النص والشرح</b><small>الإلقاء الصح وبعده الشرح بيت بيت</small></div></div>
        <iframe title="الصوت" src={`https://drive.google.com/file/d/${driveId}/preview`} style={{ width: '100%', height: 70, border: 0 }} allow="autoplay" />
      </div>
    );
  }
  if (!src) {
    return (
      <div className="bt-audio"><div className="bt-audio__head"><span className="bt-audio__ic">{PLAY}</span>
        <div><b>الصوت جاي قريب</b><small>لحد ما يتضاف، اقرأ الشرح تحت.</small></div></div></div>
    );
  }
  const onPlay = () => {
    if (marked.current) return;
    marked.current = true;
    markBookTextListened(user, text).catch(() => {});
  };
  return (
    <div className="bt-audio">
      <div className="bt-audio__head"><span className="bt-audio__ic">{PLAY}</span>
        <div><b>اسمع النص والشرح</b><small>الإلقاء الصح وبعده الشرح بيت بيت</small></div></div>
      <audio ref={ref} src={src} controls preload="metadata" controlsList="nodownload noplaybackrate" onPlay={onPlay} onError={() => driveId && setDriveFailed(true)} onContextMenu={(e) => e.preventDefault()}>
        المتصفح بتاعك مش بيشغّل الصوت.
      </audio>
      <div className="bt-speed" role="group" aria-label="سرعة الصوت">
        <span>السرعة:</span>
        {SPEEDS.map((s) => (
          <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)}>{AN(s)}×</button>
        ))}
      </div>
    </div>
  );
}

function Shell({ children, userData }) {
  return (
    <div className="bt" dir="rtl">
      <div className="bt-top"><div className="bt-wrap">
        <button type="button" onClick={() => goPath('/')}>→ ارجع للمنصة</button>
        {userData?.name && <span className="bt-who">{userData.name.split(' ')[0]}</span>}
        <span className="bt-logo">أركان</span>
      </div></div>
      {children}
    </div>
  );
}

export default function BookTextPage({ textId, user, userData }) {
  useBookFonts();
  const [state, setState] = useState({ status: 'loading', text: null });

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading', text: null });
    getBookText(textId)
      .then((text) => {
        if (!alive) return;
        const admin = userData?.isAdmin === true;
        if (text?.denied) { setState({ status: 'grade', text: null }); return; }
        if (!text || (text.published === false && !admin)) { setState({ status: 'missing', text: null }); return; }
        if (!admin && !gradeAllows(text, userData?.grade)) { setState({ status: 'grade', text }); return; }
        setState({ status: 'ok', text });
        document.title = `${text.title} – أركان`;
        logBookTextView(user, userData, text).catch((e) => console.warn('book text view log failed', e));
      })
      .catch(() => alive && setState({ status: 'missing', text: null }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textId, user?.uid]);

  const status = userData?.isAdmin ? 'active' : userData?.status;
  if (status === 'pending') return <AccountStatusScreen kind="pending" onSignOut={() => signOut(auth)} />;
  if (status === 'rejected') return <AccountStatusScreen kind="rejected" onSignOut={() => signOut(auth)} />;
  if (status === 'banned_all' || status === 'banned_content') return <AccountStatusScreen kind="banned" onSignOut={() => signOut(auth)} />;

  if (state.status === 'loading') {
    return <Shell userData={userData}><main className="bt-wrap" aria-busy="true"><div className="bt-skel" style={{ width: '40%', marginTop: 30 }} /><div className="bt-skel" style={{ height: 44 }} /><div className="bt-skel" style={{ height: 120 }} /><div className="bt-skel" style={{ height: 220 }} /></main></Shell>;
  }
  if (state.status === 'missing') {
    return (
      <Shell userData={userData}><main className="bt-wrap"><div className="bt-msg">
        <h1>النص ده لسه مش متاح</h1>
        <p>النصوص بتفتح بمسح الكود اللي جنب النص في الكتاب بس. امسح الكود تاني بالموبايل، ولو برضه ما فتحش يبقى المستر لسه ما نزّلش النص ده.</p>
        <button type="button" className="bt-btn" onClick={() => goPath('/')}>ارجع للمنصة</button>
      </div></main></Shell>
    );
  }

  if (state.status === 'grade') {
    const g = state.text?.grade;
    return (
      <Shell userData={userData}><main className="bt-wrap"><div className="bt-msg">
        <h1>النص ده مش لصفّك</h1>
        <p>{g ? `النص ده لطلاب ${bookGradeLabel(g)}، وحسابك مسجّل ${bookGradeLabel(userData?.grade)}.` : 'النص ده لطلاب صف تاني غير الصف المسجّل في حسابك.'} لو صفك في الحساب غلط، كلّم الإدارة يعدّلوه.</p>
        <button type="button" className="bt-btn" onClick={() => goPath('/')}>ارجع للمنصة</button>
      </div></main></Shell>
    );
  }

  const t = state.text;
  const items = Array.isArray(t.items) ? t.items : [];
  const isPoem = items[0]?.v?.includes('✽');
  // قطعة نثرية: شرح القطعة وتلخيصها بس، من غير صوت ومن غير النص الأصلي.
  const isProse = t.kind === 'prose';
  return (
    <Shell userData={userData}>
      <main className="bt-wrap">
        <div className="bt-ph"><span className="bt-pill">{t.unit} · {isProse ? 'قطعة' : 'نص'} {AN(t.no)}</span><h1>{t.title}</h1></div>
        {!isProse && <AudioBox text={t} user={user} />}
        {t.intro && <div className="bt-say"><Marked text={t.intro} /></div>}
        {isProse && items.length > 0 && <>
          <h2 className="bt-sec">شرح القطعة</h2>
          <div className="bt-cards">{items.map((it, k) => (
            <div key={k} className="bt-vc"><span className="k">{AN(k + 1)}</span><p><Marked text={it.e} /></p></div>
          ))}</div>
        </>}
        {!isProse && items.length > 0 && <div className="bt-full"><h2>النص كامل</h2>{items.map((it, k) => <Verse key={k} v={it.v} full />)}</div>}
        {!isProse && items.length > 0 && <>
          <h2 className="bt-sec">الشرح {isPoem ? 'بيت بيت' : 'سطر سطر'}</h2>
          <div className="bt-cards">{items.map((it, k) => (
            <div key={k} className="bt-vc"><span className="k">{AN(k + 1)}</span><div className="t"><Verse v={it.v} /></div><p><Marked text={it.e} /></p></div>
          ))}</div>
        </>}
        {t.sum && <div className="bt-sum"><h2>الخلاصة</h2><p><Marked text={t.sum} /></p></div>}
      </main>
      <footer className="bt-foot">{t.bookTitle || 'أركان – الترم الثاني'} · ترجع للنص ده في أي وقت بمسح الكود اللي في الكتاب</footer>
    </Shell>
  );
}
