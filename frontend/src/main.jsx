import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import './index.css';

// Normalize any non-hash URL (e.g. /login, /dashboard, /admin/users) cleanly into /#/login etc.
// Prevents double paths like /login#/login and guarantees working hash URLs everywhere.
if (typeof window !== 'undefined') {
  const { pathname, search, hash } = window.location;
  if (pathname && pathname !== '/' && !pathname.startsWith('/api/')) {
    const cleanRoute = pathname.replace(/\/+$/, '') || '/';
    const targetHash = hash && hash.startsWith('#/') && hash !== '#/' ? hash : `#${cleanRoute}${search}`;
    window.history.replaceState(null, '', `/${targetHash}`);
  } else if (!hash || hash === '#') {
    window.history.replaceState(null, '', `/#${search ? `/${search}` : '/'}`);
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HashRouter>
      <ToastProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ToastProvider>
    </HashRouter>
  </React.StrictMode>
);
