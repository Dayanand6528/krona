import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, X, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ColorSpine, KronaLogo } from '../components/KronaBrand';

export default function PublicLayout() {
  const { user } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const isAuthPage = ['/login', '/register', '/forgot-password', '/reset-password'].includes(location.pathname);

  const navItems = [
    { to: '/about', label: 'About' },
    { to: '/how-it-works', label: 'How It Works' },
    { to: '/features', label: 'Features' },
    { to: '/contact', label: 'Contact' },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <ColorSpine thickness="h-1.5" />
      <header className="sticky top-0 z-40 border-b border-[#371E3B]/10 bg-[#FFFCF4]/90 backdrop-blur-md">
        <div className="mx-auto flex h-[74px] max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/">
            <KronaLogo size="md" showSubtitle />
          </Link>

          <nav className="hidden md:flex items-center gap-2">
            {navItems.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) =>
                  `rounded-xl px-4 py-2 text-sm font-medium transition ${
                    isActive
                      ? 'bg-[#F0E3B7]/80 text-[#371E3B] font-semibold'
                      : 'text-[#534A72] hover:bg-[#F5EED6]/60 hover:text-[#371E3B]'
                  }`
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-3">
            {user ? (
              <Link to={user.role === 'admin' ? '/admin' : '/dashboard'} className="btn-primary !py-2">
                Open Dashboard <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn-secondary !py-2">Sign In</Link>
                <Link to="/register" className="btn-primary !py-2">
                  Sign Up <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>

          <button className="md:hidden rounded-xl border border-[#371E3B]/15 bg-[#F0E3B7]/60 p-2 text-[#371E3B]" onClick={() => setOpen(!open)}>
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {open && (
          <div className="md:hidden border-t border-[#371E3B]/10 bg-[#FFFCF4] px-4 py-4 space-y-2">
            {navItems.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                onClick={() => setOpen(false)}
                className="block rounded-xl px-3 py-2 text-sm font-medium text-[#371E3B] hover:bg-[#F0E3B7]/50"
              >
                {n.label}
              </Link>
            ))}
            <div className="pt-2 flex flex-col gap-2">
              {user ? (
                <Link to={user.role === 'admin' ? '/admin' : '/dashboard'} onClick={() => setOpen(false)} className="btn-primary w-full">Open Dashboard</Link>
              ) : (
                <>
                  <Link to="/login" onClick={() => setOpen(false)} className="btn-secondary w-full">Sign In</Link>
                  <Link to="/register" onClick={() => setOpen(false)} className="btn-primary w-full">Get Started</Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 anim-page">
        <Outlet />
      </main>

      {!isAuthPage && (
        <footer className="bg-[#371E3B] text-[#FAF6E9]">
          <ColorSpine thickness="h-1.5" />
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 flex flex-col md:flex-row items-center justify-between gap-6">
            <KronaLogo size="sm" light showSubtitle />
            <p className="text-xs text-[#C5DBD6] text-center">
              Private resume analysis, PDF export, and ATS readiness scoring.
            </p>
            <div className="flex items-center gap-6 text-sm font-medium text-[#F0E3B7]">
              <Link to="/about" className="hover:text-[#97BAB3] transition">About</Link>
              <Link to="/how-it-works" className="hover:text-[#97BAB3] transition">How It Works</Link>
              <Link to="/contact" className="hover:text-[#97BAB3] transition">Contact</Link>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
