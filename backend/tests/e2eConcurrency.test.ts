import { test } from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";

process.env.CENTRAL_DB_URI ??= "mongodb://127.0.0.1:27017/ledgerguard_test";
process.env.JWT_SECRET ??= "ledgerguard_test_secret_key_123456789";

const {
  processLedgerTransaction,
  reverseLedgerTransaction,
} = await import("../src/services/ledgerService.js");
const {
  getAccountSummary,
  getAccountStatement,
  assertAccountAccess,
} = await import("../src/services/reportService.js");
const { getAuditLogs } = await import("../src/services/auditLogService.js");

interface AccountRecord {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  accountNumber: string;
  balancePaise: number;
  currency: string;
  status: "active" | "blocked" | "closed";
  createdAt: Date;
  updatedAt: Date;
}

interface TxRecord {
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
  updatedAt: Date;
}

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

/**
 * Serialized per-org transactional harness simulating MongoDB document write locks,
 * unique indexes (eventId, sparse reversalOf), and Redis distributed locks.
 */
const createConcurrentE2EHarness = () => {
  const accountsByOrg = new Map<string, AccountRecord[]>();
  const txByOrg = new Map<string, TxRecord[]>();
  const auditsByOrg = new Map<string, AuditRecord[]>();
  const locks = new Map<string, string>();
  const orgMutex = new Map<string, Promise<void>>();

  const getList = <T>(map: Map<string, T[]>, orgId: string): T[] => {
    let arr = map.get(orgId);
    if (!arr) {
      arr = [];
      map.set(orgId, arr);
    }
    return arr;
  };

  const withOrgWriteLock = async <T>(
    orgId: string,
    fn: () => Promise<T>
  ): Promise<T> => {
    const prev = orgMutex.get(orgId) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    orgMutex.set(orgId, prev.then(() => next));
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  };

  const dbMap = new Map<string, object>();
  const getDb = (orgId: string) => {
    let db = dbMap.get(orgId);
    if (!db) {
      db = {
        startSession: async () => ({
          withTransaction: async (fn: () => Promise<void>) =>
            withOrgWriteLock(orgId, async () => {
              const accList = getList(accountsByOrg, orgId);
              const txList = getList(txByOrg, orgId);
              const audList = getList(auditsByOrg, orgId);
              const accSnap = accList.map((a) => ({ ...a }));
              const txSnap = txList.map((t) => ({ ...t }));
              const audSnap = audList.map((a) => ({ ...a }));
              try {
                await fn();
              } catch (err) {
                accountsByOrg.set(orgId, accSnap);
                txByOrg.set(orgId, txSnap);
                auditsByOrg.set(orgId, audSnap);
                throw err;
              }
            }),
          endSession: async () => {},
        }),
      };
      dbMap.set(orgId, db);
    }
    return db;
  };

  const matchTx = (row: TxRecord, query: Record<string, unknown>): boolean => {
    if (query.accountId instanceof Types.ObjectId) {
      if (!row.accountId.equals(query.accountId)) return false;
    }
    if (query.status !== undefined) {
      if (typeof query.status === "string" && row.status !== query.status)
        return false;
      if (
        typeof query.status === "object" &&
        query.status !== null &&
        "$in" in query.status
      ) {
        if (!(query.status as { $in: string[] }).$in.includes(row.status))
          return false;
      }
    }
    if (query.createdAt && typeof query.createdAt === "object") {
      const r = query.createdAt as { $gte?: Date; $lte?: Date; $lt?: Date };
      if (r.$gte && row.createdAt < r.$gte) return false;
      if (r.$lte && row.createdAt > r.$lte) return false;
      if (r.$lt && row.createdAt >= r.$lt) return false;
    }
    return true;
  };

  const deps = {
    getTenantAccountModel: async (orgId: string) => {
      const db = getDb(orgId);
      return {
        db,
        init: async () => {},
        findById: (id: string | Types.ObjectId) => {
          const list = getList(accountsByOrg, orgId);
          const idStr = id.toString();
          const find = () => list.find((a) => a._id.toString() === idStr) ?? null;
          return {
            select: () => ({ lean: async () => find() }),
            session: () => ({ select: () => ({ lean: async () => find() }) }),
            lean: async () => find(),
          };
        },
        findOne: (q: { _id?: Types.ObjectId; userId?: Types.ObjectId }) => ({
          session: async () => {
            const list = getList(accountsByOrg, orgId);
            const found = list.find(
              (a) =>
                (!q._id || a._id.equals(q._id)) &&
                (!q.userId || a.userId.equals(q.userId))
            );
            return found ? { ...found, toObject: () => ({ ...found }) } : null;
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
          const list = getList(accountsByOrg, orgId);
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
          found.updatedAt = new Date();
          return { ...found, toObject: () => ({ ...found }) };
        },
      };
    },
    getTenantTransactionModel: async (orgId: string) => {
      const db = getDb(orgId);
      const wrapTx = (doc: TxRecord) => {
        const wrapper = {
          ...doc,
          toObject: () => ({ ...wrapper }),
          async save() {
            const list = getList(txByOrg, orgId);
            const idx = list.findIndex((t) => t._id.equals(wrapper._id));
            if (idx === -1) {
              if (list.some((t) => t.eventId === wrapper.eventId)) {
                const e = new Error("E11000 duplicate eventId") as Error & {
                  code: number;
                };
                e.code = 11000;
                throw e;
              }
              if (
                wrapper.reversalOf &&
                list.some(
                  (t) =>
                    t.reversalOf?.toString() === wrapper.reversalOf?.toString()
                )
              ) {
                const e = new Error("E11000 duplicate reversalOf") as Error & {
                  code: number;
                };
                e.code = 11000;
                throw e;
              }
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
                updatedAt: wrapper.updatedAt,
              });
            } else {
              list[idx] = {
                ...list[idx],
                status: wrapper.status,
                reversedBy: wrapper.reversedBy,
                updatedAt: new Date(),
              };
            }
          },
        };
        return wrapper;
      };

      class MockTx {
        _id = new Types.ObjectId();
        eventId: string;
        accountId: Types.ObjectId;
        amountPaise: number;
        type: "credit" | "debit";
        status: "pending" | "completed" | "failed" | "reversed";
        reversalOf?: Types.ObjectId;
        reversedBy?: Types.ObjectId;
        referenceDetails?: Record<string, unknown>;
        createdAt = new Date();
        updatedAt = new Date();

        constructor(data: Partial<TxRecord>) {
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
            const list = getList(txByOrg, orgId);
            const f = list.find((t) => t._id.toString() === id);
            return f ? wrapTx(f) : null;
          },
        });
        static findOne = (q: {
          eventId?: string;
          reversalOf?: Types.ObjectId;
        }) => {
          const match = () => {
            const list = getList(txByOrg, orgId);
            return list.find(
              (t) =>
                (q.eventId === undefined || t.eventId === q.eventId) &&
                (q.reversalOf === undefined ||
                  t.reversalOf?.toString() === q.reversalOf.toString())
            );
          };
          return {
            select: () => ({ lean: async () => match() ?? null }),
            session: async () => {
              const f = match();
              return f ? wrapTx(f) : null;
            },
          };
        };
        static find = (q: Record<string, unknown>) => {
          const list = getList(txByOrg, orgId).filter((r) => matchTx(r, q));
          return {
            sort: (spec: Record<string, 1 | -1>) => {
              const dir = spec.createdAt ?? 1;
              const sorted = [...list].sort((a, b) => {
                const diff = a.createdAt.getTime() - b.createdAt.getTime();
                return diff !== 0
                  ? diff * dir
                  : a._id.toString().localeCompare(b._id.toString()) * dir;
              });
              return {
                skip: (n: number) => ({
                  limit: (l: number) => ({
                    lean: async () => sorted.slice(n, n + l),
                  }),
                }),
              };
            },
          };
        };
        static aggregate = async (pipeline: Array<Record<string, unknown>>) => {
          let rows = getList(txByOrg, orgId);
          for (const stage of pipeline) {
            if ("$match" in stage) {
              rows = rows.filter((r) =>
                matchTx(r, stage.$match as Record<string, unknown>)
              );
            } else if ("$group" in stage) {
              const spec = stage.$group as Record<string, unknown>;
              const out: Record<string, unknown> = { _id: null };
              for (const [k] of Object.entries(spec)) {
                if (k === "_id") continue;
                if (k === "totalCreditsPaise") {
                  out[k] = rows
                    .filter(
                      (r) =>
                        ["completed", "reversed"].includes(r.status) &&
                        r.type === "credit"
                    )
                    .reduce((s, r) => s + r.amountPaise, 0);
                } else if (k === "totalDebitsPaise") {
                  out[k] = rows
                    .filter(
                      (r) =>
                        ["completed", "reversed"].includes(r.status) &&
                        r.type === "debit"
                    )
                    .reduce((s, r) => s + r.amountPaise, 0);
                } else if (k === "settledCount") {
                  out[k] = rows.filter((r) =>
                    ["completed", "reversed"].includes(r.status)
                  ).length;
                } else if (k === "completedCount") {
                  out[k] = rows.filter((r) => r.status === "completed").length;
                } else if (k === "reversedCount") {
                  out[k] = rows.filter((r) => r.status === "reversed").length;
                } else if (k === "failedCount") {
                  out[k] = rows.filter((r) => r.status === "failed").length;
                } else if (k === "pendingCount") {
                  out[k] = rows.filter((r) => r.status === "pending").length;
                } else if (k === "totalCount") {
                  out[k] = rows.length;
                } else if (k === "netPaise") {
                  out[k] = rows.reduce(
                    (s, r) =>
                      s + (r.type === "credit" ? r.amountPaise : -r.amountPaise),
                    0
                  );
                }
              }
              return [out];
            }
          }
          return [];
        };
      }
      return MockTx;
    },
    getTenantAuditLogModel: async (orgId: string) => {
      const db = getDb(orgId);
      return {
        db,
        init: async () => {},
        create: async (docs: Array<Omit<AuditRecord, "_id" | "createdAt">>) => {
          const list = getList(auditsByOrg, orgId);
          for (const d of docs) {
            list.push({
              ...d,
              _id: new Types.ObjectId(),
              createdAt: new Date(),
            });
          }
          return docs;
        },
        find: (q: Record<string, unknown>) => {
          const list = getList(auditsByOrg, orgId).filter(
            (r) => !q.organizationId || r.organizationId === q.organizationId
          );
          return {
            sort: () => ({
              skip: (n: number) => ({
                limit: (l: number) => ({
                  lean: async () => list.slice(n, n + l),
                }),
              }),
            }),
          };
        },
        countDocuments: async (q: Record<string, unknown>) =>
          getList(auditsByOrg, orgId).filter(
            (r) => !q.organizationId || r.organizationId === q.organizationId
          ).length,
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
    getList,
    accountsByOrg,
    txByOrg,
    auditsByOrg,
    locks,
    deps: deps as unknown as Parameters<typeof processLedgerTransaction>[1] &
      Parameters<typeof getAccountSummary>[3] &
      Parameters<typeof getAuditLogs>[1],
  };
};

test("concurrent debits on limited balance allow only one to succeed and never go negative", async () => {
  const h = createConcurrentE2EHarness();
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId();
  const accId = new Types.ObjectId();

  h.getList(h.accountsByOrg, orgId).push({
    _id: accId,
    userId,
    accountNumber: "LG-CONC-DEB",
    balancePaise: 10000,
    currency: "INR",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const [d1, d2] = await Promise.allSettled([
    processLedgerTransaction(
      {
        organizationId: orgId,
        accountId: accId.toString(),
        userId: userId.toString(),
        eventId: "DEB-CONC-1",
        amountPaise: 8000,
        type: "debit",
      },
      h.deps
    ),
    processLedgerTransaction(
      {
        organizationId: orgId,
        accountId: accId.toString(),
        userId: userId.toString(),
        eventId: "DEB-CONC-2",
        amountPaise: 8000,
        type: "debit",
      },
      h.deps
    ),
  ]);

  const succeeded = [d1, d2].filter((r) => r.status === "fulfilled");
  const failed = [d1, d2].filter((r) => r.status === "rejected");

  assert.equal(succeeded.length, 1);
  assert.equal(failed.length, 1);
  assert.equal(h.getList(h.accountsByOrg, orgId)[0].balancePaise, 2000);
  assert.equal(h.getList(h.txByOrg, orgId).length, 1);
  assert.equal(h.getList(h.auditsByOrg, orgId).length, 1);
});

test("parallel requests with identical eventId result in at most one mutation and one audit log", async () => {
  const h = createConcurrentE2EHarness();
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId();
  const accId = new Types.ObjectId();

  h.getList(h.accountsByOrg, orgId).push({
    _id: accId,
    userId,
    accountNumber: "LG-IDEMP",
    balancePaise: 0,
    currency: "INR",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const results = await Promise.allSettled(
    Array.from({ length: 5 }, () =>
      processLedgerTransaction(
        {
          organizationId: orgId,
          accountId: accId.toString(),
          userId: userId.toString(),
          eventId: "SAME-EVT-1",
          amountPaise: 25000,
          type: "credit",
        },
        h.deps
      )
    )
  );

  const fulfilled = results.filter((r) => r.status === "fulfilled");
  assert.ok(fulfilled.length >= 1);
  assert.equal(h.getList(h.accountsByOrg, orgId)[0].balancePaise, 25000);
  assert.equal(h.getList(h.txByOrg, orgId).length, 1);
  assert.equal(h.getList(h.auditsByOrg, orgId).length, 1);
});

test("simultaneous credits and debits reconcile final balance with statement and summary", async () => {
  const h = createConcurrentE2EHarness();
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId();
  const accId = new Types.ObjectId();

  h.getList(h.accountsByOrg, orgId).push({
    _id: accId,
    userId,
    accountNumber: "LG-MIX",
    balancePaise: 50000,
    currency: "INR",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  await Promise.all([
    processLedgerTransaction(
      {
        organizationId: orgId,
        accountId: accId.toString(),
        userId: userId.toString(),
        eventId: "MIX-C1",
        amountPaise: 10000,
        type: "credit",
      },
      h.deps
    ),
    processLedgerTransaction(
      {
        organizationId: orgId,
        accountId: accId.toString(),
        userId: userId.toString(),
        eventId: "MIX-D1",
        amountPaise: 15000,
        type: "debit",
      },
      h.deps
    ),
    processLedgerTransaction(
      {
        organizationId: orgId,
        accountId: accId.toString(),
        userId: userId.toString(),
        eventId: "MIX-C2",
        amountPaise: 20000,
        type: "credit",
      },
      h.deps
    ),
  ]);

  // 50000 initial + 10000 - 15000 + 20000 = 65000
  assert.equal(h.getList(h.accountsByOrg, orgId)[0].balancePaise, 65000);
  const summary = await getAccountSummary(orgId, accId.toString(), {}, h.deps);
  assert.equal(summary.summary.totalCreditsPaise, 30000);
  assert.equal(summary.summary.totalDebitsPaise, 15000);
  assert.equal(summary.summary.netAmountPaise, 15000);
});

test("end-to-end two-organization workflow: Acme Technologies vs Beta Solutions isolation", async () => {
  const h = createConcurrentE2EHarness();
  const orgAcme = new Types.ObjectId().toString();
  const orgBeta = new Types.ObjectId().toString();
  const acmeOwner = new Types.ObjectId();
  const betaOwner = new Types.ObjectId();
  const acmeAcc = new Types.ObjectId();
  const betaAcc = new Types.ObjectId();

  h.getList(h.accountsByOrg, orgAcme).push({
    _id: acmeAcc,
    userId: acmeOwner,
    accountNumber: "ACME-001",
    balancePaise: 0,
    currency: "INR",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  h.getList(h.accountsByOrg, orgBeta).push({
    _id: betaAcc,
    userId: betaOwner,
    accountNumber: "BETA-001",
    balancePaise: 0,
    currency: "INR",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  // Concurrent operations across both organizations
  const [acmeCredit] = await Promise.all([
    processLedgerTransaction(
      {
        organizationId: orgAcme,
        accountId: acmeAcc.toString(),
        userId: acmeOwner.toString(),
        eventId: "ACME-CR-1",
        amountPaise: 100000,
        type: "credit",
      },
      h.deps
    ),
    processLedgerTransaction(
      {
        organizationId: orgBeta,
        accountId: betaAcc.toString(),
        userId: betaOwner.toString(),
        eventId: "BETA-CR-1",
        amountPaise: 40000,
        type: "credit",
      },
      h.deps
    ),
  ]);

  await processLedgerTransaction(
    {
      organizationId: orgAcme,
      accountId: acmeAcc.toString(),
      userId: acmeOwner.toString(),
      eventId: "ACME-DB-1",
      amountPaise: 25000,
      type: "debit",
    },
    h.deps
  );

  // Reverse Acme's initial credit? No, balance is 75000 < 100000, so reverse Acme's 25000 debit!
  // Let's reverse Acme's 100000 credit only after verifying insufficient balance, or reverse debit:
  // Actually let's reverse ACME-CR-1 when balance is 75000 -> rejected, then reverse ACME-DB-1 -> succeeds!
  await assert.rejects(() =>
    reverseLedgerTransaction(
      {
        organizationId: orgAcme,
        userId: acmeOwner.toString(),
        transactionId: acmeCredit.transaction!._id.toString(),
        eventId: "ACME-REV-FAIL",
      },
      h.deps
    )
  );

  const acmeDebitTx = h
    .getList(h.txByOrg, orgAcme)
    .find((t) => t.eventId === "ACME-DB-1")!;

  await reverseLedgerTransaction(
    {
      organizationId: orgAcme,
      userId: acmeOwner.toString(),
      transactionId: acmeDebitTx._id.toString(),
      eventId: "ACME-REV-DB-1",
    },
    h.deps
  );

  // Acme balance should be back to 100000; Beta untouched at 40000.
  assert.equal(h.getList(h.accountsByOrg, orgAcme)[0].balancePaise, 100000);
  assert.equal(h.getList(h.accountsByOrg, orgBeta)[0].balancePaise, 40000);

  // Reconcile Acme statement
  const acmeStatement = await getAccountStatement(
    orgAcme,
    acmeAcc.toString(),
    {},
    h.deps
  );
  assert.equal(acmeStatement.openingBalancePaise, 0);
  assert.equal(acmeStatement.closingBalancePaise, 100000);
  assert.equal(acmeStatement.currentBalancePaise, 100000);
  assert.equal(acmeStatement.transactions.length, 3);

  // Audit log isolation
  const betaAudits = await getAuditLogs(
    { organizationId: orgBeta, page: 1, limit: 20 },
    {
      getTenantAuditLogModel: h.deps.getTenantAuditLogModel,
      findUsersByIds: async () => [],
    }
  );
  assert.equal(betaAudits.records.length, 1);
  assert.equal(betaAudits.records[0].organizationId, orgBeta);

  // Cross-tenant account access denied
  await assert.rejects(() =>
    assertAccountAccess(orgBeta, acmeAcc.toString(), betaOwner.toString(), "owner", h.deps)
  );
});
