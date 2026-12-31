import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { TextField } from '@/components/ui/TextField';
import { pushToast } from '@/components/ui/toast-store';
import {
  changePasswordApi,
  currentUserQuery,
  forgotPasswordApi,
  loginApi,
  readAndClearHashToken,
  registerApi,
  resetPasswordApi,
  updateProfileApi,
  updateThemeApi,
  verifyEmailApi,
} from '@/features/auth/api';
import { ApiError } from '@/lib/api/errors';
import {
  applyDocumentTheme,
  THEME_OPTIONS,
  type UserTheme,
} from '@/lib/theme';

export function LoginPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: () => loginApi({ email, password }),
    onSuccess: (res) => {
      qc.setQueryData(currentUserQuery.queryKey, res.user);
      navigate('/', { replace: true });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Gagal masuk');
    },
  });

  return (
    <Card>
      <h1 className="font-display text-xl font-bold">Masuk ke BizzLab Tenant</h1>
      <p className="mt-1 text-sm text-muted">
        Kelola kamar, reservasi, dan Client Ledger dalam satu workspace terisolasi.
      </p>

      <form
        className="mt-5 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setError('');
          mutation.mutate();
        }}
      >
        <TextField
          label="Email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Password"
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && (
          <p className="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" isLoading={mutation.isPending}>
          Masuk
        </Button>
      </form>

      <div className="mt-5 flex items-center justify-between text-xs text-muted">
        <Link to="/forgot-password" className="text-primary hover:underline">
          Lupa password?
        </Link>
        <Link to="/register" className="font-medium text-primary hover:underline">
          Daftar akun baru
        </Link>
      </div>
    </Card>
  );
}

export function RegisterPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [doneMsg, setDoneMsg] = useState('');
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: () => registerApi({ name, email, password }),
    onSuccess: (res) => setDoneMsg(res.message),
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Registrasi gagal');
    },
  });

  if (doneMsg) {
    return (
      <Card>
        <h1 className="font-display text-xl font-bold">Cek Email Anda</h1>
        <p className="mt-2 text-sm text-body">{doneMsg}</p>
        <Link
          to="/login"
          className="mt-5 inline-block text-sm font-medium text-primary hover:underline"
        >
          Kembali ke halaman masuk
        </Link>
      </Card>
    );
  }

  return (
    <Card>
      <h1 className="font-display text-xl font-bold">Buat Akun BizzLab Tenant</h1>
      <p className="mt-1 text-sm text-muted">
        Password minimal 12 karakter demi keamanan data finansial properti Anda.
      </p>

      <form
        className="mt-5 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setError('');
          mutation.mutate();
        }}
      >
        <TextField
          label="Nama Lengkap"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <TextField
          label="Email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Password"
          type="password"
          required
          minLength={12}
          hint="Minimal 12 karakter"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && (
          <p className="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" isLoading={mutation.isPending}>
          Daftar
        </Button>
      </form>

      <p className="mt-5 text-center text-xs text-muted">
        Sudah punya akun?{' '}
        <Link to="/login" className="font-medium text-primary hover:underline">
          Masuk di sini
        </Link>
      </p>
    </Card>
  );
}

export function VerifyEmailPage() {
  const [status, setStatus] = useState<'loading' | 'ok' | 'err'>('loading');
  const [message, setMessage] = useState('Memverifikasi tautan…');

  useEffect(() => {
    const token = readAndClearHashToken();
    if (!token) {
      setStatus('err');
      setMessage('Token verifikasi tidak ditemukan.');
      return;
    }
    verifyEmailApi(token)
      .then((res) => {
        setStatus('ok');
        setMessage(res.message);
      })
      .catch((err) => {
        setStatus('err');
        setMessage(
          err instanceof ApiError ? err.message : 'Verifikasi gagal',
        );
      });
  }, []);

  return (
    <Card>
      <h1 className="font-display text-xl font-bold">Verifikasi Email</h1>
      <p
        className={`mt-2 text-sm ${status === 'err' ? 'text-danger' : 'text-body'}`}
      >
        {message}
      </p>
      <Link
        to="/login"
        className="mt-5 inline-block text-sm font-medium text-primary hover:underline"
      >
        Lanjut ke halaman masuk
      </Link>
    </Card>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sentMsg, setSentMsg] = useState('');

  const mutation = useMutation({
    mutationFn: () => forgotPasswordApi(email),
    onSuccess: (res) => setSentMsg(res.message),
  });

  return (
    <Card>
      <h1 className="font-display text-xl font-bold">Lupa Password</h1>
      {sentMsg ? (
        <p className="mt-3 text-sm text-body">{sentMsg}</p>
      ) : (
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
        >
          <TextField
            label="Email Akun"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" className="w-full" isLoading={mutation.isPending}>
            Kirim Tautan Reset
          </Button>
        </form>
      )}
      <Link
        to="/login"
        className="mt-5 inline-block text-xs font-medium text-primary hover:underline"
      >
        Kembali ke masuk
      </Link>
    </Card>
  );
}

export function ResetPasswordPage() {
  const [token] = useState(() => readAndClearHashToken());
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: () => resetPasswordApi({ token, password }),
    onSuccess: () => setDone(true),
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Gagal reset password');
    },
  });

  return (
    <Card>
      <h1 className="font-display text-xl font-bold">Atur Ulang Password</h1>
      {done ? (
        <>
          <p className="mt-2 text-sm text-success">
            Password berhasil diperbarui. Silakan masuk kembali.
          </p>
          <Link
            to="/login"
            className="mt-4 inline-block text-sm font-medium text-primary hover:underline"
          >
            Ke halaman masuk
          </Link>
        </>
      ) : (
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError('');
            mutation.mutate();
          }}
        >
          <TextField
            label="Password Baru"
            type="password"
            required
            minLength={12}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && <p className="text-xs text-danger">{error}</p>}
          <Button
            type="submit"
            className="w-full"
            disabled={!token}
            isLoading={mutation.isPending}
          >
            Simpan Password Baru
          </Button>
        </form>
      )}
    </Card>
  );
}

export function AccountPage() {
  const qc = useQueryClient();
  const { data: user } = useQuery(currentUserQuery);
  const [name, setName] = useState(user?.name ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const profileMut = useMutation({
    mutationFn: () => updateProfileApi(name),
    onSuccess: (res) => {
      qc.setQueryData(currentUserQuery.queryKey, res.user);
      pushToast('Profil diperbarui');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal', 'error'),
  });

  const themeMut = useMutation({
    mutationFn: (theme: UserTheme) => updateThemeApi(theme),
    onSuccess: (res) => {
      qc.setQueryData(currentUserQuery.queryKey, res.user);
      applyDocumentTheme(res.user.theme);
      pushToast('Tema berhasil diterapkan');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal ganti tema', 'error'),
  });

  const passMut = useMutation({
    mutationFn: () => changePasswordApi({ currentPassword, newPassword }),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      pushToast('Password berhasil diubah');
    },
    onError: (err) =>
      pushToast(err instanceof ApiError ? err.message : 'Gagal ubah password', 'error'),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Pengaturan Akun</h1>
        <p className="text-sm text-muted">
          Kelola profil, tema tampilan BizzLab, dan keamanan kata sandi Anda.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="font-display text-base font-semibold">Profil Dasar</h2>
          <form
            className="mt-4 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              profileMut.mutate();
            }}
          >
            <TextField label="Email" value={user?.email ?? ''} disabled />
            <TextField
              label="Nama"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Button type="submit" isLoading={profileMut.isPending}>
              Simpan Profil
            </Button>
          </form>
        </Card>

        <Card>
          <h2 className="font-display text-base font-semibold">Ubah Password</h2>
          <form
            className="mt-4 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              passMut.mutate();
            }}
          >
            <TextField
              label="Password Saat Ini"
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
            <TextField
              label="Password Baru (min. 12 karakter)"
              type="password"
              required
              minLength={12}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <Button type="submit" isLoading={passMut.isPending}>
              Perbarui Password
            </Button>
          </form>
        </Card>
      </div>

      <Card>
        <h2 className="font-display text-base font-semibold">
          Tema Tampilan (Standar BizzLab)
        </h2>
        <p className="mt-1 text-xs text-muted">
          Paket saat ini: <strong className="uppercase">{user?.plan ?? 'free'}</strong>
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {THEME_OPTIONS.map((opt) => {
            const active = user?.theme === opt.id;
            const locked = opt.proOnly && user?.plan !== 'pro';
            return (
              <button
                key={opt.id}
                type="button"
                disabled={locked || themeMut.isPending}
                onClick={() => themeMut.mutate(opt.id)}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  active
                    ? 'border-primary bg-primary-soft/60'
                    : 'border-border bg-surface hover:border-border-strong'
                } disabled:cursor-not-allowed disabled:opacity-60`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-text">{opt.name}</span>
                  <span className="rounded-full border border-border bg-canvas px-2 py-0.5 text-[11px] font-semibold text-muted">
                    {opt.badge}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-muted">{opt.description}</p>
              </button>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
