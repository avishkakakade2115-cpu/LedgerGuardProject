
import { getTenantAuditLogModel } from "./tenantModelRegistry.js";

interface CreateAuditLogInput {
  organizationId: string;
  userId: string;
  action: string;
  targetType: "account" | "transaction";
  targetId: string;
  description: string;
  metadata?: Record<string, unknown>;
}

/**
 * Records an activity in the organization's audit log.
 */
export const createAuditLog = async (
  input: CreateAuditLogInput
): Promise<void> => {
  const AuditLog = await getTenantAuditLogModel(
    input.organizationId
  );

  await AuditLog.create({
    organizationId: input.organizationId,
    userId: input.userId,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    description: input.description,
    metadata: input.metadata ?? {},
  });
};
