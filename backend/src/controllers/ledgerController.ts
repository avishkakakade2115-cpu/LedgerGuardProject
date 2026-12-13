
import { Request, Response } from "express";
import { Types } from "mongoose";

import { getTenantAccountModel } from "../services/tenantModelRegistry.js";
import { createAuditLog } from "../services/auditLogService.js";

import {
  processLedgerTransaction,
  reverseLedgerTransaction,
} from "../services/ledgerService.js";

import type {
  TransactionType,
} from "../models/Transaction.js";

const handleLedgerTransaction = async (
  req: Request,
  res: Response,
  type: TransactionType
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const {
      eventId,
      accountId,
      amountPaise,
      referenceDetails,
    } = req.body ?? {};

    // Validate event ID.
    if (
      typeof eventId !== "string" ||
      !eventId.trim()
    ) {
      res.status(400).json({
        success: false,
        message: "Valid event ID is required",
      });
      return;
    }

    // Validate account ID.
    if (
      typeof accountId !== "string" ||
      !Types.ObjectId.isValid(accountId)
    ) {
      res.status(400).json({
        success: false,
        message: "Valid account ID is required",
      });
      return;
    }

    // Validate transaction amount.
    if (
      !Number.isSafeInteger(amountPaise) ||
      amountPaise <= 0
    ) {
      res.status(400).json({
        success: false,
        message: "Amount must be a positive integer in paise",
      });
      return;
    }

    // Validate optional reference details.
    if (
      referenceDetails !== undefined &&
      (
        referenceDetails === null ||
        typeof referenceDetails !== "object" ||
        Array.isArray(referenceDetails)
      )
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid reference details",
      });
      return;
    }

    // Resolve account only within the authenticated tenant.
    const AccountModel = await getTenantAccountModel(
      req.user.organizationId
    );

    const account = await AccountModel.findById(accountId)
      .select("userId")
      .lean();

    // Users can only transact on their own accounts.
    if (
      !account ||
      account.userId.toString() !== req.user.userId
    ) {
      res.status(404).json({
        success: false,
        message: "Account not found or unavailable",
      });
      return;
    }

    const result = await processLedgerTransaction({
      organizationId: req.user.organizationId,
      accountId,
      eventId: eventId.trim(),
      amountPaise,
      type,
      referenceDetails,
    });

    if (result.isDuplicate) {
      res.status(200).json({
        success: true,
        message: "Duplicate event. Transaction was not processed again.",
        data: result,
      });
      return;
    }
    await createAuditLog({
  organizationId: req.user.organizationId,
  userId: req.user.userId,
  action: type === "credit" ? "MONEY_CREDITED" : "MONEY_DEBITED",
  targetType: "transaction",
  targetId: String(
    (result as any).transaction?._id ??
    (result as any).transactionId ??
    ""
  ),
  description: `${type} transaction completed successfully`,
  metadata: {
    accountId,
    amountPaise,
    eventId: eventId.trim(),
  },
});

    res.status(200).json({
      success: true,
      message: `${type} transaction completed successfully`,
      data: result,
    });
  } catch (error) {
    console.error(`${type} transaction error:`, error);

    const message =
      error instanceof Error
        ? error.message
        : "Internal server error";

    if (
      message === "Insufficient account balance" ||
      message === "Invalid account ID" ||
      message === "Event ID is required" ||
      message === "Organization ID is required" ||
      message.includes("positive integer")
    ) {
      res.status(400).json({
        success: false,
        message,
      });
      return;
    }

    if (message === "Account not found") {
      res.status(404).json({
        success: false,
        message,
      });
      return;
    }

    if (
      message === "Account is not active" ||
      message === "Account balance limit exceeded" ||
      message === "Another process is already handling this event"
    ) {
      res.status(409).json({
        success: false,
        message,
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: "Failed to process ledger transaction",
    });
  }
};

export const creditAccount = async (
  req: Request,
  res: Response
): Promise<void> => {
  await handleLedgerTransaction(req, res, "credit");
};

export const debitAccount = async (
  req: Request,
  res: Response
): Promise<void> => {
  await handleLedgerTransaction(req, res, "debit");
};



export const reverseTransaction = async (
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

    const {
      transactionId,
      eventId,
      referenceDetails,
    } = req.body ?? {};

    // Validate transaction ID
    if (
      typeof transactionId !== "string" ||
      !Types.ObjectId.isValid(transactionId)
    ) {
      res.status(400).json({
        success: false,
        message: "Valid transaction ID is required",
      });
      return;
    }

    // Validate reversal event ID
    if (
      typeof eventId !== "string" ||
      !eventId.trim()
    ) {
      res.status(400).json({
        success: false,
        message: "Valid event ID is required",
      });
      return;
    }

    // Validate optional reference details
    if (
      referenceDetails !== undefined &&
      (
        referenceDetails === null ||
        typeof referenceDetails !== "object" ||
        Array.isArray(referenceDetails)
      )
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid reference details",
      });
      return;
    }

    const result = await reverseLedgerTransaction({
      organizationId: req.user.organizationId,
      userId: req.user.userId,
      transactionId,
      eventId: eventId.trim(),
      referenceDetails,
    });

    if (result.isDuplicate) {
      res.status(200).json({
        success: true,
        message: "Transaction has already been reversed",
        data: result,
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Transaction reversed successfully",
      data: result,
    });

  } catch (error) {
    console.error("Transaction reversal error:", error);

    const message =
      error instanceof Error
        ? error.message
        : "Internal server error";

    if (
      message.includes("required") ||
      message.includes("Invalid transaction ID")
    ) {
      res.status(400).json({
        success: false,
        message,
      });
      return;
    }

    if (
      message.includes("not found") ||
      message.includes("unavailable")
    ) {
      res.status(404).json({
        success: false,
        message,
      });
      return;
    }

    if (
      message.includes("already") ||
      message.includes("completed") ||
      message.includes("active") ||
      message.includes("balance") ||
      message.includes("process")
    ) {
      res.status(409).json({
        success: false,
        message,
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: "Failed to reverse transaction",
    });
  }
};