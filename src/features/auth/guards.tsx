import { useQuery } from '@tanstack/react-query';
import { Navigate, Outlet, useLocation } from 'react-router';

import { currentUserQuery } from '@/features/auth/api';

export function RequireAuth() {
  const { data: user, isPending } = useQuery(currentUserQuery);
  const location = useLocation();

  if (isPending) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas text-sm text-muted">
        Memuat sesi…
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}

export function GuestOnly() {
  const { data: user, isPending } = useQuery(currentUserQuery);

  if (isPending) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas text-sm text-muted">
        Memuat…
      </div>
    );
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
