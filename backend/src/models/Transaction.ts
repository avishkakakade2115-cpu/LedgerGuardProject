
import { Schema, Types } from "mongoose";

export type TransactionStatus =
  | "pending"
  | "completed"
  | "failed"
  | "reversed";

export type TransactionType = "credit" | "debit";

export interface ITransaction {
  eventId: string;
  accountId: Types.ObjectId;
  amountPaise: number;
  type: TransactionType;
  status: TransactionStatus;

  reversalOf?: Types.ObjectId;
  reversedBy?: Types.ObjectId;

  referenceDetails?: {
    referenceType?: string;
    referenceId?: string;
    description?: string;
  };

  createdAt: Date;
  updatedAt: Date;
}

const transactionSchema = new Schema<ITransaction>(
  {
    eventId: {
      type: String,
      required: [true, "Event ID is required"],
      unique: true,
      trim: true,
    },

    accountId: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      required: [true, "Account ID is required"],
    },

    amountPaise: {
      type: Number,
      required: [true, "Transaction amount is required"],
      min: [1, "Transaction amount must be positive"],
      validate: {
        validator: (value: number) =>
          Number.isSafeInteger(value),
        message: "Transaction amount must be a safe integer in paise",
      },
    },

    type: {
      type: String,
      enum: ["credit", "debit"],
      required: true,
    },

    status: {
      type: String,
      enum: ["pending", "completed", "failed", "reversed"],
      default: "pending",
      required: true,
    },

    reversalOf: {
      type: Schema.Types.ObjectId,
      ref: "Transaction",
    },

    reversedBy: {
      type: Schema.Types.ObjectId,
      ref: "Transaction",
    },

    referenceDetails: {
      referenceType: {
        type: String,
        trim: true,
      },
      referenceId: {
        type: String,
        trim: true,
      },
      description: {
        type: String,
        trim: true,
      },
    },
  },
  {
    timestamps: true,
  }
);

transactionSchema.index(
  { reversalOf: 1 },
  { unique: true, sparse: true }
);
transactionSchema.index({ accountId: 1, createdAt: -1, _id: -1 });
transactionSchema.index({ accountId: 1, status: 1, createdAt: 1, _id: 1 });
transactionSchema.index({ type: 1, status: 1, createdAt: -1, _id: -1 });

export { transactionSchema };
