
import { Request, Response } from "express";
import { Types } from "mongoose";

import { getTenantAccountModel } from "../services/tenantModelRegistry.js";

import {
  LedgerServiceError,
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
      userId: req.user.userId,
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



export const createReverseTransactionHandler = (
  reverseFn: typeof reverseLedgerTransaction = reverseLedgerTransaction
) => {
  return async (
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
        !Types.ObjectId.isValid(transactionId.trim())
      ) {
        res.status(400).json({
          success: false,
          code: "VALIDATION_ERROR",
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
          code: "VALIDATION_ERROR",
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
          code: "VALIDATION_ERROR",
          message: "Invalid reference details",
        });
        return;
      }

      if (
        referenceDetails !== undefined &&
        "description" in referenceDetails &&
        referenceDetails.description !== undefined &&
        typeof referenceDetails.description !== "string"
      ) {
        res.status(400).json({
          success: false,
          code: "VALIDATION_ERROR",
          message: "Invalid reference description",
        });
        return;
      }

      const result = await reverseFn({
        organizationId: req.user.organizationId,
        userId: req.user.userId,
        transactionId: transactionId.trim(),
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

      if (error instanceof LedgerServiceError) {
        res.status(error.statusCode).json({
          success: false,
          code: error.code,
          message: error.message,
        });
        return;
      }

      res.status(500).json({
        success: false,
        code: "INTERNAL_ERROR",
        message: "Failed to reverse transaction",
      });
    }
  };
};

export const reverseTransaction = createReverseTransactionHandler();