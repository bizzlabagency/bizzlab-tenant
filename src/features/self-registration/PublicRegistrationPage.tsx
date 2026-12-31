import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Lock, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SelectField } from '@/components/ui/SelectField';
import { TextField } from '@/components/ui/TextField';
import { readAndClearHashToken } from '@/features/auth/api';
import {
  submitPublicRegistrationApi,
  verifyPublicRegistrationApi,
} from '@/features/tenants/api';
import { ApiError } from '@/lib/api/errors';

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Gagal membaca file'));
    reader.readAsDataURL(file);
  });
}

/**
 * Halaman publik mobile-first /daftar-pribadi#token=...
 * Token langsung dibersihkan dari URL bar dan dikirim via header X-Registration-Token.
 */
export function PublicRegistrationPage() {
  const [token] = useState(() => readAndClearHashToken());
  const [verifyState, setVerifyState] = useState<
    | { status: 'loading' }
    | { status: 'valid'; propertyName: string; tenantDisplayName: string }
    | { status: 'invalid'; message: string }
  >({ status: 'loading' });

  const [fullLegalName, setFullLegalName] = useState('');
  const [idType, setIdType] = useState<'KTP' | 'SIM' | 'PASSPORT' | 'OTHER'>(
    'KTP',
  );
  const [idNumber, setIdNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [idDocBase64, setIdDocBase64] = useState<string | undefined>();
  const [fileName, setFileName] = useState('');
  const [submitErr, setSubmitErr] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!token) {
      setVerifyState({
        status: 'invalid',
        message: 'Tautan pendaftaran tidak valid atau sudah tidak aktif.',
      });
      return;
    }
    verifyPublicRegistrationApi(token)
      .then((res) =>
        setVerifyState({
          status: 'valid',
          propertyName: res.propertyName,
          tenantDisplayName: res.tenantDisplayName,
        }),
      )
      .catch((err) =>
        setVerifyState({
          status: 'invalid',
          message:
            err instanceof ApiError
              ? err.message
              : 'Tautan tidak valid atau sudah digunakan.',
        }),
      );
  }, [token]);

  const submitMut = useMutation({
    mutationFn: () =>
      submitPublicRegistrationApi(token, {
        fullLegalName,
        idType,
        idNumber,
        address: address.trim() || undefined,
        dateOfBirth: dateOfBirth || null,
        emergencyContactName: emergencyName.trim() || undefined,
        emergencyContactPhone: emergencyPhone.trim() || undefined,
        idDocumentBase64: idDocBase64,
      }),
    onSuccess: () => setSubmitted(true),
    onError: (err) =>
      setSubmitErr(err instanceof ApiError ? err.message : 'Gagal mengirim data'),
  });

  if (submitted) {
    return (
      <Card className="text-center">
        <CheckCircle2 size={40} className="mx-auto text-success" />
        <h1 className="mt-3 font-display text-xl font-bold">
          Data Pribadi Berhasil Tersimpan
        </h1>
        <p className="mt-2 text-sm text-muted">
          Terima kasih. Data Anda telah dienkripsi dengan standar AES-256-GCM
          dan tautan sekali pakai ini telah otomatis dinonaktifkan.
        </p>
      </Card>
    );
  }

  if (verifyState.status === 'loading') {
    return (
      <Card className="text-center text-sm text-muted">
        Memverifikasi tautan keamanan…
      </Card>
    );
  }

  if (verifyState.status === 'invalid') {
    return (
      <Card className="text-center">
        <ShieldAlert size={36} className="mx-auto text-danger" />
        <h1 className="mt-3 font-display text-lg font-bold">
          Tautan Tidak Valid
        </h1>
        <p className="mt-1 text-sm text-muted">{verifyState.message}</p>
      </Card>
    );
  }

  return (
    <Card>
      <div className="mb-4 flex items-center gap-2 text-xs font-medium text-primary">
        <Lock size={14} /> Formulir Terenkripsi (Single-Use)
      </div>
      <h1 className="font-display text-xl font-bold">
        Daftar Pribadi — {verifyState.propertyName}
      </h1>
      <p className="mt-1 text-sm text-muted">
        Halo <strong>{verifyState.tenantDisplayName}</strong>, formulir ini
        bersifat opsional untuk melengkapi data identitas Anda secara aman.
        Hanya pemilik properti yang berwenang yang dapat mengaksesnya.
      </p>

      <form
        className="mt-5 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setSubmitErr('');
          submitMut.mutate();
        }}
      >
        <TextField
          label="Nama Lengkap Sesuai Identitas"
          required
          value={fullLegalName}
          onChange={(e) => setFullLegalName(e.target.value)}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SelectField
            label="Jenis Identitas"
            value={idType}
            onChange={(e) =>
              setIdType(e.target.value as 'KTP' | 'SIM' | 'PASSPORT' | 'OTHER')
            }
          >
            <option value="KTP">KTP</option>
            <option value="SIM">SIM</option>
            <option value="PASSPORT">Passport</option>
            <option value="OTHER">Lainnya</option>
          </SelectField>
          <TextField
            label="Nomor Identitas / NIK"
            required
            value={idNumber}
            onChange={(e) => setIdNumber(e.target.value)}
          />
        </div>
        <TextField
          label="Tanggal Lahir (opsional)"
          type="date"
          value={dateOfBirth}
          onChange={(e) => setDateOfBirth(e.target.value)}
        />
        <TextField
          label="Alamat Sesuai KTP (opsional)"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField
            label="Nama Kontak Darurat (opsional)"
            value={emergencyName}
            onChange={(e) => setEmergencyName(e.target.value)}
          />
          <TextField
            label="No. HP Darurat (opsional)"
            value={emergencyPhone}
            onChange={(e) => setEmergencyPhone(e.target.value)}
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-text">
            Foto KTP / Identitas (opsional, JPEG/PNG/WEBP/PDF maks 5 MB)
          </label>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) {
                setIdDocBase64(undefined);
                setFileName('');
                return;
              }
              if (file.size > 5 * 1024 * 1024) {
                setSubmitErr('Ukuran file maksimal 5 MB');
                return;
              }
              setSubmitErr('');
              setFileName(file.name);
              setIdDocBase64(await fileToBase64(file));
            }}
            className="block w-full text-xs text-muted file:mr-3 file:rounded-lg file:border file:border-border file:bg-surface-alt file:px-3 file:py-2 file:text-xs file:font-medium file:text-text"
          />
          {fileName && (
            <p className="mt-1 text-xs text-success">File siap diunggah: {fileName}</p>
          )}
        </div>

        {submitErr && (
          <p className="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger">
            {submitErr}
          </p>
        )}

        <Button
          type="submit"
          className="w-full"
          isLoading={submitMut.isPending}
        >
          Kirim Data Pribadi Secara Aman
        </Button>
      </form>
    </Card>
  );
}
