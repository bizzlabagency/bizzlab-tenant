import { Outlet } from 'react-router';

export function AuthLayout() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas p-4">
      <div className="mb-6 flex items-center gap-2.5">
        <img
          src="/brand/bizzlab-logo.png"
          alt="BizzLab Tenant"
          width={32}
          height={32}
          className="h-8 w-8 object-contain"
        />
        <span className="font-display text-xl font-bold tracking-tight text-primary">
          BizzLab Tenant
        </span>
      </div>
      <div className="w-full max-w-md">
        <Outlet />
      </div>
    </div>
  );
}

export function PublicFormLayout() {
  return (
    <div className="min-h-dvh bg-canvas px-4 py-8">
      <div className="mx-auto max-w-lg">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <img
            src="/brand/bizzlab-logo.png"
            alt="BizzLab Tenant"
            width={28}
            height={28}
            className="h-7 w-7 object-contain"
          />
          <span className="font-display text-lg font-bold tracking-tight text-primary">
            BizzLab Tenant
          </span>
        </div>
        <Outlet />
      </div>
    </div>
  );
}
