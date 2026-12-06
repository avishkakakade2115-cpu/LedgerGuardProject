
import { Router } from "express";

import { authenticateUser } from "../middleware/authMiddleware.js";

import {
  createAccount,
  getAccounts,
  getAccountById,
} from "../controllers/accountController.js";

const router = Router();

router.post("/", authenticateUser, createAccount);
router.get("/", authenticateUser, getAccounts);
router.get("/:accountId", authenticateUser, getAccountById);

export default router;
