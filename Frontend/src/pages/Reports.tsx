import { useCallback, useEffect, useState } from "react";
import {
  formatPaiseToInr,
  getAccounts,
  getAccountStatement,
  getAccountSummary,
  getTransactionReport,
  type Account,
  type AccountStatementResponse,
  type AccountSummaryResponse,
  type DashboardResponse,
  type Transaction,
  type TransactionReportResponse,
} from "../services/api";
import "../styles/reports.css";

type ReportsProps = {
  statistics?: DashboardResponse["statistics"];
};

type ReportTab = "statement" | "transactions" | "users";

const escapeCsvCell = (value: unknown): string => {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
};

const downloadCsv = (filename: string, rows: Array<Array<unknown>>): void => {
  const csv = rows.map((row) => row.map(escapeCsvCell).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};

const formatDateTime = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
};

const Reports = ({ statistics }: ReportsProps) => {
  const [activeTab, setActiveTab] = useState<ReportTab>("statement");
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingReport, setLoadingReport] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const [accountSummary, setAccountSummary] =
    useState<AccountSummaryResponse | null>(null);
  const [statement, setStatement] = useState<AccountStatementResponse | null>(
    null
  );
  const [txReport, setTxReport] = useState<TransactionReportResponse | null>(
    null
  );
  const [statementPage, setStatementPage] = useState(1);
  const [reportPage, setReportPage] = useState(1);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        setLoadingAccounts(true);
        const res = await getAccounts();
        if (!isMounted) return;
        setAccounts(res.data);
        if (res.data.length > 0) {
          setSelectedAccountId((prev) => prev || res.data[0]._id);
        }
      } catch (error) {
        if (isMounted) {
          setErrorMessage(
            error instanceof Error ? error.message : "Failed to load accounts."
          );
        }
      } finally {
        if (isMounted) {
          setLoadingAccounts(false);
        }
      }
    };
    void load();
    return () => {
      isMounted = false;
    };
  }, []);

  const loadFinancialData = useCallback(async () => {
    if (activeTab === "users") return;

    if (startDate && endDate && startDate > endDate) {
      setErrorMessage("Start date cannot be after end date.");
      return;
    }

    const dateFilters = {
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
    };

    try {
      setLoadingReport(true);
      setErrorMessage("");

      if (activeTab === "statement") {
        if (!selectedAccountId) {
          setAccountSummary(null);
          setStatement(null);
          return;
        }
        const [summaryRes, statementRes] = await Promise.all([
          getAccountSummary(selectedAccountId, dateFilters),
          getAccountStatement(selectedAccountId, {
            ...dateFilters,
            page: statementPage,
            limit: 50,
          }),
        ]);
        setAccountSummary(summaryRes);
        setStatement(statementRes);
      } else if (activeTab === "transactions") {
        const reportRes = await getTransactionReport({
          ...dateFilters,
          ...(selectedAccountId ? { accountId: selectedAccountId } : {}),
          page: reportPage,
          limit: 20,
        });
        setTxReport(reportRes);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to load report data."
      );
    } finally {
      setLoadingReport(false);
    }
  }, [activeTab, endDate, reportPage, selectedAccountId, startDate, statementPage]);

  useEffect(() => {
    if (!loadingAccounts) {
      void loadFinancialData();
    }
  }, [loadFinancialData, loadingAccounts]);

  const handleExportCsv = () => {
    if (activeTab === "statement" && statement) {
      const periodLabel = `${startDate || "Beginning"} to ${endDate || "Present"}`;
      const rows: Array<Array<unknown>> = [
        ["LedgerGuard Account Statement"],
        ["Account Number", statement.account.accountNumber],
        ["Currency", statement.account.currency],
        ["Period", periodLabel],
        ["Generated At", new Date().toISOString()],
        ["Opening Balance (INR)", (statement.openingBalancePaise / 100).toFixed(2), "Paise", statement.openingBalancePaise],
        ["Total Credits (INR)", (statement.totalCreditsPaise / 100).toFixed(2), "Paise", statement.totalCreditsPaise],
        ["Total Debits (INR)", (statement.totalDebitsPaise / 100).toFixed(2), "Paise", statement.totalDebitsPaise],
        ["Period Closing Balance (INR)", (statement.closingBalancePaise / 100).toFixed(2), "Paise", statement.closingBalancePaise],
        ["Current Account Balance (INR)", (statement.currentBalancePaise / 100).toFixed(2), "Paise", statement.currentBalancePaise],
        [],
        [
          "Date",
          "Event ID",
          "Transaction ID",
          "Type",
          "Status",
          "Amount (INR)",
          "Amount (Paise)",
          "Running Balance (INR)",
          "Running Balance (Paise)",
          "Description",
        ],
        ...statement.transactions.map((tx) => [
          tx.createdAt,
          tx.eventId,
          tx._id,
          tx.type,
          tx.status,
          (tx.amountPaise / 100).toFixed(2),
          tx.amountPaise,
          (tx.runningBalancePaise / 100).toFixed(2),
          tx.runningBalancePaise,
          tx.referenceDetails?.description || "",
        ]),
      ];
      downloadCsv(
        `statement-${statement.account.accountNumber}.csv`,
        rows
      );
      return;
    }

    if (activeTab === "transactions" && txReport) {
      const periodLabel = `${startDate || "Beginning"} to ${endDate || "Present"}`;
      const rows: Array<Array<unknown>> = [
        ["LedgerGuard Transaction Report"],
        ["Period", periodLabel],
        ["Currency", "INR"],
        ["Generated At", new Date().toISOString()],
        [],
        [
          "Date",
          "Transaction ID",
          "Event ID",
          "Account ID",
          "Type",
          "Status",
          "Amount (INR)",
          "Amount (Paise)",
          "Description",
        ],
        ...txReport.transactions.map((tx: Transaction) => [
          tx.createdAt,
          tx._id,
          tx.eventId,
          tx.accountId,
          tx.type,
          tx.status,
          (tx.amountPaise / 100).toFixed(2),
          tx.amountPaise,
          tx.referenceDetails?.description || "",
        ]),
      ];
      downloadCsv("ledgerguard-transaction-report.csv", rows);
      return;
    }

    if (activeTab === "users" && statistics) {
      const { totalUsers, activeUsers, inactiveUsers } = statistics;
      const activePercentage =
        totalUsers > 0 ? (activeUsers / totalUsers) * 100 : 0;
      const inactivePercentage =
        totalUsers > 0 ? (inactiveUsers / totalUsers) * 100 : 0;

      downloadCsv("ledgerguard-user-report.csv", [
        ["LedgerGuard User Report"],
        ["Report Generated", new Date().toISOString()],
        [],
        ["Metric", "Count", "Percentage"],
        ["Total Users", totalUsers, "100%"],
        ["Active Users", activeUsers, `${activePercentage.toFixed(1)}%`],
        ["Inactive Users", inactiveUsers, `${inactivePercentage.toFixed(1)}%`],
      ]);
    }
  };

  const canExport =
    (activeTab === "statement" && Boolean(statement)) ||
    (activeTab === "transactions" && Boolean(txReport)) ||
    (activeTab === "users" && Boolean(statistics));

  return (
    <div className="reports-page">
      <div className="reports-header">
        <div>
          <p className="reports-eyebrow">FINANCIAL & ORGANIZATION REPORTING</p>
          <h1>Reports & Account Statements</h1>
          <p>
            Generate date-filtered account summaries, reconciled statements,
            transaction reports, and CSV exports.
          </p>
        </div>

        <button
          type="button"
          className="reports-export-button"
          onClick={handleExportCsv}
          disabled={!canExport}
        >
          <span>↓</span>
          Export CSV
        </button>
      </div>

      <div className="reports-tabs">
        <button
          type="button"
          className={`reports-tab-btn ${
            activeTab === "statement" ? "active" : ""
          }`}
          onClick={() => setActiveTab("statement")}
        >
          Account Statement & Summary
        </button>
        <button
          type="button"
          className={`reports-tab-btn ${
            activeTab === "transactions" ? "active" : ""
          }`}
          onClick={() => setActiveTab("transactions")}
        >
          Filtered Transaction Report
        </button>
        {statistics && (
          <button
            type="button"
            className={`reports-tab-btn ${
              activeTab === "users" ? "active" : ""
            }`}
            onClick={() => setActiveTab("users")}
          >
            User Summary
          </button>
        )}
      </div>

      {activeTab !== "users" && (
        <section className="reports-filter-bar">
          <div className="reports-filter-field">
            <label htmlFor="report-account">
              {activeTab === "statement" ? "Account (Required)" : "Account (Optional)"}
            </label>
            <select
              id="report-account"
              value={selectedAccountId}
              onChange={(e) => {
                setSelectedAccountId(e.target.value);
                setStatementPage(1);
                setReportPage(1);
              }}
              disabled={loadingAccounts}
            >
              {activeTab === "transactions" && (
                <option value="">All Accessible Accounts</option>
              )}
              {accounts.map((acc) => (
                <option key={acc._id} value={acc._id}>
                  {acc.accountNumber} ({formatPaiseToInr(acc.balancePaise)})
                </option>
              ))}
            </select>
          </div>

          <div className="reports-filter-field">
            <label htmlFor="report-start">Start Date</label>
            <input
              id="report-start"
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setStatementPage(1);
                setReportPage(1);
              }}
            />
          </div>

          <div className="reports-filter-field">
            <label htmlFor="report-end">End Date</label>
            <input
              id="report-end"
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setStatementPage(1);
                setReportPage(1);
              }}
            />
          </div>

          <button
            type="button"
            className="reports-clear-btn"
            onClick={() => {
              setStartDate("");
              setEndDate("");
              setStatementPage(1);
              setReportPage(1);
            }}
          >
            Clear Dates
          </button>
        </section>
      )}

      {errorMessage && (
        <div role="alert" className="reports-error-banner">
          {errorMessage}
        </div>
      )}

      {activeTab === "statement" && (
        <>
          {loadingAccounts || loadingReport ? (
            <div className="reports-empty">
              <p>Loading account summary and statement...</p>
            </div>
          ) : accounts.length === 0 ? (
            <div className="reports-empty">
              <h2>No accounts available</h2>
              <p>Create an account first to generate summaries and statements.</p>
            </div>
          ) : !accountSummary || !statement ? (
            <div className="reports-empty">
              <h2>Select an account</h2>
              <p>Choose an account above to view its summary and statement.</p>
            </div>
          ) : (
            <>
              <div className="reports-summary-grid">
                <article className="reports-summary-card">
                  <span className="reports-icon total">₹</span>
                  <p>Opening Balance</p>
                  <h2>{formatPaiseToInr(statement.openingBalancePaise)}</h2>
                  <span>
                    {statement.openingBalancePaise.toLocaleString("en-IN")} paise
                    before period start
                  </span>
                </article>

                <article className="reports-summary-card">
                  <span className="reports-icon active">+</span>
                  <p>Period Credits</p>
                  <h2>{formatPaiseToInr(statement.totalCreditsPaise)}</h2>
                  <span>
                    {accountSummary.summary.completedCount} completed,{" "}
                    {accountSummary.summary.reversedCount} reversed
                  </span>
                </article>

                <article className="reports-summary-card">
                  <span className="reports-icon inactive">-</span>
                  <p>Period Debits</p>
                  <h2>{formatPaiseToInr(statement.totalDebitsPaise)}</h2>
                  <span>
                    Closing:{" "}
                    {formatPaiseToInr(statement.closingBalancePaise)} (Current:{" "}
                    {formatPaiseToInr(statement.currentBalancePaise)})
                  </span>
                </article>
              </div>

              <section className="reports-card">
                <div className="reports-card-heading">
                  <div>
                    <h2>
                      Statement — {statement.account.accountNumber} (
                      {statement.account.currency})
                    </h2>
                    <p>{statement.accountingRule}</p>
                  </div>
                  <span className="reports-tag">
                    {statement.pagination.total} entries
                  </span>
                </div>

                {statement.transactions.length === 0 ? (
                  <p className="reports-no-rows">
                    No settled transactions in the selected period.
                  </p>
                ) : (
                  <>
                    <div className="reports-table-wrapper">
                      <table className="reports-table">
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Event ID</th>
                            <th>Type</th>
                            <th>Status</th>
                            <th>Amount</th>
                            <th>Running Balance</th>
                            <th>Reference</th>
                          </tr>
                        </thead>
                        <tbody>
                          {statement.transactions.map((tx) => (
                            <tr key={tx._id}>
                              <td>{formatDateTime(tx.createdAt)}</td>
                              <td className="reports-mono">{tx.eventId}</td>
                              <td style={{ textTransform: "capitalize" }}>
                                {tx.type}
                              </td>
                              <td style={{ textTransform: "capitalize" }}>
                                {tx.status}
                              </td>
                              <td>
                                <strong>
                                  {tx.type === "credit" ? "+" : "-"}
                                  {formatPaiseToInr(tx.amountPaise)}
                                </strong>
                              </td>
                              <td>
                                <strong>
                                  {formatPaiseToInr(tx.runningBalancePaise)}
                                </strong>
                              </td>
                              <td>{tx.referenceDetails?.description || "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="reports-pagination">
                      <span>
                        Page {statement.pagination.page} of{" "}
                        {Math.max(statement.pagination.totalPages, 1)}
                      </span>
                      <div className="reports-pagination-btns">
                        <button
                          type="button"
                          disabled={statementPage <= 1}
                          onClick={() =>
                            setStatementPage((p) => Math.max(1, p - 1))
                          }
                        >
                          Previous
                        </button>
                        <button
                          type="button"
                          disabled={
                            statement.pagination.totalPages === 0 ||
                            statementPage >= statement.pagination.totalPages
                          }
                          onClick={() => setStatementPage((p) => p + 1)}
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </section>
            </>
          )}
        </>
      )}

      {activeTab === "transactions" && (
        <section className="reports-card">
          <div className="reports-card-heading">
            <div>
              <h2>Filtered Transaction Report</h2>
              <p>
                Settled transactions scoped to your authorized accounts and
                selected date range.
              </p>
            </div>
            <span className="reports-tag">
              {txReport?.pagination.total ?? 0} total
            </span>
          </div>

          {loadingReport ? (
            <p className="reports-no-rows">Loading transaction report...</p>
          ) : !txReport || txReport.transactions.length === 0 ? (
            <p className="reports-no-rows">
              No transactions matched your report filters.
            </p>
          ) : (
            <>
              <div className="reports-table-wrapper">
                <table className="reports-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Event ID</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Amount</th>
                      <th>Reference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {txReport.transactions.map((tx) => (
                      <tr key={tx._id}>
                        <td>{formatDateTime(tx.createdAt)}</td>
                        <td className="reports-mono">{tx.eventId}</td>
                        <td style={{ textTransform: "capitalize" }}>
                          {tx.type}
                        </td>
                        <td style={{ textTransform: "capitalize" }}>
                          {tx.status}
                        </td>
                        <td>
                          <strong>{formatPaiseToInr(tx.amountPaise)}</strong>
                        </td>
                        <td>{tx.referenceDetails?.description || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="reports-pagination">
                <span>
                  Page {txReport.pagination.page} of{" "}
                  {Math.max(txReport.pagination.totalPages, 1)} (
                  {txReport.pagination.total} records)
                </span>
                <div className="reports-pagination-btns">
                  <button
                    type="button"
                    disabled={reportPage <= 1}
                    onClick={() => setReportPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={
                      txReport.pagination.totalPages === 0 ||
                      reportPage >= txReport.pagination.totalPages
                    }
                    onClick={() => setReportPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {activeTab === "users" && statistics && (
        <>
          <div className="reports-summary-grid">
            <article className="reports-summary-card">
              <span className="reports-icon total">♙</span>
              <p>Total Users</p>
              <h2>{statistics.totalUsers}</h2>
              <span>Registered organization users</span>
            </article>

            <article className="reports-summary-card">
              <span className="reports-icon active">✓</span>
              <p>Active Users</p>
              <h2>{statistics.activeUsers}</h2>
              <span>
                {statistics.totalUsers > 0
                  ? `${((statistics.activeUsers / statistics.totalUsers) * 100).toFixed(1)}%`
                  : "0.0%"}{" "}
                of total users
              </span>
            </article>

            <article className="reports-summary-card">
              <span className="reports-icon inactive">!</span>
              <p>Inactive Users</p>
              <h2>{statistics.inactiveUsers}</h2>
              <span>
                {statistics.totalUsers > 0
                  ? `${((statistics.inactiveUsers / statistics.totalUsers) * 100).toFixed(1)}%`
                  : "0.0%"}{" "}
                of total users
              </span>
            </article>
          </div>
        </>
      )}
    </div>
  );
};

export default Reports;
