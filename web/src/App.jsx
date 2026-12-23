import React, { Suspense, lazy, useEffect, useState } from 'react';
import CustomerOrderPage from './pages/CustomerOrderPage';

// Customers never download the owner portal
const AdminPortalPage = lazy(() => import('./pages/AdminPortalPage'));

function isAdminRoute() {
  if (typeof window === 'undefined') return false;
  return window.location.pathname.startsWith('/admin');
}

export default function App() {
  const [adminView, setAdminView] = useState(isAdminRoute);

  useEffect(() => {
    const onPop = () => setAdminView(isAdminRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (path) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
      setAdminView(path.startsWith('/admin'));
      window.scrollTo(0, 0);
    }
  };

  if (adminView) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-stone-50 text-sm font-medium text-muted">
            Loading owner portal...
          </div>
        }
      >
        <AdminPortalPage onNavigateStorefront={() => navigate('/')} />
      </Suspense>
    );
  }

  return <CustomerOrderPage onNavigateAdmin={() => navigate('/admin')} />;
}
