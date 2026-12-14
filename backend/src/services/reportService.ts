import { Types } from "mongoose";
import {
  getTenantAccountModel,
  getTenantTransactionModel,
} from "./tenantModelRegistry.js";
import type {
  TransactionStatus,
  TransactionType,
} from "../models/Transaction.js";

export class ReportServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = "ReportServiceError";
  }
}

export interface DateRange {
  startDate?: Date;
  endDate?: Date;
}

export interface ReportServiceDependencies {
  getTenantAccountModel: typeof getTenantAccountModel;
  getTenantTransactionModel: typeof getTenantTransactionModel;
}

const defaultReportDeps: ReportServiceDependencies = {
  getTenantAccountModel,
  getTenantTransactionModel,
};

const SETTLED_STATUSES: TransactionStatus[] = ["completed", "reversed"];

const buildCreatedAtFilter = (
  dateRange: DateRange
): Record<string, Date> | undefined => {
  if (!dateRange.startDate && !dateRange.endDate) {
    return undefined;
  }

  const createdAt: Record<string, Date> = {};
  if (dateRange.startDate) {
    createdAt.$gte = dateRange.startDate;
  }
  if (dateRange.endDate) {
    createdAt.$lte = dateRange.endDate;
  }
  return createdAt;
};

/**
 * Gets account IDs belonging to a particular member.
 */
const getMemberAccountIds = async (
  organizationId: string,
  userId: string,
  deps: ReportServiceDependencies = defaultReportDeps
): Promise<Types.ObjectId[]> => {
  if (!Types.ObjectId.isValid(userId)) {
    throw new ReportServiceError("Invalid user ID", 400);
  }

  const AccountModel = await deps.getTenantAccountModel(organizationId);

  const accounts = await AccountModel.find({
    userId: new Types.ObjectId(userId),
  })
    .select("_id")
    .lean();

  return accounts.map((account) => account._id);
};

/**
 * Verifies account existence and ownership according to role policy.
 * Non-members (owner/admin) may access any account inside their own tenant.
 * Members may access only accounts they own.
 */
export const assertAccountAccess = async (
  organizationId: string,
  accountId: string,
  userId: string,
  role: string,
  deps: ReportServiceDependencies = defaultReportDeps
): Promise<void> => {
  if (!Types.ObjectId.isValid(accountId)) {
    throw new ReportServiceError("Invalid account ID", 400);
  }

  const AccountModel = await deps.getTenantAccountModel(organizationId);
  const account = await AccountModel.findById(accountId)
    .select("_id userId")
    .lean();

  if (!account) {
    throw new ReportServiceError("Account not found", 404);
  }

  if (role === "member" && account.userId.toString() !== userId) {
    throw new ReportServiceError("Account not found", 404);
  }
};

/**
 * Returns account balance and period transaction summary using MongoDB aggregation.
 *
 * Accounting rule: Both `completed` and `reversed` originals plus their `completed`
 * compensating reversal entries represent posted balance movements, so
 * totalCreditsPaise - totalDebitsPaise reconciles with ledger balance changes.
 */
export const getAccountSummary = async (
  organizationId: string,
  accountId: string,
  dateRange: DateRange = {},
  deps: ReportServiceDependencies = defaultReportDeps
) => {
  if (!Types.ObjectId.isValid(accountId)) {
    throw new ReportServiceError("Invalid account ID", 400);
  }

  const AccountModel = await deps.getTenantAccountModel(organizationId);
  const TransactionModel =
    await deps.getTenantTransactionModel(organizationId);

  const account = await AccountModel.findById(accountId).lean();

  if (!account) {
    throw new ReportServiceError("Account not found", 404);
  }

  const matchFilter: Record<string, unknown> = {
    accountId: new Types.ObjectId(accountId),
  };

  const createdAtFilter = buildCreatedAtFilter(dateRange);
  if (createdAtFilter) {
    matchFilter.createdAt = createdAtFilter;
  }

  const [agg] = await TransactionModel.aggregate<{
    totalCreditsPaise: number;
    totalDebitsPaise: number;
    settledCount: number;
    completedCount: number;
    reversedCount: number;
    failedCount: number;
    pendingCount: number;
  }>([
    { $match: matchFilter },
    {
      $group: {
        _id: null,
        totalCreditsPaise: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $in: ["$status", SETTLED_STATUSES] },
                  { $eq: ["$type", "credit"] },
                ],
              },
              "$amountPaise",
              0,
            ],
          },
        },
        totalDebitsPaise: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $in: ["$status", SETTLED_STATUSES] },
                  { $eq: ["$type", "debit"] },
                ],
              },
              "$amountPaise",
              0,
            ],
          },
        },
        settledCount: {
          $sum: {
            $cond: [{ $in: ["$status", SETTLED_STATUSES] }, 1, 0],
          },
        },
        completedCount: {
          $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
        },
        reversedCount: {
          $sum: { $cond: [{ $eq: ["$status", "reversed"] }, 1, 0] },
        },
        failedCount: {
          $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] },
        },
        pendingCount: {
          $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] },
        },
      },
    },
  ]);

  const totalCreditsPaise = agg?.totalCreditsPaise ?? 0;
  const totalDebitsPaise = agg?.totalDebitsPaise ?? 0;

  return {
    account: {
      accountId: account._id,
      accountNumber: account.accountNumber,
      balancePaise: account.balancePaise,
      currency: account.currency,
      status: account.status,
    },
    period: {
      startDate: dateRange.startDate ?? null,
      endDate: dateRange.endDate ?? null,
    },
    summary: {
      totalCreditsPaise,
      totalDebitsPaise,
      netAmountPaise: totalCreditsPaise - totalDebitsPaise,
      transactionCount: agg?.settledCount ?? 0,
      completedCount: agg?.completedCount ?? 0,
      reversedCount: agg?.reversedCount ?? 0,
      failedCount: agg?.failedCount ?? 0,
      pendingCount: agg?.pendingCount ?? 0,
    },
  };
};

export interface TransactionSummaryOptions {
  dateRange?: DateRange;
  userId?: string;
  accountId?: string;
  type?: TransactionType;
  status?: TransactionStatus;
}

/**
 * Returns transaction summary and daily settled series via MongoDB aggregation.
 * Members only see transactions from their own accounts.
 */
export const getTransactionSummary = async (
  organizationId: string,
  options: TransactionSummaryOptions = {},
  deps: ReportServiceDependencies = defaultReportDeps
) => {
  const TransactionModel =
    await deps.getTenantTransactionModel(organizationId);

  const matchFilter: Record<string, unknown> = {};

  if (options.userId) {
    const accountIds = await getMemberAccountIds(
      organizationId,
      options.userId,
      deps
    );

    if (options.accountId) {
      if (!Types.ObjectId.isValid(options.accountId)) {
        throw new ReportServiceError("Invalid account ID", 400);
      }
      if (!accountIds.some((id) => id.toString() === options.accountId)) {
        throw new ReportServiceError("Account not found", 404);
      }
      matchFilter.accountId = new Types.ObjectId(options.accountId);
    } else {
      matchFilter.accountId = { $in: accountIds };
    }
  } else if (options.accountId) {
    if (!Types.ObjectId.isValid(options.accountId)) {
      throw new ReportServiceError("Invalid account ID", 400);
    }
    matchFilter.accountId = new Types.ObjectId(options.accountId);
  }

  if (options.type) {
    matchFilter.type = options.type;
  }

  if (options.status) {
    matchFilter.status = options.status;
  }

  const createdAtFilter = buildCreatedAtFilter(options.dateRange ?? {});
  if (createdAtFilter) {
    matchFilter.createdAt = createdAtFilter;
  }

  const volumeStatuses: TransactionStatus[] = options.status
    ? [options.status]
    : SETTLED_STATUSES;

  const [facetResult] = await TransactionModel.aggregate<{
    totals: Array<{
      totalTransactions: number;
      completedTransactions: number;
      reversedTransactions: number;
      failedTransactions: number;
      pendingTransactions: number;
      totalCreditsPaise: number;
      totalDebitsPaise: number;
    }>;
    dailySeries: Array<{
      _id: string;
      creditsPaise: number;
      debitsPaise: number;
      transactionCount: number;
    }>;
  }>([
    { $match: matchFilter },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              totalTransactions: { $sum: 1 },
              completedTransactions: {
                $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
              },
              reversedTransactions: {
                $sum: { $cond: [{ $eq: ["$status", "reversed"] }, 1, 0] },
              },
              failedTransactions: {
                $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] },
              },
              pendingTransactions: {
                $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] },
              },
              totalCreditsPaise: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $in: ["$status", volumeStatuses] },
                        { $eq: ["$type", "credit"] },
                      ],
                    },
                    "$amountPaise",
                    0,
                  ],
                },
              },
              totalDebitsPaise: {
                $sum: {
                  $cond: [
                    {
                      $and: [
                        { $in: ["$status", volumeStatuses] },
                        { $eq: ["$type", "debit"] },
                      ],
                    },
                    "$amountPaise",
                    0,
                  ],
                },
              },
            },
          },
        ],
        dailySeries: [
          { $match: { status: { $in: volumeStatuses } } },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: "%Y-%m-%d",
                  date: "$createdAt",
                  timezone: "UTC",
                },
              },
              creditsPaise: {
                $sum: {
                  $cond: [{ $eq: ["$type", "credit"] }, "$amountPaise", 0],
                },
              },
              debitsPaise: {
                $sum: {
                  $cond: [{ $eq: ["$type", "debit"] }, "$amountPaise", 0],
                },
              },
              transactionCount: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ]);

  const totals = facetResult?.totals[0];
  const totalCreditsPaise = totals?.totalCreditsPaise ?? 0;
  const totalDebitsPaise = totals?.totalDebitsPaise ?? 0;

  return {
    totalTransactions: totals?.totalTransactions ?? 0,
    completedTransactions: totals?.completedTransactions ?? 0,
    reversedTransactions: totals?.reversedTransactions ?? 0,
    failedTransactions: totals?.failedTransactions ?? 0,
    pendingTransactions: totals?.pendingTransactions ?? 0,
    totalCreditsPaise,
    totalDebitsPaise,
    netAmountPaise: totalCreditsPaise - totalDebitsPaise,
    period: {
      startDate: options.dateRange?.startDate ?? null,
      endDate: options.dateRange?.endDate ?? null,
    },
    dailySeries: (facetResult?.dailySeries ?? []).map((entry) => ({
      date: entry._id,
      creditsPaise: entry.creditsPaise,
      debitsPaise: entry.debitsPaise,
      transactionCount: entry.transactionCount,
    })),
  };
};

export interface FilteredTransactionsOptions {
  dateRange?: DateRange;
  accountId?: string;
  userId?: string;
  type?: TransactionType;
  status?: TransactionStatus;
  page: number;
  limit: number;
}

/**
 * Returns paginated filtered transactions.
 * Members are restricted to their own accounts.
 */
export const getFilteredTransactions = async (
  organizationId: string,
  options: FilteredTransactionsOptions,
  deps: ReportServiceDependencies = defaultReportDeps
) => {
  const TransactionModel =
    await deps.getTenantTransactionModel(organizationId);

  const filter: Record<string, unknown> = {
    status: options.status ?? { $in: SETTLED_STATUSES },
  };

  if (options.type) {
    filter.type = options.type;
  }

  if (options.userId) {
    const accountIds = await getMemberAccountIds(
      organizationId,
      options.userId,
      deps
    );

    if (options.accountId) {
      if (!Types.ObjectId.isValid(options.accountId)) {
        throw new ReportServiceError("Invalid account ID", 400);
      }

      if (!accountIds.some((id) => id.toString() === options.accountId)) {
        throw new ReportServiceError("Account not found", 404);
      }

      filter.accountId = new Types.ObjectId(options.accountId);
    } else {
      filter.accountId = { $in: accountIds };
    }
  } else if (options.accountId) {
    if (!Types.ObjectId.isValid(options.accountId)) {
      throw new ReportServiceError("Invalid account ID", 400);
    }

    filter.accountId = new Types.ObjectId(options.accountId);
  }

  const createdAtFilter = buildCreatedAtFilter(options.dateRange ?? {});
  if (createdAtFilter) {
    filter.createdAt = createdAtFilter;
  }

  const skip = (options.page - 1) * options.limit;

  const [records, total] = await Promise.all([
    TransactionModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(options.limit)
      .lean(),
    TransactionModel.countDocuments(filter),
  ]);

  return {
    records,
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.ceil(total / options.limit),
    },
  };
};

export interface AccountStatementOptions {
  dateRange?: DateRange;
  page?: number;
  limit?: number;
}

/**
 * Generates an account statement with reconciled opening/closing balances,
 * chronological settled entries, and per-row running balances in integer paise.
 */
export const getAccountStatement = async (
  organizationId: string,
  accountId: string,
  options: AccountStatementOptions = {},
  deps: ReportServiceDependencies = defaultReportDeps
) => {
  if (!Types.ObjectId.isValid(accountId)) {
    throw new ReportServiceError("Invalid account ID", 400);
  }

  const AccountModel = await deps.getTenantAccountModel(organizationId);
  const TransactionModel =
    await deps.getTenantTransactionModel(organizationId);

  const account = await AccountModel.findById(accountId).lean();

  if (!account) {
    throw new ReportServiceError("Account not found", 404);
  }

  const accountObjectId = new Types.ObjectId(accountId);
  const dateRange = options.dateRange ?? {};
  const page = options.page ?? 1;
  const limit = options.limit ?? 100;
  const skip = (page - 1) * limit;

  // Opening balance: sum of all settled movements strictly prior to startDate.
  let openingBalancePaise = 0;
  if (dateRange.startDate) {
    const [priorAgg] = await TransactionModel.aggregate<{ netPaise: number }>([
      {
        $match: {
          accountId: accountObjectId,
          status: { $in: SETTLED_STATUSES },
          createdAt: { $lt: dateRange.startDate },
        },
      },
      {
        $group: {
          _id: null,
          netPaise: {
            $sum: {
              $cond: [
                { $eq: ["$type", "credit"] },
                "$amountPaise",
                { $multiply: ["$amountPaise", -1] },
              ],
            },
          },
        },
      },
    ]);

    openingBalancePaise = priorAgg?.netPaise ?? 0;
  }

  const periodMatch: Record<string, unknown> = {
    accountId: accountObjectId,
    status: { $in: SETTLED_STATUSES },
  };
  const createdAtFilter = buildCreatedAtFilter(dateRange);
  if (createdAtFilter) {
    periodMatch.createdAt = createdAtFilter;
  }

  const [periodAgg] = await TransactionModel.aggregate<{
    totalCreditsPaise: number;
    totalDebitsPaise: number;
    totalCount: number;
  }>([
    { $match: periodMatch },
    {
      $group: {
        _id: null,
        totalCreditsPaise: {
          $sum: {
            $cond: [{ $eq: ["$type", "credit"] }, "$amountPaise", 0],
          },
        },
        totalDebitsPaise: {
          $sum: {
            $cond: [{ $eq: ["$type", "debit"] }, "$amountPaise", 0],
          },
        },
        totalCount: { $sum: 1 },
      },
    },
  ]);

  const totalCreditsPaise = periodAgg?.totalCreditsPaise ?? 0;
  const totalDebitsPaise = periodAgg?.totalDebitsPaise ?? 0;
  const netChangePaise = totalCreditsPaise - totalDebitsPaise;
  const closingBalancePaise = openingBalancePaise + netChangePaise;
  const total = periodAgg?.totalCount ?? 0;

  let runningBalance = openingBalancePaise;
  if (skip > 0) {
    const [priorPageAgg] = await TransactionModel.aggregate<{
      netPaise: number;
    }>([
      { $match: periodMatch },
      { $sort: { createdAt: 1, _id: 1 } },
      { $limit: skip },
      {
        $group: {
          _id: null,
          netPaise: {
            $sum: {
              $cond: [
                { $eq: ["$type", "credit"] },
                "$amountPaise",
                { $multiply: ["$amountPaise", -1] },
              ],
            },
          },
        },
      },
    ]);
    runningBalance += priorPageAgg?.netPaise ?? 0;
  }

  const pageRows = await TransactionModel.find(periodMatch)
    .sort({ createdAt: 1, _id: 1 })
    .skip(skip)
    .limit(limit)
    .lean();

  const transactions = pageRows.map((row) => {
    runningBalance +=
      row.type === "credit" ? row.amountPaise : -row.amountPaise;
    return {
      ...row,
      runningBalancePaise: runningBalance,
    };
  });

  return {
    account: {
      accountId: account._id,
      accountNumber: account.accountNumber,
      currency: account.currency,
      status: account.status,
    },
    statementPeriod: {
      startDate: dateRange.startDate ?? null,
      endDate: dateRange.endDate ?? null,
      boundaryRule:
        "startDate inclusive, endDate inclusive (YYYY-MM-DD expanded to 23:59:59.999 UTC)",
    },
    accountingRule:
      "Settled ledger entries (status in ['completed', 'reversed']) contribute to balances; reversals appear as compensating entries.",
    openingBalancePaise,
    totalCreditsPaise,
    totalDebitsPaise,
    netChangePaise,
    closingBalancePaise,
    currentBalancePaise: account.balancePaise,
    transactions,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};
