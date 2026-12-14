import { test } from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import type { Request, Response } from "express";

process.env.CENTRAL_DB_URI ??= "mongodb://127.0.0.1:27017/ledgerguard_test";
process.env.JWT_SECRET ??= "ledgerguard_test_secret_key_123456789";

const {
  processLedgerTransaction,
  reverseLedgerTransaction,
} = await import("../src/services/ledgerService.js");
const {
  sanitizeAuditMetadata,
  getAuditLogs,
} = await import("../src/services/auditLogService.js");
const { createGetAuditLogsHandler } = await import(
  "../src/controllers/auditLogController.js"
);
const { default: auditLogRoutes } = await import(
  "../src/routes/auditLogRoutes.js"
);
const { auditLogSchema } = await import("../src/models/AuditLog.js");

interface AuditRecord {
  _id: Types.ObjectId;
  organizationId: string;
  userId: string;
  action: string;
  targetType: "account" | "transaction";
  targetId: string;
  description: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

const createAuditLedgerHarness = (options?: { failAuditOnWrite?: boolean }) => {
  const accounts = new Map<string, Array<{
    _id: Types.ObjectId;
    userId: Types.ObjectId;
    accountNumber: string;
    balancePaise: number;
    currency: string;
    status: "active" | "blocked" | "closed";
  }>>();
  const transactions = new Map<string, Array<{
    _id: Types.ObjectId;
    eventId: string;
    accountId: Types.ObjectId;
    amountPaise: number;
    type: "credit" | "debit";
    status: "pending" | "completed" | "failed" | "reversed";
    reversalOf?: Types.ObjectId;
    reversedBy?: Types.ObjectId;
    referenceDetails?: Record<string, unknown>;
    createdAt: Date;
  }>>();
  const audits = new Map<string, AuditRecord[]>();
  const locks = new Map<string, string>();
  const dbMap = new Map<string, object>();

  const getList = <T>(map: Map<string, T[]>, orgId: string): T[] => {
    let arr = map.get(orgId);
    if (!arr) {
      arr = [];
      map.set(orgId, arr);
    }
    return arr;
  };

  const getDb = (orgId: string) => {
    let db = dbMap.get(orgId);
    if (!db) {
      db = {
        startSession: async () => ({
          withTransaction: async (fn: () => Promise<void>) => {
            const accSnap = getList(accounts, orgId).map((x) => ({ ...x }));
            const txSnap = getList(transactions, orgId).map((x) => ({ ...x }));
            const audSnap = getList(audits, orgId).map((x) => ({ ...x }));
            try {
              await fn();
            } catch (err) {
              accounts.set(orgId, accSnap);
              transactions.set(orgId, txSnap);
              audits.set(orgId, audSnap);
              throw err;
            }
          },
          endSession: async () => {},
        }),
      };
      dbMap.set(orgId, db);
    }
    return db;
  };

  const deps = {
    getTenantAccountModel: async (orgId: string) => {
      const list = getList(accounts, orgId);
      const db = getDb(orgId);
      return {
        db,
        init: async () => {},
        findOne: (q: { _id?: Types.ObjectId; userId?: Types.ObjectId }) => ({
          session: async () => {
            const found = list.find(
              (a) =>
                (!q._id || a._id.equals(q._id)) &&
                (!q.userId || a.userId.equals(q.userId))
            );
            return found ? { ...found, toObject: () => ({ ...found }) } : null;
          },
        }),
        findById: (id: Types.ObjectId) => ({
          session: () => ({
            select: () => ({
              lean: async () => list.find((a) => a._id.equals(id)) ?? null,
            }),
          }),
        }),
        findOneAndUpdate: async (
          filter: {
            _id: Types.ObjectId;
            status: string;
            balancePaise: { $gte?: number; $lte?: number };
          },
          update: { $inc: { balancePaise: number } }
        ) => {
          const found = list.find(
            (a) =>
              a._id.equals(filter._id) &&
              a.status === filter.status &&
              (filter.balancePaise.$gte === undefined ||
                a.balancePaise >= filter.balancePaise.$gte) &&
              (filter.balancePaise.$lte === undefined ||
                a.balancePaise <= filter.balancePaise.$lte)
          );
          if (!found) return null;
          found.balancePaise += update.$inc.balancePaise;
          return { ...found, toObject: () => ({ ...found }) };
        },
      };
    },
    getTenantTransactionModel: async (orgId: string) => {
      const list = getList(transactions, orgId);
      const db = getDb(orgId);

      const wrapTx = (doc: (typeof list)[number]) => {
        const wrapper = {
          ...doc,
          toObject: () => ({ ...wrapper }),
          async save() {
            const idx = list.findIndex((t) => t._id.equals(wrapper._id));
            if (idx === -1) {
              list.push({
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
              });
            } else {
              list[idx] = {
                ...list[idx],
                status: wrapper.status,
                reversedBy: wrapper.reversedBy,
              };
            }
          },
        };
        return wrapper;
      };

      class MockTx {
        _id: Types.ObjectId;
        eventId: string;
        accountId: Types.ObjectId;
        amountPaise: number;
        type: "credit" | "debit";
        status: "pending" | "completed" | "failed" | "reversed";
        reversalOf?: Types.ObjectId;
        reversedBy?: Types.ObjectId;
        referenceDetails?: Record<string, unknown>;
        createdAt = new Date();

        constructor(data: Partial<(typeof list)[number]>) {
          this._id = new Types.ObjectId();
          this.eventId = data.eventId!;
          this.accountId = data.accountId!;
          this.amountPaise = data.amountPaise!;
          this.type = data.type!;
          this.status = data.status ?? "completed";
          this.reversalOf = data.reversalOf;
          this.referenceDetails = data.referenceDetails;
        }
        toObject() {
          return { ...this };
        }
        async save() {
          return wrapTx(this).save();
        }
        static db = db;
        static init = async () => {};
        static findById = (id: string) => ({
          session: async () => {
            const f = list.find((t) => t._id.toString() === id);
            return f ? wrapTx(f) : null;
          },
        });
        static findOne = (q: {
          eventId?: string;
          reversalOf?: Types.ObjectId;
        }) => {
          const findMatch = () =>
            list.find(
              (t) =>
                (q.eventId === undefined || t.eventId === q.eventId) &&
                (q.reversalOf === undefined ||
                  t.reversalOf?.toString() === q.reversalOf.toString())
            );
          return {
            select: () => ({
              lean: async () => findMatch() ?? null,
            }),
            session: async () => {
              const f = findMatch();
              return f ? wrapTx(f) : null;
            },
          };
        };
      }
      return MockTx;
    },
    getTenantAuditLogModel: async (orgId: string) => {
      const list = getList(audits, orgId);
      const db = getDb(orgId);
      return {
        db,
        init: async () => {},
        create: async (docs: Array<Omit<AuditRecord, "_id" | "createdAt">>) => {
          if (options?.failAuditOnWrite) {
            throw new Error("Simulated audit storage failure");
          }
          const items = Array.isArray(docs) ? docs : [docs];
          for (const d of items) {
            list.push({
              ...d,
              _id: new Types.ObjectId(),
              createdAt: new Date(Date.now() + list.length),
            });
          }
          return items;
        },
        find: (query: Record<string, unknown>) => {
          const matches = list.filter((row) => {
            if (query.organizationId && row.organizationId !== query.organizationId)
              return false;
            if (query.action && row.action !== query.action) return false;
            if (query.targetType && row.targetType !== query.targetType)
              return false;
            if (query.targetId && row.targetId !== query.targetId) return false;
            if (query.userId && row.userId !== query.userId) return false;
            if (query.createdAt && typeof query.createdAt === "object") {
              const range = query.createdAt as { $gte?: Date; $lte?: Date };
              if (range.$gte && row.createdAt < range.$gte) return false;
              if (range.$lte && row.createdAt > range.$lte) return false;
            }
            return true;
          });
          return {
            sort: () => ({
              skip: (n: number) => ({
                limit: (l: number) => ({
                  lean: async () =>
                    [...matches]
                      .sort(
                        (a, b) =>
                          b.createdAt.getTime() - a.createdAt.getTime()
                      )
                      .slice(n, n + l),
                }),
              }),
            }),
          };
        },
        countDocuments: async (query: Record<string, unknown>) =>
          list.filter((row) => {
            if (query.organizationId && row.organizationId !== query.organizationId)
              return false;
            if (query.action && row.action !== query.action) return false;
            if (query.targetType && row.targetType !== query.targetType)
              return false;
            if (query.targetId && row.targetId !== query.targetId) return false;
            if (query.userId && row.userId !== query.userId) return false;
            if (query.createdAt && typeof query.createdAt === "object") {
              const range = query.createdAt as { $gte?: Date; $lte?: Date };
              if (range.$gte && row.createdAt < range.$gte) return false;
              if (range.$lte && row.createdAt > range.$lte) return false;
            }
            return true;
          }).length,
      };
    },
    acquireLock: async (key: string) => {
      if (locks.has(key)) return null;
      const token = new Types.ObjectId().toString();
      locks.set(key, token);
      return { key, token };
    },
    releaseLock: async (lock: { key: string; token: string }) => {
      if (locks.get(lock.key) === lock.token) {
        locks.delete(lock.key);
        return true;
      }
      return false;
    },
  };

  return {
    accounts,
    transactions,
    audits,
    getList,
    deps: deps as unknown as Parameters<typeof processLedgerTransaction>[1] &
      Parameters<typeof getAuditLogs>[1],
  };
};

test("credit, debit, and reversal each emit exactly one audit record, and duplicates emit none", async () => {
  const harness = createAuditLedgerHarness();
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId();
  const accountId = new Types.ObjectId();

  harness.getList(harness.accounts, orgId).push({
    _id: accountId,
    userId,
    accountNumber: "LG-AUD-1",
    balancePaise: 0,
    currency: "INR",
    status: "active",
  });

  // Credit
  const creditRes = await processLedgerTransaction(
    {
      organizationId: orgId,
      accountId: accountId.toString(),
      userId: userId.toString(),
      eventId: "CR-1",
      amountPaise: 50000,
      type: "credit",
    },
    harness.deps
  );
  assert.equal(creditRes.isDuplicate, false);

  // Duplicate credit
  const dupCreditRes = await processLedgerTransaction(
    {
      organizationId: orgId,
      accountId: accountId.toString(),
      userId: userId.toString(),
      eventId: "CR-1",
      amountPaise: 50000,
      type: "credit",
    },
    harness.deps
  );
  assert.equal(dupCreditRes.isDuplicate, true);

  // Debit
  const debitRes = await processLedgerTransaction(
    {
      organizationId: orgId,
      accountId: accountId.toString(),
      userId: userId.toString(),
      eventId: "DB-1",
      amountPaise: 15000,
      type: "debit",
    },
    harness.deps
  );
  assert.equal(debitRes.isDuplicate, false);

  // Reversal of debit
  const revRes = await reverseLedgerTransaction(
    {
      organizationId: orgId,
      userId: userId.toString(),
      transactionId: debitRes.transaction!._id.toString(),
      eventId: "REV-DB-1",
    },
    harness.deps
  );
  assert.equal(revRes.isDuplicate, false);

  // Duplicate reversal
  const dupRevRes = await reverseLedgerTransaction(
    {
      organizationId: orgId,
      userId: userId.toString(),
      transactionId: debitRes.transaction!._id.toString(),
      eventId: "REV-DB-1",
    },
    harness.deps
  );
  assert.equal(dupRevRes.isDuplicate, true);

  const orgAudits = harness.getList(harness.audits, orgId);
  assert.equal(orgAudits.length, 3);
  assert.deepEqual(
    orgAudits.map((a) => a.action),
    ["MONEY_CREDITED", "MONEY_DEBITED", "TRANSACTION_REVERSED"]
  );
  assert.equal(orgAudits[0].userId, userId.toString());
  assert.equal(orgAudits[0].organizationId, orgId);
});

test("audit write failure rolls back financial mutation in the same transaction", async () => {
  const harness = createAuditLedgerHarness({ failAuditOnWrite: true });
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId();
  const accountId = new Types.ObjectId();

  harness.getList(harness.accounts, orgId).push({
    _id: accountId,
    userId,
    accountNumber: "LG-ROLLBACK",
    balancePaise: 10000,
    currency: "INR",
    status: "active",
  });

  await assert.rejects(
    () =>
      processLedgerTransaction(
        {
          organizationId: orgId,
          accountId: accountId.toString(),
          userId: userId.toString(),
          eventId: "CR-FAIL-AUDIT",
          amountPaise: 25000,
          type: "credit",
        },
        harness.deps
      ),
    /Simulated audit storage failure/
  );

  // Balance and transactions must be rolled back!
  assert.equal(harness.getList(harness.accounts, orgId)[0].balancePaise, 10000);
  assert.equal(harness.getList(harness.transactions, orgId).length, 0);
  assert.equal(harness.getList(harness.audits, orgId).length, 0);
});

test("sanitizeAuditMetadata strips sensitive secrets/tokens recursively", () => {
  const cleaned = sanitizeAuditMetadata({
    accountId: "acc1",
    amountPaise: 5000,
    password: "secret",
    passwordHash: "$2b$10$...",
    jwt: "eyJhbGci...",
    accessToken: "tok",
    privateKey: "-----BEGIN",
    authorization: "Bearer xyz",
    nested: {
      secretKey: "nope",
      currency: "INR",
    },
  });

  assert.deepEqual(cleaned, {
    accountId: "acc1",
    amountPaise: 5000,
    nested: {
      currency: "INR",
    },
  });
});

test("audit-log controller enforces role policy, tenant scope, and filter validation, and exposes no mutation routes", async () => {
  const harness = createAuditLedgerHarness();
  const orgA = new Types.ObjectId().toString();
  const orgB = new Types.ObjectId().toString();
  const userA = new Types.ObjectId();

  harness.getList(harness.audits, orgA).push({
    _id: new Types.ObjectId(),
    organizationId: orgA,
    userId: userA.toString(),
    action: "MONEY_CREDITED",
    targetType: "transaction",
    targetId: new Types.ObjectId().toString(),
    description: "Org A credit",
    metadata: { amountPaise: 1000 },
    createdAt: new Date("2026-12-10T10:00:00Z"),
  });

  harness.getList(harness.audits, orgB).push({
    _id: new Types.ObjectId(),
    organizationId: orgB,
    userId: new Types.ObjectId().toString(),
    action: "ACCOUNT_CREATED",
    targetType: "account",
    targetId: new Types.ObjectId().toString(),
    description: "Org B account",
    metadata: {},
    createdAt: new Date("2026-12-10T11:00:00Z"),
  });

  const handler = createGetAuditLogsHandler((filters) =>
    getAuditLogs(filters, {
      getTenantAuditLogModel: harness.deps.getTenantAuditLogModel,
      findUsersByIds: async () => [
        { _id: userA, name: "Alice Owner", email: "alice@companya.com" },
      ],
    })
  );

  const createRes = () => {
    const state: { statusCode: number; body: Record<string, unknown> | null } = {
      statusCode: 0,
      body: null,
    };
    const res = {
      status(code: number) {
        state.statusCode = code;
        return this;
      },
      json(payload: Record<string, unknown>) {
        state.body = payload;
        return this;
      },
    } as unknown as Response;
    return { res, state };
  };

  // Member denied
  {
    const { res, state } = createRes();
    await handler(
      {
        user: { userId: userA.toString(), organizationId: orgA, role: "member" },
        query: {},
      } as unknown as Request,
      res
    );
    assert.equal(state.statusCode, 403);
  }

  // Company B cannot query Company A even by passing query.organizationId=orgA
  {
    const { res, state } = createRes();
    await handler(
      {
        user: {
          userId: new Types.ObjectId().toString(),
          organizationId: orgB,
          role: "owner",
        },
        query: { organizationId: orgA },
      } as unknown as Request,
      res
    );
    assert.equal(state.statusCode, 200);
    const data = state.body?.data as Array<{ organizationId: string }>;
    assert.equal(data.length, 1);
    assert.equal(data[0].organizationId, orgB);
  }

  // Owner in Company A gets enriched user and pagination
  {
    const { res, state } = createRes();
    await handler(
      {
        user: { userId: userA.toString(), organizationId: orgA, role: "admin" },
        query: { action: "MONEY_CREDITED", page: "1", limit: "10" },
      } as unknown as Request,
      res
    );
    assert.equal(state.statusCode, 200);
    const data = state.body?.data as Array<{
      action: string;
      user: { name: string; email: string } | null;
    }>;
    assert.equal(data.length, 1);
    assert.equal(data[0].action, "MONEY_CREDITED");
    assert.equal(data[0].user?.name, "Alice Owner");
  }

  // Invalid date range, invalid action, invalid limit rejected with 400
  for (const badQuery of [
    { startDate: "2026-12-12", endDate: "2026-12-01" },
    { startDate: "not-a-date" },
    { action: "DROP_TABLE" },
    { limit: "500" },
    { page: "0" },
  ]) {
    const { res, state } = createRes();
    await handler(
      {
        user: { userId: userA.toString(), organizationId: orgA, role: "owner" },
        query: badQuery,
      } as unknown as Request,
      res
    );
    assert.equal(state.statusCode, 400);
  }

  // Route exposes only GET /
  const routes = auditLogRoutes.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route!.path,
      methods: Object.keys((layer.route as unknown as { methods: Record<string, boolean> }).methods),
    }));
  assert.deepEqual(routes, [{ path: "/", methods: ["get"] }]);

  // Schema fields are immutable
  assert.equal(auditLogSchema.path("action").options.immutable, true);
  assert.equal(auditLogSchema.path("organizationId").options.immutable, true);
  assert.equal(auditLogSchema.path("metadata").options.immutable, true);
});
