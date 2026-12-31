import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { Link, useParams } from 'react-router';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CategoryBadge } from '@/components/ui/SemanticBadge';
import {
  getPaymentReceiptApi,
  getTenantStatementApi,
  listTenantsApi,
  listWorkspacePaymentsApi,
} from '@/features/tenants/api';
import { useWorkspace } from '@/features/workspace/context';
import { formatDate, formatDateTime, formatIdr } from '@/lib/format';

export function PaymentsPage() {
  const { active, activePropertyId } = useWorkspace();

  const paymentsQ = useQuery({
    queryKey: ['payments', active.id, activePropertyId],
    queryFn: () => listWorkspacePaymentsApi(active.id, activePropertyId),
  });

  const tenantsQ = useQuery({
    queryKey: ['tenants', active.id],
    queryFn: () => listTenantsApi(active.id),
  });

  const tenantMap = new Map((tenantsQ.data ?? []).map((t) => [t.id, t]));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold">
          Pembayaran & Kwitansi
        </h1>
        <p className="text-sm text-muted">
          Catatan 1:1 mutasi pembayaran nyata (QRIS / Cash / Bank Transfer)
          beserta kwitansi cetak.
        </p>
      </div>

      <Card className="overflow-x-auto p-0 sm:p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-surface-alt/50 text-xs text-muted uppercase">
            <tr>
              <th className="px-5 py-3">Kode Kwitansi</th>
              <th className="px-4 py-3">Tanggal</th>
              <th className="px-4 py-3">Penghuni</th>
              <th className="px-4 py-3">Metode</th>
              <th className="px-4 py-3">Overpayment</th>
              <th className="px-4 py-3 text-right">Nominal</th>
              <th className="px-5 py-3 text-right">Kwitansi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {(paymentsQ.data ?? []).map((p) => (
              <tr key={p.id} className="hover:bg-surface-alt/40">
                <td className="px-5 py-3.5 font-mono text-xs font-semibold text-primary">
                  {p.receiptCode}
                </td>
                <td className="px-4 py-3.5 text-xs text-muted">
                  {formatDateTime(p.paidAt)}
                </td>
                <td className="px-4 py-3.5 font-medium">
                  <Link
                    to={`/tenants/${p.tenantId}`}
                    className="hover:text-primary hover:underline"
                  >
                    {tenantMap.get(p.tenantId)?.displayName ?? '—'}
                  </Link>
                </td>
                <td className="px-4 py-3.5">
                  <CategoryBadge tone="success">{p.method}</CategoryBadge>
                </td>
                <td className="px-4 py-3.5 text-xs text-muted">
                  {p.overpaymentAmount > 0
                    ? `${p.overpaymentHandling} (${formatIdr(p.overpaymentAmount)})`
                    : '—'}
                </td>
                <td className="px-4 py-3.5 text-right font-mono font-semibold text-success tabular-nums">
                  {formatIdr(p.amount)}
                </td>
                <td className="px-5 py-3.5 text-right">
                  <Link to={`/print/receipt/${p.id}`}>
                    <Button size="sm" variant="secondary">
                      <Printer size={14} /> Cetak
                    </Button>
                  </Link>
                </td>
              </tr>
            ))}
            {(paymentsQ.data?.length ?? 0) === 0 && (
              <tr>
                <td
                  colSpan={7}
                  className="py-10 text-center text-sm text-muted"
                >
                  Belum ada catatan pembayaran.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export function PaymentReceiptPrintPage() {
  const { paymentId = '' } = useParams();
  const { active } = useWorkspace();
  const q = useQuery({
    queryKey: ['receipt', active.id, paymentId],
    queryFn: () => getPaymentReceiptApi(active.id, paymentId),
    enabled: Boolean(paymentId),
  });

  if (q.isPending) return <p className="p-8 text-center text-sm">Memuat kwitansi…</p>;
  const data = q.data;
  if (!data) return <p className="p-8 text-center text-sm text-danger">Kwitansi tidak ditemukan.</p>;

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-6">
      <div className="flex justify-between print:hidden">
        <Link to="/payments">
          <Button variant="secondary">Kembali</Button>
        </Link>
        <Button onClick={() => window.print()}>
          <Printer size={16} /> Cetak / Simpan PDF
        </Button>
      </div>

      <Card className="space-y-5">
        <div className="flex items-start justify-between border-b border-border pb-4">
          <div>
            <p className="font-display text-lg font-bold text-primary">
              {data.property?.name ?? 'BizzLab Tenant'}
            </p>
            <p className="text-xs text-muted">{data.property?.address}</p>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold text-muted uppercase">
              KWITANSI PEMBAYARAN
            </p>
            <p className="font-mono text-sm font-bold">
              {data.payment.receiptCode}
            </p>
            <p className="text-xs text-muted">
              {formatDateTime(data.payment.paidAt)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-xs text-muted">Diterima Dari</p>
            <p className="font-semibold">{data.tenant?.displayName ?? '—'}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted">Metode & Nominal</p>
            <p className="font-mono text-xl font-bold text-success">
              {formatIdr(data.payment.amount)}
            </p>
            <p className="text-xs text-muted">
              {data.payment.method}{' '}
              {data.payment.externalRef ? `• Ref: ${data.payment.externalRef}` : ''}
            </p>
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold text-muted uppercase">
            Rincian Alokasi Pembayaran ({data.payment.allocationMode})
          </p>
          <div className="divide-y divide-border rounded-lg border border-border text-sm">
            {data.allocations.map((a, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between px-3 py-2"
              >
                <span>
                  {a.description} ({formatDate(a.entryDate)})
                </span>
                <span className="font-mono font-medium tabular-nums">
                  {formatIdr(a.amount)}
                </span>
              </div>
            ))}
            {data.payment.overpaymentAmount > 0 && (
              <div className="flex items-center justify-between px-3 py-2 text-xs text-muted">
                <span>
                  Kelebihan Bayar ({data.payment.overpaymentHandling})
                </span>
                <span className="font-mono font-medium">
                  {formatIdr(data.payment.overpaymentAmount)}
                </span>
              </div>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

export function TenantStatementPrintPage() {
  const { tenantId = '' } = useParams();
  const { active } = useWorkspace();
  const q = useQuery({
    queryKey: ['statement', active.id, tenantId],
    queryFn: () => getTenantStatementApi(active.id, tenantId),
    enabled: Boolean(tenantId),
  });

  if (q.isPending) return <p className="p-8 text-center text-sm">Memuat statement…</p>;
  const data = q.data;
  if (!data) return <p className="p-8 text-center text-sm text-danger">Data tidak ditemukan.</p>;

  const s = data.tenant.balanceSummary;

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div className="flex justify-between print:hidden">
        <Link to={`/tenants/${tenantId}`}>
          <Button variant="secondary">Kembali ke Ledger</Button>
        </Link>
        <Button onClick={() => window.print()}>
          <Printer size={16} /> Cetak / Simpan PDF
        </Button>
      </div>

      <Card className="space-y-5">
        <div className="flex items-start justify-between border-b border-border pb-4">
          <div>
            <p className="font-display text-lg font-bold text-primary">
              REKENING KORAN PENGHUNI (CLIENT STATEMENT)
            </p>
            <p className="text-sm font-semibold">{data.tenant.displayName}</p>
            <p className="text-xs text-muted">{data.tenant.phone}</p>
          </div>
          <div className="text-right text-xs text-muted">
            <p>Dicetak: {formatDateTime(data.generatedAt)}</p>
            <p className="mt-1 font-mono text-base font-bold text-text">
              {s.outstandingBalance > 0
                ? `Outstanding: ${formatIdr(s.outstandingBalance)}`
                : s.creditBalance > 0
                  ? `Credit Balance: ${formatIdr(s.creditBalance)}`
                  : 'Status: LUNAS'}
            </p>
          </div>
        </div>

        <table className="w-full text-left text-xs">
          <thead className="border-b border-border uppercase text-muted">
            <tr>
              <th className="py-2 pr-2">#</th>
              <th className="py-2 pr-2">Tanggal</th>
              <th className="py-2 pr-2">Deskripsi</th>
              <th className="py-2 pr-2 text-right">Debit</th>
              <th className="py-2 pr-2 text-right">Credit</th>
              <th className="py-2 text-right">Saldo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.entries.map((e) => (
              <tr key={e.id}>
                <td className="py-2 pr-2 font-mono">{e.sequenceNo}</td>
                <td className="py-2 pr-2 whitespace-nowrap">
                  {formatDate(e.entryDate)}
                </td>
                <td className="py-2 pr-2">{e.description}</td>
                <td className="py-2 pr-2 text-right font-mono tabular-nums">
                  {e.direction === 'DEBIT' ? formatIdr(e.amount) : '—'}
                </td>
                <td className="py-2 pr-2 text-right font-mono tabular-nums">
                  {e.direction === 'CREDIT' ? formatIdr(e.amount) : '—'}
                </td>
                <td className="py-2 text-right font-mono font-semibold tabular-nums">
                  {formatIdr(e.runningBalanceAfter)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
