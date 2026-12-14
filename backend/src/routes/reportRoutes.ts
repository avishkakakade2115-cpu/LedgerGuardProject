
import { Router } from "express";

import { authenticateUser } from "../middleware/authMiddleware.js";

import {
  accountSummary,
  transactionSummary,
  transactionReport,
  accountStatement,
} from "../controllers/reportController.js";

const router = Router();

// Account summary
router.get(
  "/accounts/:accountId/summary",
  authenticateUser,
  accountSummary
);

// Transaction summary
router.get(
  "/transactions/summary",
  authenticateUser,
  transactionSummary
);

// Transaction report with optional date and account filters
router.get(
  "/transactions",
  authenticateUser,
  transactionReport
);

// Account statement
router.get(
  "/accounts/:accountId/statement",
  authenticateUser,
  accountStatement
);

export default router;
