
import { Request, Response } from "express";
import { Types } from "mongoose";

import {
  getTenantAccountModel,
  getTenantTransactionModel,
} from "../services/tenantModelRegistry.js";

import type {
  TransactionType,
  TransactionStatus,
} from "../models/Transaction.js";

interface TransactionQueryOptions {
  page: number;
  limit: number;
  skip: number;
  sortOrder: 1 | -1;
  type?: TransactionType;
  status?: TransactionStatus;
}

type TransactionFilter = {
  accountId?: Types.ObjectId | { $in: Types.ObjectId[] };
  type?: TransactionType;
  status?: TransactionStatus;
};

// Validate supported user roles.
const isValidRole = (role: string): boolean => {
  return ["owner", "admin", "member"].includes(role);
};

// Validate pagination, filtering and sorting parameters.
const getQueryOptions = (
  req: Request,
  res: Response
): TransactionQueryOptions | null => {
  const rawPage = req.query.page;
  const rawLimit = req.query.limit;
  const rawType = req.query.type;
  const rawStatus = req.query.status;
  const rawSort = req.query.sort;

  const page =
    rawPage === undefined
      ? 1
      : typeof rawPage === "string"
        ? Number(rawPage)
        : NaN;

  const limit =
    rawLimit === undefined
      ? 10
      : typeof rawLimit === "string"
        ? Number(rawLimit)
        : NaN;

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    res.status(400).json({
      success: false,
      message: "Page must be positive and limit must be between 1 and 100",
    });
    return null;
  }

  let type: TransactionType | undefined;
  let status: TransactionStatus | undefined;

  if (rawType !== undefined) {
    if (
      typeof rawType !== "string" ||
      !["credit", "debit"].includes(rawType)
    ) {
      res.status(400).json({
        success: false,
        message: "Type must be credit or debit",
      });
      return null;
    }

    type = rawType as TransactionType;
  }

  if (rawStatus !== undefined) {
    if (
      typeof rawStatus !== "string" ||
      !["pending", "completed", "failed", "reversed"].includes(rawStatus)
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid transaction status",
      });
      return null;
    }

    status = rawStatus as TransactionStatus;
  }

  if (
    rawSort !== undefined &&
    rawSort !== "newest" &&
    rawSort !== "oldest"
  ) {
    res.status(400).json({
      success: false,
      message: "Sort must be newest or oldest",
    });
    return null;
  }

  return {
    page,
    limit,
    skip: (page - 1) * limit,
    sortOrder: rawSort === "oldest" ? 1 : -1,
    ...(type !== undefined && { type }),
    ...(status !== undefined && { status }),
  };
};

// GET /api/transactions
export const getTransactions = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    if (!isValidRole(req.user.role)) {
      res.status(403).json({
        success: false,
        message: "Invalid user role",
      });
      return;
    }

    const options = getQueryOptions(req, res);
    if (!options) return;

    const AccountModel = await getTenantAccountModel(
      req.user.organizationId
    );

    const TransactionModel = await getTenantTransactionModel(
      req.user.organizationId
    );

    const filter: TransactionFilter = {};

    if (req.user.role === "member") {
      const accounts = await AccountModel.find({
        userId: new Types.ObjectId(req.user.userId),
      })
        .select("_id")
        .lean();

      filter.accountId = {
        $in: accounts.map((account) => account._id),
      };
    }

    if (options.type) filter.type = options.type;
    if (options.status) filter.status = options.status;

    const [transactions, total] = await Promise.all([
      TransactionModel.find(filter)
        .sort({ createdAt: options.sortOrder, _id: options.sortOrder })
        .skip(options.skip)
        .limit(options.limit)
        .lean(),

      TransactionModel.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data: transactions,
      pagination: {
        total,
        page: options.page,
        limit: options.limit,
        totalPages: Math.ceil(total / options.limit),
      },
    });
  } catch (error) {
    console.error("Get transactions error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch transactions",
    });
  }
};

// GET /api/transactions/account/:accountId
export const getAccountTransactions = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    if (!isValidRole(req.user.role)) {
      res.status(403).json({
        success: false,
        message: "Invalid user role",
      });
      return;
    }

    const accountId = req.params.accountId;

    if (
      typeof accountId !== "string" ||
      !Types.ObjectId.isValid(accountId)
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid account ID",
      });
      return;
    }

    const options = getQueryOptions(req, res);
    if (!options) return;

    const AccountModel = await getTenantAccountModel(
      req.user.organizationId
    );

    const TransactionModel = await getTenantTransactionModel(
      req.user.organizationId
    );

    const account = await AccountModel.findById(accountId)
      .select("userId")
      .lean();

    if (!account) {
      res.status(404).json({
        success: false,
        message: "Account not found",
      });
      return;
    }

    if (
      req.user.role === "member" &&
      account.userId.toString() !== req.user.userId
    ) {
      res.status(404).json({
        success: false,
        message: "Account not found",
      });
      return;
    }

    const filter: TransactionFilter = {
      accountId: new Types.ObjectId(accountId),
    };

    if (options.type) filter.type = options.type;
    if (options.status) filter.status = options.status;

    const [transactions, total] = await Promise.all([
      TransactionModel.find(filter)
        .sort({ createdAt: options.sortOrder, _id: options.sortOrder })
        .skip(options.skip)
        .limit(options.limit)
        .lean(),

      TransactionModel.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data: transactions,
      pagination: {
        total,
        page: options.page,
        limit: options.limit,
        totalPages: Math.ceil(total / options.limit),
      },
    });
  } catch (error) {
    console.error("Get account transactions error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch account transactions",
    });
  }
};

// GET /api/transactions/:transactionId
export const getTransactionById = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    if (!isValidRole(req.user.role)) {
      res.status(403).json({
        success: false,
        message: "Invalid user role",
      });
      return;
    }

    const transactionId = req.params.transactionId;

    if (
      typeof transactionId !== "string" ||
      !Types.ObjectId.isValid(transactionId)
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid transaction ID",
      });
      return;
    }

    const TransactionModel = await getTenantTransactionModel(
      req.user.organizationId
    );

    const AccountModel = await getTenantAccountModel(
      req.user.organizationId
    );

    const transaction = await TransactionModel.findById(
      transactionId
    ).lean();

    if (!transaction) {
      res.status(404).json({
        success: false,
        message: "Transaction not found",
      });
      return;
    }

    const account = await AccountModel.findById(transaction.accountId)
      .select("userId")
      .lean();

    if (!account) {
      res.status(404).json({
        success: false,
        message: "Transaction not found",
      });
      return;
    }

    if (
      req.user.role === "member" &&
      account.userId.toString() !== req.user.userId
    ) {
      res.status(404).json({
        success: false,
        message: "Transaction not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: transaction,
    });
  } catch (error) {
    console.error("Get transaction error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch transaction",
    });
  }
};
