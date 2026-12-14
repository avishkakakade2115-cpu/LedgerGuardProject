import { useCallback, useEffect, useMemo, useState } from "react";
import {
  formatPaiseToInr,
  getAuditLogs,
  type AuditAction,
  type AuditLogItem,
  type AuditTargetType,
  type PaginationMeta,
} from "../services/api";
import "../styles/activityLogs.css";

const formatDateTime = (iso?: string): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
};

const formatMetadataSummary = (metadata: Record<string, unknown>): string => {
  const parts: string[] = [];
  if (typeof metadata.accountNumber === "string") {
    parts.push(`Account: ${metadata.accountNumber}`);
  }
  if (typeof metadata.amountPaise === "number") {
    parts.push(`Amount: ${formatPaiseToInr(metadata.amountPaise)}`);
  }
  if (typeof metadata.eventId === "string") {
    parts.push(`Event: ${metadata.eventId}`);
  }
  if (typeof metadata.reversalType === "string") {
    parts.push(`Entry: ${metadata.reversalType}`);
  }
  return parts.length > 0 ? parts.join(" • ") : "—";
};

const ActivityLogs = () => {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState<"" | AuditAction>("");
  const [targetTypeFilter, setTargetTypeFilter] = useState<
    "" | AuditTargetType
  >("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(1);

  const loadLogs = useCallback(async () => {
    if (startDate && endDate && startDate > endDate) {
      setErrorMessage("Start date cannot be after end date.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setErrorMessage("");
      const res = await getAuditLogs({
        page,
        limit: 20,
        ...(actionFilter ? { action: actionFilter } : {}),
        ...(targetTypeFilter ? { targetType: targetTypeFilter } : {}),
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
      });
      setLogs(res.data);
      setPagination(res.pagination);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to load audit logs."
      );
    } finally {
      setLoading(false);
    }
  }, [actionFilter, endDate, page, startDate, targetTypeFilter]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const visibleLogs = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return logs;

    return logs.filter((log) =>
      [
        log.user?.name || "",
        log.user?.email || "",
        log.userId,
        log.action,
        log.targetType,
        log.targetId,
        log.description,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }, [logs, search]);

  const accountEventsOnPage = logs.filter(
    (log) => log.targetType === "account"
  ).length;
  const transactionEventsOnPage = logs.filter(
    (log) => log.targetType === "transaction"
  ).length;

  return (
    <div className="activity-page">
      <div className="activity-header">
        <div>
          <p className="activity-eyebrow">SECURITY & AUDIT TRAIL</p>
          <h1>Activity Logs</h1>
          <p>
            Immutable organization-scoped audit records for accounts and ledger
            mutations (owner and admin access).
          </p>
        </div>

        <span className="activity-live-badge">Live Audit API</span>
      </div>

      <div className="activity-stat-grid">
        <article className="activity-stat-card">
          <span className="activity-stat-icon total">▤</span>
          <p>Matching Audit Events</p>
          <h2>{pagination.total}</h2>
          <span>Total records matching active filters</span>
        </article>

        <article className="activity-stat-card">
          <span className="activity-stat-icon success">◈</span>
          <p>Account Events (Page)</p>
          <h2>{accountEventsOnPage}</h2>
          <span>Account lifecycle entries on current page</span>
        </article>

        <article className="activity-stat-card">
          <span className="activity-stat-icon total">⇄</span>
          <p>Transaction Events (Page)</p>
          <h2>{transactionEventsOnPage}</h2>
          <span>Credits, debits, and reversals on current page</span>
        </article>
      </div>

      <section className="activity-table-card">
        <div className="activity-table-heading">
          <div>
            <h2>Organization Audit Events</h2>
            <p>
              Sorted newest first. Search filters the currently loaded page of
              authorized records.
            </p>
          </div>
          <span className="activity-record-count">
            {visibleLogs.length} shown / {pagination.total} total
          </span>
        </div>

        <div className="activity-filters-extended">
          <input
            type="search"
            placeholder="Search current page (user, action, target ID, description)..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search loaded audit logs"
          />

          <select
            value={actionFilter}
            onChange={(event) => {
              setActionFilter(event.target.value as "" | AuditAction);
              setPage(1);
            }}
            aria-label="Filter by audit action"
          >
            <option value="">All Actions</option>
            <option value="ACCOUNT_CREATED">ACCOUNT_CREATED</option>
            <option value="MONEY_CREDITED">MONEY_CREDITED</option>
            <option value="MONEY_DEBITED">MONEY_DEBITED</option>
            <option value="TRANSACTION_REVERSED">TRANSACTION_REVERSED</option>
          </select>

          <select
            value={targetTypeFilter}
            onChange={(event) => {
              setTargetTypeFilter(event.target.value as "" | AuditTargetType);
              setPage(1);
            }}
            aria-label="Filter by target type"
          >
            <option value="">All Targets</option>
            <option value="account">Account</option>
            <option value="transaction">Transaction</option>
          </select>

          <input
            type="date"
            aria-label="Start date"
            value={startDate}
            onChange={(event) => {
              setStartDate(event.target.value);
              setPage(1);
            }}
          />

          <input
            type="date"
            aria-label="End date"
            value={endDate}
            onChange={(event) => {
              setEndDate(event.target.value);
              setPage(1);
            }}
          />
        </div>

        {errorMessage && (
          <div role="alert" className="activity-error-banner">
            {errorMessage}
          </div>
        )}

        <div className="activity-table-wrapper">
          <table className="activity-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Action</th>
                <th>Target</th>
                <th>Description & Details</th>
                <th>Date & Time</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="activity-empty">
                    Loading audit logs...
                  </td>
                </tr>
              ) : visibleLogs.length > 0 ? (
                visibleLogs.map((log) => (
                  <tr key={log._id}>
                    <td>
                      <div className="activity-user">
                        <strong>{log.user?.name || log.userId}</strong>
                        <span>{log.user?.email || "Organization User"}</span>
                      </div>
                    </td>
                    <td>
                      <span className="activity-action-badge">
                        {log.action}
                      </span>
                    </td>
                    <td>
                      <div className="activity-user">
                        <strong style={{ textTransform: "capitalize" }}>
                          {log.targetType}
                        </strong>
                        <span className="activity-mono">{log.targetId}</span>
                      </div>
                    </td>
                    <td>
                      <div className="activity-user">
                        <strong>{log.description}</strong>
                        <span>{formatMetadataSummary(log.metadata)}</span>
                      </div>
                    </td>
                    <td>{formatDateTime(log.createdAt)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="activity-empty">
                    No audit records match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="activity-table-footer activity-pagination-bar">
          <span>
            Page {pagination.page} of {Math.max(pagination.totalPages, 1)} (
            {pagination.total} records)
          </span>
          <div className="activity-pagination-actions">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={
                loading ||
                pagination.totalPages === 0 ||
                page >= pagination.totalPages
              }
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

export default ActivityLogs;
