import { test } from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import type { Request, Response } from "express";

process.env.CENTRAL_DB_URI ??= "mongodb://127.0.0.1:27017/ledgerguard_test";
process.env.JWT_SECRET ??= "ledgerguard_test_secret_key_123456789";

const {
  reverseLedgerTransaction,
  LedgerServiceError,
} = await import("../src/services/ledgerService.js");
const { createReverseTransactionHandler } = await import(
  "../src/controllers/ledgerController.js"
);

interface AccountDoc {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  accountNumber: string;
  balancePaise: number;
  currency: string;
  status: "active" | "blocked" | "closed";
  createdAt: Date;
  updatedAt: Date;
}

interface TransactionDoc {
  _id: Types.ObjectId;
  eventId: string;
  accountId: Types.ObjectId;
  amountPaise: number;
  type: "credit" | "debit";
  status: "pending" | "completed" | "failed" | "reversed";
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

interface TenantStore {
  accounts: AccountDoc[];
  transactions: TransactionDoc[];
  auditLogs: Array<Record<string, unknown>>;
}

const createInMemoryTenantHarness = () => {
  const stores = new Map<string, TenantStore>();
  const locks = new Map<string, string>();
  const releasedLocks: string[] = [];

  const getStore = (orgId: string): TenantStore => {
    let store = stores.get(orgId);
    if (!store) {
      store = { accounts: [], transactions: [], auditLogs: [] };
      stores.set(orgId, store);
    }
    return store;
  };

  const makeMockDeps = (options?: { delayInsideTxMs?: number }) => {
    const dbConnections = new Map<string, object>();

    const getDb = (orgId: string) => {
      let db = dbConnections.get(orgId);
      if (!db) {
        db = {
          startSession: async () => {
            const store = getStore(orgId);
            let snapshot: TenantStore | null = null;
            return {
              withTransaction: async (fn: () => Promise<void>) => {
                snapshot = {
                  accounts: store.accounts.map((a) => ({ ...a })),
                  transactions: store.transactions.map((t) => ({
                    ...t,
                    referenceDetails: t.referenceDetails
                      ? { ...t.referenceDetails }
                      : undefined,
                  })),
                  auditLogs: store.auditLogs.map((a) => ({ ...a })),
                };
                try {
                  if (options?.delayInsideTxMs) {
                    await new Promise((r) => setTimeout(r, options.delayInsideTxMs));
                  }
                  await fn();
                } catch (err) {
                  // Roll back store on transaction failure
                  store.accounts = snapshot.accounts;
                  store.transactions = snapshot.transactions;
                  store.auditLogs = snapshot.auditLogs;
                  throw err;
                }
              },
              endSession: async () => {},
            };
          },
        };
        dbConnections.set(orgId, db);
      }
      return db;
    };

    const getTenantAccountModel = async (orgId: string) => {
      const store = getStore(orgId);
      const db = getDb(orgId);

      const wrapDoc = (doc: AccountDoc) => ({
        ...doc,
        toObject: () => ({ ...doc }),
      });

      return {
        db,
        init: async () => {},
        findOne: (query: { _id?: Types.ObjectId; userId?: Types.ObjectId }) => ({
          session: async () => {
            const found = store.accounts.find((a) => {
              if (query._id && a._id.toString() !== query._id.toString()) return false;
              if (query.userId && a.userId.toString() !== query.userId.toString())
                return false;
              return true;
            });
            return found ? wrapDoc(found) : null;
          },
        }),
        findOneAndUpdate: async (
          filter: {
            _id: Types.ObjectId;
            status: string;
            balancePaise: { $gte?: number; $lte?: number };
          },
          update: { $inc: { balancePaise: number } }
        ) => {
          const found = store.accounts.find((a) => {
            if (a._id.toString() !== filter._id.toString()) return false;
            if (a.status !== filter.status) return false;
            if (
              filter.balancePaise.$gte !== undefined &&
              a.balancePaise < filter.balancePaise.$gte
            ) {
              return false;
            }
            if (
              filter.balancePaise.$lte !== undefined &&
              a.balancePaise > filter.balancePaise.$lte
            ) {
              return false;
            }
            return true;
          });
          if (!found) return null;
          found.balancePaise += update.$inc.balancePaise;
          found.updatedAt = new Date();
          return wrapDoc(found);
        },
      };
    };

    const getTenantTransactionModel = async (orgId: string) => {
      const store = getStore(orgId);
      const db = getDb(orgId);

      const wrapTx = (doc: TransactionDoc) => {
        const wrapper = {
          ...doc,
          toObject: () => ({
            ...wrapper,
            referenceDetails: wrapper.referenceDetails
              ? { ...wrapper.referenceDetails }
              : undefined,
          }),
          async save() {
            const idx = store.transactions.findIndex(
              (t) => t._id.toString() === wrapper._id.toString()
            );
            if (idx === -1) {
              if (store.transactions.some((t) => t.eventId === wrapper.eventId)) {
                const err = new Error("E11000 duplicate eventId") as Error & {
                  code: number;
                };
                err.code = 11000;
                throw err;
              }
              if (
                wrapper.reversalOf &&
                store.transactions.some(
                  (t) => t.reversalOf?.toString() === wrapper.reversalOf?.toString()
                )
              ) {
                const err = new Error("E11000 duplicate reversalOf") as Error & {
                  code: number;
                };
                err.code = 11000;
                throw err;
              }
              store.transactions.push({
                _id: wrapper._id,
                eventId: wrapper.eventId,
                accountId: wrapper.accountId,
                amountPaise: wrapper.amountPaise,
                type: wrapper.type,
                status: wrapper.status,
                reversalOf: wrapper.reversalOf,
                reversedBy: wrapper.reversedBy,
                referenceDetails: wrapper.referenceDetails,
                createdAt: wrapper.createdAt,
                updatedAt: wrapper.updatedAt,
              });
            } else {
              store.transactions[idx] = {
                ...store.transactions[idx],
                status: wrapper.status,
                reversedBy: wrapper.reversedBy,
                updatedAt: new Date(),
              };
            }
          },
        };
        return wrapper;
      };

      class MockTransactionModel {
        _id: Types.ObjectId;
        eventId: string;
        accountId: Types.ObjectId;
        amountPaise: number;
        type: "credit" | "debit";
        status: "pending" | "completed" | "failed" | "reversed";
        reversalOf?: Types.ObjectId;
        reversedBy?: Types.ObjectId;
        referenceDetails?: TransactionDoc["referenceDetails"];
        createdAt: Date;
        updatedAt: Date;

        constructor(data: Partial<TransactionDoc>) {
          const now = new Date();
          this._id = data._id ?? new Types.ObjectId();
          this.eventId = data.eventId!;
          this.accountId = data.accountId!;
          this.amountPaise = data.amountPaise!;
          this.type = data.type!;
          this.status = data.status ?? "completed";
          this.reversalOf = data.reversalOf;
          this.reversedBy = data.reversedBy;
          this.referenceDetails = data.referenceDetails;
          this.createdAt = now;
          this.updatedAt = now;
        }

        toObject() {
          return {
            _id: this._id,
            eventId: this.eventId,
            accountId: this.accountId,
            amountPaise: this.amountPaise,
            type: this.type,
            status: this.status,
            reversalOf: this.reversalOf,
            reversedBy: this.reversedBy,
            referenceDetails: this.referenceDetails
              ? { ...this.referenceDetails }
              : undefined,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt,
          };
        }

        async save() {
          return wrapTx(this).save();
        }

        static db = db;
        static init = async () => {};
        static findById = (id: string) => ({
          session: async () => {
            const found = store.transactions.find((t) => t._id.toString() === id);
            return found ? wrapTx(found) : null;
          },
        });
        static findOne = (query: {
          eventId?: string;
          reversalOf?: Types.ObjectId;
        }) => ({
          session: async () => {
            const found = store.transactions.find((t) => {
              if (query.eventId !== undefined && t.eventId !== query.eventId)
                return false;
              if (
                query.reversalOf !== undefined &&
                t.reversalOf?.toString() !== query.reversalOf.toString()
              ) {
                return false;
              }
              return true;
            });
            return found ? wrapTx(found) : null;
          },
        });
      }

      return MockTransactionModel;
    };

    const getTenantAuditLogModel = async (orgId: string) => {
      const store = getStore(orgId);
      const db = getDb(orgId);
      return {
        db,
        init: async () => {},
        create: async (docs: Array<Record<string, unknown>>) => {
          const items = Array.isArray(docs) ? docs : [docs];
          for (const d of items) {
            store.auditLogs.push({
              ...d,
              _id: new Types.ObjectId(),
              createdAt: new Date(),
            });
          }
          return items;
        },
      };
    };

    const acquireLock = async (key: string) => {
      if (locks.has(key)) return null;
      const token = new Types.ObjectId().toString();
      locks.set(key, token);
      return { key, token };
    };

    const releaseLock = async (lock: { key: string; token: string }) => {
      if (locks.get(lock.key) === lock.token) {
        locks.delete(lock.key);
        releasedLocks.push(lock.key);
        return true;
      }
      return false;
    };

    return {
      getTenantAccountModel,
      getTenantTransactionModel,
      getTenantAuditLogModel,
      acquireLock,
      releaseLock,
    } as unknown as Parameters<typeof reverseLedgerTransaction>[1];
  };

  return { stores, getStore, locks, releasedLocks, makeMockDeps };
};

test("reverses a completed credit transaction and preserves original history", async () => {
  const harness = createInMemoryTenantHarness();
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId();
  const accountId = new Types.ObjectId();
  const txId = new Types.ObjectId();

  const store = harness.getStore(orgId);
  store.accounts.push({
    _id: accountId,
    userId,
    accountNumber: "LG001",
    balancePaise: 50000,
    currency: "INR",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  store.transactions.push({
    _id: txId,
    eventId: "CREDIT-100",
    accountId,
    amountPaise: 20000,
    type: "credit",
    status: "completed",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const result = await reverseLedgerTransaction(
    {
      organizationId: orgId,
      userId: userId.toString(),
      transactionId: txId.toString(),
      eventId: "REV-100",
      referenceDetails: {
        referenceType: "caller-spoofed",
        referenceId: "spoofed-id",
        description: "Customer refund",
      },
    },
    harness.makeMockDeps()
  );

  assert.equal(result.isDuplicate, false);
  assert.equal(store.accounts[0].balancePaise, 30000);
  assert.equal(store.transactions.length, 2);

  const original = store.transactions.find((t) => t._id.equals(txId))!;
  const reversal = store.transactions.find((t) => !t._id.equals(txId))!;

  assert.equal(original.status, "reversed");
  assert.equal(original.reversedBy?.toString(), reversal._id.toString());
  assert.equal(reversal.type, "debit");
  assert.equal(reversal.amountPaise, 20000);
  assert.equal(reversal.status, "completed");
  assert.equal(reversal.reversalOf?.toString(), original._id.toString());
  assert.equal(reversal.referenceDetails?.referenceType, "reversal");
  assert.equal(reversal.referenceDetails?.referenceId, "CREDIT-100");
  assert.equal(reversal.referenceDetails?.description, "Customer refund");
  assert.equal(harness.locks.size, 0);
});

test("reverses a completed debit transaction by crediting balance back", async () => {
  const harness = createInMemoryTenantHarness();
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId();
  const accountId = new Types.ObjectId();
  const txId = new Types.ObjectId();

  const store = harness.getStore(orgId);
  store.accounts.push({
    _id: accountId,
    userId,
    accountNumber: "LG002",
    balancePaise: 10000,
    currency: "INR",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  store.transactions.push({
    _id: txId,
    eventId: "DEBIT-100",
    accountId,
    amountPaise: 15000,
    type: "debit",
    status: "completed",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const result = await reverseLedgerTransaction(
    {
      organizationId: orgId,
      userId: userId.toString(),
      transactionId: txId.toString(),
      eventId: "REV-DEBIT-100",
    },
    harness.makeMockDeps()
  );

  assert.equal(result.isDuplicate, false);
  assert.equal(store.accounts[0].balancePaise, 25000);
  assert.equal(result.transaction?.type, "credit");
  assert.equal(result.originalTransaction?.status, "reversed");
});

test("repeating same reversal request returns idempotent duplicate without second balance change", async () => {
  const harness = createInMemoryTenantHarness();
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId();
  const accountId = new Types.ObjectId();
  const txId = new Types.ObjectId();

  const store = harness.getStore(orgId);
  store.accounts.push({
    _id: accountId,
    userId,
    accountNumber: "LG003",
    balancePaise: 50000,
    currency: "INR",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  store.transactions.push({
    _id: txId,
    eventId: "CREDIT-3",
    accountId,
    amountPaise: 10000,
    type: "credit",
    status: "completed",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const deps = harness.makeMockDeps();
  const first = await reverseLedgerTransaction(
    {
      organizationId: orgId,
      userId: userId.toString(),
      transactionId: txId.toString(),
      eventId: "REV-3",
    },
    deps
  );
  const second = await reverseLedgerTransaction(
    {
      organizationId: orgId,
      userId: userId.toString(),
      transactionId: txId.toString(),
      eventId: "REV-3",
    },
    deps
  );

  assert.equal(first.isDuplicate, false);
  assert.equal(second.isDuplicate, true);
  assert.equal(store.accounts[0].balancePaise, 40000);
  assert.equal(store.transactions.length, 2);
});

test("rejects new eventId on an already reversed transaction and rejects reused eventId from unrelated transaction", async () => {
  const harness = createInMemoryTenantHarness();
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId();
  const accountId = new Types.ObjectId();
  const tx1 = new Types.ObjectId();
  const tx2 = new Types.ObjectId();

  const store = harness.getStore(orgId);
  store.accounts.push({
    _id: accountId,
    userId,
    accountNumber: "LG004",
    balancePaise: 100000,
    currency: "INR",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  store.transactions.push(
    {
      _id: tx1,
      eventId: "CREDIT-A",
      accountId,
      amountPaise: 10000,
      type: "credit",
      status: "completed",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      _id: tx2,
      eventId: "CREDIT-B",
      accountId,
      amountPaise: 15000,
      type: "credit",
      status: "completed",
      createdAt: new Date(),
      updatedAt: new Date(),
    }
  );

  const deps = harness.makeMockDeps();
  await reverseLedgerTransaction(
    {
      organizationId: orgId,
      userId: userId.toString(),
      transactionId: tx1.toString(),
      eventId: "REV-A",
    },
    deps
  );

  // Reused eventId from CREDIT-B on already-reversed tx1 must NOT return isDuplicate: true!
  await assert.rejects(
    () =>
      reverseLedgerTransaction(
        {
          organizationId: orgId,
          userId: userId.toString(),
          transactionId: tx1.toString(),
          eventId: "CREDIT-B",
        },
        deps
      ),
    (err: unknown) =>
      err instanceof LedgerServiceError &&
      err.statusCode === 409 &&
      err.code === "EVENT_ID_CONFLICT"
  );

  // New eventId on already-reversed tx1 must be rejected as already reversed.
  await assert.rejects(
    () =>
      reverseLedgerTransaction(
        {
          organizationId: orgId,
          userId: userId.toString(),
          transactionId: tx1.toString(),
          eventId: "REV-A-NEW",
        },
        deps
      ),
    (err: unknown) =>
      err instanceof LedgerServiceError &&
      err.statusCode === 409 &&
      err.code === "ALREADY_REVERSED"
  );

  // Reusing REV-A on tx2 must be rejected as EVENT_ID_CONFLICT.
  await assert.rejects(
    () =>
      reverseLedgerTransaction(
        {
          organizationId: orgId,
          userId: userId.toString(),
          transactionId: tx2.toString(),
          eventId: "REV-A",
        },
        deps
      ),
    (err: unknown) =>
      err instanceof LedgerServiceError &&
      err.statusCode === 409 &&
      err.code === "EVENT_ID_CONFLICT"
  );
});

test("concurrent reversal requests allow exactly one reversal and one balance adjustment", async () => {
  const harness = createInMemoryTenantHarness();
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId();
  const accountId = new Types.ObjectId();
  const txId = new Types.ObjectId();

  const store = harness.getStore(orgId);
  store.accounts.push({
    _id: accountId,
    userId,
    accountNumber: "LG005",
    balancePaise: 50000,
    currency: "INR",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  store.transactions.push({
    _id: txId,
    eventId: "CREDIT-CONC",
    accountId,
    amountPaise: 25000,
    type: "credit",
    status: "completed",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const deps = harness.makeMockDeps({ delayInsideTxMs: 25 });

  const [r1, r2] = await Promise.allSettled([
    reverseLedgerTransaction(
      {
        organizationId: orgId,
        userId: userId.toString(),
        transactionId: txId.toString(),
        eventId: "REV-CONC-1",
      },
      deps
    ),
    reverseLedgerTransaction(
      {
        organizationId: orgId,
        userId: userId.toString(),
        transactionId: txId.toString(),
        eventId: "REV-CONC-2",
      },
      deps
    ),
  ]);

  const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
  const rejected = [r1, r2].filter((r) => r.status === "rejected");

  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.ok(rejected[0].reason instanceof LedgerServiceError);
  assert.equal(rejected[0].reason.statusCode, 409);
  assert.equal(store.accounts[0].balancePaise, 25000);
  assert.equal(store.transactions.length, 2);
  assert.equal(harness.locks.size, 0);
});

test("rejects pending, failed, and insufficient-balance credit reversals cleanly", async () => {
  const harness = createInMemoryTenantHarness();
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId();
  const accountId = new Types.ObjectId();
  const pendingTx = new Types.ObjectId();
  const failedTx = new Types.ObjectId();
  const bigCreditTx = new Types.ObjectId();

  const store = harness.getStore(orgId);
  store.accounts.push({
    _id: accountId,
    userId,
    accountNumber: "LG006",
    balancePaise: 5000,
    currency: "INR",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  store.transactions.push(
    {
      _id: pendingTx,
      eventId: "PENDING-1",
      accountId,
      amountPaise: 1000,
      type: "credit",
      status: "pending",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      _id: failedTx,
      eventId: "FAILED-1",
      accountId,
      amountPaise: 1000,
      type: "debit",
      status: "failed",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      _id: bigCreditTx,
      eventId: "BIG-CREDIT",
      accountId,
      amountPaise: 20000,
      type: "credit",
      status: "completed",
      createdAt: new Date(),
      updatedAt: new Date(),
    }
  );

  const deps = harness.makeMockDeps();

  for (const id of [pendingTx, failedTx]) {
    await assert.rejects(
      () =>
        reverseLedgerTransaction(
          {
            organizationId: orgId,
            userId: userId.toString(),
            transactionId: id.toString(),
            eventId: `REV-${id.toString()}`,
          },
          deps
        ),
      (err: unknown) =>
        err instanceof LedgerServiceError &&
        err.statusCode === 409 &&
        err.code === "INELIGIBLE_TRANSACTION"
    );
  }

  await assert.rejects(
    () =>
      reverseLedgerTransaction(
        {
          organizationId: orgId,
          userId: userId.toString(),
          transactionId: bigCreditTx.toString(),
          eventId: "REV-BIG",
        },
        deps
      ),
    (err: unknown) =>
      err instanceof LedgerServiceError &&
      err.statusCode === 409 &&
      err.code === "INSUFFICIENT_BALANCE"
  );

  assert.equal(store.accounts[0].balancePaise, 5000);
  const originalBig = store.transactions.find((t) => t._id.equals(bigCreditTx))!;
  assert.equal(originalBig.status, "completed");
});

test("enforces tenant isolation and authorization BEFORE revealing reversal state", async () => {
  const harness = createInMemoryTenantHarness();
  const orgA = new Types.ObjectId().toString();
  const orgB = new Types.ObjectId().toString();
  const ownerUserId = new Types.ObjectId();
  const otherUserId = new Types.ObjectId();
  const accountId = new Types.ObjectId();
  const txId = new Types.ObjectId();

  const storeA = harness.getStore(orgA);
  storeA.accounts.push({
    _id: accountId,
    userId: ownerUserId,
    accountNumber: "LGA-1",
    balancePaise: 50000,
    currency: "INR",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  storeA.transactions.push({
    _id: txId,
    eventId: "CREDIT-ORG-A",
    accountId,
    amountPaise: 10000,
    type: "credit",
    status: "completed",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const deps = harness.makeMockDeps();

  // Reverse legitimately as ownerUserId first
  await reverseLedgerTransaction(
    {
      organizationId: orgA,
      userId: ownerUserId.toString(),
      transactionId: txId.toString(),
      eventId: "REV-ORG-A",
    },
    deps
  );

  // Another user in same org retrying with the exact reversal eventId must get 404 (not 200 isDuplicate!)
  await assert.rejects(
    () =>
      reverseLedgerTransaction(
        {
          organizationId: orgA,
          userId: otherUserId.toString(),
          transactionId: txId.toString(),
          eventId: "REV-ORG-A",
        },
        deps
      ),
    (err: unknown) =>
      err instanceof LedgerServiceError &&
      err.statusCode === 404 &&
      err.code === "NOT_FOUND"
  );

  // Org B attempting to reverse Org A's transaction must get 404
  await assert.rejects(
    () =>
      reverseLedgerTransaction(
        {
          organizationId: orgB,
          userId: ownerUserId.toString(),
          transactionId: txId.toString(),
          eventId: "REV-ORG-A",
        },
        deps
      ),
    (err: unknown) =>
      err instanceof LedgerServiceError &&
      err.statusCode === 404 &&
      err.code === "NOT_FOUND"
  );
});

test("rejects malformed transactionId/eventId and maps controller status codes cleanly", async () => {
  const harness = createInMemoryTenantHarness();
  const deps = harness.makeMockDeps();

  await assert.rejects(
    () =>
      reverseLedgerTransaction(
        {
          organizationId: new Types.ObjectId().toString(),
          userId: new Types.ObjectId().toString(),
          transactionId: "not-an-object-id",
          eventId: "REV-1",
        },
        deps
      ),
    (err: unknown) =>
      err instanceof LedgerServiceError && err.statusCode === 400
  );

  await assert.rejects(
    () =>
      reverseLedgerTransaction(
        {
          organizationId: new Types.ObjectId().toString(),
          userId: new Types.ObjectId().toString(),
          transactionId: new Types.ObjectId().toString(),
          eventId: "   ",
        },
        deps
      ),
    (err: unknown) =>
      err instanceof LedgerServiceError && err.statusCode === 400
  );

  // Controller tests
  const createRes = () => {
    const state: { statusCode: number; body: unknown } = {
      statusCode: 0,
      body: null,
    };
    const res = {
      status(code: number) {
        state.statusCode = code;
        return this;
      },
      json(payload: unknown) {
        state.body = payload;
        return this;
      },
    } as unknown as Response;
    return { res, state };
  };

  const handler = createReverseTransactionHandler((req) =>
    reverseLedgerTransaction(req, deps)
  );

  // 401 unauthenticated
  {
    const { res, state } = createRes();
    await handler({ body: {} } as Request, res);
    assert.equal(state.statusCode, 401);
  }

  // 400 invalid body
  {
    const { res, state } = createRes();
    await handler(
      {
        user: {
          userId: new Types.ObjectId().toString(),
          organizationId: new Types.ObjectId().toString(),
          role: "owner",
        },
        body: { transactionId: "bad", eventId: "REV-1" },
      } as unknown as Request,
      res
    );
    assert.equal(state.statusCode, 400);
  }

  // 404 missing transaction
  {
    const { res, state } = createRes();
    await handler(
      {
        user: {
          userId: new Types.ObjectId().toString(),
          organizationId: new Types.ObjectId().toString(),
          role: "owner",
        },
        body: {
          transactionId: new Types.ObjectId().toString(),
          eventId: "REV-1",
        },
      } as unknown as Request,
      res
    );
    assert.equal(state.statusCode, 404);
  }
});
