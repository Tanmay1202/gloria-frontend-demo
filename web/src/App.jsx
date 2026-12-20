import React, { useEffect, useState } from 'react';
import CustomerOrderPage from './pages/CustomerOrderPage';
import AdminPortalPage from './pages/AdminPortalPage';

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
    return <AdminPortalPage onNavigateStorefront={() => navigate('/')} />;
  }

  return <CustomerOrderPage onNavigateAdmin={() => navigate('/admin')} />;
}
