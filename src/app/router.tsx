import { createBrowserRouter } from 'react-router';

import { AuditLogPage } from '@/features/audit/AuditLogPage';
import {
  AccountPage,
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from '@/features/auth/AuthPages';
import { GuestOnly, RequireAuth } from '@/features/auth/guards';
import { CatalogPage } from '@/features/catalog/CatalogPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import {
  PaymentReceiptPrintPage,
  PaymentsPage,
  TenantStatementPrintPage,
} from '@/features/payments/PaymentsAndPrintPages';
import { PropertiesPage } from '@/features/properties/PropertiesPage';
import { RoomsHubPage } from '@/features/rooms/RoomsHubPage';
import { PublicRegistrationPage } from '@/features/self-registration/PublicRegistrationPage';
import { TenantDetailPage } from '@/features/tenants/TenantDetailPage';
import { TenantsPage } from '@/features/tenants/TenantsPage';
import {
  AcceptInvitePage,
  MembersPage,
  SettingsPage,
  WorkspaceGate,
} from '@/features/workspace/WorkspacePages';
import { AppLayout } from '@/layouts/AppLayout';
import { AuthLayout, PublicFormLayout } from '@/layouts/AuthLayout';

export const router = createBrowserRouter([
  // Rute Publik: Form "Daftar Pribadi" oleh Tenant (Single-Use #token=)
  {
    element: <PublicFormLayout />,
    children: [
      { path: '/daftar-pribadi', element: <PublicRegistrationPage /> },
    ],
  },

  // Rute Guest / Auth
  {
    element: <GuestOnly />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
          { path: '/forgot-password', element: <ForgotPasswordPage /> },
        ],
      },
    ],
  },

  {
    element: <AuthLayout />,
    children: [
      { path: '/verify-email', element: <VerifyEmailPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
    ],
  },

  // Rute Terautentikasi
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AuthLayout />,
        children: [{ path: '/invite', element: <AcceptInvitePage /> }],
      },
      {
        element: <WorkspaceGate />,
        children: [
          // Halaman Cetak Bersih
          { path: '/print/receipt/:paymentId', element: <PaymentReceiptPrintPage /> },
          { path: '/print/statement/:tenantId', element: <TenantStatementPrintPage /> },

          // App Shell Utama
          {
            element: <AppLayout />,
            children: [
              { path: '/', element: <DashboardPage /> },
              { path: '/rooms', element: <RoomsHubPage /> },
              { path: '/tenants', element: <TenantsPage /> },
              { path: '/tenants/:tenantId', element: <TenantDetailPage /> },
              { path: '/payments', element: <PaymentsPage /> },
              { path: '/catalog', element: <CatalogPage /> },
              { path: '/properties', element: <PropertiesPage /> },
              { path: '/members', element: <MembersPage /> },
              { path: '/audit-logs', element: <AuditLogPage /> },
              { path: '/settings', element: <SettingsPage /> },
              { path: '/account', element: <AccountPage /> },
            ],
          },
        ],
      },
    ],
  },
]);
