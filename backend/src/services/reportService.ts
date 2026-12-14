
import { Types } from "mongoose";

import {
  getTenantAccountModel,
  getTenantTransactionModel,
} from "./tenantModelRegistry.js";

interface DateRange {
  startDate?: Date;
  endDate?: Date;
}

/**
 * Gets account IDs belonging to a particular member.
 */
const getMemberAccountIds = async (
  organizationId: string,
  userId: string
): Promise<Types.ObjectId[]> => {
  if (!Types.ObjectId.isValid(userId)) {
    throw new Error("Invalid user ID");
  }

  const AccountModel = await getTenantAccountModel(organizationId);

  const accounts = await AccountModel.find({
    userId: new Types.ObjectId(userId),
  })
    .select("_id")
    .lean();

  return accounts.map((account) => account._id);
};

/**
 * Returns account balance and transaction summary.
 */
export const getAccountSummary = async (
  organizationId: string,
  accountId: string
) => {
  if (!Types.ObjectId.isValid(accountId)) {
    throw new Error("Invalid account ID");
  }

  const AccountModel =
    await getTenantAccountModel(organizationId);

  const TransactionModel =
    await getTenantTransactionModel(organizationId);

  const account = await AccountModel.findById(accountId).lean();

  if (!account) {
    throw new Error("Account not found");
  }

  const transactions = await TransactionModel.find({
    accountId: new Types.ObjectId(accountId),
    status: { $in: ["completed", "reversed"] },
  }).lean();

  const completedTransactions = transactions.filter(
    (transaction) => transaction.status === "completed"
  );

  const totalCredits = completedTransactions
    .filter((transaction) => transaction.type === "credit")
    .reduce(
      (total, transaction) => total + transaction.amountPaise,
      0
    );

  const totalDebits = completedTransactions
    .filter((transaction) => transaction.type === "debit")
    .reduce(
      (total, transaction) => total + transaction.amountPaise,
      0
    );

  return {
    account: {
      accountId: account._id,
      accountNumber: account.accountNumber,
      balancePaise: account.balancePaise,
      currency: account.currency,
      status: account.status,
    },
    summary: {
      totalCreditsPaise: totalCredits,
      totalDebitsPaise: totalDebits,
      transactionCount: transactions.length,
    },
  };
};

/**
 * Returns transaction summary.
 * Members only see transactions from their own accounts.
 */
export const getTransactionSummary = async (
  organizationId: string,
  dateRange: DateRange = {},
  userId?: string
) => {
  const TransactionModel =
    await getTenantTransactionModel(organizationId);

  const filter: Record<string, unknown> = {
    status: { $in: ["completed", "reversed"] },
  };

  if (userId) {
    const accountIds = await getMemberAccountIds(
      organizationId,
      userId
    );

    filter.accountId = { $in: accountIds };
  }

  if (dateRange.startDate || dateRange.endDate) {
    const createdAt: Record<string, Date> = {};

    if (dateRange.startDate) {
      createdAt.$gte = dateRange.startDate;
    }

    if (dateRange.endDate) {
      createdAt.$lte = dateRange.endDate;
    }

    filter.createdAt = createdAt;
  }

  const transactions = await TransactionModel.find(filter).lean();

  const completedTransactions = transactions.filter(
    (transaction) => transaction.status === "completed"
  );

  const totalCredits = completedTransactions
    .filter((transaction) => transaction.type === "credit")
    .reduce(
      (total, transaction) => total + transaction.amountPaise,
      0
    );

  const totalDebits = completedTransactions
    .filter((transaction) => transaction.type === "debit")
    .reduce(
      (total, transaction) => total + transaction.amountPaise,
      0
    );

  return {
    totalTransactions: transactions.length,
    completedTransactions: completedTransactions.length,
    totalCreditsPaise: totalCredits,
    totalDebitsPaise: totalDebits,
  };
};

/**
 * Returns filtered transactions.
 * Members are restricted to their own accounts.
 */
export const getFilteredTransactions = async (
  organizationId: string,
  dateRange: DateRange = {},
  accountId?: string,
  userId?: string
) => {
  const TransactionModel =
    await getTenantTransactionModel(organizationId);

  const filter: Record<string, unknown> = {
    status: { $in: ["completed", "reversed"] },
  };

  if (userId) {
    const accountIds = await getMemberAccountIds(
      organizationId,
      userId
    );

    if (
      accountId &&
      !accountIds.some((id) => id.toString() === accountId)
    ) {
      throw new Error("Account not found");
    }

    filter.accountId = accountId
      ? new Types.ObjectId(accountId)
      : { $in: accountIds };
  } else if (accountId) {
    if (!Types.ObjectId.isValid(accountId)) {
      throw new Error("Invalid account ID");
    }

    filter.accountId = new Types.ObjectId(accountId);
  }

  if (dateRange.startDate || dateRange.endDate) {
    const createdAt: Record<string, Date> = {};

    if (dateRange.startDate) {
      createdAt.$gte = dateRange.startDate;
    }

    if (dateRange.endDate) {
      createdAt.$lte = dateRange.endDate;
    }

    filter.createdAt = createdAt;
  }

  return TransactionModel.find(filter)
    .sort({ createdAt: -1 })
    .lean();
};

/**
 * Generates an account statement.
 */
export const getAccountStatement = async (
  organizationId: string,
  accountId: string,
  dateRange: DateRange = {}
) => {
  if (!Types.ObjectId.isValid(accountId)) {
    throw new Error("Invalid account ID");
  }

  const AccountModel =
    await getTenantAccountModel(organizationId);

  const account = await AccountModel.findById(accountId).lean();

  if (!account) {
    throw new Error("Account not found");
  }

  const transactions = await getFilteredTransactions(
    organizationId,
    dateRange,
    accountId
  );

  return {
    account: {
      accountId: account._id,
      accountNumber: account.accountNumber,
      currency: account.currency,
    },
    statementPeriod: {
      startDate: dateRange.startDate ?? null,
      endDate: dateRange.endDate ?? null,
    },
    transactions,
    currentBalancePaise: account.balancePaise,
  };
};
