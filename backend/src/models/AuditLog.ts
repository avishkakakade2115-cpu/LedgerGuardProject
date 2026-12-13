
import { Schema } from "mongoose";

export interface IAuditLog {
  organizationId: string;
  userId: string;
  action: string;
  targetType: "account" | "transaction";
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
      index: true,
    },

    userId: {
      type: String,
      required: true,
      immutable: true,
      index: true,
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
      index: true,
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

auditLogSchema.index({ organizationId: 1, createdAt: -1 });
auditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
