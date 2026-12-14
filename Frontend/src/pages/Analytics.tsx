import { useCallback, useEffect, useState } from "react";
import {
  formatPaiseToInr,
  getAccounts,
  getTransactionSummary,
  type Account,
  type DashboardResponse,
  type TransactionSummaryResponse,
} from "../services/api";
import "../styles/analytics.css";

type AnalyticsProps = {
  statistics?: DashboardResponse["statistics"];
};

const toIsoDate = (date: Date): string => date.toISOString().slice(0, 10);

const Analytics = ({ statistics }: AnalyticsProps) => {
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [summary, setSummary] = useState<TransactionSummaryResponse | null>(
    null
  );
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const loadAnalytics = useCallback(async () => {
    if (startDate && endDate && startDate > endDate) {
      setErrorMessage("Start date cannot be after end date.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setErrorMessage("");
      const [summaryRes, accountsRes] = await Promise.all([
        getTransactionSummary({
          ...(startDate ? { startDate } : {}),
          ...(endDate ? { endDate } : {}),
        }),
        getAccounts(),
      ]);
      setSummary(summaryRes);
      setAccounts(accountsRes.data);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to load analytics."
      );
    } finally {
      setLoading(false);
    }
  }, [endDate, startDate]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const applyLastDays = (days: number) => {
    const end = new Date();
    const start = new Date();
    start.setUTCDate(end.getUTCDate() - (days - 1));
    setStartDate(toIsoDate(start));
    setEndDate(toIsoDate(end));
  };

  const maxDailyPaise = Math.max(
    1,
    ...(summary?.dailySeries.flatMap((d) => [d.creditsPaise, d.debitsPaise]) ?? [
      1,
    ])
  );

  const maxAccountBalance = Math.max(
    1,
    ...accounts.map((acc) => acc.balancePaise)
  );

  return (
    <div className="analytics-page">
      <div className="analytics-header">
        <div>
          <p className="analytics-eyebrow">FINANCIAL & ORGANIZATION INSIGHTS</p>
          <h1>Analytics Overview</h1>
          <p>
            Real-time credits, debits, transaction volume, and account balance
            metrics from the LedgerGuard reporting API.
          </p>
        </div>

        <span className="analytics-live-label">
          <span />
          Live Reporting API
        </span>
      </div>

      <section className="analytics-filter-bar">
        <div className="analytics-filter-inputs">
          <label>
            <span>Start Date</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </label>
          <label>
            <span>End Date</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </label>
        </div>

        <div className="analytics-preset-btns">
          <button type="button" onClick={() => applyLastDays(7)}>
            Last 7 Days
          </button>
          <button type="button" onClick={() => applyLastDays(30)}>
            Last 30 Days
          </button>
          <button
            type="button"
            onClick={() => {
              setStartDate("");
              setEndDate("");
            }}
          >
            All Time
          </button>
        </div>
      </section>

      {errorMessage && (
        <div role="alert" className="analytics-error-banner">
          {errorMessage}
        </div>
      )}

      {loading ? (
        <div className="analytics-empty">
          <p>Loading financial analytics...</p>
        </div>
      ) : !summary ? (
        <div className="analytics-empty">
          <h2>Analytics unavailable</h2>
          <p>Unable to retrieve financial summaries.</p>
        </div>
      ) : (
        <>
          <div className="analytics-stat-grid analytics-stat-grid-4">
            <article className="analytics-stat-card">
              <span className="analytics-stat-icon active">+</span>
              <p>Total Credits</p>
              <h2>{formatPaiseToInr(summary.totalCreditsPaise)}</h2>
              <span className="analytics-stat-caption">
                Settled credit volume
              </span>
            </article>

            <article className="analytics-stat-card">
              <span className="analytics-stat-icon inactive">-</span>
              <p>Total Debits</p>
              <h2>{formatPaiseToInr(summary.totalDebitsPaise)}</h2>
              <span className="analytics-stat-caption">
                Settled debit volume
              </span>
            </article>

            <article className="analytics-stat-card">
              <span className="analytics-stat-icon total">₹</span>
              <p>Net Flow</p>
              <h2>{formatPaiseToInr(summary.netAmountPaise)}</h2>
              <span className="analytics-stat-caption">
                Credits minus debits in period
              </span>
            </article>

            <article className="analytics-stat-card">
              <span className="analytics-stat-icon total">⇄</span>
              <p>Transaction Volume</p>
              <h2>{summary.totalTransactions}</h2>
              <span className="analytics-stat-caption">
                {summary.completedTransactions} completed •{" "}
                {summary.reversedTransactions} reversed •{" "}
                {summary.failedTransactions} failed
              </span>
            </article>
          </div>

          <div className="analytics-chart-grid">
            <section className="analytics-chart-card">
              <div className="analytics-chart-heading">
                <div>
                  <h2>Credits & Debits Over Time</h2>
                  <p>Daily UTC settled ledger inflows and outflows</p>
                </div>
                <span className="analytics-chart-tag">
                  {summary.dailySeries.length} days
                </span>
              </div>

              {summary.dailySeries.length === 0 ? (
                <p className="analytics-no-data">
                  No settled transactions in the selected date range.
                </p>
              ) : (
                <div className="analytics-series-list">
                  {summary.dailySeries.map((day) => (
                    <div key={day.date} className="analytics-series-row">
                      <div className="analytics-series-meta">
                        <strong>{day.date}</strong>
                        <span>{day.transactionCount} tx</span>
                      </div>
                      <div className="analytics-series-bars">
                        <div className="analytics-series-bar-line">
                          <span className="analytics-series-label">Cr</span>
                          <div className="analytics-bar-track">
                            <div
                              className="analytics-bar-fill active-bar"
                              style={{
                                width: `${(day.creditsPaise / maxDailyPaise) * 100}%`,
                              }}
                            />
                          </div>
                          <strong>{formatPaiseToInr(day.creditsPaise)}</strong>
                        </div>
                        <div className="analytics-series-bar-line">
                          <span className="analytics-series-label">Db</span>
                          <div className="analytics-bar-track">
                            <div
                              className="analytics-bar-fill inactive-bar"
                              style={{
                                width: `${(day.debitsPaise / maxDailyPaise) * 100}%`,
                              }}
                            />
                          </div>
                          <strong>{formatPaiseToInr(day.debitsPaise)}</strong>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="analytics-chart-card">
              <div className="analytics-chart-heading">
                <div>
                  <h2>Account Balances</h2>
                  <p>Current balances across accessible organization accounts</p>
                </div>
                <span className="analytics-chart-tag">
                  {accounts.length} accounts
                </span>
              </div>

              {accounts.length === 0 ? (
                <p className="analytics-no-data">
                  No accounts created in this organization yet.
                </p>
              ) : (
                <div className="analytics-bar-chart">
                  {accounts.map((acc) => (
                    <div key={acc._id} className="analytics-bar-item">
                      <div className="analytics-static-bar-heading">
                        <span>
                          {acc.accountNumber} ({acc.status})
                        </span>
                        <strong>{formatPaiseToInr(acc.balancePaise)}</strong>
                      </div>
                      <div className="analytics-bar-track">
                        <div
                          className="analytics-bar-fill active-bar"
                          style={{
                            width: `${(acc.balancePaise / maxAccountBalance) * 100}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {statistics && (
                <div className="analytics-user-footer">
                  <span>Organization Users:</span>
                  <strong>
                    {statistics.totalUsers} total ({statistics.activeUsers}{" "}
                    active, {statistics.inactiveUsers} inactive)
                  </strong>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
};

export default Analytics;
