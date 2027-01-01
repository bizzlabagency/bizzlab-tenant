import { z } from 'zod';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'ID tidak valid');

export const excelImportBody = z.strictObject({
  propertyId: objectId,
  defaultRoomId: objectId.optional(),
  defaultTenantId: objectId.optional(),
  mode: z.enum(['AUTO', 'TRANSACTIONS', 'LEDGER']).default('AUTO'),
  overpaymentHandling: z.enum(['TIP', 'CREDIT_BALANCE']).default('TIP'),
  fileBase64: z.string().min(20).max(8_500_000),
  filename: z.string().trim().max(200).optional(),
});

export type ExcelImportBody = z.infer<typeof excelImportBody>;
