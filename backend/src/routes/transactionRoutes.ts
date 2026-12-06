
import { Router } from "express";

import { authenticateUser } from "../middleware/authMiddleware.js";

import {
  getTransactions,
  getAccountTransactions,
  getTransactionById,
} from "../controllers/transactionController.js";

const router = Router();

router.use(authenticateUser);

// Specific route first.
router.get("/account/:accountId", getAccountTransactions);

router.get("/", getTransactions);

router.get("/:transactionId", getTransactionById);

export default router;
