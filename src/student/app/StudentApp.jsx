import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import AppLoadingScreen from '../../shared/ui/AppLoadingScreen.jsx';
import { usePwaInstallPrompt } from '../../shared/pwa/usePwaInstallPrompt.js';
import { useServiceWorkerRegistration } from '../../shared/pwa/useServiceWorkerRegistration.js';
import { useStudentSession } from '../hooks/useStudentSession.js';
import StudentLayout from '../../layouts/StudentLayout.jsx';
import { bookTextIdFromPath, goPath } from '../../features/book-texts/bookTexts.service.js';
import { bookAnswerIdFromPath } from '../../features/book-answers/bookAnswers.ticket.js';

const StudentDashboardPage = lazy(() => import('../../pages/student/DashboardPage.jsx'));
const LandingPage = lazy(() => import('../../pages/public/LandingPage.jsx'));
const AuthPage = lazy(() => import('../../pages/public/AuthPage.jsx'));
const ParentDashboardPage = lazy(() => import('../../pages/parent/ParentDashboardPage.jsx'));
const BookTextPage = lazy(() => import('../../features/book-texts/BookTextPage.jsx'));
const BookAnswerPage = lazy(() => import('../../features/book-answers/BookAnswerPage.jsx'));

function StudentRouteFallback() {
  return (
    <AppLoadingScreen
      title="منصة النحاس التعليمية"
      message="بنجهز الصفحة المطلوبة..."
      variant="student"
    />
  );
}

function StudentApp() {
  const initialPublicMode = useMemo(() => {
    if (typeof window === 'undefined') return 'landing';
    if (window.location.pathname === '/login') return 'auth-login';
    if (window.location.pathname === '/register') return 'auth-register';
    return 'landing';
  }, []);
  const [viewMode, setViewMode] = useState(() => initialPublicMode);
  const { user, userData, isLoading } = useStudentSession();
  // كود QR في الكتاب ← /nus/<id>: صفحة النص ده بس، بعد تسجيل الدخول.
  const [bookTextId, setBookTextId] = useState(() => (typeof window === 'undefined' ? null : bookTextIdFromPath(window.location.pathname)));
  // كود QR الإجابات ← /a/<id> ← /ans/<id>: الإجابات بتفتح مرة واحدة بعد المسح.
  const [answerId, setAnswerId] = useState(() => (typeof window === 'undefined' ? null : bookAnswerIdFromPath(window.location.pathname)));
  useEffect(() => {
    const sync = () => { setBookTextId(bookTextIdFromPath(window.location.pathname)); setAnswerId(bookAnswerIdFromPath(window.location.pathname)); };
    window.addEventListener('popstate', sync);
    window.addEventListener('nahhas-route-change', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('nahhas-route-change', sync);
    };
  }, []);
  const { installPrompt } = usePwaInstallPrompt();

  useServiceWorkerRegistration();

  if (isLoading) {
    return (
      <AppLoadingScreen
        title="منصة النحاس التعليمية"
        message="بنجهز تجربتك التعليمية..."
        variant="student"
      />
    );
  }

  return (
    <StudentLayout user={user}>
      <Suspense fallback={<StudentRouteFallback />}>
        {!user && answerId ? (
          <>
            <p dir="rtl" role="status" style={{ position: 'fixed', insetInline: 12, bottom: 12, zIndex: 60, maxWidth: 560, margin: '0 auto', background: '#fbefd2', color: '#5a3b05', borderRadius: 16, padding: '10px 16px', textAlign: 'center', fontWeight: 700, boxShadow: '0 6px 20px rgba(0,0,0,.15)' }}>سجّل دخول بحسابك على المنصة عشان تشوف إجابات الصفحة. الكود صالح ربع ساعة ولمرة واحدة.</p>
            <AuthPage
              key="ans-auth"
              initialMode="login"
              onBack={() => { setViewMode('landing'); goPath('/'); }}
            />
          </>
        ) : user && answerId ? (
          <BookAnswerPage key={answerId} answerId={answerId} user={user} userData={userData} />
        ) : !user && bookTextId ? (
          <>
            <p dir="rtl" role="status" style={{ position: 'fixed', insetInline: 12, bottom: 12, zIndex: 60, maxWidth: 560, margin: '0 auto', background: '#fbefd2', color: '#5a3b05', borderRadius: 16, padding: '10px 16px', textAlign: 'center', fontWeight: 700, boxShadow: '0 6px 20px rgba(0,0,0,.15)' }}>سجّل دخول بحسابك على المنصة عشان تفتح النص وتسمعه. لو ما عندكش حساب اعمل حساب جديد.</p>
            <AuthPage
              key="nus-auth"
              initialMode="login"
              onBack={() => { setViewMode('landing'); goPath('/'); }}
            />
          </>
        ) : user && bookTextId ? (
          <BookTextPage key={bookTextId} textId={bookTextId} user={user} userData={userData} />
        ) : !user ? (
          viewMode === 'landing'
            ? <LandingPage
                key="landing"
                onAuthClick={(mode = 'login') => setViewMode(mode === 'register' ? 'auth-register' : 'auth-login')}
                onRegisterClick={() => setViewMode('auth-register')}
                installPrompt={installPrompt}
              />
            : <AuthPage
                key={viewMode}
                initialMode={viewMode === 'auth-register' ? 'register' : 'login'}
                onBack={() => setViewMode('landing')}
              />
        ) : userData?.role === 'parent' ? (
          <ParentDashboardPage key="parent" user={user} userData={userData} />
        ) : (
          <StudentDashboardPage key="student" user={user} userData={userData} installPrompt={installPrompt} />
        )}
      </Suspense>
    </StudentLayout>
  );
}

export default StudentApp;
