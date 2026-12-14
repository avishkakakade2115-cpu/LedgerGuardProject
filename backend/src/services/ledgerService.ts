
import mongoose, { Types } from "mongoose";
import type { IAccount } from "../models/Account.js";

import {
  getTenantAccountModel,
  getTenantAuditLogModel,
  getTenantTransactionModel,
} from "./tenantModelRegistry.js";
import { buildAuditLogPayload } from "./auditLogService.js";

import {
  acquireLock,
  releaseLock,
  type DistributedLock,
} from "../utils/distributedLock.js";

import type {
  ITransaction,
  TransactionType,
} from "../models/Transaction.js";

export type LedgerErrorCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "LOCK_CONFLICT"
  | "EVENT_ID_CONFLICT"
  | "ALREADY_REVERSED"
  | "INELIGIBLE_TRANSACTION"
  | "ACCOUNT_INACTIVE"
  | "INSUFFICIENT_BALANCE"
  | "BALANCE_OVERFLOW"
  | "INTERNAL_ERROR";

export class LedgerServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: LedgerErrorCode
  ) {
    super(message);
    this.name = "LedgerServiceError";
  }
}

export type AccountSnapshot = IAccount & { _id: Types.ObjectId };
export type TransactionSnapshot = ITransaction & { _id: Types.ObjectId };

export interface LedgerServiceDependencies {
  getTenantAccountModel: typeof getTenantAccountModel;
  getTenantTransactionModel: typeof getTenantTransactionModel;
  getTenantAuditLogModel: typeof getTenantAuditLogModel;
  acquireLock: typeof acquireLock;
  releaseLock: typeof releaseLock;
}

const defaultLedgerDeps: LedgerServiceDependencies = {
  getTenantAccountModel,
  getTenantTransactionModel,
  getTenantAuditLogModel,
  acquireLock,
  releaseLock,
};

const isDuplicateKeyError = (error: unknown): boolean => {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
};

export interface LedgerRequest {
  organizationId: string;
  eventId: string;
  amountPaise: number;
  type: TransactionType;
}

export interface ProcessLedgerRequest extends LedgerRequest {
  accountId: string;
  userId?: string;

  referenceDetails?: {
    referenceType?: string;
    referenceId?: string;
    description?: string;
  };
}

export interface ProcessLedgerResult {
  isDuplicate: boolean;
  account?: AccountSnapshot;
  transaction?: TransactionSnapshot;
}

/**
 * Validates the request, acquires the Redis lock,
 * and checks whether the event already exists.
 */
export const prepareLedgerRequest = async (
  request: LedgerRequest,
  deps: Pick<
    LedgerServiceDependencies,
    "getTenantTransactionModel" | "acquireLock" | "releaseLock"
  > = defaultLedgerDeps
): Promise<{
  isDuplicate: boolean;
  lock: DistributedLock | null;
}> => {
  const organizationId = request.organizationId.trim();
  const eventId = request.eventId.trim();

  if (!organizationId) {
    throw new Error("Organization ID is required");
  }

  if (!eventId) {
    throw new Error("Event ID is required");
  }

  if (
    !Number.isSafeInteger(request.amountPaise) ||
    request.amountPaise <= 0
  ) {
    throw new Error(
      "Transaction amount must be a positive integer in paise"
    );
  }

  if (!["credit", "debit"].includes(request.type)) {
    throw new Error("Invalid transaction type");
  }

  const lock = await deps.acquireLock(
    `ledger:${organizationId}:${eventId}`
  );

  if (!lock) {
    throw new Error(
      "Another process is already handling this event"
    );
  }

  try {
    const TransactionModel =
      await deps.getTenantTransactionModel(organizationId);

    await TransactionModel.init();

    const existingTransaction =
      await TransactionModel.findOne({ eventId })
        .select("_id eventId status")
        .lean();

    if (existingTransaction) {
      await deps.releaseLock(lock);

      return {
        isDuplicate: true,
        lock: null,
      };
    }

    return {
      isDuplicate: false,
      lock,
    };
  } catch (error) {
    try {
      await deps.releaseLock(lock);
    } catch (releaseError) {
      console.error(
        "Failed to release Redis lock:",
        releaseError
      );
    }

    throw error;
  }
};

/**
 * Processes credit/debit operations atomically.
 * Account update, Transaction creation, and AuditLog creation happen
 * inside the same tenant MongoDB transaction.
 */
export const processLedgerTransaction = async (
  request: ProcessLedgerRequest,
  deps: LedgerServiceDependencies = defaultLedgerDeps
): Promise<ProcessLedgerResult> => {
  const {
    organizationId,
    accountId,
    userId,
    eventId,
    amountPaise,
    type,
    referenceDetails,
  } = request;

  const normalizedOrganizationId = organizationId.trim();
  const normalizedEventId = eventId.trim();

  if (!normalizedOrganizationId) {
    throw new Error("Organization ID is required");
  }

  if (!Types.ObjectId.isValid(accountId)) {
    throw new Error("Invalid account ID");
  }

  const preparation = await prepareLedgerRequest(
    {
      organizationId: normalizedOrganizationId,
      eventId: normalizedEventId,
      amountPaise,
      type,
    },
    deps
  );

  if (preparation.isDuplicate) {
    return { isDuplicate: true };
  }

  const lock = preparation.lock;

  if (!lock) {
    throw new Error("Unable to acquire transaction lock");
  }

  let session: mongoose.ClientSession | undefined;

  try {
    const AccountModel =
      await deps.getTenantAccountModel(normalizedOrganizationId);

    const TransactionModel =
      await deps.getTenantTransactionModel(normalizedOrganizationId);

    const AuditLogModel =
      await deps.getTenantAuditLogModel(normalizedOrganizationId);

    if (
      AccountModel.db !== TransactionModel.db ||
      AccountModel.db !== AuditLogModel.db
    ) {
      throw new Error(
        "Tenant models use different database connections"
      );
    }

    // Ensure database indexes are ready.
    await Promise.all([
      AccountModel.init(),
      TransactionModel.init(),
      AuditLogModel.init(),
    ]);

    // Create a session from the tenant database connection.
    const mongoSession =
      await AccountModel.db.startSession();

    session = mongoSession;

    const accountObjectId = new Types.ObjectId(accountId);

    let result: ProcessLedgerResult | null = null;

    await mongoSession.withTransaction(async () => {
      const accountFilter = {
        _id: accountObjectId,
        status: "active" as const,
        balancePaise:
          type === "debit"
            ? { $gte: amountPaise }
            : {
                $lte: Number.MAX_SAFE_INTEGER - amountPaise,
              },
      };

      const balanceChange =
        type === "credit"
          ? amountPaise
          : -amountPaise;

      // Update account balance conditionally.
      const updatedAccount =
        await AccountModel.findOneAndUpdate(
          accountFilter,
          {
            $inc: {
              balancePaise: balanceChange,
            },
          },
          {
            new: true,
            session: mongoSession,
            runValidators: true,
          }
        );

      if (!updatedAccount) {
        const existingAccount =
          await AccountModel.findById(accountObjectId)
            .session(mongoSession)
            .select("status balancePaise")
            .lean();

        if (!existingAccount) {
          throw new Error("Account not found");
        }

        if (existingAccount.status !== "active") {
          throw new Error("Account is not active");
        }

        if (
          type === "debit" &&
          existingAccount.balancePaise < amountPaise
        ) {
          throw new Error("Insufficient account balance");
        }

        throw new Error("Account balance limit exceeded");
      }

      // Create transaction record in the same session.
      const transaction = new TransactionModel({
        eventId: normalizedEventId,
        accountId: accountObjectId,
        amountPaise,
        type,
        status: "completed",
        referenceDetails,
      });

      await transaction.save({
        session: mongoSession,
      });

      const auditUserId =
        typeof userId === "string" && userId.trim()
          ? userId.trim()
          : updatedAccount.userId.toString();

      await AuditLogModel.create(
        [
          buildAuditLogPayload({
            organizationId: normalizedOrganizationId,
            userId: auditUserId,
            action: type === "credit" ? "MONEY_CREDITED" : "MONEY_DEBITED",
            targetType: "transaction",
            targetId: transaction._id.toString(),
            description: `${type} transaction completed successfully`,
            metadata: {
              accountId,
              amountPaise,
              eventId: normalizedEventId,
            },
          }),
        ],
        { session: mongoSession }
      );

      result = {
        isDuplicate: false,
        account: updatedAccount.toObject() as AccountSnapshot,
        transaction: transaction.toObject() as TransactionSnapshot,
      };
    });

    if (!result) {
      throw new Error(
        "Transaction processing did not complete"
      );
    }

    return result;
  } finally {
    // End MongoDB session.
    if (session) {
      try {
        await session.endSession();
      } catch (error) {
        console.error(
          "MongoDB session cleanup failed:",
          error
        );
      }
    }

    // Release only if this request still owns the lock.
    try {
      await deps.releaseLock(lock);
    } catch (error) {
      console.error(
        "Redis lock release failed. The lock will expire by TTL:",
        error
      );
    }
  }
};



export interface ReverseLedgerRequest {
  organizationId: string;
  userId: string;
  transactionId: string;
  eventId: string;
  referenceDetails?: {
    referenceType?: string;
    referenceId?: string;
    description?: string;
  };
}

export interface ReverseLedgerResult {
  isDuplicate: boolean;
  account?: AccountSnapshot;
  transaction?: TransactionSnapshot;
  originalTransaction?: TransactionSnapshot;
}

/**
 * Reverses a completed credit/debit transaction atomically by creating a
 * compensating ledger entry while preserving the original transaction record.
 *
 * Policy: Only the account owner (`account.userId === userId`) within the
 * authenticated tenant may reverse a transaction on that account.
 *
 * Concurrency & TTL note: Redis locks use a 30s default TTL (`DEFAULT_LOCK_TTL`).
 * If a database operation exceeds that TTL, MongoDB's unique sparse index on
 * `reversalOf`, unique index on `eventId`, and transaction isolation remain the
 * authoritative safeguards against double reversal or double balance adjustment.
 */
export const reverseLedgerTransaction = async (
  request: ReverseLedgerRequest,
  deps: LedgerServiceDependencies = defaultLedgerDeps
): Promise<ReverseLedgerResult> => {
  const organizationId = request.organizationId.trim();
  const userId = request.userId.trim();
  const transactionId = request.transactionId.trim();
  const eventId = request.eventId.trim();
  const rawDescription = request.referenceDetails?.description;

  if (!organizationId || !userId) {
    throw new LedgerServiceError(
      "Organization ID and User ID are required",
      400,
      "VALIDATION_ERROR"
    );
  }

  if (!Types.ObjectId.isValid(userId)) {
    throw new LedgerServiceError(
      "Invalid user ID",
      400,
      "VALIDATION_ERROR"
    );
  }

  if (!Types.ObjectId.isValid(transactionId)) {
    throw new LedgerServiceError(
      "Invalid transaction ID",
      400,
      "VALIDATION_ERROR"
    );
  }

  if (!eventId) {
    throw new LedgerServiceError(
      "Event ID is required",
      400,
      "VALIDATION_ERROR"
    );
  }

  if (
    rawDescription !== undefined &&
    typeof rawDescription !== "string"
  ) {
    throw new LedgerServiceError(
      "Invalid reference description",
      400,
      "VALIDATION_ERROR"
    );
  }

  const lock = await deps.acquireLock(
    `ledger-reversal:${organizationId}:${transactionId}`
  );

  if (!lock) {
    throw new LedgerServiceError(
      "Another process is already handling this reversal",
      409,
      "LOCK_CONFLICT"
    );
  }

  let session: mongoose.ClientSession | undefined;

  try {
    const AccountModel =
      await deps.getTenantAccountModel(organizationId);

    const TransactionModel =
      await deps.getTenantTransactionModel(organizationId);

    const AuditLogModel =
      await deps.getTenantAuditLogModel(organizationId);

    if (
      AccountModel.db !== TransactionModel.db ||
      AccountModel.db !== AuditLogModel.db
    ) {
      throw new LedgerServiceError(
        "Tenant models use different database connections",
        500,
        "INTERNAL_ERROR"
      );
    }

    await Promise.all([
      AccountModel.init(),
      TransactionModel.init(),
      AuditLogModel.init(),
    ]);

    const mongoSession = await AccountModel.db.startSession();
    session = mongoSession;

    let result: ReverseLedgerResult | null = null;

    await mongoSession.withTransaction(async () => {
      const originalTransaction =
        await TransactionModel.findById(transactionId)
          .session(mongoSession);

      if (!originalTransaction) {
        throw new LedgerServiceError(
          "Transaction not found or unavailable",
          404,
          "NOT_FOUND"
        );
      }

      // Authorize account ownership BEFORE checking reversal/event state
      // so unauthorized callers cannot probe whether a transaction was reversed.
      const account =
        await AccountModel.findOne({
          _id: originalTransaction.accountId,
          userId: new Types.ObjectId(userId),
        }).session(mongoSession);

      if (!account) {
        throw new LedgerServiceError(
          "Transaction not found or unavailable",
          404,
          "NOT_FOUND"
        );
      }

      // Check eventId reuse before checking existingReversal so an unrelated
      // reused eventId cannot be misreported as an idempotent reversal retry.
      const existingEvent =
        await TransactionModel.findOne({
          eventId,
        }).session(mongoSession);

      if (existingEvent) {
        if (
          existingEvent.reversalOf &&
          existingEvent.reversalOf.toString() ===
            originalTransaction._id.toString()
        ) {
          result = {
            isDuplicate: true,
            account: account.toObject() as AccountSnapshot,
            transaction: existingEvent.toObject() as TransactionSnapshot,
            originalTransaction:
              originalTransaction.toObject() as TransactionSnapshot,
          };
          return;
        }

        throw new LedgerServiceError(
          "Event ID already used",
          409,
          "EVENT_ID_CONFLICT"
        );
      }

      // Prevent reversing the same original transaction twice under a new eventId.
      const existingReversal =
        await TransactionModel.findOne({
          reversalOf: originalTransaction._id,
        }).session(mongoSession);

      if (
        existingReversal ||
        originalTransaction.status === "reversed"
      ) {
        throw new LedgerServiceError(
          "Transaction has already been reversed",
          409,
          "ALREADY_REVERSED"
        );
      }

      if (originalTransaction.status !== "completed") {
        throw new LedgerServiceError(
          "Only completed transactions can be reversed",
          409,
          "INELIGIBLE_TRANSACTION"
        );
      }

      if (account.status !== "active") {
        throw new LedgerServiceError(
          "Account is not active",
          409,
          "ACCOUNT_INACTIVE"
        );
      }

      const reversalType =
        originalTransaction.type === "credit"
          ? "debit"
          : "credit";

      const amountPaise = originalTransaction.amountPaise;

      if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
        throw new LedgerServiceError(
          "Original transaction amount is invalid",
          409,
          "INELIGIBLE_TRANSACTION"
        );
      }

      const balanceFilter = {
        _id: account._id,
        status: "active" as const,
        balancePaise:
          reversalType === "debit"
            ? { $gte: amountPaise }
            : { $lte: Number.MAX_SAFE_INTEGER - amountPaise },
      };

      const balanceChange =
        reversalType === "credit"
          ? amountPaise
          : -amountPaise;

      const updatedAccount =
        await AccountModel.findOneAndUpdate(
          balanceFilter,
          {
            $inc: {
              balancePaise: balanceChange,
            },
          },
          {
            new: true,
            session: mongoSession,
            runValidators: true,
          }
        );

      if (!updatedAccount) {
        if (
          reversalType === "debit" &&
          account.balancePaise < amountPaise
        ) {
          throw new LedgerServiceError(
            "Insufficient account balance for reversal",
            409,
            "INSUFFICIENT_BALANCE"
          );
        }

        throw new LedgerServiceError(
          "Account balance limit exceeded or account is inactive",
          409,
          "BALANCE_OVERFLOW"
        );
      }

      const description =
        typeof rawDescription === "string" && rawDescription.trim()
          ? rawDescription.trim()
          : `Reversal of transaction ${originalTransaction.eventId}`;

      const reversalTransaction =
        new TransactionModel({
          eventId,
          accountId: originalTransaction.accountId,
          amountPaise,
          type: reversalType,
          status: "completed",
          reversalOf: originalTransaction._id,
          referenceDetails: {
            referenceType: "reversal",
            referenceId: originalTransaction.eventId,
            description,
          },
        });

      await reversalTransaction.save({ session: mongoSession });

      // Link the original transaction to its reversal.
      originalTransaction.status = "reversed";
      originalTransaction.reversedBy = reversalTransaction._id;

      await originalTransaction.save({ session: mongoSession });

      await AuditLogModel.create(
        [
          buildAuditLogPayload({
            organizationId,
            userId,
            action: "TRANSACTION_REVERSED",
            targetType: "transaction",
            targetId: reversalTransaction._id.toString(),
            description: `Transaction ${originalTransaction.eventId} reversed`,
            metadata: {
              originalTransactionId: originalTransaction._id.toString(),
              reversalTransactionId: reversalTransaction._id.toString(),
              accountId: originalTransaction.accountId.toString(),
              amountPaise,
              reversalType,
              eventId,
            },
          }),
        ],
        { session: mongoSession }
      );

      result = {
        isDuplicate: false,
        account: updatedAccount.toObject() as AccountSnapshot,
        transaction: reversalTransaction.toObject() as TransactionSnapshot,
        originalTransaction:
          originalTransaction.toObject() as TransactionSnapshot,
      };
    });

    if (!result) {
      throw new LedgerServiceError(
        "Transaction reversal did not complete",
        500,
        "INTERNAL_ERROR"
      );
    }

    return result;
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new LedgerServiceError(
        "Transaction reversal conflict: duplicate reversal or event ID",
        409,
        "ALREADY_REVERSED"
      );
    }

    throw error;
  } finally {
    if (session) {
      try {
        await session.endSession();
      } catch (error) {
        console.error("Session cleanup failed:", error);
      }
    }

    try {
      await deps.releaseLock(lock);
    } catch (error) {
      console.error(
        "Reversal lock release failed:",
        error
      );
    }
  }
};
