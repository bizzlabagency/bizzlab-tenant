import express, { Router } from 'express';

import { idempotency } from '../middleware/idempotency.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/workspace.js';
import { excelImportBody, type ExcelImportBody } from '../schemas/import.js';
import {
  commitExcelImport,
  previewExcelImport,
} from '../services/excel-import.js';
import { assertWorkspaceFeature } from '../services/plan-enforcement.js';

export function importRouter() {
  const router = Router();
  const largeJson = express.json({ limit: '10mb' });

  router.use(requireRole('owner', 'admin'));

  router.post(
    '/excel/preview',
    largeJson,
    validate({ body: excelImportBody }),
    async (req, res) => {
      await assertWorkspaceFeature(req.workspace!.id, 'excel_import_export');
      const preview = await previewExcelImport({
        workspace: req.workspace!,
        body: req.validated?.body as ExcelImportBody,
      });
      res.json(preview);
    },
  );

  router.post(
    '/excel/commit',
    largeJson,
    idempotency({ required: true }),
    validate({ body: excelImportBody }),
    async (req, res) => {
      await assertWorkspaceFeature(req.workspace!.id, 'excel_import_export');
      const result = await commitExcelImport({
        workspace: req.workspace!,
        actorId: req.user!.id,
        body: req.validated?.body as ExcelImportBody,
      });
      res.status(201).json(result);
    },
  );

  return router;
}
