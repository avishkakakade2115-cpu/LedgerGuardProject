import { Request, Response } from "express";
import { Types } from "mongoose";
import {
  assertAccountAccess,
  getAccountSummary,
  getTransactionSummary,
  getFilteredTransactions,
  getAccountStatement,
  ReportServiceError,
  type DateRange,
} from "../services/reportService.js";
import type {
  TransactionStatus,
  TransactionType,
} from "../models/Transaction.js";

const parseDateRange = (req: Request): DateRange => {
  const start = req.query.startDate;
  const end = req.query.endDate;

  if (start !== undefined && typeof start !== "string") {
    throw new ReportServiceError("Invalid date range", 400);
  }
  if (end !== undefined && typeof end !== "string") {
    throw new ReportServiceError("Invalid date range", 400);
  }

  const startDate =
    typeof start === "string" && start.trim()
      ? new Date(start.trim())
      : undefined;

  const endDate =
    typeof end === "string" && end.trim()
      ? new Date(end.trim())
      : undefined;

  if (
    (startDate && Number.isNaN(startDate.getTime())) ||
    (endDate && Number.isNaN(endDate.getTime()))
  ) {
    throw new ReportServiceError("Invalid date range", 400);
  }

  if (
    endDate &&
    typeof end === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(end.trim())
  ) {
    endDate.setUTCHours(23, 59, 59, 999);
  }

  if (startDate && endDate && startDate > endDate) {
    throw new ReportServiceError("Start date cannot be after end date", 400);
  }

  return {
    ...(startDate !== undefined && { startDate }),
    ...(endDate !== undefined && { endDate }),
  };
};

const parsePagination = (
  req: Request,
  defaultLimit: number,
  maxLimit: number
): { page: number; limit: number } => {
  const rawPage = req.query.page;
  const rawLimit = req.query.limit;

  const page =
    rawPage === undefined
      ? 1
      : typeof rawPage === "string" && /^\d+$/.test(rawPage.trim())
        ? Number(rawPage.trim())
        : NaN;

  const limit =
    rawLimit === undefined
      ? defaultLimit
      : typeof rawLimit === "string" && /^\d+$/.test(rawLimit.trim())
        ? Number(rawLimit.trim())
        : NaN;

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > maxLimit
  ) {
    throw new ReportServiceError(
      `Page must be positive and limit must be between 1 and ${maxLimit}`,
      400
    );
  }

  return { page, limit };
};

const parseOptionalType = (raw: unknown): TransactionType | undefined => {
  if (raw === undefined) return undefined;
  if (typeof raw !== "string" || (raw !== "credit" && raw !== "debit")) {
    throw new ReportServiceError("Type must be credit or debit", 400);
  }
  return raw;
};

const parseOptionalStatus = (raw: unknown): TransactionStatus | undefined => {
  if (raw === undefined) return undefined;
  if (
    typeof raw !== "string" ||
    !["pending", "completed", "failed", "reversed"].includes(raw)
  ) {
    throw new ReportServiceError("Invalid transaction status", 400);
  }
  return raw as TransactionStatus;
};

const parseOptionalAccountId = (raw: unknown): string | undefined => {
  if (raw === undefined) return undefined;
  if (typeof raw !== "string" || !Types.ObjectId.isValid(raw.trim())) {
    throw new ReportServiceError("Invalid account ID", 400);
  }
  return raw.trim();
};

const handleReportError = (res: Response, error: unknown) => {
  if (error instanceof ReportServiceError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }

  console.error("Report error:", error);
  return res.status(500).json({
    success: false,
    message: "Failed to generate report",
  });
};

export interface ReportControllerDeps {
  assertAccountAccess: typeof assertAccountAccess;
  getAccountSummary: typeof getAccountSummary;
  getTransactionSummary: typeof getTransactionSummary;
  getFilteredTransactions: typeof getFilteredTransactions;
  getAccountStatement: typeof getAccountStatement;
}

const defaultControllerDeps: ReportControllerDeps = {
  assertAccountAccess,
  getAccountSummary,
  getTransactionSummary,
  getFilteredTransactions,
  getAccountStatement,
};

export const createReportHandlers = (
  deps: ReportControllerDeps = defaultControllerDeps
) => {
  /**
   * 1. Get account summary.
   */
  const accountSummary = async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
      }

      const accountId = req.params.accountId;
      if (typeof accountId !== "string" || !Types.ObjectId.isValid(accountId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid account ID",
        });
      }

      await deps.assertAccountAccess(
        req.user.organizationId,
        accountId,
        req.user.userId,
        req.user.role
      );

      const dateRange = parseDateRange(req);

      const data = await deps.getAccountSummary(
        req.user.organizationId,
        accountId,
        dateRange
      );

      return res.status(200).json(data);
    } catch (error) {
      return handleReportError(res, error);
    }
  };

  /**
   * 2. Get transaction summary.
   * Members see only their own account transactions.
   */
  const transactionSummary = async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
      }

      const dateRange = parseDateRange(req);
      const accountId = parseOptionalAccountId(req.query.accountId);
      const type = parseOptionalType(req.query.type);
      const status = parseOptionalStatus(req.query.status);

      const data = await deps.getTransactionSummary(req.user.organizationId, {
        dateRange,
        ...(accountId !== undefined && { accountId }),
        ...(type !== undefined && { type }),
        ...(status !== undefined && { status }),
        ...(req.user.role === "member" && { userId: req.user.userId }),
      });

      return res.status(200).json(data);
    } catch (error) {
      return handleReportError(res, error);
    }
  };

  /**
   * 3. Get filtered transaction report (paginated).
   * Members can only access their own accounts.
   */
  const transactionReport = async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
      }

      const dateRange = parseDateRange(req);
      const { page, limit } = parsePagination(req, 20, 100);
      const accountId = parseOptionalAccountId(req.query.accountId);
      const type = parseOptionalType(req.query.type);
      const status = parseOptionalStatus(req.query.status);

      const result = await deps.getFilteredTransactions(
        req.user.organizationId,
        {
          dateRange,
          ...(accountId !== undefined && { accountId }),
          ...(type !== undefined && { type }),
          ...(status !== undefined && { status }),
          page,
          limit,
          ...(req.user.role === "member" && { userId: req.user.userId }),
        }
      );

      return res.status(200).json({
        success: true,
        count: result.records.length,
        transactions: result.records,
        pagination: result.pagination,
      });
    } catch (error) {
      return handleReportError(res, error);
    }
  };

  /**
   * 4. Generate account statement.
   */
  const accountStatement = async (req: Request, res: Response) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
      }

      const accountId = req.params.accountId;
      if (typeof accountId !== "string" || !Types.ObjectId.isValid(accountId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid account ID",
        });
      }

      await deps.assertAccountAccess(
        req.user.organizationId,
        accountId,
        req.user.userId,
        req.user.role
      );

      const dateRange = parseDateRange(req);
      const { page, limit } = parsePagination(req, 100, 500);

      const data = await deps.getAccountStatement(
        req.user.organizationId,
        accountId,
        { dateRange, page, limit }
      );

      return res.status(200).json(data);
    } catch (error) {
      return handleReportError(res, error);
    }
  };

  return {
    accountSummary,
    transactionSummary,
    transactionReport,
    accountStatement,
  };
};

const defaultHandlers = createReportHandlers();

export const accountSummary = defaultHandlers.accountSummary;
export const transactionSummary = defaultHandlers.transactionSummary;
export const transactionReport = defaultHandlers.transactionReport;
export const accountStatement = defaultHandlers.accountStatement;
