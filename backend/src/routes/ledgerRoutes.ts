
import { Router } from "express";

import { authenticateUser } from "../middleware/authMiddleware.js";

import {
  creditAccount,
  debitAccount,
  reverseTransaction,
} from "../controllers/ledgerController.js";

const router = Router();

// Credit account
router.post(
  "/credit",
  authenticateUser,
  creditAccount
);

// Debit account
router.post(
  "/debit",
  authenticateUser,
  debitAccount
);

// Reverse transaction
router.post(
  "/reverse",
  authenticateUser,
  reverseTransaction
);

export default router;
