import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Home,
  Upload,
  FileCheck2,
  Briefcase,
  Target,
  Bookmark,
  User,
  ShieldCheck,
  Bell,
  LogOut,
  Menu,
  X,
  BarChart3,
  Sliders,
  Users,
  Tags,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { ColorSpine, KronaLogo } from '../components/KronaBrand';
import { OutroCurtain } from '../components/Curtains';

const ROUTE_LABELS = {
  '/dashboard': 'Candidate Dashboard',
  '/upload': 'Upload Resume',
  '/analysis': 'Resume Score & Editor',
  '/jobs': 'Matching Jobs',
  '/skill-gaps': 'Skills to Learn',
  '/applications': 'Saved & Applied',
  '/profile': 'My Profile',
  '/notifications': 'Notifications',
  '/admin': 'Admin Overview',
  '/admin/jobs': 'Admin — Manage Jobs',
  '/admin/skills': 'Admin — Manage Skills',
  '/admin/users': 'Admin — Users',
  '/admin/analytics': 'Admin — Insights',
  '/admin/model': 'Admin — Scoring Model',
};

export default function AppLayout() {
  const { user, unreadCount, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [exiting, setExiting] = useState(false);

  // Record every authenticated user page visit for full admin visibility
  useEffect(() => {
    if (!user || !location.pathname || location.pathname.startsWith('/admin/activity')) return;
    const label = ROUTE_LABELS[location.pathname] || location.pathname;
    api.post('/activity', { path: location.pathname, label }).catch(() => {});
  }, [user?.user_id, location.pathname]);

  const candidateLinks = [
    { to: '/dashboard', label: 'Home', icon: Home },
    { to: '/upload', label: 'Upload Resume', icon: Upload },
    { to: '/analysis', label: 'Resume Score', icon: FileCheck2 },
    { to: '/jobs', label: 'Matching Jobs', icon: Briefcase },
    { to: '/skill-gaps', label: 'Skills to Learn', icon: Target },
    { to: '/applications', label: 'Saved & Applied', icon: Bookmark },
    { to: '/profile', label: 'My Profile', icon: User },
  ];

  const adminLinks = [
    { to: '/admin', label: 'Admin Home', icon: ShieldCheck, end: true },
    { to: '/admin/activity', label: 'User Activity', icon: Activity },
    { to: '/admin/jobs', label: 'Manage Jobs', icon: Briefcase },
    { to: '/admin/skills', label: 'Manage Skills', icon: Tags },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/analytics', label: 'Insights', icon: BarChart3 },
    { to: '/admin/model', label: 'Scoring Model', icon: Sliders },
  ];

  const handleLogout = async () => {
    setExiting(true);
    setTimeout(async () => {
      await logout();
      navigate('/login');
    }, 1050);
  };

  const renderNav = (links, title) => (
    <div className="mb-6">
      <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#97BAB3]/85">
        {title}
      </p>
      <div className="space-y-1">
        {links.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? 'bg-[#F0E3B7] text-[#371E3B] font-semibold shadow-soft'
                    : 'text-[#FAF6E9]/80 hover:bg-[#4C2D51] hover:text-[#FAF6E9]'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      <OutroCurtain active={exiting} message="Signing you out" submessage="Thanks for using KRONA — see you soon!" />

      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-[#241127]/45 backdrop-blur-[1px] lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Smooth Deep Aubergine Sidebar with subtle Bolivian Beauty ribbon */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-68 bg-[#371E3B] text-[#FAF6E9] flex shadow-lift transition-transform duration-300 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{ width: '268px' }}
      >
        <ColorSpine orientation="vertical" />
        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex h-[74px] items-center justify-between border-b border-[#FAF6E9]/10 px-5">
            <Link to="/">
              <KronaLogo size="sm" light showSubtitle />
            </Link>
            <button className="lg:hidden rounded-lg p-1 text-[#C5DBD6] hover:bg-[#4C2D51]" onClick={() => setSidebarOpen(false)}>
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-3.5 py-5">
            {renderNav(candidateLinks, 'Your Career')}
            {user?.role === 'admin' && renderNav(adminLinks, 'Administration')}
          </div>

          <div className="border-t border-[#FAF6E9]/10 p-4 bg-[#2A172D]/70">
            <div className="flex items-center gap-3 mb-3 px-1">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6D9DB1] text-xs font-bold text-[#FAF6E9] uppercase shadow-soft">
                {(user?.name || 'U').slice(0, 2)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#FAF6E9]">{user?.name}</p>
                <p className="truncate text-xs text-[#C5DBD6]">
                  {user?.role === 'admin' ? 'Administrator' : 'Job Seeker'}
                </p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#FAF6E9]/20 bg-transparent px-3 py-2 text-xs font-semibold text-[#FAF6E9] hover:bg-[#C62828] hover:border-[#C62828] transition"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content — Clean, welcoming header, NO live status bar */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-[74px] items-center justify-between border-b border-[#371E3B]/10 bg-[#FFFCF4]/90 px-4 sm:px-6 lg:px-8 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <button className="lg:hidden rounded-xl border border-[#371E3B]/15 bg-[#F0E3B7]/70 p-2 text-[#371E3B]" onClick={() => setSidebarOpen(true)}>
              <Menu className="h-5 w-5" />
            </button>
            <p className="hidden sm:block text-sm font-medium text-[#534A72]">
              Welcome back, <span className="font-semibold text-[#371E3B]">{user?.name?.split(' ')[0] || 'friend'}</span>
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/notifications"
              className="relative rounded-xl border border-[#371E3B]/12 bg-[#FFFCF4] p-2.5 text-[#371E3B] hover:bg-[#F0E3B7]/70 shadow-soft transition"
              title="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C62828] px-1 text-[10px] font-bold text-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Link>
            <Link to="/upload" className="btn-emerald !py-2 !px-4 !text-xs hidden sm:inline-flex">
              <Upload className="h-3.5 w-3.5" /> Upload Resume
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto anim-page">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
