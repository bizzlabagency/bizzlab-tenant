import { Router } from 'express';

import { requireRole } from '../middleware/workspace.js';
import {
  buildImportTemplateExcel,
  exportWorkspaceExcel,
  type ExcelExportDataset,
} from '../services/excel-export.js';
import { assertWorkspaceFeature } from '../services/plan-enforcement.js';
import {
  EXPORT_DATASETS,
  exportReportCsv,
  getFinancialReportOverview,
  type ExportDataset,
} from '../services/reports.js';
import { AppError } from '../utils/app-error.js';

const EXCEL_DATASETS: readonly ExcelExportDataset[] = ['all', ...EXPORT_DATASETS];

function parseOptionalDate(raw: unknown): Date | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function reportRouter() {
  const router = Router();

  // Laporan Keuangan & Ekspor Data hanya untuk owner, admin, dan viewer (staff diblokir).
  router.use(requireRole('owner', 'admin', 'viewer'));

  router.get('/overview', async (req, res) => {
    await assertWorkspaceFeature(req.workspace!.id, 'advanced_reports');
    const propertyId =
      typeof req.query.propertyId === 'string' && req.query.propertyId.trim()
        ? req.query.propertyId.trim()
        : undefined;

    const report = await getFinancialReportOverview(req.workspace!, {
      propertyId,
      from: parseOptionalDate(req.query.from),
      to: parseOptionalDate(req.query.to),
    });
    res.json(report);
  });

  router.get('/export', async (req, res) => {
    const rawDataset =
      typeof req.query.dataset === 'string' ? req.query.dataset.trim() : '';
    if (!(EXPORT_DATASETS as readonly string[]).includes(rawDataset)) {
      throw new AppError(
        400,
        'INVALID_DATASET',
        `Dataset tidak valid. Pilih salah satu: ${EXPORT_DATASETS.join(', ')}`,
      );
    }

    const propertyId =
      typeof req.query.propertyId === 'string' && req.query.propertyId.trim()
        ? req.query.propertyId.trim()
        : undefined;

    const { filename, csv } = await exportReportCsv({
      workspace: req.workspace!,
      actorId: req.user!.id,
      dataset: rawDataset as ExportDataset,
      propertyId,
      from: parseOptionalDate(req.query.from),
      to: parseOptionalDate(req.query.to),
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(csv);
  });

  router.get('/export-excel', async (req, res) => {
    await assertWorkspaceFeature(req.workspace!.id, 'excel_import_export');
    const rawDataset =
      typeof req.query.dataset === 'string' && req.query.dataset.trim()
        ? req.query.dataset.trim()
        : 'all';
    if (!(EXCEL_DATASETS as readonly string[]).includes(rawDataset)) {
      throw new AppError(
        400,
        'INVALID_DATASET',
        `Dataset Excel tidak valid. Pilih salah satu: ${EXCEL_DATASETS.join(', ')}`,
      );
    }

    const propertyId =
      typeof req.query.propertyId === 'string' && req.query.propertyId.trim()
        ? req.query.propertyId.trim()
        : undefined;

    const { filename, buffer } = await exportWorkspaceExcel({
      workspace: req.workspace!,
      actorId: req.user!.id,
      dataset: rawDataset as ExcelExportDataset,
      propertyId,
      from: parseOptionalDate(req.query.from),
      to: parseOptionalDate(req.query.to),
    });

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buffer);
  });

  router.get('/import-template', async (req, res) => {
    const rawType =
      typeof req.query.type === 'string' && req.query.type.trim() === 'ledger'
        ? 'ledger'
        : 'transactions';
    const { filename, buffer } = await buildImportTemplateExcel(rawType);

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buffer);
  });

  return router;
}
