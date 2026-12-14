import { Request, Response } from "express";
import { Types } from "mongoose";
import {
  getAuditLogs,
  isValidAuditAction,
} from "../services/auditLogService.js";
import type { AuditTargetType } from "../models/AuditLog.js";

const parsePositiveInt = (raw: unknown, fallback: number): number => {
  if (raw === undefined) return fallback;
  if (typeof raw !== "string" || !/^\d+$/.test(raw.trim())) {
    return NaN;
  }
  return Number(raw.trim());
};

const parseDateParam = (
  raw: unknown,
  isEndOfDay: boolean
): Date | undefined | null => {
  if (raw === undefined) return undefined;
  if (typeof raw !== "string" || !raw.trim()) return null;

  const trimmed = raw.trim();
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  if (isEndOfDay && /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    parsed.setUTCHours(23, 59, 59, 999);
  }

  return parsed;
};

export const createGetAuditLogsHandler = (
  fetchAuditLogs: typeof getAuditLogs = getAuditLogs
) => {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({
          success: false,
          message: "Authentication required",
        });
        return;
      }

      if (req.user.role !== "owner" && req.user.role !== "admin") {
        res.status(403).json({
          success: false,
          message: "You do not have permission to access audit logs",
        });
        return;
      }

      const page = parsePositiveInt(req.query.page, 1);
      const limit = parsePositiveInt(req.query.limit, 20);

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
        return;
      }

      let action: ReturnType<typeof isValidAuditAction> extends boolean
        ? Parameters<typeof fetchAuditLogs>[0]["action"]
        : never;

      if (req.query.action !== undefined) {
        if (
          typeof req.query.action !== "string" ||
          !isValidAuditAction(req.query.action.trim())
        ) {
          res.status(400).json({
            success: false,
            message: "Invalid audit action filter",
          });
          return;
        }
        action = req.query.action.trim() as NonNullable<typeof action>;
      }

      let targetType: AuditTargetType | undefined;
      if (req.query.targetType !== undefined) {
        if (
          typeof req.query.targetType !== "string" ||
          (req.query.targetType !== "account" &&
            req.query.targetType !== "transaction")
        ) {
          res.status(400).json({
            success: false,
            message: "Target type must be account or transaction",
          });
          return;
        }
        targetType = req.query.targetType;
      }

      let targetId: string | undefined;
      if (req.query.targetId !== undefined) {
        if (
          typeof req.query.targetId !== "string" ||
          !req.query.targetId.trim()
        ) {
          res.status(400).json({
            success: false,
            message: "Invalid target ID filter",
          });
          return;
        }
        targetId = req.query.targetId.trim();
      }

      let userId: string | undefined;
      if (req.query.userId !== undefined) {
        if (
          typeof req.query.userId !== "string" ||
          !Types.ObjectId.isValid(req.query.userId.trim())
        ) {
          res.status(400).json({
            success: false,
            message: "Invalid user ID filter",
          });
          return;
        }
        userId = req.query.userId.trim();
      }

      const startDate = parseDateParam(req.query.startDate, false);
      const endDate = parseDateParam(req.query.endDate, true);

      if (startDate === null || endDate === null) {
        res.status(400).json({
          success: false,
          message: "Invalid date filter",
        });
        return;
      }

      if (startDate && endDate && startDate > endDate) {
        res.status(400).json({
          success: false,
          message: "Start date cannot be after end date",
        });
        return;
      }

      const result = await fetchAuditLogs({
        organizationId: req.user.organizationId,
        page,
        limit,
        ...(action !== undefined && { action }),
        ...(targetType !== undefined && { targetType }),
        ...(targetId !== undefined && { targetId }),
        ...(userId !== undefined && { userId }),
        ...(startDate !== undefined && { startDate }),
        ...(endDate !== undefined && { endDate }),
      });

      res.status(200).json({
        success: true,
        data: result.records,
        pagination: result.pagination,
      });
    } catch (error) {
      console.error("Get audit logs error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to fetch audit logs",
      });
    }
  };
};

export const listAuditLogs = createGetAuditLogsHandler();
