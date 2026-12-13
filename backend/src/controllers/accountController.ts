
import { Request, Response } from "express";
import { Types } from "mongoose";
import { randomBytes } from "crypto";

import { getTenantAccountModel } from "../services/tenantModelRegistry.js";
import { createAuditLog } from "../services/auditLogService.js";

// POST /api/accounts
export const createAccount = async (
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

    const AccountModel = await getTenantAccountModel(
      req.user.organizationId
    );

    // Generate a unique account number.
    const accountNumber =
      "LG" + randomBytes(8).toString("hex").toUpperCase();

    const account = await AccountModel.create({
      userId: new Types.ObjectId(req.user.userId),
      accountNumber,
      balancePaise: 0,
      currency: "INR",
      status: "active",
    });
    await createAuditLog({
  organizationId: req.user.organizationId,
  userId: req.user.userId,
  action: "ACCOUNT_CREATED",
  targetType: "account",
  targetId: account._id.toString(),
  description: "New account created successfully",
  metadata: {
    accountNumber: account.accountNumber,
    currency: account.currency,
  },
});

    res.status(201).json({
      success: true,
      message: "Account created successfully",
      data: account,
    });
  } catch (error) {
    console.error("Create account error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to create account",
    });
  }
};

// GET /api/accounts
export const getAccounts = async (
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

    const AccountModel = await getTenantAccountModel(
      req.user.organizationId
    );

    // Members see only their own accounts.
    // Owners and admins see all organization accounts.
    const filter =
      req.user.role === "member"
        ? { userId: new Types.ObjectId(req.user.userId) }
        : {};

    const accounts = await AccountModel.find(filter)
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      count: accounts.length,
      data: accounts,
    });
  } catch (error) {
    console.error("Get accounts error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch accounts",
    });
  }
};

// GET /api/accounts/:accountId
export const getAccountById = async (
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


    const AccountModel = await getTenantAccountModel(
      req.user.organizationId
    );

    const account = await AccountModel.findById(accountId).lean();

    if (!account) {
      res.status(404).json({
        success: false,
        message: "Account not found",
      });
      return;
    }

    // Members cannot access another user's account.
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

    res.status(200).json({
      success: true,
      data: account,
    });
  } catch (error) {
    console.error("Get account error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch account",
    });
  }
};
