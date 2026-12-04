import { useEffect, useState } from "react";
import {
  getTenantConnection,
  type TenantConnectionResponse,
} from "../services/api";
import "../styles/tenants.css";

const Tenants = () => {
  const [tenant, setTenant] =
    useState<TenantConnectionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let isMounted = true;

    const loadTenant = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await getTenantConnection();

        if (isMounted) {
          setTenant(response.data);
        }
      } catch (err) {
        if (isMounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load tenant information."
          );
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadTenant();

    return () => {
      isMounted = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="tenants-page">
        <p>Loading tenant information...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="tenants-page">
        <div className="tenant-error">
          <h2>Unable to load tenant information</h2>
          <p>{error}</p>
          <button onClick={() => window.location.reload()}>
            Try Again
          </button>
        </div>
      </div>
    );
  }

  if (!tenant) return null;

  const connectionLabels: Record<number, string> = {
    0: "Disconnected",
    1: "Connected",
    2: "Connecting",
    3: "Disconnecting",
  };

  const connectionLabel =
    connectionLabels[tenant.connectionState] ??
    `State ${tenant.connectionState}`;

  const tenantDetails = [
    { label: "Database Name", value: tenant.databaseName, icon: "▤" },
    { label: "Connection State", value: connectionLabel, icon: "◉" },
    { label: "Organization ID", value: tenant.organizationId, icon: "▣" },
    { label: "User ID", value: tenant.userId, icon: "♙" },
    { label: "Access Role", value: tenant.role.toUpperCase(), icon: "♧" },
  ];

  return (
    <div className="tenants-page">
      <div className="tenants-header">
        <div>
          <p className="tenants-eyebrow">Platform & Tenant Administration</p>
          <h1>Tenant Management</h1>
          <p>
            Monitor and manage your organization's tenant database connection.
          </p>
        </div>

        <span
          className={`tenant-status ${
            tenant.connectionState === 1 ? "connected" : "disconnected"
          }`}
        >
          {connectionLabel}
        </span>
      </div>

      <div className="tenant-summary">
        <div>
          <span className="tenant-summary-icon">▤</span>
          <div>
            <p>Tenant Database</p>
            <h2>{tenant.databaseName}</h2>
          </div>
        </div>
      </div>

      <section className="tenant-details-section">
        <div className="tenant-section-heading">
          <h2>Tenant Connection Details</h2>
          <p>Information retrieved from your authenticated session.</p>
        </div>

        <div className="tenant-details-grid">
          {tenantDetails.map((item) => (
            <div className="tenant-detail-card" key={item.label}>
              <span className="tenant-detail-icon">{item.icon}</span>
              <div>
                <p>{item.label}</p>
                <h3>{item.value}</h3>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

export default Tenants;
