
import { Schema } from "mongoose";

export const AUDIT_ACTIONS = [
  "ACCOUNT_CREATED",
  "MONEY_CREDITED",
  "MONEY_DEBITED",
  "TRANSACTION_REVERSED",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export type AuditTargetType = "account" | "transaction";

export interface IAuditLog {
  organizationId: string;
  userId: string;
  action: AuditAction | string;
  targetType: AuditTargetType;
  targetId: string;
  description: string;
  metadata?: Record<string, unknown>;
  createdAt?: Date;
}

export const auditLogSchema = new Schema<IAuditLog>(
  {
    organizationId: {
      type: String,
      required: true,
      immutable: true,
    },

    userId: {
      type: String,
      required: true,
      immutable: true,
    },

    action: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
    },

    targetType: {
      type: String,
      enum: ["account", "transaction"],
      required: true,
      immutable: true,
    },

    targetId: {
      type: String,
      required: true,
      immutable: true,
    },

    description: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
    },

    metadata: {
      type: Schema.Types.Mixed,
      default: {},
      immutable: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

auditLogSchema.index({ organizationId: 1, createdAt: -1, _id: -1 });
auditLogSchema.index({ organizationId: 1, action: 1, createdAt: -1, _id: -1 });
auditLogSchema.index({ organizationId: 1, userId: 1, createdAt: -1, _id: -1 });
auditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1, _id: -1 });

// Application-level append-only safeguard (defense-in-depth alongside DB RBAC).
const rejectAuditMutation = function () {
  throw new Error("Audit log records are immutable and cannot be modified or deleted");
};

auditLogSchema.pre("updateOne", rejectAuditMutation);
auditLogSchema.pre("updateMany", rejectAuditMutation);
auditLogSchema.pre("findOneAndUpdate", rejectAuditMutation);
auditLogSchema.pre("deleteOne", rejectAuditMutation);
auditLogSchema.pre("deleteMany", rejectAuditMutation);
auditLogSchema.pre("findOneAndDelete", rejectAuditMutation);
