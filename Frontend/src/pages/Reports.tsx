import type { DashboardResponse } from "../services/api";
import "../styles/reports.css";

type ReportsProps = {
  statistics?: DashboardResponse["statistics"];
};

const Reports = ({ statistics }: ReportsProps) => {
  if (!statistics) {
    return (
      <div className="reports-page">
        <div className="reports-empty">
          <h2>Report data unavailable</h2>
          <p>User statistics could not be retrieved from the dashboard API.</p>
        </div>
      </div>
    );
  }

  const { totalUsers, activeUsers, inactiveUsers } = statistics;

  const activePercentage =
    totalUsers > 0 ? (activeUsers / totalUsers) * 100 : 0;

  const inactivePercentage =
    totalUsers > 0 ? (inactiveUsers / totalUsers) * 100 : 0;

  const exportCsv = () => {
    const rows = [
      ["LedgerGuard User Report"],
      ["Report Generated", new Date().toLocaleString()],
      [],
      ["Metric", "Count", "Percentage"],
      ["Total Users", totalUsers, "100%"],
      ["Active Users", activeUsers, `${activePercentage.toFixed(1)}%`],
      ["Inactive Users", inactiveUsers, `${inactivePercentage.toFixed(1)}%`],
    ];

    const csv = rows
      .map((row) =>
        row
          .map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`)
          .join(","),
      )
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "ledgerguard-user-report.csv";
    link.click();

    URL.revokeObjectURL(url);
  };

  return (
    <div className="reports-page">
      <div className="reports-header">
        <div>
          <p className="reports-eyebrow">ORGANIZATION REPORTING</p>
          <h1>Reports Overview</h1>
          <p>Review organization statistics and generate user reports.</p>
        </div>

        <button className="reports-export-button" onClick={exportCsv}>
          <span>↓</span>
          Export CSV
        </button>
      </div>

      <div className="reports-summary-grid">
        <article className="reports-summary-card">
          <span className="reports-icon total">♙</span>
          <p>Total Users</p>
          <h2>{totalUsers}</h2>
          <span>Registered organization users</span>
        </article>

        <article className="reports-summary-card">
          <span className="reports-icon active">✓</span>
          <p>Active Users</p>
          <h2>{activeUsers}</h2>
          <span>{activePercentage.toFixed(1)}% of total users</span>
        </article>

        <article className="reports-summary-card">
          <span className="reports-icon inactive">!</span>
          <p>Inactive Users</p>
          <h2>{inactiveUsers}</h2>
          <span>{inactivePercentage.toFixed(1)}% of total users</span>
        </article>
      </div>

      <div className="reports-content-grid">
        <section className="reports-card">
          <div className="reports-card-heading">
            <div>
              <h2>User Distribution</h2>
              <p>Current active and inactive user distribution</p>
            </div>
            <span className="reports-tag">User Report</span>
          </div>

          <div className="reports-distribution">
            <div className="reports-distribution-item">
              <div className="reports-distribution-heading">
                <span>
                  <i className="reports-dot active-dot" />
                  Active Users
                </span>
                <strong>{activeUsers}</strong>
              </div>
              <div className="reports-progress-track">
                <div
                  className="reports-progress-fill active-fill"
                  style={{ width: `${activePercentage}%` }}
                />
              </div>
              <span className="reports-percentage">
                {activePercentage.toFixed(1)}%
              </span>
            </div>

            <div className="reports-distribution-item">
              <div className="reports-distribution-heading">
                <span>
                  <i className="reports-dot inactive-dot" />
                  Inactive Users
                </span>
                <strong>{inactiveUsers}</strong>
              </div>
              <div className="reports-progress-track">
                <div
                  className="reports-progress-fill inactive-fill"
                  style={{ width: `${inactivePercentage}%` }}
                />
              </div>
              <span className="reports-percentage">
                {inactivePercentage.toFixed(1)}%
              </span>
            </div>
          </div>
        </section>

        <section className="reports-card reports-details-card">
          <div className="reports-card-heading">
            <div>
              <h2>Report Details</h2>
              <p>Available report information</p>
            </div>
          </div>

          <div className="reports-detail-row">
            <span>Report Type</span>
            <strong>User Summary</strong>
          </div>
          <div className="reports-detail-row">
            <span>Data Source</span>
            <strong>Dashboard API</strong>
          </div>
          <div className="reports-detail-row">
            <span>Total Records</span>
            <strong>{totalUsers} users</strong>
          </div>
          <div className="reports-detail-row">
            <span>Export Format</span>
            <strong>CSV</strong>
          </div>
        </section>
      </div>

      <div className="reports-information">
        <span>i</span>
        <p>
          This report uses current dashboard statistics. Historical trends,
          date-based reports, and activity reports are not yet available
          through the backend API.
        </p>
      </div>
    </div>
  );
};

export default Reports;
