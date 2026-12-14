
import { Request, Response } from "express";

import {
  getAccountSummary,
  getTransactionSummary,
  getFilteredTransactions,
  getAccountStatement,
} from "../services/reportService.js";

import { getTenantAccountModel } from "../services/tenantModelRegistry.js";

/**
 * Checks whether a user has access to an account.
 */
const hasAccountAccess = async (
  organizationId: string,
  accountId: string,
  userId: string,
  role: string
): Promise<boolean> => {
  const AccountModel =
    await getTenantAccountModel(organizationId);

  const account = await AccountModel.findById(accountId).lean();

  if (!account) {
    return false;
  }

  if (role !== "member") {
    return true;
  }

  return account.userId.toString() === userId;
};

/**
 * Parses and validates date filters.
 */
const getDateRange = (req: Request) => {
  const start = req.query.startDate;
  const end = req.query.endDate;

  const startDate =
    typeof start === "string" ? new Date(start) : undefined;

  const endDate =
    typeof end === "string" ? new Date(end) : undefined;

  if (
    (startDate && isNaN(startDate.getTime())) ||
    (endDate && isNaN(endDate.getTime()))
  ) {
    throw new Error("Invalid date range");
  }

  if (
    endDate &&
    typeof end === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(end)
  ) {
    endDate.setUTCHours(23, 59, 59, 999);
  }

  if (startDate && endDate && startDate > endDate) {
    throw new Error("Start date cannot be after end date");
  }

  return {
    ...(startDate !== undefined && { startDate }),
    ...(endDate !== undefined && { endDate }),
  };
};

/**
 * 1. Get account summary.
 */
export const accountSummary = async (
  req: Request,
  res: Response
) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const accountId = req.params.accountId;

    if (typeof accountId !== "string") {
      return res.status(400).json({
        message: "Invalid account ID",
      });
    }

    const allowed = await hasAccountAccess(
      req.user.organizationId,
      accountId,
      req.user.userId,
      req.user.role
    );

    if (!allowed) {
      return res.status(404).json({
        message: "Account not found",
      });
    }

    const data = await getAccountSummary(
      req.user.organizationId,
      accountId
    );

    return res.status(200).json(data);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Server error";

    return res.status(
      message.includes("not found") ? 404 : 400
    ).json({ message });
  }
};

/**
 * 2. Get transaction summary.
 * Members see only their own account transactions.
 */
export const transactionSummary = async (
  req: Request,
  res: Response
) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const dateRange = getDateRange(req);

    const data = await getTransactionSummary(
      req.user.organizationId,
      dateRange,
      req.user.role === "member"
        ? req.user.userId
        : undefined
    );

    return res.status(200).json(data);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Server error";

    return res.status(400).json({ message });
  }
};

/**
 * 3. Get filtered transaction report.
 * Members can only access their own accounts.
 */
export const transactionReport = async (
  req: Request,
  res: Response
) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const dateRange = getDateRange(req);

    const accountId =
      typeof req.query.accountId === "string"
        ? req.query.accountId
        : undefined;

    const data = await getFilteredTransactions(
      req.user.organizationId,
      dateRange,
      accountId,
      req.user.role === "member"
        ? req.user.userId
        : undefined
    );

    return res.status(200).json({
      count: data.length,
      transactions: data,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Server error";

    return res.status(
      message.includes("not found") ? 404 : 400
    ).json({ message });
  }
};

/**
 * 4. Generate account statement.
 */
export const accountStatement = async (
  req: Request,
  res: Response
) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const accountId = req.params.accountId;

    if (typeof accountId !== "string") {
      return res.status(400).json({
        message: "Invalid account ID",
      });
    }

    const allowed = await hasAccountAccess(
      req.user.organizationId,
      accountId,
      req.user.userId,
      req.user.role
    );

    if (!allowed) {
      return res.status(404).json({
        message: "Account not found",
      });
    }

    const dateRange = getDateRange(req);

    const data = await getAccountStatement(
      req.user.organizationId,
      accountId,
      dateRange
    );

    return res.status(200).json(data);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Server error";

    return res.status(
      message.includes("not found") ? 404 : 400
    ).json({ message });
  }
};
