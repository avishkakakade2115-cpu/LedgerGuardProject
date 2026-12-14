import { useCallback, useEffect, useMemo, useState } from "react";
import {
  creditAccount,
  debitAccount,
  formatPaiseToInr,
  getAccounts,
  getAccountTransactions,
  getTransactionById,
  getTransactions,
  reverseTransaction,
  type Account,
  type PaginationMeta,
  type Transaction,
  type TransactionStatus,
  type TransactionType,
} from "../services/api";
import "../styles/ledger.css";

type LedgerProps = {
  currentUserId: string;
  initialAccountId?: string;
};

const createUniqueEventId = (prefix: "EVT" | "REV"): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

/**
 * Strictly parses a rupee string (up to 2 decimal places) into integer paise
 * without floating-point rounding drift.
 */
const parseRupeesToPaise = (raw: string): number | null => {
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  const [wholePart = "0", fracPart = ""] = trimmed.split(".");
  const paddedFrac = (fracPart + "00").slice(0, 2);
  const whole = Number(wholePart);
  const frac = Number(paddedFrac);
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(frac)) {
    return null;
  }
  const paise = whole * 100 + frac;
  if (!Number.isSafeInteger(paise) || paise <= 0) {
    return null;
  }
  return paise;
};

const formatDate = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
};

const Ledger = ({ currentUserId, initialAccountId }: LedgerProps) => {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(true);

  // Credit / Debit form state
  const [selectedAccountId, setSelectedAccountId] = useState(
    initialAccountId || ""
  );
  const [opType, setOpType] = useState<TransactionType>("credit");
  const [amountRupees, setAmountRupees] = useState("");
  const [description, setDescription] = useState("");
  const [eventId, setEventId] = useState(() => createUniqueEventId("EVT"));
  const [confirmMutationOpen, setConfirmMutationOpen] = useState(false);
  const [submittingMutation, setSubmittingMutation] = useState(false);
  const [mutationFeedback, setMutationFeedback] = useState<{
    kind: "success" | "info" | "error";
    text: string;
  } | null>(null);

  // Transaction history & filters
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 0,
  });
  const [txLoading, setTxLoading] = useState(true);
  const [txError, setTxError] = useState("");
  const [filterAccountId, setFilterAccountId] = useState(
    initialAccountId || ""
  );
  const [filterType, setFilterType] = useState<"" | TransactionType>("");
  const [filterStatus, setFilterStatus] = useState<"" | TransactionStatus>("");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [page, setPage] = useState(1);

  // Detail modal
  const [detailTx, setDetailTx] = useState<Transaction | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Reversal modal
  const [reversalTarget, setReversalTarget] = useState<Transaction | null>(
    null
  );
  const [reversalEventId, setReversalEventId] = useState("");
  const [reversalReason, setReversalReason] = useState("");
  const [submittingReversal, setSubmittingReversal] = useState(false);
  const [reversalFeedback, setReversalFeedback] = useState<{
    kind: "success" | "info" | "error";
    text: string;
  } | null>(null);

  const ownActiveAccounts = useMemo(
    () =>
      accounts.filter(
        (acc) => acc.userId === currentUserId && acc.status === "active"
      ),
    [accounts, currentUserId]
  );

  const ownActiveAccountIds = useMemo(
    () => new Set(ownActiveAccounts.map((acc) => acc._id)),
    [ownActiveAccounts]
  );

  const accountNumberMap = useMemo(
    () => new Map(accounts.map((acc) => [acc._id, acc.accountNumber])),
    [accounts]
  );

  const loadAccounts = useCallback(async () => {
    try {
      setAccountsLoading(true);
      const res = await getAccounts();
      setAccounts(res.data);

      const firstOwnActive = res.data.find(
        (acc) => acc.userId === currentUserId && acc.status === "active"
      );

      setSelectedAccountId((prev) => {
        if (
          prev &&
          res.data.some(
            (acc) =>
              acc._id === prev &&
              acc.userId === currentUserId &&
              acc.status === "active"
          )
        ) {
          return prev;
        }
        return firstOwnActive?._id || "";
      });
    } catch (error) {
      setMutationFeedback({
        kind: "error",
        text:
          error instanceof Error ? error.message : "Failed to load accounts.",
      });
    } finally {
      setAccountsLoading(false);
    }
  }, [currentUserId]);

  const loadTransactions = useCallback(async () => {
    try {
      setTxLoading(true);
      setTxError("");

      const filters = {
        page,
        limit: 10,
        sort: sortOrder,
        ...(filterType ? { type: filterType } : {}),
        ...(filterStatus ? { status: filterStatus } : {}),
      };

      const res = filterAccountId
        ? await getAccountTransactions(filterAccountId, filters)
        : await getTransactions(filters);

      setTransactions(res.data);
      setPagination(res.pagination);
    } catch (error) {
      setTxError(
        error instanceof Error ? error.message : "Failed to load transactions."
      );
    } finally {
      setTxLoading(false);
    }
  }, [filterAccountId, filterStatus, filterType, page, sortOrder]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  useEffect(() => {
    if (initialAccountId) {
      setSelectedAccountId(initialAccountId);
      setFilterAccountId(initialAccountId);
      setPage(1);
    }
  }, [initialAccountId]);

  useEffect(() => {
    void loadTransactions();
  }, [loadTransactions]);

  const parsedPaise = useMemo(
    () => parseRupeesToPaise(amountRupees),
    [amountRupees]
  );

  const selectedAccount = useMemo(
    () => ownActiveAccounts.find((acc) => acc._id === selectedAccountId) ?? null,
    [ownActiveAccounts, selectedAccountId]
  );

  const handleRequestSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setMutationFeedback(null);

    if (!selectedAccountId) {
      setMutationFeedback({
        kind: "error",
        text: "Select one of your active accounts first.",
      });
      return;
    }

    if (parsedPaise === null) {
      setMutationFeedback({
        kind: "error",
        text: "Enter a valid positive INR amount (up to 2 decimal places).",
      });
      return;
    }

    if (!eventId.trim()) {
      setMutationFeedback({
        kind: "error",
        text: "A unique event ID is required.",
      });
      return;
    }

    setConfirmMutationOpen(true);
  };

  const handleConfirmMutation = async () => {
    if (!selectedAccountId || parsedPaise === null) return;

    try {
      setSubmittingMutation(true);
      setMutationFeedback(null);

      const payload = {
        accountId: selectedAccountId,
        eventId: eventId.trim(),
        amountPaise: parsedPaise,
        ...(description.trim()
          ? { referenceDetails: { description: description.trim() } }
          : {}),
      };

      const res =
        opType === "credit"
          ? await creditAccount(payload)
          : await debitAccount(payload);

      setConfirmMutationOpen(false);

      if (res.data.isDuplicate) {
        setMutationFeedback({
          kind: "info",
          text: `Already processed: event ${eventId.trim()} was already recorded and did not change the balance again.`,
        });
      } else {
        const updatedBalance = res.data.account
          ? ` New balance: ${formatPaiseToInr(res.data.account.balancePaise)}.`
          : "";
        setMutationFeedback({
          kind: "success",
          text: `${opType === "credit" ? "Credit" : "Debit"} of ${formatPaiseToInr(parsedPaise)} completed.${updatedBalance}`,
        });
        setAmountRupees("");
        setDescription("");
        setEventId(createUniqueEventId("EVT"));
      }

      await Promise.all([loadAccounts(), loadTransactions()]);
    } catch (error) {
      // Keep the SAME eventId on failure so retries remain idempotent!
      setConfirmMutationOpen(false);
      setMutationFeedback({
        kind: "error",
        text: `${error instanceof Error ? error.message : "Transaction failed."} Your Event ID (${eventId}) was preserved for safe retry.`,
      });
    } finally {
      setSubmittingMutation(false);
    }
  };

  const openDetails = async (txId: string) => {
    try {
      setDetailLoading(true);
      const res = await getTransactionById(txId);
      setDetailTx(res.data);
    } catch (error) {
      setTxError(
        error instanceof Error
          ? error.message
          : "Failed to load transaction details."
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const openReversalDialog = (tx: Transaction) => {
    setReversalTarget(tx);
    setReversalEventId(createUniqueEventId("REV"));
    setReversalReason("");
    setReversalFeedback(null);
  };

  const handleConfirmReversal = async () => {
    if (!reversalTarget) return;

    try {
      setSubmittingReversal(true);
      setReversalFeedback(null);

      const res = await reverseTransaction({
        transactionId: reversalTarget._id,
        eventId: reversalEventId.trim(),
        ...(reversalReason.trim()
          ? { referenceDetails: { description: reversalReason.trim() } }
          : {}),
      });

      if (res.data.isDuplicate) {
        setReversalFeedback({
          kind: "info",
          text: "Already processed: this transaction was already reversed. No second balance adjustment occurred.",
        });
      } else {
        setReversalFeedback({
          kind: "success",
          text: `Transaction reversed via compensating ${res.data.transaction?.type ?? "entry"} (${res.data.transaction?._id ?? ""}).`,
        });
        setReversalTarget(null);
      }

      await Promise.all([loadAccounts(), loadTransactions()]);
    } catch (error) {
      // Preserve reversalEventId across retry of the same reversal attempt.
      setReversalFeedback({
        kind: "error",
        text: `${error instanceof Error ? error.message : "Reversal failed."} Event ID (${reversalEventId}) preserved for safe retry.`,
      });
    } finally {
      setSubmittingReversal(false);
    }
  };

  return (
    <div className="ledger-page">
      <div className="ledger-header">
        <div>
          <p className="ledger-eyebrow">LEDGER OPERATIONS</p>
          <h1>Ledger & Transactions</h1>
          <p className="ledger-subtitle">
            Execute idempotent credits and debits, inspect transaction history,
            and issue compensating reversals.
          </p>
        </div>

        <button
          type="button"
          className="ledger-btn-secondary"
          onClick={() => void Promise.all([loadAccounts(), loadTransactions()])}
        >
          Refresh Data
        </button>
      </div>

      <div className="ledger-grid">
        <section className="ledger-card">
          <h2>New Ledger Operation</h2>
          <p className="ledger-card-desc">
            Amounts are converted from INR to exact integer paise before
            submission.
          </p>

          {mutationFeedback && (
            <div
              role={mutationFeedback.kind === "error" ? "alert" : "status"}
              className={`ledger-banner ${mutationFeedback.kind}`}
            >
              {mutationFeedback.text}
            </div>
          )}

          {accountsLoading ? (
            <div className="ledger-empty">Loading your active accounts...</div>
          ) : ownActiveAccounts.length === 0 ? (
            <div className="ledger-empty">
              You have no active accounts owned by your user yet. Create an
              account in the <strong>Accounts</strong> section first.
            </div>
          ) : (
            <form className="ledger-form" onSubmit={handleRequestSubmit}>
              <div className="ledger-field">
                <label htmlFor="ledger-account">Account</label>
                <select
                  id="ledger-account"
                  value={selectedAccountId}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                  disabled={submittingMutation}
                >
                  {ownActiveAccounts.map((acc) => (
                    <option key={acc._id} value={acc._id}>
                      {acc.accountNumber} ({formatPaiseToInr(acc.balancePaise)})
                    </option>
                  ))}
                </select>
                {selectedAccount && (
                  <span className="ledger-hint">
                    Available balance:{" "}
                    {formatPaiseToInr(selectedAccount.balancePaise)} (
                    {selectedAccount.balancePaise} paise)
                  </span>
                )}
              </div>

              <div className="ledger-field">
                <label>Operation Type</label>
                <div className="ledger-type-toggle">
                  <button
                    type="button"
                    className={`ledger-type-btn ${
                      opType === "credit" ? "active-credit" : ""
                    }`}
                    onClick={() => setOpType("credit")}
                    disabled={submittingMutation}
                  >
                    + Credit
                  </button>
                  <button
                    type="button"
                    className={`ledger-type-btn ${
                      opType === "debit" ? "active-debit" : ""
                    }`}
                    onClick={() => setOpType("debit")}
                    disabled={submittingMutation}
                  >
                    - Debit
                  </button>
                </div>
              </div>

              <div className="ledger-field">
                <label htmlFor="ledger-amount">Amount (INR)</label>
                <input
                  id="ledger-amount"
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 250.00"
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  disabled={submittingMutation}
                  required
                />
                {parsedPaise !== null && (
                  <span className="ledger-hint">
                    Exact minor units: {parsedPaise.toLocaleString("en-IN")} paise
                  </span>
                )}
              </div>

              <div className="ledger-field">
                <label htmlFor="ledger-event-id">Idempotency Event ID</label>
                <div className="ledger-event-row">
                  <input
                    id="ledger-event-id"
                    type="text"
                    value={eventId}
                    onChange={(e) => setEventId(e.target.value)}
                    disabled={submittingMutation}
                    required
                  />
                  <button
                    type="button"
                    className="ledger-btn-secondary"
                    onClick={() => setEventId(createUniqueEventId("EVT"))}
                    disabled={submittingMutation}
                    title="Generate a fresh Event ID for a new operation"
                  >
                    New ID
                  </button>
                </div>
                <span className="ledger-hint">
                  Keep this same Event ID if retrying an interrupted request;
                  click New ID only for a distinct operation.
                </span>
              </div>

              <div className="ledger-field">
                <label htmlFor="ledger-description">
                  Reference Description (optional)
                </label>
                <input
                  id="ledger-description"
                  type="text"
                  placeholder="Invoice #1042 or payout note"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={submittingMutation}
                  maxLength={240}
                />
              </div>

              <button
                type="submit"
                className="ledger-btn-primary"
                disabled={submittingMutation || !selectedAccountId}
              >
                {submittingMutation
                  ? "Processing..."
                  : `Review ${opType === "credit" ? "Credit" : "Debit"}`}
              </button>
            </form>
          )}
        </section>

        <section className="ledger-card">
          <h2>Transaction History</h2>
          <p className="ledger-card-desc">
            Filter organization or account ledger entries and reverse eligible
            completed transactions.
          </p>

          {reversalFeedback && !reversalTarget && (
            <div
              role={reversalFeedback.kind === "error" ? "alert" : "status"}
              className={`ledger-banner ${reversalFeedback.kind}`}
            >
              {reversalFeedback.text}
            </div>
          )}

          <div className="ledger-filters">
            <select
              aria-label="Filter by account"
              value={filterAccountId}
              onChange={(e) => {
                setFilterAccountId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Accessible Accounts</option>
              {accounts.map((acc) => (
                <option key={acc._id} value={acc._id}>
                  {acc.accountNumber}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by type"
              value={filterType}
              onChange={(e) => {
                setFilterType(e.target.value as "" | TransactionType);
                setPage(1);
              }}
            >
              <option value="">All Types</option>
              <option value="credit">Credit</option>
              <option value="debit">Debit</option>
            </select>

            <select
              aria-label="Filter by status"
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value as "" | TransactionStatus);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="completed">Completed</option>
              <option value="reversed">Reversed</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
            </select>

            <select
              aria-label="Sort order"
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value as "newest" | "oldest");
                setPage(1);
              }}
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </select>
          </div>

          {txError && (
            <div role="alert" className="ledger-banner error">
              {txError}
            </div>
          )}

          {txLoading ? (
            <div className="ledger-empty">Loading transactions...</div>
          ) : transactions.length === 0 ? (
            <div className="ledger-empty">
              No transactions match the selected filters.
            </div>
          ) : (
            <>
              <div className="ledger-table-wrapper">
                <table className="ledger-table">
                  <thead>
                    <tr>
                      <th>Event / ID</th>
                      <th>Account</th>
                      <th>Type</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Reference</th>
                      <th>Date</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((tx) => {
                      const canReverse =
                        tx.status === "completed" &&
                        !tx.reversedBy &&
                        ownActiveAccountIds.has(tx.accountId);

                      return (
                        <tr key={tx._id}>
                          <td>
                            <div className="ledger-mono">{tx.eventId}</div>
                            <div className="ledger-mono ledger-mono-muted">
                              {tx._id.slice(-8)}
                            </div>
                          </td>
                          <td className="ledger-mono">
                            {accountNumberMap.get(tx.accountId) ||
                              tx.accountId.slice(-8)}
                          </td>
                          <td>
                            <span className={`ledger-badge ${tx.type}`}>
                              {tx.type}
                            </span>
                          </td>
                          <td>
                            <strong>{formatPaiseToInr(tx.amountPaise)}</strong>
                          </td>
                          <td>
                            <span className={`ledger-badge ${tx.status}`}>
                              {tx.status}
                            </span>
                            {tx.reversalOf && (
                              <div className="ledger-hint">
                                Reversal of {tx.reversalOf.slice(-6)}
                              </div>
                            )}
                            {tx.reversedBy && (
                              <div className="ledger-hint">
                                Reversed by {tx.reversedBy.slice(-6)}
                              </div>
                            )}
                          </td>
                          <td>
                            {tx.referenceDetails?.description ||
                              tx.referenceDetails?.referenceType ||
                              "—"}
                          </td>
                          <td>{formatDate(tx.createdAt)}</td>
                          <td>
                            <div className="ledger-actions-cell">
                              <button
                                type="button"
                                className="ledger-btn-secondary"
                                onClick={() => void openDetails(tx._id)}
                              >
                                View
                              </button>
                              {canReverse && (
                                <button
                                  type="button"
                                  className="ledger-btn-danger"
                                  onClick={() => openReversalDialog(tx)}
                                >
                                  Reverse
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="ledger-pagination">
                <span>
                  Page {pagination.page} of {Math.max(pagination.totalPages, 1)}{" "}
                  ({pagination.total} total)
                </span>
                <div className="ledger-pagination-btns">
                  <button
                    type="button"
                    className="ledger-btn-secondary"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="ledger-btn-secondary"
                    disabled={
                      pagination.totalPages === 0 ||
                      page >= pagination.totalPages
                    }
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {confirmMutationOpen && selectedAccount && parsedPaise !== null && (
        <div className="ledger-modal-backdrop" role="dialog" aria-modal="true">
          <div className="ledger-modal">
            <h3>Confirm {opType === "credit" ? "Credit" : "Debit"}</h3>
            <p>
              Please verify the ledger operation details before submitting.
            </p>
            <div className="ledger-modal-summary">
              <div className="ledger-modal-row">
                <span>Account</span>
                <strong>{selectedAccount.accountNumber}</strong>
              </div>
              <div className="ledger-modal-row">
                <span>Operation</span>
                <strong>{opType.toUpperCase()}</strong>
              </div>
              <div className="ledger-modal-row">
                <span>Amount</span>
                <strong>
                  {formatPaiseToInr(parsedPaise)} ({parsedPaise} paise)
                </strong>
              </div>
              <div className="ledger-modal-row">
                <span>Event ID</span>
                <strong className="ledger-mono">{eventId.trim()}</strong>
              </div>
              {description.trim() && (
                <div className="ledger-modal-row">
                  <span>Description</span>
                  <strong>{description.trim()}</strong>
                </div>
              )}
            </div>
            <div className="ledger-modal-actions">
              <button
                type="button"
                className="ledger-btn-secondary"
                onClick={() => setConfirmMutationOpen(false)}
                disabled={submittingMutation}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ledger-btn-primary"
                onClick={() => void handleConfirmMutation()}
                disabled={submittingMutation}
              >
                {submittingMutation ? "Submitting..." : "Confirm & Execute"}
              </button>
            </div>
          </div>
        </div>
      )}

      {reversalTarget && (
        <div className="ledger-modal-backdrop" role="dialog" aria-modal="true">
          <div className="ledger-modal">
            <h3>Confirm Transaction Reversal</h3>
            <p>
              Reversing a completed transaction preserves the original record as{" "}
              <strong>reversed</strong> and creates a new compensating{" "}
              <strong>
                {reversalTarget.type === "credit" ? "debit" : "credit"}
              </strong>{" "}
              entry for{" "}
              <strong>{formatPaiseToInr(reversalTarget.amountPaise)}</strong>.
            </p>

            {reversalFeedback && (
              <div
                role={reversalFeedback.kind === "error" ? "alert" : "status"}
                className={`ledger-banner ${reversalFeedback.kind}`}
              >
                {reversalFeedback.text}
              </div>
            )}

            <div className="ledger-modal-summary">
              <div className="ledger-modal-row">
                <span>Original Transaction ID</span>
                <strong className="ledger-mono">{reversalTarget._id}</strong>
              </div>
              <div className="ledger-modal-row">
                <span>Original Event ID</span>
                <strong className="ledger-mono">
                  {reversalTarget.eventId}
                </strong>
              </div>
              <div className="ledger-modal-row">
                <span>Reversal Event ID</span>
                <strong className="ledger-mono">{reversalEventId}</strong>
              </div>
            </div>

            <div className="ledger-field">
              <label htmlFor="reversal-reason">
                Reversal Reason (optional)
              </label>
              <input
                id="reversal-reason"
                type="text"
                placeholder="Reason for reversal"
                value={reversalReason}
                onChange={(e) => setReversalReason(e.target.value)}
                disabled={submittingReversal}
                maxLength={240}
              />
            </div>

            <div className="ledger-modal-actions">
              <button
                type="button"
                className="ledger-btn-secondary"
                onClick={() => setReversalTarget(null)}
                disabled={submittingReversal}
              >
                Close
              </button>
              <button
                type="button"
                className="ledger-btn-danger"
                onClick={() => void handleConfirmReversal()}
                disabled={submittingReversal}
              >
                {submittingReversal ? "Reversing..." : "Confirm Reversal"}
              </button>
            </div>
          </div>
        </div>
      )}

      {(detailTx || detailLoading) && (
        <div className="ledger-modal-backdrop" role="dialog" aria-modal="true">
          <div className="ledger-modal">
            <h3>Transaction Details</h3>
            {detailLoading || !detailTx ? (
              <p>Loading transaction details...</p>
            ) : (
              <div className="ledger-modal-summary">
                <div className="ledger-modal-row">
                  <span>Transaction ID</span>
                  <strong className="ledger-mono">{detailTx._id}</strong>
                </div>
                <div className="ledger-modal-row">
                  <span>Event ID</span>
                  <strong className="ledger-mono">{detailTx.eventId}</strong>
                </div>
                <div className="ledger-modal-row">
                  <span>Account</span>
                  <strong>
                    {accountNumberMap.get(detailTx.accountId) ||
                      detailTx.accountId}
                  </strong>
                </div>
                <div className="ledger-modal-row">
                  <span>Type / Status</span>
                  <strong>
                    {detailTx.type} / {detailTx.status}
                  </strong>
                </div>
                <div className="ledger-modal-row">
                  <span>Amount</span>
                  <strong>
                    {formatPaiseToInr(detailTx.amountPaise)} (
                    {detailTx.amountPaise} paise)
                  </strong>
                </div>
                {detailTx.reversalOf && (
                  <div className="ledger-modal-row">
                    <span>Reversal Of</span>
                    <strong className="ledger-mono">
                      {detailTx.reversalOf}
                    </strong>
                  </div>
                )}
                {detailTx.reversedBy && (
                  <div className="ledger-modal-row">
                    <span>Reversed By</span>
                    <strong className="ledger-mono">
                      {detailTx.reversedBy}
                    </strong>
                  </div>
                )}
                {detailTx.referenceDetails?.description && (
                  <div className="ledger-modal-row">
                    <span>Description</span>
                    <strong>{detailTx.referenceDetails.description}</strong>
                  </div>
                )}
                <div className="ledger-modal-row">
                  <span>Created</span>
                  <strong>{formatDate(detailTx.createdAt)}</strong>
                </div>
              </div>
            )}
            <div className="ledger-modal-actions">
              <button
                type="button"
                className="ledger-btn-secondary"
                onClick={() => setDetailTx(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Ledger;
