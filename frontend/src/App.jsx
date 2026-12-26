import React, { useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { IntroCurtain, KronaLoader } from './components/Curtains';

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
import ApplicationsPage from './pages/candidate/ApplicationsPage';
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

export default function App() {
  const [introDone, setIntroDone] = useState(false);

  return (
    <>
      {!introDone && <IntroCurtain onComplete={() => setIntroDone(true)} />}

      <Routes>
        {/* Public pages */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/features" element={<FeaturesPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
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
          <Route path="/applications" element={<ApplicationsPage />} />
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
