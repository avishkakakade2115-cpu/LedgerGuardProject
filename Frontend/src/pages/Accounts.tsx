import { useCallback, useEffect, useState } from "react";
import {
  createAccount,
  formatPaiseToInr,
  getAccountById,
  getAccounts,
  getAccountTransactions,
  type Account,
  type Transaction,
} from "../services/api";
import "../styles/accounts.css";

type AccountsProps = {
  currentUserId: string;
  userRole: "owner" | "admin" | "member";
  onOpenLedger?: (accountId: string) => void;
};

const formatDate = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
};

const Accounts = ({
  currentUserId,
  userRole,
  onOpenLedger,
}: AccountsProps) => {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
  const [detailTransactions, setDetailTransactions] = useState<Transaction[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  const loadAccounts = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMessage("");
      const response = await getAccounts();
      setAccounts(response.data);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to load accounts."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const handleOpenDetails = async (accountId: string) => {
    try {
      setDetailLoading(true);
      setDetailError("");
      const [accountRes, txRes] = await Promise.all([
        getAccountById(accountId),
        getAccountTransactions(accountId, { page: 1, limit: 10, sort: "newest" }),
      ]);
      setSelectedAccount(accountRes.data);
      setDetailTransactions(txRes.data);
    } catch (error) {
      setDetailError(
        error instanceof Error ? error.message : "Failed to load account details."
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCreateAccount = async () => {
    try {
      setCreating(true);
      setErrorMessage("");
      setSuccessMessage("");
      const response = await createAccount();
      setSuccessMessage(
        `Account ${response.data.accountNumber} created successfully.`
      );
      await loadAccounts();
      await handleOpenDetails(response.data._id);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to create account."
      );
    } finally {
      setCreating(false);
    }
  };

  const totalBalancePaise = accounts.reduce(
    (sum, acc) => sum + acc.balancePaise,
    0
  );
  const activeCount = accounts.filter((acc) => acc.status === "active").length;

  return (
    <div className="accounts-page">
      <div className="accounts-header">
        <div>
          <p className="accounts-eyebrow">FINANCIAL ACCOUNTS</p>
          <h1>Accounts</h1>
          <p className="accounts-subtitle">
            {userRole === "member"
              ? "Manage your personal ledger accounts and inspect recent activity."
              : "View organization accounts and create your own ledger accounts."}
          </p>
        </div>

        <div className="accounts-header-actions">
          <button
            type="button"
            className="accounts-secondary-btn"
            onClick={() => void loadAccounts()}
            disabled={loading}
          >
            Refresh
          </button>
          <button
            type="button"
            className="accounts-primary-btn"
            onClick={() => void handleCreateAccount()}
            disabled={creating}
          >
            {creating ? "Creating..." : "+ Create Account"}
          </button>
        </div>
      </div>

      {successMessage && (
        <div role="status" className="accounts-banner success">
          {successMessage}
        </div>
      )}

      {errorMessage && (
        <div role="alert" className="accounts-banner error">
          {errorMessage}
        </div>
      )}

      <div className="accounts-summary-grid">
        <article className="accounts-summary-card">
          <p>Accessible Accounts</p>
          <h2>{accounts.length}</h2>
          <span>
            {userRole === "member" ? "Owned by you" : "Visible in organization"}
          </span>
        </article>
        <article className="accounts-summary-card">
          <p>Active Accounts</p>
          <h2>{activeCount}</h2>
          <span>Ready for ledger operations</span>
        </article>
        <article className="accounts-summary-card">
          <p>Combined Balance</p>
          <h2>{formatPaiseToInr(totalBalancePaise)}</h2>
          <span>{totalBalancePaise.toLocaleString("en-IN")} paise</span>
        </article>
      </div>

      <div className="accounts-layout">
        <section className="accounts-card">
          <div className="accounts-card-header">
            <h2>Account Directory</h2>
            <span className="accounts-count-badge">
              {accounts.length} accounts
            </span>
          </div>

          {loading ? (
            <div className="accounts-empty">Loading accounts...</div>
          ) : accounts.length === 0 ? (
            <div className="accounts-empty">
              No accounts found yet. Click <strong>Create Account</strong> to
              open your first INR ledger account.
            </div>
          ) : (
            <div className="accounts-table-wrapper">
              <table className="accounts-table">
                <thead>
                  <tr>
                    <th>Account Number</th>
                    <th>Currency</th>
                    <th>Balance</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((account) => {
                    const isMine = account.userId === currentUserId;
                    const isSelected = selectedAccount?._id === account._id;
                    return (
                      <tr
                        key={account._id}
                        className={isSelected ? "is-selected" : undefined}
                      >
                        <td className="accounts-number-cell">
                          {account.accountNumber}
                          {isMine && (
                            <span className="accounts-owner-tag">Mine</span>
                          )}
                        </td>
                        <td>{account.currency}</td>
                        <td>
                          <strong>
                            {formatPaiseToInr(account.balancePaise)}
                          </strong>
                        </td>
                        <td>
                          <span
                            className={`accounts-status-badge ${account.status}`}
                          >
                            {account.status}
                          </span>
                        </td>
                        <td>{formatDate(account.createdAt)}</td>
                        <td>
                          <button
                            type="button"
                            className="accounts-secondary-btn"
                            onClick={() => void handleOpenDetails(account._id)}
                          >
                            Details
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="accounts-card">
          <div className="accounts-card-header">
            <h2>Account Details</h2>
            {selectedAccount &&
              selectedAccount.userId === currentUserId &&
              selectedAccount.status === "active" &&
              onOpenLedger && (
                <button
                  type="button"
                  className="accounts-primary-btn"
                  onClick={() => onOpenLedger(selectedAccount._id)}
                >
                  Transact
                </button>
              )}
          </div>

          {detailLoading ? (
            <div className="accounts-empty">Loading account details...</div>
          ) : detailError ? (
            <div role="alert" className="accounts-banner error">
              {detailError}
            </div>
          ) : !selectedAccount ? (
            <div className="accounts-empty">
              Select an account from the table to inspect its balance, status,
              and recent transactions.
            </div>
          ) : (
            <>
              <div className="accounts-detail-meta">
                <div className="accounts-detail-row">
                  <span>Account Number</span>
                  <strong>{selectedAccount.accountNumber}</strong>
                </div>
                <div className="accounts-detail-row">
                  <span>Account ID</span>
                  <strong>{selectedAccount._id}</strong>
                </div>
                <div className="accounts-detail-row">
                  <span>Balance</span>
                  <strong>
                    {formatPaiseToInr(selectedAccount.balancePaise)} (
                    {selectedAccount.balancePaise} paise)
                  </strong>
                </div>
                <div className="accounts-detail-row">
                  <span>Currency</span>
                  <strong>{selectedAccount.currency}</strong>
                </div>
                <div className="accounts-detail-row">
                  <span>Status</span>
                  <span
                    className={`accounts-status-badge ${selectedAccount.status}`}
                  >
                    {selectedAccount.status}
                  </span>
                </div>
                <div className="accounts-detail-row">
                  <span>Created At</span>
                  <strong>{formatDate(selectedAccount.createdAt)}</strong>
                </div>
              </div>

              <div>
                <h3 className="accounts-section-title">
                  Recent Transactions
                </h3>
                {detailTransactions.length === 0 ? (
                  <p className="accounts-empty-note">
                    No transactions recorded for this account yet.
                  </p>
                ) : (
                  <div className="accounts-tx-list">
                    {detailTransactions.map((tx) => (
                      <div key={tx._id} className="accounts-tx-item">
                        <div>
                          <strong>
                            {tx.type.toUpperCase()} • {tx.status}
                          </strong>
                          <span>
                            {tx.eventId} • {formatDate(tx.createdAt)}
                          </span>
                        </div>
                        <span
                          className={
                            tx.type === "credit"
                              ? "accounts-amount-credit"
                              : "accounts-amount-debit"
                          }
                        >
                          {tx.type === "credit" ? "+" : "-"}
                          {formatPaiseToInr(tx.amountPaise)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
};

export default Accounts;
