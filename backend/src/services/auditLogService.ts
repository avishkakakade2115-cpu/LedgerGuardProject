
import { ClientSession, Types } from "mongoose";
import {
  AUDIT_ACTIONS,
  type AuditAction,
  type AuditTargetType,
  type IAuditLog,
} from "../models/AuditLog.js";
import User from "../models/User.js";
import { getTenantAuditLogModel } from "./tenantModelRegistry.js";

export interface CreateAuditLogInput {
  organizationId: string;
  userId: string;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: string;
  description: string;
  metadata?: Record<string, unknown>;
  session?: ClientSession;
}

export interface AuditLogQueryFilters {
  organizationId: string;
  page: number;
  limit: number;
  action?: AuditAction;
  targetType?: AuditTargetType;
  targetId?: string;
  userId?: string;
  startDate?: Date;
  endDate?: Date;
}

export interface AuditLogListItem extends IAuditLog {
  _id: string;
  user?: {
    name: string;
    email: string;
  } | null;
}

export interface AuditLogQueryResult {
  records: AuditLogListItem[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface AuditLogServiceDependencies {
  getTenantAuditLogModel: typeof getTenantAuditLogModel;
  findUsersByIds: (
    organizationId: string,
    userIds: string[]
  ) => Promise<Array<{ _id: Types.ObjectId; name: string; email: string }>>;
}

const defaultAuditDeps: AuditLogServiceDependencies = {
  getTenantAuditLogModel,
  findUsersByIds: async (organizationId, userIds) => {
    const validIds = userIds.filter((id) => Types.ObjectId.isValid(id));
    if (validIds.length === 0) return [];
    return User.find({
      _id: { $in: validIds.map((id) => new Types.ObjectId(id)) },
      organizationId,
    })
      .select("name email")
      .lean();
  },
};

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|jwt|privatekey|private_key|authorization|cookie|credential|apikey|api_key/i;

/**
 * Strips sensitive keys recursively so credentials, tokens, or secrets
 * can never be persisted in audit metadata.
 */
export const sanitizeAuditMetadata = (
  metadata?: Record<string, unknown>
): Record<string, unknown> => {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return {};
  }

  const sanitized: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(metadata)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }

    if (value === undefined) {
      continue;
    }

    if (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      !(value instanceof Date)
    ) {
      sanitized[key] = sanitizeAuditMetadata(
        value as Record<string, unknown>
      );
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized;
};

export const isValidAuditAction = (value: string): value is AuditAction => {
  return (AUDIT_ACTIONS as readonly string[]).includes(value);
};

export const buildAuditLogPayload = (
  input: Omit<CreateAuditLogInput, "session">
): IAuditLog => ({
  organizationId: input.organizationId,
  userId: input.userId,
  action: input.action,
  targetType: input.targetType,
  targetId: input.targetId,
  description: input.description,
  metadata: sanitizeAuditMetadata(input.metadata),
});

/**
 * Records an activity in the organization's audit log.
 * Supports passing an active MongoDB session so financial writes and
 * their audit entry commit or roll back atomically together.
 */
export const createAuditLog = async (
  input: CreateAuditLogInput,
  deps: Pick<AuditLogServiceDependencies, "getTenantAuditLogModel"> = defaultAuditDeps
): Promise<void> => {
  const AuditLog = await deps.getTenantAuditLogModel(input.organizationId);
  const payload = buildAuditLogPayload(input);

  if (input.session) {
    await AuditLog.create([payload], { session: input.session });
    return;
  }

  await AuditLog.create(payload);
};

/**
 * Queries organization-scoped audit logs with deterministic newest-first sorting
 * and strict pagination.
 */
export const getAuditLogs = async (
  filters: AuditLogQueryFilters,
  deps: AuditLogServiceDependencies = defaultAuditDeps
): Promise<AuditLogQueryResult> => {
  const AuditLog = await deps.getTenantAuditLogModel(filters.organizationId);

  const query: Record<string, unknown> = {
    organizationId: filters.organizationId,
  };

  if (filters.action) {
    query.action = filters.action;
  }

  if (filters.targetType) {
    query.targetType = filters.targetType;
  }

  if (filters.targetId) {
    query.targetId = filters.targetId;
  }

  if (filters.userId) {
    query.userId = filters.userId;
  }

  if (filters.startDate || filters.endDate) {
    const createdAt: Record<string, Date> = {};
    if (filters.startDate) createdAt.$gte = filters.startDate;
    if (filters.endDate) createdAt.$lte = filters.endDate;
    query.createdAt = createdAt;
  }

  const skip = (filters.page - 1) * filters.limit;

  const [rows, total] = await Promise.all([
    AuditLog.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(filters.limit)
      .lean(),
    AuditLog.countDocuments(query),
  ]);

  const distinctUserIds = Array.from(
    new Set(rows.map((row) => row.userId).filter(Boolean))
  );

  const users = await deps.findUsersByIds(
    filters.organizationId,
    distinctUserIds
  );
  const userMap = new Map(
    users.map((u) => [u._id.toString(), { name: u.name, email: u.email }])
  );

  const records: AuditLogListItem[] = rows.map((row) => ({
    ...row,
    _id: String(row._id),
    user: userMap.get(row.userId) ?? null,
  }));

  return {
    records,
    pagination: {
      total,
      page: filters.page,
      limit: filters.limit,
      totalPages: Math.ceil(total / filters.limit),
    },
  };
};
