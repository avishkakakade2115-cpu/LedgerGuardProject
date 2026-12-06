import { useCallback, useEffect, useState } from "react";
import {
  getTenantConnection,
  type TenantConnectionResponse,
} from "../services/api";
import "../styles/tenants.css";

const connectionLabels: Record<number, string> = {
  0: "Disconnected",
  1: "Connected",
  2: "Connecting",
  3: "Disconnecting",
};

const Tenants = () => {
  const [tenant, setTenant] =
    useState<TenantConnectionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadTenant = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const response = await getTenantConnection();
      setTenant(response.data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load tenant information."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTenant();
  }, [loadTenant]);

  if (loading && !tenant) {
    return (
      <div className="tenants-page">
        <div className="tenant-loading">
          <div className="tenant-loader" />
          <h2>Loading tenant information</h2>
          <p>Retrieving your database connection details...</p>
        </div>
      </div>
    );
  }

  if (error && !tenant) {
    return (
      <div className="tenants-page">
        <div className="tenant-error">
          <span className="tenant-error-icon">!</span>
          <h2>Unable to load tenant information</h2>
          <p>{error}</p>
          <button onClick={() => void loadTenant()}>
            Try Again
          </button>
        </div>
      </div>
    );
  }

  if (!tenant) return null;

  const connectionLabel =
    connectionLabels[tenant.connectionState] ??
    `State ${tenant.connectionState}`;

  const isConnected = tenant.connectionState === 1;

  const tenantDetails = [
    {
      label: "Database Name",
      value: tenant.databaseName,
      icon: "▤",
    },
    {
      label: "Organization ID",
      value: tenant.organizationId,
      icon: "▣",
    },
    {
      label: "User ID",
      value: tenant.userId,
      icon: "♙",
    },
    {
      label: "Access Role",
      value: tenant.role.toUpperCase(),
      icon: "♧",
    },
  ];

  return (
    <div className="tenants-page">
      <div className="tenants-header">
        <div>
          <p className="tenants-eyebrow">
            PLATFORM ADMINISTRATION
          </p>
          <h1>Tenant Management</h1>
          <p>
            Monitor your organization's tenant database and
            connection information.
          </p>
        </div>

        <button
          className="tenant-refresh-button"
          onClick={() => void loadTenant()}
          disabled={loading}
        >
          <span>{loading ? "↻" : "⟳"}</span>
          {loading ? "Refreshing..." : "Refresh Connection"}
        </button>
      </div>

      {error && (
        <div className="tenant-inline-error">
          {error}
        </div>
      )}

      <section className="tenant-overview-card">
        <div className="tenant-overview-top">
          <div className="tenant-database-icon">▤</div>
          <span
            className={`tenant-status ${
              isConnected ? "connected" : "disconnected"
            }`}
          >
            <span className="tenant-status-dot" />
            {connectionLabel}
          </span>
        </div>

        <div className="tenant-overview-content">
          <p>TENANT DATABASE</p>
          <h2>{tenant.databaseName}</h2>
          <span>
            Organization-specific database connection
          </span>
        </div>

        <div className="tenant-overview-footer">
          <div>
            <span>Connection Status</span>
            <strong>{connectionLabel}</strong>
          </div>
          <div>
            <span>Access Role</span>
            <strong>{tenant.role.toUpperCase()}</strong>
          </div>
        </div>
      </section>

      <section className="tenant-details-section">
        <div className="tenant-section-heading">
          <div>
            <p className="tenants-eyebrow">CONNECTION INFORMATION</p>
            <h2>Tenant Details</h2>
            <span>
              Information retrieved from your authenticated session.
            </span>
          </div>
        </div>

        <div className="tenant-details-grid">
          {tenantDetails.map((item) => (
            <div className="tenant-detail-card" key={item.label}>
              <span className="tenant-detail-icon">
                {item.icon}
              </span>
              <div>
                <p>{item.label}</p>
                <h3 title={item.value}>{item.value}</h3>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

export default Tenants;
