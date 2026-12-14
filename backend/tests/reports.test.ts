import { test } from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import type { Request, Response } from "express";

process.env.CENTRAL_DB_URI ??= "mongodb://127.0.0.1:27017/ledgerguard_test";
process.env.JWT_SECRET ??= "ledgerguard_test_secret_key_123456789";

const {
  assertAccountAccess,
  getAccountSummary,
  getTransactionSummary,
  getFilteredTransactions,
  getAccountStatement,
  ReportServiceError,
} = await import("../src/services/reportService.js");
const { createReportHandlers } = await import(
  "../src/controllers/reportController.js"
);

interface AccountRow {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  accountNumber: string;
  balancePaise: number;
  currency: string;
  status: "active" | "blocked" | "closed";
}

interface TxRow {
  _id: Types.ObjectId;
  eventId: string;
  accountId: Types.ObjectId;
  amountPaise: number;
  type: "credit" | "debit";
  status: "pending" | "completed" | "failed" | "reversed";
  reversalOf?: Types.ObjectId;
  reversedBy?: Types.ObjectId;
  createdAt: Date;
}

const createReportHarness = () => {
  const accountsByOrg = new Map<string, AccountRow[]>();
  const txByOrg = new Map<string, TxRow[]>();

  const getAccounts = (orgId: string) => {
    let arr = accountsByOrg.get(orgId);
    if (!arr) {
      arr = [];
      accountsByOrg.set(orgId, arr);
    }
    return arr;
  };

  const getTxs = (orgId: string) => {
    let arr = txByOrg.get(orgId);
    if (!arr) {
      arr = [];
      txByOrg.set(orgId, arr);
    }
    return arr;
  };

  const matchTx = (row: TxRow, query: Record<string, unknown>): boolean => {
    if (query.accountId !== undefined) {
      if (query.accountId instanceof Types.ObjectId) {
        if (!row.accountId.equals(query.accountId)) return false;
      } else if (
        typeof query.accountId === "object" &&
        query.accountId !== null &&
        "$in" in query.accountId
      ) {
        const list = (query.accountId as { $in: Types.ObjectId[] }).$in;
        if (!list.some((id) => row.accountId.equals(id))) return false;
      }
    }
    if (query.type !== undefined && row.type !== query.type) return false;
    if (query.status !== undefined) {
      if (typeof query.status === "string") {
        if (row.status !== query.status) return false;
      } else if (
        typeof query.status === "object" &&
        query.status !== null &&
        "$in" in query.status
      ) {
        const list = (query.status as { $in: string[] }).$in;
        if (!list.includes(row.status)) return false;
      }
    }
    if (query.createdAt && typeof query.createdAt === "object") {
      const range = query.createdAt as {
        $gte?: Date;
        $lte?: Date;
        $lt?: Date;
      };
      if (range.$gte && row.createdAt < range.$gte) return false;
      if (range.$lte && row.createdAt > range.$lte) return false;
      if (range.$lt && row.createdAt >= range.$lt) return false;
    }
    return true;
  };

  const sortRows = (rows: TxRow[], sortSpec: Record<string, 1 | -1>) => {
    const dir = sortSpec.createdAt ?? 1;
    return [...rows].sort((a, b) => {
      const diff = a.createdAt.getTime() - b.createdAt.getTime();
      if (diff !== 0) return diff * dir;
      return a._id.toString().localeCompare(b._id.toString()) * dir;
    });
  };

  const evalExpr = (row: TxRow, expr: unknown): unknown => {
    if (typeof expr === "string" && expr.startsWith("$")) {
      const field = expr.slice(1) as keyof TxRow;
      return row[field];
    }
    if (typeof expr !== "object" || expr === null) return expr;
    const obj = expr as Record<string, unknown>;
    if ("$eq" in obj) {
      const [a, b] = obj.$eq as [unknown, unknown];
      return evalExpr(row, a) === evalExpr(row, b);
    }
    if ("$in" in obj) {
      const [a, b] = obj.$in as [unknown, unknown[]];
      return b.includes(evalExpr(row, a));
    }
    if ("$and" in obj) {
      return (obj.$and as unknown[]).every((sub) => Boolean(evalExpr(row, sub)));
    }
    if ("$cond" in obj) {
      const [cond, tVal, fVal] = obj.$cond as [unknown, unknown, unknown];
      return evalExpr(row, cond) ? evalExpr(row, tVal) : evalExpr(row, fVal);
    }
    if ("$multiply" in obj) {
      const [a, b] = obj.$multiply as [unknown, unknown];
      return Number(evalExpr(row, a)) * Number(evalExpr(row, b));
    }
    if ("$dateToString" in obj) {
      const spec = obj.$dateToString as { date: string };
      const d = evalExpr(row, spec.date) as Date;
      return d.toISOString().slice(0, 10);
    }
    return expr;
  };

  const runPipeline = (initialRows: TxRow[], pipeline: Array<Record<string, unknown>>) => {
    let rows = [...initialRows];
    let grouped: Array<Record<string, unknown>> | null = null;

    for (const stage of pipeline) {
      if ("$match" in stage) {
        rows = rows.filter((r) =>
          matchTx(r, stage.$match as Record<string, unknown>)
        );
      } else if ("$sort" in stage) {
        rows = sortRows(rows, stage.$sort as Record<string, 1 | -1>);
      } else if ("$limit" in stage) {
        rows = rows.slice(0, Number(stage.$limit));
      } else if ("$group" in stage) {
        const spec = stage.$group as Record<string, unknown>;
        const buckets = new Map<string, TxRow[]>();
        for (const r of rows) {
          const keyVal =
            spec._id === null ? "null" : String(evalExpr(r, spec._id));
          const b = buckets.get(keyVal) ?? [];
          b.push(r);
          buckets.set(keyVal, b);
        }
        grouped = [];
        for (const [keyVal, bucket] of buckets.entries()) {
          const out: Record<string, unknown> = {
            _id: spec._id === null ? null : keyVal,
          };
          for (const [field, op] of Object.entries(spec)) {
            if (field === "_id") continue;
            const opObj = op as { $sum?: unknown };
            if (opObj.$sum !== undefined) {
              out[field] = bucket.reduce(
                (acc, r) => acc + Number(evalExpr(r, opObj.$sum)),
                0
              );
            }
          }
          grouped.push(out);
        }
      } else if ("$facet" in stage) {
        const facetSpec = stage.$facet as Record<
          string,
          Array<Record<string, unknown>>
        >;
        const out: Record<string, unknown> = {};
        for (const [key, subPipeline] of Object.entries(facetSpec)) {
          out[key] = runPipeline(rows, subPipeline);
        }
        return [out];
      }
    }

    if (grouped) {
      const sortStage = pipeline.find((s) => "$sort" in s) as
        | { $sort: Record<string, 1 | -1> }
        | undefined;
      if (sortStage && "_id" in sortStage.$sort) {
        const dir = sortStage.$sort._id;
        grouped.sort((a, b) =>
          String(a._id).localeCompare(String(b._id)) * dir
        );
      }
      return grouped;
    }

    return rows;
  };

  const deps = {
    getTenantAccountModel: async (orgId: string) => {
      const list = getAccounts(orgId);
      return {
        findById: (id: string) => ({
          select: () => ({
            lean: async () =>
              list.find((a) => a._id.toString() === id) ?? null,
          }),
          lean: async () => list.find((a) => a._id.toString() === id) ?? null,
        }),
        find: (q: { userId?: Types.ObjectId }) => ({
          select: () => ({
            lean: async () =>
              list.filter(
                (a) => !q.userId || a.userId.equals(q.userId)
              ),
          }),
        }),
      };
    },
    getTenantTransactionModel: async (orgId: string) => {
      const list = getTxs(orgId);
      return {
        aggregate: async (pipeline: Array<Record<string, unknown>>) =>
          runPipeline(list, pipeline),
        find: (query: Record<string, unknown>) => {
          const matched = list.filter((r) => matchTx(r, query));
          return {
            sort: (sortSpec: Record<string, 1 | -1>) => {
              const sorted = sortRows(matched, sortSpec);
              return {
                skip: (n: number) => ({
                  limit: (l: number) => ({
                    lean: async () => sorted.slice(n, n + l),
                  }),
                }),
              };
            },
          };
        },
        countDocuments: async (query: Record<string, unknown>) =>
          list.filter((r) => matchTx(r, query)).length,
      };
    },
  };

  return {
    getAccounts,
    getTxs,
    deps: deps as unknown as Parameters<typeof getAccountSummary>[3],
  };
};

test("account summary reconciles credits, debits, and reversed+compensating entries", async () => {
  const harness = createReportHarness();
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId();
  const accountId = new Types.ObjectId();
  const origCreditId = new Types.ObjectId();

  // Net balance = +50000 (C1) - 50000 (R1) + 30000 (C2) - 12000 (D1) = 18000
  harness.getAccounts(orgId).push({
    _id: accountId,
    userId,
    accountNumber: "LG-RPT-1",
    balancePaise: 18000,
    currency: "INR",
    status: "active",
  });

  harness.getTxs(orgId).push(
    {
      _id: origCreditId,
      eventId: "C1",
      accountId,
      amountPaise: 50000,
      type: "credit",
      status: "reversed",
      createdAt: new Date("2026-12-01T10:00:00Z"),
    },
    {
      _id: new Types.ObjectId(),
      eventId: "R1",
      accountId,
      amountPaise: 50000,
      type: "debit",
      status: "completed",
      reversalOf: origCreditId,
      createdAt: new Date("2026-12-02T10:00:00Z"),
    },
    {
      _id: new Types.ObjectId(),
      eventId: "C2",
      accountId,
      amountPaise: 30000,
      type: "credit",
      status: "completed",
      createdAt: new Date("2026-12-03T10:00:00Z"),
    },
    {
      _id: new Types.ObjectId(),
      eventId: "D1",
      accountId,
      amountPaise: 12000,
      type: "debit",
      status: "completed",
      createdAt: new Date("2026-12-04T10:00:00Z"),
    },
    {
      _id: new Types.ObjectId(),
      eventId: "F1",
      accountId,
      amountPaise: 99999,
      type: "debit",
      status: "failed",
      createdAt: new Date("2026-12-04T11:00:00Z"),
    }
  );

  const summary = await getAccountSummary(orgId, accountId.toString(), {}, harness.deps);

  assert.equal(summary.summary.totalCreditsPaise, 80000);
  assert.equal(summary.summary.totalDebitsPaise, 62000);
  assert.equal(summary.summary.netAmountPaise, 18000);
  assert.equal(summary.summary.netAmountPaise, summary.account.balancePaise);
  assert.equal(summary.summary.transactionCount, 4);
  assert.equal(summary.summary.completedCount, 3);
  assert.equal(summary.summary.reversedCount, 1);
  assert.equal(summary.summary.failedCount, 1);
});

test("historical account statement computes exact opening, closing, and per-row running balances", async () => {
  const harness = createReportHarness();
  const orgId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId();
  const accountId = new Types.ObjectId();

  // Current balance is 70000, including a Dec 10 credit outside the Dec 02..Dec 05 range.
  harness.getAccounts(orgId).push({
    _id: accountId,
    userId,
    accountNumber: "LG-STMT-1",
    balancePaise: 70000,
    currency: "INR",
    status: "active",
  });

  harness.getTxs(orgId).push(
    {
      _id: new Types.ObjectId(),
      eventId: "PRE-1",
      accountId,
      amountPaise: 50000,
      type: "credit",
      status: "completed",
      createdAt: new Date("2026-12-01T09:00:00Z"),
    },
    {
      _id: new Types.ObjectId(),
      eventId: "IN-1",
      accountId,
      amountPaise: 20000,
      type: "credit",
      status: "completed",
      createdAt: new Date("2026-12-02T09:00:00Z"),
    },
    {
      _id: new Types.ObjectId(),
      eventId: "IN-2",
      accountId,
      amountPaise: 15000,
      type: "debit",
      status: "completed",
      createdAt: new Date("2026-12-03T09:00:00Z"),
    },
    {
      _id: new Types.ObjectId(),
      eventId: "IN-3",
      accountId,
      amountPaise: 5000,
      type: "debit",
      status: "completed",
      createdAt: new Date("2026-12-05T15:00:00Z"),
    },
    {
      _id: new Types.ObjectId(),
      eventId: "POST-1",
      accountId,
      amountPaise: 20000,
      type: "credit",
      status: "completed",
      createdAt: new Date("2026-12-10T09:00:00Z"),
    }
  );

  // Page 1 (limit 2) of historical range Dec 02..Dec 05
  const stmtPage1 = await getAccountStatement(
    orgId,
    accountId.toString(),
    {
      dateRange: {
        startDate: new Date("2026-12-02T00:00:00.000Z"),
        endDate: new Date("2026-12-05T23:59:59.999Z"),
      },
      page: 1,
      limit: 2,
    },
    harness.deps
  );

  assert.equal(stmtPage1.openingBalancePaise, 50000);
  assert.equal(stmtPage1.totalCreditsPaise, 20000);
  assert.equal(stmtPage1.totalDebitsPaise, 20000);
  assert.equal(stmtPage1.netChangePaise, 0);
  assert.equal(stmtPage1.closingBalancePaise, 50000);
  assert.equal(stmtPage1.currentBalancePaise, 70000);
  assert.equal(stmtPage1.transactions.length, 2);
  assert.equal(stmtPage1.transactions[0].eventId, "IN-1");
  assert.equal(stmtPage1.transactions[0].runningBalancePaise, 70000);
  assert.equal(stmtPage1.transactions[1].eventId, "IN-2");
  assert.equal(stmtPage1.transactions[1].runningBalancePaise, 55000);

  // Page 2 continues running balance seamlessly from 55000 -> 50000
  const stmtPage2 = await getAccountStatement(
    orgId,
    accountId.toString(),
    {
      dateRange: {
        startDate: new Date("2026-12-02T00:00:00.000Z"),
        endDate: new Date("2026-12-05T23:59:59.999Z"),
      },
      page: 2,
      limit: 2,
    },
    harness.deps
  );

  assert.equal(stmtPage2.transactions.length, 1);
  assert.equal(stmtPage2.transactions[0].eventId, "IN-3");
  assert.equal(stmtPage2.transactions[0].runningBalancePaise, 50000);
  assert.equal(stmtPage2.closingBalancePaise, 50000);
});

test("enforces member vs admin authorization, cross-tenant denial, pagination, and date validation", async () => {
  const harness = createReportHarness();
  const orgA = new Types.ObjectId().toString();
  const orgB = new Types.ObjectId().toString();
  const member1 = new Types.ObjectId();
  const member2 = new Types.ObjectId();
  const acc1 = new Types.ObjectId();
  const acc2 = new Types.ObjectId();

  harness.getAccounts(orgA).push(
    {
      _id: acc1,
      userId: member1,
      accountNumber: "A-1",
      balancePaise: 10000,
      currency: "INR",
      status: "active",
    },
    {
      _id: acc2,
      userId: member2,
      accountNumber: "A-2",
      balancePaise: 20000,
      currency: "INR",
      status: "active",
    }
  );

  harness.getTxs(orgA).push(
    {
      _id: new Types.ObjectId(),
      eventId: "M1-1",
      accountId: acc1,
      amountPaise: 10000,
      type: "credit",
      status: "completed",
      createdAt: new Date("2026-12-01T10:00:00Z"),
    },
    {
      _id: new Types.ObjectId(),
      eventId: "M2-1",
      accountId: acc2,
      amountPaise: 20000,
      type: "credit",
      status: "completed",
      createdAt: new Date("2026-12-01T11:00:00Z"),
    }
  );

  // Member 1 can access acc1, denied acc2
  await assertAccountAccess(orgA, acc1.toString(), member1.toString(), "member", harness.deps);
  await assert.rejects(
    () =>
      assertAccountAccess(orgA, acc2.toString(), member1.toString(), "member", harness.deps),
    (e: unknown) => e instanceof ReportServiceError && e.statusCode === 404
  );

  // Cross-tenant access from orgB denied
  await assert.rejects(
    () =>
      assertAccountAccess(orgB, acc1.toString(), member1.toString(), "owner", harness.deps),
    (e: unknown) => e instanceof ReportServiceError && e.statusCode === 404
  );

  // Owner sees all orgA in transaction summary + dailySeries
  const ownerSummary = await getTransactionSummary(orgA, {}, harness.deps);
  assert.equal(ownerSummary.totalCreditsPaise, 30000);
  assert.equal(ownerSummary.dailySeries.length, 1);
  assert.equal(ownerSummary.dailySeries[0].creditsPaise, 30000);

  // Member 1 sees only acc1
  const memberSummary = await getTransactionSummary(
    orgA,
    { userId: member1.toString() },
    harness.deps
  );
  assert.equal(memberSummary.totalCreditsPaise, 10000);

  // Filtered transactions pagination
  const page1 = await getFilteredTransactions(
    orgA,
    { page: 1, limit: 1 },
    harness.deps
  );
  assert.equal(page1.records.length, 1);
  assert.equal(page1.records[0].eventId, "M2-1");
  assert.equal(page1.pagination.total, 2);
  assert.equal(page1.pagination.totalPages, 2);

  // Controller invalid date range returns 400
  const handlers = createReportHandlers({
    assertAccountAccess: (o, a, u, r) => assertAccountAccess(o, a, u, r, harness.deps),
    getAccountSummary: (o, a, d) => getAccountSummary(o, a, d, harness.deps),
    getTransactionSummary: (o, opts) => getTransactionSummary(o, opts, harness.deps),
    getFilteredTransactions: (o, opts) => getFilteredTransactions(o, opts, harness.deps),
    getAccountStatement: (o, a, opts) => getAccountStatement(o, a, opts, harness.deps),
  });

  const createRes = () => {
    const state: { statusCode: number; body: unknown } = { statusCode: 0, body: null };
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

  {
    const { res, state } = createRes();
    await handlers.transactionReport(
      {
        user: { userId: member1.toString(), organizationId: orgA, role: "owner" },
        query: { startDate: "2026-12-10", endDate: "2026-12-01" },
      } as unknown as Request,
      res
    );
    assert.equal(state.statusCode, 400);
  }
});
