import { loadEnv } from '../dist/config/env.js';
import { connectDatabase, disconnectDatabase } from '../dist/db/mongoose.js';
import { AuditLog } from '../dist/models/audit-log.js';
import { AuthToken } from '../dist/models/auth-token.js';
import { CatalogItem } from '../dist/models/catalog-item.js';
import { ChargeAllocationState } from '../dist/models/charge-allocation-state.js';
import { Counter } from '../dist/models/counter.js';
import { DepositLedger } from '../dist/models/deposit-ledger.js';
import { Expense } from '../dist/models/expense.js';
import { IdempotencyRecord } from '../dist/models/idempotency-record.js';
import { Invitation } from '../dist/models/invitation.js';
import { LedgerEntry } from '../dist/models/ledger-entry.js';
import { Membership } from '../dist/models/membership.js';
import { Payment } from '../dist/models/payment.js';
import { PaymentAllocation } from '../dist/models/payment-allocation.js';
import { Property } from '../dist/models/property.js';
import { RatePlan } from '../dist/models/rate-plan.js';
import { RentalTransaction } from '../dist/models/rental-transaction.js';
import { Room } from '../dist/models/room.js';
import { RoomType } from '../dist/models/room-type.js';
import { Session } from '../dist/models/session.js';
import { StockMovement } from '../dist/models/stock-movement.js';
import { Tenant } from '../dist/models/tenant.js';
import { TenantPrivateProfile } from '../dist/models/tenant-private-profile.js';
import { TenantRegistrationToken } from '../dist/models/tenant-registration-token.js';
import { User } from '../dist/models/user.js';
import { Workspace } from '../dist/models/workspace.js';
import { createLogger } from '../dist/utils/logger.js';

const env = loadEnv();
const logger = createLogger(env);

const models = [
  User,
  Session,
  AuthToken,
  Workspace,
  Membership,
  Invitation,
  AuditLog,
  IdempotencyRecord,
  Property,
  RoomType,
  Room,
  RatePlan,
  CatalogItem,
  Counter,
  Tenant,
  LedgerEntry,
  Payment,
  PaymentAllocation,
  ChargeAllocationState,
  DepositLedger,
  Expense,
  StockMovement,
  RentalTransaction,
  TenantPrivateProfile,
  TenantRegistrationToken,
];

await connectDatabase(env, logger);

try {
  for (const model of models) {
    await model.createIndexes();
    logger.info({ model: model.modelName }, 'Indexes synchronized');
  }
} finally {
  await disconnectDatabase();
}
