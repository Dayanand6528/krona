import React, { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { IntroCurtain, KronaLoader } from './components/Curtains';
import { resetBodyScrollLock } from './components/UI';

import PublicLayout from './layouts/PublicLayout';
import AppLayout from './layouts/AppLayout';

import LandingPage from './pages/public/LandingPage';
import { AboutPage, HowItWorksPage, FeaturesPage, ContactPage } from './pages/public/InfoPages';
import { LoginPage, RegisterPage, ForgotPasswordPage, ResetPasswordPage } from './pages/auth/AuthPages';

import DashboardPage from './pages/candidate/DashboardPage';
import UploadResumePage from './pages/candidate/UploadResumePage';
import ResumeAnalysisPage from './pages/candidate/ResumeAnalysisPage';
import JobsPage from './pages/candidate/JobsPage';
import JobMatchDetailPage from './pages/candidate/JobMatchDetailPage';
import SkillGapsPage from './pages/candidate/SkillGapsPage';
import ProfilePage from './pages/candidate/ProfilePage';
import NotificationsPage from './pages/candidate/NotificationsPage';

import AdminOverviewPage from './pages/admin/AdminOverviewPage';
import AdminActivityPage from './pages/admin/AdminActivityPage';
import AdminJobsPage from './pages/admin/AdminJobsPage';
import AdminSkillsPage from './pages/admin/AdminSkillsPage';
import AdminUsersPage from './pages/admin/AdminUsersPage';
import AdminAnalyticsPage from './pages/admin/AdminAnalyticsPage';
import AdminModelPage from './pages/admin/AdminModelPage';

function ProtectedRoute({ children, adminOnly = false }) {
  const { user, loading } = useAuth();
  if (loading) return <KronaLoader fullScreen message="Authenticating workspace..." />;
  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/dashboard" replace />;
  return children;
}

function GuestOnlyRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <KronaLoader fullScreen message="Loading..." />;
  if (user) return <Navigate to={user.role === 'admin' ? '/admin' : '/dashboard'} replace />;
  return children;
}

function ScrollManager() {
  const { pathname } = useLocation();
  useEffect(() => {
    resetBodyScrollLock();
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

export default function App() {
  const [introDone, setIntroDone] = useState(false);

  return (
    <>
      <ScrollManager />
      {!introDone && <IntroCurtain onComplete={() => setIntroDone(true)} />}

      <Routes>
        {/* Public pages */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/features" element={<FeaturesPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/login" element={<GuestOnlyRoute><LoginPage /></GuestOnlyRoute>} />
          <Route path="/register" element={<GuestOnlyRoute><RegisterPage /></GuestOnlyRoute>} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Route>

        {/* Candidate workspace */}
        <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/upload" element={<UploadResumePage />} />
          <Route path="/analysis" element={<ResumeAnalysisPage />} />
          <Route path="/jobs" element={<JobsPage />} />
          <Route path="/recommendations/:recommendationId" element={<JobMatchDetailPage />} />
          <Route path="/skill-gaps" element={<SkillGapsPage />} />
          <Route path="/applications" element={<Navigate to="/analysis" replace />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
        </Route>

        {/* Admin workspace */}
        <Route element={<ProtectedRoute adminOnly><AppLayout /></ProtectedRoute>}>
          <Route path="/admin" element={<AdminOverviewPage />} />
          <Route path="/admin/activity" element={<AdminActivityPage />} />
          <Route path="/admin/jobs" element={<AdminJobsPage />} />
          <Route path="/admin/skills" element={<AdminSkillsPage />} />
          <Route path="/admin/users" element={<AdminUsersPage />} />
          <Route path="/admin/analytics" element={<AdminAnalyticsPage />} />
          <Route path="/admin/model" element={<AdminModelPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
