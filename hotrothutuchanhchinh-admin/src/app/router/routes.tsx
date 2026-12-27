import { Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';

import { MainLayout } from '@/shared/components/layout/MainLayout';
import { AuthLayout } from '@/shared/components/layout/AuthLayout';
import { LoadingSpinner } from '@/shared/components/ui/LoadingSpinner';
import { ProtectedRoute } from './ProtectedRoute';
import { RoleGuard } from './RoleGuard';
import { RouteAccessGuard } from './RouteAccessGuard';
import { RouteErrorFallback, lazyWithRetry } from './RouteErrorFallback';

import { LoginPage } from '@/features/auth/pages/LoginPage';
import { ForceChangePasswordPage } from '@/features/auth/pages/ForceChangePasswordPage';
import { ForgotPasswordPage } from '@/features/auth/pages/ForgotPasswordPage';
import { ResetPasswordPage } from '@/features/auth/pages/ResetPasswordPage';

import { ROLES } from '@/shared/constants/roles';

const DashboardPage = lazyWithRetry(() =>
  import('@/features/dashboard/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const FormsListPage = lazyWithRetry(() =>
  import('@/features/forms/pages/FormsListPage').then((m) => ({ default: m.FormsListPage })),
);
const BulkFormImportPage = lazyWithRetry(() =>
  import('@/features/forms/pages/BulkFormImportPage').then((m) => ({
    default: m.BulkFormImportPage,
  })),
);
const BulkIssuePage = lazyWithRetry(() =>
  import('@/features/forms/pages/BulkIssuePage').then((m) => ({
    default: m.BulkIssuePage,
  })),
);
const PendingApprovalsPage = lazyWithRetry(() =>
  import('@/features/workflows/pages/PendingApprovalsPage').then((m) => ({
    default: m.PendingApprovalsPage,
  })),
);
const ProcessedApprovalsPage = lazyWithRetry(() =>
  import('@/features/workflows/pages/ProcessedApprovalsPage').then((m) => ({
    default: m.ProcessedApprovalsPage,
  })),
);
const AssistantMonitorPage = lazyWithRetry(() =>
  import('@/features/workflows/pages/AssistantMonitorPage').then((m) => ({
    default: m.AssistantMonitorPage,
  })),
);
const NotificationsPage = lazyWithRetry(() =>
  import('@/features/notifications/pages/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  })),
);
const ReportsPage = lazyWithRetry(() =>
  import('@/features/reports/pages/ReportsPage').then((m) => ({ default: m.ReportsPage })),
);
const AssistantReportsPage = lazyWithRetry(() =>
  import('@/features/reports/pages/AssistantReportsPage').then((m) => ({
    default: m.AssistantReportsPage,
  })),
);
const UsersPage = lazyWithRetry(() =>
  import('@/features/users/pages/UsersPage').then((m) => ({ default: m.UsersPage })),
);
const AccountSettingsPage = lazyWithRetry(() =>
  import('@/features/account/pages/AccountSettingsPage').then((m) => ({
    default: m.AccountSettingsPage,
  })),
);
const DonViPage = lazyWithRetry(() =>
  import('@/features/organization/pages/DonViPage').then((m) => ({ default: m.DonViPage })),
);
const LopSinhVienPage = lazyWithRetry(() =>
  import('@/features/organization/pages/LopSinhVienPage').then((m) => ({
    default: m.LopSinhVienPage,
  })),
);
const QuyenPage = lazyWithRetry(() =>
  import('@/features/organization/pages/QuyenPage').then((m) => ({ default: m.QuyenPage })),
);
const SettingsPage = lazyWithRetry(() =>
  import('@/features/settings/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const DocumentNumbersPage = lazyWithRetry(() =>
  import('@/features/documentNumbers/pages/DocumentNumbersPage').then((m) => ({
    default: m.DocumentNumbersPage,
  })),
);

const withSuspense = (element: ReactNode) => (
  <Suspense fallback={<LoadingSpinner tip="Đang tải trang..." />}>{element}</Suspense>
);

const adminOnly = (element: ReactNode) => (
  <RoleGuard allowedRoles={[ROLES.ADMIN]}>{element}</RoleGuard>
);

const guarded = (path: string, element: ReactNode) => (
  <RouteAccessGuard path={path}>{element}</RouteAccessGuard>
);

const routerBasename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

export const router = createBrowserRouter(
  [
  {
    path: '/',
    errorElement: <RouteErrorFallback />,
    element: (
      <ProtectedRoute>
        <MainLayout />
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      {
        path: 'dashboard',
        element: withSuspense(guarded('/dashboard', <DashboardPage />)),
      },
      { path: 'forms', element: withSuspense(adminOnly(<FormsListPage />)) },
      {
        path: 'forms/bulk-issue',
        element: withSuspense(guarded('/forms/bulk-issue', <BulkIssuePage />)),
      },
      {
        path: 'forms/bulk-import',
        element: withSuspense(guarded('/forms/bulk-import', <BulkFormImportPage />)),
      },
      {
        path: 'workflows/pending',
        element: withSuspense(guarded('/workflows/pending', <PendingApprovalsPage />)),
      },
      {
        path: 'workflows/processed',
        element: withSuspense(guarded('/workflows/processed', <ProcessedApprovalsPage />)),
      },
      {
        path: 'workflows/assistant-monitor',
        element: withSuspense(guarded('/workflows/assistant-monitor', <AssistantMonitorPage />)),
      },
      {
        path: 'notifications',
        element: withSuspense(guarded('/notifications', <NotificationsPage />)),
      },
      { path: 'reports', element: withSuspense(guarded('/reports', <ReportsPage />)) },
      {
        path: 'reports/assistant',
        element: withSuspense(guarded('/reports/assistant', <AssistantReportsPage />)),
      },
      { path: 'account', element: withSuspense(guarded('/account', <AccountSettingsPage />)) },
      { path: 'users', element: withSuspense(adminOnly(<UsersPage />)) },
      {
        path: 'organization/don-vi',
        element: withSuspense(adminOnly(<DonViPage />)),
      },
      {
        path: 'organization/khoa-bo-mon',
        element: <Navigate to="/organization/don-vi?tab=khoa" replace />,
      },
      {
        path: 'organization/lop-sinh-vien',
        element: withSuspense(guarded('/organization/lop-sinh-vien', <LopSinhVienPage />)),
      },
      {
        path: 'organization/giang-vien',
        element: <Navigate to="/organization/don-vi" replace />,
      },
      { path: 'organization/quyen', element: withSuspense(adminOnly(<QuyenPage />)) },
      {
        path: 'organization/phong-ban',
        element: <Navigate to="/organization/don-vi?tab=phong" replace />,
      },
      {
        path: 'document-numbers',
        element: withSuspense(guarded('/document-numbers', <DocumentNumbersPage />)),
      },
      {
        path: 'settings',
        element: withSuspense(guarded('/settings', <SettingsPage />)),
      },
    ],
  },
  {
    path: '/auth/change-password',
    element: (
      <ProtectedRoute>
        <ForceChangePasswordPage />
      </ProtectedRoute>
    ),
  },
  {
    path: '/auth',
    element: <AuthLayout />,
    children: [
      { path: 'login', element: <LoginPage /> },
      { path: 'forgot-password', element: <ForgotPasswordPage /> },
      { path: 'reset-password', element: <ResetPasswordPage /> },
    ],
  },
  { path: '*', element: <Navigate to="/dashboard" replace /> },
  ],
  { basename: routerBasename },
);
