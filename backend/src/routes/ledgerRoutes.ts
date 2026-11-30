
import { Router } from "express";

import { authenticateUser } from "../middleware/authMiddleware.js";

import {
  creditAccount,
  debitAccount,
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

export default router;
