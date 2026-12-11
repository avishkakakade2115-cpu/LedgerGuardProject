
import mongoose, { Types } from "mongoose";
import type { IAccount } from "../models/Account.js";

import {
  getTenantAccountModel,
  getTenantTransactionModel,
} from "./tenantModelRegistry.js";

import {
  acquireLock,
  releaseLock,
  type DistributedLock,
} from "../utils/distributedLock.js";

import type {
  TransactionType,
} from "../models/Transaction.js";

export interface LedgerRequest {
  organizationId: string;
  eventId: string;
  amountPaise: number;
  type: TransactionType;
}

export interface ProcessLedgerRequest extends LedgerRequest {
  accountId: string;

  referenceDetails?: {
    referenceType?: string;
    referenceId?: string;
    description?: string;
  };
}

export interface ProcessLedgerResult {
  isDuplicate: boolean;
  account?: unknown;
  transaction?: unknown;
}

/**
 * Validates the request, acquires the Redis lock,
 * and checks whether the event already exists.
 */
export const prepareLedgerRequest = async (
  request: LedgerRequest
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

  const lock = await acquireLock(
    `ledger:${organizationId}:${eventId}`
  );

  if (!lock) {
    throw new Error(
      "Another process is already handling this event"
    );
  }

  try {
    const TransactionModel =
      await getTenantTransactionModel(organizationId);

    await TransactionModel.init();

    const existingTransaction =
      await TransactionModel.findOne({ eventId })
        .select("_id eventId status")
        .lean();

    if (existingTransaction) {
      await releaseLock(lock);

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
      await releaseLock(lock);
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
 * Account update and Transaction creation happen
 * inside the same tenant MongoDB transaction.
 */
export const processLedgerTransaction = async (
  request: ProcessLedgerRequest
): Promise<ProcessLedgerResult> => {
  const {
    organizationId,
    accountId,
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

  const preparation = await prepareLedgerRequest({
    organizationId: normalizedOrganizationId,
    eventId: normalizedEventId,
    amountPaise,
    type,
  });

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
      await getTenantAccountModel(normalizedOrganizationId);

    const TransactionModel =
      await getTenantTransactionModel(normalizedOrganizationId);

    if (AccountModel.db !== TransactionModel.db) {
      throw new Error(
        "Account and Transaction models use different database connections"
      );
    }

    // Ensure database indexes are ready.
    await Promise.all([
      AccountModel.init(),
      TransactionModel.init(),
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

      result = {
        isDuplicate: false,
        account: updatedAccount.toObject(),
        transaction: transaction.toObject(),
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
      await releaseLock(lock);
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
  account?: unknown;
  transaction?: unknown;
  originalTransaction?: unknown;
}

export const reverseLedgerTransaction = async (
  request: ReverseLedgerRequest
): Promise<ReverseLedgerResult> => {
  const {
    organizationId,
    userId,
    transactionId,
    eventId,
    referenceDetails,
  } = request;

  if (!organizationId.trim() || !userId.trim()) {
    throw new Error("Organization ID and User ID are required");
  }

  if (!Types.ObjectId.isValid(transactionId)) {
    throw new Error("Invalid transaction ID");
  }

  if (!eventId.trim()) {
    throw new Error("Event ID is required");
  }

  const lock = await acquireLock(
    `ledger-reversal:${organizationId}:${transactionId}`
  );

  if (!lock) {
    throw new Error(
      "Another process is already handling this reversal"
    );
  }

  let session: mongoose.ClientSession | undefined;

  try {
    const AccountModel =
      await getTenantAccountModel(organizationId);

    const TransactionModel =
      await getTenantTransactionModel(organizationId);

    if (AccountModel.db !== TransactionModel.db) {
      throw new Error(
        "Account and Transaction models use different database connections"
      );
    }

    await Promise.all([
      AccountModel.init(),
      TransactionModel.init(),
    ]);

    const mongoSession = await AccountModel.db.startSession();

session = mongoSession;

let result: ReverseLedgerResult | null = null;

await mongoSession.withTransaction(async () => {
      const originalTransaction =
        await TransactionModel.findById(transactionId)
          .session(mongoSession)

      if (!originalTransaction) {
        throw new Error("Transaction not found");
      }

      // Prevent reversal of the same original transaction twice.
      const existingReversal =
        await TransactionModel.findOne({
          reversalOf: originalTransaction._id,
        }).session(mongoSession)

      if (existingReversal) {
        result = {
          isDuplicate: true,
          transaction: existingReversal.toObject(),
          originalTransaction: originalTransaction.toObject(),
        };
        return;
      }

      // An event ID cannot be reused for another operation.
      const existingEvent =
        await TransactionModel.findOne({
          eventId: eventId.trim(),
        }).session(mongoSession)

      if (existingEvent) {
        throw new Error("Event ID already used");
      }

      if (originalTransaction.status !== "completed") {
        throw new Error(
          "Only completed transactions can be reversed"
        );
      }

      const account =
        await AccountModel.findOne({
          _id: originalTransaction.accountId,
          userId: new Types.ObjectId(userId),
        }).session(mongoSession)

      if (!account) {
        throw new Error("Account not found or unavailable");
      }

      if (account.status !== "active") {
        throw new Error("Account is not active");
      }

      const reversalType =
        originalTransaction.type === "credit"
          ? "debit"
          : "credit";

      const amountPaise = originalTransaction.amountPaise;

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
          throw new Error(
            "Insufficient account balance for reversal"
          );
        }

        throw new Error(
          "Account balance limit exceeded or account is inactive"
        );
      }

      const reversalTransaction =
        new TransactionModel({
          eventId: eventId.trim(),
          accountId: originalTransaction.accountId,
          amountPaise,
          type: reversalType,
          status: "completed",
          reversalOf: originalTransaction._id,
          referenceDetails: {
  referenceType: "reversal",
  referenceId: originalTransaction.eventId,
  description:
    referenceDetails?.description ??
    `Reversal of transaction ${originalTransaction.eventId}`,
},
        });

      await reversalTransaction.save({ session: mongoSession });

      // Link the original transaction to its reversal.
      originalTransaction.status = "reversed";
      originalTransaction.reversedBy =
        reversalTransaction._id;

      await originalTransaction.save({ session: mongoSession });

      result = {
        isDuplicate: false,
        account: updatedAccount.toObject(),
        transaction: reversalTransaction.toObject(),
        originalTransaction: originalTransaction.toObject(),
      };
    });

    if (!result) {
      throw new Error("Transaction reversal did not complete");
    }

    return result;
  } finally {
    if (session) {
      try {
        await session.endSession();
      } catch (error) {
        console.error("Session cleanup failed:", error);
      }
    }

    try {
      await releaseLock(lock);
    } catch (error) {
      console.error(
        "Reversal lock release failed:",
        error
      );
    }
  }
};
