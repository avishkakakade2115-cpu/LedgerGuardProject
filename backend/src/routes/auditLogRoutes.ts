import { Router } from "express";
import { authenticateUser } from "../middleware/authMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";
import { listAuditLogs } from "../controllers/auditLogController.js";

const router = Router();

// Audit logs are strictly read-only and scoped to organization owners/admins.
router.get(
  "/",
  authenticateUser,
  authorizeRoles("owner", "admin"),
  listAuditLogs
);

export default router;
