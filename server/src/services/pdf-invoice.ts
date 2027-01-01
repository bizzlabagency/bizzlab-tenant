import PDFDocument from 'pdfkit';
import mongoose from 'mongoose';

import {
  assertPropertyAccess,
  type WorkspaceContext,
} from '../middleware/workspace.js';
import { LedgerEntry } from '../models/ledger-entry.js';
import { Payment } from '../models/payment.js';
import { PaymentAllocation } from '../models/payment-allocation.js';
import { Property } from '../models/property.js';
import { RentalTransaction } from '../models/rental-transaction.js';
import { Room } from '../models/room.js';
import { Tenant } from '../models/tenant.js';
import { Workspace } from '../models/workspace.js';
import { AppError } from '../utils/app-error.js';
import { getWorkspaceEffectivePlan } from './plan-enforcement.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const notFound = () =>
  new AppError(404, 'NOT_FOUND', 'Resource tidak ditemukan');

function formatIdr(n: number): string {
  const abs = Math.abs(Math.round(n));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return n < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

function formatWibDate(d: Date): string {
  const wib = new Date(d.getTime() + 7 * 3_600_000);
  const dd = String(wib.getUTCDate()).padStart(2, '0');
  const mm = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = wib.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatWibDateTime(d: Date): string {
  const wib = new Date(d.getTime() + 7 * 3_600_000);
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mi = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${formatWibDate(d)} ${hh}:${mi} WIB`;
}

function renderPdfToBuffer(
  draw: (doc: PDFKit.PDFDocument) => void,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 44 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    draw(doc);
    doc.end();
  });
}

function drawHeaderBand(
  doc: PDFKit.PDFDocument,
  title: string,
  code: string,
  businessName: string,
  businessSub: string,
  dateLabel: string,
) {
  doc.rect(44, 40, 507, 68).fill('#10243A');
  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(15)
    .text(businessName, 58, 54, { width: 290 });
  doc
    .fillColor('#CBD5E1')
    .font('Helvetica')
    .fontSize(8.5)
    .text(businessSub || 'Property Rental & Tenant Management', 58, 75, {
      width: 290,
    });

  doc
    .fillColor('#A5B4FC')
    .font('Helvetica-Bold')
    .fontSize(9)
    .text(title, 355, 50, { width: 182, align: 'right' });
  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(12)
    .text(code, 355, 64, { width: 182, align: 'right' });
  doc
    .fillColor('#CBD5E1')
    .font('Helvetica')
    .fontSize(8.5)
    .text(dateLabel, 355, 83, { width: 182, align: 'right' });

  doc.fillColor('#0F172A');
  doc.y = 124;
}

function drawFooter(doc: PDFKit.PDFDocument, showWatermark = false) {
  const y = 782;
  doc
    .strokeColor('#E2E8F0')
    .lineWidth(0.75)
    .moveTo(44, y - 8)
    .lineTo(551, y - 8)
    .stroke();
  doc
    .fillColor('#64748B')
    .font('Helvetica')
    .fontSize(8)
    .text(
      showWatermark
        ? 'Powered by BizzLab Tenant (Free Plan) — Upgrade ke Pro untuk dokumen tanpa watermark.'
        : 'Dokumen ini diterbitkan secara elektronik dan sah tanpa tanda tangan basah.',
      44,
      y,
      { width: 507, align: 'center' },
    );
}

/**
 * Invoice PDF resmi untuk 1 Transaksi Sewa (termasuk segmen perpanjangan, add-on terhubung, diskon & pembayaran).
 */
export async function buildRentalInvoicePdf(input: {
  workspace: WorkspaceContext;
  rentalId: string;
}): Promise<{ filename: string; buffer: Buffer }> {
  const { workspace, rentalId } = input;
  if (!OBJECT_ID_RE.test(rentalId)) throw notFound();

  const rental = await RentalTransaction.findOne({
    _id: rentalId,
    workspaceId: workspace.id,
  }).lean();
  if (!rental) throw notFound();
  assertPropertyAccess(workspace, rental.propertyId.toString());

  const [planInfo, wsDoc, property, room, tenant, entries, allocs] = await Promise.all([
    getWorkspaceEffectivePlan(workspace.id),
    Workspace.findById(workspace.id).select('name').lean(),
    Property.findById(rental.propertyId).lean(),
    Room.findById(rental.roomId).lean(),
    Tenant.findById(rental.tenantId).lean(),
    LedgerEntry.find({
      workspaceId: workspace.id,
      rentalTransactionId: rental._id,
    })
      .sort({ sequenceNo: 1 })
      .lean(),
    PaymentAllocation.find({
      workspaceId: workspace.id,
      rentalTransactionId: rental._id,
      direction: 'APPLY',
    })
      .sort({ createdAt: 1 })
      .lean(),
  ]);

  const paymentIds = allocs
    .map((a) => a.paymentId)
    .filter((id): id is mongoose.Types.ObjectId => Boolean(id));
  const payments = paymentIds.length
    ? await Payment.find({ _id: mongoose.trusted({ $in: paymentIds }) }).lean()
    : [];
  const payMap = new Map(payments.map((p) => [p._id.toString(), p]));

  const invoiceNo = `INV-${rental.transactionCode}`;
  const totalBilled = rental.billingSummary?.totalBilled ?? 0;
  const totalPaid = rental.billingSummary?.totalPaid ?? 0;
  const remaining = Math.max(0, totalBilled - totalPaid);
  const payStatus = rental.billingSummary?.paymentStatus ?? 'UNPAID';

  const buffer = await renderPdfToBuffer((doc) => {
    drawHeaderBand(
      doc,
      'INVOICE SEWA',
      invoiceNo,
      property?.name ?? wsDoc?.name ?? 'BizzLab Tenant',
      property?.address ?? '',
      `Tanggal Terbit: ${formatWibDate(rental.bookingDate)}`,
    );

    // Info Grid
    const infoTop = doc.y;
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor('#64748B')
      .text('DITAGIHKAN KEPADA', 44, infoTop);
    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#0F172A')
      .text(tenant?.displayName ?? '-', 44, infoTop + 14);
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#475569')
      .text(tenant?.phone || '-', 44, infoTop + 30);

    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor('#64748B')
      .text('DETAIL KAMAR & PERIODE', 290, infoTop);
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor('#0F172A')
      .text(
        `${room?.roomCode ?? '-'} — ${room?.name ?? ''}`,
        290,
        infoTop + 14,
      );
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#475569')
      .text(
        `Check-in: ${formatWibDateTime(rental.checkInAt)}`,
        290,
        infoTop + 28,
      )
      .text(
        `Check-out: ${formatWibDateTime(rental.checkOutAt)}`,
        290,
        infoTop + 41,
      );

    // Status pill
    const badgeColor =
      payStatus === 'PAID'
        ? '#15803D'
        : payStatus === 'PARTIAL'
          ? '#B45309'
          : '#B91C1C';
    const badgeText =
      payStatus === 'PAID'
        ? 'LUNAS'
        : payStatus === 'PARTIAL'
          ? 'BAYAR SEBAGIAN'
          : 'BELUM BAYAR';
    doc
      .roundedRect(44, infoTop + 54, 115, 20, 4)
      .fill(badgeColor);
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(badgeText, 44, infoTop + 59, { width: 115, align: 'center' });

    doc.y = infoTop + 90;

    // Itemized Table Header
    const drawTableHeader = (y: number) => {
      doc.rect(44, y, 507, 22).fill('#F1F5F9');
      doc
        .fillColor('#334155')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('Deskripsi Tagihan', 52, y + 7, { width: 255 })
        .text('Qty', 312, y + 7, { width: 45, align: 'right' })
        .text('Harga Satuan', 362, y + 7, { width: 88, align: 'right' })
        .text('Subtotal', 455, y + 7, { width: 88, align: 'right' });
      return y + 26;
    };

    let y = drawTableHeader(doc.y);

    // Rental segments
    for (const seg of rental.segments ?? []) {
      const label = `${seg.segmentType === 'EXTENSION' ? 'Perpanjangan' : 'Sewa Kamar'} — ${seg.ratePlanNameSnapshot} (${formatWibDate(seg.startAt)} s/d ${formatWibDate(seg.endAt)})`;
      doc
        .fillColor('#0F172A')
        .font('Helvetica')
        .fontSize(9)
        .text(label, 52, y, { width: 255 })
        .text(`${seg.unitCount}`, 312, y, { width: 45, align: 'right' })
        .text(formatIdr(seg.unitPriceSnapshot), 362, y, {
          width: 88,
          align: 'right',
        })
        .text(formatIdr(seg.subtotal), 455, y, { width: 88, align: 'right' });
      y += 22;
      if (seg.discountAmount > 0) {
        doc
          .fillColor('#15803D')
          .fontSize(8.5)
          .text(`  Diskon (${seg.ratePlanNameSnapshot})`, 52, y, { width: 390 })
          .text(`-${formatIdr(seg.discountAmount)}`, 455, y, {
            width: 88,
            align: 'right',
          });
        y += 18;
      }
    }

    // Add-ons / Late Fees linked to this rental
    const extraCharges = entries.filter(
      (e) =>
        e.direction === 'DEBIT' &&
        (e.entryType === 'ADDON_CHARGE' ||
          e.entryType === 'FEE_CHARGE' ||
          e.entryType === 'DEBIT_ADJUSTMENT'),
    );

    for (const ch of extraCharges) {
      if (ch.lineItems && ch.lineItems.length > 0) {
        for (const li of ch.lineItems) {
          doc
            .fillColor('#0F172A')
            .font('Helvetica')
            .fontSize(9)
            .text(li.nameSnapshot, 52, y, { width: 255 })
            .text(`${li.qty}`, 312, y, { width: 45, align: 'right' })
            .text(formatIdr(li.unitPriceSnapshot), 362, y, {
              width: 88,
              align: 'right',
            })
            .text(formatIdr(li.subtotal), 455, y, {
              width: 88,
              align: 'right',
            });
          y += 20;
        }
      } else {
        doc
          .fillColor('#0F172A')
          .font('Helvetica')
          .fontSize(9)
          .text(ch.description, 52, y, { width: 255 })
          .text('1', 312, y, { width: 45, align: 'right' })
          .text(formatIdr(ch.amount), 362, y, { width: 88, align: 'right' })
          .text(formatIdr(ch.amount), 455, y, { width: 88, align: 'right' });
        y += 20;
      }
    }

    // Totals box
    y += 10;
    doc
      .strokeColor('#CBD5E1')
      .lineWidth(1)
      .moveTo(310, y)
      .lineTo(551, y)
      .stroke();
    y += 10;

    const drawTotalLine = (
      label: string,
      amount: number,
      bold = false,
      color = '#0F172A',
    ) => {
      doc
        .fillColor(color)
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(bold ? 10.5 : 9.5)
        .text(label, 310, y, { width: 135 })
        .text(formatIdr(amount), 448, y, { width: 95, align: 'right' });
      y += bold ? 22 : 17;
    };

    drawTotalLine('Total Tagihan', totalBilled, true);
    drawTotalLine('Sudah Dibayar', totalPaid, false, '#15803D');
    drawTotalLine(
      'Sisa Tagihan',
      remaining,
      true,
      remaining > 0 ? '#B91C1C' : '#15803D',
    );

    // Allocations / Payment history
    if (allocs.length > 0) {
      y += 14;
      doc
        .fillColor('#64748B')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('RIWAYAT ALOKASI PEMBAYARAN', 44, y);
      y += 16;
      for (const a of allocs) {
        const pay = a.paymentId ? payMap.get(a.paymentId.toString()) : undefined;
        const desc = pay
          ? `${pay.receiptCode} (${pay.method}) — ${formatWibDate(pay.paidAt)}`
          : 'Potongan Credit Balance / Diskon';
        doc
          .fillColor('#334155')
          .font('Helvetica')
          .fontSize(8.5)
          .text(desc, 52, y, { width: 390 })
          .text(formatIdr(a.amount), 448, y, { width: 95, align: 'right' });
        y += 16;
      }
    }

    if (rental.notes) {
      y += 12;
      doc
        .fillColor('#64748B')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('CATATAN', 44, y);
      doc
        .fillColor('#334155')
        .font('Helvetica')
        .fontSize(8.5)
        .text(rental.notes, 44, y + 13, { width: 507 });
    }

    drawFooter(doc, planInfo.limits.invoicePdfWatermark);
  });

  return { filename: `${invoiceNo}.pdf`, buffer };
}

/**
 * Kwitansi Pembayaran PDF resmi (1:1 dengan dokumen Payment).
 */
export async function buildPaymentReceiptPdf(input: {
  workspace: WorkspaceContext;
  paymentId: string;
}): Promise<{ filename: string; buffer: Buffer }> {
  const { workspace, paymentId } = input;
  if (!OBJECT_ID_RE.test(paymentId)) throw notFound();

  const payment = await Payment.findOne({
    _id: paymentId,
    workspaceId: workspace.id,
  }).lean();
  if (!payment) throw notFound();
  assertPropertyAccess(workspace, payment.propertyId.toString());

  const [planInfo, wsDoc, property, tenant, allocs] = await Promise.all([
    getWorkspaceEffectivePlan(workspace.id),
    Workspace.findById(workspace.id).select('name').lean(),
    Property.findById(payment.propertyId).lean(),
    Tenant.findById(payment.tenantId).lean(),
    PaymentAllocation.find({
      workspaceId: workspace.id,
      paymentId: payment._id,
      direction: 'APPLY',
    })
      .sort({ createdAt: 1 })
      .lean(),
  ]);

  const targetIds = allocs.map((a) => a.targetLedgerEntryId);
  const targets = targetIds.length
    ? await LedgerEntry.find({ _id: mongoose.trusted({ $in: targetIds }) }).lean()
    : [];
  const targetMap = new Map(targets.map((t) => [t._id.toString(), t]));

  const buffer = await renderPdfToBuffer((doc) => {
    drawHeaderBand(
      doc,
      'KWITANSI PEMBAYARAN',
      payment.receiptCode,
      property?.name ?? wsDoc?.name ?? 'BizzLab Tenant',
      property?.address ?? '',
      formatWibDateTime(payment.paidAt),
    );

    const top = doc.y;
    doc
      .fillColor('#64748B')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('DITERIMA DARI', 44, top);
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(12)
      .text(tenant?.displayName ?? '-', 44, top + 14);
    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(9)
      .text(tenant?.phone || '-', 44, top + 31);

    doc.roundedRect(330, top, 221, 56, 6).fill('#F0FDF4');
    doc
      .fillColor('#15803D')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(`NOMINAL DITERIMA (${payment.method})`, 342, top + 10, {
        width: 197,
        align: 'right',
      });
    doc
      .fillColor('#14532D')
      .font('Helvetica-Bold')
      .fontSize(16)
      .text(formatIdr(payment.amount), 342, top + 26, {
        width: 197,
        align: 'right',
      });

    let y = top + 74;
    if (payment.externalRef) {
      doc
        .fillColor('#475569')
        .font('Helvetica')
        .fontSize(9)
        .text(`Referensi Transaksi: ${payment.externalRef}`, 44, y);
      y += 18;
    }

    doc
      .fillColor('#64748B')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(`RINCIAN ALOKASI (${payment.allocationMode})`, 44, y);
    y += 16;

    doc.rect(44, y, 507, 22).fill('#F1F5F9');
    doc
      .fillColor('#334155')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('Tagihan Terbayar', 52, y + 7, { width: 320 })
      .text('Tanggal Tagihan', 372, y + 7, { width: 80 })
      .text('Dialokasikan', 455, y + 7, { width: 88, align: 'right' });
    y += 28;

    for (const a of allocs) {
      const target = targetMap.get(a.targetLedgerEntryId.toString());
      doc
        .fillColor('#0F172A')
        .font('Helvetica')
        .fontSize(9)
        .text(target?.description ?? 'Tagihan', 52, y, { width: 315 })
        .text(target ? formatWibDate(target.entryDate) : '-', 372, y, {
          width: 80,
        })
        .text(formatIdr(a.amount), 455, y, { width: 88, align: 'right' });
      y += 20;
    }

    if (payment.overpaymentAmount > 0) {
      doc
        .fillColor('#475569')
        .font('Helvetica-Oblique')
        .fontSize(9)
        .text(
          payment.overpaymentHandling === 'TIP'
            ? 'Kelebihan Bayar Disengaja / Tip (Non-Refundable)'
            : 'Kelebihan Bayar disimpan sebagai Credit Balance',
          52,
          y,
          { width: 390 },
        )
        .text(formatIdr(payment.overpaymentAmount), 455, y, {
          width: 88,
          align: 'right',
        });
      y += 20;
    }

    if (payment.notes) {
      y += 12;
      doc
        .fillColor('#64748B')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('CATATAN', 44, y);
      doc
        .fillColor('#334155')
        .font('Helvetica')
        .fontSize(8.5)
        .text(payment.notes, 44, y + 13, { width: 507 });
    }

    drawFooter(doc, planInfo.limits.invoicePdfWatermark);
  });

  return { filename: `KWITANSI-${payment.receiptCode}.pdf`, buffer };
}

/**
 * Invoice / Rekening Koran Penghuni (Client Statement PDF).
 */
export async function buildTenantStatementPdf(input: {
  workspace: WorkspaceContext;
  tenantId: string;
  from?: Date;
  to?: Date;
}): Promise<{ filename: string; buffer: Buffer }> {
  const { workspace, tenantId, from, to } = input;
  if (!OBJECT_ID_RE.test(tenantId)) throw notFound();

  const [planInfo, wsDoc, tenant] = await Promise.all([
    getWorkspaceEffectivePlan(workspace.id),
    Workspace.findById(workspace.id).select('name').lean(),
    Tenant.findOne({ _id: tenantId, workspaceId: workspace.id }).lean(),
  ]);
  if (!tenant) throw notFound();

  const filter: Record<string, unknown> = {
    workspaceId: workspace.id,
    tenantId: tenant._id,
  };
  if (from || to) {
    const range: Record<string, Date> = {};
    if (from) range.$gte = from;
    if (to) range.$lte = to;
    filter.entryDate = mongoose.trusted(range);
  }

  const entries = await LedgerEntry.find(filter).sort({ sequenceNo: 1 }).lean();
  const s = tenant.balanceSummary;

  const buffer = await renderPdfToBuffer((doc) => {
    drawHeaderBand(
      doc,
      'INVOICE & REKENING KORAN',
      tenant.displayName.toUpperCase(),
      wsDoc?.name ?? 'BizzLab Tenant',
      tenant.phone ? `Telp Penghuni: ${tenant.phone}` : 'Client Subsidiary Ledger',
      `Dicetak: ${formatWibDateTime(new Date())}`,
    );

    // KPI Summary Boxes
    const boxY = doc.y;
    const boxes = [
      { label: 'TOTAL SEWA', val: formatIdr(s.totalRoomRental), color: '#0F172A' },
      { label: 'ADD-ON / JAJANAN', val: formatIdr(s.totalAddons), color: '#0F172A' },
      { label: 'TOTAL BAYAR', val: formatIdr(s.totalPayments), color: '#15803D' },
      {
        label: s.outstandingBalance > 0 ? 'OUTSTANDING' : 'CREDIT BALANCE',
        val: formatIdr(
          s.outstandingBalance > 0 ? s.outstandingBalance : s.creditBalance,
        ),
        color: s.outstandingBalance > 0 ? '#B91C1C' : '#15803D',
      },
    ];
    boxes.forEach((b, idx) => {
      const x = 44 + idx * 129;
      doc.roundedRect(x, boxY, 121, 46, 5).fill('#F8FAFC').stroke('#E2E8F0');
      doc
        .fillColor('#64748B')
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .text(b.label, x + 8, boxY + 9, { width: 105 });
      doc
        .fillColor(b.color)
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .text(b.val, x + 8, boxY + 24, { width: 105 });
    });

    let y = boxY + 62;

    const drawHeader = () => {
      doc.rect(44, y, 507, 20).fill('#10243A');
      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(8)
        .text('#', 49, y + 6, { width: 22 })
        .text('Tanggal', 74, y + 6, { width: 62 })
        .text('Deskripsi', 140, y + 6, { width: 175 })
        .text('Debit', 318, y + 6, { width: 72, align: 'right' })
        .text('Credit', 394, y + 6, { width: 72, align: 'right' })
        .text('Saldo', 470, y + 6, { width: 75, align: 'right' });
      y += 24;
    };

    drawHeader();

    for (const e of entries) {
      if (y > 742) {
        drawFooter(doc, planInfo.limits.invoicePdfWatermark);
        doc.addPage();
        y = 48;
        drawHeader();
      }
      doc
        .fillColor('#0F172A')
        .font('Helvetica')
        .fontSize(8)
        .text(String(e.sequenceNo), 49, y, { width: 22 })
        .text(formatWibDate(e.entryDate), 74, y, { width: 62 })
        .text(e.description.slice(0, 44), 140, y, { width: 175 })
        .text(e.direction === 'DEBIT' ? formatIdr(e.amount) : '-', 318, y, {
          width: 72,
          align: 'right',
        })
        .fillColor('#15803D')
        .text(e.direction === 'CREDIT' ? formatIdr(e.amount) : '-', 394, y, {
          width: 72,
          align: 'right',
        })
        .fillColor('#0F172A')
        .font('Helvetica-Bold')
        .text(formatIdr(e.runningBalanceAfter), 470, y, {
          width: 75,
          align: 'right',
        });

      y += 17;
    }

    drawFooter(doc, planInfo.limits.invoicePdfWatermark);
  });

  const slug = tenant.displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
  return { filename: `invoice-statement-${slug || 'tenant'}.pdf`, buffer };
}
